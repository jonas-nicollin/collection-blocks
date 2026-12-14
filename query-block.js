(function () {
  'use strict';
  var nextFilterId = 0;

  /* ════════════════════════════════════
   * 0. UTILITAIRES
   * ════════════════════════════════════ */

  function noop() {}

  function getCollectionBlocks() {
    return window.CollectionBlocks || null;
  }

  function getCollectionUtils() {
    var cb = getCollectionBlocks();
    return cb && (cb.utils || cb);
  }

  function getCollectionBlocksDataAPI() {
    var cb = getCollectionBlocks();

    if (cb && cb.data && typeof cb.data.get === 'function') {
      return cb.data;
    }

    if (cb && typeof cb.get === 'function') {
      return cb;
    }

    return null;
  }

  function norm(str) {
    var utils = getCollectionUtils();
    if (utils && typeof utils.norm === 'function') return utils.norm(str);

    return String(str || '')
      .replace(/\u00A0/g, ' ').trim().toLowerCase()
      .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
      .replace(/[\u2019']/g, "'").replace(/&/g, 'and')
      .replace(/\s+/g, ' ').trim();
  }

  function slugify(str) {
    var utils = getCollectionUtils();
    if (utils && typeof utils.slugify === 'function') return utils.slugify(str);

    return norm(str).replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  }

  function cleanTextSpacing(text, preserveBreaks) {
    text = String(text || '')
      .replace(/\u00A0/g, ' ')
      .replace(/\r\n?/g, '\n');

    if (preserveBreaks) {
      return text
        .replace(/[ \t\f\v]+/g, ' ')
        .replace(/[ \t]*\n[ \t]*/g, '\n')
        .replace(/\n{3,}/g, '\n\n')
        .trim();
    }

    return text.replace(/\s+/g, ' ').trim();
  }

  function cleanHTML(str, options) {
    var utils = getCollectionUtils();
    if (utils && typeof utils.cleanHTML === 'function') return utils.cleanHTML(str, options);

    var d = document.createElement('div');
    d.innerHTML = String(str || '');
    return cleanTextSpacing(d.textContent || d.innerText || '', options && options.preserveLineBreaks);
  }

  function truncate(str, max, options) {
    var utils = getCollectionUtils();
    if (utils && typeof utils.truncate === 'function') return utils.truncate(str, max, options);

    var s = cleanHTML(str, options);
    if (!s || s.length <= max) return s;
    var cut = s.slice(0, max), sp = cut.lastIndexOf(' ');
    return (sp > 0 ? cut.slice(0, sp) : cut).trim() + '\u2026';
  }

  function uniqBy(arr, fn) {
    var seen = new Set();
    return arr.filter(function(x) {
      var k = fn(x);
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    });
  }

  function el(tag, attrs) {
    var utils = getCollectionUtils();
    if (utils && typeof utils.createEl === 'function') return utils.createEl(tag, attrs);

    var e = document.createElement(tag);
    if (attrs) Object.keys(attrs).forEach(function(k) {
      var v = attrs[k];
      if (v == null) return;
      if (k === 'class') e.className = v;
      else if (k === 'style') e.style.cssText = v;
      else if (k.indexOf('data-') === 0) e.setAttribute(k, v);
      else e[k] = v;
    });
    return e;
  }

  function setText(e, s) {
    e.textContent = s;
    return e;
  }

  function cardClassName(cfg) {
    if (!cfg) return '';
    if (cfg.cardClassName) return cfg.cardClassName;
    if (cfg.classes && typeof cfg.classes === 'object') {
      return cfg.classes.card || cfg.classes.cards || cfg.classes.item || '';
    }
    return '';
  }

  function qCardClass(shared, specific) {
    var utils = getCollectionUtils();
    if (utils && typeof utils.classNames === 'function') return utils.classNames(shared, specific);

    return [shared, specific].filter(Boolean).join(' ');
  }

  function addUiClasses(node, classes) {
    String(classes || '').split(/\s+/).forEach(function(cls) {
      if (cls) node.classList.add(cls);
    });
  }

  function removeUiClasses(node, classes) {
    String(classes || '').split(/\s+/).forEach(function(cls) {
      if (cls) node.classList.remove(cls);
    });
  }

  function toggleUiClasses(node, classes, force) {
    String(classes || '').split(/\s+/).forEach(function(cls) {
      if (cls) node.classList.toggle(cls, force);
    });
  }

  function withUiState(baseClasses, stateClasses, enabled) {
    return baseClasses + (enabled ? ' ' + stateClasses : '');
  }

  var CLS_LOADER = 'cb-loader qb-loader';
  var CLS_LOADER_TEXT = 'cb-loader--text qb-loader--text';
  var CLS_LOADER_DOT = 'cb-loader__dot qb-loader__dot';
  var CLS_FILTERS_WRAPPER = 'cb-filters-wrapper qb-filters-wrapper';
  var CLS_FILTERS_WRAPPER_STICKY = 'cb-filters-wrapper--sticky qb-filters-wrapper--sticky';
  var CLS_FILTERS_WRAPPER_STUCK = 'cb-filters-wrapper--is-sticky qb-filters-wrapper--is-sticky';
  var CLS_FILTERS = 'cb-filters qb-filters';
  var CLS_FILTERS_MOBILE_MODE = 'cb-filters--mobile-mode qb-filters--mobile-mode';
  var CLS_FILTERS_SECONDARY = 'cb-filters-secondary qb-filters-secondary';
  var CLS_FILTER_GROUP = 'cb-filter-group qb-filter-group';
  var CLS_FILTER_GROUP_PILLS = 'cb-filter-group--pills qb-filter-group--pills';
  var CLS_FILTER_GROUP_DROPDOWN = 'cb-filter-group--dropdown qb-filter-group--dropdown';
  var CLS_FILTER_GROUP_CATS = 'cb-filter-group--cats qb-filter-group--cats';
  var CLS_FILTER_GROUP_TAG = 'cb-filter-group--tag qb-filter-group--tag';
  var CLS_FILTER_GROUP_SEARCH = 'cb-filter-group--search qb-filter-group--search';
  var CLS_FILTER_GROUP_TABS = 'cb-filter-group--tabs qb-filter-group--tabs';
  var CLS_FILTER_LABEL = 'cb-filter-label qb-filter-label';
  var CLS_FILTER_BTN = 'cb-filter-btn qb-filter-btn';
  var CLS_FILTER_BTN_ACTIVE = 'cb-filter-btn--active qb-filter-btn--active';
  var CLS_FILTER_SELECT = 'cb-filter-select qb-filter-select';
  var CLS_FILTER_SEARCH = 'cb-filter-search qb-filter-search';
  var CLS_TAB_BTN = 'cb-tab-btn qb-tab-btn';
  var CLS_TAB_BTN_ACTIVE = 'cb-tab-btn--active qb-tab-btn--active';
  var CLS_CLEAR_ALL = 'cb-clear-all qb-clear-all';
  var CLS_CLEAR_ALL_PANEL = 'cb-clear-all--panel qb-clear-all--panel';
  var CLS_ICON = 'cb-icon qb-icon';
  var CLS_ICON_BTN = 'cb-icon-btn qb-icon-btn';
  var CLS_MOBILE_PANEL = 'cb-mobile-panel qb-mobile-panel';
  var CLS_MOBILE_PANEL_OPEN = 'cb-mobile-panel--open qb-mobile-panel--open';
  var CLS_MOBILE_PANEL_INNER = 'cb-mobile-panel__inner qb-mobile-panel__inner';
  var CLS_MOBILE_PANEL_HEADER = 'cb-mobile-panel__header qb-mobile-panel__header';
  var CLS_MOBILE_PANEL_CLOSE = 'cb-mobile-panel__close qb-mobile-panel__close';
  var CLS_MOBILE_FILTERS_ZONE = 'cb-mobile-filters-zone qb-mobile-filters-zone';
  var CLS_BACKDROP = 'cb-backdrop qb-backdrop';
  var CLS_BACKDROP_VISIBLE = 'cb-backdrop--visible qb-backdrop--visible';
  var CLS_PANEL_OPEN_BODY = 'cb-panel-open qb-panel-open';
  var CLS_MOBILE_TOGGLE = 'cb-mobile-toggle qb-mobile-toggle';
  var CLS_MOBILE_TOGGLE_BADGE = 'cb-mobile-toggle__badge qb-mobile-toggle__badge';
  var CLS_TABS_ROW = 'cb-tabs-row qb-tabs-row';
  var CLS_TAB_INTRO = 'cb-tab-intro qb-tab-intro';
  var CLS_TAB_INTRO_HEADING = 'cb-tab-intro__heading qb-tab-intro__heading';
  var CLS_TAB_INTRO_TEXT = 'cb-tab-intro__text qb-tab-intro__text';
  var CLS_TAB_INTRO_LINK = 'cb-tab-intro__link qb-tab-intro__link';
  var CLS_MOBILE_FILTER_ROW = 'cb-mobile-filter-row qb-mobile-filter-row';

  function parseTag(tag) {
    var raw = String(tag || ''), idx = raw.indexOf(':');
    if (idx === -1) return { prefix: null, value: raw.trim() };
    return { prefix: raw.slice(0, idx).trim(), value: raw.slice(idx + 1).trim() };
  }

  function getTagValuesByPrefix(item, prefix) {
    var utils = getCollectionUtils();
    if (utils && typeof utils.getTagValuesByPrefix === 'function') {
      return utils.getTagValuesByPrefix(item, prefix);
    }

    var pn = norm(String(prefix).replace(/:$/, ''));
    return (item.tags || []).reduce(function(acc, tag) {
      var p = parseTag(tag);
      if (p.prefix && norm(p.prefix) === pn && p.value) acc.push(p.value);
      return acc;
    }, []);
  }

  function applyCustomOrder(vals, order) {
    if (!Array.isArray(order) || !order.length) return vals;
    var orderMap = new Map(order.map(function(v, i) { return [norm(v), i]; }));
    return vals.slice().sort(function(a, b) {
      var ai = orderMap.has(norm(a)) ? orderMap.get(norm(a)) : 9999;
      var bi = orderMap.has(norm(b)) ? orderMap.get(norm(b)) : 9999;
      if (ai !== bi) return ai - bi;
      return norm(a).localeCompare(norm(b));
    });
  }

  function normalizePrefixes(tagPrefixes, globalLayout) {
    if (!Array.isArray(tagPrefixes)) return [];
    return tagPrefixes.map(function(p) {
      if (typeof p === 'string') {
        return {
          prefix: p,
          layout: globalLayout || 'pills',
          showLabel: true,
          order: null,
          direction: null,
          filterFormat: null,
          filterGranularity: null,
        };
      }
      return {
        prefix:       p.prefix,
        layout:       p.layout       || globalLayout || 'pills',
        showLabel:    p.showLabel    !== false,
        hidden:       p.hidden === true,
        labelPosition: p.labelPosition || null,
        order:        p.order        || null,
        direction:    p.direction    || p.sortDirection || null,
        filterFormat: p.filterFormat || null,
        filterGranularity: p.filterGranularity || null,
        includeAny: p.includeAny === true,
        anyLabel: p.anyLabel || null,
        label: p.label || p.prefix,
        allLabel: p.allLabel || null,
        values: Array.isArray(p.values) ? p.values : null,
      };
    });
  }

  function shuffle(arr) {
    var a = arr.slice();
    for (var i = a.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var tmp = a[i];
      a[i] = a[j];
      a[j] = tmp;
    }
    return a;
  }

  /* ════════════════════════════════════
   * 1. LOADER
   * ════════════════════════════════════ */

  function injectLoaderStyles() {
    if (document.getElementById('qb-loader-styles')) return;
    var css = [
      '.cb-loader.qb-loader{display:flex;align-items:center;justify-content:center;gap:16px;padding:3rem 1rem;min-height:6rem}',
      '.cb-loader__dot.qb-loader__dot{width:4px;height:4px;border-radius:50%;background:var(--paragraphMediumColor,currentColor);opacity:.2;animation:qb-pulse 1.2s infinite ease-in-out}',
      '.cb-loader__dot.qb-loader__dot:nth-child(1){animation-delay:0s}',
      '.cb-loader__dot.qb-loader__dot:nth-child(2){animation-delay:.4s}',
      '.cb-loader__dot.qb-loader__dot:nth-child(3){animation-delay:.8s}',
      '@keyframes qb-pulse{0%,100%{opacity:.2}33%{opacity:.7}66%{opacity:.4}}',
      '.cb-loader--text.qb-loader--text{display:block;opacity:.5;text-align:center;padding:3rem 1rem}',
    ].join('');
    var s = document.createElement('style');
    s.id = 'qb-loader-styles';
    s.textContent = css;
    document.head.appendChild(s);
  }

  function buildLoader(loadingText) {
    if (loadingText) return setText(el('div', {
      class: CLS_LOADER + ' ' + CLS_LOADER_TEXT,
      'aria-live': 'polite',
    }), loadingText);

    var w = el('div', {
      class: CLS_LOADER,
      role: 'status',
      'aria-label': 'Chargement',
    });

    for (var i = 0; i < 3; i++) {
      w.appendChild(el('span', {
        class: CLS_LOADER_DOT,
        'aria-hidden': 'true',
      }));
    }

    return w;
  }

  /* ════════════════════════════════════
   * 2. FETCH & CACHE
   * ════════════════════════════════════ */


    function stripItemFields(items, fields) {
    if (!Array.isArray(fields) || !fields.length) return items;

    return (Array.isArray(items) ? items : []).map(function(item) {
      if (!item || typeof item !== 'object') return item;

      var clone = Object.assign({}, item);

      fields.forEach(function(field) {
        delete clone[field];
      });

      return clone;
    });
  }

  function ensureJson(url) {
    if (!url) return url;
    return url.indexOf('format=json') !== -1
      ? url
      : (url.indexOf('?') !== -1 ? url + '&format=json' : url + '?format=json');
  }

function pickCollectionOptions(obj) {
  var out = {};
  var allowed = [
    'devMode',
    'useStaticInDevMode',
    'dataUrl',
    'jsonUrl',
    'staticUrl',
    'sourceUrl',
    'cache',
    'noCache',
    'forceRefresh',
    'refresh',
    'bypassCache',
    'bustCache',
    'memoryCache',
    'sessionCache',
    'credentials',
  ];

  if (!obj || typeof obj !== 'object') return out;

  allowed.forEach(function(key) {
    if (obj[key] !== undefined) out[key] = obj[key];
  });

  return out;
}

function buildCollectionOptions(maxPages, useSession, ttl, stripFields, extraOptions) {
  return Object.assign({
    maxPages: maxPages || 1,
    ttl: ttl || 300,
    memoryCache: true,
    sessionCache: useSession !== false,
    credentials: 'same-origin',
    stripFields: stripFields || [],
  }, extraOptions || {});
}

async function fetchCollectionState(path, maxPages, useSession, ttl, stripFields, extraOptions) {
  var dataApi = getCollectionBlocksDataAPI();

  if (!dataApi || typeof dataApi.get !== 'function') {
    throw new Error('CollectionBlocks requis pour Query Block');
  }

  var options = buildCollectionOptions(maxPages, useSession, ttl, stripFields, extraOptions);

  if (typeof dataApi.getState === 'function') {
    return dataApi.getState(path, options);
  }

  return dataApi.get(path, options).then(function(items) {
    return {
      items: items,
      pagesLoaded: Number(maxPages || 1),
      complete: maxPages === 'all',
      fetchError: null,
      hasNext: maxPages !== 'all',
    };
  });
}

  /* ════════════════════════════════════
   * 3. MAPPING
   * ════════════════════════════════════ */

  function mapItem(raw, sourcePath) {
    var assetUrl = raw.assetUrl || (raw.asset && raw.asset.url) || null;
    var fp = raw.mediaFocalPoint;

    var focalPoint = (fp && typeof fp.x === 'number' && typeof fp.y === 'number')
      ? (Math.round(fp.x * 100) + '% ' + Math.round(fp.y * 100) + '%')
      : '50% 50%';

    var loc = raw.location;
    var media = (Array.isArray(raw.media) ? raw.media : []).map(function(entry) {
      if (!entry || typeof entry !== 'object') return null;

      var mediaFp = entry.mediaFocalPoint;
      var mediaFocalPoint = (mediaFp && typeof mediaFp.x === 'number' && typeof mediaFp.y === 'number')
        ? (Math.round(mediaFp.x * 100) + '% ' + Math.round(mediaFp.y * 100) + '%')
        : focalPoint;
      var videoUrl = entry.url || entry.src || '';
      var imageUrl = entry.assetUrl || entry.posterUrl || '';
      var inferredType = videoUrl ? 'video' : (imageUrl ? 'image' : '');

      if (!inferredType) return null;

      return {
        type: entry.type || inferredType,
        url: videoUrl,
        assetUrl: entry.assetUrl || '',
        posterUrl: entry.posterUrl || assetUrl || '',
        focalPoint: mediaFocalPoint,
        mimeType: entry.mimeType || '',
        aspectRatio: Number(entry.aspectRatio) || null,
        durationSeconds: Number(entry.durationSeconds) || null,
        autoplay: entry.autoplay !== false,
        muted: entry.muted !== false,
        loop: entry.loop !== false,
        controls: entry.controls === true,
        loading: entry.loading || 'lazy',
      };
    }).filter(Boolean);

    var item = {
      id:           raw.id,
      sourcePath:   sourcePath,
      selectionSource: raw.selectionSource || '',
      title:        cleanHTML(raw.title || ''),
      fullUrl:      raw.fullUrl || (sourcePath + '/' + (raw.urlId || '')),
      sourceUrl:    raw.sourceUrl || '',
      urlId:        raw.urlId || '',
      assetUrl:     assetUrl,
      focalPoint:   focalPoint,
      imageDimensions: getCollectionUtils().getImageDimensions
        ? getCollectionUtils().getImageDimensions(raw) : null,
      media:        media,
      categories:   (raw.categories || []).map(cleanHTML).filter(Boolean),
      tags:         (raw.tags || []).map(cleanHTML).filter(Boolean),
      excerpt:      truncate(raw.excerpt || raw.body || '', 160, { preserveLineBreaks: true }),
      excerptRaw:   raw.excerpt || raw.body || '',
      location:     loc ? cleanHTML(loc.addressTitle || loc.addressLine1 || '') : '',
      price:        raw.price && typeof raw.price === 'object'
        ? Object.assign({}, raw.price)
        : null,
      displayIndex: Number(raw.displayIndex != null ? raw.displayIndex : 999999),
      publishOn:    Number(raw.publishOn || 0),
      timestamp:    Number(raw.startDate || raw.publishOn || raw.addedOn || raw.updatedOn || 0),
    };
    // Optional Collection Data venue metadata is consumed by site projections.
    // Keep it separate from the card's display-only location string.
    if (raw.venue && typeof raw.venue === 'object') item.venue = raw.venue;
    return item;
  }

  function getItemLink(item) {
    return item && (item.sourceUrl || item.fullUrl) || '';
  }

  function getConfiguredItemLink(item, cfg) {
    var linkCfg = cfg && cfg.display && cfg.display.link;
    if (!linkCfg || typeof linkCfg !== 'object') return getItemLink(item);

    var field = String(linkCfg.field || '').trim();
    var configuredValue = field && item ? item[field] : '';
    if (configuredValue) return configuredValue;

    return linkCfg.fallback === false ? '' : getItemLink(item);
  }

  /* ════════════════════════════════════
   * 4. FILTRAGE
   * ════════════════════════════════════ */

  function matchesCats(item, cats) {
    return !cats || !cats.length || item.categories.some(function(c) {
      return cats.some(function(w) {
        return norm(w) === norm(c);
      });
    });
  }

  function matchesConfiguredTagValue(item, tagValue) {
    if (!tagValue || !tagValue.prefix) return false;

    var expectedDatePart = getISODatePart(tagValue.value);
    return getTagValuesByPrefix(item, tagValue.prefix).some(function(value) {
      if (expectedDatePart) {
        var valueDatePart = getISODatePart(value);
        if (valueDatePart && valueDatePart === expectedDatePart) return true;
      }

      return norm(value) === norm(tagValue.value);
    });
  }

  function getConfiguredDateStatus(item, definition, cfg) {
    var utils = getCollectionUtils();
    if (!utils || typeof utils.getDateStatus !== 'function') return null;

    var def = definition && typeof definition === 'object' ? definition : {};
    var options = {
      prefix: def.prefix || def.tagPrefix || 'Date',
    };

    if (def.endOverridePrefix) {
      options.endOverridePrefix = def.endOverridePrefix;
    }

    if (QUERY_TZ) options.timeZone = QUERY_TZ;

    var dbg = cfg && cfg.debug;
    var mockDate = dbg && typeof dbg === 'object' ? dbg.mockDate : null;
    var parsedMockDate = parseISO(mockDate);

    if (parsedMockDate) {
      options.now = new Date(
        parsedMockDate.year,
        parsedMockDate.month,
        parsedMockDate.day,
        12,
        0,
        0,
        0
      );
    }

    return utils.getDateStatus(item, options);
  }

  function matchesConfiguredDateStatus(item, definition, cfg) {
    if (!definition) return true;

    var def = Array.isArray(definition)
      ? { include: definition }
      : (typeof definition === 'object' ? definition : { include: [definition] });
    var status = getConfiguredDateStatus(item, def, cfg);

    if (!status) return def.includeUndated === true;

    var include = Array.isArray(def.include) ? def.include.map(norm) : [];
    var exclude = Array.isArray(def.exclude) ? def.exclude.map(norm) : [];
    var normalizedStatus = norm(status);

    if (include.length && include.indexOf(normalizedStatus) === -1) return false;
    if (exclude.indexOf(normalizedStatus) !== -1) return false;
    return true;
  }

  function matchesConfiguredFilter(item, filter, cfg) {
    var selection = getCollectionBlocks() && getCollectionBlocks().selection;
    if (selection) {
      var context = {};
      if (QUERY_TZ) context.timeZone = QUERY_TZ;
      var mock = cfg && cfg.debug && parseISO(cfg.debug.mockDate);
      if (mock) context.now = new Date(mock.year, mock.month, mock.day, 12, 0, 0, 0);
      return selection.matchesConfigured(item, filter, context);
    }
    if (!filter) return true;

    var utils = getCollectionUtils();
    if (utils && typeof utils.isItemExcluded === 'function' && utils.isItemExcluded(item, filter)) return false;

    if (!matchesCats(item, filter.categories)) return false;
    if (filter.excludeCategories && filter.excludeCategories.length && matchesCats(item, filter.excludeCategories)) return false;

    if (filter.tagValues) {
      for (var i = 0; i < filter.tagValues.length; i++) {
        if (!matchesConfiguredTagValue(item, filter.tagValues[i])) return false;
      }
    }

    if (
      Array.isArray(filter.tagValuesAny) &&
      filter.tagValuesAny.length &&
      !filter.tagValuesAny.some(function(tagValue) {
        return matchesConfiguredTagValue(item, tagValue);
      })
    ) return false;

    if (!matchesConfiguredDateStatus(item, filter.dateStatus, cfg)) return false;

    return true;
  }

  function applyPreFilter(items, pf, cfg) {
    if (!pf) return items;

    return items.filter(function(item) { return matchesConfiguredFilter(item, pf, cfg); });
  }

  function applyTabFilter(items, tf, cfg) {
    if (!tf) return items;

    return items.filter(function(item) { return matchesConfiguredFilter(item, tf, cfg); });
  }

  var PUBLICATION_YEAR_FILTER_KEY = '__publicationYear';

  function getPublicationYear(item, options) {
    var selection = getCollectionBlocks() && getCollectionBlocks().selection;
    if (selection) return selection.publicationYear(item, options);
    var timestamp = Number(item.publishOn || 0);
    if (!Number.isFinite(timestamp) || timestamp <= 0) return null;
    var date = new Date(timestamp);
    if (Number.isNaN(date.getTime())) return null;
    try {
      return new Intl.DateTimeFormat('en', {
        year: 'numeric', timeZone: (options && options.timeZone) || 'UTC'
      }).format(date);
    } catch (_) {
      return String(date.getUTCFullYear());
    }
  }

  function matchesUIFilters(item, state, filters) {
    var selection = getCollectionBlocks() && getCollectionBlocks().selection;
    if (selection) return selection.matches(item, state, filters);
    if (state.category && !item.categories.some(function(c) {
      return norm(c) === norm(state.category);
    })) return false;

    var tags = state.tags || {};
    for (var prefix in tags) {
      if (!Object.prototype.hasOwnProperty.call(tags, prefix) || !tags[prefix]) continue;
      if (prefix === PUBLICATION_YEAR_FILTER_KEY && filters && filters.publicationYear) {
        if (getPublicationYear(item, filters.publicationYear) !== tags[prefix]) return false;
        continue;
      }
      if (!getTagValuesByPrefix(item, prefix).some(function(v) {
        if (tags[prefix] === '*') return true;
        var selectedDatePart = getISODatePart(tags[prefix]);
        if (selectedDatePart) {
          var valueDatePart = getISODatePart(v);
          if (valueDatePart && valueDatePart === selectedDatePart) return true;
        }

        return norm(v) === norm(tags[prefix]);
      })) return false;
    }

    if (state.search) {
      var q = norm(state.search);
      if (norm([item.title, item.excerpt, item.location].concat(item.categories, item.tags).join(' ')).indexOf(q) === -1) {
        return false;
      }
    }

    return true;
  }

  /* ════════════════════════════════════
   * 5. TRI
   * ════════════════════════════════════ */

  function tryNum(s) {
    var n = parseFloat(String(s || '').replace(',', '.'));
    return isFinite(n) ? n : null;
  }

  function tryISODateValue(s) {
    var raw = String(s || '').split('/')[0];
    var parsed = parseISO(raw);
    return parsed ? parsed.ts : null;
  }

  function sortItems(items, sort, state) {
    if (!sort) return items;

    var type = sort.type || 'collection';
    var dir = (sort.direction || 'asc') === 'desc' ? -1 : 1;

    if (type === 'random') return shuffle(items);

    return items.slice().sort(function(a, b) {
      if (type === 'date') return (a.timestamp - b.timestamp) * dir;
      if (type === 'title') return norm(a.title).localeCompare(norm(b.title)) * dir;
      if (type === 'category') return norm(a.categories[0] || '').localeCompare(norm(b.categories[0] || '')) * dir;

      if (typeof type === 'object' && type.tagPrefix) {
        function value(item) {
          var values = getTagValuesByPrefix(item, type.tagPrefix);
          if (sort.filterPrefix && state) {
            var day = state.tags && state.tags[sort.filterPrefix];
            values = values.filter(function(v) {
              return !day || [].concat(day).some(function(d) {
                return getISODatePart(v) === (getISODatePart(d) || d);
              });
            }).sort();
          }
          return values[0] || '';
        }
        var av = value(a), bv = value(b);
        var ad = tryISODateValue(av);
        var bd = tryISODateValue(bv);
        var an = tryNum(av);
        var bn = tryNum(bv);

        if (ad !== null && bd !== null) return (ad - bd) * dir;
        if (an !== null && bn !== null) return (an - bn) * dir;
        return norm(av).localeCompare(norm(bv)) * dir;
      }

      return (a.displayIndex - b.displayIndex) * dir;
    });
  }

  /* ════════════════════════════════════
   * 6. LAZY-LOAD
   * ════════════════════════════════════ */

  var IO_LAZY = ('IntersectionObserver' in window)
    ? new IntersectionObserver(function(entries, obs) {
        entries.forEach(function(entry) {
          if (!entry.isIntersecting) return;

          var img = entry.target;
          if (img.dataset.srcset) img.srcset = img.dataset.srcset;
          if (img.dataset.src) img.src = img.dataset.src;

          img.removeAttribute('data-src');
          img.removeAttribute('data-srcset');
          obs.unobserve(img);
        });
      }, { rootMargin: '300px 0px' })
    : null;

  var SRCSET_WIDTHS = [300, 500, 750, 1000, 1200, 1500, 2000, 2500];
var IMAGE_SIZE_PRESETS = {
  standard: '(max-width:640px) 100vw, (max-width:1024px) 50vw, 33vw',
  wide: '100vw'
};
var DEFAULT_IMAGE_SIZES = IMAGE_SIZE_PRESETS.standard;
function imagePriority(cfg, index, descriptor) {
  if (descriptor && descriptor.priority !== undefined) return descriptor.priority === true;
  var count = cfg && cfg.performance && cfg.performance.priorityImages;
  return index < (Number.isFinite(count) ? Math.max(0, count) : 3);
}
  var QB_HLS_PROMISE = null;
  var QB_VIDEO_OBSERVER = null;

  function getHlsScriptUrl() {
    return window.QUERY_BLOCK_HLS_URL || 'https://cdn.jsdelivr.net/npm/hls.js@1/dist/hls.light.min.js';
  }

  function loadHlsLibrary() {
    if (window.Hls) return Promise.resolve(window.Hls);
    if (QB_HLS_PROMISE) return QB_HLS_PROMISE;

    QB_HLS_PROMISE = new Promise(function(resolve, reject) {
      var script = document.createElement('script');
      script.src = getHlsScriptUrl();
      script.async = true;
      script.onload = function() { resolve(window.Hls || null); };
      script.onerror = function() { reject(new Error('Unable to load HLS playback support')); };
      document.head.appendChild(script);
    });

    return QB_HLS_PROMISE;
  }

  function playQueryVideo(video) {
    if (!video || video.dataset.qbVideoAutoplay !== 'true') return;
    var promise = video.play();
    if (promise && typeof promise.catch === 'function') promise.catch(noop);
  }

  function markQueryVideoReady(video) {
    if (!video) return;
    video.classList.remove('cb-card__video--failed', 'qb-card__video--failed');
    video.classList.add('cb-card__video--ready', 'qb-card__video--ready');
  }

  function markQueryVideoFailed(video) {
    if (!video) return;
    video.classList.remove('cb-card__video--ready', 'qb-card__video--ready');
    video.classList.add('cb-card__video--failed', 'qb-card__video--failed');
  }

  function bindQueryVideoState(video) {
    if (!video || video.__qbVideoStateBound) return;
    video.__qbVideoStateBound = true;
    video.addEventListener('loadeddata', function() { markQueryVideoReady(video); });
    video.addEventListener('playing', function() { markQueryVideoReady(video); });
    video.addEventListener('error', function() { markQueryVideoFailed(video); });
  }

  function canUseNativeHls(video) {
    if (!video || !video.canPlayType('application/vnd.apple.mpegurl')) return false;

    var userAgent = String(window.navigator && window.navigator.userAgent || '');
    var isSafari = /Safari/i.test(userAgent) && !/(?:Chrome|Chromium|CriOS|Edg|OPR|Android)/i.test(userAgent);
    return isSafari;
  }

  function activateQueryVideo(video) {
    if (!video || video.dataset.qbVideoActive === 'true') {
      playQueryVideo(video);
      return;
    }

    var src = video.dataset.qbVideoSrc || '';
    if (!src) return;

    video.dataset.qbVideoActive = 'true';

    if (!/\.m3u8(?:$|\?)/i.test(src) || canUseNativeHls(video)) {
      video.src = src;
      playQueryVideo(video);
      return;
    }

    loadHlsLibrary().then(function(Hls) {
      if (Hls && typeof Hls.isSupported === 'function' && Hls.isSupported()) {
        var hls = new Hls({ enableWorker: true, lowLatencyMode: false });
        video.__qbHls = hls;
        hls.loadSource(src);
        hls.attachMedia(video);
        hls.on(Hls.Events.MANIFEST_PARSED, function() { playQueryVideo(video); });
        hls.on(Hls.Events.ERROR, function(_, data) {
          if (!data || data.fatal !== true) return;
          markQueryVideoFailed(video);
          hls.destroy();
          video.__qbHls = null;
        });
        return;
      }

      video.src = src;
      playQueryVideo(video);
    }).catch(function() {
      video.src = src;
      playQueryVideo(video);
    });
  }

  function getQueryVideoObserver() {
    if (QB_VIDEO_OBSERVER || !('IntersectionObserver' in window)) return QB_VIDEO_OBSERVER;

    QB_VIDEO_OBSERVER = new IntersectionObserver(function(entries) {
      entries.forEach(function(entry) {
        var video = entry.target;
        if (entry.isIntersecting) activateQueryVideo(video);
        else video.pause();
      });
    }, { rootMargin: '400px 0px' });

    return QB_VIDEO_OBSERVER;
  }

  function observeQueryMedia(root) {
    var scope = root && root.querySelectorAll ? root : document;
    var videos = [];

    if (scope.matches && scope.matches('video[data-qb-video-src]')) videos.push(scope);
    Array.prototype.push.apply(videos, scope.querySelectorAll('video[data-qb-video-src]'));

    videos.forEach(function(video) {
      bindQueryVideoState(video);
      if (video.dataset.qbVideoObserved === 'true') return;
      video.dataset.qbVideoObserved = 'true';

      var observer = getQueryVideoObserver();
      if (observer) observer.observe(video);
      else activateQueryVideo(video);
    });
  }

  function buildImg(assetUrl, focalPoint, alt, options) {
  if (typeof options === 'boolean') options = { priority: options };
  options = options || {};
  var isPriority = options.priority === true;
  var utils = getCollectionUtils();
  var base = String(assetUrl || '').split('?')[0];
  var widths = Array.isArray(options.widths) && options.widths.length
    ? options.widths
    : SRCSET_WIDTHS;
  var preset = options.imagePreset || options.preset || 'standard';
  var sizes = options.sizes || options.imageSizes || IMAGE_SIZE_PRESETS[preset] || DEFAULT_IMAGE_SIZES;

  var srcset = (utils && typeof utils.buildSrcset === 'function')
    ? utils.buildSrcset(base, widths)
    : widths.map(function(w) {
      return base + '?format=' + w + 'w ' + w + 'w';
    }).join(', ');

  var fallbackSrc = base + '?format=' + Number(options.fallbackWidth || 750) + 'w';

  var wrap = el('div', { class: qCardClass('cb-card__img-wrap', 'qb-card__img-wrap') });
  if (options.ratio) wrap.style.setProperty('--cb-card-image-ratio', String(options.ratio));

  var img = el('img', {
    class: qCardClass('cb-card__img', 'qb-card__img'),
    alt: alt || '',
    sizes: sizes,
    decoding: 'async',
  });

  var dimensions = utils && utils.getImageDimensions ? utils.getImageDimensions(options) : null;
  if (dimensions) {
    img.setAttribute('width', String(dimensions.width));
    img.setAttribute('height', String(dimensions.height));
  }
  img.style.objectPosition = (utils && typeof utils.focalPoint === 'function')
    ? utils.focalPoint(focalPoint)
    : focalPoint;
    
    if (isPriority) {
      img.loading = 'eager';
  img.fetchPriority = 'high';
  img.srcset = srcset;
  img.src = fallbackSrc;
} else {
  img.fetchPriority = 'low';
  img.loading = 'lazy';

    if (IO_LAZY) {
      img.dataset.src = fallbackSrc;
      img.dataset.srcset = srcset;
      IO_LAZY.observe(img);
    } else {
      img.srcset = srcset;
      img.src = fallbackSrc;
    }
  }

  img.addEventListener('load', function() {
    img.classList.add('cb-card__img--loaded');
    img.classList.add('qb-card__img--loaded');
  }, { once: true });

  wrap.appendChild(img);
  return wrap;
}

  function buildMedia(item, cardIndex, cfg, descriptor) {
    descriptor = descriptor || {};
    var display = cfg && cfg.display ? cfg.display : {};
    var videoMedia = (item.media || []).find(function(entry) {
      return entry.type === 'video' && entry.url;
    });

    if (!videoMedia) {
      return item.assetUrl ? buildImg(item.assetUrl, item.focalPoint, item.title, {
        imageDimensions: item.imageDimensions,
        priority: imagePriority(cfg, cardIndex, descriptor),
        sizes: descriptor.sizes || descriptor.imageSizes || display.imageSizes,
        widths: descriptor.widths || descriptor.srcsetWidths || display.srcsetWidths,
        imagePreset: descriptor.imagePreset || display.imagePreset,
        ratio: descriptor.ratio || descriptor.imageRatio || display.imageRatio,
        fallbackWidth: descriptor.fallbackWidth || display.imageFallbackWidth
      }) : null;
    }

    var wrap = el('div', { class: qCardClass('cb-card__video-wrap', 'qb-card__video-wrap') });
    var ratio = descriptor.ratio || descriptor.mediaRatio || videoMedia.aspectRatio || display.imageRatio;
    if (ratio) wrap.style.setProperty('--cb-card-image-ratio', String(ratio));

    var posterUrl = videoMedia.posterUrl || item.assetUrl || '';
    if (posterUrl) {
      var poster = el('img', {
        class: qCardClass('cb-card__video-poster', 'qb-card__video-poster'),
        src: posterUrl,
        alt: '',
        decoding: 'async',
        loading: imagePriority(cfg, cardIndex, descriptor) ? 'eager' : 'lazy',
        'aria-hidden': 'true',
      });
      poster.style.objectPosition = videoMedia.focalPoint || item.focalPoint || '50% 50%';
      wrap.appendChild(poster);
    }

    var video = el('video', {
      class: qCardClass('cb-card__video', 'qb-card__video'),
      muted: '',
      loop: videoMedia.loop ? '' : null,
      playsinline: '',
      preload: 'none',
      poster: posterUrl,
      'aria-hidden': 'true',
      tabindex: '-1',
      'data-qb-video-src': videoMedia.url,
      'data-qb-video-autoplay': videoMedia.autoplay ? 'true' : 'false',
    });

    video.muted = videoMedia.muted !== false;
    video.defaultMuted = videoMedia.muted !== false;
    video.loop = videoMedia.loop !== false;
    video.playsInline = true;
    video.controls = videoMedia.controls === true;

    wrap.appendChild(video);
    observeQueryMedia(video);
    return wrap;
  }

  /* ════════════════════════════════════
   * 7. RENDU CARTE
   * ════════════════════════════════════ */

  var ROLE_CLASS = {
    media: qCardClass('cb-card__media', 'qb-card__media'),
    header: qCardClass('cb-card__header', 'qb-card__header'),
    body:  qCardClass('cb-card__body', 'qb-card__body'),
    meta:  qCardClass('cb-card__meta', 'qb-card__meta'),
    footer:qCardClass('cb-card__footer', 'qb-card__footer'),
  };

  function buildLabelNode(label, labelIcon) {
    if (labelIcon) {
      var ic = el('span', { class: 'ui-icon cb-card__tag-icon qb-card__tag-icon' });
      ic.textContent = labelIcon;
      return ic;
    }

    if (label) {
      var lbl = el('span', { class: qCardClass('cb-card__tag-label', 'qb-card__tag-label') });
      lbl.textContent = label + '\u00A0';
      return lbl;
    }

    return null;
  }

  function buildExcerptElement(item, def) {
    if (!item.excerpt && !item.excerptRaw) return null;

    def = def || {};

    var richExcerpt = def.richHTML === true || def.htmlMode === 'rich' || def.excerptMode === 'rich';
    var excerptText = def.max === false
      ? cleanHTML(item.excerptRaw || item.excerpt, { preserveLineBreaks: true })
      : (def.max ? truncate(item.excerptRaw || item.excerpt, def.max, { preserveLineBreaks: true }) : item.excerpt);
    var utils = getCollectionUtils();

    if (utils && typeof utils.buildTextElement === 'function') {
      return utils.buildTextElement(excerptText, {
        prefix: 'qb-card',
        role: 'excerpt',
        tag: def.tag || 'div',
        className: def.className,
        preserveLineBreaks: richExcerpt !== true,
        richHTML: richExcerpt,
        html: item.excerptRaw || item.excerpt,
        lineTag: def.lineTag || 'span',
        lineClassName: def.lineClassName,
      });
    }

    var node = el(def.tag || 'div', {
      class: qCardClass('cb-card__excerpt', 'qb-card__excerpt') + (def.className ? ' ' + def.className : ''),
    });

    if (richExcerpt) {
      node.innerHTML = sanitizeHTML(item.excerptRaw || item.excerpt);
      return node;
    }

    cleanHTML(excerptText, { preserveLineBreaks: true }).split(/\n/).forEach(function(line) {
      if (!line) return;
      var lineNode = el(def.lineTag || 'span', {
        class: qCardClass('cb-card__excerpt-line', 'qb-card__excerpt-line') + (def.lineClassName ? ' ' + def.lineClassName : ''),
      });
      lineNode.textContent = line;
      node.appendChild(lineNode);
    });

    if (!node.hasChildNodes()) node.textContent = excerptText;
    return node;
  }

  function buildChild(def, item, cardIndex, cfg) {
    var type = typeof def === 'string' ? def : (def && def.type);

    if (type === 'cta') {
      var ctaUtils = getCollectionUtils();
      return ctaUtils && typeof ctaUtils.buildCardCTA === 'function'
        ? ctaUtils.buildCardCTA(def, {
          prefix: 'qb-card', href: getConfiguredItemLink(item, cfg),
          cardLinked: cfg.display?.cardLink !== false,
          newTab: cfg.display?.openInNewTab === true || cfg.openInNewTab === true
        }) : null;
    }

    if (type === 'media') {
      return buildMedia(item, cardIndex, cfg, def && typeof def === 'object' ? def : {});
    }

    if (type === 'image') {
      var display = cfg && cfg.display ? cfg.display : {};
      var descriptor = def && typeof def === 'object' ? def : {};
      return item.assetUrl ? buildImg(item.assetUrl, item.focalPoint, item.title, {
        imageDimensions: item.imageDimensions,
        priority: imagePriority(cfg, cardIndex, descriptor),
        sizes: descriptor.sizes || descriptor.imageSizes || display.imageSizes,
        widths: descriptor.widths || descriptor.srcsetWidths || display.srcsetWidths,
        imagePreset: descriptor.imagePreset || display.imagePreset,
        ratio: descriptor.ratio || descriptor.imageRatio || display.imageRatio,
        fallbackWidth: descriptor.fallbackWidth || display.imageFallbackWidth
      }) : null;
    }

    if (type === 'categories') {
      if (!item.categories.length) return null;
      var categoryDescriptor = def && typeof def === 'object' ? def : {};
      var categorySeparator = categoryDescriptor.separator == null
        ? ''
        : String(categoryDescriptor.separator);
      var utilsCats = getCollectionUtils();
      if (utilsCats && typeof utilsCats.buildCategories === 'function') {
        return utilsCats.buildCategories(item, {
          prefix: 'qb-card',
          className: categoryDescriptor.className,
          itemClassName: categoryDescriptor.itemClassName,
          separator: categorySeparator,
          separatorClassName: categoryDescriptor.separatorClassName
        });
      }

      var w = el('div', {
        class: qCardClass(
          'cb-card__categories' + (categorySeparator ? ' cb-card__categories--separated' : ''),
          'qb-card__categories' + (categorySeparator ? ' qb-card__categories--separated' : '')
        )
      });
      item.categories.forEach(function(c, categoryIndex) {
        if (categorySeparator && categoryIndex > 0) {
          var separatorNode = el('span', {
            class: qCardClass(
              'cb-card__category-separator',
              'qb-card__category-separator'
            ),
            'aria-hidden': 'true'
          });
          separatorNode.textContent = categorySeparator;
          w.appendChild(separatorNode);
        }

        var catSlug = slugify(c);
        var s = el('span', {
          class: qCardClass(
            'cb-card__category' + (catSlug ? ' cb-card__category--' + catSlug : ''),
            'qb-card__category' + (catSlug ? ' qb-card__category--' + catSlug : '')
          )
        });
        s.textContent = c;
        w.appendChild(s);
      });

      return w;
    }

    if (type === 'title') {
      if (!item.title) return null;
      var utilsTitle = getCollectionUtils();
      if (utilsTitle && typeof utilsTitle.buildTextElement === 'function') {
        return utilsTitle.buildTextElement(item.title, {
          prefix: 'qb-card',
          role: 'title',
          tag: 'div',
          attrs: {
            role: 'heading',
            'aria-level': '3',
          },
        });
      }

      var t = el('div', {
        class: qCardClass('cb-card__title', 'qb-card__title'),
        role: 'heading',
        'aria-level': '3',
      });

      t.textContent = item.title;
      return t;
    }

    if (type === 'publishDate' || type === 'publicationDate') {
      var publishDateDescriptor = def && typeof def === 'object' ? def : {};
      var publishTimestamp = Number(item.publishOn || 0);

      if (!Number.isFinite(publishTimestamp) || publishTimestamp <= 0) return null;

      var publishDate = new Date(publishTimestamp);
      if (Number.isNaN(publishDate.getTime())) return null;

      var publishLocale = publishDateDescriptor.locale ||
        (document.documentElement && document.documentElement.lang) ||
        'en-GB';
      var publishDisplayFormat = publishDateDescriptor.displayFormat &&
        typeof publishDateDescriptor.displayFormat === 'object'
        ? publishDateDescriptor.displayFormat
        : { day: 'numeric', month: 'long', year: 'numeric' };
      var publishDateEl = el('time', {
        class: qCardClass('cb-card__publish-date', 'qb-card__publish-date') +
          (publishDateDescriptor.className ? ' ' + publishDateDescriptor.className : ''),
      });
      publishDateEl.dateTime = publishDate.toISOString();

      try {
        publishDateEl.textContent = new Intl.DateTimeFormat(
          publishLocale,
          publishDisplayFormat
        ).format(publishDate);
      } catch (_) {
        publishDateEl.textContent = publishDate.toLocaleDateString(publishLocale);
      }

      return publishDateEl;
    }

    if (type === 'price') {
      var priceDescriptor = def && typeof def === 'object' ? def : {};
      var price = item && item.price;
      var currency = cleanHTML(
        (price && price.currency) || priceDescriptor.currency || ''
      ).toUpperCase();
      var min = Number(price && price.min);
      var max = Number(price && price.max);

      if (!currency || !Number.isFinite(min)) return null;

      var priceLocale = priceDescriptor.locale ||
        (document.documentElement && document.documentElement.lang) ||
        'en-CH';
      var numberOptions = {
        minimumFractionDigits: priceDescriptor.minimumFractionDigits != null
          ? priceDescriptor.minimumFractionDigits
          : 2,
        maximumFractionDigits: priceDescriptor.maximumFractionDigits != null
          ? priceDescriptor.maximumFractionDigits
          : 2
      };
      var currencyOptions = Object.assign({}, numberOptions, {
        style: 'currency',
        currency: currency,
        currencyDisplay: priceDescriptor.currencyDisplay || 'code'
      });
      var currencyFormatter;
      var numberFormatter;

      try {
        currencyFormatter = new Intl.NumberFormat(priceLocale, currencyOptions);
        numberFormatter = new Intl.NumberFormat(priceLocale, numberOptions);
      } catch (_) {
        currencyFormatter = new Intl.NumberFormat('en-CH', currencyOptions);
        numberFormatter = new Intl.NumberFormat('en-CH', numberOptions);
      }

      var formattedMin = currencyFormatter.format(min);
      var hasRange = Number.isFinite(max) && max !== min;
      var formattedMax = hasRange
        ? (priceDescriptor.collapseCurrencyRange === true
          ? numberFormatter.format(max)
          : currencyFormatter.format(max))
        : '';
      var priceEl = el(priceDescriptor.tag || 'div', {
        class: qCardClass('cb-card__price', 'qb-card__price') +
          (priceDescriptor.className ? ' ' + priceDescriptor.className : '')
      });

      priceEl.textContent = hasRange
        ? formattedMin + (priceDescriptor.rangeSeparator || '\u2013') + formattedMax
        : formattedMin;

      return priceEl;
    }

    if (type === 'excerpt') {
      return buildExcerptElement(item, def);
    }

    if (type === 'location') {
      if (!item.location) return null;
      var utilsLoc = getCollectionUtils();
      if (utilsLoc && typeof utilsLoc.buildTextElement === 'function') {
        return utilsLoc.buildTextElement(item.location, {
          prefix: 'qb-card',
          role: 'location',
          tag: 'p',
        });
      }

      var pl = el('p', { class: qCardClass('cb-card__location', 'qb-card__location') });
      pl.textContent = item.location;
      return pl;
    }

    if (type === 'tagPrefix') {
      var prefix = (def && def.prefix) || '';
      var label = (def && def.label != null) ? def.label : '';
      var labelIcon = (def && def.labelIcon) || null;

      var joinWith = (def && def.joinWith != null) ? def.joinWith
        : (def && def.inlineSeparator != null) ? def.inlineSeparator
        : ', ';

      if (def && def.displayInline) joinWith = def.inlineSeparator || joinWith || ', ';

      var displayFmt = (def && def.displayFormat) || null;
      var locale = (def && def.locale) || null;
      var rawVals = getTagValuesByPrefix(item, prefix);
      var vals = displayFmt
        ? formatISOValues(rawVals, displayFmt, locale, {
            compactSameDayTimes: def && def.compactSameDayTimes
          })
        : rawVals;

      if (!vals.length) return null;
      var utilsTag = getCollectionUtils();
      if (utilsTag && typeof utilsTag.buildTagField === 'function') {
        return utilsTag.buildTagField(item, {
          prefix: prefix,
          values: rawVals,
          displayFormat: displayFmt,
          locale: locale,
          compactSameDayTimes: def && def.compactSameDayTimes,
          label: labelIcon ? '' : label,
          labelIcon: labelIcon,
          iconClassName: 'ui-icon cb-card__tag-icon qb-card__tag-icon',
          className: def && def.className,
          joinWith: joinWith,
          separateLabel: true,
          labelSuffix: '\u00A0',
        }, { prefix: 'qb-card' });
      }

      var prefixSlug = slugify(String(prefix || '').replace(/:$/, ''));
      var row = el('div', {
        class: qCardClass(
          'cb-card__tag-field' + (prefixSlug ? ' cb-card__tag-field--' + prefixSlug : ''),
          'qb-card__tag-field' + (prefixSlug ? ' qb-card__tag-field--' + prefixSlug : '')
        ),
        'data-prefix': String(prefix || '').replace(/:$/, ''),
      });

      var labelNode = buildLabelNode(label, labelIcon);
      if (labelNode) row.appendChild(labelNode);

      if (joinWith === '\n') {
        var vw = el('span', {
          class: qCardClass('cb-card__tag-value cb-card__tag-value--multiline', 'qb-card__tag-value qb-card__tag-value--multiline'),
        });

        vals.forEach(function(v, i) {
          if (i > 0) vw.appendChild(document.createElement('br'));
          vw.appendChild(document.createTextNode(v));
        });

        row.appendChild(vw);
      } else {
        setText(row.appendChild(el('span', { class: qCardClass('cb-card__tag-value', 'qb-card__tag-value') })), vals.join(joinWith));
      }

      return row;
    }

    return null;
  }

  function getCardVariant(item, cfg) {
    var variants = cfg && Array.isArray(cfg.cardVariants) ? cfg.cardVariants : [];

    for (var i = 0; i < variants.length; i++) {
      var variant = variants[i];
      if (variant && matchesConfiguredFilter(item, variant.filter, cfg)) return variant;
    }

    return null;
  }

  function buildCard(item, cfg, index) {
    var disp = cfg.display || {};
    var itemLink = getConfiguredItemLink(item, cfg);
    var link = disp.cardLink !== false && !!itemLink;
    var variant = getCardVariant(item, cfg);
    var configuredClasses = [cardClassName(cfg), cardClassName(variant)].filter(Boolean).join(' ');
    var card = el(link ? 'a' : 'div', {
      class: qCardClass('cb-card', 'qb-card') + (configuredClasses ? ' ' + configuredClasses : ''),
      'data-cb-index': String(index),
      'data-qb-index': String(index),
    });
    var dateUtils = getCollectionUtils();
    if (dateUtils && typeof dateUtils.applyDateStatusClass === 'function') {
      dateUtils.applyDateStatusClass(card, item);
    }

    if (getLightboxOptions(cfg)) {
      card.dataset.qbLightboxKey = getLightboxItemKey(item, index);
      card.setAttribute('aria-haspopup', 'dialog');
    }

    if (link) {
      card.href = itemLink;
      var openInNewTab = disp.openInNewTab === true || cfg.openInNewTab === true;
      if (openInNewTab) {
        card.target = '_blank';
        card.rel = 'noopener noreferrer';
      }
    }

    var cardClassesCfg = disp.cardClasses || null;

    if (cardClassesCfg) {
      if (cardClassesCfg.categories) {
        item.categories.forEach(function(cat) {
          card.classList.add('cb-cat--' + slugify(cat));
          card.classList.add('qb-cat--' + slugify(cat));
        });
      }

      var tagPfxList = Array.isArray(cardClassesCfg.tagPrefixes)
        ? cardClassesCfg.tagPrefixes
        : [];

      tagPfxList.forEach(function(pfx) {
        getTagValuesByPrefix(item, pfx).forEach(function(val) {
          card.classList.add('cb-tag--' + slugify(pfx) + '--' + slugify(val));
          card.classList.add('qb-tag--' + slugify(pfx) + '--' + slugify(val));
        });
      });
    }

    var configuredGroups = variant && Object.prototype.hasOwnProperty.call(variant, 'groups')
      ? variant.groups
      : disp.groups;
    var groups = Array.isArray(configuredGroups) && configuredGroups.length ? configuredGroups : null;

    if (groups) {
      groups.forEach(function(grp) {
        var wrapper = el('div', {
          class: ROLE_CLASS[grp.role] || qCardClass('cb-card__group', 'qb-card__group'),
        });
        if (grp.className) addUiClasses(wrapper, grp.className);

        var sep = grp.separator || ' ';
        var useInline = grp.inline === true;
        var children = grp.children || [];

        if (useInline) {
          if (grp.role === 'body') {
            wrapper.classList.add('cb-card__body--inline');
            wrapper.classList.add('qb-card__body--inline');
          } else {
            wrapper.classList.add('cb-card__group--inline');
            wrapper.classList.add('qb-card__group--inline');
          }

          var built = children.map(function(def) {
            return buildChild(def, item, index, cfg);
          }).filter(Boolean);

          built.forEach(function(node, ni) {
            wrapper.appendChild(node);

            if (ni < built.length - 1 && sep) {
              var sepNode = el('span', { class: 'cb-inline-sep qb-inline-sep' });
              sepNode.textContent = sep;
              wrapper.appendChild(sepNode);
            }
          });
        } else {
          children.forEach(function(def) {
            var node = buildChild(def, item, index, cfg);
            if (node) wrapper.appendChild(node);
          });
        }

        if (wrapper.hasChildNodes()) card.appendChild(wrapper);
      });

      return card;
    }

    if (item.assetUrl) card.appendChild(buildImg(item.assetUrl, item.focalPoint, item.title, {
      imageDimensions: item.imageDimensions,
      priority: imagePriority(cfg, index),
      sizes: disp.imageSizes,
      widths: disp.srcsetWidths,
      imagePreset: disp.imagePreset,
      ratio: disp.imageRatio,
      fallbackWidth: disp.imageFallbackWidth
    }));

    var body = el('div', { class: qCardClass('cb-card__body', 'qb-card__body') });

    if (item.categories.length) {
      var meta = buildChild('categories', item, index, cfg);
      if (meta) body.appendChild(meta);
    }

    if (item.title) {
      var tt = buildChild('title', item, index, cfg);
      body.appendChild(tt);
    }

    (Array.isArray(disp.tagPrefixFields) ? disp.tagPrefixFields : []).forEach(function(f) {
      var node = buildChild({
        type: 'tagPrefix',
        prefix: f.prefix,
        label: f.label,
        labelIcon: f.labelIcon,
        joinWith: f.joinWith,
      }, item, index, cfg);

      if (node) body.appendChild(node);
    });

    if (disp.excerpt !== false && item.excerpt) {
      var ep = buildExcerptElement(item, { tag: 'div' });
      body.appendChild(ep);
    }

    if (disp.location && item.location) {
      var lp = buildChild('location', item, index, cfg);
      body.appendChild(lp);
    }

    card.appendChild(body);
    return card;
  }

  function getLightboxOptions(cfg) {
    var disp = (cfg && cfg.display) || {};
    var raw = (cfg && cfg.lightbox) || disp.lightbox || null;
    if (!raw || raw.enabled !== true) return null;

    return {
      enabled: true,
      groups: Array.isArray(raw.groups) ? raw.groups : null,
      showLink: raw.showLink !== false,
      linkLabel: raw.linkLabel || 'Voir la page',
      closeLabel: raw.closeLabel || 'Fermer',
      itemBody: raw.itemBody === true,
      urlState: raw.urlState === true || (raw.urlState && typeof raw.urlState === 'object')
        ? raw.urlState : false,
      cta: raw.cta || null,
      loadingLabel: raw.loadingLabel,
      errorLabel: raw.errorLabel,
      className: [cfg && cfg.classes, raw.className],
    };
  }

  function getLightboxItemKey(item, index) {
    return [item.fullUrl || '', item.urlId || '', String(index == null ? '' : index)].join('::');
  }

  function isModifiedNavigation(event) {
    return event.defaultPrevented ||
      (event.button && event.button !== 0) ||
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      event.altKey;
  }

  function addLightboxClasses(node, classes) {
    if (node) addUiClasses(node, classes);
    return node;
  }

  function decorateLightboxChild(node, definition) {
    if (!node) return node;

    var type = typeof definition === 'string' ? definition : (definition && definition.type);

    if (type === 'image') {
      addLightboxClasses(node, 'cb-lightbox__media qb-lightbox__media');
      var img = node.querySelector && node.querySelector('img');
      if (img) addLightboxClasses(img, 'cb-lightbox__img qb-lightbox__img');
    } else if (type === 'title') {
      addLightboxClasses(node, 'cb-lightbox__title qb-lightbox__title');
    } else if (type === 'excerpt') {
      addLightboxClasses(node, 'cb-lightbox__excerpt qb-lightbox__excerpt');
    } else if (type === 'location') {
      addLightboxClasses(node, 'cb-lightbox__location qb-lightbox__location');
    } else if (type === 'categories') {
      addLightboxClasses(node, 'cb-lightbox__meta qb-lightbox__meta');
    } else if (type === 'tagPrefix') {
      addLightboxClasses(node, 'cb-lightbox__tag-field qb-lightbox__tag-field');
    }

    return node;
  }

  function buildLightboxGroups(item, cfg, options) {
    var groups = options.groups || [
      { role: 'media', children: ['image'] },
      { role: 'body', children: ['title', 'categories', { type: 'excerpt', max: false }, 'location'] },
    ];

    var fragment = document.createDocumentFragment();

    groups.forEach(function(group) {
      var wrapper = el(group.tag || 'div', {
        class: qCardClass('cb-lightbox__group', 'qb-lightbox__group'),
      });

      if (group.role) addUiClasses(wrapper, ROLE_CLASS[group.role] || '');
      if (group.role === 'body') {
        addUiClasses(wrapper, 'cb-lightbox__content qb-lightbox__content');
      } else if (group.role) {
        addUiClasses(wrapper, qCardClass('cb-lightbox__' + group.role, 'qb-lightbox__' + group.role));
      }
      if (group.className) addUiClasses(wrapper, group.className);
      if (group.inline === true) {
        addUiClasses(wrapper, group.role === 'body'
          ? 'cb-card__body--inline qb-card__body--inline'
          : 'cb-card__group--inline qb-card__group--inline'
        );
      }

      (group.children || []).forEach(function(child) {
        var descriptor = typeof child === 'string' ? { type: child } : Object.assign({}, child || {});
        if (descriptor.type === 'excerpt' && descriptor.max === undefined) descriptor.max = false;

        var node = buildChild(descriptor, item, 0, cfg);
        if (node) wrapper.appendChild(decorateLightboxChild(node, descriptor));
      });

      if (wrapper.hasChildNodes()) fragment.appendChild(wrapper);
    });

    var itemLink = getItemLink(item);
    if (options.showLink !== false && itemLink) {
      var link = el('a', { class: 'cb-lightbox__link qb-lightbox__link', href: itemLink });
      link.textContent = options.linkLabel;
      if ((cfg.display && cfg.display.openInNewTab === true) || cfg.openInNewTab === true) {
        link.target = '_blank';
        link.rel = 'noopener noreferrer';
      }

      var linkWrap = el('div', { class: 'cb-lightbox__footer qb-lightbox__footer' });
      linkWrap.appendChild(link);
      fragment.appendChild(linkWrap);
    }

    return fragment;
  }

  function getOrCreateLightbox(target, cfg) {
    if (target.__qbLightbox) return target.__qbLightbox;

    var options = getLightboxOptions(cfg);
    var utils = getCollectionUtils();
    if (!options || !utils || typeof utils.createLightbox !== 'function') return null;

    target.__qbLightbox = utils.createLightbox({
      prefix: 'qb',
      urlState: options.urlState ? Object.assign({ key: cfg.key }, options.urlState === true ? {} : options.urlState) : null,
      closeLabel: options.closeLabel,
      className: options.className,
      ariaLabel: (cfg && cfg.heading && cfg.heading.text) || (cfg && cfg.key) || 'Query content',
    });

    return target.__qbLightbox;
  }

  function setupLightbox(target, cfg, items, urlItems) {
    var options = getLightboxOptions(cfg);
    if (!options || !target) return;

    target.__qbLightboxItems = new Map();
    target.__qbLightboxItemsByUrl = new Map();
    target.__qbLightboxShown = items.slice();
    items.forEach(function(item, index) {
      target.__qbLightboxItems.set(getLightboxItemKey(item, index), item);
      if (item.fullUrl) target.__qbLightboxItemsByUrl.set(String(item.fullUrl).replace(/\/+$/, ''), item);
      if (item.urlId) target.__qbLightboxItemsByUrl.set(String(item.urlId), item);
    });

    var lightbox = getOrCreateLightbox(target, cfg);
    function payload(item, trigger) {
      return {
        content: buildLightboxGroups(item, cfg, options),
        trigger: trigger,
        closeLabel: options.closeLabel,
        className: options.className,
        ariaLabel: item.title || cfg.key || 'Query content',
        itemUrl: item.fullUrl,
        cta: options.cta ? Object.assign({}, options.cta, {
          href: item[options.cta.field || 'sourceUrl']
        }) : null,
        itemBody: options.itemBody ? {
          url: item.fullUrl, loadingLabel: options.loadingLabel,
          errorLabel: options.errorLabel, linkLabel: options.linkLabel
        } : null,
      };
    }
    target.__qbLightboxPayload = payload;
    if (lightbox && options.urlState && lightbox.syncURL) {
      lightbox.syncURL(function(url) {
        var item = (urlItems || items).find(function(item) { return item.fullUrl === url; });
        return item ? payload(item, Array.from(target.querySelectorAll('a[href]')).find(function(a) { return a.getAttribute('href') === url; })) : null;
      });
    }
    if (target.__qbLightboxBound) return;
    target.__qbLightboxBound = true;

    target.addEventListener('click', function(event) {
      if (isModifiedNavigation(event)) return;
      if (!event.target || typeof event.target.closest !== 'function') return;

      var card = event.target.closest('.qb-card[data-qb-lightbox-key]');
      if (!card || !target.contains(card)) return;

      event.preventDefault();

      var item = target.__qbLightboxItems && target.__qbLightboxItems.get(card.dataset.qbLightboxKey);
      if (!item) {
        var idx = Number(card.getAttribute('data-qb-index') || card.getAttribute('data-cb-index'));
        if (Number.isFinite(idx) && target.__qbLightboxShown) item = target.__qbLightboxShown[idx] || null;
      }
      if (!item && card.getAttribute('href') && target.__qbLightboxItemsByUrl) {
        item = target.__qbLightboxItemsByUrl.get(String(card.getAttribute('href')).replace(/\/+$/, '')) || null;
      }
      if (!item) return;

      var lightbox = getOrCreateLightbox(target, cfg);
      if (!lightbox) return;

      lightbox.open(target.__qbLightboxPayload(item, card));
    });
  }

  /* ════════════════════════════════════
   * 7b. HEADING DU BLOC
   * ════════════════════════════════════ */

  function buildHeading(headingCfg) {
    if (!headingCfg) return { headingEl: null, ctaBelowEl: null };

    var wrap = el('div', { class: 'cb-heading qb-heading' });

    if (headingCfg.text) {
      var tag = headingCfg.tag || 'h3';
      var h = el(tag, { class: 'cb-heading__text qb-heading__text' });
      h.textContent = headingCfg.text;
      wrap.appendChild(h);
    }

    var cta = headingCfg.cta;
    var ctaBelow = null;
    var ctaPos = (cta && cta.position) || 'inline';

    if (cta && cta.text && cta.href) {
      var a = el('a', { href: cta.href });

      if (cta.newTab) {
        a.target = '_blank';
        a.rel = 'noopener noreferrer';
      }

      a.textContent = cta.text;

      if (ctaPos === 'below') {
        a.className = 'cb-heading__cta-below qb-heading__cta-below cb-load-more qb-load-more';
        var ctaBelowWrapper = el('div', { class: 'cb-footer cb-footer--cta qb-footer qb-footer--cta' });
        ctaBelowWrapper.appendChild(a);
        ctaBelow = ctaBelowWrapper;
      } else {
        a.className = 'cb-heading__cta qb-heading__cta';
        wrap.appendChild(a);
      }
    }

    return { headingEl: wrap, ctaBelowEl: ctaBelow };
  }

  function updateTabIntro(introEl, introCfg) {
    if (!introEl) return;

    introEl.innerHTML = '';

    if (!introCfg || typeof introCfg !== 'object') {
      introEl.hidden = true;
      return;
    }

    var heading = cleanTextSpacing(introCfg.heading || '');
    var text = cleanTextSpacing(introCfg.text || '', true);
    var linkCfg = introCfg.link;
    var linkHref = '';
    var linkText = '';
    var linkNewTab = false;

    if (typeof linkCfg === 'string') {
      linkHref = linkCfg.trim();
      linkText = linkHref;
    } else if (linkCfg && typeof linkCfg === 'object') {
      linkHref = String(linkCfg.href || linkCfg.url || '').trim();
      linkText = cleanTextSpacing(linkCfg.text || linkCfg.label || linkHref);
      linkNewTab = linkCfg.newTab === true || linkCfg.target === '_blank';
    }

    if (!heading && !text && !linkHref) {
      introEl.hidden = true;
      return;
    }

    if (heading) {
      var headingEl = el('div', { class: CLS_TAB_INTRO_HEADING });
      headingEl.textContent = heading;
      introEl.appendChild(headingEl);
    }

    if (text) {
      var textEl = el('div', { class: CLS_TAB_INTRO_TEXT });
      textEl.textContent = text;
      introEl.appendChild(textEl);
    }

    if (linkHref) {
      var linkEl = el('a', {
        class: CLS_TAB_INTRO_LINK,
        href: linkHref,
      });

      linkEl.textContent = linkText;

      if (linkNewTab) {
        linkEl.target = '_blank';
        linkEl.rel = 'noopener noreferrer';
      }

      introEl.appendChild(linkEl);
    }

    introEl.hidden = false;
  }

  /* ════════════════════════════════════
   * DATE UTILITIES
   * ════════════════════════════════════ */

  function parseISO(str) {
    var utils = getCollectionUtils();
    if (utils && typeof utils.parseISO === 'function') return utils.parseISO(str);

    var m = String(str || '').match(/^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2}))?/);
    if (!m) return null;

    return {
      year: parseInt(m[1], 10),
      month: parseInt(m[2], 10) - 1,
      day: parseInt(m[3], 10),
      hour: m[4] ? parseInt(m[4], 10) : null,
      min: m[5] ? parseInt(m[5], 10) : null,
      ts: new Date(
        parseInt(m[1], 10),
        parseInt(m[2], 10) - 1,
        parseInt(m[3], 10),
        m[4] ? parseInt(m[4], 10) : 0,
        m[5] ? parseInt(m[5], 10) : 0
      ).getTime(),
    };
  }

  var QUERY_TZ = (function() {
    try {
      var ctx = window.Static && window.Static.SQUARESPACE_CONTEXT;
      return (ctx && ctx.websiteTimeZone) ? ctx.websiteTimeZone : null;
    } catch (_) {
      return null;
    }
  })();

  function getCurrentDateKey(cfg) {
    var dbg = cfg && cfg.debug;
    var mockDate = dbg && typeof dbg === 'object' ? dbg.mockDate : null;
    var mockDateKey = getISODatePart(mockDate);

    if (mockDateKey) return mockDateKey;

    var now = new Date();

    if (
      QUERY_TZ &&
      typeof Intl !== 'undefined' &&
      Intl.DateTimeFormat &&
      typeof Intl.DateTimeFormat.prototype.formatToParts === 'function'
    ) {
      try {
        var parts = new Intl.DateTimeFormat('en-CA', {
          timeZone: QUERY_TZ,
          year: 'numeric',
          month: '2-digit',
          day: '2-digit',
        }).formatToParts(now);
        var values = {};

        parts.forEach(function(part) {
          if (part.type !== 'literal') values[part.type] = part.value;
        });

        if (values.year && values.month && values.day) {
          return values.year + '-' + values.month + '-' + values.day;
        }
      } catch (_) {}
    }

    return now.getFullYear() + '-' +
      String(now.getMonth() + 1).padStart(2, '0') + '-' +
      String(now.getDate()).padStart(2, '0');
  }

  function resolveDefaultTabIndex(filtersConfig, cfg) {
    var fc = filtersConfig || {};
    var tabs = Array.isArray(fc.tabs) ? fc.tabs : [];
    var fallback = Number(fc.defaultTab != null ? fc.defaultTab : 0);

    if (!Number.isFinite(fallback) || fallback < 0 || fallback >= tabs.length) fallback = 0;
    fallback = Math.floor(fallback);

    var byDate = fc.defaultTabByDate;
    if (!byDate || !tabs.length) return fallback;

    var prefix = typeof byDate === 'string'
      ? byDate
      : (byDate.prefix || 'Date');
    var prefixKey = norm(String(prefix).replace(/:$/, ''));
    var todayKey = getCurrentDateKey(cfg);
    var matchedIndex = -1;

    tabs.some(function(tab, index) {
      var filter = tab && tab.filter ? tab.filter : {};
      var tagValues = [];

      if (Array.isArray(filter.tagValues)) tagValues = tagValues.concat(filter.tagValues);
      if (Array.isArray(filter.tagValuesAny)) tagValues = tagValues.concat(filter.tagValuesAny);

      var matchesToday = tagValues.some(function(tagValue) {
        if (!tagValue || norm(String(tagValue.prefix).replace(/:$/, '')) !== prefixKey) return false;
        return getISODatePart(tagValue.value) === todayKey;
      });

      if (!matchesToday) return false;
      matchedIndex = index;
      return true;
    });

    return matchedIndex >= 0 ? matchedIndex : fallback;
  }

  function capitalize(s) {
    return s ? s.charAt(0).toUpperCase() + s.slice(1) : s;
  }

  function formatISOTag(str, format, locale) {
    var utils = getCollectionUtils();
    if (utils && typeof utils.formatISOTag === 'function') {
      return utils.formatISOTag(str, format, locale);
    }

    if (String(str || '').indexOf('/') !== -1) {
      var parts = str.split('/');
      var d1 = parseISO(parts[0]);
      var d2 = parseISO(parts[1]);

      if (d1 && d2) {
        var loc = locale || document.documentElement.lang || 'fr-CH';

        try {
          var dt1 = new Date(d1.year, d1.month, d1.day);
          var dt2 = new Date(d2.year, d2.month, d2.day);
          var tzOpt = QUERY_TZ ? { timeZone: QUERY_TZ } : {};
          var sameDay = d1.day === d2.day && d1.month === d2.month && d1.year === d2.year;
          var formatIncludesTime = !format || format === 'datetime' || format === 'short-time' || format === 'time' ||
            (typeof format === 'object' && (format.hour != null || format.minute != null));
          var hasRangeTime = d1.hour !== null || d2.hour !== null;

          function formatRangeTime(point, date) {
            if (point.hour === null) return '';
            return date.toLocaleTimeString(loc, Object.assign({
              hour: '2-digit',
              minute: '2-digit',
              hour12: false,
            }, tzOpt));
          }

          function formatRangeEndpoint(point, date) {
            var label = date.toLocaleDateString(loc, {
              day: 'numeric',
              month: 'long',
              year: 'numeric',
            });
            var time = formatRangeTime(point, date);
            return time ? label + ', ' + time : label;
          }

          if (sameDay) {
            var dateLabel = dt1.toLocaleDateString(loc, {
              day: 'numeric',
              month: 'long',
              year: 'numeric',
            });

            if (formatIncludesTime && hasRangeTime) {
              var startTime = formatRangeTime(d1, new Date(d1.year, d1.month, d1.day, d1.hour || 0, d1.min || 0));
              var endTime = formatRangeTime(d2, new Date(d2.year, d2.month, d2.day, d2.hour || 0, d2.min || 0));
              var timeLabel = startTime && endTime ? startTime + '\u2013' + endTime : startTime || endTime;
              return format === 'time' ? timeLabel : dateLabel + (timeLabel ? ', ' + timeLabel : '');
            }

            return dateLabel;
          }

          if (formatIncludesTime && hasRangeTime) {
            return formatRangeEndpoint(d1, new Date(d1.year, d1.month, d1.day, d1.hour || 0, d1.min || 0)) +
              '\u2013' +
              formatRangeEndpoint(d2, new Date(d2.year, d2.month, d2.day, d2.hour || 0, d2.min || 0));
          }

          if (d1.month === d2.month && d1.year === d2.year) {
            var m = dt1.toLocaleDateString(loc, { month: 'long' });
            var y = d1.year;
            return d1.day + '\u2013' + d2.day + '\u00a0' + m + '\u00a0' + y;
          }

          if (d1.year !== d2.year) {
            return dt1.toLocaleDateString(loc, { day: 'numeric', month: 'long', year: 'numeric' }) +
              '\u2013' +
              dt2.toLocaleDateString(loc, { day: 'numeric', month: 'long', year: 'numeric' });
          }

          return dt1.toLocaleDateString(loc, { day: 'numeric', month: 'long' }) +
            '\u2013' +
            dt2.toLocaleDateString(loc, { day: 'numeric', month: 'long', year: 'numeric' });
        } catch (_) {
          return str;
        }
      }
    }

    var d = parseISO(str);
    if (!d) return str;

    var dt = new Date(d.year, d.month, d.day, d.hour || 0, d.min || 0);
    var loc2 = locale || document.documentElement.lang || 'fr-CH';

    try {
      if (format && typeof format === 'object') {
        return capitalize(dt.toLocaleDateString(loc2, format));
      }

      var tzOpt = QUERY_TZ ? { timeZone: QUERY_TZ } : {};

      if (format === 'time' && d.hour !== null) {
        return dt.toLocaleTimeString(loc2, Object.assign({
          hour: '2-digit',
          minute: '2-digit',
          hour12: false,
        }, tzOpt));
      }

      if (format === 'day') {
        return capitalize(dt.toLocaleDateString(loc2, {
          weekday: 'long',
          day: 'numeric',
          month: 'long',
        }));
      }

      if (format === 'short') {
        return capitalize(dt.toLocaleDateString(loc2, {
          weekday: 'short',
          day: 'numeric',
          month: 'short',
        }));
      }

      if (format === 'numeric') {
        return dt.toLocaleDateString(loc2, Object.assign({
          day: '2-digit',
          month: '2-digit',
          year: 'numeric',
        }, tzOpt));
      }

      if (format === 'date') {
        return capitalize(dt.toLocaleDateString(loc2, {
          weekday: 'long',
          day: 'numeric',
          month: 'long',
          year: 'numeric',
        }));
      }

      var dayStr = dt.toLocaleDateString(loc2, Object.assign({
        weekday: 'long',
        day: 'numeric',
        month: 'long',
      }, tzOpt));

      if (d.hour !== null) {
        var timeStr = dt.toLocaleTimeString(loc2, {
          hour: '2-digit',
          minute: '2-digit',
          hour12: false,
        });

        return capitalize(dayStr) + ', ' + timeStr;
      }

      return capitalize(dayStr);
    } catch (_) {
      return str;
    }
  }

  function isoDayKey(parsed) {
    if (!parsed) return '';
    return parsed.year + '-' + String(parsed.month + 1).padStart(2, '0') + '-' + String(parsed.day).padStart(2, '0');
  }

  function canCompactSameDayTimes(format) {
    if (format === 'time') return false;
    if (format === 'day' || format === 'date' || format === 'short' || format === 'numeric') return false;
    if (format && typeof format === 'object') {
      return format.hour != null || format.minute != null;
    }
    return true;
  }

  function formatISOValues(values, format, locale, options) {
    var utils = getCollectionUtils();
    if (utils && typeof utils.formatISOValues === 'function') {
      return utils.formatISOValues(values, format, locale, options);
    }

    var list = Array.isArray(values) ? values : [];
    var compact = !options || options.compactSameDayTimes !== false;
    var shouldCompact = compact && format != null && canCompactSameDayTimes(format);
    var previousDay = '';

    return list.map(function(value) {
      if (format == null) return cleanText(value);
      var raw = String(value || '').trim();
      var parsed = parseISO(raw);
      var dayKey = isoDayKey(parsed);
      var useTimeOnly = shouldCompact && parsed && parsed.hour !== null && dayKey && dayKey === previousDay;
      var formatted = useTimeOnly
        ? formatISOTag(raw, 'time', locale)
        : formatISOTag(raw, format, locale);

      previousDay = parsed && dayKey ? dayKey : '';
      return formatted;
    }).filter(Boolean);
  }

  function getISODatePart(str) {
    var m = String(str || '').match(/^(\d{4}-\d{2}-\d{2})/);
    return m ? m[1] : null;
  }

  function getISOYear(str) {
    var datePart = getISODatePart(str);
    return datePart ? datePart.slice(0, 4) : null;
  }

  function formatGroupDate(dateStr, locale, groupLabelFormat) {
    var m = dateStr.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (!m) return dateStr;

    var dt = new Date(
      parseInt(m[1], 10),
      parseInt(m[2], 10) - 1,
      parseInt(m[3], 10)
    );

    var loc = locale || document.documentElement.lang || 'fr-CH';
    var fmt = groupLabelFormat || 'day';

    try {
      if (fmt && typeof fmt === 'object') return capitalize(dt.toLocaleDateString(loc, fmt));

      if (fmt === 'date') {
        return capitalize(dt.toLocaleDateString(loc, {
          weekday: 'long',
          day: 'numeric',
          month: 'long',
          year: 'numeric',
        }));
      }

      if (fmt === 'short') {
        return capitalize(dt.toLocaleDateString(loc, {
          weekday: 'short',
          day: 'numeric',
          month: 'short',
        }));
      }

      return capitalize(dt.toLocaleDateString(loc, {
        weekday: 'long',
        day: 'numeric',
        month: 'long',
      }));
    } catch (_) {
      return dateStr;
    }
  }

  function sanitizeHTML(html) {
    var allowed = /^(br|p|h[1-6]|strong|em|b|i|u|a|ul|ol|li|span|div)$/i;
    var d = document.createElement('div');
    d.innerHTML = String(html || '');

    (function clean(node) {
      var toRemove = [];

      node.childNodes.forEach(function(child) {
        if (child.nodeType === 1) {
          if (!allowed.test(child.tagName)) {
            toRemove.push(child);
          } else {
            ['onclick', 'onerror', 'onload', 'src', 'href'].forEach(function(attr) {
              if (attr === 'href') return;
              child.removeAttribute(attr);
            });

            clean(child);
          }
        }
      });

      toRemove.forEach(function(n) {
        n.parentNode.replaceChild(document.createTextNode(n.textContent), n);
      });
    })(d);

    return d.innerHTML;
  }

  /* ════════════════════════════════════
   * 8. GROUPBY VISUEL
   * ════════════════════════════════════ */

  function getGroupKey(item, groupBy) {
    if (!groupBy) return null;
    var grouping = getCollectionBlocks() && getCollectionBlocks().grouping;
    if (grouping) return grouping.keys(item, groupBy)[0];
    if (groupBy === 'category') return item.categories[0] || '\u2014';

    if (typeof groupBy === 'object' && groupBy.tagPrefix) {
      var val = getTagValuesByPrefix(item, groupBy.tagPrefix)[0] || '\u2014';

      if (groupBy.groupByDay && val !== '\u2014') {
        var datePart = getISODatePart(val);
        return datePart || val;
      }

      if (groupBy.groupByYear && val !== '\u2014') {
        var year = getISOYear(val);
        return year || val;
      }

      return val;
    }

    return null;
  }

  function sortGroupKeys(keys, groupOrder) {
    var grouping = getCollectionBlocks() && getCollectionBlocks().grouping;
    if (grouping) return grouping.order(keys, groupOrder);
    if (Array.isArray(groupOrder)) {
      var om = new Map(groupOrder.map(function(v, i) {
        return [norm(v), i];
      }));

      return keys.slice().sort(function(a, b) {
        var ai = om.has(norm(a)) ? om.get(norm(a)) : 9999;
        var bi = om.has(norm(b)) ? om.get(norm(b)) : 9999;
        return ai !== bi ? ai - bi : norm(a).localeCompare(norm(b));
      });
    }

    if (groupOrder === 'alpha') {
      return keys.slice().sort(function(a, b) {
        return norm(a).localeCompare(norm(b));
      });
    }

    return keys;
  }

  function isDateStatusGroupBy(groupBy) {
    return groupBy &&
      typeof groupBy === 'object' &&
      norm(groupBy.type) === 'datestatus';
  }

  function renderDateStatusGrouped(items, cfg, grid, groupBy) {
    var groups = new Map();
    var discoveredKeys = [];
    var include = Array.isArray(groupBy.include) ? groupBy.include.map(norm) : [];
    var fallbackStatus = groupBy.fallbackStatus ? norm(groupBy.fallbackStatus) : 'undated';
    var idx = 0;

    items.forEach(function(item) {
      var status = getConfiguredDateStatus(item, groupBy, cfg);
      var key = norm(status || fallbackStatus);

      if (!key || (include.length && include.indexOf(key) === -1)) return;

      if (!groups.has(key)) {
        groups.set(key, []);
        discoveredKeys.push(key);
      }

      groups.get(key).push(item);
    });

    var configuredOrder = Array.isArray(groupBy.order)
      ? groupBy.order.map(norm)
      : ['current', 'upcoming', 'past', 'undated'];
    var orderedKeys = configuredOrder.filter(function(key, index, arr) {
      return groups.has(key) && arr.indexOf(key) === index;
    });

    discoveredKeys.forEach(function(key) {
      if (orderedKeys.indexOf(key) === -1) orderedKeys.push(key);
    });

    var labels = Object.assign({
      current: 'Current',
      upcoming: 'Upcoming',
      past: 'Past',
      undated: 'Undated',
    }, groupBy.labels || {});
    var headingLevel = Math.min(6, Math.max(1, Number(groupBy.headingLevel || 2)));

    grid.classList.add('cb-grid--date-status-groups', 'qb-grid--date-status-groups');

    orderedKeys.forEach(function(key) {
      var groupItems = groups.get(key) || [];
      if (!groupItems.length) return;

      var keySlug = slugify(key) || 'undated';
      var headingId = 'qb-' + slugify(cfg.key || 'query') + '-date-status-' + keySlug;
      var section = el('section', {
        class: qCardClass(
          'cb-date-status-group cb-date-status-group--' + keySlug,
          'qb-date-status-group qb-date-status-group--' + keySlug
        ),
        'data-date-status': key,
      });
      var marker = el('div', {
        class: qCardClass('cb-date-status-group__marker', 'qb-date-status-group__marker'),
      });
      var heading = el('div', {
        class: qCardClass('cb-date-status-group__heading', 'qb-date-status-group__heading'),
        id: headingId,
      });
      var itemsWrap = el('div', {
        class: qCardClass('cb-date-status-group__items', 'qb-date-status-group__items'),
      });

      section.setAttribute('aria-labelledby', headingId);
      heading.setAttribute('role', 'heading');
      heading.setAttribute('aria-level', String(headingLevel));
      setText(heading, Object.prototype.hasOwnProperty.call(labels, key) ? labels[key] : key);
      marker.appendChild(heading);

      groupItems.forEach(function(item) {
        itemsWrap.appendChild(buildCard(item, cfg, idx++));
      });

      section.appendChild(marker);
      section.appendChild(itemsWrap);
      grid.appendChild(section);
    });
  }

  function renderGrouped(items, cfg, grid, activeGroupFilter) {
    var groupBy = (cfg.display && cfg.display.groupBy) || null;
    var groupOrder = (cfg.display && cfg.display.groupOrder) || 'collection';
    var idx = 0;

    if (!groupBy) {
      items.forEach(function(item) {
        grid.appendChild(buildCard(item, cfg, idx++));
      });
      return;
    }

    if (isDateStatusGroupBy(groupBy)) {
      renderDateStatusGrouped(items, cfg, grid, groupBy);
      return;
    }

    var orderedKeys = [];
    var groups = new Map();

    items.forEach(function(item) {
      var grouping = getCollectionBlocks() && getCollectionBlocks().grouping;
      var keys = grouping ? grouping.keys(item, groupBy) : [];

      if (!grouping && groupBy.groupByDay && groupBy.tagPrefix) {
        var allVals = getTagValuesByPrefix(item, groupBy.tagPrefix);

        allVals.forEach(function(v) {
          var part = getISODatePart(v) || v;
          if (keys.indexOf(part) === -1) keys.push(part);
        });
      }

      if (!keys.length) keys = [getGroupKey(item, groupBy)];

      keys.forEach(function(key) {
        if (activeGroupFilter && ![].concat(activeGroupFilter).some(function(value) {
          return norm(key) === norm(value);
        })) return;

        if (!groups.has(key)) {
          groups.set(key, []);
          orderedKeys.push(key);
        }

        groups.get(key).push(item);
      });
    });

    var isDateKey = function(k) {
      return /^\d{4}-\d{2}-\d{2}$/.test(k);
    };

    var todayStr = (function() {
      var dbg = cfg.debug;
      var now = (dbg && typeof dbg === 'object' && dbg.mockDate)
        ? new Date(dbg.mockDate + 'T00:00:00')
        : new Date();

      return now.getFullYear() + '-' +
        String(now.getMonth() + 1).padStart(2, '0') + '-' +
        String(now.getDate()).padStart(2, '0');
    })();

    var gbCfg = cfg.display && cfg.display.groupBy;
    var hasDateKeys = orderedKeys.some(isDateKey);
    var useSmartDate = gbCfg &&
      gbCfg.groupByDay &&
      gbCfg.highlightToday !== false &&
      hasDateKeys;

    var sortedKeys;

    if (useSmartDate) {
      var futureKeys = orderedKeys.filter(function(k) {
        return k >= todayStr;
      }).sort();

      var pastKeys = orderedKeys.filter(function(k) {
        return k < todayStr;
      }).sort().reverse();

      sortedKeys = futureKeys.concat(pastKeys);
    } else if (gbCfg && gbCfg.groupByDay && gbCfg.highlightToday === false && hasDateKeys) {
      var dateKeys = orderedKeys.filter(isDateKey).sort();
      var otherKeys = sortGroupKeys(orderedKeys.filter(function(k) {
        return !isDateKey(k);
      }), groupOrder);

      sortedKeys = dateKeys.concat(otherKeys);
    } else {
      sortedKeys = sortGroupKeys(orderedKeys, groupOrder);
    }

    var labelFmt = (gbCfg && gbCfg.groupLabelFormat) || 'date';

    sortedKeys.forEach(function(key) {
      var gi = groups.get(key) || [];
      if (!gi.length) return;
      if (gbCfg && gbCfg.scopeDates && gbCfg.groupByDay) {
        gi = sortItems(gi, { type: { tagPrefix: gbCfg.tagPrefix },
          filterPrefix: gbCfg.tagPrefix }, { tags: { [gbCfg.tagPrefix]: key } });
      }

      var grouping = getCollectionBlocks() && getCollectionBlocks().grouping;
      var h = grouping ? grouping.heading({ key: key, blockPrefix: 'qb',
        level: gbCfg && gbCfg.headingLevel }) : el('div', {
        class: 'cb-group-heading qb-group-heading',
        'data-group': key,
        role: 'heading',
        'aria-level': String((gbCfg && gbCfg.headingLevel) || 3),
        style: 'grid-column:1 / -1',
      });

      h.style.gridColumn = '1 / -1';
      var headingLabel;

      if (isDateKey(key)) {
        if (useSmartDate && key === todayStr) {
          headingLabel = 'Aujourd\u2019hui';
        } else if (useSmartDate && key < todayStr) {
          headingLabel = formatGroupDate(key, null, labelFmt);
          h.classList.add('cb-group-heading--past', 'qb-group-heading--past');
        } else {
          headingLabel = formatGroupDate(key, null, labelFmt);
        }
      } else {
        headingLabel = key;
      }

      setText(h, headingLabel);
      grid.appendChild(h);

      gi.forEach(function(item) {
        if (gbCfg && gbCfg.scopeDates && gbCfg.groupByDay && gbCfg.tagPrefix) {
          item = Object.assign({}, item, { tags: (item.tags || []).filter(function(tag) {
            var parsed = parseTag(tag);
            return norm(parsed.prefix) !== norm(gbCfg.tagPrefix) || getISODatePart(parsed.value) === key;
          }) });
        }
        grid.appendChild(buildCard(item, cfg, idx++));
      });
    });
  }


function appendPlainItemsProgressive(items, cfg, grid, startIndex, batchSize, done) {
  var utils = getCollectionUtils();
  var token = grid.__qbRenderToken;
  function isCurrent() { return token === grid.__qbRenderToken; }

  if (utils && typeof utils.appendProgressiveDOM === 'function') {
    return utils.appendProgressiveDOM(items, grid, function(item, cardIndex) {
      return buildCard(item, cfg, cardIndex);
    }, {
      startIndex: startIndex,
      isCurrent: isCurrent,
      batchSize: batchSize,
      done: done,
    });
  }

  var index = 0;
  var size = Math.max(1, Number(batchSize || 8));

  function appendBatch() {
    if (!isCurrent()) return;
    var frag = document.createDocumentFragment();
    var end = Math.min(index + size, items.length);

    for (; index < end; index++) {
      frag.appendChild(buildCard(items[index], cfg, startIndex + index));
    }

    grid.appendChild(frag);

    if (index < items.length) {
      requestAnimationFrame(appendBatch);
    } else if (typeof done === 'function') {
      done();
    }
  }

  appendBatch();
}

  /* ════════════════════════════════════
   * 9. TRI CHRONOLOGIQUE DATES
   * ════════════════════════════════════ */

  var MONTH_MAP = {
    january:1, february:2, march:3, april:4, may:5, june:6, july:7, august:8, september:9, october:10, november:11, december:12,
    janvier:1, fevrier:2, mars:3, avril:4, mai:5, juin:6, juillet:7, aout:8, septembre:9, octobre:10, novembre:11, decembre:12,
  };

  function parseTagDate(str) {
    var s = String(str || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    var m = s.match(/(\d{1,2})\s+([a-z]+)\s+(\d{4})/);

    if (!m || !MONTH_MAP[m[2]]) return null;

    return new Date(
      parseInt(m[3], 10),
      MONTH_MAP[m[2]] - 1,
      parseInt(m[1], 10)
    ).getTime();
  }

  function sortTagValues(vals, prefix, datePrefix) {
    var isDate = datePrefix && norm(prefix) === norm(datePrefix);

    if (!isDate) {
      return vals.slice().sort(function(a, b) {
        return norm(a).localeCompare(norm(b));
      });
    }

    return vals.slice().sort(function(a, b) {
      var ap = parseISO(a);
      var bp = parseISO(b);

      if (ap && bp) return ap.ts - bp.ts;

      var at = parseTagDate(a);
      var bt = parseTagDate(b);

      if (at !== null && bt !== null) return at - bt;
      return at !== null ? -1 : bt !== null ? 1 : norm(a).localeCompare(norm(b));
    });
  }

  function isDatePrefix(prefix, datePrefix) {
    return !!(datePrefix && norm(prefix) === norm(datePrefix));
  }

  function shouldCollapseDateFilter(pd, datePrefix, format) {
    if (!pd) return false;
    if (pd.filterGranularity === 'day') return true;
    if (!isDatePrefix(pd.prefix, datePrefix)) return false;

    var granularity = String(pd.filterGranularity || '').toLowerCase();
    if (granularity === 'value' || granularity === 'exact' || granularity === 'time') return false;
    if (granularity === 'day') return true;

    var fmt = format || 'day';
    return fmt === 'day' ||
      fmt === 'date' ||
      fmt === 'short' ||
      fmt === 'numeric';
  }

  function collapseDateFilterValues(vals) {
    var seen = {};
    var out = [];

    vals.forEach(function(value) {
      var datePart = getISODatePart(value);
      var key = datePart || value;
      var seenKey = norm(key);

      if (seen[seenKey]) return;
      seen[seenKey] = true;
      out.push(key);
    });

    return out;
  }

  /* ════════════════════════════════════
   * 10. STICKY
   * ════════════════════════════════════ */

  function setupSticky(sentinel, wrapper, stickyTop) {
    if (!('IntersectionObserver' in window)) return;

    addUiClasses(wrapper, CLS_FILTERS_WRAPPER_STICKY);

    if (stickyTop && stickyTop !== '0px') {
      wrapper.style.setProperty('--qb-sticky-top', stickyTop);
    }

    new IntersectionObserver(function(entries) {
      toggleUiClasses(wrapper, CLS_FILTERS_WRAPPER_STUCK, !entries[0].isIntersecting);
    }, { threshold: 0 }).observe(sentinel);
  }

  /* ════════════════════════════════════
   * 11. PANNEAU MOBILE
   * ════════════════════════════════════ */

  function buildMobilePanel(appendSecondary, tabPool, i18n, ownerBlock, sharedControls, options) {
    options = options || {};
    var panel = el('div', {
      class: CLS_MOBILE_PANEL,
      'aria-hidden': 'true',
      role: 'dialog',
      'aria-modal': 'true',
      'aria-label': i18n.filterToggle || 'Filtrer',
    });

    var inner = el('div', { class: CLS_MOBILE_PANEL_INNER });

    var header = el('div', { class: CLS_MOBILE_PANEL_HEADER });

    var panelClearBtn = null;

    if (i18n._hasClearAll) {
      panelClearBtn = el('button', {
        class: CLS_CLEAR_ALL + ' ' + CLS_CLEAR_ALL_PANEL,
        type: 'button',
      });

      var panelClearIcon = el('span', { class: CLS_ICON });
      panelClearIcon.textContent = i18n.filterResetIcon || 'refresh';
      panelClearIcon.setAttribute('aria-hidden', 'true');

      panelClearBtn.appendChild(panelClearIcon);
      panelClearBtn.appendChild(document.createTextNode(' ' + (i18n._clearAllText || 'Réinitialiser')));
      panelClearBtn.style.display = 'none';

      header.appendChild(panelClearBtn);
    }

    var closeBtn = el('button', {
      class: CLS_MOBILE_PANEL_CLOSE + ' ' + CLS_ICON_BTN,
      type: 'button',
      'aria-label': 'Fermer',
    });

    var closeIcon = el('span', { class: CLS_ICON });
    closeIcon.textContent = i18n.filterClose || 'close';
    closeIcon.setAttribute('aria-hidden', 'true');
    closeBtn.appendChild(closeIcon);
    header.appendChild(closeBtn);

    inner.appendChild(header);

    var filtersZone = el('div', { class: CLS_MOBILE_FILTERS_ZONE });
    inner.appendChild(filtersZone);
    var applyBtn = null;
    if (options.apply) {
      applyBtn = el('button', { type: 'button', class: 'cb-mobile-panel__apply qb-mobile-panel__apply' });
      applyBtn.textContent = i18n.filterApply || 'Voir les résultats';
      applyBtn.addEventListener('click', close);
      inner.appendChild(applyBtn);
    }
    panel.appendChild(inner);

    var backdrop = el('div', { class: CLS_BACKDROP });
    backdrop.addEventListener('click', close);

    function syncContext() {
      if (!ownerBlock) return;

      Array.from(panel.classList).forEach(function(c) {
        if (
          c.indexOf('cb--') === 0 ||
          c.indexOf('qb--') === 0 ||
          c.indexOf('cb-tab--') === 0 ||
          c.indexOf('qb-tab--') === 0 ||
          c.indexOf('cb-block--') === 0 ||
          c.indexOf('qb-block--') === 0 
        ) {
          panel.classList.remove(c);
        }
      });

      var previousCustomClasses = panel.getAttribute('data-cb-classes') || '';
      removeUiClasses(panel, previousCustomClasses);

      ['data-cb-key', 'data-qb-key', 'data-cb-label', 'data-qb-label', 'data-cb-tab', 'data-qb-tab'].forEach(function(attr) {
        if (ownerBlock.hasAttribute(attr)) {
          panel.setAttribute(attr, ownerBlock.getAttribute(attr));
        } else {
          panel.removeAttribute(attr);
        }
      });

      var customClasses = ownerBlock.getAttribute('data-cb-classes') || '';
      if (customClasses) {
        addUiClasses(panel, customClasses);
        panel.setAttribute('data-cb-classes', customClasses);
      } else {
        panel.removeAttribute('data-cb-classes');
      }

      Array.from(ownerBlock.classList).forEach(function(c) {
        if (
          c.indexOf('cb--') === 0 ||
          c.indexOf('qb--') === 0 ||
          c.indexOf('cb-tab--') === 0 ||
          c.indexOf('qb-tab--') === 0 ||
          c.indexOf('cb-block--') === 0 ||
          c.indexOf('qb-block--') === 0 
        ) {
          panel.classList.add(c);
        }
      });

      var section = ownerBlock.closest('[data-section-theme]');
      if (section) {
        panel.setAttribute('data-section-theme', section.getAttribute('data-section-theme'));
      } else {
        panel.removeAttribute('data-section-theme');
      }
    }

    var previousFocus = null;
    var placeholder = sharedControls ? document.createComment('Filter controls') : null;
    var isOpen = false;
    var extra = null, extraPlaceholder = document.createComment('Active filters');
    function open() {
      if (isOpen) return;
      previousFocus = document.activeElement;
      isOpen = true;
      if (!panel.parentNode || panel.parentNode !== document.body) {
        document.body.appendChild(panel);
      }

      if (!backdrop.parentNode || backdrop.parentNode !== document.body) {
        document.body.insertBefore(backdrop, panel);
      }

      addUiClasses(backdrop, CLS_BACKDROP_VISIBLE);

      syncContext();

      filtersZone.innerHTML = '';
      if (sharedControls) {
        sharedControls.parentNode.insertBefore(placeholder, sharedControls);
        filtersZone.appendChild(sharedControls);
      } else appendSecondary(tabPool(), filtersZone);
      extra = options.activeChips && options.activeChips();
      if (extra && extra.parentNode) {
        extra.parentNode.insertBefore(extraPlaceholder, extra);
        filtersZone.appendChild(extra);
      }

      panel.setAttribute('aria-hidden', 'false');
      addUiClasses(panel, CLS_MOBILE_PANEL_OPEN);

      addUiClasses(document.body, CLS_PANEL_OPEN_BODY);

      closeBtn.focus();
    }

    function close() {
      if (!isOpen) return;
      isOpen = false;
      if (options.beforeClose) options.beforeClose();
      if (sharedControls && placeholder.parentNode) placeholder.replaceWith(sharedControls);
      if (extra && extraPlaceholder.parentNode) extraPlaceholder.replaceWith(extra);
      if (previousFocus && previousFocus.isConnected) previousFocus.focus();
      panel.setAttribute('aria-hidden', 'true');
      removeUiClasses(panel, CLS_MOBILE_PANEL_OPEN);
      removeUiClasses(backdrop, CLS_BACKDROP_VISIBLE);
      removeUiClasses(document.body, CLS_PANEL_OPEN_BODY);
    }

    closeBtn.addEventListener('click', close);

    panel.addEventListener('click', function(e) {
      if (e.target === panel) close();
    });

    function onPanelKeydown(e) {
      if (isOpen && e.key === 'Tab') {
        var focusable = Array.from(panel.querySelectorAll('button:not([disabled]), select, input, a[href]'))
          .filter(function(node) { return node.offsetParent !== null; });
        var first = focusable[0], last = focusable[focusable.length - 1];
        if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
        else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
      }
      if (e.key === 'Escape' && panel.classList.contains('qb-mobile-panel--open')) {
        close();
      }
    }
    document.addEventListener('keydown', onPanelKeydown);

    return {
      panel: panel,
      open: open,
      close: close,
      panelClearBtn: panelClearBtn,
      syncContext: syncContext,
      applyBtn: applyBtn,
      destroy: function() {
        close();
        document.removeEventListener('keydown', onPanelKeydown);
        panel.remove(); backdrop.remove();
      },
    };
  }

  /* ════════════════════════════════════
   * 12. FILTRES UI
   * ════════════════════════════════════ */

  // URL state is opt-in and owns only the explicitly mapped query parameters.
  function filterURLContract(fc) {
    if (!fc.urlState) return null;
    var options = fc.urlState === true ? {} : fc.urlState;
    var tags = Object.assign({}, options.tags || {});
    if (fc.publicationYear) tags[PUBLICATION_YEAR_FILTER_KEY] = options.publicationYear || 'year';
    if (fc.urlState === true) {
      [fc].concat(fc.tabs || []).forEach(function(part) {
        normalizePrefixes(part.tagPrefixes, fc.layout || 'pills').forEach(function(pd) {
          tags[pd.prefix] = 'tag.' + pd.prefix;
        });
      });
    }
    return { tab: options.tab || 'tab', category: options.category || 'category',
      search: options.search || 'search', tags: tags };
  }

  function readFilterURL(fc, fallbackIndex, address) {
    var contract = filterURLContract(fc);
    if (!contract) return null;
    var params = new URL(address || window.location.href, window.location.href).searchParams;
    var tabs = fc.tabs || [], index = fallbackIndex;
    var tabValue = params.get(contract.tab);
    tabs.forEach(function(tab, i) {
      if (String(tab.id || slugify(tab.label || String(i))) === tabValue) index = i;
    });
    var owned = [contract.tab, contract.category, contract.search].concat(Object.values(contract.tags));
    var hasURLState = owned.some(function(key) { return params.has(key); });
    var part = tabs[index] || {}, tags = hasURLState ? {} : Object.assign({}, fc.defaultTags || {});
    var definitions = normalizePrefixes(fc.scope === 'all-tabs' ? fc.tagPrefixes :
      (part.tagPrefixes || fc.tagPrefixes), fc.layout || 'pills');
    definitions.forEach(function(pd) {
      var key = contract.tags[pd.prefix], values = key ? params.getAll(key).filter(Boolean) : [];
      values = values.filter(function(value) { return value !== '*' || pd.includeAny; });
      if (values.length) tags[pd.prefix] = values.length === 1 ? values[0] : Array.from(new Set(values));
    });
    if (fc.publicationYear && hasURLState) {
      var yearValue = params.get(contract.tags[PUBLICATION_YEAR_FILTER_KEY]);
      if (/^\d{4}$/.test(yearValue || '')) tags[PUBLICATION_YEAR_FILTER_KEY] = yearValue;
    }
    return { tabIndex: index, defaults: !hasURLState, category: fc.categories !== false
        ? (hasURLState ? params.get(contract.category) : fc.defaultCategory || null) : null,
      tags: tags, search: fc.search !== false ? (params.get(contract.search) || '') : '' };
  }

  function buildFilterBar(baseItemsOrGetter, cfg, onFilter, onTabChange, getTabPrefixes, ownerBlock, ensureFilterOptions, defaultTabIndex, initialURLState, areCountsComplete) {
    if (cfg.filters === false) return null;

    var fc = cfg.filters || {};
    var shared = fc.scope === 'all-tabs';
    var showCounts = fc.tabCounts === true || (shared && fc.tabCounts !== false);
    var showChips = fc.activeChips === true || (shared && fc.activeChips !== false);
    var globalLayout = fc.layout || 'pills';
    var datePrefix = fc.datePrefix || null;

    var i18n = Object.assign({
      all: 'Tout',
      searchPlaceholder: 'Rechercher\u2026',
      filterToggle: 'Filtrer',
      filterClose: 'close',
    }, cfg.i18n || {});

    if (fc.clearAll) {
      i18n._hasClearAll = true;
      i18n._clearAllText = typeof fc.clearAll === 'string' ? fc.clearAll : 'R\u00e9initialiser';
    }

    var prefixDefs = normalizePrefixes(fc.tagPrefixes, globalLayout);
    var useMobilePanel = fc.mobilePanel === true;
    var mobilePanelBp = fc.mobilePanelBreakpoint === 'always'
      ? Infinity
      : Number(fc.mobilePanelBreakpoint || 768);

    var wrapper = el('div', { class: CLS_FILTERS_WRAPPER });
    if (shared) addUiClasses(wrapper, 'cb-filters-wrapper--shared qb-filters-wrapper--shared');
    var bar = el('div', { class: CLS_FILTERS });
    wrapper.appendChild(bar);

    var state = {
      tab: null,
      category: null,
      tags: {},
      search: '',
    };

    var activeTabIndex = defaultTabIndex || 0;
    var urlContract = filterURLContract(fc);
    var restoringURL = false;
    var usingURLDefaults = initialURLState && initialURLState.defaults;
    if (initialURLState) {
      state.category = initialURLState.category;
      state.tags = Object.assign({}, initialURLState.tags);
      state.search = initialURLState.search;
    }
    function writeURL(replace) {
      if (!urlContract || restoringURL) return;
      var url = encodeFilterURL(window.location.href, fc, state, activeTabIndex);
      if (url.href !== window.location.href) {
        window.history[replace ? 'replaceState' : 'pushState'](window.history.state, '', url.href);
      }
    }

    var secondaryEl = null;
    var mobileObj = null;
    var toggleBtn = null;
    var panelClearBtn = null;
    var clearAllBtn = null;
    var chipsEl = null;
    var tabButtons = [];
    var countsComplete = false;
    var tabsWrapper = null;
    var searchTimers = new Set();
    var defaultsResolved = false;
    var dropdownFacets = new Map();
    var destroyed = false, breakpointObserver = null;
    var breakpointListener = null, urlRestore = null;

    function projectedPool(pool) {
      var service = getCollectionBlocks() && getCollectionBlocks().selection;
      return service && service.project
        ? pool.map(function(item) { return service.project(item, state, fc); }) : pool;
    }

    function refreshDropdowns() {
      if (destroyed) return;
      var complete = !areCountsComplete || areCountsComplete();
      dropdownFacets.forEach(function(facet, select) {
        if (!secondaryEl || !secondaryEl.contains(select)) {
          dropdownFacets.delete(select); return;
        }
        Array.from(select.options).forEach(function(option) {
          if (!fc.optionCounts || !option.value) return;
          var candidate = Object.assign({}, state, { tags: Object.assign({}, state.tags) });
          var value = option.__cbValues || option.value;
          if (facet === 'categories') candidate.category = value;
          else candidate.tags[facet] = value;
          var count = tabPool().filter(function(item) {
            return matchesUIFilters(item, candidate, fc);
          }).length;
          option.textContent = option.dataset.cbLabel + ' (' + count + (complete ? '' : '+') + ')';
          option.disabled = complete && count === 0 && !option.selected;
        });
        if (fc.controlSizing === 'content' && select.selectedOptions.length) {
          // Measure only the chosen label, not the longest hidden option.
          var style = getComputedStyle(select), ruler = document.createElement('span');
          ruler.style.cssText = 'position:absolute;visibility:hidden;white-space:pre;pointer-events:none';
          ['fontFamily', 'fontSize', 'fontStretch', 'fontWeight', 'fontStyle',
            'fontVariant', 'fontFeatureSettings', 'textTransform'].forEach(function(key) {
            ruler.style[key] = style[key];
          });
          ruler.style.letterSpacing = style.letterSpacing;
          ruler.textContent = select.selectedOptions[0].textContent;
          document.body.appendChild(ruler);
          var width = ruler.getBoundingClientRect().width +
            (parseFloat(style.paddingLeft) || 0) + (parseFloat(style.paddingRight) || 0) + 6;
          ruler.remove();
          select.parentNode.style.setProperty('--cb-filter-control-width', Math.ceil(width) + 'px');
        }
      });
    }

    function getBaseItems() {
      return typeof baseItemsOrGetter === 'function'
        ? (baseItemsOrGetter() || [])
        : (baseItemsOrGetter || []);
    }

    function emit(replaceURL) {
      if (destroyed) return;
      updateTabCounts(true);
      refreshDropdowns();
      renderChips();
      writeURL(replaceURL === true);
      var t = {};

      Object.keys(state.tags).forEach(function(k) {
        t[k] = state.tags[k];
      });

      onFilter({
        tab: state.tab,
        category: state.category,
        tags: t,
        search: state.search,
      });

      updateToggleBadge();

      var hasActive = countActive() > 0;
      var alwaysPanel = mobilePanelBp === Infinity;

      if (clearAllBtn) {
        clearAllBtn.style.display = (hasActive && !alwaysPanel && !isMobileMode) ? '' : 'none';
      }

      if (panelClearBtn) {
        panelClearBtn.style.display = hasActive ? '' : 'none';
      }

      if (mobileObj && mobileObj.syncContext) {
        mobileObj.syncContext();
      }
    }

    function resetOtherFilters(exceptType, exceptKey) {
      if (!fc.resetOthers) return;
      clearSearchTimers();

      if (exceptType !== 'category') state.category = null;
      if (exceptType !== 'publicationYear') state.tags[PUBLICATION_YEAR_FILTER_KEY] = null;

      var activePrefixDefs = (!shared && getTabPrefixes && getTabPrefixes())
        ? normalizePrefixes(getTabPrefixes(), globalLayout)
        : prefixDefs;

      activePrefixDefs.forEach(function(pd) {
        if (exceptType !== 'tag' || exceptKey !== pd.prefix) {
          state.tags[pd.prefix] = null;
        }
      });

      if (exceptType !== 'search') state.search = '';

      if (secondaryEl) {
        secondaryEl.innerHTML = '';
        appendSecondary(tabPool(), secondaryEl);
      }
    }

    function countActive() {
      var n = 0;

      if (state.category) n++;

      Object.keys(state.tags).forEach(function(k) {
        if (state.tags[k]) n++;
      });

      if (state.search) n++;

      return n;
    }

    function updateToggleBadge() {
      if (!toggleBtn) return;

      var n = countActive();
      var badge = toggleBtn.querySelector('.qb-mobile-toggle__badge, .cb-mobile-toggle__badge');

      if (n > 0) {
        if (!badge) {
          badge = el('span', { class: CLS_MOBILE_TOGGLE_BADGE });
          toggleBtn.appendChild(badge);
        }

        badge.textContent = String(n);
      } else {
        if (badge) badge.remove();
      }
    }

    function tabPool() {
      var items = getBaseItems();
      if (shared && tabs.length) return items.filter(function(item) {
        return tabs.some(function(tab) { return matchesConfiguredFilter(item, tab.filter, cfg); });
      });
      return state.tab ? applyTabFilter(items, state.tab, cfg) : items;
    }

    function clearSearchTimers() {
      searchTimers.forEach(clearTimeout); searchTimers.clear();
    }

    function resetSec() {
      clearSearchTimers();
      state.category = null;
      state.tags = {};
      state.search = '';
    }

    function buildPillGroup(vals, displayVals, label, showLabel, getCurrent, onSelect) {
      var wrap = el('div', { class: CLS_FILTER_GROUP + ' ' + CLS_FILTER_GROUP_PILLS });

      if (showLabel && label) {
        var lbl = el('span', { class: CLS_FILTER_LABEL });
        lbl.textContent = label;
        wrap.appendChild(lbl);
      }

      vals.forEach(function(v, vi) {
        var dv = (displayVals && displayVals[vi]) ? displayVals[vi] : v;
        var active = getCurrent() !== null && norm(String(v)) === norm(String(getCurrent()));

        var btn = el('button', {
          class: withUiState(CLS_FILTER_BTN, CLS_FILTER_BTN_ACTIVE, active),
          type: 'button',
        });

        setText(btn, dv);

        btn.addEventListener('click', function() {
          var isCurrent = norm(String(v)) === norm(String(getCurrent() || ''));

          onSelect(isCurrent ? null : v);

          wrap.querySelectorAll('.qb-filter-btn').forEach(function(b) {
            removeUiClasses(b, CLS_FILTER_BTN_ACTIVE);
          });

          if (!isCurrent) addUiClasses(btn, CLS_FILTER_BTN_ACTIVE);

          emit();
        });

        wrap.appendChild(btn);
      });

      return wrap;
    }

    function buildDropdown(vals, displayVals, label, getCurrent, onSelect, labelPosition, facet, allLabel) {
      var wrap = el('div', { class: CLS_FILTER_GROUP + ' ' + CLS_FILTER_GROUP_DROPDOWN });
      var outside = (labelPosition || fc.labelPosition) === 'outside';
      var attrs = { class: CLS_FILTER_SELECT };
      if (outside) {
        do { attrs.id = 'cb-qb-filter-' + (++nextFilterId); }
        while (document.getElementById(attrs.id));
        addUiClasses(wrap, 'cb-filter-group--labeled qb-filter-group--labeled');
        var visibleLabel = el('label', { class: CLS_FILTER_LABEL, htmlFor: attrs.id });
        visibleLabel.textContent = label;
        wrap.appendChild(visibleLabel);
      } else {
        attrs['aria-label'] = label;
      }
      var sel = el('select', attrs);

      var o0 = el('option', { value: '' });
      o0.textContent = allLabel || (outside ? i18n.all : label + ': ' + i18n.all);
      sel.appendChild(o0);

      vals.forEach(function(v, vi) {
        var dv = (displayVals && displayVals[vi]) ? displayVals[vi] : v;
        var o = el('option', { value: Array.isArray(v) ? JSON.stringify(v) : v });
        o.textContent = Array.isArray(dv) ? dv.join(i18n.filterOr || ' ou ') : dv;
        o.dataset.cbLabel = o.textContent;
        if (Array.isArray(v)) o.__cbValues = v;

        if (getCurrent() && norm(v) === norm(getCurrent())) {
          o.selected = true;
        }

        sel.appendChild(o);
      });

      sel.addEventListener('change', function() {
        onSelect(sel.selectedOptions[0].__cbValues || sel.value || null);
        emit();
      });
      if (facet) dropdownFacets.set(sel, facet);

      if (outside) {
        var control = el('span', { class: 'cb-filter-control qb-filter-control' });
        control.appendChild(sel);
        wrap.appendChild(control);
      } else {
        wrap.appendChild(sel);
      }
      return wrap;
    }

    function appendSecondary(pool, container) {
      pool = projectedPool(pool);
      if (fc.publicationYear) {
        var yearsCfg = typeof fc.publicationYear === 'object' ? fc.publicationYear : {};
        var years = uniqBy(pool.map(function(item) {
          return getPublicationYear(item, yearsCfg);
        }).filter(Boolean), norm).sort();
        var selectedYear = state.tags[PUBLICATION_YEAR_FILTER_KEY];
        if (selectedYear && years.indexOf(selectedYear) === -1) years.push(selectedYear);
        years.sort();
        if (yearsCfg.direction !== 'asc') years.reverse();
        if (years.length) {
          var getYear = function() { return state.tags[PUBLICATION_YEAR_FILTER_KEY] || null; };
          var selectYear = function(value) {
            state.tags[PUBLICATION_YEAR_FILTER_KEY] = value;
            resetOtherFilters('publicationYear');
          };
          var yearLabel = yearsCfg.label || 'Year';
          var yearGroup = yearsCfg.layout === 'dropdown'
            ? buildDropdown(years, null, yearLabel, getYear, selectYear, yearsCfg.labelPosition)
            : buildPillGroup(years, null, yearLabel, yearsCfg.showLabel !== false, getYear, selectYear);
          addUiClasses(yearGroup, 'cb-filter-group--years qb-filter-group--years');
          yearGroup.setAttribute('data-filter-control', 'publicationYear');
          container.appendChild(yearGroup);
        }
      }
      if (fc.categories !== false) {
        var catsCfg = (fc.categories && typeof fc.categories === 'object') ? fc.categories : {};
        var catsOrder = catsCfg.order || null;
        var catsShowLbl = catsCfg.showLabel !== false;
        var catsLabel = catsCfg.label || 'Cat\u00e9gorie';

        var cats = catsCfg.values ? catsCfg.values.slice() : uniqBy(pool.reduce(function(a, i) {
          return a.concat(i.categories);
        }, []).filter(Boolean), norm).sort(function(a, b) {
          return norm(a).localeCompare(norm(b));
        });

        if (state.category && !cats.some(function(c) { return norm(c) === norm(state.category); })) {
          cats.push(state.category);
        }
        if (catsOrder) cats = applyCustomOrder(cats, catsOrder);

        if (cats.length > 1 || (shared && (cats.length || state.category))) {
          if (!urlContract && (!shared || !defaultsResolved) && fc.defaultCategory && state.category == null) {
            state.category = fc.defaultCategory;
          }

          var getCategory = function() { return state.category; };
          var selectCategory = function(v) {
            state.category = v;
            resetOtherFilters('category', null);
          };
          var grp = catsCfg.layout === 'dropdown'
            ? buildDropdown(cats, null, catsLabel, getCategory, selectCategory, catsCfg.labelPosition, 'categories', catsCfg.allLabel)
            : buildPillGroup(cats, null, catsLabel, catsShowLbl, getCategory, selectCategory);

          addUiClasses(grp, CLS_FILTER_GROUP_CATS);
          grp.setAttribute('data-filter-control', 'categories');
          container.appendChild(grp);
        }
      }

      var activePrefixDefs = (!shared && getTabPrefixes && getTabPrefixes())
        ? normalizePrefixes(getTabPrefixes(), globalLayout)
        : prefixDefs;

      activePrefixDefs.forEach(function(pd) {
        var raw = uniqBy(pool.reduce(function(a, i) {
          return a.concat(getTagValuesByPrefix(i, pd.prefix));
        }, []).filter(Boolean), norm);

        var fmt = pd.filterFormat || (datePrefix && norm(pd.prefix) === norm(datePrefix) ? 'day' : null);
        var vals = pd.values ? pd.values.slice() : sortTagValues(raw, pd.prefix, datePrefix);
        var collapseByDay = shouldCollapseDateFilter(pd, datePrefix, fmt);

        if (collapseByDay) vals = collapseDateFilterValues(vals);

        if (pd.order) {
          vals = applyCustomOrder(vals, pd.order);
        } else if (norm(pd.direction) === 'desc') {
          vals.reverse();
        }

        var displayVals = fmt ? vals.map(function(v) {
          return formatISOTag(v, fmt) || v;
        }) : vals.slice();
        if (pd.includeAny && vals.length) {
          vals.unshift('*'); displayVals.unshift(pd.anyLabel || pd.prefix);
        }
        // Keep unknown shared values visible so an empty result is explainable.
        var selected = state.tags[pd.prefix];
        if (selected && !(usingURLDefaults && (selected === 'first' || selected === 'last')) && !vals.some(function(v) { return norm(v) === norm(selected); })) {
          vals.unshift(selected); displayVals.unshift(selected);
        }

        if (!vals.length) return;

        var defVal = fc.defaultTags && fc.defaultTags[pd.prefix];

        if (defVal === 'first' && vals.length) defVal = vals[0];
        if (defVal === 'last' && vals.length) defVal = vals[vals.length - 1];

        if (usingURLDefaults && (state.tags[pd.prefix] === 'first' || state.tags[pd.prefix] === 'last')) {
          state.tags[pd.prefix] = defVal;
        }
        if (!urlContract && (!shared || !defaultsResolved) && defVal && !state.tags[pd.prefix]) {
          state.tags[pd.prefix] = defVal;
        }

        // Keep URL/default filtering active without rendering a control.
        if (pd.hidden) return;

        var grp;

        (function(prefix) {
          if (pd.layout === 'dropdown') {
            grp = buildDropdown(
              vals,
              displayVals,
              pd.label || prefix,
              function() { return state.tags[prefix] || null; },
              function(v) {
                state.tags[prefix] = v;
                resetOtherFilters('tag', prefix);
              },
              pd.labelPosition, prefix, pd.allLabel
            );
          } else {
            grp = buildPillGroup(
              vals,
              displayVals,
              prefix,
              pd.showLabel,
              function() { return state.tags[prefix] || null; },
              function(v) {
                state.tags[prefix] = v;
                resetOtherFilters('tag', prefix);
              }
            );
          }
        })(pd.prefix);

        addUiClasses(grp, CLS_FILTER_GROUP_TAG);
        grp.setAttribute('data-prefix', pd.prefix);
        grp.setAttribute('data-filter-control', pd.prefix);
        container.appendChild(grp);
      });

      if (fc.search !== false) {
        var sg = el('div', { class: CLS_FILTER_GROUP + ' ' + CLS_FILTER_GROUP_SEARCH });

        var inp = el('input', {
          class: CLS_FILTER_SEARCH,
          type: 'search',
          placeholder: i18n.searchPlaceholder,
          'aria-label': i18n.searchPlaceholder,
        });

        inp.value = state.search;
        var timer;

        inp.addEventListener('input', function() {
          clearTimeout(timer); searchTimers.delete(timer);

          timer = setTimeout(function() {
            searchTimers.delete(timer);
            state.search = inp.value.trim();
            emit(true);
          }, 200);
          searchTimers.add(timer);
        });

        sg.appendChild(inp);
        sg.setAttribute('data-filter-control', 'search');
        container.appendChild(sg);
      }

      // Order the actual DOM so keyboard and visual navigation agree.
      if (Array.isArray(fc.controlOrder)) {
        var controls = Array.from(container.children);
        fc.controlOrder.forEach(function(key) {
          var control = controls.find(function(node) {
            return node.getAttribute('data-filter-control') === key;
          });
          if (control) { container.appendChild(control); controls.splice(controls.indexOf(control), 1); }
        });
        controls.forEach(function(control) { container.appendChild(control); });
      }
    }

    function rebuildSecondary() {
      clearSearchTimers();
      if (secondaryEl) {
        secondaryEl.innerHTML = '';
        appendSecondary(tabPool(), secondaryEl);
      }
    }

    function updateTabCounts(allowSwitch) {
      if ((!showCounts || !tabButtons.length) && !(mobileObj && mobileObj.applyBtn)) return;
      countsComplete = !areCountsComplete || areCountsComplete();
      var items = getBaseItems().filter(function(item) {
        return matchesUIFilters(item, state, fc);
      });
      var counts = tabs.map(function(tab) {
        return applyTabFilter(items, tab.filter, cfg).length;
      });
      if (mobileObj && mobileObj.applyBtn) {
        mobileObj.applyBtn.textContent = (i18n.filterApply || 'Voir les résultats') +
          ' (' + items.filter(function(item) {
            return !tabs.length || tabs.some(function(tab) {
              return matchesConfiguredFilter(item, tab.filter, cfg);
            });
          }).length + (countsComplete ? '' : '+') + ')';
      }
      if (!showCounts || !tabButtons.length) return;
      // An exact zero may select a useful sibling. Incomplete counts never do.
      if (shared && countsComplete && allowSwitch && !counts[activeTabIndex]) {
        var available = counts.findIndex(function(count) { return count > 0; });
        if (available !== -1) {
          activeTabIndex = available;
          state.tab = tabs[available].filter || null;
          if (onTabChange) onTabChange(tabs[available]);
        }
      }
      tabButtons.forEach(function(button, index) {
        var value = String(counts[index]) + (countsComplete ? '' : '+');
        button.querySelector('.cb-tab-btn__count').textContent = ' (' + value + ')';
        button.setAttribute('aria-label', (tabs[index].label || 'Tab') + ' (' + value + ')');
        button.setAttribute('aria-pressed', index === activeTabIndex ? 'true' : 'false');
        toggleUiClasses(button, CLS_TAB_BTN_ACTIVE, index === activeTabIndex);
        var empty = shared && countsComplete && counts[index] === 0 && index !== activeTabIndex;
        button.disabled = empty;
        toggleUiClasses(button, 'cb-tab-btn--empty qb-tab-btn--empty', empty);
      });
    }

    function chipEntries() {
      var entries = [];
      if (state.category) entries.push({ type: 'category', label: state.category,
        name: (fc.categories && fc.categories.label) || 'Catégorie' });
      Object.keys(state.tags).forEach(function(prefix) {
        var values = [].concat(state.tags[prefix] || []).filter(Boolean);
        if (!values.length) return;
        var pd = prefixDefs.find(function(def) { return def.prefix === prefix; }) || {};
        if (!shared && getTabPrefixes) pd = normalizePrefixes(getTabPrefixes(), globalLayout)
          .find(function(def) { return def.prefix === prefix; }) || pd;
        values.forEach(function(value) {
        var label = value === '*' ? (pd.anyLabel || prefix) : value;
        var fmt = pd.filterFormat || (datePrefix && norm(prefix) === norm(datePrefix) ? 'day' : null);
        if (fmt && value !== '*') label = formatISOTag(value, fmt) || value;
        entries.push({ type: 'tag', key: prefix, value: value, label: label,
          name: prefix === PUBLICATION_YEAR_FILTER_KEY
            ? ((fc.publicationYear || {}).label || 'Year') : (pd.label || prefix) });
        });
      });
      if (state.search) entries.push({ type: 'search', label: state.search,
        name: i18n.searchPlaceholder });
      return entries;
    }

    function renderChips() {
      if (!chipsEl) return;
      chipsEl.innerHTML = '';
      var entries = chipEntries();
      chipsEl.hidden = !entries.length;
      entries.forEach(function(entry, index) {
        var button = el('button', { type: 'button', class: 'cb-filter-chip qb-filter-chip',
          'aria-label': (i18n.removeFilter || 'Retirer le filtre') + ' ' + entry.name + ' : ' + entry.label });
        var label = el('span', { class: 'cb-filter-chip__label qb-filter-chip__label' });
        label.textContent = entry.label;
        var icon = el('span', { class: CLS_ICON + ' cb-filter-chip__remove qb-filter-chip__remove',
          'aria-hidden': 'true' });
        icon.textContent = i18n.filterRemoveIcon || 'close';
        button.appendChild(label); button.appendChild(icon);
        button.addEventListener('click', function() {
          clearSearchTimers();
          if (entry.type === 'category') state.category = null;
          else if (entry.type === 'search') state.search = '';
          else {
            var remainingValues = [].concat(state.tags[entry.key]).filter(function(v) { return v !== entry.value; });
            if (!remainingValues.length) delete state.tags[entry.key];
            else state.tags[entry.key] = remainingValues.length === 1 ? remainingValues[0] : remainingValues;
          }
          rebuildSecondary(); emit();
          var remaining = chipsEl.querySelectorAll('button');
          var next = remaining[Math.min(index, remaining.length - 1)] || toggleBtn ||
            secondaryEl.querySelector('select, input, button');
          if (next && next.offsetParent) next.focus();
        });
        chipsEl.appendChild(button);
      });
    }

    var tabs = Array.isArray(fc.tabs) ? fc.tabs : [];

    if (tabs.length) {
      var tabGroup = el('div', { class: CLS_FILTER_GROUP + ' ' + CLS_FILTER_GROUP_TABS });
      var defIdx = defaultTabIndex != null
        ? defaultTabIndex
        : resolveDefaultTabIndex(fc, cfg);

      tabs.forEach(function(tab, idx) {
        var active = idx === defIdx;

        var btn = el('button', {
          class: withUiState(CLS_TAB_BTN, CLS_TAB_BTN_ACTIVE, active),
          type: 'button',
        });

        if (tab.labelIcon) {
          var ic = el('span', { class: CLS_ICON });
          ic.textContent = tab.labelIcon;
          btn.appendChild(ic);
        } else {
          setText(btn, tab.label || 'Tab');
        }

        if (showCounts) {
          btn.appendChild(el('span', { class: 'cb-tab-btn__count qb-tab-btn__count', 'aria-hidden': 'true' }));
          tabButtons.push(btn);
        }

        if (active) {
          state.tab = tab.filter || null;
          if (onTabChange) onTabChange(tab);
        }

        btn.addEventListener('click', function() {
          if (btn.classList.contains('qb-tab-btn--active')) return;

          tabGroup.querySelectorAll('.qb-tab-btn').forEach(function(b) {
            removeUiClasses(b, CLS_TAB_BTN_ACTIVE);
          });

          addUiClasses(btn, CLS_TAB_BTN_ACTIVE);

          activeTabIndex = idx;
          state.tab = tab.filter || null;
          if (!shared) resetSec();

          if (onTabChange) onTabChange(tab);

          Promise.resolve(ensureFilterOptions ? ensureFilterOptions(tabPool) : null).catch(function(err) {
            if (cfg.debug) console.warn('[QueryBlock]', cfg.key, 'filter options fetch failed', err);
          }).then(function() {
            if (mobileObj && mobileObj.syncContext) mobileObj.syncContext();
            rebuildSecondary();
            emit();
          });
        });

        tabGroup.appendChild(btn);
      });

      bar.appendChild(tabGroup);
    }

    secondaryEl = el('div', { class: CLS_FILTERS_SECONDARY });
    appendSecondary(tabPool(), secondaryEl);
    defaultsResolved = true;
    bar.appendChild(secondaryEl);

    if (fc.clearAll) {
      clearAllBtn = el('button', {
        class: CLS_CLEAR_ALL,
        type: 'button',
      });

      var _cai = el('span', { class: CLS_ICON });
      _cai.textContent = i18n.filterResetIcon || (shared ? 'close' : 'refresh');
      _cai.setAttribute('aria-hidden', 'true');

      clearAllBtn.appendChild(_cai);
      clearAllBtn.appendChild(document.createTextNode(' ' + (
        typeof fc.clearAll === 'string' ? fc.clearAll : 'R\u00e9initialiser'
      )));

      clearAllBtn.style.display = 'none';

      clearAllBtn.addEventListener('click', function() {
        resetSec();

        secondaryEl.innerHTML = '';
        appendSecondary(tabPool(), secondaryEl);

        emit();
      });

      bar.appendChild(clearAllBtn);
    }

    if (useMobilePanel) {
      toggleBtn = el('button', {
        class: CLS_MOBILE_TOGGLE,
        type: 'button',
      });

      toggleBtn.textContent = i18n.filterToggle;
      toggleBtn.style.display = 'none';

      var tabsGroupEl = bar.querySelector('.qb-filter-group--tabs');

      if (tabsGroupEl) {
        var tabsRow = el('div', { class: CLS_TABS_ROW });
        bar.replaceChild(tabsRow, tabsGroupEl);
        tabsRow.appendChild(tabsGroupEl);
        tabsRow.appendChild(toggleBtn);
      } else {
        var mobileRow = el('div', { class: CLS_MOBILE_FILTER_ROW });
        mobileRow.appendChild(toggleBtn);
        bar.appendChild(mobileRow);
      }

      i18n.filterResetIcon = i18n.filterResetIcon || (shared ? 'close' : 'refresh');
      mobileObj = buildMobilePanel(appendSecondary, tabPool, i18n, ownerBlock, shared ? secondaryEl : null, {
        apply: shared && fc.mobilePanelApply === true,
        activeChips: shared ? function() { return chipsEl; } : null,
        beforeClose: shared ? function() {
          var search = secondaryEl.querySelector('input[type="search"]');
          if (search && search.value.trim() !== state.search) {
            clearSearchTimers(); state.search = search.value.trim(); emit(true);
          }
        } : null
      });
      mobileObj.syncContext();

      toggleBtn.addEventListener('click', function() {
        mobileObj.open();
      });

      panelClearBtn = mobileObj.panelClearBtn || null;

      if (panelClearBtn) {
        panelClearBtn.addEventListener('click', function() {
          resetSec();

          if (secondaryEl) {
            secondaryEl.innerHTML = '';
            appendSecondary(tabPool(), secondaryEl);
          }

          emit();
        });
      }

      var isMobileMode = false;

      function checkBreakpoint() {
        if (destroyed) return;
        var shouldBeMobile = window.innerWidth < mobilePanelBp;

        if (shouldBeMobile === isMobileMode) return;

        isMobileMode = shouldBeMobile;

        toggleUiClasses(wrapper, CLS_FILTERS_MOBILE_MODE, isMobileMode);
        if (tabsWrapper) toggleUiClasses(tabsWrapper, CLS_FILTERS_MOBILE_MODE, isMobileMode);
        if (!isMobileMode && mobileObj) mobileObj.close();
        if (fc.controlSizing === 'content') requestAnimationFrame(refreshDropdowns);

        if (toggleBtn) toggleBtn.style.display = isMobileMode ? '' : 'none';

        if (clearAllBtn) {
          clearAllBtn.style.display = isMobileMode
            ? 'none'
            : (countActive() > 0 ? '' : 'none');
        }

        if (mobileObj && mobileObj.syncContext) {
          mobileObj.syncContext();
        }
      }

      breakpointListener = checkBreakpoint;
      checkBreakpoint();

      if ('ResizeObserver' in window) {
        breakpointObserver = new ResizeObserver(checkBreakpoint);
        breakpointObserver.observe(document.body);
      } else {
        window.addEventListener('resize', checkBreakpoint);
      }
    }

    if (showChips) {
      chipsEl = el('div', { class: 'cb-filters-active qb-filters-active', hidden: true,
        role: 'group', 'aria-label': i18n.activeFilters || 'Filtres actifs' });
      bar.appendChild(chipsEl);
    }
    if (shared && tabs.length) {
      var tabsNode = bar.querySelector('.qb-tabs-row') || tabGroup;
      if (fc.sticky === 'tabs') {
        tabsWrapper = el('div', { class: CLS_FILTERS_WRAPPER +
          ' cb-filters-wrapper--tabs-only qb-filters-wrapper--tabs-only' });
        tabsWrapper.appendChild(tabsNode);
        toggleUiClasses(tabsWrapper, CLS_FILTERS_MOBILE_MODE, !!isMobileMode);
        wrapper.qbTabsWrapper = tabsWrapper;
        if (fc.returnToFilters) {
          var returnBtn = el('button', { type: 'button',
            class: 'cb-filter-return qb-filter-return',
            'aria-label': i18n.returnToFilters || 'Modifier les filtres' });
          var returnIcon = el('span', { class: CLS_ICON, 'aria-hidden': 'true' });
          returnIcon.textContent = i18n.filterReturnIcon || 'tune';
          returnBtn.appendChild(returnIcon);
          tabsNode.appendChild(returnBtn);
          returnBtn.addEventListener('click', function() {
            if (isMobileMode && mobileObj) mobileObj.open();
            else {
              wrapper.scrollIntoView({ block: 'start', behavior:
                matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
              var first = secondaryEl.querySelector('select, input, button');
              if (first) first.focus({ preventScroll: true });
            }
          });
        }
      } else bar.appendChild(tabsNode);
    }

    if (urlContract) {
      function restoreURL() {
        if (!ownerBlock.isConnected) {
          window.removeEventListener('popstate', restoreURL);
          return;
        }
        var restored = readFilterURL(fc, resolveDefaultTabIndex(fc, cfg));
        activeTabIndex = restored.tabIndex;
        usingURLDefaults = restored.defaults;
        state.tab = tabs[activeTabIndex] ? tabs[activeTabIndex].filter || null : null;
        state.category = restored.category; state.tags = restored.tags; state.search = restored.search;
        if (tabs[activeTabIndex] && onTabChange) onTabChange(tabs[activeTabIndex]);
        (tabGroup || wrapper).querySelectorAll('.qb-tab-btn').forEach(function(btn, index) {
          toggleUiClasses(btn, CLS_TAB_BTN_ACTIVE, index === activeTabIndex);
        });
        rebuildSecondary();
        if (mobileObj) {
          mobileObj.close(); mobileObj.syncContext();
        }
        restoringURL = true;
        emit();
        restoringURL = false;
        if (shared) writeURL(true);
      }
      urlRestore = restoreURL;
      window.addEventListener('popstate', restoreURL);
    }
    updateTabCounts(true);
    // Initial widths are measured after the detached filter UI is inserted.
    requestAnimationFrame(refreshDropdowns);
    if (fc.controlSizing === 'content' && document.fonts) document.fonts.ready.then(refreshDropdowns);
    if (shared) writeURL(true);
    renderChips();
    updateToggleBadge();
    if (clearAllBtn && countActive() > 0 && mobilePanelBp !== Infinity && !isMobileMode) {
      clearAllBtn.style.display = '';
    }
    wrapper.qbFilterState = function() {
      return { tab: state.tab, category: state.category,
        tags: Object.assign({}, state.tags), search: state.search };
    };

    wrapper.qbRebuildSecondary = function() {
      rebuildSecondary();
      updateTabCounts(false);
      refreshDropdowns();
      renderChips();
      updateToggleBadge();
      if (mobileObj && mobileObj.syncContext) mobileObj.syncContext();
    };

    wrapper.qbRefreshCounts = function() { updateTabCounts(false); refreshDropdowns(); };
    wrapper.qbSetFilterState = function(next) {
      if (destroyed) return;
      next = cloneFilterState(next);
      resetSec();
      state.category = next.category; state.tags = next.tags; state.search = next.search;
      if (tabs[next.tabIndex]) {
        activeTabIndex = next.tabIndex; state.tab = tabs[activeTabIndex].filter || null;
        if (onTabChange) onTabChange(tabs[activeTabIndex]);
      }
      rebuildSecondary(); emit();
    };
    wrapper.qbFlushFilterSearch = function() {
      var search = secondaryEl.querySelector('input[type="search"]');
      if (search && search.value.trim() !== state.search) {
        clearSearchTimers(); state.search = search.value.trim(); emit();
      }
    };
    wrapper.qbDestroyFilters = function() {
      destroyed = true; clearSearchTimers(); dropdownFacets.clear();
      if (breakpointObserver) breakpointObserver.disconnect();
      if (breakpointListener) window.removeEventListener('resize', breakpointListener);
      if (urlRestore) window.removeEventListener('popstate', urlRestore);
      if (mobileObj) mobileObj.destroy();
      wrapper.remove(); if (tabsWrapper) tabsWrapper.remove();
    };
    return wrapper;
  }

  /* ════════════════════════════════════
   * 13. RUNNER
   * ════════════════════════════════════ */

  function normalizeCollectionRef(ref) {
    if (!ref) return null;
    if (typeof ref === 'string') return { path: ref };
    if (ref.path) return ref;
    if (ref.url) return Object.assign({}, ref, { path: ref.url });
    return null;
  }

  function normalizeConfig(raw) {
    var cfg = Object.assign({}, raw || {});
    var refs = Array.isArray(cfg.sourceCollection)
      ? cfg.sourceCollection
      : (cfg.sourceCollection ? [cfg.sourceCollection] : []);

    cfg.sources = refs.map(normalizeCollectionRef).filter(Boolean);

    cfg.classes = (cfg.classes && typeof cfg.classes === 'object')
      ? (cfg.classes.block || '')
      : (typeof cfg.classes === 'string' ? cfg.classes : '');

    cfg.cardClassName = (raw && raw.classes && typeof raw.classes === 'object')
      ? (raw.classes.card || raw.classes.cards || raw.classes.item || '')
      : (raw && raw.cardClassName ? raw.cardClassName : '');

    cfg.gridClassName = (raw && raw.classes && typeof raw.classes === 'object')
      ? (raw.classes.grid || '')
      : (raw && raw.gridClassName ? raw.gridClassName : '');

    if (cfg.openInNewTab !== undefined) {
      cfg.display = Object.assign({}, cfg.display || {});
      if (cfg.display.openInNewTab === undefined) cfg.display.openInNewTab = cfg.openInNewTab;
    }

    cfg.performance = Object.assign({
      lazyInit: true,
      maxPages: 1,
      progressiveMaxPages: 'all',
      filterIndex: 'complete',
      filterIndexMaxPages: 'all',
      sessionCache: true,
      sessionCacheTTL: 300,
      domBatchSize: 6,
    }, cfg.performance || {});

    return cfg;
  }

  // Shared metadata and filter UI services. Explorer never mounts a card grid.
  function cloneFilterState(value) {
    value = value || {};
    var tags = {};
    Object.keys(value.tags || {}).forEach(function(key) {
      var values = [].concat(value.tags[key] || []).filter(Boolean).map(String);
      if (values.length) tags[key] = values.length === 1 ? values[0] : values;
    });
    return { category: value.category || null, tags: tags,
      search: value.search || '', tabIndex: Number(value.tabIndex) || 0 };
  }

  function encodeFilterURL(address, fc, state, tabIndex) {
    var contract = filterURLContract(fc);
    if (!contract) throw new Error('A filters.urlState mapping is required');
    var url = new URL(address, window.location.href);
    if (!/^https?:$/.test(url.protocol)) throw new Error('Unsupported destination protocol');
    [contract.tab, contract.category, contract.search].concat(Object.values(contract.tags))
      .forEach(function(key) { url.searchParams.delete(key); });
    var tab = (fc.tabs || [])[tabIndex];
    if (tab) url.searchParams.set(contract.tab, tab.id || slugify(tab.label || String(tabIndex)));
    if (state.category) url.searchParams.set(contract.category, state.category);
    if (state.search) url.searchParams.set(contract.search, state.search);
    Object.keys(contract.tags).forEach(function(prefix) {
      [].concat((state.tags || {})[prefix] || []).filter(Boolean).forEach(function(value) {
        url.searchParams.append(contract.tags[prefix], value);
      });
    });
    return url;
  }

  async function fetchConfigSources(cfg, maxPages) {
    var perf = cfg.performance || {};
    return Promise.all(cfg.sources.map(function(src) {
      var stripFields = src.stripFields;
      if (stripFields === undefined) stripFields = perf.stripFields;
      if (stripFields === undefined) stripFields = ['body'];
      var options = Object.assign({}, pickCollectionOptions(cfg),
        pickCollectionOptions(perf), pickCollectionOptions(src));
      return fetchCollectionState(src.path, maxPages, perf.sessionCache === true,
        perf.sessionCacheTTL || 300, stripFields, options).then(function(state) {
        return { state: state,
          items: (state.items || []).map(function(raw) { return mapItem(raw, src.path); }) };
      });
    }));
  }

  function filterUniverse(items, cfg) {
    var tabs = (cfg.filters || {}).tabs || [];
    return applyPreFilter(uniqBy(items, function(item) { return item.fullUrl || item.id; }),
      cfg.preFilter || null, cfg).filter(function(item) {
      return !tabs.length || tabs.some(function(tab) {
        return matchesConfiguredFilter(item, tab.filter, cfg);
      });
    });
  }

  function summarizeSelection(items, cfg, state, complete) {
    state = cloneFilterState(state);
    var tabs = (cfg.filters || {}).tabs || [];
    var matched = filterUniverse(items, cfg).filter(function(item) {
      return matchesUIFilters(item, state, cfg.filters);
    });
    var counts = tabs.map(function(tab) {
      return { id: tab.id || slugify(tab.label), label: tab.label,
        count: matched.filter(function(item) {
          return matchesConfiguredFilter(item, tab.filter, cfg);
        }).length };
    });
    var tabIndex = Math.max(0, Math.min(state.tabIndex || 0, tabs.length - 1));
    if (complete && counts.length && !counts[tabIndex].count) {
      var available = counts.findIndex(function(tab) { return tab.count > 0; });
      if (available !== -1) tabIndex = available;
    }
    return { total: matched.length, complete: complete === true,
      tabs: counts, tabIndex: tabIndex };
  }

  var filterServices = {
    version: '1.0.0',
    validate: function(config) {
      var fc = config.filters || {}, contract = filterURLContract(fc);
      if (!contract) throw new Error('A filters.urlState mapping is required');
      normalizePrefixes(fc.tagPrefixes, fc.layout || 'pills').forEach(function(def) {
        if (!contract.tags[def.prefix]) throw new Error('Unmapped Explorer prefix: ' + def.prefix);
      });
      return true;
    },
    cloneState: cloneFilterState,
    readURL: readFilterURL,
    href: function(address, config, state, complete, items) {
      state = cloneFilterState(state);
      var contract = filterURLContract(config.filters || {});
      Object.keys(state.tags).forEach(function(prefix) {
        if (!contract || !contract.tags[prefix]) {
          throw new Error('Unmapped Explorer prefix: ' + prefix);
        }
      });
      var summary = summarizeSelection(items || [], config, state, complete);
      return encodeFilterURL(address, config.filters || {}, state, summary.tabIndex).href;
    },
    summary: summarizeSelection,
    load: async function(config) {
      var cfg = normalizeConfig(config);
      if (!cfg.sources.length) throw new Error('Explorer requires a sourceCollection');
      var results = await fetchConfigSources(cfg, cfg.performance.maxPages || 'all');
      if (results.some(function(result) { return result.state.fetchError; })) {
        throw new Error('Explorer source unavailable');
      }
      return { items: filterUniverse(results.flatMap(function(result) { return result.items; }), cfg),
        complete: results.every(function(result) {
          return result.state.complete && !result.state.fetchError;
        }) };
    },
    mount: function(target, options) {
      var cfg = options.config, items = filterUniverse(options.items || [], cfg);
      // No tabs are rendered here; the destination retains its own tabs and cards.
      var controlsConfig = Object.assign({}, cfg, { filters: Object.assign({}, cfg.filters, {
        scope: 'all-tabs', tabs: [], urlState: false, sticky: false,
        mobilePanel: options.mobilePanel === true, returnToFilters: false
      }) });
      var initial = cloneFilterState(options.state);
      var wrapper = buildFilterBar(items, controlsConfig, function(state) {
        if (options.onChange) options.onChange(cloneFilterState(state));
      }, null, null, target, null, 0, initial, function() { return options.complete === true; });
      target.appendChild(wrapper);
      return {
        element: wrapper,
        getState: function() { return cloneFilterState(wrapper.qbFilterState()); },
        setState: wrapper.qbSetFilterState,
        flush: wrapper.qbFlushFilterSearch,
        refresh: wrapper.qbRefreshCounts,
        destroy: wrapper.qbDestroyFilters
      };
    }
  };

  async function runConfig(cfg) {
  cfg = normalizeConfig(cfg);
  if (!cfg || cfg.enabled === false) return;

  var target = document.querySelector(cfg.target || '');
  if (!target) return;

  if (target.dataset.sqbInitialized === 'true') return;
  // Explicit editorial references are optional. Read before constructing the
  // block; a missing document retains the ordinary configured query.
  var referenceConfig = cfg.selection && cfg.selection.references;
  var referenceElement = referenceConfig && target.querySelector(
    referenceConfig.selector || '.cb-selection');
  var referenceItems = null;
  if (referenceElement || referenceConfig?.documentUrl) {
    var referenceAPI = window.CollectionBlocksSelection;
    if (!referenceAPI) throw new Error('Selection extension unavailable');
    referenceItems = referenceAPI.load
      ? await referenceAPI.load(target, referenceConfig)
      : referenceAPI.read(referenceElement, referenceConfig);
    if (referenceItems !== null && referenceConfig.preserveOrder !== false) cfg.sort = null;
  }
  var orderConfig = cfg.selection && cfg.selection.order;
  var orderAPI = window.CollectionBlocksSelection;
  var orderItems = orderConfig && orderAPI
    ? await orderAPI.load(target, orderConfig) : null;
  target.dataset.sqbInitialized = 'true';

    var perf = cfg.performance || {};
    var pag = cfg.pagination || {};
    var disp = cfg.display || {};
    var fc = (cfg.filters && cfg.filters !== false) ? cfg.filters : {};
    var sharedFilters = fc.scope === 'all-tabs';
    var defaultTabIndex = resolveDefaultTabIndex(fc, cfg);
    var initialURLState = readFilterURL(fc, defaultTabIndex);
    if (initialURLState) defaultTabIndex = initialURLState.tabIndex;

    if (fc.urlState) {
      // Capture before opening a card, including a new tab or a keyboard click.
      var rememberOverview = function(event) {
        var link = event.target.closest && event.target.closest('a[href]');
        var utils = window.CollectionBlocks && window.CollectionBlocks.utils;
        if (link && target.contains(link) && link.closest('.qb-card') &&
            utils && utils.rememberOverviewURL) utils.rememberOverviewURL(link.href);
      };
      target.addEventListener('pointerdown', rememberOverview);
      target.addEventListener('click', rememberOverview);
    }

    var i18n = Object.assign({
      loading: false,
      all: 'Tout',
      noResults: window.CollectionBlocks.utils.emptyMessage
        ? window.CollectionBlocks.utils.emptyMessage(cfg.locale) : 'Aucun résultat.',
      loadMoreLabel: 'Voir plus',
      endLabel: '',
      filterToggle: 'Filtrer',
      filterClose: 'close',
    }, cfg.i18n || {});

    if (pag.loadMoreLabel) i18n.loadMoreLabel = pag.loadMoreLabel;
    if (pag.endLabel !== undefined) i18n.endLabel = pag.endLabel;

    var mode = pag.mode || 'load-more';
    var noneModeLimit = pag.maxItems !== undefined ? pag.maxItems : pag.perPage;
    var hasNoneModeLimit =
      noneModeLimit !== undefined &&
      noneModeLimit !== null &&
      noneModeLimit !== false &&
      noneModeLimit !== '';
    var perPage = mode === 'none'
      ? (hasNoneModeLimit ? Math.max(0, Number(noneModeLimit) || 0) : Infinity)
      : Number(pag.perPage || 12);
    var dispLayout = disp.layout || 'grid';

    target.classList.add('cb-block');
    target.classList.add('qb-block');
    target.setAttribute('data-cb-key', cfg.key || 'query');
    target.setAttribute('data-qb-key', cfg.key || 'query');

    if (cfg.key && !target.id) target.id = 'sqb-' + cfg.key;
    if (cfg.label) {
      target.setAttribute('data-cb-label', cfg.label);
      target.setAttribute('data-qb-label', cfg.label);
    } else {
      target.removeAttribute('data-cb-label');
      target.removeAttribute('data-qb-label');
    }

    if (cfg.key) {
      target.classList.add('cb--' + cfg.key);
      target.classList.add('qb--' + cfg.key);
    }

    if (cfg.classes) {
      var customClasses = cfg.classes.trim();
      target.setAttribute('data-cb-classes', customClasses);
      customClasses.split(/\s+/).forEach(function(c) {
        if (c) target.classList.add(c);
      });
    } else {
      target.removeAttribute('data-cb-classes');
    }

    if (dispLayout === 'list') target.classList.add('cb-block--list', 'qb-block--list');
    target.classList.add('cb-block--loading', 'qb-block--loading');

injectLoaderStyles();

var initialLoader = buildLoader(i18n.loading);
target.appendChild(initialLoader);

requestAnimationFrame(function() {
  target.classList.add('cb-block--rendering', 'qb-block--rendering');
});

        var rawItems = [];
    var filterItems = [];
    var filterIndexLoaded = false;
    var filterIndexComplete = false;
    var filterIndexPromise = null;
    var rawItemsComplete = false;
    var sourceList = Array.isArray(cfg.sources) ? cfg.sources : [];

    var initialMaxPages = perf.maxPages || 1;
    var progressiveMaxPages = perf.progressiveMaxPages || 'all';
    var loadedMaxPages = initialMaxPages;
    var allRemoteLoaded = false;
    var isFetchingMore = false;

    function canFetchMorePages(reason) {
      if (
        mode === 'none' &&
        reason !== 'filter-empty' &&
        reason !== 'filter-options' &&
        reason !== 'idle'
      ) return false;
      if (allRemoteLoaded) return false;
      if (progressiveMaxPages === 'all') return true;
      return Number(loadedMaxPages || 1) < Number(progressiveMaxPages || 1);
    }

    function nextMaxPagesValue() {
      if (progressiveMaxPages === 'all') {
        return Number(loadedMaxPages || 1) + 1;
      }

      return Math.min(
        Number(loadedMaxPages || 1) + 1,
        Number(progressiveMaxPages || 1)
      );
    }

    function updateRemoteLoadedState(states, requestedPages) {
      states = Array.isArray(states) ? states : [];

      if (!states.length) {
        allRemoteLoaded = true;
        return;
      }

      allRemoteLoaded = states.every(function(state) {
        return !!(state && (state.complete || state.fetchError));
      });

      if (
        progressiveMaxPages !== 'all' &&
        Number(requestedPages || 1) >= Number(progressiveMaxPages || 1)
      ) {
        allRemoteLoaded = true;
      }
    }

    async function loadSources(maxPagesValue, options) {
      options = options || {};
      if (referenceItems !== null) {
        var selection = await referenceAPI.resolve(referenceItems, referenceConfig);
        allRemoteLoaded = rawItemsComplete = filterIndexComplete = true;
        target.dataset.cbSelectionMissing = String(selection.missing.length);
        return selection.items.map(function(item) {
          return mapItem(item, referenceConfig.sources[item.selectionSource].path);
        });
      }
      var results = await fetchConfigSources(cfg, maxPagesValue);

      var merged = [];
      var states = [];

      results.forEach(function(r) {
        states.push(r.state || null);
        merged.push.apply(merged, r.items || []);
      });

      if (options.updateRemoteState !== false) {
        updateRemoteLoadedState(states, maxPagesValue);
        rawItemsComplete = states.every(function(state) { return state && state.complete && !state.fetchError; });
      }

      if (options.filterIndex) {
        filterIndexComplete = states.every(function(state) { return state && state.complete && !state.fetchError; });
        if (sharedFilters) loadedMaxPages = Math.max.apply(null, states.map(function(state) {
          return Number(state.pagesLoaded || 1);
        }));
      }

      merged = uniqBy(merged, function(i) {
        return i.fullUrl || i.id;
      });

      merged = applyPreFilter(merged, cfg.preFilter || null, cfg);
      merged = sortItems(merged, cfg.sort);

      return merged;
    }

    function shouldLoadCompleteFilterIndex() {
      if (!fc || cfg.filters === false) return false;
      if (perf.filterIndex === false) return false;
      if (perf.filterIndex === 'progressive') return false;
      return true;
    }

    async function loadCompleteFilterIndex() {
      if (!shouldLoadCompleteFilterIndex()) {
        filterItems = rawItems;
        filterIndexLoaded = true;
        filterIndexComplete = false;
        return filterItems;
      }

      if (filterIndexLoaded) return filterItems;
      if (filterIndexPromise) return filterIndexPromise;

      filterIndexPromise = loadSources(perf.filterIndexMaxPages || progressiveMaxPages || 'all', {
        updateRemoteState: sharedFilters, filterIndex: true,
      }).then(function(items) {
        filterItems = filterIndexComplete || (items && items.length) ? items : rawItems;
        filterIndexLoaded = true;
        if (sharedFilters) rawItems = filterItems;
        return filterItems;
      }).catch(function(err) {
        if (cfg.debug) console.warn('[QueryBlock]', cfg.key, 'filter index failed', err);
        filterItems = rawItems;
        filterIndexLoaded = true;
        filterIndexComplete = false;
        return filterItems;
      }).finally(function() {
        filterIndexPromise = null;
      });

      return filterIndexPromise;
    }

    async function loadNextRemotePage(reason) {
      if (!canFetchMorePages(reason) || isFetchingMore) return false;

      isFetchingMore = true;
      loadedMaxPages = nextMaxPagesValue();

      try {
        rawItems = await loadSources(loadedMaxPages);
        if (!filterIndexComplete) {
          filterItems = rawItems;
        }
        if (filterWrapper && typeof filterWrapper.qbRebuildSecondary === 'function') {
          filterWrapper.qbRebuildSecondary();
        }
        return true;
      } catch (err) {
        if (cfg.debug) console.warn('[QueryBlock]', cfg.key, err);
        allRemoteLoaded = true;
        return false;
      } finally {
        isFetchingMore = false;
      }
    }

    function getConfiguredFilterPrefixes() {
      var seen = {};
      var out = [];

      function add(list) {
        normalizePrefixes(list, (fc && fc.layout) || 'pills').forEach(function(pd) {
          if (!pd.prefix) return;
          var key = norm(pd.prefix);
          if (seen[key]) return;
          seen[key] = true;
          out.push(pd.prefix);
        });
      }

      if (fc && fc.tagPrefixes) add(fc.tagPrefixes);

      if (!sharedFilters && fc && Array.isArray(fc.tabs)) {
        fc.tabs.forEach(function(tab) {
          if (tab && tab.tagPrefixes) add(tab.tagPrefixes);
        });
      }

      return out;
    }

    function hasConfiguredFilterOptions(items, prefixes) {
      if (!prefixes.length) return true;

      return prefixes.every(function(prefix) {
        return (items || []).some(function(item) {
          return getTagValuesByPrefix(item, prefix).length > 0;
        });
      });
    }

    function getActiveFilterPrefixes() {
      var list = (!sharedFilters && currentTagPrefixes) || (fc && fc.tagPrefixes) || [];
      return normalizePrefixes(list, (fc && fc.layout) || 'pills').map(function(pd) {
        return pd.prefix;
      }).filter(Boolean);
    }

    async function ensureConfiguredFilterOptions(poolGetter, prefixesGetter) {
      var getPool = typeof poolGetter === 'function'
        ? poolGetter
        : function() { return rawItems; };
      var getPrefixes = typeof prefixesGetter === 'function'
        ? prefixesGetter
        : getConfiguredFilterPrefixes;
      var guard = 0;

      while (
        getPrefixes().length &&
        !hasConfiguredFilterOptions(getPool(), getPrefixes()) &&
        canFetchMorePages('filter-options') &&
        guard < 20
      ) {
        guard++;
        var changed = await loadNextRemotePage('filter-options');
        if (!changed) break;
      }
    }

    function scheduleIdlePreload() {
      var utils = getCollectionUtils();
      if (!utils || typeof utils.idlePreload !== 'function') return;
      if (perf.idlePreload !== true && perf.idleComplete !== true) return;

      var maxPages = perf.idlePreloadMaxPages || progressiveMaxPages || 'all';
      if (maxPages !== 'all' && Number(maxPages || 1) <= Number(loadedMaxPages || 1)) return;

      utils.idlePreload(sourceList.map(function(src) {
        var stripFields = src.stripFields;
        if (stripFields === undefined) stripFields = perf.stripFields;
        if (stripFields === undefined) stripFields = ['body'];

        var sourceOptions = Object.assign(
          {
            ttl: perf.sessionCacheTTL || 300,
            memoryCache: true,
            sessionCache: perf.sessionCache === true,
            credentials: 'same-origin',
            stripFields: stripFields,
          },
          pickCollectionOptions(cfg),
          pickCollectionOptions(perf),
          pickCollectionOptions(src)
        );

        return {
          path: src.path,
          maxPages: maxPages,
          options: sourceOptions,
        };
      }), {
        timeout: perf.idlePreloadTimeout || 2500,
      });
    }

    try {
      rawItems = await loadSources(loadedMaxPages);
      filterItems = rawItems;
      await loadCompleteFilterIndex();
      await ensureConfiguredFilterOptions();
    } catch (err) {
      if (cfg.debug) console.warn('[QueryBlock]', cfg.key, err);

      target.querySelector('.qb-loader, .qb-loader--text') &&
        target.querySelector('.qb-loader, .qb-loader--text').remove();

      setText(target.appendChild(el('p', { class: 'cb-error qb-error' })), '\u26A0 Erreur de chargement');
      return;
    }

    if (cfg.debug) console.log('[QueryBlock]', cfg.key, rawItems.length, 'items');

    scheduleIdlePreload();

    var loaderEl = target.querySelector('.qb-loader, .qb-loader--text');

requestAnimationFrame(function() {
  if (loaderEl) loaderEl.remove();

  target.classList.remove('cb-block--loading', 'qb-block--loading');
  target.classList.remove('cb-block--rendering', 'qb-block--rendering');
  target.classList.add('cb-block--ready', 'qb-block--ready');
});

    var activeFilters = {
      tab: null,
      category: null,
      tags: {},
      search: '',
    };

    var currentPage = 1;
    var ioInfinite = null;

    if (Array.isArray(fc.tabs) && fc.tabs.length) {
      var di = defaultTabIndex;
      if (fc.tabs[di]) activeFilters.tab = fc.tabs[di].filter || null;
    }

    if (fc.defaultCategory) activeFilters.category = fc.defaultCategory;
    if (fc.defaultTags) Object.assign(activeFilters.tags, fc.defaultTags);

    var root = el('div', { class: 'cb-block__inner qb-block__inner qb-root' });

    var headingResult = buildHeading(cfg.heading || null);
    if (headingResult.headingEl) root.appendChild(headingResult.headingEl);

    var hasTabIntros = Array.isArray(fc.tabs) && fc.tabs.some(function(tab) {
      return !!(tab && tab.intro);
    });
    var tabIntroEl = hasTabIntros
      ? el('div', { class: CLS_TAB_INTRO, hidden: true })
      : null;

    var scrollOnFilter = fc.scrollOnFilter !== false;

    function scrollToGrid() {
      if (!scrollOnFilter) return;
      if (!filterWrapper) return;
      if (!fc.sticky) return;

      requestAnimationFrame(function() {
        var wrapperBottom = (filterWrapper.qbTabsWrapper || filterWrapper).getBoundingClientRect().bottom;
        var gridTop = grid.getBoundingClientRect().top;

        if (gridTop >= wrapperBottom - 8 && gridTop <= wrapperBottom + window.innerHeight * 0.5) {
          return;
        }

        var targetY = window.scrollY + gridTop - wrapperBottom;
        window.scrollTo({ top: targetY, behavior: 'smooth' });
      });
    }

    var currentSort = cfg.sort || null;
    var currentLayout = dispLayout;
    var currentGroups = (disp.groups && disp.groups.length) ? disp.groups : null;
    var currentGroupBy = disp.groupBy || null;
    var currentGroupOrder = disp.groupOrder || 'collection';
    var currentTagPrefixes = null;
    var baseCardClassName = cfg.cardClassName || '';
    var currentCardClassName = baseCardClassName;
    var baseGridClassName = cfg.gridClassName || '';
    var currentGridClassName = baseGridClassName;
    var currentTab = null;

    function getTabCardClassName(tab) {
      if (!tab) return '';
      if (tab.classes && typeof tab.classes === 'object') {
        return tab.classes.card || tab.classes.cards || tab.classes.item || '';
      }
      return tab.cardClassName || tab.cardClass || '';
    }

    function mergeCardClassName(tab) {
      return [baseCardClassName, getTabCardClassName(tab)].filter(Boolean).join(' ');
    }

    function getTabGridClassName(tab) {
      if (!tab) return '';
      if (tab.classes && typeof tab.classes === 'object') {
        return tab.classes.grid || '';
      }
      return tab.gridClassName || tab.gridClass || '';
    }

    function mergeGridClassName(tab) {
      return [baseGridClassName, getTabGridClassName(tab)].filter(Boolean).join(' ');
    }

    function buildGridClassName(layout) {
      var layoutClasses = layout === 'list'
        ? 'cb-grid qb-grid cb-grid--list qb-grid--list'
        : 'cb-grid qb-grid cb-grid--grid qb-grid--grid';

      return [layoutClasses, currentGridClassName].filter(Boolean).join(' ');
    }

    function updateTabClass(tabLabel) {
      Array.from(target.classList).forEach(function(c) {
        if (
          c.indexOf('cb-tab--') === 0 ||
          c.indexOf('qb-tab--') === 0
        ) {
          target.classList.remove(c);
        }
      });

      if (tabLabel) {
        var tabSlug = slugify(tabLabel);
        target.classList.add('cb-tab--' + tabSlug);
        target.classList.add('qb-tab--' + tabSlug);
        target.setAttribute('data-cb-tab', tabSlug);
        target.setAttribute('data-qb-tab', tabSlug);
      } else {
        target.removeAttribute('data-cb-tab');
        target.removeAttribute('data-qb-tab');
      }
    }

    function onTabChange(tab) {
      currentTab = tab;
      updateTabClass(tab.labelIcon ? (tab.label || '') : (tab.label || ''));
      updateTabIntro(tabIntroEl, tab.intro);

      if (tab.sort !== undefined) currentSort = tab.sort;
      else currentSort = cfg.sort || null;

      if (tab.layout !== undefined) currentLayout = tab.layout;
      else currentLayout = dispLayout;

      if (tab.groups !== undefined) currentGroups = tab.groups;
      else currentGroups = (disp.groups && disp.groups.length) ? disp.groups : null;

      if (tab.groupBy !== undefined) currentGroupBy = tab.groupBy;
      else currentGroupBy = disp.groupBy || null;

      if (tab.groupOrder !== undefined) currentGroupOrder = tab.groupOrder;
      else currentGroupOrder = disp.groupOrder || 'collection';

      if (tab.tagPrefixes !== undefined) currentTagPrefixes = tab.tagPrefixes;
      else currentTagPrefixes = null;

      currentCardClassName = mergeCardClassName(tab);
      currentGridClassName = mergeGridClassName(tab);
    }

    var filterWrapper = buildFilterBar(
      function() { return filterItems && filterItems.length ? filterItems : rawItems; },
      cfg,
      function(f) {
        if (ioInfinite) {
          ioInfinite.disconnect();
          ioInfinite = null;
        }

        activeFilters = f;
        currentPage = 1;
        render(true);
      },
      onTabChange,
      function() {
        return currentTagPrefixes;
      },
      target,
      function(poolGetter) {
        return loadCompleteFilterIndex().then(function() {
          return ensureConfiguredFilterOptions(poolGetter, getActiveFilterPrefixes);
        });
      },
      defaultTabIndex,
      initialURLState,
      function() { return filterIndexComplete || rawItemsComplete; }
    );
    if ((sharedFilters || initialURLState) && filterWrapper) activeFilters = filterWrapper.qbFilterState();

    var grid = el('div', { class: buildGridClassName(currentLayout) });

    var counter = el('p', {
      class: 'cb-counter qb-counter',
      'aria-live': 'polite',
    });

    var footer = el('div', { class: 'cb-footer qb-footer' });

    if (filterWrapper) {
      root.appendChild(filterWrapper);
      if (filterWrapper.qbTabsWrapper) root.appendChild(filterWrapper.qbTabsWrapper);
    }

    if (tabIntroEl) root.appendChild(tabIntroEl);

    root.appendChild(grid);

    if (disp.counter === true) root.appendChild(counter);

    root.appendChild(footer);
    target.appendChild(root);

    if (filterWrapper && fc.sticky) {
      var sentinel = el('div', {
        style: 'height:1px;pointer-events:none;visibility:hidden',
      });

      var stickyWrapper = filterWrapper.qbTabsWrapper || filterWrapper;
      stickyWrapper.parentNode.insertBefore(sentinel, stickyWrapper);
      setupSticky(sentinel, stickyWrapper, fc.stickyTop || '0px');
    }

    if (!sharedFilters && Array.isArray(fc.tabs) && fc.tabs.length) {
      var initTab = fc.tabs[defaultTabIndex];

      if (initTab) {
        updateTabClass(initTab.label || '');

        if (initTab.sort !== undefined) currentSort = initTab.sort;
        if (initTab.layout !== undefined) currentLayout = initTab.layout;
        if (initTab.groups !== undefined) currentGroups = initTab.groups;
        if (initTab.groupBy !== undefined) currentGroupBy = initTab.groupBy;
        if (initTab.groupOrder !== undefined) currentGroupOrder = initTab.groupOrder;
        if (initTab.tagPrefixes !== undefined) currentTagPrefixes = initTab.tagPrefixes;
        currentCardClassName = mergeCardClassName(initTab);
        currentGridClassName = mergeGridClassName(initTab);
      }
    }

    var hookRegistry = window.QUERY_BLOCK_HOOKS || {};
    var hook = hookRegistry && hookRegistry[cfg.key];

    function render(fromFilter, fromPagination) {
      if (ioInfinite) {
        ioInfinite.disconnect();
        ioInfinite = null;
      }

      // A site may choose presentation from the selection, without replacing
      // matching, card construction, pagination or the source data.
      if (typeof fc.resolveView === 'function') {
        if (currentTab) onTabChange(currentTab);
        else {
          currentSort = cfg.sort || null;
          currentGroups = disp.groups || null;
          currentGroupBy = disp.groupBy || null;
          currentGroupOrder = disp.groupOrder || 'collection';
        }
        var view = fc.resolveView(activeFilters, currentTab) || {};
        if (view.sort !== undefined) currentSort = view.sort;
        if (view.groups !== undefined) currentGroups = view.groups;
        if (view.groupBy !== undefined) currentGroupBy = view.groupBy;
        if (view.groupOrder !== undefined) currentGroupOrder = view.groupOrder;
      }
      grid.__qbRenderToken = (grid.__qbRenderToken || 0) + 1;
      target.classList.toggle('cb-block--list', currentLayout === 'list');
      target.classList.toggle('qb-block--list', currentLayout === 'list');

      if (fromFilter) scrollToGrid();

      var pool = activeFilters.tab
        ? applyTabFilter(rawItems, activeFilters.tab, cfg)
        : rawItems;

      var poolSorted = currentSort ? sortItems(pool, currentSort, activeFilters) : pool;

      var filtered = poolSorted.filter(function(item) {
        return matchesUIFilters(item, activeFilters, fc);
      });

      if (!fromFilter && !fromPagination && filterWrapper && filterWrapper.qbRefreshCounts) {
        filterWrapper.qbRefreshCounts();
      }
      if (orderConfig && orderAPI) {
        filtered = orderAPI.order(filtered, orderItems, orderConfig);
      }
      var total = filtered.length;
      var shown = filtered.slice(0, currentPage * perPage);

            var prevCardCount = fromPagination
        ? grid.querySelectorAll('.qb-card').length
        : 0;

      var canAppendIncrementally =
        fromPagination &&
        !fromFilter &&
        !currentGroupBy &&
        currentLayout !== 'list';

      var extensions = getCollectionBlocks() && getCollectionBlocks().extensions;
      if (!canAppendIncrementally) {
        if (extensions) extensions.destroy(grid);
        grid.className = buildGridClassName(currentLayout);
        grid.innerHTML = '';
      }

      footer.innerHTML = '';

      if (!shown.length) {
        if (canFetchMorePages('filter-empty') && !isFetchingMore) {
          grid.innerHTML = '';
          grid.appendChild(buildLoader(false));

          if (disp.counter !== false) counter.textContent = '';

          loadNextRemotePage('filter-empty').then(function() {
            render(false, false);
          });

          return;
        }

        setText(grid.appendChild(el('p', { class: 'cb-empty qb-empty' })), i18n.noResults);

        if (disp.counter !== false) counter.textContent = '';

        if (hook) hook(grid, [], cfg);

        return;
      }

      var cfgForRender = Object.assign({}, cfg, {
        cardClassName: currentCardClassName || baseCardClassName,
        display: Object.assign({}, disp, {
          groups: currentGroups || disp.groups,
          groupBy: currentGroupBy,
          groupOrder: currentGroupOrder,
        }),
      });

      var activeGroupFilter = null;

      if (currentGroupBy && currentGroupBy.tagPrefix && activeFilters.tags) {
        activeGroupFilter = activeFilters.tags[currentGroupBy.filterPrefix || currentGroupBy.tagPrefix] || null;

        if (activeGroupFilter && currentGroupBy.groupByDay) {
          activeGroupFilter = [].concat(activeGroupFilter).map(function(value) {
            return getISODatePart(value) || value;
          });
        }
      }
if (canAppendIncrementally) {
  var newItems = shown.slice(prevCardCount);
  appendPlainItemsProgressive(newItems, cfgForRender, grid, prevCardCount, perf.domBatchSize || 8);
} else {
  if (!currentGroupBy && currentLayout !== 'list') {
    appendPlainItemsProgressive(shown, cfgForRender, grid, 0, perf.domBatchSize || 8);
  } else {
    renderGrouped(shown, cfgForRender, grid, activeGroupFilter);
  }
}
      if ((cfgForRender.display || disp).fadeIn !== false) {
        var cards = Array.from(grid.querySelectorAll('.qb-card'));

        cards.forEach(function(c, i) {
          if (i < prevCardCount) return;

          c.style.animationDelay = ((i - prevCardCount) * 0.04) + 's';
        });
      }

      if (disp.counter === true) {
        counter.textContent = shown.length + '\u00a0/\u00a0' + total;
      }

      if (hook) {
        hook(grid, shown, cfg, {
          fromPagination: fromPagination,
          prevCount: prevCardCount,
        });
      }

      if (extensions) extensions.sync(grid, cfg.extensions, {
        blockPrefix: 'qb', grouped: !!currentGroupBy || currentLayout === 'list',
        paginated: mode !== 'none', lightbox: !!getLightboxOptions(cfgForRender)
      });
      setupLightbox(target, cfgForRender, shown, filtered);

      if (headingResult.ctaBelowEl) {
        var existing = root.querySelector('.qb-heading__cta-below');
        if (!existing) root.appendChild(headingResult.ctaBelowEl);
      }

      var hasMore = shown.length < total || canFetchMorePages();

      if (!hasMore) {
        if (i18n.endLabel !== false && i18n.endLabel) {
          setText(footer.appendChild(el('p', { class: 'cb-end-label qb-end-label' })), i18n.endLabel);
        }

        return;
      }

      if (mode === 'load-more') {
        var btn = setText(el('button', {
          class: 'cb-load-more qb-load-more',
          type: 'button',
        }), i18n.loadMoreLabel);

        btn.addEventListener('click', async function() {
  if (isFetchingMore) return;

  btn.style.display = 'none';
  footer.appendChild(buildLoader(false));

  currentPage = pag.revealAll === true
    ? Number.MAX_SAFE_INTEGER
    : currentPage + 1;

  await loadNextRemotePage();

  render(false, true);
});

        footer.appendChild(btn);
      } else if (mode === 'infinite' && 'IntersectionObserver' in window) {
        var infS = el('div', {
          class: 'cb-sentinel qb-sentinel',
          'aria-hidden': 'true',
        });

        footer.appendChild(infS);

        ioInfinite = new IntersectionObserver(function(entries) {
          if (!entries[0].isIntersecting) return;

          ioInfinite.disconnect();
          ioInfinite = null;

          if (isFetchingMore) return;

currentPage++;

if (canFetchMorePages()) {
  loadNextRemotePage().then(function() {
    render(false, true);
  });
} else {
  render(false, true);
}
        }, { rootMargin: '400px' });

        ioInfinite.observe(infS);
      }
    }

    render(false);
  }

function scheduleConfig(cfg) {
  cfg = normalizeConfig(cfg);
  if (!cfg || cfg.enabled === false) return;

  var target = document.querySelector(cfg.target || '');
  if (!target) return;

  if (target.dataset.sqbInitialized === 'true') return;
  if (target.dataset.sqbScheduled === 'true') return;

  var perf = cfg.performance || {};
  var lightboxOptions = getLightboxOptions(cfg);
  var sharedLightbox = lightboxOptions && lightboxOptions.urlState &&
    (new URL(location.href).searchParams.get('cb-lightbox') === cfg.key ||
      (lightboxOptions.urlState.parameter && new URL(location.href).searchParams.has(lightboxOptions.urlState.parameter)));
  var lazyInit = perf.lazyInit !== false && perf.priority !== 'high' && !sharedLightbox;
  var utils = getCollectionUtils();
  if (lazyInit && perf.priority === 'low' && typeof utils?.afterInitialLoad === 'function') {
    target.dataset.sqbScheduled = 'true';
    utils.afterInitialLoad(function() {
      target.dataset.sqbScheduled = 'false';
      if (target.isConnected && document.querySelector(cfg.target) === target) {
        observeQueryTarget(cfg, target, true);
      }
    });
    return;
  }

  observeQueryTarget(cfg, target, lazyInit);
}

function observeQueryTarget(cfg, target, lazyInit) {
  if (!lazyInit || !('IntersectionObserver' in window)) {
    runConfig(cfg).catch(function(err) {
      if (cfg && cfg.debug) console.warn('[QueryBlock]', cfg.key, err);
    });
    return;
  }

  target.dataset.sqbScheduled = 'true';

  var observer = new IntersectionObserver(function(entries) {
    if (!entries[0].isIntersecting) return;

    observer.disconnect();
    target.dataset.sqbScheduled = 'false';

    runConfig(cfg).catch(function(err) {
      if (cfg && cfg.debug) console.warn('[QueryBlock]', cfg.key, err);
    });
  }, {
    rootMargin: '1200px 0px'
  });

  observer.observe(target);
}
  
  /* ════════════════════════════════════
   * 14. POINT D'ENTRÉE
   * ════════════════════════════════════ */

 function init() {
  var configs = Array.isArray(window.QUERY_BLOCK_CONFIGS)
    ? window.QUERY_BLOCK_CONFIGS
    : [];

  if (!configs.length) return;

  configs = configs
    .map(normalizeConfig)
    .filter(function(cfg) {
      if (!cfg || cfg.enabled === false) return false;
      if (!cfg.target) return false;
      return !!document.querySelector(cfg.target);
    })
    .sort(function(a, b) {
      var ta = document.querySelector(a.target || '');
      var tb = document.querySelector(b.target || '');

      var ya = ta ? ta.getBoundingClientRect().top + window.scrollY : Infinity;
      var yb = tb ? tb.getBoundingClientRect().top + window.scrollY : Infinity;

      return ya - yb;
    });

  if (!configs.length) return;

  configs.forEach(scheduleConfig);

  document.addEventListener('turbolinks:load', function() {
    configs.forEach(scheduleConfig);
  });
}

  window.QueryBlock = Object.assign({}, window.QueryBlock || {}, {
    filters: filterServices,
    observeMedia: observeQueryMedia,
    // Data-only editor preview: reuse query predicates and sorting, no card DOM.
    getOrderItems: async function(config) {
      var cfg = normalizeConfig(config);
      var groups = await fetchConfigSources(cfg, 'all');
      if (groups.some(function(group) { return !group.state.complete || group.state.fetchError; })) {
        throw new Error('Incomplete source');
      }
      var items = filterUniverse(groups.flatMap(function(group) { return group.items; }), cfg);
      return sortItems(items, cfg.sort).map(function(item) {
        return Object.assign({}, item, { selectionSource: cfg.selection?.order?.source ||
          Object.keys(cfg.selection?.order?.sources || {}).find(function(name) {
            return cfg.selection.order.sources[name].path === item.sourcePath;
          }) });
      });
    }
  });

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init, { once: true });
  } else {
    init();
  }

})();
