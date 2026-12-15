/* Optional header navigation. The site owns placement, labels and presentation. */
(function (window, document) {
  'use strict';
  if (window.CollectionBlocksHeader) return;

  let current;
  const path = value => value.replace(/\/+$/, '') || '/';

  function node(tag, part, label) {
    const el = document.createElement(tag);
    el.className = 'cb-header__' + part;
    if (label) el.setAttribute('aria-label', label);
    return el;
  }

  function button(part, text, label) {
    const el = node('button', part, label || text);
    el.type = 'button';
    el.textContent = text;
    return el;
  }

  function linkFrom(source) {
    const href = source.getAttribute('href');
    const text = source.textContent.trim();
    if (!href || !text) return null;
    let url;
    try { url = new URL(href, document.baseURI); } catch { return null; }
    if (!['http:', 'https:', 'mailto:', 'tel:'].includes(url.protocol)) return null;
    const link = node('a', 'link');
    link.textContent = text;
    link.setAttribute('href', href);
    if (source.target) link.target = source.target;
    link.rel = source.rel;
    if (link.target === '_blank') link.relList.add('noopener');
    return link;
  }

  function mount(options) {
    if (!options || !window.HTMLDialogElement?.prototype.showModal) return null;
    const header = document.querySelector(options.header || '#header');
    const list = header?.querySelector(options.source || '.header-display-desktop .header-nav-list');
    const slot = options.slot ? header?.querySelector(options.slot) : list?.parentElement;
    if (!list || !slot || !options.groups?.length) return null;
    if (current?.list === list) return current;
    const panel = node('dialog', 'panel', options.label || 'Navigation');
    panel.id = options.id || 'cb-header-menu';
    if (document.getElementById(panel.id) && current?.panel.id !== panel.id) return null;
    const content = node('div', 'content');
    const folders = Array.from(list.querySelectorAll('.header-nav-folder-content'));
    const used = new Set();

    function group(key, label, sources) {
      const nav = node('nav', 'group', label);
      nav.classList.add('cb-header__group--' + key);
      for (const source of sources) {
        if (used.has(source)) continue;
        const link = linkFrom(source);
        if (!link) continue;
        used.add(source);
        nav.append(link);
      }
      if (nav.children.length) content.append(nav);
      return nav.children.length;
    }

    for (const item of options.groups) {
      if (!/^[a-z][\w-]*$/i.test(item.key) || !item.label) return null;
      const folder = folders.find(el => el.id === item.folder);
      const links = item.folder ? folder?.querySelectorAll('a[href]') :
        list.querySelectorAll(':scope > .header-nav-item:not(.header-nav-item--folder) > a[href]');
      if (!group(item.key, item.label, links || []) && !item.optional) return null;
    }
    // Keep additional folders and top-level destinations reachable after edits.
    for (const folder of folders) {
      const title = folder.parentElement.querySelector('.header-nav-folder-title');
      group('extra', title?.textContent.trim() || folder.id, folder.querySelectorAll('a[href]'));
    }
    group('extra', options.label || 'Navigation', Array.from(list.querySelectorAll('a[href]'))
      .filter(a => !options.exclude || !a.matches(options.exclude)));
    if (!content.children.length) return null;

    const trigger = button('trigger', options.openText || 'Menu', options.openLabel);
    const close = button('close', options.closeText || 'Close', options.closeLabel);
    trigger.setAttribute('aria-haspopup', 'dialog');
    trigger.setAttribute('aria-controls', panel.id);
    trigger.setAttribute('aria-expanded', 'false');
    close.autofocus = true;
    panel.append(close, content);

    function markActive() {
      const here = path(window.location.pathname);
      let active, rank = 0;
      for (const link of content.querySelectorAll('a')) {
        link.removeAttribute('aria-current');
        if (link.origin !== window.location.origin) continue;
        const dest = path(link.pathname);
        const aliases = options.sections?.[dest] || [];
        const score = link.hash ? (dest === here && link.hash === window.location.hash ? 3 : 0) :
          dest === here ? 2 : aliases.some(s => here === s || here.startsWith(s + '/')) ? 1 : 0;
        if (score > rank) { active = link; rank = score; }
      }
      if (active) active.setAttribute('aria-current', rank === 1 ? 'location' : 'page');
    }

    function align() {
      const box = trigger.getBoundingClientRect();
      panel.style.setProperty('--cb-trigger-x', box.left + 'px');
      panel.style.setProperty('--cb-trigger-y', box.top + 'px');
      panel.style.setProperty('--cb-menu-top', header.getBoundingClientRect().bottom + 'px');
    }

    const observer = window.ResizeObserver && new window.ResizeObserver(align);
    function finish() {
      if (panel.open || trigger.getAttribute('aria-expanded') !== 'true') return;
      window.removeEventListener('resize', align);
      observer?.disconnect();
      trigger.setAttribute('aria-expanded', 'false');
      header.classList.remove('cb-header--open');
      trigger.focus({ preventScroll: true });
    }
    function hide() {
      if (panel.open) panel.close();
      finish();
    }
    function show() {
      if (panel.open || !panel.isConnected) return;
      markActive();
      panel.showModal();
      trigger.setAttribute('aria-expanded', 'true');
      header.classList.add('cb-header--open');
      content.scrollTop = 0;
      align();
      window.addEventListener('resize', align);
      observer?.observe(header);
    }
    trigger.addEventListener('click', show);
    close.addEventListener('click', hide);
    panel.addEventListener('click', event => {
      if (event.target === panel || event.target.closest('a')) hide();
    });
    panel.addEventListener('close', finish);

    current?.destroy();
    const hidden = list.hidden;
    document.body.append(panel);
    slot.append(trigger);
    list.hidden = true;
    header.classList.add('cb-header--ready');
    window.addEventListener('pagehide', hide);
    function destroy() {
      if (current?.panel !== panel) return;
      hide();
      window.removeEventListener('pagehide', hide);
      panel.remove();
      trigger.remove();
      list.hidden = hidden;
      header.classList.remove('cb-header--ready');
      current = null;
    }
    current = { list, panel, trigger, show, hide, destroy };
    return current;
  }

  window.CollectionBlocksHeader = { mount, destroy: () => current?.destroy() };
  const boot = () => mount(window.CB_HEADER_CONFIG);
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot, { once: true });
  else boot();
})(window, document);
