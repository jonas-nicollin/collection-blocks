const {test}=require('node:test');
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const {JSDOM}=require('jsdom');
const path=require('node:path');
const pause=()=>new Promise(r=>setTimeout(r,20));
async function until(fn){for(let i=0;i<100&&!fn();i++)await pause();assert(fn());}
function fixture(html,url='https://example.com/home'){
 const dom=new JSDOM(html,{url,runScripts:'outside-only',pretendToBeVisual:true});
 const w=dom.window,observers=[],Native=w.MutationObserver;
 w.MutationObserver=class extends Native{constructor(cb){super(cb);observers.push(this);}};
 return {w,d:w.document,close(){observers.forEach(o=>o.disconnect());w.close();}};
}
for(const min of [false,true]){
 const label=min?'distribution':'source';
 const load=(w,name)=>w.eval(readFileSync(path.join(__dirname,'..',min?'dist/'+name.replace('.js','.min.js'):name),'utf8'));
 test(label+': shared selection has one canonical document and preserves source identity',async()=>{
  const f=fixture('<div id="journal"></div>'),{w,d}=f;let calls=0;
  const cfg={documentUrl:'/canonical',sources:{journal:{path:'/article'}},maxItems:2};
  w.fetch=async url=>{calls++;assert.equal(url,'https://example.com/canonical');return{ok:true,text:async()=>'<div id="journal"><div class="cb-selection">{"version":1,"items":[{"source":"journal","id":"kept"}]}</div></div>'};};
  try{load(w,'extension-selection.js');const api=w.CollectionBlocksSelection,target=d.querySelector('#journal');
   assert.equal((await api.load(target,cfg))[0].id,'kept');await api.load(target,cfg);assert.equal(calls,1);
   target.setAttribute('data-cb-selection-source','/canonical');target.innerHTML='<div class="cb-selection">{"version":1,"items":[]}</div>';
   assert.equal((await api.load(target,cfg)).length,0);assert.equal(calls,1);
   await assert.rejects(api.load(target,{...cfg,documentUrl:'https://other.example/source'}),/same-origin/);
  }finally{f.close();}
 });
 test(label+': isolated editor enforces max1, releases capacity and keeps configured title',async()=>{
  const f=fixture('<html lang="fr"><body class="sqs-edit-mode-active"><div id="hero" data-cb-selection-source="/canonical"><div class="cb-selection">{"version":1,"items":[{"source":"journal","id":"one"}]}</div></div></body></html>'),{w,d}=f;
  w.HTMLDialogElement.prototype.showModal=function(){this.open=true;};
  w.HTMLDialogElement.prototype.close=function(){this.open=false;this.dispatchEvent(new w.Event('close'));};
  w.CollectionBlocks={data:{getState:async()=>({complete:true,items:[{id:'one',title:'One',categories:['Portrait']},{id:'two',title:'Two',categories:['Interview']}]})}};
  w.CB_SELECTION_EDITOR_CONFIGS=[{target:'#hero',title:'Journal – Une',isolateStyles:true,stylesheetUrl:'/editor.css',triggerPlacement:'dock',maxItems:1,sources:{journal:{path:'/article'}}}];
  try{load(w,'extension-selection.js');load(w,'extension-selection-editor.js');const s=d.querySelector('.cb-editor-host').shadowRoot;
   assert.equal(d.querySelector('.cb-editor__launcher'),null);assert.equal(s.querySelector('.cb-editor__launcher').textContent,'Modifier les sélections');
   s.querySelector('.cb-editor__trigger').click();await until(()=>s.querySelector('.cb-editor__stop'));
   assert.equal(s.querySelector('.cb-editor__context').textContent,'Journal – Une');assert.equal(s.querySelector('.cb-editor__kind').textContent,'Portrait');
   assert(s.querySelector('[aria-label="Ajouter : Two"]').disabled);
   s.querySelector('[aria-label="Retirer : One"]').click();assert(!s.querySelector('[aria-label="Ajouter : Two"]').disabled);
   s.querySelector('[aria-label="Ajouter : Two"]').click();assert.equal(s.querySelector('.cb-editor__count').textContent,'1 / 1');
   assert.equal(d.body.style.overflow,'hidden');s.querySelector('.cb-editor__close').click();assert.equal(d.body.style.overflow,'');
  }finally{f.close();}
 });
 test(label+': editor matches typographic apostrophes and resolves selections outside its discovery filter',async()=>{
  const f=fixture('<body class="sqs-edit-mode-active"><div id="interview"><div class="cb-selection">{"version":1,"items":[{"source":"journal","id":"kept"}]}</div></div></body>'),{w,d}=f;
  w.HTMLDialogElement.prototype.showModal=function(){this.open=true;};
  w.HTMLDialogElement.prototype.close=function(){this.open=false;};
  w.CollectionBlocks={data:{getState:async()=>({complete:true,items:[
   {id:'interview',title:'Interview',categories:['L’Entretien']},
   {id:'kept',title:'Previously selected',categories:['Portrait']}
  ]})}};
  w.CB_SELECTION_EDITOR_CONFIGS=[{target:'#interview',catalogCategory:"L'Entretien",maxItems:2,sources:{journal:{path:'/article'}}}];
  try{load(w,'extension-selection.js');load(w,'extension-selection-editor.js');d.querySelector('.cb-editor__trigger').click();
   await until(()=>d.querySelector('.cb-editor__stop'));
   assert.equal(d.querySelectorAll('.cb-editor__row').length,1);
   assert(d.querySelector('[aria-label="Ajouter : Interview"]'));
   assert.equal(d.querySelector('.cb-editor__stop .cb-editor__name').textContent,'Previously selected');
   assert(!d.querySelector('.cb-editor__stop').textContent.includes('introuvable'));
  }finally{f.close();}
 });
 test(label+': loader waits for a target, preserves dependency order and deduplicates',async()=>{
  const f=fixture('<body></body>'),{w,d}=f;
  w.CB_LOADER_CONFIGS=[{key:'map',selector:'#map',assets:[{url:'/map.css',type:'style'},{url:'/adapter.js'},{url:'/map.js'}]}];
  try{load(w,'extension-loader.js');await pause();assert.equal(d.querySelectorAll('link,script').length,0);
   const target=d.createElement('div');target.id='map';d.body.append(target);await until(()=>d.querySelector('link'));
   assert.equal(d.querySelectorAll('script').length,0);d.querySelector('link').dispatchEvent(new w.Event('load'));
   await until(()=>d.querySelector('script'));assert(d.querySelector('script').src.endsWith('/adapter.js'));
   d.querySelector('script').dispatchEvent(new w.Event('load'));await until(()=>d.querySelectorAll('script').length===2);
   d.querySelectorAll('script')[1].dispatchEvent(new w.Event('load'));await pause();w.CollectionBlocksLoader.refresh();await pause();
   assert.equal(d.querySelectorAll('link,script').length,3);
  }finally{f.close();}
 });
 test(label+': early banner request is reused and pending geometry releases on mount',async()=>{
  const f=fixture('<body></body>','https://example.com/routes/person'),{w,d}=f;let calls=0;
  w.fetch=async()=>{calls++;return{ok:true,json:async()=>({item:{assetUrl:'https://images.squarespace-cdn.com/portrait.jpg'}})}};
  w.CB_BANNER_LOADING_CONFIGS=[{key:'route',pathPattern:'^/routes/[^/]+$',imageSource:'thumbnail',readySelector:'.route-banner',sizes:'50vw'}];
  try{load(w,'extension-banner-loading.js');await until(()=>d.querySelector('link[rel="preload"]'));
   const response=await w.CollectionBlocksBannerLoading.getThumbnail('/routes/person');assert(response.item.assetUrl);assert.equal(calls,1);
   assert.equal(d.documentElement.dataset.cbBannerPending,'route');assert.equal(d.querySelector('link').imageSizes,'50vw');
   const banner=d.createElement('div');banner.className='route-banner';d.body.append(banner);d.dispatchEvent(new w.Event('blogBannerReady'));
   assert.equal(d.documentElement.dataset.cbBannerPending,undefined);
  }finally{f.close();}
 });
}

for (const min of [false,true]) test((min?'distribution':'source')+': banner adopts an early request without duplicating JSON fetch',async()=>{
 const f=fixture('<body></body>','https://example.com/parcours/a'),{w,d}=f;
 let calls=0;w.fetch=async()=>{calls++;return{ok:true,json:async()=>({item:{assetUrl:'https://images.example/new.jpg',fullUrl:'/parcours/b'}})}};
 const early=Promise.resolve({item:{assetUrl:'https://images.example/portrait.jpg',fullUrl:'/parcours/a'}});
 w.CB_BANNER_LOADING_CONFIGS=[{key:'route',pathPattern:'^/parcours/[^/]+$',imageSource:'thumbnail',thumbnailRequest:path=>path==='/parcours/a'?early:null}];
 try {
  w.eval(readFileSync(path.join(__dirname,'..',min?'dist/extension-banner-loading.min.js':'extension-banner-loading.js'),'utf8'));
  await pause();assert.equal(calls,0);assert(d.querySelector('link[rel="preload"]').href.includes('portrait.jpg'));
  assert.equal((await w.CollectionBlocksBannerLoading.getThumbnail('/parcours/a')).item.fullUrl,'/parcours/a');
  w.history.replaceState(null,'','/parcours/b');w.CollectionBlocksBannerLoading.refresh();await pause();
  assert.equal(calls,1);assert.equal((await w.CollectionBlocksBannerLoading.getThumbnail('/parcours/b')).item.fullUrl,'/parcours/b');
 } finally {f.close();}
});
