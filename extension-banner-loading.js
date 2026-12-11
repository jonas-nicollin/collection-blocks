/* Header module: prepare only configured collection banners before the body finishes parsing. */
(function() {
  'use strict';
  if (window.CollectionBlocksBannerLoading) return;
  var requests = new Map(), observer, timeout, active;
  var widths = [750, 1000, 1500, 2500];
  function path() { return location.pathname.replace(/\/$/, '') || '/'; }
  function preload(source, cfg) {
    var url = new URL(source, location.href);
    if (!/^https?:$/.test(url.protocol)) return;
    url.search = '';
    var href = url.href + '?format=' + (cfg.fallbackWidth || 1500) + 'w';
    if (Array.from(document.querySelectorAll('link[rel="preload"][as="image"]'))
        .some(function(el) { return el.href === href; })) return;
    var link = document.createElement('link'); link.rel = 'preload'; link.as = 'image';
    link.href = href; link.fetchPriority = 'high';
    link.imageSrcset = widths.map(function(w) { return url.href + '?format=' + w + 'w ' + w + 'w'; }).join(', ');
    link.imageSizes = cfg.sizes || '100vw'; link.dataset.cbBannerPreload = '';
    document.head.append(link);
  }
  function release() {
    if (observer) observer.disconnect(); observer = null;
    clearTimeout(timeout);
    document.documentElement.removeAttribute('data-cb-banner-pending');
  }
  function start() {
    release();
    active = (window.CB_BANNER_LOADING_CONFIGS || []).find(function(cfg) {
      return cfg.enabled !== false && new RegExp(cfg.pathPattern).test(path());
    });
    if (!active || document.querySelector('.sqs-edit-mode-active, .squarespace-edit-mode-active')) return;
    var cfg = active, requestPath = path();
    if (cfg.reserveWhen !== 'source' || cfg.imageSource === 'thumbnail') {
      document.documentElement.dataset.cbBannerPending = cfg.key;
    }
    timeout = setTimeout(release, 8000); // Fail open when the block or its media cannot load.
    if (cfg.imageSource === 'thumbnail' && !requests.has(requestPath)) {
      var provided = typeof cfg.thumbnailRequest === 'function'
        ? cfg.thumbnailRequest(requestPath) : null;
      var request = (provided ? Promise.resolve(provided) :
        fetch(requestPath + '?format=json', { credentials: 'same-origin' })
          .then(function(response) { if (!response.ok) throw new Error('Banner source unavailable'); return response.json(); }))
        .then(function(json) {
          if (!json?.item?.assetUrl) throw new Error('Banner image missing');
          if (json.item.fullUrl && new URL(json.item.fullUrl, location.href).pathname.replace(/\/$/, '') !== requestPath) {
            throw new Error('Banner source does not match the current page');
          }
          if (path() === requestPath) preload(json.item.assetUrl, cfg);
          return json;
        }).catch(function() { if (path() === requestPath) release(); return null; });
      requests.set(requestPath, request);
    }
    function inspect() {
      if (path() !== requestPath || document.querySelector('.sqs-edit-mode-active, .squarespace-edit-mode-active')) { release(); return; }
      if (cfg.readySelector && document.querySelector(cfg.readySelector)) { release(); return; }
      if (cfg.imageSource !== 'thumbnail') {
        var img = document.querySelector(cfg.imageSelector);
        var source = img && (img.getAttribute('data-src') || img.getAttribute('data-image') || img.getAttribute('src'));
        if (source) {
          if (cfg.reserveWhen === 'source') document.documentElement.dataset.cbBannerPending = cfg.key;
          preload(source, cfg);
        } else if (cfg.videoSelector && document.querySelector(cfg.videoSelector)) {
          document.documentElement.dataset.cbBannerPending = cfg.key;
        } else if (document.readyState !== 'loading') { release(); }

      }
    }
    observer = new MutationObserver(inspect);
    observer.observe(document.documentElement, { childList: true, subtree: true, attributes: true, attributeFilter: ['class'] });
    inspect();
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', inspect, { once: true });
  }
  window.CollectionBlocksBannerLoading = { getThumbnail: function(url) {
    return requests.get(url.replace(/\/$/, '') || '/');
  }, refresh: start };
  document.addEventListener('blogBannerReady', function() {
    if (active?.readySelector && document.querySelector(active.readySelector)) release();
  });
  document.addEventListener('mercury:load', start);
  start();
})();
