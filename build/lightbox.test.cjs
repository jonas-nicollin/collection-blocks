const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const { JSDOM } = require('jsdom');
const tick = () => new Promise(r => setTimeout(r, 10));
for (const minified of [false, true]) {
  test(`${minified ? 'dist' : 'source'}: opt-in post body, sanitizing, cache, errors and cancellation`, async () => {
    const dom = new JSDOM('<button id="trigger">Open</button>', {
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
