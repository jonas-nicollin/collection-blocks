/* Optional sharing control: native share sheet, clipboard, then selectable URL. */
(function () {
  'use strict';
  if (window.CollectionBlocksShare) return;
  var queued = false;
  function urlFor(host, cfg) {
    var value = typeof cfg.url === 'function' ? cfg.url(host) : cfg.url;
    var owner = host.closest('[data-cb-share-url]');
    value = value || owner?.dataset.cbShareUrl || host.getAttribute('href') || location.href;
    var url = new URL(value, location.href);
    if (!/^https?:$/.test(url.protocol)) throw new Error('Unsupported share URL');
    return url.href;
  }
  function mount(host, cfg) {
    if (host.querySelector(':scope > .cb-share')) return;
    var box = document.createElement('div'); box.className = 'cb-share';
    var button = document.createElement('button'); button.type = 'button';
    button.className = 'cb-share__button';
    button.setAttribute('aria-label', cfg.label || 'Partager');
    var icon = document.createElement('span'); icon.className = 'cb-icon cb-share__icon';
    icon.setAttribute('aria-hidden', 'true'); icon.textContent = cfg.icon || 'share';
    button.append(icon);
    var status = document.createElement('span'); status.className = 'cb-share__status';
    status.setAttribute('role', 'status');
    button.addEventListener('click', async function(event) {
      event.preventDefault(); event.stopPropagation(); status.textContent = '';
      var url, title;
      try {
        url = urlFor(host, cfg);
        title = typeof cfg.title === 'function' ? cfg.title(host) : cfg.title;
        title = title || host.closest('[data-cb-share-title]')?.dataset.cbShareTitle || document.title;
        if (cfg.nativeShare !== false && navigator.share) {
          try { await navigator.share({ title: title, url: url }); return; }
          catch (error) { if (error.name === 'AbortError') return; }
        }
        await navigator.clipboard.writeText(url);
        status.textContent = cfg.copiedLabel || 'Lien copié';
      } catch (_) {
        if (!url) { status.textContent = cfg.errorLabel || 'Partage indisponible'; return; }
        var input = box.querySelector('input') || document.createElement('input');
        input.className = 'cb-share__url'; input.readOnly = true;
        input.setAttribute('aria-label', cfg.copyLabel || 'Lien à copier');
        input.value = url; box.append(input); input.focus(); input.select();
        status.textContent = cfg.copyLabel || 'Copiez ce lien';
      }
    });
    box.append(button, status); host.append(box);
  }
  function refresh() {
    queued = false;
    (window.CB_SHARE_CONFIGS || []).forEach(function(cfg) {
      if (cfg.enabled === false || !cfg.target) return;
      document.querySelectorAll(cfg.target).forEach(function(host) { mount(host, cfg); });
    });
  }
  var observer = new MutationObserver(function() {
    if (!queued) { queued = true; requestAnimationFrame(refresh); }
  });
  observer.observe(document.documentElement, { childList: true, subtree: true });
  window.CollectionBlocksShare = { refresh: refresh, destroy: function() { observer.disconnect(); } };
  refresh();
})();
