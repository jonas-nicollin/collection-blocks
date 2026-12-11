const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const { JSDOM } = require('jsdom');
const tick = () => new Promise(r => setTimeout(r, 10));
for (const minified of [false, true]) {
  test(`${minified ? 'dist' : 'source'}: opt-in post body, sanitizing, cache, errors and cancellation`, async () => {
    const dom = fixture('<button id="trigger">Open</button>', {
      url: 'https://site.example/equipe', runScripts: 'outside-only', pretendToBeVisual: true
    });
    const w = dom.window, d = w.document;
    try {
      w.eval(readFileSync(path.join(__dirname, '..', minified ? 'dist/collection-blocks.min.js' : 'collection-blocks.js'), 'utf8'));
      let calls = [], respond;
      w.fetch = (url, options) => {
        calls.push({url, options});
        return new Promise(resolve => { respond = resolve; });
      };
      const box = w.CollectionBlocks.createLightbox({prefix:'qb'});
      const payload = url => ({content:'<div class="cb-lightbox__content"></div>',
        itemBody:{url}, trigger:d.querySelector('#trigger')});
      box.open({content:'<p>Index excerpt only</p>'});
      assert.equal(calls.length, 0);
      box.open(payload('/equipe/a'));
      assert.equal(calls[0].url, 'https://site.example/equipe/a?format=json');
      assert.equal(box.body.querySelector('[aria-busy]').getAttribute('aria-busy'), 'true');
      respond({ok:true,json:async()=>({item:{body:'<div><p onclick="bad()" style="color:red">Biography</p><script>bad()</script><a href="javascript:bad()">bad</a><a href="https://booking.example" target="_blank">Book</a></div>'}})});
      await tick();
      const post = box.body.querySelector('.qb-lightbox__post-body');
      assert.equal(post.getAttribute('aria-busy'), 'false');
      assert.equal(post.querySelector('p').textContent, 'Biography');
      assert(!post.querySelector('script,[onclick],[style],[href^="javascript:"]'));
      assert.equal(post.querySelector('a[target]').rel, 'noopener noreferrer');
      const booking = post.querySelector('a[href]');
      booking.focus();
      booking.dispatchEvent(new w.KeyboardEvent('keydown', {key:'Tab',bubbles:true,cancelable:true}));
      assert.equal(d.activeElement, box.closeButton);
      box.close();
      assert.equal(d.activeElement.id, 'trigger');
      box.open(payload('/equipe/a'));
      assert.equal(calls.length, 1, 'success is cached');
      box.open(payload('/equipe/b'));
      const staleRespond = respond;
      box.open(payload('/equipe/c'));
      assert(calls[1].options.signal.aborted);
      staleRespond({ok:true,json:async()=>({item:{body:'<p>stale</p>'}})});
      respond({ok:false});
      await tick();
      assert(!box.body.textContent.includes('stale'));
      assert.equal(box.body.querySelector('.qb-lightbox__post-body a').getAttribute('href'), '/equipe/c');
      box.open(payload('/equipe/c'));
      assert.equal(calls.length, 4, 'error can retry');
      box.close();
      assert(calls[3].options.signal.aborted);
      respond({ok:true,json:async()=>({item:{body:'<p>closed</p>'}})});
      await tick();
      box.open(payload('https://other.example/post'));
      assert.equal(calls.length, 4, 'no cross-origin requests');
      assert.equal(box.body.querySelector('[aria-busy]').getAttribute('aria-busy'), 'false');
      box.close();
    } finally { w.close(); }
  });
}

for (const minified of [false, true]) {
  test(`${minified ? 'dist' : 'source'}: shared URLs, browser history, safe fixed action and default isolation`, async () => {
    const dom = fixture('<button id="open">Open</button>', {
      url:'https://site.example/about?lang=fr#team', runScripts:'outside-only', pretendToBeVisual:true
    });
    const w=dom.window,d=w.document;
    try {
      w.eval(readFileSync(path.join(__dirname,'..',minified?'dist/collection-blocks.min.js':'collection-blocks.js'),'utf8'));
      w.history.replaceState({page:'kept'},'',w.location.href);
      const box=w.CollectionBlocks.createLightbox({prefix:'qb',urlState:{key:'team'}});
      const payload={content:'<div class="cb-lightbox__content">Profile</div>',itemUrl:'/equipe/a',
        trigger:d.querySelector('#open'),cta:{href:'https://booking.example/a',label:'Book',icon:'calendar_today',removeBodyLink:true}};
      box.syncURL(url=>url==='/equipe/a'?payload:null);
      box.open(payload);
      assert.equal(w.location.search,'?lang=fr&cb-lightbox=team&cb-item=%2Fequipe%2Fa');
      assert.equal(w.location.hash,'#team');
      assert.equal(w.history.state.page,'kept');
      assert.equal(box.panel.querySelector('.cb-lightbox__footer').parentElement,box.panel);
      assert.equal(box.panel.querySelector('.qb-lightbox__cta').href,'https://booking.example/a');
      w.history.back();await tick();await tick();
      assert.equal(box.root.getAttribute('aria-hidden'),'true');
      assert.equal(w.location.search,'?lang=fr');
      w.history.forward();await tick();await tick();
      assert.equal(box.root.getAttribute('aria-hidden'),'false');
      box.close();await tick();await tick();
      assert.equal(w.location.search,'?lang=fr');
      assert.equal(d.activeElement.id,'open');
      // A direct entry has no owned history entry; closing stays on this page.
      w.history.replaceState(null,'','/about?lang=fr&cb-lightbox=team&cb-item=%2Fequipe%2Fa#team');
      box.syncURL();assert.equal(box.root.getAttribute('aria-hidden'),'false');
      box.close();assert.equal(w.location.href,'https://site.example/about?lang=fr#team');
      w.history.replaceState(null,'','/about?cb-lightbox=team&cb-item=https%3A%2F%2Fevil.example%2Fprofile');
      box.syncURL();assert.equal(box.root.getAttribute('aria-hidden'),'true');
      // The existing non-opted-in behavior must not change URL or activate sharing.
      const plain=w.CollectionBlocks.createLightbox({prefix:'rb'});
      const untouched=w.location.href;
      plain.open({...payload,cta:{href:'javascript:bad()'}});
      assert.equal(w.location.href,untouched);
      assert(plain.panel.querySelector('.cb-lightbox__footer').hidden);
      plain.close();assert.equal(w.location.href,untouched);
      w.fetch=async()=>({ok:true,json:async()=>({item:{body:'<p>Bio</p><p><a href="https://booking.example/a">Book</a></p><p><a href="https://other.example/">Other</a></p>'}})});
      box.open({...payload,itemBody:{url:'/equipe/a'}});await tick();
      assert(!box.body.querySelector('a[href="https://booking.example/a"]'));
      assert(box.body.querySelector('a[href="https://other.example/"]'));
      box.destroy();plain.destroy();
    } finally {w.close();}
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
