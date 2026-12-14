(function() {
  'use strict';

  var VERSION = '0.26';
  var STORE_KEY_PREFIX = 'collection-blocks::v0.7::';

  var memoryCache = new Map();
  var pendingFetches = new Map();
  var pendingIdlePreloads = new Set();
  var manifestCache = new Map();
  var pendingManifests = new Map();

  var DEFAULT_FIELDS = [
    'id',
    'title',
    'fullUrl',
    'sourceUrl',
    'urlId',
    'assetUrl',
    'imageDimensions',
    'originalSize',
    'mediaFocalPoint',
    'media',
    'categories',
    'categoryOrder',
    'sourceType',
    'price',
    'tags',
    'excerpt',
    'location',
    'venue',
    'displayIndex',
    'workflowState',
    'starred',
    'startDate',
    'publishOn',
    'addedOn',
    'updatedOn'
  ];

  var DEFAULTS = {
    maxPages: 10,
    ttl: 600,
    sessionCache: true,
    memoryCache: true,
    credentials: 'same-origin',
    keepFields: DEFAULT_FIELDS,
    stripFields: []
  };

  var SRCSET_WIDTHS = [300, 500, 750, 1000, 1200, 1500, 2000, 2500];
  var IMAGE_SIZE_PRESETS = {
    standard: '(max-width:640px) 100vw, (max-width:1024px) 50vw, 33vw',
    wide: '100vw'
  };
  var DEFAULT_IMAGE_SIZES = IMAGE_SIZE_PRESETS.standard;

  function now() {
    return Date.now();
  }

  function isPerfTest() {
    try {
      return new URLSearchParams(window.location.search).has('perf-test');
    } catch (_) {
      return false;
    }
  }

  function getGlobalConfig() {
    if (typeof window === 'undefined') return {};

    var config = window.COLLECTION_BLOCKS_CONFIG ||
      window.CollectionBlocksConfig ||
      {};

    return config && typeof config === 'object' ? config : {};
  }

  function isDevMode(options) {
    options = options || {};

    if (options.devMode === true) return true;

    try {
      if (window.COLLECTION_BLOCKS_DEV_MODE === true) return true;

      var config = getGlobalConfig();
      if (config.devMode === true) return true;

      var dataConfig = window.COLLECTION_DATA;
      if (dataConfig && typeof dataConfig === 'object' && dataConfig.devMode === true) return true;
    } catch (_) {}

    return false;
  }

  function shouldBypassCache(options) {
    options = options || {};

    return (
      isDevMode(options) ||
      isPerfTest() ||
      options.noCache === true ||
      options.cache === false ||
      options.forceRefresh === true ||
      options.refresh === true ||
      options.bypassCache === true ||
      options.bustCache === true
    );
  }

  function shouldBypassMemory(options) {
    return shouldBypassCache(options) ||
      options.memoryCache === false ||
      options.bypassMemoryCache === true;
  }

  function shouldBypassSession(options) {
    return shouldBypassCache(options) ||
      options.sessionCache === false ||
      options.bypassSessionCache === true;
  }

  function normalizePath(path) {
    return String(path || '').trim();
  }

  function ensureJson(url) {
    if (!url) return url;
    if (url.indexOf('format=json') !== -1) return url;
    if (/\.json(?:[?#]|$)/i.test(url)) return url;
    return url.indexOf('?') !== -1 ? url + '&format=json' : url + '?format=json';
  }

  function trimTrailingSlash(path) {
    path = normalizePath(path);
    if (path.length > 1) return path.replace(/\/+$/, '');
    return path || '/';
  }

  function addQueryParam(url, key, value) {
    if (!url) return url;

    var hash = '';
    var hashIndex = url.indexOf('#');

    if (hashIndex !== -1) {
      hash = url.slice(hashIndex);
      url = url.slice(0, hashIndex);
    }

    var sep = url.indexOf('?') !== -1 ? '&' : '?';
    return url + sep + encodeURIComponent(key) + '=' + encodeURIComponent(value) + hash;
  }

  function buildFetchUrl(url, options, offset) {
    url = ensureJson(url);

    if (offset != null) {
      url = addQueryParam(url, 'offset', offset);
    }

    if (shouldBypassCache(options)) {
      url = addQueryParam(url, '_cb', now());
    }

    return url;
  }

  function getDataSourceRegistry(options) {
    if (typeof window === 'undefined') return null;
    if (isDevMode(options)) return null;

    var canonical = window.COLLECTION_DATA;

    if (canonical && typeof canonical === 'object') {
      if (canonical.collections && typeof canonical.collections === 'object') {
        return canonical.collections;
      }

      if (canonical.sources && typeof canonical.sources === 'object') {
        return canonical.sources;
      }

      return canonical;
    }

    return window.COLLECTION_BLOCKS_DATA_SOURCES || null;
  }

  function getManifestConfig(options, dataSource) {
    options = options || {};

    if (isDevMode(options) || options.manifest === false) return null;

    var manifest = options.manifest || options.manifestUrl || null;
    var canonical = typeof window !== 'undefined' ? window.COLLECTION_DATA : null;

    if (!manifest && canonical && typeof canonical === 'object') {
      manifest = canonical.manifest || null;
    }

    if (!manifest && typeof window !== 'undefined') {
      manifest = window.COLLECTION_BLOCKS_DATA_MANIFEST || null;
    }

    if (!manifest && dataSource && dataSource.url) {
      try {
        var sourceUrl = new URL(dataSource.url, window.location.href);
        var markerIndex = sourceUrl.pathname.indexOf('/data/collections/');
        if (markerIndex !== -1) {
          manifest = {
            url: sourceUrl.origin + sourceUrl.pathname.slice(0, markerIndex) + '/data/manifest.json'
          };
        }
      } catch (_) {}
    }

    if (typeof manifest === 'string') manifest = { url: manifest };
    if (!manifest || typeof manifest !== 'object' || !manifest.url) return null;

    return Object.assign({
      ttl: 60,
      credentials: 'omit'
    }, manifest, {
      url: normalizePath(manifest.url)
    });
  }

  function resolveDataSource(path, options) {
    options = options || {};

    if (options._resolvedDataSource && options._resolvedDataSource.url) {
      return Object.assign({}, options._resolvedDataSource);
    }

    if (isDevMode(options) && options.useStaticInDevMode !== true) return null;

    var explicit = options.dataUrl || options.jsonUrl || options.staticUrl || options.sourceUrl;
    var source = explicit || null;
    var registry = getDataSourceRegistry(options);
    var cleanPath = normalizePath(path);
    var trimmedPath = trimTrailingSlash(cleanPath);

    if (!source && registry && typeof registry === 'object') {
      source = registry[cleanPath] ||
        registry[trimmedPath] ||
        registry[ensureJson(cleanPath)] ||
        registry[ensureJson(trimmedPath)];
    }

    if (!source) return null;

    if (typeof source === 'string') {
      source = { url: source };
    }

    if (!source || typeof source !== 'object' || !source.url) return null;

    return Object.assign({}, source, {
      url: normalizePath(source.url)
    });
  }

  function deriveManifestKey(dataSource) {
    if (!dataSource || !dataSource.url) return '';
    if (dataSource.manifestKey) return normalizePath(dataSource.manifestKey).replace(/^\/+/, '');

    try {
      var pathname = new URL(dataSource.url, window.location.href).pathname;
      var marker = '/data/collections/';
      var markerIndex = pathname.indexOf(marker);
      if (markerIndex === -1) return '';
      return decodeURIComponent(pathname.slice(markerIndex + marker.length)).replace(/^\/+/, '');
    } catch (_) {
      return '';
    }
  }

  async function fetchManifest(config, options) {
    var cacheKey = config.url;
    var cached = manifestCache.get(cacheKey);
    var manifestTtl = config.ttl == null ? 60 : Number(config.ttl);
    var ttlMs = Math.max(0, manifestTtl) * 1000;

    if (!shouldBypassCache(options) && cached && now() - cached.ts <= ttlMs) {
      return cached.data;
    }

    if (!shouldBypassCache(options) && pendingManifests.has(cacheKey)) {
      return pendingManifests.get(cacheKey);
    }

    var promise = fetch(config.url, {
      credentials: config.credentials || 'omit',
      cache: 'no-store'
    })
      .then(function(response) {
        if (!response.ok) {
          throw new Error('HTTP ' + response.status + ' while fetching collection data manifest');
        }
        return response.json();
      })
      .then(function(manifest) {
        if (!manifest || typeof manifest.files !== 'object') {
          throw new Error('Invalid collection data manifest');
        }
        manifestCache.set(cacheKey, { data: manifest, ts: now() });
        return manifest;
      })
      .catch(function(error) {
        console.warn('[Collection Blocks] Manifest unavailable; using the configured data URL.', error);
        manifestCache.set(cacheKey, { data: null, ts: now() });
        return null;
      })
      .finally(function() {
        pendingManifests.delete(cacheKey);
      });

    if (!shouldBypassCache(options)) pendingManifests.set(cacheKey, promise);
    return promise;
  }

  async function resolveVersionedDataOptions(path, options) {
    if (shouldBypassCache(options)) return options;

    var dataSource = resolveDataSource(path, options);
    var manifestConfig = getManifestConfig(options, dataSource);
    var manifestKey = deriveManifestKey(dataSource);

    if (!dataSource || !manifestConfig || !manifestKey) return options;

    var manifest = await fetchManifest(manifestConfig, options);
    var entry = manifest && manifest.files ? manifest.files[manifestKey] : null;

    if (!entry || !entry.sourceHash) return options;

    return Object.assign({}, options, {
      _resolvedDataSource: Object.assign({}, dataSource, {
        url: addQueryParam(dataSource.url, '_cv', entry.sourceHash),
        manifestKey: manifestKey,
        version: entry.sourceHash
      })
    });
  }

  function makeCacheKey(path, options) {
    options = options || {};

    var dataSource = resolveDataSource(path, options);
    var sourceKey = dataSource && dataSource.url
      ? '::source=' + dataSource.url
      : '';

    var keepKey = Array.isArray(options.keepFields)
      ? '::keep=' + options.keepFields.join(',')
      : '';

    var stripKey = Array.isArray(options.stripFields)
      ? '::strip=' + options.stripFields.join(',')
      : '';

    return STORE_KEY_PREFIX + normalizePath(path) + sourceKey + keepKey + stripKey;
  }

  function normalizeMaxPages(value) {
    return value === 'all' ? Infinity : Number(value || DEFAULTS.maxPages);
  }

  function serializeError(err) {
    if (!err) return null;

    return {
      message: err.message || String(err),
      status: err.status || null,
      url: err.url || null,
      at: now()
    };
  }

  function cloneValue(value) {
    if (Array.isArray(value)) return value.map(cloneValue);
    if (!value || typeof value !== 'object') return value;
    return Object.assign({}, value);
  }

  function cloneItem(item) {
    if (!item || typeof item !== 'object') return item;

    var clone = {};

    Object.keys(item).forEach(function(key) {
      clone[key] = cloneValue(item[key]);
    });

    return clone;
  }

  function cloneItems(items) {
    return Array.isArray(items) ? items.map(cloneItem) : [];
  }

  function publicState(state) {
    state = state || {};

    return {
      items: cloneItems(state.items),
      pagesLoaded: Number(state.pagesLoaded || 0),
      complete: !!state.complete,
      fetchError: state.fetchError ? Object.assign({}, state.fetchError) : null,
      source: state.source ? Object.assign({}, state.source) : null,
      hasNext: !!(state.nextUrl || state.nextOffset != null),
      nextUrl: state.nextUrl || null,
      nextOffset: state.nextOffset != null ? state.nextOffset : null
    };
  }

  function readSession(key, options) {
    if (shouldBypassSession(options)) return null;

    try {
      var raw = sessionStorage.getItem(key);
      if (!raw) return null;

      var parsed = JSON.parse(raw);
      if (!parsed || !Array.isArray(parsed.items)) return null;

      var ttl = Number(parsed.ttl || DEFAULTS.ttl) * 1000;
      if (now() - Number(parsed.ts || 0) > ttl) {
        sessionStorage.removeItem(key);
        return null;
      }

      parsed.fetchError = parsed.fetchError || null;
      parsed.complete = !!parsed.complete;
      return parsed;
    } catch (_) {
      return null;
    }
  }

  function isMemoryStateFresh(state, options) {
    if (!state) return false;
    if (!state.ts && !state.pagesLoaded && !state.complete && !state.fetchError) return true;

    var ttl = Number(state.ttl || options.ttl || DEFAULTS.ttl) * 1000;
    return !!state.ts && now() - Number(state.ts) <= ttl;
  }

  function writeSession(key, state, ttl, options) {
    if (shouldBypassSession(options)) return;

    try {
      sessionStorage.setItem(key, JSON.stringify(Object.assign({}, state, {
        ts: now(),
        ttl: Number(ttl || DEFAULTS.ttl)
      })));
    } catch (_) {}
  }

  function getNextUrl(data) {
    if (!data || !data.pagination) return null;

    if (data.pagination.nextPageUrl) {
      return ensureJson(data.pagination.nextPageUrl);
    }

    if (data.pagination.nextPage && data.pagination.nextPageOffset != null) {
      return null;
    }

    return null;
  }

  function getNextOffset(data) {
    if (!data || !data.pagination) return null;

    if (data.pagination.nextPage && data.pagination.nextPageOffset != null) {
      return data.pagination.nextPageOffset;
    }

    return null;
  }

  function extractItems(data) {
    if (Array.isArray(data && data.items)) return data.items;
    if (Array.isArray(data && data.itemList)) return data.itemList;
    if (Array.isArray(data && data.collection && data.collection.items)) return data.collection.items;
    return [];
  }

  function keepItemFields(item, fields) {
    if (!item || !Array.isArray(fields) || !fields.length) return item;

    var clone = {};

    fields.forEach(function(field) {
      if (field in item) clone[field] = cloneValue(item[field]);
    });

    return clone;
  }

  function stripItemFields(item, fields) {
    if (!item || !Array.isArray(fields) || !fields.length) return item;

    var clone = cloneItem(item);

    fields.forEach(function(field) {
      if (field in clone) delete clone[field];
    });

    return clone;
  }

  function cleanItems(items, options) {
    options = options || {};

    var keepFields = Array.isArray(options.keepFields)
      ? options.keepFields
      : null;

    var stripFields = Array.isArray(options.stripFields)
      ? options.stripFields
      : [];

    if (!keepFields && !stripFields.length) return cloneItems(items);

    return items.map(function(item) {
      if (keepFields) {
        item = keepItemFields(item, keepFields);
      } else {
        item = cloneItem(item);
      }

      if (stripFields.length) {
        item = stripItemFields(item, stripFields);
      }

      return item;
    });
  }

  async function fetchCollection(path, options, state, targetPages) {
    options = Object.assign({}, DEFAULTS, options || {});

    var cleanPath = normalizePath(path);
    var dataSource = resolveDataSource(cleanPath, options);
    var sourcePath = dataSource && dataSource.url ? dataSource.url : cleanPath;
    var sourceCredentials = dataSource && dataSource.credentials
      ? dataSource.credentials
      : (options.credentials || DEFAULTS.credentials);
    var allowSourceFallback = !(dataSource && dataSource.fallback === false) && options.fallback !== false;
    var maxPages = normalizeMaxPages(targetPages);
    var items = state.items || [];
    var page = Number(state.pagesLoaded || 0);
    var url = state.nextUrl || null;

    if (!url && state.nextOffset != null) {
      url = buildFetchUrl(sourcePath, options, state.nextOffset);
    }

    if (!url && page === 0) {
      url = buildFetchUrl(sourcePath, options);
    }

    state.fetchError = null;
    state.source = dataSource && dataSource.url
      ? { type: 'static', url: dataSource.url }
      : { type: 'squarespace', path: cleanPath };

    while (page < maxPages && url && !state.complete) {
      try {
        var res = await fetch(url, {
          credentials: sourceCredentials
        });

        if (!res.ok) {
          var httpError = new Error('HTTP ' + res.status + ' while fetching collection JSON');
          httpError.status = res.status;
          httpError.url = url;
          throw httpError;
        }

        var data = await res.json();
        var batch = cleanItems(extractItems(data), options);

        items.push.apply(items, batch);

        var nextUrl = getNextUrl(data);
        var nextOffset = getNextOffset(data);

        state.nextUrl = nextUrl || null;
        state.nextOffset = nextOffset != null ? nextOffset : null;
        state.complete = !(state.nextUrl || state.nextOffset != null);

        if (state.nextUrl) {
          url = buildFetchUrl(state.nextUrl, options);
        } else if (state.nextOffset != null) {
          url = buildFetchUrl(sourcePath, options, state.nextOffset);
        } else {
          url = null;
        }

        page++;
        state.pagesLoaded = page;
        state.items = items;
      } catch (err) {
        if (dataSource && allowSourceFallback && !items.length) {
          dataSource = null;
          sourcePath = cleanPath;
          sourceCredentials = options.credentials || DEFAULTS.credentials;
          url = buildFetchUrl(cleanPath, options);
          state.fetchError = null;
          state.source = { type: 'squarespace', path: cleanPath, fallbackFrom: 'static' };
          continue;
        }

        state.fetchError = serializeError(err);
        state.complete = false;

        if (!items.length) throw err;
        break;
      }
    }

    return state;
  }

  function createEmptyState() {
    return {
      items: [],
      pagesLoaded: 0,
      nextUrl: null,
      nextOffset: null,
      complete: false,
      fetchError: null,
      source: null
    };
  }

  async function resolveState(path, options) {
    options = Object.assign({}, DEFAULTS, options || {});
    options = await resolveVersionedDataOptions(path, options);

    var key = makeCacheKey(path, options);
    var targetPages = options.maxPages || DEFAULTS.maxPages;
    var wantedPages = normalizeMaxPages(targetPages);
    var bypassCache = shouldBypassCache(options);
    var useMemory = !bypassCache && !shouldBypassMemory(options);
    var useSession = !bypassCache && !shouldBypassSession(options);
    var state = null;

    if (useMemory && memoryCache.has(key)) {
      state = memoryCache.get(key);
      if (!isMemoryStateFresh(state, options)) {
        memoryCache.delete(key);
        state = null;
      }
    }

    if (!state && useSession) {
      state = readSession(key, options);
      if (state && useMemory) {
        memoryCache.set(key, state);
      }
    }

    if (!state || bypassCache) {
      state = createEmptyState();

      if (useMemory) {
        memoryCache.set(key, state);
      }
    }

    if (!state.fetchError && (state.complete || Number(state.pagesLoaded || 0) >= wantedPages)) {
      return state;
    }

    var pendingKey = key + '::to=' + targetPages;

    if (!bypassCache && pendingFetches.has(pendingKey)) {
      return pendingFetches.get(pendingKey);
    }

    var promise = fetchCollection(path, options, state, targetPages)
      .then(function(updatedState) {
        updatedState.ts = now();
        updatedState.ttl = Number(options.ttl || DEFAULTS.ttl);
        if (useMemory) memoryCache.set(key, updatedState);
        if (useSession) writeSession(key, updatedState, options.ttl, options);
        return updatedState;
      })
      .finally(function() {
        pendingFetches.delete(pendingKey);
      });

    if (!bypassCache) pendingFetches.set(pendingKey, promise);
    return promise;
  }

  async function getState(path, options) {
    var state = await resolveState(path, options);
    return publicState(state);
  }

  async function get(path, options) {
    var state = await getState(path, options);
    return state.items;
  }

  function scheduleIdle(fn, timeout) {
    if (typeof window !== 'undefined' && 'requestIdleCallback' in window) {
      return window.requestIdleCallback(fn, { timeout: Number(timeout || 2000) });
    }

    return setTimeout(fn, Number(timeout || 600));
  }

  // One gate for optional secondary blocks, independent of data caching.
  var initialLoad;
  function afterInitialLoad(start) {
    if (document.readyState === 'complete') return start();
    if (!initialLoad) {
      initialLoad = new Promise(function(resolve) {
        var events = ['load', 'pointerdown', 'keydown', 'wheel', 'touchstart', 'hashchange'];
        var deadline = window.setTimeout(release, 4000);
        function release() {
          window.clearTimeout(deadline);
          events.forEach(function(name) { window.removeEventListener(name, release); });
          resolve();
        }
        events.forEach(function(name) {
          window.addEventListener(name, release, { passive: true });
        });
      });
    }
    return initialLoad.then(start);
  }

  function idlePreload(entries, options) {
    var list = Array.isArray(entries) ? entries : [entries];
    options = options || {};

    var queue = list.map(function(entry) {
      if (!entry) return null;
      if (typeof entry === 'string') return { path: entry };
      return entry;
    }).filter(function(entry) {
      return entry && entry.path;
    });

    if (!queue.length) return Promise.resolve([]);

    return new Promise(function(resolve) {
      scheduleIdle(function() {
        var results = [];
        var chain = Promise.resolve();

        queue.forEach(function(entry) {
          var itemOptions = Object.assign({}, options, entry.options || {}, {
            maxPages: entry.maxPages || options.maxPages || 'all'
          });
          var preloadKey = makeCacheKey(entry.path, Object.assign({}, DEFAULTS, itemOptions)) + '::idle::' + itemOptions.maxPages;

          if (pendingIdlePreloads.has(preloadKey)) return;
          pendingIdlePreloads.add(preloadKey);

          chain = chain.then(function() {
            return getState(entry.path, itemOptions)
              .then(function(state) {
                results.push({ path: entry.path, state: state });
              })
              .catch(function(error) {
                results.push({ path: entry.path, error: serializeError(error) });
              })
              .finally(function() {
                pendingIdlePreloads.delete(preloadKey);
              });
          });
        });

        chain.then(function() {
          resolve(results);
        });
      }, options.timeout || options.idleTimeout || 2000);
    });
  }

  async function getCurrentPage(options) {
    return get(window.location.pathname, Object.assign({
      maxPages: 1
    }, options || {}));
  }

  async function getCurrentPageState(options) {
    return getState(window.location.pathname, Object.assign({
      maxPages: 1
    }, options || {}));
  }

  function clear() {
    memoryCache.clear();
    pendingFetches.clear();
    pendingIdlePreloads.clear();
    manifestCache.clear();
    pendingManifests.clear();

    try {
      Object.keys(sessionStorage)
        .filter(function(key) {
          return key.indexOf(STORE_KEY_PREFIX) === 0;
        })
        .forEach(function(key) {
          sessionStorage.removeItem(key);
        });
    } catch (_) {}
  }

  function stats() {
    var collections = Array.from(memoryCache.entries()).map(function(entry) {
      var state = entry[1] || {};

      return {
        key: entry[0],
        items: Array.isArray(state.items) ? state.items.length : 0,
        pagesLoaded: state.pagesLoaded || 0,
        complete: !!state.complete,
        fetchError: state.fetchError ? Object.assign({}, state.fetchError) : null,
        source: state.source ? Object.assign({}, state.source) : null,
        hasNext: !!(state.nextUrl || state.nextOffset != null)
      };
    });

    return {
      version: VERSION,
      collections: collections,
      memoryKeys: Array.from(memoryCache.keys()),
      manifestKeys: Array.from(manifestCache.keys()),
      pendingKeys: Array.from(pendingFetches.keys()),
      pendingIdlePreloads: Array.from(pendingIdlePreloads),
      perfTest: isPerfTest(),
      devMode: isDevMode()
    };
  }

  function norm(str) {
    return String(str || '')
      .replace(/\u00A0/g, ' ')
      .trim()
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[\u2010-\u2015]/g, '-')
      .replace(/[\u2019']/g, "'")
      .replace(/&/g, 'and')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function slugify(str) {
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

  function htmlToTextPreservingBreaks(str) {
    if (typeof document === 'undefined' || !document.createElement) {
      return String(str || '')
        .replace(/<br\s*\/?>/gi, '\n')
        .replace(/<\/(p|div|li|h[1-6]|tr|section|article)>/gi, '\n')
        .replace(/<[^>]+>/g, ' ');
    }

    var blockTags = {
      ADDRESS: true, ARTICLE: true, ASIDE: true, BLOCKQUOTE: true, DIV: true,
      FIGCAPTION: true, FIGURE: true, FOOTER: true, H1: true, H2: true,
      H3: true, H4: true, H5: true, H6: true, HEADER: true, HR: true,
      LI: true, MAIN: true, NAV: true, P: true, PRE: true, SECTION: true,
      TABLE: true, TR: true
    };

    var root = document.createElement('div');
    root.innerHTML = String(str || '');

    function walk(node) {
      if (node.nodeType === 3) return node.nodeValue || '';
      if (node.nodeType !== 1 && node.nodeType !== 11) return '';
      if (node.nodeType === 1 && node.tagName === 'BR') return '\n';

      var out = '';
      node.childNodes.forEach(function(child) {
        out += walk(child);
      });

      if (node.nodeType === 1 && blockTags[node.tagName]) out += '\n';
      return out;
    }

    return walk(root);
  }

  function cleanHTML(str, options) {
    options = options || {};
    var text = String(str || '');

    // Titles and tags are usually plain text. Keep HTML parsing for markup,
    // entities and null characters, whose decoding follows browser rules.
    if (!/[<&\u0000]/.test(text)) {
      return cleanTextSpacing(text, !!options.preserveLineBreaks);
    }

    if (options.preserveLineBreaks) {
      return cleanTextSpacing(htmlToTextPreservingBreaks(str), true);
    }

    if (typeof document === 'undefined' || !document.createElement) {
      return cleanTextSpacing(String(str || '').replace(/<[^>]+>/g, ' '), false);
    }

    var d = document.createElement('div');
    d.innerHTML = String(str || '');
    return cleanTextSpacing(d.textContent || d.innerText || '', false);
  }

  function truncate(str, max, options) {
    var s = cleanHTML(str, options);
    var limit = Number(max || 0);

    if (!limit || !s || s.length <= limit) return s;

    var cut = s.slice(0, limit);
    var sp = cut.lastIndexOf(' ');
    return (sp > 0 ? cut.slice(0, sp) : cut).trim() + '\u2026';
  }

  function parseTag(tag) {
    var raw = String(tag || '');
    var idx = raw.indexOf(':');

    if (idx === -1) {
      return {
        prefix: null,
        value: raw.trim()
      };
    }

    return {
      prefix: raw.slice(0, idx).trim(),
      value: raw.slice(idx + 1).trim()
    };
  }

  function getTagValuesByPrefix(item, prefix) {
    var pn = norm(String(prefix || '').replace(/:$/, ''));

    return ((item && item.tags) || []).reduce(function(acc, tag) {
      var parsed = parseTag(tag);

      if (parsed.prefix && norm(parsed.prefix) === pn && parsed.value) {
        acc.push(parsed.value);
      }

      return acc;
    }, []);
  }

  // Shared, opt-in exclusions. Values are exact after editorial normalization;
  // a prefix exclusion matches the part before the first colon, never a substring.
  function isItemExcluded(item, filter) {
    if (!item || !filter) return false;
    var categories = Array.isArray(item.categories) ? item.categories : [];
    var tags = Array.isArray(item.tags) ? item.tags : [];
    var excludedCategories = Array.isArray(filter.excludeCategories) ? filter.excludeCategories : [];
    var excludedPrefixes = Array.isArray(filter.excludeTagPrefixes) ? filter.excludeTagPrefixes : [];
    var excludedValues = Array.isArray(filter.excludeTagValues) ? filter.excludeTagValues : [];

    if (excludedCategories.some(function(category) {
      var wanted = norm(category);
      return wanted && categories.some(function(value) { return norm(value) === wanted; });
    })) return true;

    return tags.some(function(tag) {
      var parsed = parseTag(tag);
      if (!parsed.prefix) return false;
      var prefix = norm(parsed.prefix);
      if (excludedPrefixes.some(function(value) {
        return prefix === norm(String(value || '').trim().replace(/:$/, ''));
      })) return true;
      return excludedValues.some(function(definition) {
        return definition && definition.prefix && definition.value != null &&
          prefix === norm(String(definition.prefix).trim().replace(/:$/, '')) &&
          norm(parsed.value) === norm(definition.value);
      });
    });
  }

  function getSiteTimeZone() {
    try {
      var ctx = window.Static && window.Static.SQUARESPACE_CONTEXT;
      return ctx && ctx.websiteTimeZone ? ctx.websiteTimeZone : null;
    } catch (_) {
      return null;
    }
  }

  function getLocale(locale) {
    if (locale) return locale;

    try {
      return document.documentElement.lang || 'fr-CH';
    } catch (_) {
      return 'fr-CH';
    }
  }

  function capitalize(s) {
    return s ? s.charAt(0).toUpperCase() + s.slice(1) : s;
  }

  function parseISO(str) {
    var s = String(str || '').trim();
    if (s.indexOf('/') !== -1) return null;

    var m = s.match(/^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2}))?/);
    if (!m) return null;

    var year = parseInt(m[1], 10);
    var month = parseInt(m[2], 10) - 1;
    var day = parseInt(m[3], 10);
    var hour = m[4] != null ? parseInt(m[4], 10) : null;
    var min = m[5] != null ? parseInt(m[5], 10) : null;

    return {
      year: year,
      month: month,
      day: day,
      hour: hour,
      min: min,
      ts: new Date(year, month, day, hour || 0, min || 0).getTime()
    };
  }

  function parseTemporalPoint(str) {
    var s = String(str || '').trim();
    var m = s.match(/^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2})(?::(\d{2}))?)?$/);
    if (!m) return null;

    var point = {
      year: parseInt(m[1], 10),
      month: parseInt(m[2], 10) - 1,
      day: parseInt(m[3], 10),
      hour: m[4] != null ? parseInt(m[4], 10) : 0,
      min: m[5] != null ? parseInt(m[5], 10) : 0,
      second: m[6] != null ? parseInt(m[6], 10) : 0,
      hasTime: m[4] != null
    };

    var check = new Date(Date.UTC(
      point.year,
      point.month,
      point.day,
      point.hour,
      point.min,
      point.second
    ));

    if (
      check.getUTCFullYear() !== point.year ||
      check.getUTCMonth() !== point.month ||
      check.getUTCDate() !== point.day ||
      check.getUTCHours() !== point.hour ||
      check.getUTCMinutes() !== point.min ||
      check.getUTCSeconds() !== point.second
    ) return null;

    return point;
  }

  function getTimeZoneOffset(timestamp, timeZone) {
    var date = new Date(timestamp);
    var parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hourCycle: 'h23'
    }).formatToParts(date);
    var values = {};

    parts.forEach(function(part) {
      if (part.type !== 'literal') values[part.type] = parseInt(part.value, 10);
    });

    return Date.UTC(
      values.year,
      values.month - 1,
      values.day,
      values.hour,
      values.minute,
      values.second
    ) - Math.floor(timestamp / 1000) * 1000;
  }

  function temporalPointTimestamp(point, timeZone, endOfDay) {
    var hour = endOfDay ? 23 : point.hour;
    var minute = endOfDay ? 59 : point.min;
    var second = endOfDay ? 59 : point.second;
    var millisecond = endOfDay ? 999 : 0;

    if (!timeZone || typeof Intl === 'undefined' || !Intl.DateTimeFormat) {
      return new Date(
        point.year,
        point.month,
        point.day,
        hour,
        minute,
        second,
        millisecond
      ).getTime();
    }

    try {
      var utcGuess = Date.UTC(
        point.year,
        point.month,
        point.day,
        hour,
        minute,
        second,
        millisecond
      );
      var offset = getTimeZoneOffset(utcGuess, timeZone);
      var timestamp = utcGuess - offset;
      var adjustedOffset = getTimeZoneOffset(timestamp, timeZone);

      if (adjustedOffset !== offset) timestamp = utcGuess - adjustedOffset;
      return timestamp;
    } catch (_) {
      return new Date(
        point.year,
        point.month,
        point.day,
        hour,
        minute,
        second,
        millisecond
      ).getTime();
    }
  }

  function getDateStatus(item, options) {
    options = options || {};

    var values = getTagValuesByPrefix(item, options.prefix || 'Date');
    if (!values.length) return null;

    var timeZone = options.timeZone !== undefined ? options.timeZone : getSiteTimeZone();
    var now = options.now instanceof Date
      ? options.now.getTime()
      : (typeof options.now === 'number' ? options.now : Date.now());
    var hasValidDate = false;
    var hasFutureDate = false;
    var hasCurrentRange = false;
    var latestBaseEndTimestamp = null;

    values.forEach(function(value) {
      var parts = String(value || '').split('/');

      if (parts.length === 2) {
        var rangeStart = parseTemporalPoint(parts[0]);
        var rangeEnd = parseTemporalPoint(parts[1]);
        if (!rangeStart || !rangeEnd) return;

        var startTimestamp = temporalPointTimestamp(rangeStart, timeZone, false);
        var endTimestamp = temporalPointTimestamp(rangeEnd, timeZone, !rangeEnd.hasTime);
        if (endTimestamp < startTimestamp) return;

        hasValidDate = true;
        if (latestBaseEndTimestamp === null || endTimestamp > latestBaseEndTimestamp) {
          latestBaseEndTimestamp = endTimestamp;
        }
        if (now >= startTimestamp && now <= endTimestamp) hasCurrentRange = true;
        if (now < startTimestamp) hasFutureDate = true;
        return;
      }

      if (parts.length !== 1) return;

      var occurrence = parseTemporalPoint(parts[0]);
      if (!occurrence) return;

      hasValidDate = true;
      var occurrenceStartTimestamp = temporalPointTimestamp(occurrence, timeZone, false);
      var occurrenceEndTimestamp = temporalPointTimestamp(
        occurrence,
        timeZone,
        !occurrence.hasTime
      );
      if (
        latestBaseEndTimestamp === null ||
        occurrenceEndTimestamp > latestBaseEndTimestamp
      ) {
        latestBaseEndTimestamp = occurrenceEndTimestamp;
      }
      if (now >= occurrenceStartTimestamp && now <= occurrenceEndTimestamp) {
        hasCurrentRange = true;
      } else if (now < occurrenceStartTimestamp) {
        hasFutureDate = true;
      }
    });

    if (
      hasValidDate &&
      options.endOverridePrefix &&
      latestBaseEndTimestamp !== null
    ) {
      var overrideEndTimestamp = null;

      getTagValuesByPrefix(item, options.endOverridePrefix).forEach(function(value) {
        var parts = String(value || '').split('/');
        var endpoint = parseTemporalPoint(parts[parts.length - 1]);
        if (!endpoint) return;

        var timestamp = temporalPointTimestamp(endpoint, timeZone, !endpoint.hasTime);
        if (overrideEndTimestamp === null || timestamp > overrideEndTimestamp) {
          overrideEndTimestamp = timestamp;
        }
      });

      if (
        overrideEndTimestamp !== null &&
        overrideEndTimestamp > latestBaseEndTimestamp &&
        now > latestBaseEndTimestamp &&
        now <= overrideEndTimestamp
      ) {
        hasCurrentRange = true;
      }
    }

    if (!hasValidDate) return null;
    if (hasCurrentRange) return 'current';
    if (hasFutureDate) return 'upcoming';
    return 'past';
  }

  function applyDateStatusClass(node, item, options) {
    if (!node || !node.classList) return null;

    node.classList.remove('is-past', 'is-current', 'is-upcoming');
    var status = getDateStatus(item, options);
    if (status) node.classList.add('is-' + status);
    return status;
  }

  function compact12HourTime(point) {
    if (!point || point.hour === null) return null;

    var hour = point.hour % 12 || 12;
    var minute = point.min ? ':' + String(point.min).padStart(2, '0') : '';

    return {
      clock: String(hour) + minute,
      period: point.hour < 12 ? 'am' : 'pm'
    };
  }

  function compact12HourRange(start, end) {
    if (!start) return end ? end.clock + end.period : '';
    if (!end) return start.clock + start.period;

    if (start.period === end.period) {
      return start.clock + '\u2013' + end.clock + end.period;
    }

    return start.clock + start.period + '\u2013' + end.clock + end.period;
  }

  function longDateLabel(date, locale, timeZoneOptions, includeYear) {
    var options = {
      weekday: 'long',
      month: 'long',
      day: 'numeric'
    };
    if (includeYear) options.year = 'numeric';
    return capitalize(date.toLocaleDateString(locale, Object.assign(options, timeZoneOptions)));
  }

  function longTime12HourEndpoint(point, date, locale, timeZoneOptions, includeYear) {
    var dateLabel = longDateLabel(date, locale, timeZoneOptions, includeYear);
    var time = compact12HourTime(point);
    return time ? dateLabel + ', ' + time.clock + time.period : dateLabel;
  }

  function formatISOTag(str, format, locale) {
    var s = String(str || '').trim();
    var loc = getLocale(locale);
    var tz = getSiteTimeZone();
    var tzOpt = tz ? { timeZone: tz } : {};

    if (s.indexOf('/') !== -1) {
      var parts = s.split('/');
      var d1 = parseISO(parts[0]);
      var d2 = parseISO(parts[1]);

      if (d1 && d2) {
        try {
          var dt1 = new Date(d1.year, d1.month, d1.day);
          var dt2 = new Date(d2.year, d2.month, d2.day);
          var sameDay = d1.day === d2.day && d1.month === d2.month && d1.year === d2.year;

          if (format === 'time-12h') {
            return compact12HourRange(compact12HourTime(d1), compact12HourTime(d2));
          }

          if (format === 'long-time-year-12h' || format === 'long-time-year') {
            var compactUses12Hour = format === 'long-time-year-12h';
            var compactDt1 = new Date(d1.year, d1.month, d1.day, d1.hour || 0, d1.min || 0);
            var compactDt2 = new Date(d2.year, d2.month, d2.day, d2.hour || 0, d2.min || 0);

            function compactLongRangeTime(point, date) {
              if (point.hour === null) return '';

              if (compactUses12Hour) {
                var compactTime = compact12HourTime(point);
                return compactTime ? compactTime.clock + compactTime.period : '';
              }

              return date.toLocaleTimeString(loc, Object.assign({
                hour: '2-digit',
                minute: '2-digit',
                hour12: false
              }, tzOpt));
            }

            function compactLongRangeEndpoint(point, date, includeMonth, includeYear) {
              var label;

              if (!includeMonth) {
                var weekdayLabel = capitalize(date.toLocaleDateString(loc, Object.assign({
                  weekday: 'long'
                }, tzOpt)));
                var dayLabel = date.toLocaleDateString(loc, Object.assign({
                  day: 'numeric'
                }, tzOpt));
                label = weekdayLabel + ', ' + dayLabel;
              } else {
                var dateOptions = {
                  weekday: 'long',
                  day: 'numeric',
                  month: 'long'
                };
                if (includeYear) dateOptions.year = 'numeric';
                label = capitalize(date.toLocaleDateString(
                  loc,
                  Object.assign(dateOptions, tzOpt)
                ));
              }

              var time = compactLongRangeTime(point, date);
              return time ? label + ', ' + time : label;
            }

            if (sameDay) {
              var compactDate = longDateLabel(compactDt1, loc, tzOpt, true);
              var compactStartTime = compactLongRangeTime(d1, compactDt1);
              var compactEndTime = compactLongRangeTime(d2, compactDt2);
              var compactTimeRange = compactStartTime && compactEndTime
                ? compactStartTime + '\u2013' + compactEndTime
                : compactStartTime || compactEndTime;

              return compactDate + (compactTimeRange ? ', ' + compactTimeRange : '');
            }

            if (d1.year === d2.year && d1.month === d2.month) {
              return compactLongRangeEndpoint(d1, compactDt1, false, false) +
                '\u2013' +
                compactLongRangeEndpoint(d2, compactDt2, true, true);
            }

            if (d1.year === d2.year) {
              return compactLongRangeEndpoint(d1, compactDt1, true, false) +
                '\u2013' +
                compactLongRangeEndpoint(d2, compactDt2, true, true);
            }

            return compactLongRangeEndpoint(d1, compactDt1, true, true) +
              '\u2013' +
              compactLongRangeEndpoint(d2, compactDt2, true, true);
          }

          if (format === 'long-time-12h') {
            var includeLongYear = false;
            var longDt1 = new Date(d1.year, d1.month, d1.day, d1.hour || 0, d1.min || 0);
            var longDt2 = new Date(d2.year, d2.month, d2.day, d2.hour || 0, d2.min || 0);
            var longTime1 = compact12HourTime(d1);
            var longTime2 = compact12HourTime(d2);

            if (sameDay) {
              var longDate = longDateLabel(longDt1, loc, tzOpt, includeLongYear);
              var longTimeRange = compact12HourRange(longTime1, longTime2);
              return longDate + (longTimeRange ? ', ' + longTimeRange : '');
            }

            return longTime12HourEndpoint(d1, longDt1, loc, tzOpt, includeLongYear) +
              '\u2013' +
              longTime12HourEndpoint(d2, longDt2, loc, tzOpt, includeLongYear);
          }

          var formatIncludesTime = !format || format === 'datetime' || format === 'short-time' || format === 'time' ||
            format === 'long-time-year' ||
            (typeof format === 'object' && (format.hour != null || format.minute != null));
          var hasRangeTime = d1.hour !== null || d2.hour !== null;

          function formatRangeTime(point, date) {
            if (point.hour === null) return '';
            return date.toLocaleTimeString(loc, Object.assign({
              hour: '2-digit',
              minute: '2-digit',
              hour12: false
            }, tzOpt));
          }

          function formatRangeEndpoint(point, date) {
            var label = date.toLocaleDateString(loc, {
              day: 'numeric',
              month: 'long',
              year: 'numeric'
            });
            var time = formatRangeTime(point, date);
            return time ? label + ', ' + time : label;
          }

          if (sameDay) {
            var dateLabel = dt1.toLocaleDateString(loc, {
              day: 'numeric',
              month: 'long',
              year: 'numeric'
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
            var monthLabel = dt1.toLocaleDateString(loc, { month: 'long' });
            return d1.day + '\u2013' + d2.day + '\u00a0' + monthLabel + '\u00a0' + d1.year;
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
          return s;
        }
      }

      return s;
    }

    var d = parseISO(s);
    if (!d) return s;

    var dt = new Date(d.year, d.month, d.day, d.hour || 0, d.min || 0);

    try {
      if (format && typeof format === 'object') {
        return capitalize(dt.toLocaleDateString(loc, Object.assign({}, tzOpt, format)));
      }

      if (format === 'time-12h') {
        var compactTime = compact12HourTime(d);
        return compactTime ? compactTime.clock + compactTime.period : '';
      }

      if (format === 'long-time-12h' || format === 'long-time-year-12h') {
        return longTime12HourEndpoint(d, dt, loc, tzOpt, format === 'long-time-year-12h');
      }

      if (format === 'long-time-year') {
        var longDate24 = longDateLabel(dt, loc, tzOpt, true);
        if (d.hour === null) return longDate24;

        var longTime24 = dt.toLocaleTimeString(loc, Object.assign({
          hour: '2-digit',
          minute: '2-digit',
          hour12: false
        }, tzOpt));

        return longDate24 + ', ' + longTime24;
      }

      if (format === 'time') {
        if (d.hour === null) return '';
        return dt.toLocaleTimeString(loc, Object.assign({
          hour: '2-digit',
          minute: '2-digit',
          hour12: false
        }, tzOpt));
      }

      if (format === 'numeric') {
        return dt.toLocaleDateString(loc, Object.assign({
          day: '2-digit',
          month: '2-digit',
          year: 'numeric'
        }, tzOpt));
      }

      if (format === 'short') {
        return capitalize(dt.toLocaleDateString(loc, Object.assign({
          weekday: 'short',
          day: 'numeric',
          month: 'short'
        }, tzOpt)));
      }

      if (format === 'short-time') {
        var shortDay = capitalize(dt.toLocaleDateString(loc, Object.assign({
          weekday: 'short',
          day: 'numeric',
          month: 'short'
        }, tzOpt)));

        if (d.hour !== null) {
          var shortTime = dt.toLocaleTimeString(loc, Object.assign({
            hour: '2-digit',
            minute: '2-digit',
            hour12: false
          }, tzOpt));

          return shortDay + ', ' + shortTime;
        }

        return shortDay;
      }

      if (format === 'day') {
        return capitalize(dt.toLocaleDateString(loc, Object.assign({
          weekday: 'long',
          day: 'numeric',
          month: 'long'
        }, tzOpt)));
      }

      if (format === 'date') {
        return capitalize(dt.toLocaleDateString(loc, Object.assign({
          weekday: 'long',
          day: 'numeric',
          month: 'long',
          year: 'numeric'
        }, tzOpt)));
      }

      var dayStr = dt.toLocaleDateString(loc, Object.assign({
        weekday: 'long',
        day: 'numeric',
        month: 'long'
      }, tzOpt));

      if (d.hour !== null) {
        var timeStr = dt.toLocaleTimeString(loc, Object.assign({
          hour: '2-digit',
          minute: '2-digit',
          hour12: false
        }, tzOpt));

        return capitalize(dayStr) + ', ' + timeStr;
      }

      return capitalize(dayStr);
    } catch (_) {
      return s;
    }
  }

  function isoDayKey(parsed) {
    if (!parsed) return '';
    return parsed.year + '-' + String(parsed.month + 1).padStart(2, '0') + '-' + String(parsed.day).padStart(2, '0');
  }

  function canCompactSameDayTimes(format) {
    if (format === 'time' || format === 'time-12h') return false;
    if (format === 'day' || format === 'date' || format === 'short' || format === 'numeric') return false;
    if (format && typeof format === 'object') {
      return format.hour != null || format.minute != null;
    }
    return true;
  }

  function formatISOValues(values, format, locale, options) {
    var list = Array.isArray(values) ? values : [];
    var compact = !options || options.compactSameDayTimes !== false;
    var shouldCompact = compact && format != null && canCompactSameDayTimes(format);
    var previousDay = '';

    return list.map(function(value) {
      if (format == null) return cleanHTML(value);

      var raw = String(value || '').trim();
      var parsed = parseISO(raw);
      var dayKey = isoDayKey(parsed);
      var useTimeOnly = shouldCompact && parsed && parsed.hour !== null && dayKey && dayKey === previousDay;
      var formatted = useTimeOnly
        ? formatISOTag(
            raw,
            format === 'long-time-12h' || format === 'long-time-year-12h' ? 'time-12h' : 'time',
            locale
          )
        : formatISOTag(raw, format, locale);

      previousDay = parsed && dayKey ? dayKey : '';
      return formatted;
    }).filter(Boolean);
  }

  function getISODatePart(str) {
    var m = String(str || '').match(/^(\d{4}-\d{2}-\d{2})/);
    return m ? m[1] : null;
  }

  function focalPoint(point) {
    if (typeof point === 'string') return point;

    if (point && typeof point.x === 'number' && typeof point.y === 'number') {
      return Math.round(point.x * 100) + '% ' + Math.round(point.y * 100) + '%';
    }

    return '50% 50%';
  }

  function getImageBase(item) {
    if (!item) return '';

    var url = item.assetUrl ||
      item.thumbnailUrl ||
      item.mainImageUrl ||
      (item.asset && item.asset.url) ||
      (item.media && item.media[0] && item.media[0].url) ||
      '';

    return String(url).split('?')[0];
  }

  function buildSrcset(base, widths) {
    var list = Array.isArray(widths) && widths.length ? widths : SRCSET_WIDTHS;
    if (!base) return '';

    return list.map(function(width) {
      return base + '?format=' + width + 'w ' + width + 'w';
    }).join(', ');
  }

  function getImageSizes(options) {
    options = options || {};
    if (options.sizes || options.imageSizes) return options.sizes || options.imageSizes;
    var preset = options.imagePreset || options.preset || 'standard';
    return IMAGE_SIZE_PRESETS[preset] || DEFAULT_IMAGE_SIZES;
  }

  function escapeHTML(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#039;');
  }

  function classNames() {
    var out = [];

    Array.prototype.forEach.call(arguments, function(value) {
      if (!value) return;
      if (Array.isArray(value)) {
        value.forEach(function(item) {
          classNames(item).split(/\s+/).forEach(function(cls) {
            if (cls && out.indexOf(cls) === -1) out.push(cls);
          });
        });
      } else if (typeof value === 'object') {
        Object.keys(value).forEach(function(key) {
          if (!value[key]) return;
          classNames(key).split(/\s+/).forEach(function(cls) {
            if (cls && out.indexOf(cls) === -1) out.push(cls);
          });
        });
      } else {
        String(value).split(/\s+/).forEach(function(cls) {
          if (cls && out.indexOf(cls) === -1) out.push(cls);
        });
      }
    });

    return out.join(' ');
  }

  function cardClass(role, prefix, extra) {
    var specific = prefix || 'cb-card';
    var common = role ? 'cb-card__' + role : 'cb-card';
    var moduleClass = specific && specific !== 'cb-card'
      ? (role ? specific + '__' + role : specific)
      : '';

    return classNames(common, moduleClass, extra);
  }

  function tagFieldModifier(name, prefix) {
    var slug = slugify(String(name || '').replace(/:$/, ''));
    if (!slug) return '';

    var specific = prefix || '';
    return classNames(
      'cb-card__tag-field--' + slug,
      specific && specific !== 'cb-card' ? specific + '__tag-field--' + slug : ''
    );
  }

  function categoryModifier(name, prefix) {
    var slug = slugify(String(name || '').replace(/:$/, ''));
    if (!slug) return '';

    var specific = prefix || '';
    return classNames(
      'cb-card__category--' + slug,
      specific && specific !== 'cb-card' ? specific + '__category--' + slug : ''
    );
  }

  function createEl(tag, attrs) {
    var node = document.createElement(tag);

    if (attrs) {
      Object.keys(attrs).forEach(function(key) {
        var value = attrs[key];
        if (value == null) return;
        if (key === 'class') node.className = value;
        else if (key === 'style') node.style.cssText = value;
        else if (key.indexOf('data-') === 0 || key.indexOf('aria-') === 0 || key === 'role') node.setAttribute(key, value);
        else node[key] = value;
      });
    }

    return node;
  }

  function sanitizeRichHTML(html) {
    var allowedTags = /^(br|p|h[1-6]|strong|em|b|i|u|a|ul|ol|li|span|div)$/i;
    var allowedAttrs = {
      A: ['href', 'target', 'rel', 'title', 'class'],
      P: ['class', 'style', 'data-rte-preserve-empty'],
      H1: ['class'],
      H2: ['class'],
      H3: ['class'],
      H4: ['class'],
      H5: ['class'],
      H6: ['class'],
      SPAN: ['class'],
      DIV: ['class'],
      UL: ['class'],
      OL: ['class'],
      LI: ['class']
    };

    if (typeof document === 'undefined' || !document.createElement) {
      return escapeHTML(cleanHTML(html, { preserveLineBreaks: true }));
    }

    var root = document.createElement('div');
    root.innerHTML = String(html || '');

    function cleanNode(node) {
      Array.prototype.slice.call(node.childNodes).forEach(function(child) {
        if (child.nodeType !== 1) return;

        if (!allowedTags.test(child.tagName)) {
          child.parentNode.replaceChild(document.createTextNode(child.textContent || ''), child);
          return;
        }

        var keep = allowedAttrs[child.tagName] || [];
        Array.prototype.slice.call(child.attributes).forEach(function(attr) {
          var name = attr.name.toLowerCase();
          if (name.indexOf('on') === 0 || keep.indexOf(attr.name) === -1) {
            child.removeAttribute(attr.name);
          }
        });

        if (child.tagName === 'A') {
          var href = child.getAttribute('href') || '';
          if (/^\s*javascript:/i.test(href)) child.removeAttribute('href');
          if (child.getAttribute('target') === '_blank') child.setAttribute('rel', 'noopener noreferrer');
        }

        cleanNode(child);
      });
    }

    cleanNode(root);
    return root.innerHTML;
  }

  function appendLineElements(el, text, options) {
    options = options || {};

    var lines = String(text || '').split(/\n/);
    var role = options.role || 'title';
    var hasLine = false;

    lines.forEach(function(line) {
      if (!line && options.keepEmptyLines !== true) return;

      var node = createEl(options.lineTag || 'span', {
        class: classNames(cardClass(role + '-line', options.prefix), options.lineClassName)
      });

      if (line) {
        node.textContent = line;
      } else {
        node.innerHTML = '&nbsp;';
        node.setAttribute('aria-hidden', 'true');
      }

      el.appendChild(node);
      hasLine = true;
    });

    if (!hasLine && text) el.textContent = text;
  }

  function buildTextElement(text, options) {
    options = options || {};

    var raw = options.html != null ? options.html : text;
    var richHTML = options.richHTML === true || options.htmlMode === 'rich';
    var value = richHTML
      ? cleanHTML(raw, { preserveLineBreaks: true })
      : (options.clean === false
        ? String(text || '')
        : cleanHTML(text, { preserveLineBreaks: options.preserveLineBreaks === true }));

    if (!value && options.allowEmpty !== true) return null;

    var el = createEl(options.tag || 'div', {
      class: classNames(cardClass(options.role || 'title', options.prefix), options.className)
    });

    if (options.attrs) {
      Object.keys(options.attrs).forEach(function(key) {
        if (options.attrs[key] != null) el.setAttribute(key, options.attrs[key]);
      });
    }

    if (richHTML) {
      el.innerHTML = sanitizeRichHTML(raw);
    } else if (options.preserveLineBreaks === true && options.lineWrap !== false) {
      appendLineElements(el, value, options);
    } else {
      el.textContent = value;
    }

    return el;
  }

  function buildCategories(item, options) {
    options = options || {};

    var cats = Array.isArray(item) ? item : ((item && item.categories) || []);
    cats = cats.map(cleanHTML).filter(Boolean);
    if (!cats.length) return null;

    var prefix = options.prefix || 'cb-card';
    var separator = options.separator == null ? '' : String(options.separator);
    var wrap = createEl(options.tag || 'div', {
      class: classNames(
        cardClass('categories', prefix),
        separator ? cardClass('categories--separated', prefix) : '',
        options.className
      )
    });

    cats.forEach(function(cat, index) {
      if (separator && index > 0) {
        var separatorEl = createEl(options.separatorTag || 'span', {
          class: classNames(
            cardClass('category-separator', prefix),
            options.separatorClassName
          ),
          'aria-hidden': 'true'
        });
        separatorEl.textContent = separator;
        wrap.appendChild(separatorEl);
      }

      var catEl = createEl(options.itemTag || 'span', {
        class: classNames(
          cardClass('category', prefix),
          categoryModifier(cat, prefix),
          options.itemClassName
        )
      });
      catEl.textContent = cat;
      wrap.appendChild(catEl);
    });

    return wrap;
  }

  function buildTagField(item, descriptor, options) {
    descriptor = descriptor || {};
    options = options || {};

    var prefix = options.prefix || descriptor.cardPrefix || 'cb-card';
    var rawValues = Array.isArray(descriptor.values)
      ? descriptor.values
      : getTagValuesByPrefix(item, descriptor.prefix);

    if (descriptor.maxItems) rawValues = rawValues.slice(0, Number(descriptor.maxItems));

    var displayFormat = descriptor.displayFormat;
    var values = formatISOValues(rawValues, displayFormat, descriptor.locale, {
      compactSameDayTimes: descriptor.compactSameDayTimes
    });

    if (!values.length) return null;

    var prefixName = String(descriptor.prefix || descriptor.name || '').replace(/:$/, '');
    var modifiers = descriptor.modifier === false ? '' : tagFieldModifier(prefixName, prefix);
    var row = createEl(descriptor.tag || 'div', {
      class: classNames(
        cardClass('tag-field', prefix),
        descriptor.className,
        modifiers
      )
    });

    if (descriptor.dataPrefix !== false && descriptor.prefix) {
      row.setAttribute('data-prefix', String(descriptor.prefix).replace(/:$/, ''));
    }

    var joinWith = descriptor.joinWith != null ? descriptor.joinWith : ', ';
    var label = cleanHTML(descriptor.label || '');
    var text = values.join(joinWith);
    var fullText = label && descriptor.separateLabel !== true
      ? label + (descriptor.labelSeparator || ' ') + text
      : text;
    var icon = String(descriptor.icon || descriptor.labelIcon || '').trim();

    if (icon) {
      var iconEl = createEl('span', {
        class: descriptor.iconClassName || classNames('ui-icon', cardClass('tag-icon', prefix)),
        'aria-hidden': 'true'
      });

      if (String(descriptor.iconType || 'text').toLowerCase() === 'html') iconEl.innerHTML = icon;
      else iconEl.textContent = icon;

      row.appendChild(iconEl);
    }

    if (label && descriptor.separateLabel === true) {
      var labelEl = createEl('span', {
        class: classNames(cardClass('tag-label', prefix), descriptor.labelClassName)
      });
      labelEl.textContent = label + (descriptor.labelSuffix || '');
      row.appendChild(labelEl);
    }

    if (!icon && descriptor.textOnlyWhenNoIcon === true && descriptor.separateLabel !== true) {
      row.textContent = fullText;
      return row;
    }

    var valueClass = classNames(
      cardClass('tag-value', prefix),
      joinWith === '\n' ? cardClass('tag-value--multiline', prefix) : '',
      descriptor.valueClassName
    );
    var valueEl = createEl('span', { class: valueClass });

    if (joinWith === '\n') {
      values.forEach(function(value, index) {
        if (index > 0) valueEl.appendChild(document.createElement('br'));
        valueEl.appendChild(document.createTextNode(value));
      });
    } else {
      valueEl.textContent = fullText;
    }

    row.appendChild(valueEl);
    return row;
  }

  // Intrinsic image size from Collection Data or the direct Squarespace JSON.
  function getImageDimensions(source) {
    if (!source || typeof source !== 'object') return null;
    var asset = source.asset || {};
    var candidates = [source.imageDimensions, source.originalSize,
      asset.imageDimensions, asset.originalSize];
    for (var i = 0; i < candidates.length; i++) {
      var value = candidates[i];
      var match = typeof value === 'string'
        ? value.trim().match(/^(\d+)\s*[x×]\s*(\d+)$/i) : null;
      var width = Number(match ? match[1] : value && value.width);
      var height = Number(match ? match[2] : value && value.height);
      if (Number.isSafeInteger(width) && width > 0 &&
          Number.isSafeInteger(height) && height > 0) return { width: width, height: height };
    }
    return null;
  }

  function buildImg(assetUrl, focal, alt, options) {
    options = options || {};

    var base = String(assetUrl || '').split('?')[0];
    if (!base) return null;

    var wrapperClass = options.wrapperClass || 'cb-card__img-wrap';
    var imageClass = options.imageClass || 'cb-card__img';
    var sizes = getImageSizes(options);
    var fallbackWidth = Number(options.fallbackWidth || 750);
    var priority = options.priority === true;

    var wrap = createEl('div', { class: wrapperClass });

    if (options.ratio) {
      wrap.style.setProperty('--cb-card-image-ratio', String(options.ratio));
    }

    var img = createEl('img', {
      class: imageClass,
      src: base + '?format=' + fallbackWidth + 'w',
      srcset: buildSrcset(base, options.widths),
      sizes: sizes,
      alt: alt || '',
      loading: priority ? 'eager' : 'lazy',
      decoding: 'async'
    });

    var dimensions = getImageDimensions(options);
    if (dimensions) {
      img.setAttribute('width', String(dimensions.width));
      img.setAttribute('height', String(dimensions.height));
    }
    img.fetchPriority = priority ? 'high' : 'low';
    img.style.objectPosition = focalPoint(focal);
    wrap.appendChild(img);
    return wrap;
  }

  function buildImgHTML(assetUrl, focal, alt, options) {
    options = options || {};

    var base = String(assetUrl || '').split('?')[0];
    if (!base) return '';

    var imageClass = options.imageClass || options.className || 'cb-card__img';
    var sizes = getImageSizes(options);
    var fallbackWidth = Number(options.fallbackWidth || 750);
    var priority = options.priority === true;
    var fallback = base + '?format=' + fallbackWidth + 'w';
    var dimensions = getImageDimensions(options);
    var dimensionAttrs = dimensions
      ? ' width="' + dimensions.width + '" height="' + dimensions.height + '"' : '';

    return '<img class="' + escapeHTML(imageClass) + '"' + dimensionAttrs +
      ' src="' + escapeHTML(fallback) + '"' +
      ' srcset="' + escapeHTML(buildSrcset(base, options.widths)) + '"' +
      ' sizes="' + escapeHTML(sizes) + '"' +
      ' alt="' + escapeHTML(alt || '') + '"' +
      ' loading="' + (priority ? 'eager' : 'lazy') + '"' +
      ' fetchpriority="' + (priority ? 'high' : 'low') + '"' +
      ' decoding="async"' +
      ' style="object-position:' + escapeHTML(focalPoint(focal)) + '">';
  }

  function buildCategoriesHTML(values, options) {
    options = options || {};

    var cats = (Array.isArray(values) ? values : []).map(cleanHTML).filter(Boolean);
    if (!cats.length) return '';

    var prefix = options.prefix || 'cb-card';
    var separator = options.separator == null ? '' : String(options.separator);
    var wrapClass = classNames(
      cardClass('categories', prefix),
      separator ? cardClass('categories--separated', prefix) : '',
      options.className
    );
    var itemClass = classNames(cardClass('category', prefix), options.itemClassName);
    var separatorClass = classNames(
      cardClass('category-separator', prefix),
      options.separatorClassName
    );

    return '<div class="' + escapeHTML(wrapClass) + '">' + cats.map(function(cat, index) {
      var separatorHTML = separator && index > 0
        ? '<span class="' + escapeHTML(separatorClass) + '" aria-hidden="true">' + escapeHTML(separator) + '</span>'
        : '';

      return separatorHTML + '<span class="' + escapeHTML(classNames(itemClass, categoryModifier(cat, prefix))) + '">' + escapeHTML(cat) + '</span>';
    }).join('') + '</div>';
  }

  function appendProgressiveDOM(items, container, renderItem, options) {
    options = options || {};

    var index = 0;
    var size = Math.max(1, Number(options.batchSize || 8));
    var startIndex = Number(options.startIndex || 0);

    function appendBatch() {
      if (options.isCurrent && !options.isCurrent()) return;
      var frag = document.createDocumentFragment();
      var end = Math.min(index + size, items.length);

      for (; index < end; index++) {
        var node = renderItem(items[index], startIndex + index, index);
        if (node) frag.appendChild(node);
      }

      container.appendChild(frag);

      if (index < items.length) {
        requestAnimationFrame(appendBatch);
      } else if (typeof options.done === 'function') {
        options.done();
      }
    }

    appendBatch();
  }

  function prefixedLightboxClasses(prefix, base) {
    var specific = prefix && prefix !== 'cb' ? prefix + base.slice(2) : '';
    return classNames(base, specific);
  }

  function replaceChildren(node, content) {
    node.innerHTML = '';
    if (!content) return;

    if (typeof content === 'string') {
      node.innerHTML = content;
    } else if (content.nodeType) {
      node.appendChild(content);
    } else if (Array.isArray(content)) {
      content.forEach(function(child) {
        if (child && child.nodeType) node.appendChild(child);
      });
    }
  }

  // Full post bodies are requested only by an explicitly enabled lightbox.
  // Keep the index small and the cache bounded; failed requests remain retryable.
  var lightboxBodyCache = new Map();

  function safeLightboxBody(html) {
    var parsed = new DOMParser().parseFromString(String(html), 'text/html');
    var fragment = document.createDocumentFragment();
    var allowed = /^(P|DIV|SPAN|BR|HR|H[1-6]|UL|OL|LI|BLOCKQUOTE|STRONG|EM|B|I|U|S|SUP|SUB|A)$/;
    function copy(source, target) {
      Array.from(source.childNodes).forEach(function(child) {
        if (child.nodeType === 3) {
          target.appendChild(document.createTextNode(child.textContent));
        } else if (child.nodeType === 1 && allowed.test(child.tagName)) {
          var node = document.createElement(child.tagName.toLowerCase());
          if (child.tagName === 'A') {
            try {
              var href = new URL(child.getAttribute('href') || '', location.href);
              if (/^(https?:|mailto:|tel:)$/.test(href.protocol)) {
                node.href = href.href;
                if (child.getAttribute('target') === '_blank') {
                  node.target = '_blank';
                  node.rel = 'noopener noreferrer';
                }
              }
            } catch (_) {}
          }
          copy(child, node);
          target.appendChild(node);
        }
      });
    }
    copy(parsed.body, fragment);
    return fragment;
  }

  var activeLightboxClose = null;

  function createLightbox(options) {
    options = options || {};

    var prefix = options.prefix || 'cb';
    var closeLabel = options.closeLabel || 'Fermer';
    var ariaLabel = options.ariaLabel || 'Contenu';
    var bodyOpenClass = classNames('cb-lightbox-open', prefix && prefix !== 'cb' ? prefix + '-lightbox-open' : '');
    var baseClassName = classNames(options.className);
    var isOpen = false;
    var dynamicClassName = '';
    var bodyRequest = null;
    var bodyRequestVersion = 0;
    var urlKey = options.urlState && options.urlState.key;
    var urlParameter = options.urlState && options.urlState.parameter;
    var urlPrefix = options.urlState && options.urlState.pathPrefix;
    var shortURL = /^[a-z][a-z0-9_-]*$/i.test(urlParameter || '') &&
      /^\/(?!\/)[^?#]*\/$/.test(urlPrefix || '');
    var urlResolver = null;
    var openedItemUrl = null;
    var actionHref = null;
    var removeBodyAction = false;

    var root = createEl('div', {
      class: classNames(prefixedLightboxClasses(prefix, 'cb-lightbox'), baseClassName),
      'aria-hidden': 'true'
    });

    var backdrop = createEl('button', {
      class: prefixedLightboxClasses(prefix, 'cb-lightbox__backdrop'),
      type: 'button',
      tabIndex: -1,
      'aria-label': closeLabel
    });

    var panel = createEl('div', {
      class: prefixedLightboxClasses(prefix, 'cb-lightbox__panel'),
      role: 'dialog',
      'aria-modal': 'true',
      'aria-label': ariaLabel
    });

    var closeButton = createEl('button', {
      class: prefixedLightboxClasses(prefix, 'cb-lightbox__close'),
      type: 'button',
      'aria-label': closeLabel
    });

    var closeIcon = createEl('span', {
      class: classNames('ui-icon', 'cb-icon', prefix && prefix !== 'cb' ? prefix + '-icon' : ''),
      'aria-hidden': 'true'
    });

    closeIcon.textContent = options.closeIcon || 'close';
    closeButton.appendChild(closeIcon);

    var body = createEl('div', {
      class: prefixedLightboxClasses(prefix, 'cb-lightbox__body')
    });

    var footer = createEl('div', {
      class: prefixedLightboxClasses(prefix, 'cb-lightbox__footer'), hidden: true
    });
    panel.appendChild(closeButton);
    panel.appendChild(body);
    panel.appendChild(footer);
    root.appendChild(backdrop);
    root.appendChild(panel);

    var activeTrigger = null;

    function onKeydown(event) {
      if (event.key === 'Escape') close();
      if (event.key !== 'Tab') return;
      var controls = Array.from(panel.querySelectorAll(
        'a[href],button:not([disabled]),input:not([disabled]),select,textarea,[tabindex="0"]'
      )).filter(function(node) { return !node.hidden && !node.closest('[hidden]'); });
      var first = controls[0] || closeButton;
      var last = controls[controls.length - 1] || closeButton;
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault(); last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault(); first.focus();
      }
    }

    function cancelBodyRequest() {
      bodyRequestVersion += 1;
      if (bodyRequest) bodyRequest.abort();
      bodyRequest = null;
    }

    function loadItemBody(source) {
      if (!source || !source.url) return;
      var slot = createEl('div', {
        class: prefixedLightboxClasses(prefix, 'cb-lightbox__post-body'),
        'aria-busy': 'true'
      });
      var status = createEl('p', {
        class: prefixedLightboxClasses(prefix, 'cb-lightbox__status'),
        role: 'status'
      });
      status.textContent = source.loadingLabel || 'Chargement…';
      slot.appendChild(status);
      (body.querySelector('.cb-lightbox__content') || body).appendChild(slot);
      var version = bodyRequestVersion;
      var url;
      try {
        url = new URL(source.url, location.href);
        if (url.origin !== location.origin || !/^https?:$/.test(url.protocol)) {
          throw new Error('Lightbox post bodies must use a same-origin URL.');
        }
        url.hash = '';
        url.search = '?format=json';
      } catch (_) {
        status.textContent = source.errorLabel || 'Le contenu ne peut pas être chargé.';
        slot.setAttribute('aria-busy', 'false');
        return;
      }
      function ready(html) {
        if (version !== bodyRequestVersion || !isOpen) return;
        replaceChildren(slot, safeLightboxBody(html));
        if (removeBodyAction && actionHref) {
          Array.from(slot.querySelectorAll('a[href]')).forEach(function(link) {
            if (link.href !== actionHref) return;
            var parent = link.parentElement;
            link.remove();
            if (parent && parent.tagName === 'P' && !parent.textContent.trim()) parent.remove();
          });
        }
        slot.setAttribute('aria-busy', 'false');
        // Empty editor wrappers, whitespace and a removed CTA are not a biography.
        if (!slot.textContent.replace(/[\s\u200b\ufeff]/g, '') &&
            !slot.querySelector('img,video,audio,iframe,svg,canvas,table,hr')) slot.remove();
      }
      var cached = lightboxBodyCache.get(url.href);
      if (cached && Date.now() - cached.at < 300000) {
        ready(cached.html);
        return;
      }
      var controller = new AbortController();
      bodyRequest = controller;
      var timeout = setTimeout(function() { controller.abort(); }, 15000);
      fetch(url.href, { signal: controller.signal, credentials: 'same-origin' })
        .then(function(response) {
          if (!response.ok) throw new Error('Post body unavailable');
          return response.json();
        })
        .then(function(data) {
          var html = data && data.item && data.item.body;
          if (typeof html !== 'string') html = '';
          if (version !== bodyRequestVersion) return;
          lightboxBodyCache.delete(url.href);
          lightboxBodyCache.set(url.href, { html: html, at: Date.now() });
          if (lightboxBodyCache.size > 20) {
            lightboxBodyCache.delete(lightboxBodyCache.keys().next().value);
          }
          ready(html);
        })
        .catch(function() {
          if (version !== bodyRequestVersion || !isOpen) return;
          status.textContent = source.errorLabel || 'Le contenu ne peut pas être chargé.';
          var link = createEl('a', {
            class: prefixedLightboxClasses(prefix, 'cb-lightbox__link'),
            href: url.pathname
          });
          link.textContent = source.linkLabel || 'Voir la page';
          slot.appendChild(link);
          slot.setAttribute('aria-busy', 'false');
        })
        .finally(function() {
          clearTimeout(timeout);
          if (bodyRequest === controller) bodyRequest = null;
        });
    }

    function setDynamicClasses(classes) {
      classNames(dynamicClassName).split(/\s+/).forEach(function(cls) {
        if (cls) root.classList.remove(cls);
      });

      dynamicClassName = classNames(classes);

      classNames(dynamicClassName).split(/\s+/).forEach(function(cls) {
        if (cls) root.classList.add(cls);
      });

      var mirroredClasses = classNames(baseClassName, dynamicClassName);

      if (mirroredClasses) {
        root.setAttribute('data-cb-classes', mirroredClasses);
      } else {
        root.removeAttribute('data-cb-classes');
      }
    }

    function renderAction(action) {
      footer.replaceChildren();
      footer.hidden = true;
      actionHref = null;
      removeBodyAction = false;
      if (!action || !action.href) return;
      var url;
      try { url = new URL(action.href, location.href); } catch (_) { return; }
      if (!/^(https?:|tel:|mailto:)$/.test(url.protocol)) return;
      actionHref = url.href;
      removeBodyAction = action.removeBodyLink === true;
      var link = createEl('a', {
        class: prefixedLightboxClasses(prefix, 'cb-lightbox__cta'), href: actionHref
      });
      if (action.newTab) { link.target = '_blank'; link.rel = 'noopener noreferrer'; }
      if (action.icon) {
        var icon = createEl('span', {
          class: classNames('ui-icon', 'cb-icon', prefix + '-icon'), 'aria-hidden': 'true'
        });
        icon.textContent = action.icon;
        link.appendChild(icon);
      }
      var label = createEl('span', {
        class: prefixedLightboxClasses(prefix, 'cb-lightbox__cta-text')
      });
      label.textContent = action.label || 'Voir la page';
      link.appendChild(label);
      footer.appendChild(link);
      footer.hidden = false;
    }

    // Only registered, already loaded items can be opened from a shared URL.
    // Preserve the page's other parameters, hash and history state.
    function readURL(url) {
      if (shortURL) {
        var slug = url.searchParams.get(urlParameter);
        if (slug && /^[^/?#\\]+$/.test(slug) && slug !== '.' && slug !== '..') {
          return urlPrefix + slug;
        }
      }
      return url.searchParams.get('cb-lightbox') === urlKey
        ? url.searchParams.get('cb-item') : null;
    }

    function itemURL(itemUrl) {
      var url = new URL(location.href);
      var slug = shortURL && itemUrl && itemUrl.startsWith(urlPrefix)
        ? itemUrl.slice(urlPrefix.length) : '';
      if (slug && !/[/?#\\]/.test(slug)) {
        url.searchParams.set(urlParameter, slug);
        url.searchParams.delete('cb-lightbox');
        url.searchParams.delete('cb-item');
      } else if (urlKey && itemUrl) {
        url.searchParams.set('cb-lightbox', urlKey);
        url.searchParams.set('cb-item', itemUrl);
      }
      return url;
    }

    function syncURL(resolve) {
      if (!urlKey) return;
      if (typeof resolve === 'function') urlResolver = resolve;
      var itemUrl = readURL(new URL(location.href));
      if (!itemUrl) { close(true); return; }
      if (isOpen && openedItemUrl === itemUrl) return;
      var payload = urlResolver && urlResolver(itemUrl);
      // Repeated contexts on one page let the first matching block own a short URL.
      if (payload && !(shortURL && activeLightboxClose && activeLightboxClose !== close)) {
        open(Object.assign({}, payload, { itemUrl: itemUrl }), true);
      } else close(true);
    }

    function writeURL(itemUrl) {
      if (!urlKey || !itemUrl) return;
      var current = new URL(location.href), url = itemURL(itemUrl);
      if (url.href === current.href) return;
      var existing = history.state && history.state.__cbLightbox;
      var replace = existing && (current.searchParams.has('cb-lightbox') ||
        (shortURL && current.searchParams.has(urlParameter)));
      var state = Object.assign({}, history.state, {
        __cbLightbox: { key: urlKey, itemUrl: itemUrl }
      });
      history[replace ? 'replaceState' : 'pushState'](state, '', url.href);
    }

    function clearURL() {
      if (!urlKey) return;
      var url = new URL(location.href);
      if (readURL(url) !== openedItemUrl) return;
      var owned = history.state && history.state.__cbLightbox;
      if (owned && owned.key === urlKey && owned.itemUrl === openedItemUrl) {
        history.back();
      } else {
        if (shortURL) url.searchParams.delete(urlParameter);
        if (url.searchParams.get('cb-lightbox') === urlKey) {
          url.searchParams.delete('cb-lightbox');
          url.searchParams.delete('cb-item');
        }
        history.replaceState(history.state, '', url.href);
      }
    }

    function onPopState() { syncURL(); }
    if (urlKey) window.addEventListener('popstate', onPopState);

    function open(payload, fromURL) {
      payload = payload || {};
      if (activeLightboxClose && activeLightboxClose !== close) activeLightboxClose(true);
      activeLightboxClose = close;
      cancelBodyRequest();

      if (!root.parentNode) document.body.appendChild(root);
      setDynamicClasses(payload.className);

      if (payload.ariaLabel) panel.setAttribute('aria-label', payload.ariaLabel);
      if (payload.closeLabel) {
        closeButton.setAttribute('aria-label', payload.closeLabel);
        backdrop.setAttribute('aria-label', payload.closeLabel);
      }

      activeTrigger = payload.trigger || null;
      replaceChildren(body, payload.content);
      renderAction(payload.cta);
      openedItemUrl = payload.itemUrl || null;
      if (!fromURL) writeURL(openedItemUrl);
      root.dataset.cbShareUrl = urlKey ? itemURL(openedItemUrl).href :
        new URL(openedItemUrl || location.href, location.href).href;
      root.dataset.cbShareTitle = payload.ariaLabel || ariaLabel;
      panel.scrollTop = 0;
      body.scrollTop = 0;

      root.setAttribute('aria-hidden', 'false');
      addLightboxOpenClasses(true);
      document.addEventListener('keydown', onKeydown);
      isOpen = true;
      loadItemBody(payload.itemBody);
      closeButton.focus();
    }

    function addLightboxOpenClasses(enabled) {
      String(bodyOpenClass || '').split(/\s+/).forEach(function(cls) {
        if (!cls) return;
        document.body.classList.toggle(cls, enabled);
      });

      root.classList.toggle('cb-lightbox--open', enabled);
      if (prefix && prefix !== 'cb') root.classList.toggle(prefix + '-lightbox--open', enabled);
    }

    function close(fromURL) {
      if (!isOpen) return;
      if (fromURL !== true) clearURL();
      cancelBodyRequest();

      root.setAttribute('aria-hidden', 'true');
      addLightboxOpenClasses(false);
      document.removeEventListener('keydown', onKeydown);
      isOpen = false;
      if (activeLightboxClose === close) activeLightboxClose = null;

      if (activeTrigger && typeof activeTrigger.focus === 'function') {
        activeTrigger.focus();
      }
    }

    backdrop.addEventListener('click', close);
    closeButton.addEventListener('click', close);

    return {
      root: root,
      panel: panel,
      body: body,
      closeButton: closeButton,
      open: open,
      close: close,
      syncURL: syncURL,
      destroy: function() {
        close();
        window.removeEventListener('popstate', onPopState);
        root.remove();
      }
    };
  }

  // The CTA follows the card destination. A linked card contains a caption,
  // while an unlinked card contains one real link, never a nested anchor.
  function buildCardCTA(descriptor, options) {
    descriptor = descriptor || {};
    options = options || {};
    var text = String(descriptor.text || '').trim();
    var href = String(options.href || '').trim();
    if (!text || !href || /^(?:javascript|data|vbscript):/i.test(href.replace(/[\u0000-\u0020]/g, ''))) return null;
    var prefix = options.prefix || 'cb-card';
    var linked = options.cardLinked === true;
    var cta = createEl(linked ? 'span' : 'a', {
      class: cardClass('cta', prefix, descriptor.className)
    });
    if (!linked) {
      cta.setAttribute('href', href);
      if (options.newTab) {
        cta.setAttribute('target', '_blank');
        cta.setAttribute('rel', 'noopener noreferrer');
      }
      if (descriptor.ariaLabel) cta.setAttribute('aria-label', descriptor.ariaLabel);
    }
    var label = createEl('span', { class: cardClass('cta-text', prefix) });
    label.textContent = text;
    var icon = descriptor.icon ? createEl('span', {
      class: cardClass('cta-icon', prefix), 'aria-hidden': 'true'
    }) : null;
    if (icon) icon.textContent = String(descriptor.icon);
    if (icon && descriptor.iconPosition !== 'after') cta.appendChild(icon);
    cta.appendChild(label);
    if (icon && descriptor.iconPosition === 'after') cta.appendChild(icon);
    return cta;
  }

  function buildChild(definition, item, options) {
    options = options || {};

    var descriptor = typeof definition === 'string'
      ? { type: definition }
      : (definition || {});

    var type = descriptor.type;
    var prefix = options.prefix || 'cb-card';

    if (type === 'cta') {
      var href = item && (item.sourceUrl || item.fullUrl || item.url);
      return buildCardCTA(descriptor, {
        prefix: prefix, href: href, cardLinked: options.link !== false,
        newTab: options.newTab
      });
    }

    if (type === 'image') {
      return buildImg(getImageBase(item), item.mediaFocalPoint, item.title, {
        imageDimensions: getImageDimensions(item),
        wrapperClass: cardClass('img-wrap', prefix, descriptor.className),
        imageClass: cardClass('img', prefix, descriptor.imageClassName),
        sizes: descriptor.sizes || options.imageSizes,
        widths: descriptor.widths || descriptor.srcsetWidths || options.srcsetWidths,
        imagePreset: descriptor.imagePreset || options.imagePreset,
        ratio: descriptor.ratio || descriptor.imageRatio || options.imageRatio,
        priority: descriptor.priority || options.priorityImage === true
      });
    }

    if (type === 'title') {
      var title = item && item.title;
      if (!title) return null;
      return buildTextElement(title, {
        prefix: prefix,
        role: 'title',
        tag: descriptor.tag || 'h3',
        className: descriptor.className,
        attrs: descriptor.attrs
      });
    }

    if (type === 'excerpt') {
      var excerpt = item && item.excerpt;
      if (!excerpt) return null;
      var richExcerpt = descriptor.richHTML === true || descriptor.htmlMode === 'rich' || descriptor.excerptMode === 'rich';
      var rawExcerpt = descriptor.html != null
        ? descriptor.html
        : (item.excerptRaw || item.excerptHTML || (item.rawItem && item.rawItem.excerpt) || excerpt);

      return buildTextElement(descriptor.max ? truncate(excerpt, descriptor.max, { preserveLineBreaks: true }) : excerpt, {
        prefix: prefix,
        role: 'excerpt',
        tag: descriptor.tag || 'div',
        className: descriptor.className,
        preserveLineBreaks: richExcerpt !== true,
        richHTML: richExcerpt,
        html: rawExcerpt,
        lineTag: descriptor.lineTag || 'span',
        lineClassName: descriptor.lineClassName
      });
    }

    if (type === 'location') {
      var loc = item && item.location;
      if (!loc) return null;
      return buildTextElement(loc, {
        prefix: prefix,
        role: 'location',
        tag: descriptor.tag || 'p',
        className: descriptor.className
      });
    }

    if (type === 'categories') {
      return buildCategories(item, {
        prefix: prefix,
        className: descriptor.className,
        itemClassName: descriptor.itemClassName,
        separator: descriptor.separator,
        separatorClassName: descriptor.separatorClassName
      });
    }

    if (type === 'tagPrefix') {
      return buildTagField(item, descriptor, { prefix: prefix });
    }

    return null;
  }

  function buildCard(item, options) {
    options = options || {};

    var prefix = options.prefix || 'cb-card';
    var href = item && (item.sourceUrl || item.fullUrl || item.url);
    var tag = href && options.link !== false ? 'a' : 'article';
    var card = createEl(tag, { class: cardClass(null, prefix, options.className) });

    if (href && options.link !== false) {
      card.href = href;
      if (options.newTab) {
        card.target = '_blank';
        card.rel = 'noopener noreferrer';
      }
    }

    if (item && item.id) card.setAttribute('data-item-id', item.id);

    var children = Array.isArray(options.children) && options.children.length
      ? options.children
      : ['image', 'title', 'excerpt'];

    children.forEach(function(child) {
      var node = buildChild(child, item, options);
      if (node) card.appendChild(node);
    });

    return card;
  }

  var dataApi = {
    version: VERSION,
    get: get,
    getState: getState,
    getCurrentPage: getCurrentPage,
    getCurrentPageState: getCurrentPageState,
    isDevMode: isDevMode,
    idlePreload: idlePreload,
    clear: clear,
    stats: stats
  };

  // Optional modules stay in their own files. This bridge owns only lifecycle
  // and naming; it never loads scripts, fetches items or builds another card set.
  var extensionModules = {
    masonry: 'CollectionBlocksMasonry', slider: 'CollectionBlocksSlider',
    scroller: 'CollectionBlocksScroller', fancybox: 'CollectionBlocksFancybox',
    collapse: 'CollectionBlocksCollapse'
  };
  var extensionInstances = new Map(), extensionLayouts = new WeakMap();
  var extensionObserver = null, extensionFrame = 0, extensionWarnings = new Set();
  function extensionWarning(message) {
    if (extensionWarnings.has(message)) return;
    extensionWarnings.add(message);
    if (window.console) window.console.warn('[Collection Blocks extensions] ' + message);
  }
  function extensionPrefix(scope, explicit) {
    if (/^(qb|rb|lb|locb|bnb|glb)$/.test(explicit || '')) return explicit;
    var selector = '[data-qb-key], [data-rb-key], [data-lb-key], .qb-block, ' +
      '.rb-block, .lb-block, .qb-grid, .rb-grid, .lb-grid';
    var owner = scope && scope.closest && scope.closest(selector);
    // Squarespace code-block targets may wrap a single generated block.
    // Do not infer an owner for a container gathering independent blocks.
    if (!owner && scope && scope.querySelectorAll) {
      var nested = Array.from(scope.querySelectorAll(selector));
      var first = nested[0];
      if (first && nested.every(function (node) { return first.contains(node); })) {
        owner = first;
      }
    }
    if (!owner) return '';
    return ['qb', 'rb', 'lb'].find(function (prefix) {
      return owner.hasAttribute('data-' + prefix + '-key') ||
        owner.classList.contains(prefix + '-block') || owner.classList.contains(prefix + '-grid');
    }) || '';
  }
  function extensionClasses(scope, common, extra, explicit) {
    var prefix = extensionPrefix(scope, explicit);
    var names = String(common || '').split(/\s+/).filter(Boolean);
    return Array.from(new Set(names.concat(prefix ? names.map(function (name) {
      return name.replace(/^cb-/, prefix + '-');
    }) : [], String(extra || '').split(/\s+/).filter(Boolean)))).join(' ');
  }
  function claimExtensionLayout(grid, name) {
    var current = extensionLayouts.get(grid);
    if (current && current !== name) {
      extensionWarning('Cannot combine ' + current + ' and ' + name + ' on one grid.');
      return false;
    }
    extensionLayouts.set(grid, name);
    return true;
  }
  function releaseExtensionLayout(grid, name) {
    if (extensionLayouts.get(grid) === name) extensionLayouts.delete(grid);
  }
  function extensionSnapshot(value) {
    if (Array.isArray(value)) return value.map(extensionSnapshot);
    if (value && Object.getPrototypeOf(value) === Object.prototype) {
      var copy = {};
      Object.keys(value).forEach(function (key) { copy[key] = extensionSnapshot(value[key]); });
      return copy;
    }
    return value;
  }
  function sameExtensionOptions(a, b) {
    if (a === b) return true;
    if (!a || !b || typeof a !== 'object' || typeof b !== 'object') return false;
    if (Object.getPrototypeOf(a) !== Object.getPrototypeOf(b)) return false;
    if (!Array.isArray(a) && Object.getPrototypeOf(a) !== Object.prototype) return false;
    var keys = Object.keys(a);
    return keys.length === Object.keys(b).length && keys.every(function (key) {
      return Object.prototype.hasOwnProperty.call(b, key) && sameExtensionOptions(a[key], b[key]);
    });
  }
  function destroyExtensions(grid) {
    var state = extensionInstances.get(grid);
    if (!state) return;
    Array.from(state.modules.values()).reverse().forEach(function (entry) {
      entry.controller.destroy();
    });
    extensionInstances.delete(grid);
    if (!extensionInstances.size && extensionObserver) {
      extensionObserver.disconnect(); extensionObserver = null;
      cancelAnimationFrame(extensionFrame); extensionFrame = 0;
    }
  }
  function observeExtensionRemoval() {
    if (extensionObserver || typeof MutationObserver === 'undefined') return;
    extensionObserver = new MutationObserver(function () {
      if (extensionFrame) return;
      extensionFrame = requestAnimationFrame(function () {
        extensionFrame = 0;
        extensionInstances.forEach(function (_state, grid) {
          if (!grid.isConnected) destroyExtensions(grid);
        });
      });
    });
    extensionObserver.observe(document.documentElement, { childList: true, subtree: true });
  }
  function syncExtensions(grid, settings, context) {
    if (!grid) return null;
    context = context || {};
    settings = settings && typeof settings === 'object' ? settings : {};
    var names = Object.keys(settings).filter(function (name) { return !!settings[name]; });
    if (!names.length) { destroyExtensions(grid); return null; }
    var layouts = names.filter(function (name) {
      return ['masonry', 'slider', 'scroller'].indexOf(name) >= 0;
    });
    var wanted = new Map();
    names.forEach(function (name) {
      if (!extensionModules[name]) { extensionWarning('Unknown extension: ' + name); return; }
      if (layouts.indexOf(name) >= 0 && (layouts.length > 1 || context.grouped)) {
        extensionWarning('Choose one layout on a flat card grid; skipped ' + name + '.'); return;
      }
      if (name === 'collapse' && (context.paginated || context.grouped ||
          names.indexOf('slider') >= 0 || names.indexOf('scroller') >= 0)) {
        extensionWarning('Collapse requires a complete flat list without Slider/Scroller.'); return;
      }
      if (name === 'fancybox' && context.lightbox) {
        extensionWarning('Disable the built-in lightbox before enabling Fancybox.'); return;
      }
      var options = Object.assign({}, settings[name] === true ? {} : settings[name]);
      options.blockPrefix = extensionPrefix(grid, context.blockPrefix);
      if (name === 'collapse') {
        options = Object.assign({ listSelector: ':scope', itemSelector: '.cb-card' }, options);
      }
      if (name === 'fancybox') {
        options = Object.assign({ itemSelector: '.cb-card',
          selectors: { image: 'img', title: '.cb-card__title',
            category: '.cb-card__categories', excerpt: '.cb-card__excerpt' } }, options);
      }
      wanted.set(name, options);
    });
    var state = extensionInstances.get(grid);
    if (!state) {
      state = { modules: new Map() };
      state.controller = {
        refresh: function () {
          state.modules.forEach(function (entry) {
            entry.controller.refresh({ preservePosition: true });
          });
        },
        update: function (next, nextContext) {
          return syncExtensions(grid, next, nextContext || state.context);
        },
        destroy: function () { destroyExtensions(grid); }
      };
      extensionInstances.set(grid, state);
    }
    state.context = context;
    state.modules.forEach(function (entry, name) {
      if (!wanted.has(name) || !sameExtensionOptions(entry.options, wanted.get(name))) {
        entry.controller.destroy(); state.modules.delete(name);
      }
    });
    wanted.forEach(function (options, name) {
      var existing = state.modules.get(name);
      if (existing) { existing.controller.refresh({ preservePosition: true }); return; }
      var engine = window[extensionModules[name]];
      if (!engine || typeof engine.mount !== 'function') {
        extensionWarning('Load extension-' + name + '.js before the block runtime.'); return;
      }
      var controller = engine.mount(grid, options);
      if (controller) state.modules.set(name, {
        controller: controller, options: extensionSnapshot(options)
      });
    });
    if (!state.modules.size) { destroyExtensions(grid); return null; }
    observeExtensionRemoval();
    return state.controller;
  }
  var extensionsApi = {
    mount: syncExtensions, sync: syncExtensions, destroy: destroyExtensions,
    classes: extensionClasses, prefix: extensionPrefix,
    claimLayout: claimExtensionLayout, releaseLayout: releaseExtensionLayout
  };

  function matchesCats(item, cats) {
    return !cats || !cats.length || (item.categories || []).some(function(c) {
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

  function getConfiguredDateStatus(item, definition, context) {
    var def = definition && typeof definition === 'object' ? definition : {};
    return getDateStatus(item, Object.assign({}, context || {}, {
      prefix: def.prefix || def.tagPrefix || 'Date',
      endOverridePrefix: def.endOverridePrefix
    }));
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
    if (!filter) return true;

    if (isItemExcluded(item, filter)) return false;
    if (Array.isArray(filter.includeIds) &&
        !filter.includeIds.some(function(id) { return String(id) === String(item.id); })) return false;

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

  var PUBLICATION_YEAR_FILTER_KEY = '__publicationYear';

  function getPublicationYear(item, options) {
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

  // Optional pure metadata projection. It never changes the item used by cards.
  function projectFilterItem(item, state, filters) {
    return filters && typeof filters.projectItem === 'function'
      ? filters.projectItem(item, state || {}) || item : item;
  }

  function matchesUIFilters(item, state, filters) {
    state = state || {};
    var searchItem = item;
    item = projectFilterItem(item, state, filters);
    if (state.category && !(item.categories || []).some(function(c) {
      return norm(c) === norm(state.category);
    })) return false;

    var tags = state.tags || {};
    for (var prefix in tags) {
      if (!Object.prototype.hasOwnProperty.call(tags, prefix) || !tags[prefix]) continue;
      if (prefix === PUBLICATION_YEAR_FILTER_KEY && filters && filters.publicationYear) {
        if (getPublicationYear(item, filters.publicationYear) !== tags[prefix]) return false;
        continue;
      }
      var selectedValues = [].concat(tags[prefix]).filter(Boolean);
      if (!selectedValues.length) continue;
      if (!getTagValuesByPrefix(item, prefix).some(function(v) {
        return selectedValues.some(function(selected) {
          if (selected === '*') return true;
          var selectedDatePart = getISODatePart(selected);
          if (selectedDatePart) {
            var valueDatePart = getISODatePart(v);
            if (valueDatePart && valueDatePart === selectedDatePart) return true;
          }

          return norm(v) === norm(selected);
        });
      })) return false;
    }

    if (state.search) {
      var q = norm(state.search);
      var searchText = [searchItem.title, searchItem.excerpt, searchItem.location]
        .concat(searchItem.categories, searchItem.tags).join(' ');
      if (filters && filters.searchMode === 'words') searchText = searchText.replace(/<[^>]*>/g, ' ');
      var haystack = norm(searchText);
      var terms = filters && filters.searchMode === 'words' ? q.split(/\s+/) : [q];
      if (!terms.every(function(term) { return haystack.indexOf(term) !== -1; })) {
        return false;
      }
    }

    return true;
  }

  // Shared grouping keys. A combined group describes one tuple, never an OR filter.
  function groupKeys(item, definition) {
    if (!definition) return [null];
    if (Array.isArray(definition)) {
      return [definition.map(function(part) {
        return groupKeys(item, part)[0] || '\u2014';
      }).join(' · ')];
    }
    if (definition === 'category') return [(item.categories || [])[0] || '\u2014'];
    if (!definition.tagPrefix) return [null];
    var values = getTagValuesByPrefix(item, definition.tagPrefix);
    if (!values.length) return ['\u2014'];
    if (definition.groupByDay) return Array.from(new Set(values.map(function(value) {
      return getISODatePart(value) || value;
    })));
    if (definition.groupByYear) return [(getISODatePart(values[0]) || '').slice(0, 4) || values[0]];
    return [values[0]];
  }
  function orderGroupKeys(keys, order) {
    var explicit = Array.isArray(order) ? order.map(norm) : null;
    if (!explicit && order !== 'alpha') return keys.slice();
    return keys.slice().sort(function(a, b) {
      if (explicit) {
        var ai = explicit.indexOf(norm(a)), bi = explicit.indexOf(norm(b));
        ai = ai < 0 ? explicit.length : ai; bi = bi < 0 ? explicit.length : bi;
        if (ai !== bi) return ai - bi;
      }
      return norm(a).localeCompare(norm(b));
    });
  }
  function groupHeading(options) {
    options = options || {};
    var prefix = options.blockPrefix || 'qb';
    var heading = document.createElement('div');
    heading.className = 'cb-group-heading ' + prefix + '-group-heading';
    heading.setAttribute('role', 'heading');
    heading.setAttribute('aria-level', String(Math.min(6, Math.max(1,
      Number(options.level) || 3))));
    if (options.key != null) heading.dataset.group = String(options.key);
    if (options.layout) heading.classList.add('cb-group-heading--' + options.layout,
      prefix + '-group-heading--' + options.layout);
    if (options.text != null) heading.textContent = options.text;
    return heading;
  }
  var groupingApi = { keys: groupKeys, order: orderGroupKeys, heading: groupHeading };

  // Pure selection: no DOM, network access, pagination or presentation.
  var selectionApi = {
    project: projectFilterItem,
    matches: matchesUIFilters,
    matchesConfigured: matchesConfiguredFilter,
    publicationYear: getPublicationYear,
    filter: function (items, state, filters) {
      return (items || []).filter(function (item) {
        return matchesUIFilters(item, state, filters);
      });
    }
  };

  // Opt-in central venue selection. Never mix coordinates from different sources.
  function resolveLocation(item, options) {
    options = options || {};
    var nativeLocation = item && item.location;
    if (options.source !== 'venue') return nativeLocation || {};
    var central = item && item.venue && item.venue.location;
    var hasAddress = central && ['addressLine1', 'addressLine2'].some(function (key) {
      return String(central[key] || '').trim();
    });
    var hasCoordinates = central &&
      Number.isFinite(central.mapLat) && Number.isFinite(central.mapLng);
    if (hasAddress || hasCoordinates) return central;
    return options.fallback === false ? {} : (nativeLocation || {});
  }

  // A shared address link: central venue identity, or the native coordinates.
  function buildLocatorUrl(path, item, options) {
    if (!path) return '';
    options = options || {};
    var url;
    try { url = new URL(path, window.location.href); } catch (_) { return path; }
    var location = resolveLocation(item, options);
    var central = item && item.venue;
    ['venue', 'item', 'lat', 'lng', 'place'].forEach(function (key) {
      url.searchParams.delete(key);
    });
    if (central && central.key && location === central.location) {
      url.searchParams.set('venue', central.key);
    } else {
      var lat = Number(location.markerLat ?? location.mapLat);
      var lng = Number(location.markerLng ?? location.mapLng);
      if (Number.isFinite(lat) && Number.isFinite(lng) &&
          Math.abs(lat) <= 90 && Math.abs(lng) <= 180 &&
          String(location.markerLat ?? location.mapLat ?? '').trim() !== '' &&
          String(location.markerLng ?? location.mapLng ?? '').trim() !== '') {
        url.searchParams.set('lat', String(lat));
        url.searchParams.set('lng', String(lng));
        url.searchParams.set('place', [location.addressTitle,
          location.addressLine1, location.addressLine2].filter(Boolean).join(' · ')
          || (item && item.title) || '');
      } else if (item && item.id) {
        url.searchParams.set('item', item.id);
      }
    }
    return url.origin === window.location.origin
      ? url.pathname + url.search + url.hash : url.href;
  }

  // Shared interface messages follow the page language, never the visitor's browser.
  function resolveLocale(locale) {
    var context = window.Static && window.Static.SQUARESPACE_CONTEXT;
    var language = locale || document.documentElement.lang ||
      (context && context.website && context.website.language) || 'fr';
    return String(language).toLowerCase().split(/[-_]/)[0];
  }
  function emptyMessage(locale) {
    var messages = { fr: 'Aucun résultat.', en: 'No results.',
      de: 'Keine Ergebnisse.', it: 'Nessun risultato.' };
    return messages[resolveLocale(locale)] || messages.en;
  }
  function overviewPath(url) { return url.pathname.replace(/\/$/, '') || '/'; }
  function rememberOverviewURL(itemAddress) {
    try {
      var overview = new URL(window.location.href);
      var item = new URL(itemAddress, overview);
      if (!/^https?:$/.test(item.protocol) || item.origin !== overview.origin ||
          overviewPath(item) === overviewPath(overview)) return;
      var key = 'cb-overview:' + overviewPath(overview) + ':' + overviewPath(item);
      window.sessionStorage.setItem(key, JSON.stringify({
        url: overview.href, time: Date.now()
      }));
    } catch (_) { /* Storage is optional; the configured overview remains usable. */ }
  }
  function getOverviewURL(address, preserve) {
    try {
      var expected = new URL(address, window.location.href);
      if (!/^https?:$/.test(expected.protocol)) return null;
      if (!preserve || expected.origin !== window.location.origin) return expected.href;
      var key = 'cb-overview:' + overviewPath(expected) + ':' +
        overviewPath(new URL(window.location.href));
      var stored = JSON.parse(window.sessionStorage.getItem(key) || 'null');
      if (stored && Date.now() - stored.time >= 0 &&
          Date.now() - stored.time < 86400000) {
        var url = new URL(stored.url);
        if (url.origin === expected.origin && overviewPath(url) === overviewPath(expected)) {
          return url.href;
        }
      }
      return expected.href;
    } catch (_) {
      try {
        var fallback = new URL(address, window.location.href);
        return /^https?:$/.test(fallback.protocol) ? fallback.href : null;
      } catch (_) { return null; }
    }
  }

  var utilsApi = {
    afterInitialLoad: afterInitialLoad,
    resolveLocale: resolveLocale,
    emptyMessage: emptyMessage,
    rememberOverviewURL: rememberOverviewURL,
    getOverviewURL: getOverviewURL,
    isItemExcluded: isItemExcluded,
    resolveLocation: resolveLocation,
    buildLocatorUrl: buildLocatorUrl,
    norm: norm,
    slugify: slugify,
    cleanHTML: cleanHTML,
    truncate: truncate,
    parseTag: parseTag,
    getTagValuesByPrefix: getTagValuesByPrefix,
    parseISO: parseISO,
    getDateStatus: getDateStatus,
    applyDateStatusClass: applyDateStatusClass,
    formatISOTag: formatISOTag,
    formatISOValues: formatISOValues,
    getISODatePart: getISODatePart,
    focalPoint: focalPoint,
    getImageBase: getImageBase,
    getImageDimensions: getImageDimensions,
    buildSrcset: buildSrcset,
    escapeHTML: escapeHTML,
    sanitizeRichHTML: sanitizeRichHTML,
    classNames: classNames,
    cardClass: cardClass,
    tagFieldModifier: tagFieldModifier,
    categoryModifier: categoryModifier,
    createEl: createEl,
    buildTextElement: buildTextElement,
    buildCategories: buildCategories,
    buildTagField: buildTagField,
    buildImg: buildImg,
    buildImgHTML: buildImgHTML,
    buildCategoriesHTML: buildCategoriesHTML,
    buildCardCTA: buildCardCTA,
    buildChild: buildChild,
    buildCard: buildCard,
    createLightbox: createLightbox,
    appendProgressiveDOM: appendProgressiveDOM
  };

  // Page-level classes describe mounted blocks on every Squarespace page type.
  // No collection fetch: only native item taxonomy and actual component roots.
  var bodyClassOwnership = new Map();
  var bodyClassFrame = 0;
  var presenceKinds = [
    ['qb', '.qb-block', 'data-qb-key'],
    ['rb', '.rb-block', 'data-rb-key'],
    ['lb', '.lb-block', 'data-lb-key'],
    ['mb', '.mb-blocks', 'data-metadata-key'],
    ['locb', '.locb-block', 'data-location-config'],
    ['bnb', '.bnb-block', 'data-cb-key'],
    ['glb', '.glb-block', 'data-cb-key'],
    ['tocb', '.tocb-block', 'data-cb-key']
  ];
  var presenceSelector = presenceKinds.map(function (kind) { return kind[1]; }).join(',');
  var taxonomySelector = '.blog-item-category, .blog-item-tag';
  function bodyToken(value) {
    return String(value || '').toLowerCase().normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9-]+/g, '-')
      .replace(/-+/g, '-').replace(/^-+|-+$/g, '');
  }
  function syncBodyClasses() {
    var body = document.body;
    if (!body) return;
    var desired = new Set();
    presenceKinds.forEach(function (kind) {
      document.querySelectorAll(kind[1]).forEach(function (node) {
        desired.add('has-cb-blocks');
        desired.add('has-' + kind[0] + '-blocks');
        var key = bodyToken(node.getAttribute(kind[2]) || node.getAttribute('data-cb-key'));
        if (key) desired.add('has-' + kind[0] + '-block--' + key);
      });
    });
    if (body.classList.contains('view-item')) {
      document.querySelectorAll(taxonomySelector).forEach(function (node) {
        if (node.closest('.cb-card, .summary-item, .blog-list, nav, footer')) return;
        var value = bodyToken(node.textContent);
        if (value) desired.add((node.matches('.blog-item-category') ? 'category-' : 'tag-') + value);
      });
    }
    bodyClassOwnership.forEach(function (owner, name) {
      if (owner !== body || !desired.has(name)) {
        owner.classList.remove(name);
        bodyClassOwnership.delete(name);
      }
    });
    desired.forEach(function (name) {
      if (!body.classList.contains(name)) {
        body.classList.add(name);
        bodyClassOwnership.set(name, body);
      }
    });
  }
  function scheduleBodyClasses() {
    if (bodyClassFrame) return;
    bodyClassFrame = requestAnimationFrame(function () {
      bodyClassFrame = 0;
      syncBodyClasses();
    });
  }
  function relevantBodyMutation(record) {
    var target = record.target.nodeType === 1 ? record.target : record.target.parentElement;
    if (!target) return false;
    if (record.type === 'attributes') {
      return target === document.body || target.matches(presenceSelector + ',' + taxonomySelector) ||
        /(?:^|\s)(?:(?:qb|rb|lb|locb|bnb|glb|tocb)-block|mb-blocks|blog-item-(?:tag|category))(?:\s|$)/
          .test(record.attributeName === 'class' ? record.oldValue || '' : '');
    }
    if (target.closest(taxonomySelector)) return true;
    return Array.from(record.addedNodes || []).concat(Array.from(record.removedNodes || []))
      .some(function (node) {
        return node.nodeType === 1 && (node.matches(presenceSelector + ',' + taxonomySelector) ||
          node.querySelector(presenceSelector + ',' + taxonomySelector));
      });
  }
  if (typeof document !== 'undefined') {
    syncBodyClasses();
    document.addEventListener('DOMContentLoaded', syncBodyClasses);
    document.addEventListener('mercury:load', scheduleBodyClasses);
    window.addEventListener('page:loaded', scheduleBodyClasses);
    window.addEventListener('pageshow', scheduleBodyClasses);
    if (typeof MutationObserver !== 'undefined' && document.documentElement) {
      new MutationObserver(function (records) {
        if (records.some(relevantBodyMutation)) scheduleBodyClasses();
      }).observe(document.documentElement, {
        childList: true, subtree: true, characterData: true, attributes: true,
        attributeOldValue: true,
        attributeFilter: ['class', 'data-cb-key', 'data-qb-key', 'data-rb-key',
          'data-lb-key', 'data-metadata-key', 'data-location-config']
      });
    }
  }

  window.CollectionBlocks = {
    body: { refresh: syncBodyClasses },
    extensions: extensionsApi,
    selection: selectionApi,
    grouping: groupingApi,
    isItemExcluded: isItemExcluded,
    version: VERSION,
    data: dataApi,
    utils: utilsApi,
    get: get,
    getState: getState,
    isDevMode: isDevMode,
    idlePreload: idlePreload,
    clear: clear,
    stats: stats,
    norm: norm,
    slugify: slugify,
    cleanHTML: cleanHTML,
    truncate: truncate,
    parseISO: parseISO,
    getDateStatus: getDateStatus,
    applyDateStatusClass: applyDateStatusClass,
    formatISOTag: formatISOTag,
    formatISOValues: formatISOValues,
    getTagValuesByPrefix: getTagValuesByPrefix,
    buildSrcset: buildSrcset,
    escapeHTML: escapeHTML,
    sanitizeRichHTML: sanitizeRichHTML,
    classNames: classNames,
    cardClass: cardClass,
    tagFieldModifier: tagFieldModifier,
    categoryModifier: categoryModifier,
    createEl: createEl,
    buildTextElement: buildTextElement,
    buildCategories: buildCategories,
    buildTagField: buildTagField,
    buildImg: buildImg,
    buildImgHTML: buildImgHTML,
    buildCategoriesHTML: buildCategoriesHTML,
    buildChild: buildChild,
    buildCard: buildCard,
    createLightbox: createLightbox,
    appendProgressiveDOM: appendProgressiveDOM
  };
})();
