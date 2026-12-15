const { test } = require('node:test');
const assert = require('node:assert/strict');
const { JSDOM } = require('jsdom');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');

for (const file of ['extension-header.js', 'dist/extension-header.min.js']) {
  const code = readFileSync(join(__dirname, '..', file), 'utf8');
  function fixture() {
    const dom = new JSDOM(`<header id="header"><div class="header-display-desktop">
      <nav class="header-nav-list">
        <div class="header-nav-item header-nav-item--folder">
          <button class="header-nav-folder-title">Renamed</button>
          <div class="header-nav-folder-content" id="info">
            <a href="/about" target="_blank" rel="nofollow">About</a>
            <a href="/about#press">Press</a>
          </div>
        </div>
        <div class="header-nav-item header-nav-item--folder">
          <div class="header-nav-folder-content" id="main">
            <a href="/work"><span>Work</span></a><a href="javascript:void(0)">Unsafe</a>
          </div>
        </div>
        <div class="header-nav-item"><a href="/other">Other</a></div>
        <div class="header-nav-item"><a class="skip" href="/">Ignored</a></div>
      </nav></div></header>`, { url: 'https://site.test/item/one', runScripts: 'outside-only' });
    const w = dom.window;
    w.eval(code);
    const api = w.CollectionBlocksHeader;
    const config = { groups: [{ key: 'primary', label: 'Main', folder: 'main' },
      { key: 'secondary', label: 'More', folder: 'info' }],
      exclude: '.skip', sections: { '/work': ['/item'] } };
    assert.equal(api.mount(config), null);
    w.HTMLDialogElement.prototype.showModal = function () { this.open = true; };
    w.HTMLDialogElement.prototype.close = function () {
      this.open = false;
      this.dispatchEvent(new w.Event('close'));
    };
    return { w, api, config, doc: w.document };
  }
  test(file + ': honors folder order, native destinations and active sections', () => {
    const { w, api, config, doc } = fixture();
    try {
      const instance = api.mount(config);
      const { panel, trigger, list } = instance;
      assert.equal(api.mount(config), instance);
      assert.equal(list.hidden, true);
      const links = [...panel.querySelectorAll('a')];
      assert.deepEqual(links.map(a => a.textContent), ['Work', 'About', 'Press', 'Other']);
      assert.equal(links[1].target, '_blank');
      assert.ok(links[1].relList.contains('noopener') && links[1].relList.contains('nofollow'));
      trigger.click();
      assert.equal(panel.open, true);
      assert.equal(links[0].getAttribute('aria-current'), 'location');
      panel.close();
      assert.equal(doc.activeElement, trigger);
      w.history.pushState({}, '', '/about#press');
      instance.show();
      assert.equal(panel.querySelector('[aria-current]'), links[2]);
      panel.querySelector('button').click();
      assert.equal(trigger.getAttribute('aria-expanded'), 'false');
      instance.show();
      w.dispatchEvent(new w.Event('pagehide'));
      assert.equal(panel.open, false);
      api.destroy();
      assert.equal(list.hidden, false);
      assert.equal(doc.querySelector('dialog'), null);
      assert.equal(doc.querySelector('.cb-header--ready'), null);
    } finally { w.close(); }
  });
  test(file + ': missing folder preserves native menu, optional configuration is idempotent', () => {
    const { w, api, config, doc } = fixture();
    try {
      config.groups[1].folder = 'missing';
      assert.equal(api.mount(config), null);
      assert.equal(doc.querySelector('nav').hidden, false);
      config.groups[1].optional = true;
      w.CB_HEADER_CONFIG = config;
      doc.dispatchEvent(new w.Event('DOMContentLoaded'));
      w.eval(code);
      assert.equal(doc.querySelectorAll('dialog').length, 1);
      assert.equal(doc.querySelector('dialog nav:nth-child(2)').getAttribute('aria-label'), 'Renamed');
    } finally { w.close(); }
  });
}
