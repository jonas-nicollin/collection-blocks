/* Optional asset loading by actual page targets. Site URLs and dependencies stay in configuration. */
(function() {
  'use strict';
  if (window.CollectionBlocksLoader) return;
  var assets = new Map(), jobs = new WeakMap(), scheduled = false;
  function asset(entry) {
    var url = new URL(entry.url, location.href).href;
    if (assets.has(url)) return assets.get(url);
    var promise = new Promise(function(resolve, reject) {
      var css = entry.type === 'style';
      var existing = Array.from(document.querySelectorAll(css ? 'link[rel="stylesheet"]' : 'script[src]'))
        .find(function(el) { return (css ? el.href : el.src) === url; });
      // Configurations must not also include the same parser-loaded assets.
      if (existing && !existing.dataset.cbLoading) { resolve(); return; }
      var el = existing || document.createElement(css ? 'link' : 'script');
      el.dataset.cbLoading = 'true';
      if (css) { el.rel = 'stylesheet'; el.href = url; }
      else { el.src = url; el.async = false; }
      var timeout = setTimeout(function() { fail(); }, 20000);
      function fail() {
        clearTimeout(timeout); el.remove(); assets.delete(url);
        reject(new Error('Asset unavailable: ' + url));
      }
      el.addEventListener('load', function() {
        clearTimeout(timeout); delete el.dataset.cbLoading; resolve();
      }, { once: true });
      el.addEventListener('error', fail, { once: true });
      if (!existing) document.head.append(el);
    });
    assets.set(url, promise); return promise;
  }
  function matches(config) {
    return config.enabled !== false &&
      (config.bodyClasses || []).every(function(cls) { return document.body?.classList.contains(cls); }) &&
      (!config.selector || !!document.querySelector(config.selector));
  }
  async function run(config) {
    if (!matches(config) || jobs.has(config)) return;
    jobs.set(config, 'loading');
    try {
      // Order is intentional: adapters must be available before a block mounts.
      for (var entry of config.assets || []) await asset(entry);
      jobs.set(config, 'ready');
      if (typeof config.onReady === 'function') config.onReady();
      document.dispatchEvent(new CustomEvent('cb:assets-ready', { detail: { key: config.key } }));
    } catch (error) {
      jobs.set(config, 'failed');
      console.warn('[Collection Blocks loader]', config.key, error);
    }
  }
  function refresh(options) {
    (window.CB_LOADER_CONFIGS || []).forEach(function(config) {
      if (options?.retry && jobs.get(config) === 'failed') jobs.delete(config);
      run(config);
    });
  }
  function schedule() {
    if (scheduled) return; scheduled = true;
    requestAnimationFrame(function() { scheduled = false; refresh(); });
  }
  new MutationObserver(schedule).observe(document.documentElement,
    { childList: true, subtree: true, attributes: true, attributeFilter: ['class'] });
  document.addEventListener('DOMContentLoaded', schedule);
  document.addEventListener('mercury:load', function() { refresh({ retry: true }); });
  window.CollectionBlocksLoader = { load: asset, refresh: refresh };
  schedule();
})();
