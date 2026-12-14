const {test}=require('node:test'),assert=require('node:assert/strict');
const {readFileSync}=require('node:fs'),{JSDOM}=require('jsdom'),path=require('node:path');
const pause=()=>new Promise(r=>setTimeout(r,25));
for(const min of [false,true]){
 const name=min?'distribution':'source';
 const load=(w,f)=>w.eval(readFileSync(path.join(__dirname,'..',min?'dist/'+f.replace('.js','.min.js'):f),'utf8'));
 test(name+': plain metadata avoids DOM parsing without changing HTML decoding',()=>{
  const dom=fixture('',{runScripts:'outside-only'}),w=dom.window,d=w.document;
  try{load(w,'collection-blocks.js');
   const clean=w.CollectionBlocks.cleanHTML,create=d.createElement.bind(d);
   let created=0;d.createElement=function(...args){created++;return create(...args)};
   const plain=['Audrey Helf','  A\u00a0 B  ','a\r\n b\n\n\nc','1 > 0',0,false,null,undefined];
   for(const preserveLineBreaks of [false,true])for(const value of plain){
    const normalized=String(value||'').replace(/\u00a0/g,' ').replace(/\r\n?/g,'\n');
    const expected=preserveLineBreaks?normalized.replace(/[ \t\f\v]+/g,' ').replace(/[ \t]*\n[ \t]*/g,'\n').replace(/\n{3,}/g,'\n\n').trim():normalized.replace(/\s+/g,' ').trim();
    assert.equal(clean(value,{preserveLineBreaks}),expected);
   }
   assert.equal(created,0,'Plain metadata must not allocate parser elements');
   assert.equal(clean('A &amp; B &#233;'),'A & B é');
   assert.equal(clean('<p>A</p><p>B<br>C</p>',{preserveLineBreaks:true}),'A\nB\nC');
   assert.equal(clean('A\u0000B'),'AB');
   assert.equal(clean('A < B'),'A < B');
   assert.equal(clean('<script>ignored()</script>Visible'),'ignored()Visible');
   assert(created>0,'Markup and entities retain the browser parser');
  }finally{w.close();}
 });
 test(name+': order changes ranking only, new matching records remain automatic',()=>{
  const dom=fixture('',{runScripts:'outside-only'}),w=dom.window;
  try{load(w,'extension-selection.js');const order=w.CollectionBlocksSelection.order;
   const items=[{id:'a'},{id:'new'},{id:'b'}],refs=[{source:'s',id:'removed'},{source:'s',id:'b'}];
   assert.equal(order(items,refs,{source:'s'}).map(i=>i.id).join(','),'b,a,new');
   assert.equal(items.map(i=>i.id).join(','),'a,new,b');
   assert.equal(order(items,refs,{source:'other'}).map(i=>i.id).join(','),'a,new,b');
  }finally{w.close();}
 });
 test(name+': compact URLs preserve history and legacy links, empty bodies disappear',async()=>{
  const dom=fixture('',{url:'https://example.com/team?lang=fr#staff',runScripts:'outside-only',pretendToBeVisual:true}),w=dom.window,d=w.document;
  try{load(w,'collection-blocks.js');
   const box=w.CollectionBlocks.createLightbox({prefix:'qb',urlState:{key:'team',parameter:'profil',pathPrefix:'/equipe/'}});
   const payload={content:'<div class="cb-lightbox__content"></div>',itemUrl:'/equipe/a',itemBody:{url:'/equipe/a'},cta:{href:'https://booking.example',newTab:true,label:'Book'}};
   w.fetch=async()=>({ok:true,json:async()=>({item:{body:'<p>&nbsp;</p>'}})});
   box.syncURL(url=>url==='/equipe/a'?payload:null);box.open(payload);await pause();
   assert.equal(w.location.href,'https://example.com/team?lang=fr&profil=a#staff');
   assert(!box.body.querySelector('.cb-lightbox__post-body'));
   assert.equal(box.panel.querySelector('.cb-lightbox__cta').target,'_blank');
   assert.equal(box.root.dataset.cbShareUrl,w.location.href);
   w.history.back();await pause();await pause();assert.equal(box.root.getAttribute('aria-hidden'),'true');
   w.history.forward();await pause();await pause();assert.equal(box.root.getAttribute('aria-hidden'),'false');
   const other=w.CollectionBlocks.createLightbox({prefix:'rb',urlState:{key:'other',parameter:'profil',pathPrefix:'/equipe/'}});
   other.syncURL(()=>payload);assert.equal(d.querySelectorAll('.cb-lightbox--open').length,1);
   box.close();await pause();await pause();
   w.history.replaceState(null,'','/team?cb-lightbox=team&cb-item=%2Fequipe%2Fa');box.syncURL();
   assert.equal(box.root.getAttribute('aria-hidden'),'false');box.close();assert.equal(w.location.search,'');
   w.history.replaceState(null,'','/team?profil=..');box.syncURL();assert.equal(box.root.getAttribute('aria-hidden'),'true');
   box.destroy();other.destroy();
  }finally{w.close();}
 });
 test(name+': order-only editor exports a complete clean multi-block root',async()=>{
  const dom=fixture('<body class="sqs-edit-mode-active"><div class="root"><h1>Team</h1><div id="a"><div class="cb-selection" hidden>{"version":1,"items":[{"source":"s","id":"b"}]}</div><article class="cb-card">Rendered</article></div><div id="b"><div class="cb-selection" hidden>{"version":1,"items":[]}</div><article>Other rendered</article></div></div></body>',{url:'https://example.com/',runScripts:'outside-only',pretendToBeVisual:true}),w=dom.window,d=w.document;
  w.HTMLDialogElement.prototype.showModal=function(){this.open=true};w.HTMLDialogElement.prototype.close=function(){this.dispatchEvent(new w.Event('close'))};
  let copied='';w.navigator.clipboard={writeText:async text=>{copied=text}};
  const cfg={mode:'order',sources:{s:{path:'/team'}},source:'s',target:'#a',targetClass:'cb-target qb-target',exportRoot:'.root',getItems:async()=>[{id:'a',title:'A',selectionSource:'s'},{id:'b',title:'B',selectionSource:'s'},{id:'new',title:'New',selectionSource:'s'}]};
  w.CB_SELECTION_EDITOR_CONFIGS=[cfg,{...cfg,target:'#b'}];
  try{load(w,'extension-selection.js');load(w,'extension-selection-editor.js');d.querySelector('.cb-editor__trigger').click();await pause();
   assert.equal(d.querySelectorAll('.cb-editor__stop').length,3);
   assert.equal(d.querySelector('.cb-editor__drag').textContent,'↕');
   assert.match(d.querySelector('.cb-editor__drag').getAttribute('aria-label'),/^Déplacer : /);
   assert(!d.querySelector('.cb-editor__search'));assert(!d.querySelector('[aria-label^="Retirer"]'));
   assert.equal(d.querySelector('.cb-editor__stop .cb-editor__name').textContent,'B');
   d.querySelector('.cb-editor__copy').click();await pause();
   const parsed=new w.DOMParser().parseFromString(copied,'text/html');
   assert.equal(parsed.querySelector('h1').textContent,'Team');assert(!parsed.querySelector('article'));
   assert.equal(JSON.parse(parsed.querySelector('#a .cb-selection').textContent).items.map(i=>i.id).join(','),'b,a,new');
   assert(parsed.querySelector('#b .cb-selection'));
   w.CollectionBlocksSelectionEditor.destroy?.();
  }finally{w.close();}
 });
 test(name+': sharing uses native share or clipboard without duplicate controls',async()=>{
  const dom=fixture('<div data-cb-share-url="https://example.com/team?profil=a"><div id="portrait"></div></div>',{url:'https://example.com/team',runScripts:'outside-only',pretendToBeVisual:true}),w=dom.window,d=w.document;
  w.CB_SHARE_CONFIGS=[{target:'#portrait'}];let copied='';w.navigator.clipboard={writeText:async s=>{copied=s}};
  try{load(w,'extension-share.js');w.CollectionBlocksShare.refresh();assert.equal(d.querySelectorAll('button').length,1);
   assert.equal(d.querySelector('.cb-share__icon').getAttribute('aria-hidden'),'true');d.querySelector('button').click();await pause();
   assert.equal(copied,'https://example.com/team?profil=a');assert.equal(d.querySelector('[role=status]').textContent,'Lien copié');
   w.navigator.share=async()=>{throw Object.assign(new Error(),{name:'AbortError'})};copied='';d.querySelector('button').click();await pause();assert.equal(copied,'');
   w.CB_SHARE_CONFIGS[0].nativeShare=false;
   d.querySelector('button').click();await pause();
   assert.equal(copied,'https://example.com/team?profil=a');
   w.navigator.clipboard.writeText=async()=>{throw new Error('Denied')};
   d.querySelector('button').click();await pause();
   assert.equal(d.querySelector('input').value,copied);
   assert.equal(d.activeElement,d.querySelector('input'));
   w.CollectionBlocksShare.destroy();
  }finally{w.close();}
 });
 test(name+': absent native source never reserves blank banner space',async()=>{
  const dom=fixture('<body><article>No banner</article></body>',{url:'https://example.com/exhibition/a',runScripts:'outside-only',pretendToBeVisual:true}),w=dom.window,d=w.document;
  try{w.CB_BANNER_LOADING_CONFIGS=[{key:'native',pathPattern:'^/exhibition/',imageSelector:'.stack img',reserveWhen:'source'}];
   load(w,'extension-banner-loading.js');assert(!d.documentElement.hasAttribute('data-cb-banner-pending'));await pause();assert(!d.documentElement.hasAttribute('data-cb-banner-pending'));
   assert.equal(d.querySelectorAll('link[rel=preload]').length,0);
  }finally{w.close();}
 });
}

function fixture(...args) {
  const dom = new JSDOM(...args), w = dom.window;
  const observers = [], NativeObserver = w.MutationObserver;
  w.MutationObserver = class extends NativeObserver {
    constructor(callback) { super(callback); observers.push(this); }
  };
  const close = w.close.bind(w);
  w.close = () => { observers.forEach(observer => observer.disconnect()); close(); };
  return dom;
}
