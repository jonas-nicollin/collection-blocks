(function() {
    "use strict";
    // ── Rétrocompatibilité ─────────────────────────────────────────────
    const ALL_CONFIGS = Array.isArray(window.RELATED_BLOCK_CONFIGS)
        ? window.RELATED_BLOCK_CONFIGS
        : Array.isArray(window.COLLECTION_RELATED_BLOCK_CONFIGS)
            ? window.COLLECTION_RELATED_BLOCK_CONFIGS
            : [];
    if (!ALL_CONFIGS.length) return;
    // Extraire l'entrée _shared (doit être en première position)
    const SHARED_CONFIG = ALL_CONFIGS[0]?._shared === true ? ALL_CONFIGS[0] : null;
    const CONFIGS = (SHARED_CONFIG ? ALL_CONFIGS.slice(1) : ALL_CONFIGS).map(normalizeConfig);
    if (!CONFIGS.length && !SHARED_CONFIG) return;
    // Mode développement : désactive tous les caches quand _shared.devMode === true
    const DEV_MODE = SHARED_CONFIG?.devMode === true;
    function normalizeCollectionRef(ref) {
        if (!ref) return null;
        if (typeof ref === "string") return {
            path: ref
        };
        if (ref.path) return ref;
        if (ref.url) return {
            ...ref,
            path: ref.url
        };
        return null;
    }
    function normalizeConfig(raw) {
        const cfg = {
            ...(raw || {})
        };
        const source = normalizeCollectionRef(cfg.sourceCollection);
        if (source) cfg.sourceCollection = source;
        if (!cfg.target && cfg.insertion && cfg.insertion.targetSelector) {
            cfg.target = cfg.insertion.targetSelector;
        }
        if (cfg.currentItem) {
            const currentSource = normalizeCollectionRef(cfg.currentItem.sourceCollection);
            if (currentSource) cfg.currentItem = {
                ...cfg.currentItem,
                sourceCollection: currentSource
            };
        }
        if (cfg.openInNewTab !== undefined) {
            cfg.display = {
                ...(cfg.display || {})
            };
            if (cfg.display.openInNewTab === undefined) cfg.display.openInNewTab = cfg.openInNewTab;
        }
        return cfg;
    }
    function addClasses(el, classes) {
        String(classes || "").split(/\s+/).map(s => s.trim()).filter(Boolean).forEach(cls => el.classList.add(cls));
        return el;
    }
    function getCollectionBlocks() {
        return window.CollectionBlocks || null;
    }
    function getCollectionUtils() {
        const cb = getCollectionBlocks();
        return cb && (cb.utils || cb);
    }
    function getCollectionBlocksDataAPI() {
        const cb = getCollectionBlocks();
        if (cb?.data && typeof cb.data.get === "function") return cb.data;
        if (cb && typeof cb.get === "function") return cb;
        return null;
    }
    // ── Constantes ────────────────────────────────────────────────────
    const DEFAULT_JSON_FORMAT_SUFFIX = "?format=json";
    const DEFAULT_SRCSET_WIDTHS = [ 300, 500, 750, 1e3, 1200, 1500, 2e3, 2500 ];
    const IMAGE_SIZE_PRESETS = {
        standard: "(max-width: 768px) 100vw, 50vw",
        wide: "100vw"
    };
    const DEFAULT_IMAGE_SIZES = IMAGE_SIZE_PRESETS.standard;
    const BODY_CLASS_PREFIX = "has-rb-block--";
    // Déduplication des fetches en vol :
    // si deux blocs demandent la même collection simultanément,
    // le second attend la promesse du premier au lieu de relancer un fetch.
    // ── Fuseau horaire Squarespace ────────────────────────────────────
    const SITE_TZ = function() {
        try {
            const ctx = window.Static && window.Static.SQUARESPACE_CONTEXT;
            return ctx && ctx.websiteTimeZone ? ctx.websiteTimeZone : null;
        } catch (_) {
            return null;
        }
    }();
    // ════════════════════════════════════════════════════════════════
    // DATES ISO
    // ════════════════════════════════════════════════════════════════
    /**
   * Parse une chaîne ISO partielle : YYYY-MM-DD, YYYY-MM-DDThh:mm, etc.
   * Retourne { year, month (0-based), day, hour, min, ts } ou null.
   */
    function parseISO(str) {
        const utils = getCollectionUtils();
        if (utils && typeof utils.parseISO === "function") return utils.parseISO(str);

        const s = String(str || "").trim();
        // Ignorer les intervalles ici (gérés dans formatISOTag)
        if (s.indexOf("/") !== -1) return null;
        const m = s.match(/^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2}))?/);
        if (!m) return null;
        const year = parseInt(m[1], 10);
        const month = parseInt(m[2], 10) - 1;
        const day = parseInt(m[3], 10);
        const hour = m[4] != null ? parseInt(m[4], 10) : null;
        const min = m[5] != null ? parseInt(m[5], 10) : null;
        return {
            year: year,
            month: month,
            day: day,
            hour: hour,
            min: min,
            ts: new Date(year, month, day, hour ?? 0, min ?? 0).getTime()
        };
    }
    function capitalize(s) {
        return s ? s.charAt(0).toUpperCase() + s.slice(1) : s;
    }
    /**
   * Formate une valeur de tag ISO en texte lisible.
   * Supporte les intervalles : 2026-09-14/2026-09-22 → '14–22 septembre 2026'
   *
   * @param {string} str         - valeur brute du tag
   * @param {string|object} fmt  - 'datetime'|'date'|'day'|'short'|'numeric'|'time'|objet Intl
   * @param {string} locale      - locale BCP 47 (ex: 'fr-CH')
   */
    function formatISOTag(str, fmt, locale) {
        const utils = getCollectionUtils();
        if (utils && typeof utils.formatISOTag === "function") return utils.formatISOTag(str, fmt, locale);

        const s = String(str || "").trim();
        const loc = locale || document.documentElement.lang || "fr-CH";
        const tzOpt = SITE_TZ ? {
            timeZone: SITE_TZ
        } : {};
        // Intervalle de dates
        if (s.indexOf("/") !== -1) {
            const parts = s.split("/");
            const d1 = parseISO(parts[0]);
            const d2 = parseISO(parts[1]);
            if (d1 && d2) {
                try {
                    const dt1 = new Date(d1.year, d1.month, d1.day);
                    const dt2 = new Date(d2.year, d2.month, d2.day);
                    const sameDay = d1.day === d2.day && d1.month === d2.month && d1.year === d2.year;
                    const formatIncludesTime = !fmt || fmt === "datetime" || fmt === "short-time" || fmt === "time" ||
                        typeof fmt === "object" && (fmt.hour != null || fmt.minute != null);
                    const hasRangeTime = d1.hour !== null || d2.hour !== null;
                    const formatRangeTime = (point, date) => {
                        if (point.hour === null) return "";
                        return date.toLocaleTimeString(loc, Object.assign({
                            hour: "2-digit",
                            minute: "2-digit",
                            hour12: false
                        }, tzOpt));
                    };
                    const formatRangeEndpoint = (point, date) => {
                        const label = date.toLocaleDateString(loc, {
                            day: "numeric",
                            month: "long",
                            year: "numeric"
                        });
                        const time = formatRangeTime(point, date);
                        return time ? `${label}, ${time}` : label;
                    };
                    if (sameDay) {
                        const dateLabel = dt1.toLocaleDateString(loc, {
                            day: "numeric",
                            month: "long",
                            year: "numeric"
                        });
                        if (formatIncludesTime && hasRangeTime) {
                            const startTime = formatRangeTime(d1, new Date(d1.year, d1.month, d1.day, d1.hour ?? 0, d1.min ?? 0));
                            const endTime = formatRangeTime(d2, new Date(d2.year, d2.month, d2.day, d2.hour ?? 0, d2.min ?? 0));
                            const timeLabel = startTime && endTime ? `${startTime}\u2013${endTime}` : startTime || endTime;
                            return fmt === "time" ? timeLabel : dateLabel + (timeLabel ? `, ${timeLabel}` : "");
                        }
                        return dateLabel;
                    }
                    if (formatIncludesTime && hasRangeTime) {
                        return formatRangeEndpoint(d1, new Date(d1.year, d1.month, d1.day, d1.hour ?? 0, d1.min ?? 0)) +
                            "\u2013" +
                            formatRangeEndpoint(d2, new Date(d2.year, d2.month, d2.day, d2.hour ?? 0, d2.min ?? 0));
                    }
                    if (d1.month === d2.month && d1.year === d2.year) {
                        const mth = dt1.toLocaleDateString(loc, {
                            month: "long"
                        });
                        return `${d1.day}\u2013${d2.day}\u00a0${mth}\u00a0${d1.year}`;
                    }
                    if (d1.year !== d2.year) {
                        return dt1.toLocaleDateString(loc, {
                            day: "numeric",
                            month: "long",
                            year: "numeric"
                        }) + "\u2013" + dt2.toLocaleDateString(loc, {
                            day: "numeric",
                            month: "long",
                            year: "numeric"
                        });
                    }
                    return dt1.toLocaleDateString(loc, {
                        day: "numeric",
                        month: "long"
                    }) + "\u2013" + dt2.toLocaleDateString(loc, {
                        day: "numeric",
                        month: "long",
                        year: "numeric"
                    });
                } catch (_) {
                    return s;
                }
            }
            return s;
        }
        const d = parseISO(s);
        if (!d) return s;
        const dt = new Date(d.year, d.month, d.day, d.hour ?? 0, d.min ?? 0);
        try {
            // Objet Intl custom
            if (fmt && typeof fmt === "object") {
                return capitalize(dt.toLocaleDateString(loc, Object.assign({}, tzOpt, fmt)));
            }
            if (fmt === "time") {
                if (d.hour === null) return "";
                return dt.toLocaleTimeString(loc, Object.assign({
                    hour: "2-digit",
                    minute: "2-digit",
                    hour12: false
                }, tzOpt));
            }
            if (fmt === "numeric") {
                return dt.toLocaleDateString(loc, Object.assign({
                    day: "2-digit",
                    month: "2-digit",
                    year: "numeric"
                }, tzOpt));
            }
            if (fmt === "short") {
                return capitalize(dt.toLocaleDateString(loc, Object.assign({
                    weekday: "short",
                    day: "numeric",
                    month: "short"
                }, tzOpt)));
            }
            // 'short-time' → Sam. 19 sept., 15h00 (heure omise si absente du tag)
            if (fmt === "short-time") {
                const shortDay = capitalize(dt.toLocaleDateString(loc, Object.assign({
                    weekday: "short",
                    day: "numeric",
                    month: "short"
                }, tzOpt)));
                if (d.hour !== null) {
                    const timeStr = dt.toLocaleTimeString(loc, Object.assign({
                        hour: "2-digit",
                        minute: "2-digit",
                        hour12: false
                    }, tzOpt));
                    return `${shortDay}, ${timeStr}`;
                }
                return shortDay;
            }
            if (fmt === "day") {
                return capitalize(dt.toLocaleDateString(loc, Object.assign({
                    weekday: "long",
                    day: "numeric",
                    month: "long"
                }, tzOpt)));
            }
            if (fmt === "date") {
                return capitalize(dt.toLocaleDateString(loc, Object.assign({
                    weekday: "long",
                    day: "numeric",
                    month: "long",
                    year: "numeric"
                }, tzOpt)));
            }
            // 'datetime' (défaut) : inclure l'heure si présente
            const dayStr = capitalize(dt.toLocaleDateString(loc, Object.assign({
                weekday: "long",
                day: "numeric",
                month: "long"
            }, tzOpt)));
            if (d.hour !== null) {
                const timeStr = dt.toLocaleTimeString(loc, Object.assign({
                    hour: "2-digit",
                    minute: "2-digit",
                    hour12: false
                }, tzOpt));
                return `${dayStr}, ${timeStr}`;
            }
            return dayStr;
        } catch (_) {
            return s;
        }
    }
    function isoDayKey(parsed) {
        if (!parsed) return "";
        return `${parsed.year}-${String(parsed.month + 1).padStart(2, "0")}-${String(parsed.day).padStart(2, "0")}`;
    }
    function canCompactSameDayTimes(fmt) {
        if (fmt === "time") return false;
        if (fmt === "day" || fmt === "date" || fmt === "short" || fmt === "numeric") return false;
        if (fmt && typeof fmt === "object") return fmt.hour != null || fmt.minute != null;
        return true;
    }
    function formatISOValues(values, fmt, locale, options) {
        const utils = getCollectionUtils();
        if (utils && typeof utils.formatISOValues === "function") {
            return utils.formatISOValues(values, fmt, locale, options);
        }
        const list = Array.isArray(values) ? values : [];
        const compact = !options || options.compactSameDayTimes !== false;
        const shouldCompact = compact && fmt != null && canCompactSameDayTimes(fmt);
        let previousDay = "";
        return list.map(value => {
            if (fmt == null) return cleanText(value);
            const raw = String(value || "").trim();
            const parsed = parseISO(raw);
            const dayKey = isoDayKey(parsed);
            const useTimeOnly = shouldCompact && parsed && parsed.hour !== null && dayKey && dayKey === previousDay;
            const formatted = useTimeOnly
                ? formatISOTag(raw, "time", locale)
                : formatISOTag(raw, fmt, locale);
            previousDay = parsed && dayKey ? dayKey : "";
            return formatted;
        }).filter(Boolean);
    }
    /**
   * Retourne le timestamp de tri à partir d'une valeur de tag ISO.
   * Utilisé pour le tri { type: 'tagPrefix', prefix: 'Date' }.
   */
    function getISOTimestamp(str) {
        const s = String(str || "").trim();
        // Intervalle : on trie par la date de début
        const raw = s.indexOf("/") !== -1 ? s.split("/")[0] : s;
        const d = parseISO(raw);
        return d ? d.ts : Infinity;
    }
    // ════════════════════════════════════════════════════════════════
    // UTILITAIRES TEXTE
    // ════════════════════════════════════════════════════════════════
    function normalize(str) {
        const utils = getCollectionUtils();
        if (utils && typeof utils.norm === "function") return utils.norm(str);
        return String(str || "").replace(/\u00A0/g, " ").trim().toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[\u2010-\u2015]/g, "-").replace(/[\u2019']/g, "'").replace(/&/g, "and").replace(/\s+/g, " ").trim();
    }
    function uniq(arr) {
        return Array.from(new Set(arr));
    }
    function decodeHtmlEntities(str) {
        const txt = document.createElement("textarea");
        txt.innerHTML = String(str || "");
        return txt.value;
    }
    function normalizeTextSpacing(text, preserveBreaks) {
        text = String(text || "").replace(/\u00A0/g, " ").replace(/\r\n?/g, "\n");
        if (preserveBreaks) {
            return text.replace(/[ \t\f\v]+/g, " ").replace(/[ \t]*\n[ \t]*/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
        }
        return text.replace(/\s+/g, " ").trim();
    }
    function cleanText(str, options = {}) {
        const utils = getCollectionUtils();
        if (utils && typeof utils.cleanHTML === "function") return utils.cleanHTML(str, options);
        let html = decodeHtmlEntities(str);
        if (options.preserveLineBreaks) {
            html = html.replace(/<br\s*\/?>/gi, "\n").replace(/<\/(p|div|li|h[1-6]|tr|section|article)>/gi, "\n");
        }
        return normalizeTextSpacing(html.replace(/&nbsp;/gi, " ").replace(/&#160;/gi, " ").replace(/<[^>]+>/g, " "), options.preserveLineBreaks);
    }
    function truncateText(str, maxLength, options = {}) {
        const utils = getCollectionUtils();
        if (utils && typeof utils.truncate === "function") return utils.truncate(str, maxLength, options);
        const text = cleanText(str, options);
        if (!text || text.length <= maxLength) return text;
        const sliced = text.slice(0, maxLength);
        const lastSpace = sliced.lastIndexOf(" ");
        return (lastSpace > 0 ? sliced.slice(0, lastSpace) : sliced).trim() + "…";
    }
    function uniqBy(arr, keyFn) {
        const seen = new Set();
        return arr.filter(item => {
            const key = keyFn(item);
            if (seen.has(key)) return false;
            seen.add(key);
            return true;
        });
    }
    // ════════════════════════════════════════════════════════════════
    // TAGS — PARSING
    // ════════════════════════════════════════════════════════════════
    function getPrefix(tag) {
        const raw = String(tag || "");
        const idx = raw.indexOf(":");
        return idx === -1 ? null : raw.slice(0, idx).trim();
    }
    function getTagValue(tag) {
        const raw = String(tag || "");
        const idx = raw.indexOf(":");
        return idx === -1 ? raw.trim() : raw.slice(idx + 1).trim();
    }
    function slugifyToken(str) {
        const utils = getCollectionUtils();
        if (utils && typeof utils.slugify === "function") return utils.slugify(str);
        return String(str || "").trim().toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
    }
    function buildTagObjects(tags) {
        return (Array.isArray(tags) ? tags : []).map(tag => {
            const prefix = getPrefix(tag);
            const value = getTagValue(tag);
            return {
                raw: cleanText(tag),
                prefix: cleanText(prefix),
                prefixNorm: normalize(prefix),
                value: cleanText(value),
                valueNorm: normalize(value),
                rawNorm: normalize(tag)
            };
        }).filter(t => t.rawNorm);
    }
    function getTagValuesByPrefix(item, prefix) {
        if (!prefix) return [];
        const utils = getCollectionUtils();
        if (utils && typeof utils.getTagValuesByPrefix === "function") {
            return utils.getTagValuesByPrefix(item, prefix);
        }

        const normalizedPrefix = normalize(String(prefix).replace(/:$/, ""));
        return (Array.isArray(item?.tags) ? item.tags : []).map(tag => {
            const raw = String(tag || "");
            const idx = raw.indexOf(":");
            if (idx === -1) return null;
            const tagPrefix = normalize(raw.slice(0, idx));
            const value = cleanText(raw.slice(idx + 1));
            return tagPrefix === normalizedPrefix ? value : null;
        }).filter(Boolean);
    }
    // ════════════════════════════════════════════════════════════════
    // BODY CLASSES
    // ════════════════════════════════════════════════════════════════
    function getBodyRelatedBlockClassName(key) {
        return BODY_CLASS_PREFIX + slugifyToken(key || "rb-block");
    }
    function syncBodyRelatedBlockClasses() {
        if (window.CollectionBlocks?.body) {
            window.CollectionBlocks.body.refresh();
            return;
        }
        if (!document.body) return;
        Array.from(document.body.classList).forEach(cls => {
            if (cls.indexOf(BODY_CLASS_PREFIX) === 0) document.body.classList.remove(cls);
        });
        const blocks = Array.from(document.querySelectorAll(".rb-block[data-rb-key]"));
        if (!blocks.length) {
            document.body.classList.remove("has-rb-blocks");
            return;
        }
        document.body.classList.add("has-rb-blocks");
        blocks.forEach(block => {
            const key = String(block.dataset.rbKey || "").trim();
            if (key) document.body.classList.add(getBodyRelatedBlockClassName(key));
        });
    }
    // ════════════════════════════════════════════════════════════════
    // HELPERS ITEM
    // ════════════════════════════════════════════════════════════════
    function getComparableDisplayIndex(item) {
        const v = Number(item?.displayIndex);
        return Number.isFinite(v) ? v : null;
    }
    function getCurrentPathname() {
        return (location.pathname || "").replace(/\/+$/, "") || "/";
    }
    function getAssetUrl(item) {
        return item?.assetUrl || item?.asset?.url || null;
    }
    function getItemTimestamp(item) {
        return Number(item?.startDate || item?.publishOn || item?.addedOn || item?.updatedOn || 0);
    }
    function getItemExcerpt(item, maxLength) {
        // maxLength: nombre > 0 pour tronquer, 0 ou false pour tout afficher
        const excerptText = cleanText(item?.excerpt || "", { preserveLineBreaks: true });
        if (excerptText) {
            return maxLength ? truncateText(excerptText, maxLength, { preserveLineBreaks: true }) : excerptText;
        }
        const bodyText = cleanText(item?.body || "", { preserveLineBreaks: true });
        if (bodyText) {
            return maxLength ? truncateText(bodyText, maxLength, { preserveLineBreaks: true }) : bodyText;
        }
        return "";
    }
    function getItemLocationText(item) {
        if (item?.location?.addressTitle) return cleanText(item.location.addressTitle);
        if (item?.location?.addressLine1) return cleanText(item.location.addressLine1);
        return "";
    }
    /**
   * Résout la longueur max de l'extrait depuis la config.
   * display.excerptMaxLength :
   *   undefined / absent → 180 (défaut, rétrocompat)
   *   0 / false          → pas de troncature
   *   nombre > 0         → tronquer à ce nombre de caractères
   */
    function getExcerptMaxLength(CFG) {
        const val = CFG?.display?.excerptMaxLength;
        if (val === false || val === 0) return 0;
        if (typeof val === "number" && val > 0) return val;
        return 180; // défaut
    }
    function mapItemForRender(item, CFG) {
        const tagPrefixFields = Array.isArray(CFG?.display?.tagPrefixFields) ? CFG.display.tagPrefixFields : [];
        const tagPrefixValues = tagPrefixFields.map(fieldConfig => {
            const prefix = fieldConfig?.prefix || "";
            const values = getTagValuesByPrefix(item, prefix);
            if (!values.length) return null;
            const limitedValues = fieldConfig?.maxItems ? values.slice(0, Number(fieldConfig.maxItems)) : values;
            return {
                prefix: cleanText(prefix),
                prefixSlug: slugifyToken(String(prefix).replace(/:$/, "")),
                values: limitedValues,
                value: limitedValues.join(fieldConfig?.joinWith || ", "),
                label: cleanText(fieldConfig?.label || "")
            };
        }).filter(Boolean);
        return {
            id: item.id || "",
            selectionSource: item.selectionSource || "",
            title: cleanText(item.title || ""),
            urlId: item.urlId || "",
            fullUrl: item.fullUrl || "",
            sourceUrl: item.sourceUrl || "",
            assetUrl: getAssetUrl(item),
            imageDimensions: getCollectionUtils().getImageDimensions
              ? getCollectionUtils().getImageDimensions(item) : null,
            mediaFocalPoint: item.mediaFocalPoint || null,
            media: Array.isArray(item.media) ? item.media : [],
            categories: Array.isArray(item.categories) ? item.categories.map(c => cleanText(c)).filter(Boolean) : [],
            categoryOrder: item.categoryOrder && typeof item.categoryOrder === "object" ? item.categoryOrder : {},
            sourceType: item.sourceType || "",
            tags: Array.isArray(item.tags) ? item.tags.map(t => cleanText(t)).filter(Boolean) : [],
            excerpt: getItemExcerpt(item, getExcerptMaxLength(CFG)),
            excerptRaw: item.excerpt || item.body || "",
            locationText: getItemLocationText(item),
            // Preserve the historical Related Block collection-sort semantics.
            // Product ordering uses categoryOrder and therefore stays fully opt-in.
            displayIndex: Number(item.displayIndex || 999999),
            starred: item.starred === true,
            publishOn: Number(item.publishOn || 0),
            timestamp: getItemTimestamp(item),
            tagPrefixValues: tagPrefixValues,
            rawItem: item
        };
    }
    function getItemLink(item) {
        return item?.sourceUrl || item?.fullUrl || "";
    }
    function getConfiguredItemLink(item, CFG) {
        const linkConfig = CFG?.display?.link;
        if (!linkConfig || typeof linkConfig !== "object") return getItemLink(item);
        const field = String(linkConfig.field || "").trim();
        const configuredValue = field && item ? item[field] : "";
        if (configuredValue) return configuredValue;
        return linkConfig.fallback === false ? "" : getItemLink(item);
    }
    function itemHasTagValue(item, definition) {
        if (!definition || !definition.prefix) return false;
        const wanted = normalize(definition.value);
        return getTagValuesByPrefix(item, definition.prefix).some(value => normalize(value) === wanted);
    }
    function matchesConfiguredItemFilter(item, filter) {
        if (!filter) return true;
        const utils = getCollectionUtils();
        if (utils && typeof utils.isItemExcluded === "function" && utils.isItemExcluded(item, filter)) return false;
        const categories = Array.isArray(filter.categories) ? filter.categories : [];
        const excludeCategories = Array.isArray(filter.excludeCategories) ? filter.excludeCategories : [];
        const exactTags = Array.isArray(filter.tags) ? filter.tags : Array.isArray(filter.exactTags) ? filter.exactTags : [];
        const excludeExactTags = Array.isArray(filter.excludeTags) ? filter.excludeTags : Array.isArray(filter.excludeExactTags) ? filter.excludeExactTags : [];
        const tagValues = Array.isArray(filter.tagValues) ? filter.tagValues : [];
        const tagValuesAny = Array.isArray(filter.tagValuesAny) ? filter.tagValuesAny : [];
        if (filter.selectionSource && item.selectionSource !== filter.selectionSource) return false;
        if (categories.length && !itemHasAnyCategory(item, categories)) return false;
        if (excludeCategories.length && itemHasAnyCategory(item, excludeCategories)) return false;
        if (exactTags.length && !exactTags.every(tag => itemHasTag(item, tag))) return false;
        if (excludeExactTags.length && excludeExactTags.some(tag => itemHasTag(item, tag))) return false;
        if (tagValues.length && !tagValues.every(definition => itemHasTagValue(item, definition))) return false;
        if (tagValuesAny.length && !tagValuesAny.some(definition => itemHasTagValue(item, definition))) return false;
        return true;
    }
    function getCardVariant(item, CFG) {
        const variants = Array.isArray(CFG?.cardVariants) ? CFG.cardVariants : [];
        return variants.find(variant => variant && matchesConfiguredItemFilter(item, variant.filter)) || null;
    }
    function getCardClassName(config) {
        if (!config) return "";
        if (config.cardClassName) return config.cardClassName;
        if (config.classes && typeof config.classes === "object") {
            return config.classes.card || config.classes.cards || config.classes.item || "";
        }
        return "";
    }
    // ════════════════════════════════════════════════════════════════
    // RÈGLES DE MATCHING
    // ════════════════════════════════════════════════════════════════
    function itemHasCategory(item, cat) {
        return (Array.isArray(item.categories) ? item.categories : []).map(normalize).includes(normalize(cat));
    }
    function itemHasAnyCategory(item, values) {
        return Array.isArray(values) && values.length ? values.some(c => itemHasCategory(item, c)) : false;
    }
    function itemHasTag(item, tagName) {
        return (Array.isArray(item.tags) ? item.tags : []).map(normalize).includes(normalize(tagName));
    }
    function itemHasAnyExactTag(item, values) {
        return Array.isArray(values) && values.length ? values.some(t => itemHasTag(item, t)) : false;
    }
    function getTagObjects(item) {
        return buildTagObjects(item.tags || []);
    }
    function currentItemMatchesCondition(currentItem, condition) {
        if (!condition || typeof condition !== "object") return true;
        const includeCategories = Array.isArray(condition.categories) ? condition.categories : [];
        const excludeCategories = Array.isArray(condition.excludeCategories) ? condition.excludeCategories : [];
        const includeTags = Array.isArray(condition.tags) ? condition.tags : Array.isArray(condition.exactTags) ? condition.exactTags : Array.isArray(condition.includeExactTags) ? condition.includeExactTags : [];
        const excludeTags = Array.isArray(condition.excludeTags) ? condition.excludeTags : Array.isArray(condition.excludeExactTags) ? condition.excludeExactTags : [];
        const includePrefixes = Array.isArray(condition.tagPrefixes) ? condition.tagPrefixes : Array.isArray(condition.prefixes) ? condition.prefixes : [];
        const excludePrefixes = Array.isArray(condition.excludeTagPrefixes) ? condition.excludeTagPrefixes : [];
        if (includeCategories.length && !itemHasAnyCategory(currentItem, includeCategories)) return false;
        if (excludeCategories.length && itemHasAnyCategory(currentItem, excludeCategories)) return false;
        if (includeTags.length && !itemHasAnyExactTag(currentItem, includeTags)) return false;
        if (excludeTags.length && itemHasAnyExactTag(currentItem, excludeTags)) return false;
        if (includePrefixes.length && !includePrefixes.some(prefix => getTagValuesByPrefix(currentItem, prefix).length)) return false;
        if (excludePrefixes.length && excludePrefixes.some(prefix => getTagValuesByPrefix(currentItem, prefix).length)) return false;
        return true;
    }
    function getCurrentTagObjectsByPrefixes(currentItem, prefixes) {
        const prefixSet = new Set((Array.isArray(prefixes) ? prefixes : []).map(normalize));
        return getTagObjects(currentItem).filter(t => prefixSet.has(t.prefixNorm));
    }
    function itemSharesTagPrefix(candidateItem, currentItem, prefixes) {
        const prefixSet = new Set((Array.isArray(prefixes) ? prefixes : []).map(normalize));
        if (!prefixSet.size) return false;
        const currentTags = getTagObjects(currentItem).filter(t => prefixSet.has(t.prefixNorm));
        if (!currentTags.length) return false;
        const currentSet = new Set(currentTags.map(t => t.rawNorm));
        return getTagObjects(candidateItem).some(t => currentSet.has(t.rawNorm));
    }
    function itemSharesCategory(candidateItem, currentItem) {
        const currentCategories = new Set((currentItem.categories || []).map(normalize).filter(Boolean));
        if (!currentCategories.size) return false;
        return (candidateItem.categories || []).some(c => currentCategories.has(normalize(c)));
    }
    function getFieldValues(item, field) {
        const path = String(field || "").trim();
        if (!path) return [];
        const value = path.split(".").reduce((current, key) => current == null ? undefined : current[key], item);
        const values = Array.isArray(value) ? value : value == null ? [] : [ value ];
        return values.flat(Infinity).map(value => cleanText(value)).filter(Boolean);
    }
    function itemFieldsMatch(candidateItem, currentItem, rule) {
        const candidateField = rule?.candidateField || rule?.candidate?.field;
        const currentField = rule?.currentField || rule?.current?.field;
        const candidatePrefix = rule?.candidatePrefix || rule?.candidate?.prefix;
        const currentPrefix = rule?.currentPrefix || rule?.current?.prefix;
        const candidateValues = (candidatePrefix
            ? getTagValuesByPrefix(candidateItem, candidatePrefix)
            : getFieldValues(candidateItem, candidateField)).map(normalize).filter(Boolean);
        const currentValues = new Set((currentPrefix
            ? getTagValuesByPrefix(currentItem, currentPrefix)
            : getFieldValues(currentItem, currentField)).map(normalize).filter(Boolean));
        if (!candidateValues.length || !currentValues.size) return false;
        const mode = String(rule?.mode || "any").toLowerCase();
        if (mode === "all") return candidateValues.every(value => currentValues.has(value));
        return candidateValues.some(value => currentValues.has(value));
    }
    function itemTitleMatchesCurrentTagValue(candidateItem, currentItem, prefixes) {
        const candidateTitleNorm = normalize(candidateItem.title || "");
        if (!candidateTitleNorm) return false;
        return getCurrentTagObjectsByPrefixes(currentItem, prefixes).map(t => t.valueNorm).includes(candidateTitleNorm);
    }
    function findNextCollectionItemOfCategory(items, currentItem, rule) {
        const currentIndex = getComparableDisplayIndex(currentItem);
        if (currentIndex === null) return null;
        const wantedCategories = Array.isArray(rule?.values) ? rule.values : rule?.category ? [ rule.category ] : [];
        const currentUrl = String(currentItem?.fullUrl || "").replace(/\/+$/, "") || "/";
        return (Array.isArray(items) ? items : []).filter(item => {
            if (!item) return false;
            const idx = getComparableDisplayIndex(item);
            if (idx === null || idx <= currentIndex) return false;
            if (String(item?.fullUrl || "").replace(/\/+$/, "") === currentUrl) return false;
            if (wantedCategories.length && !itemHasAnyCategory(item, wantedCategories)) return false;
            return true;
        }).sort((a, b) => getComparableDisplayIndex(a) - getComparableDisplayIndex(b))[0] || null;
    }
    function findNextCollectionItemWithTag(items, currentItem, rule) {
        const currentIndex = getComparableDisplayIndex(currentItem);
        if (currentIndex === null) return null;
        const wantedTags = Array.isArray(rule?.values) ? rule.values.map(normalize) : [];
        const currentUrl = String(currentItem?.fullUrl || "").replace(/\/+$/, "") || "/";
        return (Array.isArray(items) ? items : []).filter(item => {
            if (!item) return false;
            const idx = getComparableDisplayIndex(item);
            if (idx === null || idx <= currentIndex) return false;
            if (String(item?.fullUrl || "").replace(/\/+$/, "") === currentUrl) return false;
            if (wantedTags.length) {
                const itemTags = (Array.isArray(item.tags) ? item.tags : []).map(normalize);
                if (!wantedTags.some(t => itemTags.includes(t))) return false;
            }
            return true;
        }).sort((a, b) => getComparableDisplayIndex(a) - getComparableDisplayIndex(b))[0] || null;
    }
    /**
   * Cherche l'item dont le tag préfixé (ex. 'Numéro') a la valeur entière
   * la plus petite strictement supérieure à celle de l'item courant.
   * Filtre optionnel par catégories (rule.categories) et/ou tags exacts (rule.tags).
   *
   * Config :
   *   { type: 'nextByTagValue', prefix: 'Numéro', categories: ['Exposition'] }
   */
    function findNextByTagValue(items, currentItem, rule) {
        const prefix = String(rule?.prefix || "").replace(/:$/, "");
        if (!prefix) return null;
        const currentValues = getTagValuesByPrefix(currentItem, prefix);
        if (!currentValues.length) return null;
        const currentNum = parseFloat(currentValues[0]);
        if (!isFinite(currentNum)) return null;
        const filterCategories = Array.isArray(rule?.categories) ? rule.categories : [];
        const filterTags = Array.isArray(rule?.tags) ? rule.tags.map(normalize) : [];
        const currentUrl = String(currentItem?.fullUrl || "").replace(/\/+$/, "") || "/";
        let best = null;
        let bestNum = Infinity;
        (Array.isArray(items) ? items : []).forEach(item => {
            if (!item) return;
            if (String(item?.fullUrl || "").replace(/\/+$/, "") === currentUrl) return;
            if (filterCategories.length && !itemHasAnyCategory(item, filterCategories)) return;
            if (filterTags.length) {
                const itemTags = (Array.isArray(item.tags) ? item.tags : []).map(normalize);
                if (!filterTags.some(t => itemTags.includes(t))) return;
            }
            const vals = getTagValuesByPrefix(item, prefix);
            if (!vals.length) return;
            const n = parseFloat(vals[0]);
            if (!isFinite(n)) return;
            if (n > currentNum && n < bestNum) {
                best = item;
                bestNum = n;
            }
        });
        return best;
    }
    function ruleMatchesCandidate(rule, candidateItem, currentItem, context) {
        const type = rule?.type;
        if (type === "sharedCategory") return itemSharesCategory(candidateItem, currentItem);
        if (type === "sharedTagPrefix") return itemSharesTagPrefix(candidateItem, currentItem, rule.prefixes || []);
        if (type === "sharedExactTag") return itemHasAnyExactTag(candidateItem, rule.values || []);
        if (type === "includeCategories") return itemHasAnyCategory(candidateItem, rule.values || []);
        if (type === "excludeCategories") return !itemHasAnyCategory(candidateItem, rule.values || []);
        if (type === "includeExactTags") return itemHasAnyExactTag(candidateItem, rule.values || []);
        if (type === "excludeExactTags") return !itemHasAnyExactTag(candidateItem, rule.values || []);
        if (type === "titleMatchesCurrentTagValue") return itemTitleMatchesCurrentTagValue(candidateItem, currentItem, rule.prefixes || []);
        if (type === "fieldMatch") return itemFieldsMatch(candidateItem, currentItem, rule);
        if (type === "nextCollectionItemOfCategory") {
            const next = findNextCollectionItemOfCategory(context?.allItems || [], currentItem, rule);
            if (!next) return false;
            const cUrl = String(candidateItem?.fullUrl || "").replace(/\/+$/, "") || "/";
            const nUrl = String(next?.fullUrl || "").replace(/\/+$/, "") || "/";
            return cUrl && nUrl && cUrl === nUrl || String(candidateItem?.urlId || "") === String(next?.urlId || "");
        }
        if (type === "nextCollectionItemWithTag") {
            const next = findNextCollectionItemWithTag(context?.allItems || [], currentItem, rule);
            if (!next) return false;
            const cUrl = String(candidateItem?.fullUrl || "").replace(/\/+$/, "") || "/";
            const nUrl = String(next?.fullUrl || "").replace(/\/+$/, "") || "/";
            return cUrl && nUrl && cUrl === nUrl || String(candidateItem?.urlId || "") === String(next?.urlId || "");
        }
        if (type === "nextByTagValue") {
            const next = findNextByTagValue(context?.allItems || [], currentItem, rule);
            if (!next) return false;
            const cUrl = String(candidateItem?.fullUrl || "").replace(/\/+$/, "") || "/";
            const nUrl = String(next?.fullUrl || "").replace(/\/+$/, "") || "/";
            return cUrl && nUrl && cUrl === nUrl || String(candidateItem?.urlId || "") === String(next?.urlId || "");
        }
        return false;
    }
    function evaluateMatchGroups(candidateItem, currentItem, selection, context) {
        const groups = Array.isArray(selection?.match?.groups) ? selection.match.groups : [];
        if (!groups.length) return true;
        return groups.some(group => {
            if (!currentItemMatchesCondition(currentItem, group.whenCurrent || group.currentItem || group.ifCurrent)) return false;
            const rules = Array.isArray(group.rules) ? group.rules : [];
            if (!rules.length) return false;
            const logic = String(group.logic || "or").toLowerCase();
            return logic === "and" ? rules.every(r => ruleMatchesCandidate(r, candidateItem, currentItem, context)) : rules.some(r => ruleMatchesCandidate(r, candidateItem, currentItem, context));
        });
    }
    // ════════════════════════════════════════════════════════════════
    // SCORE
    // ════════════════════════════════════════════════════════════════
    function computeCandidateScore(candidateItem, currentItem, selection) {
        if (!selection?.score?.enabled) return 0;
        const rules = Array.isArray(selection.score.rules) ? selection.score.rules : [];
        let total = 0;
        rules.forEach(rule => {
            const weight = Number(rule.weight || 0);
            if (!weight) return;
            if (rule.type === "sharedCategory" && itemSharesCategory(candidateItem, currentItem)) {
                const cur = new Set((currentItem.categories || []).map(normalize).filter(Boolean));
                (candidateItem.categories || []).forEach(c => {
                    if (cur.has(normalize(c))) total += weight;
                });
            }
            if (rule.type === "sharedTagPrefix") {
                const prefixSet = new Set((Array.isArray(rule.prefixes) ? rule.prefixes : []).map(normalize));
                const curTags = getTagObjects(currentItem).filter(t => prefixSet.has(t.prefixNorm));
                const curSet = new Set(curTags.map(t => t.rawNorm));
                getTagObjects(candidateItem).forEach(t => {
                    if (curSet.has(t.rawNorm)) total += weight;
                });
            }
            if (rule.type === "sharedExactTag") {
                (Array.isArray(rule.values) ? rule.values : []).forEach(v => {
                    if (itemHasTag(candidateItem, v) && itemHasTag(currentItem, v)) total += weight;
                });
            }
            if (rule.type === "titleMatchesCurrentTagValue") {
                if (itemTitleMatchesCurrentTagValue(candidateItem, currentItem, rule.prefixes || [])) total += weight;
            }
        });
        return total;
    }
    // ════════════════════════════════════════════════════════════════
    // CONTRAINTES
    // ════════════════════════════════════════════════════════════════
    function passesConstraints(candidateItem, currentItem, selection) {
        const c = selection?.constraints || {};
        if (c.requirePublished) {
            const state = candidateItem.workflowState;
            if (state !== 1 && state !== "PUBLISHED") return false;
            // 'state-only' : on ignore publishOn (date éditoriale future tolérée)
            if (c.requirePublished !== "state-only") {
                if (candidateItem.publishOn && Number(candidateItem.publishOn) > Date.now()) return false;
            }
        }
        if (c.requireImage && !getAssetUrl(candidateItem)) return false;
        if (c.requireStarred && candidateItem.starred !== true) return false;
        if (c.dateStatus) {
            const definition = Array.isArray(c.dateStatus)
                ? { include: c.dateStatus }
                : typeof c.dateStatus === "object"
                    ? c.dateStatus
                    : { include: [ c.dateStatus ] };
            const utils = getCollectionUtils();
            const status = utils && typeof utils.getDateStatus === "function"
                ? utils.getDateStatus(candidateItem, {
                    prefix: definition.prefix || "Date",
                    endOverridePrefix: definition.endOverridePrefix,
                    timeZone: definition.timeZone
                })
                : null;
            if (!status) {
                if (definition.includeUndated !== true) return false;
            } else {
                const include = Array.isArray(definition.include) ? definition.include.map(normalize) : [];
                const exclude = Array.isArray(definition.exclude) ? definition.exclude.map(normalize) : [];
                const normalizedStatus = normalize(status);
                if (include.length && !include.includes(normalizedStatus)) return false;
                if (exclude.includes(normalizedStatus)) return false;
            }
        }
        if (c.excludeCurrentItem) {
            const curUrl = String(currentItem?.fullUrl || "").replace(/\/+$/, "") || "/";
            const itemUrl = String(candidateItem?.fullUrl || "").replace(/\/+$/, "") || "/";
            if (itemUrl === curUrl) return false;
            const curTitle = normalize(currentItem?.title || "");
            const itemTitle = normalize(candidateItem?.title || "");
            if (curTitle && itemTitle === curTitle) return false;
        }
        return true;
    }
    // ════════════════════════════════════════════════════════════════
    // TRI
    // ════════════════════════════════════════════════════════════════
    function shuffleArray(arr) {
        const clone = arr.slice();
        for (let i = clone.length - 1; i > 0; i--) {
            const j = Math.floor(Math.random() * (i + 1));
            [ clone[i], clone[j] ] = [ clone[j], clone[i] ];
        }
        return clone;
    }
    function getCategoryOrderForCurrentItem(item, currentItem) {
        const orders = item?.categoryOrder;
        const currentTitle = normalize(currentItem?.title || "");
        if (!orders || typeof orders !== "object" || !currentTitle) return Infinity;

        const matchingEntry = Object.entries(orders).find(([category]) => normalize(category) === currentTitle);
        const value = matchingEntry ? Number(matchingEntry[1]) : Infinity;
        return Number.isFinite(value) ? value : Infinity;
    }
    function sortItemsByRules(items, sortRules, currentItem) {
        const list = items.slice();
        const rules = Array.isArray(sortRules) ? sortRules : [];
        if (!rules.length) return list;
        if (rules.some(r => r?.type === "random")) return shuffleArray(list);
        list.sort((a, b) => {
            for (const rule of rules) {
                const type = rule?.type;
                const dir = String(rule?.direction || "asc").toLowerCase() === "desc" ? -1 : 1;
                if (type === "score") {
                    const diff = Number(a._score || 0) - Number(b._score || 0);
                    if (diff !== 0) return diff * dir;
                }
                if (type === "date") {
                    const diff = Number(a.timestamp || 0) - Number(b.timestamp || 0);
                    if (diff !== 0) return diff * dir;
                }
                if (type === "title") {
                    const av = normalize(a.title || "");
                    const bv = normalize(b.title || "");
                    if (av !== bv) return av.localeCompare(bv) * dir;
                }
                if (type === "collection") {
                    const diff = Number(a.displayIndex ?? 999999) - Number(b.displayIndex ?? 999999);
                    if (diff !== 0) return diff * dir;
                }
                if (type === "categoryOrder") {
                    const diff = getCategoryOrderForCurrentItem(a, currentItem) - getCategoryOrderForCurrentItem(b, currentItem);
                    if (diff !== 0 && Number.isFinite(diff)) return diff * dir;
                }
                // Tri par valeur d'un tag prefixé.
                // valueType: 'date' | 'number' | 'text' | 'auto' (défaut).
                // Le mode auto conserve les tris historiques numériques/ISO,
                // puis utilise un tri textuel pour les autres valeurs.
                if (type === "tagPrefix" && rule.prefix) {
                    const prefixNorm = normalize(String(rule.prefix).replace(/:$/, ""));
                    const getTagSortVal = item => {
                        const vals = getTagValuesByPrefix(item, prefixNorm);
                        if (!vals.length) return { missing: true, kind: "text", value: "" };
                        const raw = String(vals[0]).trim();
                        const valueType = normalize(rule.valueType || rule.dataType || "auto");

                        if (valueType === "text" || valueType === "string") {
                            return { missing: false, kind: "text", value: normalize(raw) };
                        }

                        const num = Number(raw);
                        if (valueType === "number" || valueType === "numeric") {
                            return Number.isFinite(num)
                                ? { missing: false, kind: "number", value: num }
                                : { missing: true, kind: "number", value: Infinity };
                        }

                        const timestamp = getISOTimestamp(raw);
                        if (valueType === "date" || valueType === "iso") {
                            return Number.isFinite(timestamp)
                                ? { missing: false, kind: "number", value: timestamp }
                                : { missing: true, kind: "number", value: Infinity };
                        }

                        // Auto : nombre, puis ISO, puis texte.
                        if (Number.isFinite(num) && raw !== "") {
                            return { missing: false, kind: "number", value: num };
                        }
                        if (Number.isFinite(timestamp)) {
                            return { missing: false, kind: "number", value: timestamp };
                        }
                        return { missing: false, kind: "text", value: normalize(raw) };
                    };
                    const av = getTagSortVal(a);
                    const bv = getTagSortVal(b);
                    if (av.missing !== bv.missing) return av.missing ? 1 : -1;
                    if (av.missing && bv.missing) continue;

                    const diff = av.kind === "number" && bv.kind === "number"
                        ? av.value - bv.value
                        : String(av.value).localeCompare(String(bv.value));
                    if (diff !== 0) return diff * dir;
                }
            }
            return 0;
        });
        return list;
    }
    // ════════════════════════════════════════════════════════════════
    // FALLBACK
    // ════════════════════════════════════════════════════════════════
    function applyFallbackFill(selectedItems, allItems, currentItem, selection, CFG) {
        const fallback = selection?.fallback || {};
        const limit = selection?.limit === "all"
            ? Infinity
            : Number(selection?.limit || selectedItems.length || 0);
        if (!fallback.enabled || !fallback.fillToLimit || !limit) {
            return selectedItems.slice(0, limit || selectedItems.length);
        }
        if (selectedItems.length >= limit) return selectedItems.slice(0, limit);
        const usedUrls = new Set(selectedItems.map(i => String(i.fullUrl || "")));
        const constraints = selection?.constraints || {};
        const fallbackSelection = fallback.matchGroups ? {
            match: {
                groups: fallback.matchGroups
            }
        } : null;
        let pool = allItems.filter(item => {
            if (!matchesConfiguredItemFilter(item, CFG.preFilter)) return false;
            if (!passesConstraints(item, currentItem, {
                constraints: constraints
            })) return false;
            if (fallbackSelection && !evaluateMatchGroups(item, currentItem, fallbackSelection, {
                allItems: allItems
            })) return false;
            return true;
        }).map(item => mapItemForRender(item, CFG)).filter(item => {
            const url = String(item.fullUrl || "");
            return url && !usedUrls.has(url);
        });
        pool = uniqBy(pool, i => String(i.fullUrl || i.title || ""));
        pool = sortItemsByRules(pool, fallback.sort || [ {
            type: "random"
        } ], currentItem);
        const result = selectedItems.slice();
        for (const item of pool) {
            if (result.length >= limit) break;
            result.push({
                ...item,
                _score: 0,
                _isFallback: true
            });
        }
        return result.slice(0, limit);
    }
    // ════════════════════════════════════════════════════════════════
    // FETCH
    // ════════════════════════════════════════════════════════════════
    function getCollectionCacheOptions(CFG) {
        // DEV_MODE écrase tout : zéro cache
        if (DEV_MODE) return {
            useMemoryCache: false,
            useSessionCache: false
        };
        // Options de cache depuis _shared si définies, sinon depuis le bloc
        const sharedCache = SHARED_CONFIG?.cache || {};
        const perf = CFG?.performance || {};
        return {
            useMemoryCache: sharedCache.memoryCache ?? perf.memoryCache ?? true,
            useSessionCache: sharedCache.sessionCache ?? perf.sessionCache ?? true,
            ttl: sharedCache.sessionCacheTTL ?? sharedCache.ttl ?? perf.sessionCacheTTL ?? perf.ttl ?? 900
        };
    }
    function buildCollectionRequestOptions(maxPages, cacheOptions, keepFields) {
        const opts = cacheOptions || {};
        const fields = Array.isArray(keepFields) ? keepFields : [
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
            'displayIndex',
            'workflowState',
            'starred',
            'startDate',
            'publishOn',
            'addedOn',
            'updatedOn'
        ];

        return {
            maxPages: maxPages || 1,
            ttl: opts.ttl || 900,
            memoryCache: opts.useMemoryCache !== false,
            sessionCache: opts.useSessionCache === true,
            credentials: 'same-origin',
            keepFields: fields,
            stripFields: []
        };
    }

    async function fetchCollectionStateFromPath(path, maxPages, jsonFormatSuffix, cacheOptions, keepFields) {
        const dataApi = getCollectionBlocksDataAPI();

        if (dataApi && typeof dataApi.get === 'function') {
            const options = buildCollectionRequestOptions(maxPages, cacheOptions, keepFields);

            if (typeof dataApi.getState === 'function') {
                return dataApi.getState(path, options);
            }

            const items = await dataApi.get(path, options);
            return {
                items: items,
                pagesLoaded: Number(maxPages || 1),
                complete: maxPages === 'all',
                fetchError: null,
                hasNext: maxPages !== 'all'
            };
        }

        throw new Error('CollectionBlocks unavailable');
    }

    async function fetchCollectionItemsFromPath(path, maxPages, jsonFormatSuffix, cacheOptions, keepFields) {
        const state = await fetchCollectionStateFromPath(path, maxPages, jsonFormatSuffix, cacheOptions, keepFields);
        return state.items || [];
    }
    async function fetchCollectionState(CFG, maxPages) {
        return fetchCollectionStateFromPath(
            CFG.sourceCollection.path,
            maxPages || CFG.performance?.maxPages || 1,
            CFG.sourceCollection?.jsonFormatSuffix || DEFAULT_JSON_FORMAT_SUFFIX,
            getCollectionCacheOptions(CFG),
            CFG.performance?.keepFields
        );
    }
    async function fetchCurrentItemCollectionState(CFG, maxPages) {
        const path = CFG.currentItem?.sourceCollection?.path || CFG.sourceCollection?.path;
        const suffix = CFG.currentItem?.sourceCollection?.jsonFormatSuffix || CFG.sourceCollection?.jsonFormatSuffix || DEFAULT_JSON_FORMAT_SUFFIX;

        return fetchCollectionStateFromPath(
            path,
            maxPages || CFG.performance?.maxPages || 1,
            suffix,
            getCollectionCacheOptions(CFG),
            CFG.performance?.keepFields
        );
    }
    // ════════════════════════════════════════════════════════════════
    // ITEM COURANT
    // ════════════════════════════════════════════════════════════════
    function findCurrentItem(items, CFG) {
        const pathname = getCurrentPathname();
        const override = CFG.currentItem?.overrideForDev || null;
        if (override?.enabled && (!override.bodyId || document.body.id === override.bodyId)) {
            return {
                id: override.bodyId || null,
                title: cleanText(override.title || document.title || "Draft item"),
                fullUrl: override.fullUrl || pathname,
                urlId: (override.fullUrl || pathname).split("/").filter(Boolean).pop() || "",
                tags: Array.isArray(override.tags) ? override.tags.map(cleanText) : [],
                categories: Array.isArray(override.categories) ? override.categories.map(cleanText) : [],
                assetUrl: override.assetUrl || null,
                mediaFocalPoint: override.mediaFocalPoint || null,
                displayIndex: Number(override.displayIndex || 999999),
                workflowState: 1,
                publishOn: Date.now()
            };
        }
        if (CFG.currentItem?.matchBy === "pathname") {
            return items.find(item => {
                const fullUrl = String(item.fullUrl || "").replace(/\/+$/, "") || "/";
                return fullUrl === pathname;
            }) || null;
        }
        return null;
    }
    // ════════════════════════════════════════════════════════════════
    // CONSTRUCTION DOM — ÉLÉMENTS
    // ════════════════════════════════════════════════════════════════
    function getHeadingText(items, CFG) {
        return items.length === 1 && CFG.headingSingular ? CFG.headingSingular : CFG.heading || "";
    }
    function buildTagPrefixField(item, fieldConfig, overrideDisplayFormat) {
        if (!fieldConfig?.prefix) return null;
        let values = getTagValuesByPrefix(item, fieldConfig.prefix);
        if (!values.length) return null;
        if (fieldConfig.maxItems) values = values.slice(0, Number(fieldConfig.maxItems));
        const el = document.createElement("div");
        el.className = fieldConfig.className || "rb-card__tag-field";
        addClasses(el, "cb-card__tag-field rb-card__tag-field");
        const prefixSlug = slugifyToken(String(fieldConfig.prefix || "").replace(/:$/, ""));
        if (prefixSlug) addClasses(el, `cb-card__tag-field--${prefixSlug} rb-card__tag-field--${prefixSlug}`);
        const label = cleanText(fieldConfig.label || "");
        const joinWith = fieldConfig.joinWith || ", ";
        const displayFormat = overrideDisplayFormat ?? fieldConfig.displayFormat ?? null;
        const locale = fieldConfig.locale || null;
        const utils = getCollectionUtils();
        if (utils && typeof utils.buildTagField === "function") {
            return utils.buildTagField(item, {
                prefix: fieldConfig.prefix,
                values,
                label,
                joinWith,
                displayFormat,
                locale,
                compactSameDayTimes: fieldConfig.compactSameDayTimes,
                className: fieldConfig.className,
                icon: fieldConfig.icon,
                iconType: fieldConfig.iconType,
                iconClassName: "ui-icon cb-card__tag-icon rb-card__tag-icon"
            }, {
                prefix: "rb-card"
            });
        }
        const formattedValues = displayFormat !== null
            ? formatISOValues(values, displayFormat, locale, {
                compactSameDayTimes: fieldConfig.compactSameDayTimes
            })
            : values.filter(Boolean);
        const text = formattedValues.join(joinWith);
        const fullText = label ? label + " " + text : text;
        // Icône optionnelle
        const icon = String(fieldConfig.icon || "").trim();
        if (icon) {
            const iconEl = document.createElement("span");
            iconEl.className = "ui-icon cb-card__tag-icon rb-card__tag-icon";
            iconEl.setAttribute("aria-hidden", "true");
            if (String(fieldConfig.iconType || "text").toLowerCase() === "html") {
                iconEl.innerHTML = icon;
            } else {
                iconEl.textContent = icon;
            }
            el.appendChild(iconEl);
            const textEl = document.createElement("span");
            textEl.className = "cb-card__tag-value rb-card__tag-value";
            textEl.textContent = fullText;
            el.appendChild(textEl);
        } else {
            const textEl = document.createElement("span");
            textEl.className = "cb-card__tag-value rb-card__tag-value";
            textEl.textContent = fullText;
            el.appendChild(textEl);
        }
        return el;
    }
    function buildMetaElement(item) {
        const cats = Array.isArray(item.categories) ? item.categories.filter(Boolean) : [];
        if (!cats.length) return null;
        const utils = getCollectionUtils();
        if (utils && typeof utils.buildCategories === "function") {
            return utils.buildCategories(item, {
                prefix: "rb-card",
                className: "cb-card__categories rb-card__categories"
            });
        }
        const meta = document.createElement("div");
        meta.className = "cb-card__categories rb-card__categories";
        cats.forEach(cat => {
            const span = document.createElement("span");
            const slug = slugifyToken(cat);
            span.className = "cb-card__category rb-card__category" + (slug ? ` cb-card__category--${slug} rb-card__category--${slug}` : "");
            span.textContent = cleanText(cat);
            meta.appendChild(span);
        });
        return meta;
    }
    function buildTitleElement(item) {
        const utils = getCollectionUtils();
        if (utils && typeof utils.buildTextElement === "function") {
            return utils.buildTextElement(item.title || "", {
                prefix: "rb-card",
                role: "title",
                tag: "div",
                allowEmpty: true,
                attrs: {
                    role: "heading",
                    "aria-level": "3"
                }
            });
        }
        const el = document.createElement("div");
        el.className = "cb-card__title rb-card__title";
        el.setAttribute("role", "heading");
        el.setAttribute("aria-level", "3");
        el.textContent = cleanText(item.title || "");
        return el;
    }
    function buildPriceElement(item, descriptor) {
        descriptor = descriptor || {};
        const price = item?.price || item?.rawItem?.price || null;
        const currency = cleanText(price?.currency || descriptor.currency || "").toUpperCase();
        const min = Number(price?.min);
        const max = Number(price?.max);
        if (!currency || !Number.isFinite(min)) return null;
        const locale = descriptor.locale || document.documentElement.lang || "en-CH";
        const options = {
            style: "currency",
            currency,
            currencyDisplay: descriptor.currencyDisplay || "code",
            minimumFractionDigits: descriptor.minimumFractionDigits ?? 2,
            maximumFractionDigits: descriptor.maximumFractionDigits ?? 2
        };
        let format;
        try {
            format = new Intl.NumberFormat(locale, options);
        } catch (_) {
            format = new Intl.NumberFormat("en-CH", options);
        }
        const formattedMin = format.format(min);
        const hasRange = Number.isFinite(max) && max !== min;
        const el = document.createElement(descriptor.tag || "div");
        addClasses(el, "cb-card__price rb-card__price");
        String(descriptor.className || "").split(/\s+/).map(cls => cls.trim()).filter(Boolean).forEach(cls => el.classList.add(cls));
        el.textContent = hasRange
            ? `${formattedMin}${descriptor.rangeSeparator || "–"}${format.format(max)}`
            : formattedMin;
        return el;
    }
    function buildPublishDateElement(item, descriptor) {
        const timestamp = Number(item.publishOn || item.rawItem?.publishOn || 0);
        if (!Number.isFinite(timestamp) || timestamp <= 0) return null;
        const date = new Date(timestamp);
        if (Number.isNaN(date.getTime())) return null;
        descriptor = descriptor || {};
        const locale = descriptor.locale || document.documentElement.lang || "en-GB";
        const displayFormat = descriptor.displayFormat && typeof descriptor.displayFormat === "object"
            ? descriptor.displayFormat
            : { day: "numeric", month: "long", year: "numeric" };
        const el = document.createElement("time");
        el.className = "cb-card__publish-date rb-card__publish-date" + (descriptor.className ? " " + descriptor.className : "");
        el.dateTime = date.toISOString();
        try {
            el.textContent = new Intl.DateTimeFormat(locale, displayFormat).format(date);
        } catch (_) {
            el.textContent = date.toLocaleDateString(locale);
        }
        return el;
    }
    function buildExcerptElement(item, CFG, descriptor) {
        if (!item.excerpt) return null;
        descriptor = descriptor || {};
        const richExcerpt = descriptor.richHTML === true || descriptor.htmlMode === "rich" || descriptor.excerptMode === "rich" || CFG.display?.excerptMode === "rich" || CFG.display?.excerptRichHTML === true;
        const utils = getCollectionUtils();
        if (utils && typeof utils.buildTextElement === "function") {
            return utils.buildTextElement(item.excerpt, {
                prefix: "rb-card",
                role: "excerpt",
                tag: descriptor.tag || "div",
                className: descriptor.className,
                preserveLineBreaks: richExcerpt !== true,
                richHTML: richExcerpt,
                html: item.excerptRaw || item.rawItem?.excerpt || item.excerpt,
                lineTag: descriptor.lineTag || "span",
                lineClassName: descriptor.lineClassName
            });
        }
        const el = document.createElement("div");
        el.className = "cb-card__excerpt rb-card__excerpt" + (descriptor.className ? " " + descriptor.className : "");
        cleanText(item.excerpt, { preserveLineBreaks: true }).split(/\n/).forEach(line => {
            if (!line) return;
            const lineEl = document.createElement(descriptor.lineTag || "span");
            lineEl.className = "cb-card__excerpt-line rb-card__excerpt-line" + (descriptor.lineClassName ? " " + descriptor.lineClassName : "");
            lineEl.textContent = line;
            el.appendChild(lineEl);
        });
        if (!el.hasChildNodes()) el.textContent = cleanText(item.excerpt, { preserveLineBreaks: true });
        return el;
    }
    function buildLocationElement(item) {
        if (!item.locationText) return null;
        const utils = getCollectionUtils();
        if (utils && typeof utils.buildTextElement === "function") {
            return utils.buildTextElement(item.locationText, {
                prefix: "rb-card",
                role: "location",
                tag: "div"
            });
        }
        const el = document.createElement("div");
        el.className = "cb-card__location rb-card__location";
        el.textContent = cleanText(item.locationText);
        return el;
    }
    function buildTagPrefixElements(item, CFG, filterPrefixes, overrideDisplayFormat) {
        let fields = Array.isArray(CFG.display?.tagPrefixFields) ? CFG.display.tagPrefixFields : [];
        if (Array.isArray(filterPrefixes) && filterPrefixes.length) {
            const prefixSet = new Set(filterPrefixes.map(p => normalize(String(p).replace(/:$/, ""))));
            fields = fields.filter(fc => prefixSet.has(normalize(String(fc?.prefix || "").replace(/:$/, ""))));
        }
        return fields.map(fc => buildTagPrefixField(item, fc, overrideDisplayFormat)).filter(Boolean);
    }
    function buildImageElement(item, CFG, asChild) {
        if (!CFG.display?.showImage || !item.assetUrl) return null;
        const utils = getCollectionUtils();
        const base = utils && typeof utils.getImageBase === "function" ? utils.getImageBase(item) : String(item.assetUrl || "").split("?")[0];
        if (!base) return null;
        const srcsetWidths = Array.isArray(CFG.display?.srcsetWidths) ? CFG.display.srcsetWidths : DEFAULT_SRCSET_WIDTHS;
        const cleanWidths = srcsetWidths.filter(w => Number(w) <= 2500);
        const imagePreset = CFG.display?.imagePreset || "standard";
        const imageSizes = CFG.display?.imageSizes || IMAGE_SIZE_PRESETS[imagePreset] || DEFAULT_IMAGE_SIZES;
        const media = document.createElement("div");
        media.className = "cb-card__media rb-card__media";
        const wrap = utils && typeof utils.buildImg === "function"
          ? utils.buildImg(base, item.mediaFocalPoint, cleanText(item.title || ""), {
              imageDimensions: item.imageDimensions,
              wrapperClass: "cb-card__img-wrap rb-card__img-wrap",
              imageClass: "cb-card__img rb-card__img",
              widths: cleanWidths,
              sizes: imageSizes,
              ratio: CFG.display?.imageRatio
            })
          : null;
        if (utils && typeof utils.buildImg === "function") {
            if (asChild) return wrap;
            media.appendChild(wrap);
            return media;
        }
        const fallbackWrap = document.createElement("div");
        fallbackWrap.className = "cb-card__img-wrap rb-card__img-wrap";
        if (CFG.display?.imageRatio) fallbackWrap.style.setProperty("--cb-card-image-ratio", String(CFG.display.imageRatio));
        const img = document.createElement("img");
        img.className = "cb-card__img rb-card__img";
        const fallbackSrc = `${base}?format=750w`;
        img.src = fallbackSrc;
        img.srcset = utils && typeof utils.buildSrcset === "function" ? utils.buildSrcset(base, cleanWidths) : cleanWidths.map(w => `${base}?format=${w}w ${w}w`).join(", ");
        img.sizes = imageSizes;
        img.alt = cleanText(item.title || "");
        img.loading = "lazy";
        img.decoding = "async";
        img.fetchPriority = "low";
        img.style.objectPosition = utils && typeof utils.focalPoint === "function" ? utils.focalPoint(item.mediaFocalPoint) : item.mediaFocalPoint && typeof item.mediaFocalPoint.x === "number" && typeof item.mediaFocalPoint.y === "number" ? `${Math.round(item.mediaFocalPoint.x * 100)}% ${Math.round(item.mediaFocalPoint.y * 100)}%` : "50% 50%";
        fallbackWrap.appendChild(img);
        if (asChild) return fallbackWrap;
        media.appendChild(fallbackWrap);
        return media;
    }
    /**
   * Construit les nœuds DOM pour un type de contenu.
   * Accepte une string ('image', 'title'…) ou un objet descriptor
   * ({ type: 'tagPrefix', prefix: 'Date', displayFormat: 'day' }).
   */
    function buildContentNodesByType(definition, item, CFG, context) {
        const descriptor = typeof definition === "string" ? {
            type: definition
        } : definition || {};
        const type = descriptor.type;
        if (type === "cta") {
            const utils = getCollectionUtils();
            const el = utils?.buildCardCTA?.(descriptor, {
                prefix: "rb-card", href: getConfiguredItemLink(item, CFG),
                cardLinked: CFG.display?.cardLink !== false,
                newTab: CFG.display?.openInNewTab === true || CFG.openInNewTab === true
            });
            return el ? [ el ] : [];
        }
        if (type === "image") {
            const el = buildImageElement(item, CFG, context?.insideMedia === true);
            return el ? [ el ] : [];
        }
        // `categories` is the shared Query/Related Block nomenclature.
        // Keep the historical `meta` alias for existing Related Block configs.
        if ((type === "categories" || type === "meta") && CFG.display?.showCategories) {
            const el = buildMetaElement(item);
            return el ? [ el ] : [];
        }
        if (type === "title" && CFG.display?.showTitle) {
            return [ buildTitleElement(item) ];
        }
        if (type === "price") {
            const el = buildPriceElement(item, descriptor);
            return el ? [ el ] : [];
        }
        if (type === "text" || type === "staticText") {
            const value = descriptor.text != null ? descriptor.text : descriptor.value;
            if (value == null || String(value) === "") return [];
            const allowedTags = new Set([ "span", "p", "div", "small", "strong", "em" ]);
            const requestedTag = String(descriptor.tag || "span").toLowerCase();
            const el = document.createElement(allowedTags.has(requestedTag) ? requestedTag : "span");
            addClasses(el, "cb-card__text rb-card__text");
            String(descriptor.className || "").split(/\s+/).map(cls => cls.trim()).filter(Boolean).forEach(cls => el.classList.add(cls));
            el.textContent = String(value);
            return [ el ];
        }
        if (type === "publishDate" || type === "publicationDate") {
            const el = buildPublishDateElement(item, descriptor);
            return el ? [ el ] : [];
        }
        if (type === "excerpt" && CFG.display?.showExcerpt) {
            const el = buildExcerptElement(item, CFG, descriptor);
            return el ? [ el ] : [];
        }
        if (type === "location" && CFG.display?.showLocation) {
            const el = buildLocationElement(item);
            return el ? [ el ] : [];
        }
        if (type === "tagPrefix") {
            const filterPrefixes = Array.isArray(descriptor.prefixes) ? descriptor.prefixes : descriptor.prefix ? [ descriptor.prefix ] : null;
            // Le descriptor peut surcharger le displayFormat du tagPrefixField
            const overrideFormat = descriptor.displayFormat !== undefined ? descriptor.displayFormat : undefined;
            return buildTagPrefixElements(item, CFG, filterPrefixes, overrideFormat);
        }
        return [];
    }
    function buildGroupedContent(item, CFG, configuredGroups) {
        const groups = Array.isArray(configuredGroups) ? configuredGroups : Array.isArray(CFG.display?.groups) ? CFG.display.groups : [];
        if (!groups.length) return null;
        const fragment = document.createDocumentFragment();
        let hasContent = false;
        groups.forEach(group => {
            const children = Array.isArray(group?.children) ? group.children : [];
            if (!children.length) return;
            const wrapper = document.createElement(group?.tag || "div");
            const role = group?.role || "";
            const roleClasses = role === "media" ? "cb-card__media rb-card__media" : role === "body" ? "cb-card__body rb-card__body" : role === "header" ? "cb-card__header rb-card__header" : role === "meta" ? "cb-card__meta rb-card__meta" : role === "footer" ? "cb-card__footer rb-card__footer" : "cb-card__group rb-card__group";
            addClasses(wrapper, roleClasses);
            String(group?.className || "").split(/\s+/).map(s => s.trim()).filter(Boolean).forEach(cls => wrapper.classList.add(cls));
            if (group?.inline === true) {
                addClasses(wrapper, role === "body" ? "cb-card__body--inline rb-card__body--inline" : "cb-card__group--inline rb-card__group--inline");
            }
            children.forEach(child => {
                buildContentNodesByType(child, item, CFG, { insideMedia: role === "media" }).forEach(node => wrapper.appendChild(node));
            });
            if (wrapper.childNodes.length) {
                fragment.appendChild(wrapper);
                hasContent = true;
            }
        });
        return hasContent ? fragment : null;
    }
    // ════════════════════════════════════════════════════════════════
    // CONSTRUCTION DOM — BLOC
    // ════════════════════════════════════════════════════════════════
    function createLoader() {
        const loader = document.createElement("div");
        loader.className = "cb-loader rb-loader";
        loader.setAttribute("aria-hidden", "true");
        for (let i = 0; i < 3; i++) {
            const dot = document.createElement("span");
            dot.className = "cb-loader__dot rb-loader__dot";
            loader.appendChild(dot);
        }
        return loader;
    }
    function buildHeadingCta(CFG) {
        const cta = CFG.headingCta || {};
        const text = cleanText(cta.text || "");
        const href = String(cta.href || "").trim();
        if (!text || !href) return null;
        const link = document.createElement("a");
        link.className = "cb-heading__cta rb-heading__cta";
        link.href = href;
        if (cta.newTab) {
            link.target = "_blank";
            link.rel = "noopener noreferrer";
        }
        const textEl = document.createElement("span");
        textEl.className = "cb-heading__cta-text rb-heading__cta-text";
        textEl.textContent = text;
        link.appendChild(textEl);
        const icon = String(cta.icon || "");
        if (icon) {
            const iconEl = document.createElement("span");
            iconEl.className = "cb-heading__cta-icon rb-heading__cta-icon";
            if (String(cta.iconType || "text").toLowerCase() === "html") {
                iconEl.innerHTML = icon;
            } else {
                iconEl.textContent = icon;
            }
            link.appendChild(iconEl);
        }
        return link;
    }
    function buildHeadingElement(items, CFG, forceHeading) {
        const headingText = forceHeading ? CFG.heading || CFG.headingSingular || "" : getHeadingText(items, CFG);
        const headingCta = buildHeadingCta(CFG);
        if (!headingText && !headingCta) return null;
        const heading = document.createElement("div");
        heading.className = "cb-heading rb-heading";
        if (headingText) {
            const tag = document.createElement(CFG.headingTag || "h3");
            tag.className = "cb-heading__text rb-heading__text";
            tag.textContent = headingText;
            heading.appendChild(tag);
        }
        if (headingCta) heading.appendChild(headingCta);
        return heading;
    }
    function applyStateClasses(section) {
        const toRemove = [ "cb-block--has-heading", "rb-block--has-heading", "cb-block--has-image", "rb-block--has-image", "cb-block--has-title", "rb-block--has-title", "cb-block--has-meta", "rb-block--has-meta", "cb-block--has-excerpt", "rb-block--has-excerpt", "cb-block--has-location", "rb-block--has-location", "cb-block--has-tag-prefix", "rb-block--has-tag-prefix", "cb-block--has-heading-cta", "rb-block--has-heading-cta", "cb-block--single-item", "rb-block--single-item", "cb-block--multiple-items", "rb-block--multiple-items", "cb-block--empty", "rb-block--empty" ];
        toRemove.forEach(cls => section.classList.remove(cls));
        const checks = [ [ ".rb-heading", "cb-block--has-heading rb-block--has-heading" ], [ ".rb-heading__cta", "cb-block--has-heading-cta rb-block--has-heading-cta" ], [ ".rb-card__media", "cb-block--has-image rb-block--has-image" ], [ ".rb-card__title", "cb-block--has-title rb-block--has-title" ], [ ".rb-card__meta, .rb-card__categories", "cb-block--has-meta rb-block--has-meta" ], [ ".rb-card__excerpt", "cb-block--has-excerpt rb-block--has-excerpt" ], [ ".rb-card__location", "cb-block--has-location rb-block--has-location" ], [ ".rb-card__tag-field", "cb-block--has-tag-prefix rb-block--has-tag-prefix" ], [ ".rb-empty", "cb-block--empty rb-block--empty" ] ];
        checks.forEach(([ sel, cls ]) => {
            if (section.querySelector(sel)) addClasses(section, cls);
        });
        const items = section.querySelectorAll(".rb-card");
        if (items.length === 1) addClasses(section, "cb-block--single-item rb-block--single-item");
        if (items.length > 1) addClasses(section, "cb-block--multiple-items rb-block--multiple-items");
    }
    function getLightboxOptions(CFG) {
        const raw = CFG.lightbox || CFG.display?.lightbox || null;
        if (!raw || raw.enabled !== true) return null;
        return {
            enabled: true,
            showImage: raw.showImage ?? CFG.display?.showImage ?? true,
            showTitle: raw.showTitle ?? CFG.display?.showTitle ?? true,
            showCategories: raw.showCategories ?? CFG.display?.showCategories ?? false,
            showTagPrefixFields: raw.showTagPrefixFields ?? true,
            showExcerpt: raw.showExcerpt ?? CFG.display?.showExcerpt ?? false,
            showLocation: raw.showLocation ?? CFG.display?.showLocation ?? false,
            showLink: raw.showLink ?? true,
            linkLabel: raw.linkLabel || "Voir la page",
            closeLabel: raw.closeLabel || "Fermer",
            itemBody: raw.itemBody === true,
            urlState: raw.urlState === true || (raw.urlState && typeof raw.urlState === 'object')
        ? raw.urlState : false,
            cta: raw.cta || null,
            loadingLabel: raw.loadingLabel,
            errorLabel: raw.errorLabel,
            className: [ CFG.classes?.block || "", raw.className || "" ]
        };
    }
    function getLightboxItemKey(item, index) {
        return [ item.fullUrl || "", item.urlId || "", String(index ?? "") ].join("::");
    }
    function isModifiedNavigation(event) {
        return event.defaultPrevented || event.button && event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey;
    }
    function addLightboxClass(node, classes) {
        if (node) addClasses(node, classes);
        return node;
    }
    function buildLightboxContent(item, CFG, options) {
        const fragment = document.createDocumentFragment();
        const mediaCfg = {
            ...CFG,
            display: {
                ...(CFG.display || {}),
                showImage: options.showImage !== false
            }
        };
        if (options.showImage !== false && item.assetUrl) {
            const media = buildImageElement(item, mediaCfg);
            if (media) {
                addLightboxClass(media, "cb-lightbox__media rb-lightbox__media");
                const img = media.querySelector("img");
                if (img) addLightboxClass(img, "cb-lightbox__img rb-lightbox__img");
                fragment.appendChild(media);
            }
        }
        const content = document.createElement("div");
        content.className = "cb-card__body rb-card__body cb-lightbox__content rb-lightbox__content";
        if (options.showTitle !== false && item.title) {
            content.appendChild(addLightboxClass(buildTitleElement(item), "cb-lightbox__title rb-lightbox__title"));
        }
        if (options.showCategories === true) {
            const meta = buildMetaElement(item);
            if (meta) content.appendChild(addLightboxClass(meta, "cb-lightbox__meta rb-lightbox__meta"));
        }
        if (options.showTagPrefixFields !== false) {
            buildTagPrefixElements(item, CFG).forEach(node => {
                content.appendChild(addLightboxClass(node, "cb-lightbox__tag-field rb-lightbox__tag-field"));
            });
        }
        if (options.showExcerpt === true && item.excerpt) {
            const excerpt = buildExcerptElement(item, {
                ...CFG,
                display: {
                    ...(CFG.display || {}),
                    showExcerpt: true
                }
            }, {
                tag: "div"
            });
            if (excerpt) content.appendChild(addLightboxClass(excerpt, "cb-lightbox__excerpt rb-lightbox__excerpt"));
        }
        if (options.showLocation === true && item.locationText) {
            const location = buildLocationElement(item);
            if (location) content.appendChild(addLightboxClass(location, "cb-lightbox__location rb-lightbox__location"));
        }
        const itemLink = getItemLink(item);
        if (options.showLink !== false && itemLink) {
            const link = document.createElement("a");
            link.className = "cb-lightbox__link rb-lightbox__link";
            link.href = itemLink;
            link.textContent = options.linkLabel;
            if (CFG.display?.openInNewTab === true || CFG.openInNewTab === true) {
                link.target = "_blank";
                link.rel = "noopener noreferrer";
            }
            content.appendChild(link);
        }
        fragment.appendChild(content);
        return fragment;
    }
    function getOrCreateLightbox(section, CFG) {
        if (section.__rbLightbox) return section.__rbLightbox;
        const options = getLightboxOptions(CFG);
        const utils = getCollectionUtils();
        if (!utils || typeof utils.createLightbox !== "function") return null;
        section.__rbLightbox = utils.createLightbox({
            prefix: "rb",
            urlState: options.urlState ? { key: CFG.key, ...(options.urlState === true ? {} : options.urlState) } : null,
            closeLabel: options.closeLabel,
            className: options.className,
            ariaLabel: CFG.heading || CFG.headingSingular || "Related content"
        });
        return section.__rbLightbox;
    }
    function buildLightboxPayload(CFG, item, trigger) {
        const options = getLightboxOptions(CFG);
        if (!options) return;
        return {
            content: buildLightboxContent(item, CFG, options),
            trigger: trigger,
            itemUrl: item.fullUrl,
            cta: options.cta ? { ...options.cta, href: item[options.cta.field || "sourceUrl"] } : null,
            closeLabel: options.closeLabel,
            className: options.className,
            ariaLabel: item.title || CFG.heading || CFG.headingSingular || "Related content",
            itemBody: options.itemBody ? {
                url: item.fullUrl, loadingLabel: options.loadingLabel,
                errorLabel: options.errorLabel, linkLabel: options.linkLabel
            } : null
        };
    }
    function setupLightbox(section, CFG, items, urlItems) {
        const options = getLightboxOptions(CFG);
        if (!options || !section) return;
        section.__rbLightboxItems = new Map();
        items.forEach((item, index) => {
            section.__rbLightboxItems.set(getLightboxItemKey(item, index), item);
        });
        const lightbox = getOrCreateLightbox(section, CFG);
        section.__rbLightboxConfig = CFG;
        if (lightbox && options.urlState && lightbox.syncURL) {
            lightbox.syncURL(url => {
                const item = (urlItems || items).find(item => item.fullUrl === url);
                return item ? buildLightboxPayload(CFG, item,
                    Array.from(section.querySelectorAll('a[href]')).find(a => a.getAttribute('href') === url)) : null;
            });
        }
        if (section.__rbLightboxBound) return;
        section.__rbLightboxBound = true;
        section.addEventListener("click", event => {
            if (isModifiedNavigation(event)) return;
            if (!event.target || typeof event.target.closest !== "function") return;
            const card = event.target.closest(".rb-card[data-rb-lightbox-key]");
            if (!card || !section.contains(card)) return;
            const item = section.__rbLightboxItems?.get(card.dataset.rbLightboxKey);
            if (!item) return;
            event.preventDefault();
            const lightbox = getOrCreateLightbox(section, section.__rbLightboxConfig);
            if (lightbox) lightbox.open(buildLightboxPayload(section.__rbLightboxConfig, item, card));
        });
    }
    function buildCard(item, CFG, extraClasses, currentItem, index) {
        const itemLink = getConfiguredItemLink(item, CFG);
        const linkEnabled = CFG.display?.cardLink !== false && !!itemLink;
        const card = document.createElement(linkEnabled ? "a" : "div");
        card.className = "cb-card rb-card";
        const variant = getCardVariant(item, CFG);
        [ getCardClassName(CFG), getCardClassName(variant) ].filter(Boolean).join(" ").split(/\s+/).map(s => s.trim()).filter(Boolean).forEach(cls => card.classList.add(cls));
        const dateUtils = getCollectionUtils();
        if (dateUtils && typeof dateUtils.applyDateStatusClass === "function") {
            const dateStatus = CFG.selection?.constraints?.dateStatus;
            const dateStatusOptions = dateStatus && typeof dateStatus === "object" && !Array.isArray(dateStatus)
                ? {
                    prefix: dateStatus.prefix || "Date",
                    endOverridePrefix: dateStatus.endOverridePrefix,
                    timeZone: dateStatus.timeZone
                }
                : undefined;
            dateUtils.applyDateStatusClass(card, item, dateStatusOptions);
        }
        if (linkEnabled) card.href = itemLink;
        if (item.id) card.dataset.itemId = String(item.id);
        if (item.selectionSource) card.dataset.selectionSource = item.selectionSource;
        if (Array.isArray(item.media) && item.media.length) {
            card.dataset.cbMedia = JSON.stringify(item.media.map(media => ({
                assetUrl: media?.assetUrl || null,
                mediaFocalPoint: media?.mediaFocalPoint || null,
                title: media?.title || media?.filename || ""
            })).filter(media => media.assetUrl));
        }
        if (getLightboxOptions(CFG)) {
            card.dataset.rbLightboxKey = getLightboxItemKey(item, index);
            card.setAttribute("aria-haspopup", "dialog");
        }
        if (linkEnabled && (CFG.display?.openInNewTab === true || CFG.openInNewTab === true)) {
            card.target = "_blank";
            card.rel = "noopener noreferrer";
        }
        // Marquer l'item courant (ex: pour la bande parcours avec excludeCurrentItem: false)
        if (currentItem) {
            const curUrl = String(currentItem.fullUrl || "").replace(/\/+$/, "") || "/";
            const itemUrl = String(item.fullUrl || "").replace(/\/+$/, "") || "/";
            if (itemUrl && curUrl && itemUrl === curUrl) {
                card.dataset.current = "true";
                card.setAttribute("aria-current", "page");
                addClasses(card, "cb-card--current rb-card--current");
            }
        }
        const configuredGroups = variant && Object.prototype.hasOwnProperty.call(variant, "groups")
            ? variant.groups
            : CFG.display?.groups;
        if (Array.isArray(configuredGroups) && configuredGroups.length) {
            const groupedContent = buildGroupedContent(item, CFG, configuredGroups);
            if (groupedContent) card.appendChild(groupedContent);
            return card;
        }
        if (CFG.display?.showImage && item.assetUrl) {
            const media = buildImageElement(item, CFG);
            if (media) card.appendChild(media);
        }
        const content = document.createElement("div");
        content.className = "cb-card__body rb-card__body";
        const order = Array.isArray(CFG.display?.order) ? CFG.display.order : [ "meta", "title", "excerpt", "location" ];
        order.forEach(type => {
            buildContentNodesByType(type, item, CFG).forEach(node => {
                if (node.classList?.contains("rb-card__media")) return;
                content.appendChild(node);
            });
        });
        card.appendChild(content);
        return card;
    }
    /**
   * Attribue un id unique à la section du bloc.
   * Par défaut : le key de la config (ex. "related-events").
   * Si un élément avec cet id existe déjà dans le DOM,
   * on suffixe : "related-events-2", "-3", etc.
   */
    function assignBlockId(key) {
        const base = slugifyToken(key || "rb-block");
        if (!document.getElementById(base)) return base;
        let n = 2;
        while (document.getElementById(base + "-" + n)) n++;
        return base + "-" + n;
    }
    function buildBlockShell(CFG) {
        const section = document.createElement("section");
        section.className = "cb-block rb-block cb-block--loading rb-block--loading";
        section.dataset.cbKey = CFG.key;
        section.dataset.rbKey = CFG.key;
        section.id = assignBlockId(CFG.key);
        const blockClasses = String(CFG.classes?.block || "").trim();
        if (blockClasses) section.dataset.cbClasses = blockClasses;
        blockClasses.split(/\s+/).map(s => s.trim()).filter(Boolean).forEach(cls => section.classList.add(cls));
        const inner = document.createElement("div");
        inner.className = "cb-block__inner rb-block__inner";
        if (!CFG.loading?.hideLoader) inner.appendChild(createLoader());
        section.appendChild(inner);
        applyStateClasses(section);
        return section;
    }
    /**
   * Construit le <div class="rb-grid"> avec :
   *   - data-count="N"
   *   - rb-grid--single  (N === 1)
   *   - rb-grid--multiple (N > 1)
   */
    function buildList(items, CFG, currentItem) {
        const list = document.createElement("div");
        const count = items.length;
        list.className = "cb-grid rb-grid cb-grid--grid rb-grid--grid";
        list.dataset.count = count;
        if (count === 1) addClasses(list, "cb-grid--single rb-grid--single");
        if (count > 1) addClasses(list, "cb-grid--multiple rb-grid--multiple");
        const extraClasses = String(CFG.classes?.block || "").split(/\s+/).map(s => s.trim()).filter(Boolean);
        items.forEach((item, index) => list.appendChild(buildCard(item, CFG, extraClasses, currentItem, index)));
        return list;
    }
    function replaceBlockContent(section, items, CFG, currentItem) {
        const inner = section.querySelector(".rb-block__inner");
        if (!inner) return;
        const extensions = getCollectionBlocks()?.extensions;
        if (extensions) inner.querySelectorAll('.rb-grid').forEach(grid => extensions.destroy(grid));
        inner.innerHTML = "";
        const heading = buildHeadingElement(items, CFG, false);
        if (heading) inner.appendChild(heading);
        const rawPagination = CFG.pagination || {};
        const paginationMode = String(rawPagination.mode || "none").toLowerCase();
        const pageSize = Math.max(1, Number(rawPagination.perPage || items.length || 1));
        const loadMoreLabel = cleanText(rawPagination.loadMoreLabel || "View more");
        const endLabel = rawPagination.endLabel === false ? "" : cleanText(rawPagination.endLabel || "");
        const footer = document.createElement("div");
        footer.className = "cb-footer rb-footer";
        let page = 1;
        let list = null;
        let infiniteObserver = null;

        inner.appendChild(footer);

        function renderPage() {
            if (infiniteObserver) {
                infiniteObserver.disconnect();
                infiniteObserver = null;
            }

            const visibleItems = paginationMode === "none"
                ? items
                : items.slice(0, page * pageSize);
            if (list) {
                const renderedCount = Array.from(list.children).filter(card => card.classList.contains("rb-card")).length;
                const extraClasses = String(CFG.classes?.block || "").split(/\s+/).map(s => s.trim()).filter(Boolean);
                visibleItems.slice(renderedCount).forEach((item, offset) => {
                    list.appendChild(buildCard(item, CFG, extraClasses, currentItem, renderedCount + offset));
                });
                list.dataset.count = visibleItems.length;
                list.classList.toggle("cb-grid--single", visibleItems.length === 1);
                list.classList.toggle("rb-grid--single", visibleItems.length === 1);
                list.classList.toggle("cb-grid--multiple", visibleItems.length > 1);
                list.classList.toggle("rb-grid--multiple", visibleItems.length > 1);
            } else {
                const nextList = buildList(visibleItems, CFG, currentItem);
                inner.insertBefore(nextList, footer);
                list = nextList;
            }
            footer.innerHTML = "";

            const hasMore = visibleItems.length < items.length;
            if (hasMore && paginationMode === "load-more") {
                const button = document.createElement("button");
                button.type = "button";
                button.className = "cb-load-more rb-load-more";
                button.textContent = loadMoreLabel;
                button.addEventListener("click", () => {
                    page += 1;
                    renderPage();
                });
                footer.appendChild(button);
            } else if (hasMore && paginationMode === "infinite") {
                const sentinel = document.createElement("div");
                sentinel.className = "cb-sentinel rb-sentinel";
                sentinel.setAttribute("aria-hidden", "true");
                footer.appendChild(sentinel);
                if ("IntersectionObserver" in window) {
                    infiniteObserver = new IntersectionObserver(entries => {
                        if (!entries.some(entry => entry.isIntersecting)) return;
                        page += 1;
                        renderPage();
                    }, { rootMargin: "400px 0px" });
                    infiniteObserver.observe(sentinel);
                } else {
                    page += 1;
                    renderPage();
                    return;
                }
            } else if (!hasMore && endLabel) {
                const label = document.createElement("div");
                label.className = "cb-end-label rb-end-label";
                label.textContent = endLabel;
                footer.appendChild(label);
            }

            if (extensions) extensions.sync(list, CFG.extensions, {
                blockPrefix: 'rb', paginated: paginationMode !== 'none',
                lightbox: !!getLightboxOptions(CFG)
            });
            setupLightbox(section, CFG, visibleItems, items);
            applyStateClasses(section);
        }

        renderPage();
        section.dispatchEvent(new CustomEvent('cb:related-render', { bubbles: true,
            detail: { key: CFG.key, items: items.map(item => item.rawItem || item) }
        }));
        section.classList.remove("cb-block--loading", "rb-block--loading");
        section.classList.add("cb-block--ready", "rb-block--ready");
        applyStateClasses(section);
    }
    function replaceBlockWithEmptyState(section, CFG) {
        const inner = section.querySelector(".rb-block__inner");
        if (!inner) return;
        const extensions = getCollectionBlocks()?.extensions;
        if (extensions) inner.querySelectorAll('.rb-grid').forEach(grid => extensions.destroy(grid));
        inner.innerHTML = "";
        const heading = buildHeadingElement([], CFG, true);
        if (heading) inner.appendChild(heading);
        const automatic = CFG.emptyState?.message === true;
        const utils = getCollectionBlocks()?.utils;
        const message = automatic ? (utils?.emptyMessage
            ? utils.emptyMessage(CFG.locale) : 'Aucun résultat.')
            : cleanText(CFG.emptyState?.message || "");
        if (message) {
            const empty = document.createElement("div");
            empty.className = "cb-empty rb-empty";
            empty.textContent = message;
            inner.appendChild(empty);
        }
        section.classList.remove("cb-block--loading", "rb-block--loading");
        section.classList.add("cb-block--ready", "rb-block--ready", "cb-block--empty", "rb-block--empty");
        applyStateClasses(section);
    }
    function buildBlock(items, CFG, currentItem) {
        const section = document.createElement("section");
        section.className = "cb-block rb-block cb-block--ready rb-block--ready";
        section.dataset.cbKey = CFG.key;
        section.dataset.rbKey = CFG.key;
        section.id = assignBlockId(CFG.key);
        const blockClasses = String(CFG.classes?.block || "").trim();
        if (blockClasses) section.dataset.cbClasses = blockClasses;
        blockClasses.split(/\s+/).map(s => s.trim()).filter(Boolean).forEach(cls => section.classList.add(cls));
        const inner = document.createElement("div");
        inner.className = "cb-block__inner rb-block__inner";
        const heading = buildHeadingElement(items, CFG, false);
        if (heading) inner.appendChild(heading);
        inner.appendChild(buildList(items, CFG, currentItem));
        section.appendChild(inner);
        setupLightbox(section, CFG, items);
        applyStateClasses(section);
        return section;
    }
    // ════════════════════════════════════════════════════════════════
    // RUNNER
    // ════════════════════════════════════════════════════════════════
    function matchesDevGuard(CFG) {
        const guard = CFG.devGuard || {};
        if (!guard.enabled) return true;
        if (guard.bodyId && document.body.id !== guard.bodyId) return false;
        return true;
    }
    function matchesBodyClassGroup(group) {
        return Array.isArray(group) && group.every(cls => document.body.classList.contains(cls));
    }
    function matchesRequiredBodyClasses(required, anyRequired) {
        if (Array.isArray(anyRequired) && anyRequired.length) {
            return anyRequired.some(matchesBodyClassGroup);
        }
        if (!Array.isArray(required) || !required.length) return true;
        if (Array.isArray(required[0])) {
            return required.some(matchesBodyClassGroup);
        }
        return required.every(cls => document.body.classList.contains(cls));
    }
    function getInsertTarget(target) {
        if (typeof target === "function") {
            try {
                return target() || null;
            } catch (_) {
                return null;
            }
        }
        if (target && target.nodeType === 1) return target;
        return document.querySelector(target || "");
    }
    function alreadyInjected(target, cfgKey) {
        return !!target.querySelector(`:scope > .rb-block[data-rb-key="${cfgKey}"]`);
    }
    function getRelatedBlockOrder() {
        if (Array.isArray(SHARED_CONFIG?.blockOrder) && SHARED_CONFIG.blockOrder.length) {
            return SHARED_CONFIG.blockOrder;
        }
        return CONFIGS.map(cfg => cfg?.key).filter(Boolean);
    }
    function getRelatedBlockOrderIndex(key) {
        const order = getRelatedBlockOrder();
        const index = order.indexOf(key);
        return index === -1 ? 9999 : index;
    }
    function reorderRelatedBlocks(target) {
        if (!target) return;
        const blocks = Array.from(target.querySelectorAll(":scope > .rb-block[data-rb-key]"));
        if (blocks.length < 2) return;
        blocks.sort((a, b) => {
            const ai = getRelatedBlockOrderIndex(a.dataset.rbKey || "");
            const bi = getRelatedBlockOrderIndex(b.dataset.rbKey || "");
            return ai - bi;
        }).forEach(block => target.appendChild(block));
    }
    function insertInto(target, el, mode) {
        if ((mode || "append").toLowerCase() === "prepend") {
            target.insertAdjacentElement("afterbegin", el);
        } else {
            target.insertAdjacentElement("beforeend", el);
        }
        reorderRelatedBlocks(target);
    }
function selectOrderedCandidates(allItems, currentItem, CFG, orderRefs, unlimited) {
    const candidates = [];

    allItems.forEach(item => {
        if (!item) return;
        if (!matchesConfiguredItemFilter(item, CFG.preFilter)) return;
        if (!passesConstraints(item, currentItem, CFG.selection)) return;
        if (!evaluateMatchGroups(item, currentItem, CFG.selection, {
            allItems: allItems
        })) return;

        const score = computeCandidateScore(item, currentItem, CFG.selection);

        if (
            CFG.selection?.score?.enabled &&
            score < Number(CFG.selection.score.minScore || 0)
        ) return;

        candidates.push({
            ...mapItemForRender(item, CFG),
            _score: score
        });
    });

    let result = sortItemsByRules(candidates, CFG.selection?.sort || [], currentItem);
    result = uniqBy(result, i => String(i.fullUrl || i.title || ""));

    const limit = CFG.selection?.limit === "all"
        ? Infinity
        : Number(CFG.selection?.limit || CFG.display?.maxItems || result.length);

    // Optional editorial ordering of eligible results before manual picks and limits.
    const prioritize = CFG.selection?.prioritize;
    if (typeof prioritize === "function" && result.length > 1) {
        try {
            const preferred = prioritize(result.slice(), currentItem);
            if (Array.isArray(preferred)) {
                const remaining = new Set(result);
                result = preferred.filter(item => remaining.delete(item)).concat([...remaining]);
            }
        } catch (error) {
            if (CFG.debug) console.warn("[RB] Candidate priority failed", error);
        }
    }
    const orderConfig = CFG.selection?.order;
    if (orderConfig && window.CollectionBlocksSelection) {
        result = window.CollectionBlocksSelection.order(result, orderRefs, orderConfig);
    }
    if (!unlimited && limit > 0) result = result.slice(0, limit);

return result;
}

    function createRunner(CFG) {
        CFG = Object.assign({
            enabled: true,
            key: "rb-block",
            debug: false,
            devGuard: {
                enabled: false
            },
            requiredBodyClasses: [],
            requiredBodyClassesAny: [],
            sourceCollection: {
                path: ""
            },
            currentItem: {
                matchBy: "pathname",
                sourceCollection: null
            },
            target: "",
            insertion: {
                mode: "append"
            },
            heading: "",
            headingSingular: "",
            headingTag: "h3",
            headingCta: {
                text: "",
                href: "",
                icon: "",
                iconType: "text",
                newTab: false
            },
            classes: {
                block: ""
            },
            display: {
                maxItems: 4,
                showImage: true,
                showTitle: true,
                showCategories: true,
                showExcerpt: false,
                showLocation: false,
                order: [ "meta", "title", "excerpt", "location" ],
                tagPrefixFields: [],
                groups: []
            },
            pagination: {
                mode: "none",
                perPage: 12,
                loadMoreLabel: "View more",
                endLabel: ""
            },
            loading: {
                hideLoader: false
            },
            emptyState: {
                message: ""
            },
            preload: {
                enabled: false,
                includeSourceCollection: true,
                includeCurrentItemSource: false,
                collections: [],
                maxPages: null
            },
            selection: {
                constraints: {
                    requirePublished: true,
                    requireImage: true,
                    requireStarred: false,
                    dateStatus: null,
                    excludeCurrentItem: false
                },
                match: {
                    groups: []
                },
                score: {
                    enabled: false,
                    rules: [],
                    minScore: 0
                },
                sort: [ {
                    type: "date",
                    direction: "desc"
                } ],
                limit: 4,
                fallback: {
                    enabled: false,
                    fillToLimit: false,
                    sort: [ {
                        type: "random"
                    } ],
                    matchGroups: null
                }
            },
            performance: {
                useSessionStorage: true,
                maxPages: 1,
                progressiveMaxPages: 'all',
                memoryCache: true,
                sessionCache: true,
                sessionCacheTTL: 300,
                domBatchSize: 6
            }
        }, CFG || {});
        if (CFG.enabled === false) return null;
        if (!matchesDevGuard(CFG)) return null;
        if (!matchesRequiredBodyClasses(CFG.requiredBodyClasses, CFG.requiredBodyClassesAny)) return null;
        let observer = null;
        function getInitialMaxPages(CFG) {
  return CFG.performance?.maxPages || 1;
}

function getProgressiveMaxPages(CFG) {
  const v = CFG.performance?.progressiveMaxPages;
  return v === undefined ? 'all' : v;
}

function shouldLoadCompleteSelectionIndex(CFG) {
  const perf = CFG.performance || {};
  if (perf.selectionIndex === false || perf.selectionIndex === 'progressive') return false;
  if (perf.selectionIndex === true || perf.selectionIndex === 'complete') return true;
  return CFG.selection?.requiresCompleteIndex === true || CFG.selection?.score?.enabled === true;
}

function getSelectionIndexMaxPages(CFG) {
  const perf = CFG.performance || {};
  if (perf.selectionIndexMaxPages !== undefined) return perf.selectionIndexMaxPages;
  return getProgressiveMaxPages(CFG);
}

function canLoadMorePages(currentPages, maxPages) {
  if (maxPages === 'all') return true;
  return Number(currentPages || 1) < Number(maxPages || 1);
}

function getNextPagesValue(currentPages, maxPages) {
  if (maxPages === 'all') return Number(currentPages || 1) + 1;
  return Math.min(Number(currentPages || 1) + 1, Number(maxPages || 1));
}
        async function apply() {
            const target = getInsertTarget(CFG.target);
            if (!target) return false;
            if (alreadyInjected(target, CFG.key)) {
                syncBodyRelatedBlockClasses();
                return true;
            }
            const shell = buildBlockShell(CFG);
            insertInto(target, shell, CFG.insertion?.mode);
            // Explicit references are opt-in. They use the same card renderer, never
            // the matching/sorting fallback, so a missing item cannot be substituted.
            const refsConfig = CFG.selection?.references;
            const refsElement = refsConfig?.selector && document.querySelector(refsConfig.selector);
            if (refsElement) {
                try {
                    const api = window.CollectionBlocksSelection;
                    if (!api) throw new Error("Selection extension unavailable");
                    const result = await api.resolve(api.read(refsElement, refsConfig), refsConfig);
                    shell.dataset.selectionMissing = String(result.missing.length);
                    if (result.missing.length) console.warn("[RB] Missing selection items", result.missing);
                    replaceBlockContent(shell, result.items.map(item => mapItemForRender(item, CFG)), CFG, null);
                    syncBodyRelatedBlockClasses();
                    return true;
                } catch (error) {
                    console.warn("[RB] Selection unavailable", error);
                    replaceBlockWithEmptyState(shell, { ...CFG, emptyState: {
                        message: refsConfig.errorLabel || "Selection unavailable. Please try again later."
                    } });
                    return true;
                }
            }
            let items;
            let sourceState;
            try {
                sourceState = await fetchCollectionState(CFG, CFG.performance?.maxPages || 1);
                items = sourceState.items || [];
            } catch (e) {
                if (CFG.debug) console.warn("[RB]", CFG.key, "fetchCollectionItems failed", e);
                shell.remove();
                syncBodyRelatedBlockClasses();
                return false;
            }
            if (!Array.isArray(items) || !items.length) {
                shell.remove();
                syncBodyRelatedBlockClasses();
                return false;
            }
            let currentItemSourceItems = items;
let currentItemLoadedPages = getInitialMaxPages(CFG);
const currentSourcePath = CFG.currentItem?.sourceCollection?.path || CFG.sourceCollection?.path;
const sourcePath = CFG.sourceCollection?.path || "";
const progressiveMaxPages = getProgressiveMaxPages(CFG);
let currentItemSourceState = currentSourcePath === sourcePath ? sourceState : null;
let currentItemSourceComplete = !!(currentItemSourceState && (currentItemSourceState.complete || currentItemSourceState.fetchError));

if (currentSourcePath !== sourcePath) {
    try {
        currentItemSourceState = await fetchCurrentItemCollectionState(CFG, currentItemLoadedPages);
        currentItemSourceItems = currentItemSourceState.items || [];
        currentItemSourceComplete = !!(currentItemSourceState.complete || currentItemSourceState.fetchError);
    } catch (e) {
        if (CFG.debug) console.warn("[RB]", CFG.key, "fetchCurrentItemCollectionItems failed", e);
        shell.remove();
        syncBodyRelatedBlockClasses();
        return false;
    }
}

let currentItem = findCurrentItem(currentItemSourceItems, CFG);

while (!currentItem && !currentItemSourceComplete && canLoadMorePages(currentItemLoadedPages, progressiveMaxPages)) {
    currentItemLoadedPages = getNextPagesValue(currentItemLoadedPages, progressiveMaxPages);

    try {
        currentItemSourceState = await fetchCurrentItemCollectionState(CFG, currentItemLoadedPages);
        currentItemSourceItems = currentItemSourceState.items || [];
        currentItemSourceComplete = !!(currentItemSourceState.complete || currentItemSourceState.fetchError);
    } catch (e) {
        if (CFG.debug) console.warn("[RB]", CFG.key, "progressive current item fetch failed", e);
        break;
    }

    currentItem = findCurrentItem(currentItemSourceItems, CFG);
}

if (!currentItem) {
    shell.remove();
    syncBodyRelatedBlockClasses();
    return false;
}

if (currentSourcePath === sourcePath && currentItemSourceState) {
    items = currentItemSourceItems;
    sourceState = currentItemSourceState;
}
            let sourceLoadedPages = currentSourcePath === sourcePath ? currentItemLoadedPages : getInitialMaxPages(CFG);
            let sourceComplete = !!(sourceState && (sourceState.complete || sourceState.fetchError));

if (
    shouldLoadCompleteSelectionIndex(CFG) &&
    !sourceComplete &&
    canLoadMorePages(sourceLoadedPages, getSelectionIndexMaxPages(CFG))
) {
    const selectionIndexMaxPages = getSelectionIndexMaxPages(CFG);

    try {
        sourceState = await fetchCollectionState(CFG, selectionIndexMaxPages);
        const indexedItems = sourceState.items || [];
        sourceComplete = !!(sourceState.complete || sourceState.fetchError);

        if (Array.isArray(indexedItems) && indexedItems.length) {
            items = indexedItems;
            sourceLoadedPages = selectionIndexMaxPages === 'all'
                ? Number(sourceState.pagesLoaded || sourceLoadedPages || 1)
                : selectionIndexMaxPages;
        }
    } catch (e) {
        if (CFG.debug) console.warn("[RB]", CFG.key, "selection index fetch failed", e);
    }
}

const orderConfig = CFG.selection?.order;
const orderAPI = window.CollectionBlocksSelection;
let orderRefs = orderConfig && orderAPI ? await orderAPI.load(target, orderConfig) : null;
function computeFinalItems(allItems) {
    return selectOrderedCandidates(allItems, currentItem, CFG, orderRefs, false);
}

let finalItems = computeFinalItems(items);
const limit = CFG.selection?.limit === "all"
    ? Infinity
    : Number(CFG.selection?.limit || CFG.display?.maxItems || finalItems.length);

while (
    limit > 0 &&
    finalItems.length < limit &&
    !sourceComplete &&
    canLoadMorePages(sourceLoadedPages, progressiveMaxPages)
) {
    sourceLoadedPages = getNextPagesValue(sourceLoadedPages, progressiveMaxPages);

    try {
        sourceState = await fetchCollectionState(CFG, sourceLoadedPages);
        const moreItems = sourceState.items || [];
        sourceComplete = !!(sourceState.complete || sourceState.fetchError);

        if (!Array.isArray(moreItems)) {
            break;
        }

        items = moreItems;
        finalItems = computeFinalItems(items);
    } catch (e) {
        if (CFG.debug) console.warn("[RB]", CFG.key, "progressive candidates fetch failed", e);
        break;
    }
}

finalItems = applyFallbackFill(finalItems, items, currentItem, {
    ...CFG.selection,
    limit: limit
}, CFG);
            
            if (!finalItems.length) {
                if (CFG.emptyState?.message) {
                    replaceBlockWithEmptyState(shell, CFG);
                    syncBodyRelatedBlockClasses();
                    return true;
                }
                shell.remove();
                syncBodyRelatedBlockClasses();
                return false;
            }
            replaceBlockContent(shell, finalItems, CFG, currentItem);
            syncBodyRelatedBlockClasses();
            return true;
        }
        async function start() {
            const ok = await apply();
            if (ok) return;
            observer = new MutationObserver(async () => {
                const target = getInsertTarget(CFG.target);
                if (!target) return;
                if (alreadyInjected(target, CFG.key)) {
                    syncBodyRelatedBlockClasses();
                    if (observer) observer.disconnect();
                    return;
                }
                const injected = await apply();
                if (injected && observer) observer.disconnect();
            });
            observer.observe(document.documentElement, {
                childList: true,
                subtree: true
            });
        }
        return {
            start: start,
            getOrderItems: async function() {
                const state = await fetchCollectionState(CFG, 'all');
                if (!state.complete || state.fetchError) throw new Error('Incomplete source');
                let context = state;
                if (CFG.currentItem?.sourceCollection?.path &&
                    CFG.currentItem.sourceCollection.path !== CFG.sourceCollection.path) {
                    context = await fetchCurrentItemCollectionState(CFG, 'all');
                    if (!context.complete || context.fetchError) throw new Error('Incomplete context');
                }
                const current = findCurrentItem(context.items || [], CFG);
                if (!current) throw new Error('Current item unavailable');
                return selectOrderedCandidates(state.items || [], current, CFG, [], true)
                    .map(item => ({ ...item, selectionSource: CFG.selection?.order?.source }));
            }
        };
    }
    // ════════════════════════════════════════════════════════════════
    // PRÉCHARGEMENT
    // ════════════════════════════════════════════════════════════════
    function secondary(CFG) {
        return CFG.performance?.priority === "low" && CFG.performance?.lazyInit !== false &&
            typeof getCollectionUtils()?.afterInitialLoad === "function";
    }
    function buildPreloadQueue(deferred) {
        const queue = [];
        CONFIGS.forEach(CFG => {
            if (!CFG || CFG.enabled === false) return;
            if (!matchesDevGuard(CFG)) return;
            if (!matchesRequiredBodyClasses(CFG.requiredBodyClasses, CFG.requiredBodyClassesAny)) return;
            if (CFG.preload?.enabled !== true) return;
            if (secondary(CFG) !== deferred) return;
            const maxPages = CFG.preload?.maxPages || CFG.performance?.maxPages || 5;
            (Array.isArray(CFG.preload?.collections) ? CFG.preload.collections : []).forEach(col => {
                if (col?.path) queue.push({
                    path: col.path,
                    maxPages: col.maxPages || maxPages,
                    jsonFormatSuffix: col.jsonFormatSuffix || DEFAULT_JSON_FORMAT_SUFFIX,
                    cacheOptions: getCollectionCacheOptions(CFG)
                });
            });
            if (CFG.preload?.includeSourceCollection !== false && CFG.sourceCollection?.path) {
                queue.push({
                    path: CFG.sourceCollection.path,
                    maxPages: maxPages,
                    jsonFormatSuffix: CFG.sourceCollection?.jsonFormatSuffix || DEFAULT_JSON_FORMAT_SUFFIX,
                    cacheOptions: getCollectionCacheOptions(CFG)
                });
            }
            if (CFG.preload?.includeCurrentItemSource === true && CFG.currentItem?.sourceCollection?.path) {
                queue.push({
                    path: CFG.currentItem.sourceCollection.path,
                    maxPages: maxPages,
                    jsonFormatSuffix: CFG.currentItem.sourceCollection.jsonFormatSuffix || DEFAULT_JSON_FORMAT_SUFFIX,
                    cacheOptions: getCollectionCacheOptions(CFG)
                });
            }
        });
        return uniqBy(queue.filter(i => i.path), i => [ i.path, i.maxPages, i.jsonFormatSuffix ].join("::"));
    }
    function runPreloadQueue(deferred = false) {
        const queue = buildPreloadQueue(deferred);
        if (!queue.length) return;
        if (deferred) {
            getCollectionUtils().afterInitialLoad(() => preloadEntries(queue));
        } else preloadEntries(queue);
    }
    function preloadEntries(queue) {
        const runner = async () => {
            const utils = getCollectionUtils();
            if (utils && typeof utils.idlePreload === "function") {
                await utils.idlePreload(queue.map(item => ({
                    path: item.path,
                    maxPages: item.maxPages,
                    options: buildCollectionRequestOptions(item.maxPages, item.cacheOptions)
                })), {
                    timeout: 1500
                });
                return;
            }

            for (const item of queue) {
                try {
                    await fetchCollectionItemsFromPath(item.path, item.maxPages, item.jsonFormatSuffix, item.cacheOptions);
                } catch (_) {}
            }
        };
        if ("requestIdleCallback" in window) {
            window.requestIdleCallback(runner, {
                timeout: 1500
            });
        } else {
            setTimeout(runner, 300);
        }
    }
    function shouldLazyStartRelated() {
        if (!("IntersectionObserver" in window)) return false;
        return true;
    }
    function startRunnerWhenNearTarget(runner, CFG, released = false) {
        const target = getInsertTarget(CFG.target);
        const lightboxOptions = getLightboxOptions(CFG);
        const sharedLightbox = lightboxOptions?.urlState &&
            (new URL(location.href).searchParams.get("cb-lightbox") === CFG.key ||
              (lightboxOptions.urlState.parameter && new URL(location.href).searchParams.has(lightboxOptions.urlState.parameter)));
        if (!released && !sharedLightbox && secondary(CFG)) {
            const path = location.pathname;
            getCollectionUtils().afterInitialLoad(() => {
                if (path === location.pathname) startRunnerWhenNearTarget(runner, CFG, true);
            });
            return;
        }
        const lazyInit = CFG.performance?.lazyInit !== false &&
            CFG.performance?.priority !== "high" && !sharedLightbox;
        if (!target || !shouldLazyStartRelated() || !lazyInit) {
            runner.start();
            return;
        }
        const observer = new IntersectionObserver(entries => {
            if (!entries[0].isIntersecting) return;
            observer.disconnect();
            runner.start();
        }, {
            rootMargin: "1200px 0px"
        });
        observer.observe(target);
    }

      function runSharedCollections() {
    if (!SHARED_CONFIG) return;
    if (SHARED_CONFIG.preload !== true) return;

    const collections = Array.isArray(SHARED_CONFIG.collections)
      ? SHARED_CONFIG.collections
      : [];

    if (!collections.length) return;

    const opts = {
      useMemoryCache: DEV_MODE ? false : (SHARED_CONFIG.cache?.useMemoryCache !== false),
      useSessionCache: DEV_MODE ? false : (SHARED_CONFIG.cache?.useSessionCache === true)
    };

    const runner = async () => {
      for (const col of collections) {
        if (!col?.path) continue;

        try {
          await fetchCollectionItemsFromPath(
            col.path,
            col.maxPages || 5,
            col.jsonFormatSuffix || DEFAULT_JSON_FORMAT_SUFFIX,
            opts
          );
        } catch (_) {}
      }
    };

    if ('requestIdleCallback' in window) {
      window.requestIdleCallback(runner, { timeout: 2500 });
    } else {
      setTimeout(runner, 800);
    }
  }
    
  // ════════════════════════════════════════════════════════════════
  // DÉMARRAGE
  // ════════════════════════════════════════════════════════════════

  window.RelatedBlock = Object.assign({}, window.RelatedBlock || {}, {
    getOrderItems: async function(config) {
      const runner = createRunner(normalizeConfig(config));
      if (!runner) throw new Error('Block unavailable in this context');
      return runner.getOrderItems();
    }
  });

  const runnerEntries = CONFIGS
    .map(CFG => ({ CFG, runner: createRunner(CFG) }))
    .filter(entry => entry.runner);

  let IS_STARTING = false;
  let LAST_PATHNAME = '';

  function startSequentially() {
    runnerEntries.forEach(entry => {
      startRunnerWhenNearTarget(entry.runner, entry.CFG);
    });
    syncBodyRelatedBlockClasses();
  }

  function startOnce() {
    const pathname = location.pathname || '';

    if (IS_STARTING && pathname === LAST_PATHNAME) return;

    IS_STARTING = true;
    LAST_PATHNAME = pathname;

    try {
      runSharedCollections();
      startSequentially();
      runPreloadQueue();
      if (CONFIGS.some(cfg => cfg && secondary(cfg))) runPreloadQueue(true);
    } finally {
      window.setTimeout(function() {
        IS_STARTING = false;
      }, 300);
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', startOnce, { once: true });
  } else {
    startOnce();
  }

  document.addEventListener('turbolinks:load', startOnce);
})();
