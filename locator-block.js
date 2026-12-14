(function(){
'use strict';
var nextFilterId=0;
var locatorInstances=new Map();
window.LocatorBlock=Object.assign(window.LocatorBlock||{}, {
  getInstances:function(){
    locatorInstances.forEach(function(_,root){if(!root.isConnected)locatorInstances.delete(root);});
    return Array.from(locatorInstances.values());
  }
});
var clean=[
  /* Tous les POI off — restaurants, commerces, loisirs, etc. */
  {featureType:'poi',stylers:[{visibility:'off'}]},
  /* Parcs : garder la géométrie, supprimer les icônes */
  {featureType:'poi.park',elementType:'geometry',stylers:[{visibility:'on'}]},
  {featureType:'poi.park',elementType:'labels',stylers:[{visibility:'off'}]},
  /* Transport : icônes off */
  {featureType:'transit',elementType:'labels.icon',stylers:[{visibility:'off'}]},
  {featureType:'transit.station',elementType:'labels.text',stylers:[{visibility:'off'}]},
  /* Routes : icônes de direction off */
  {featureType:'road',elementType:'labels.icon',stylers:[{visibility:'off'}]},
  /* Quartiers : labels off (trop de bruit) */
  {featureType:'administrative.neighborhood',stylers:[{visibility:'off'}]},
  {featureType:'administrative.land_parcel',stylers:[{visibility:'off'}]},
];

var mapsApiPromise=null;
var clustererPromise=null;

function getCollectionBlocks(){
  return window.CollectionBlocks||null;
}
function getCollectionUtils(){
  var cb=getCollectionBlocks();
  return cb&&(cb.utils||cb);
}
function getCollectionBlocksDataAPI(){
  var cb=getCollectionBlocks();
  if(cb&&cb.data&&typeof cb.data.get==='function')return cb.data;
  if(cb&&typeof cb.get==='function')return cb;
  return null;
}

/* ── Auto-détection de la langue depuis Squarespace ── */
function detectLocale(){
  try{var l=(window.Static&&window.Static.SQUARESPACE_CONTEXT&&window.Static.SQUARESPACE_CONTEXT.website&&window.Static.SQUARESPACE_CONTEXT.website.language)||'fr';return l.slice(0,2).toLowerCase();}catch(_){return'fr';}
}
/* Dictionnaire i18n par défaut — surcharger via cfg.i18n */
var I18N_DEFAULTS={
  fr:{noResults:'Aucun résultat dans cette zone',allZones:'Toutes les zones',searchPlaceholder:'Rechercher…',itemCount:function(n){return n+' exposition'+(n>1?'s':'');},loading:'Chargement…',error:'Impossible de charger les données.'},
  en:{noResults:'No results in this area',allZones:'All areas',searchPlaceholder:'Search…',itemCount:function(n){return n+' exhibition'+(n>1?'s':'');},loading:'Loading…',error:'Unable to load data.'},
};
function getI18n(cfg){
  var utils=getCollectionUtils();
  var locale=utils&&utils.resolveLocale?utils.resolveLocale(cfg.locale):detectLocale();
  var base=I18N_DEFAULTS[locale]||I18N_DEFAULTS.fr;
  return Object.assign({},base,{noResults:utils&&utils.emptyMessage
    ?utils.emptyMessage(locale):(locale==='en'?'No results.':'Aucun résultat.')},cfg.i18n||{});
}

function normalizeCollectionRef(ref){
  if(!ref)return null;
  if(typeof ref==='string')return{path:ref};
  if(ref.path)return ref;
  if(ref.url)return Object.assign({},ref,{path:ref.url});
  return null;
}

function normalizeConfig(raw){
  var cfg=Object.assign({},raw||{});
  var source=normalizeCollectionRef(cfg.sourceCollection);
  if(source)cfg.sourceCollection=source;
  if(cfg.pagination){
    cfg.display=Object.assign({},cfg.display||{});
    if(cfg.pagination.mode==='none'&&cfg.display.pageSize==null)cfg.display.pageSize=0;
    if(cfg.pagination.perPage!=null&&cfg.display.pageSize==null)cfg.display.pageSize=Number(cfg.pagination.perPage)||0;
  }
  if(!cfg.classes||typeof cfg.classes!=='object')cfg.classes={block:''};
  if(!cfg.sort||typeof cfg.sort!=='object')cfg.sort={type:cfg.sort||'numero',direction:'asc'};
  return cfg;
}

function setupLocatorBlock(rawConfig){
rawConfig=normalizeConfig(rawConfig);
var cfg=Object.assign({
  key:'locator',
  sourceCollection:{path:''},category:'',preFilter:{},
  tagNumero:'Numéro',tagLieu:'Lieu',tagZone:'Zone',
  layout:'list',display:{},apiKey:'',mapCenter:null,mapZoom:null,
  mapZoomOnSelect:16,mapStyle:null,mapId:null,mapOptions:{},map:{},
  filterMode:'dropdown',
  filterSource:'zones',
  filterOrder:null,
  filterLabel:null,
  filterLabelPosition:'inside',
  filterMultiple:false,
  showZoneFilter:true,
  showSearch:false,
  sort:{type:'numero',direction:'asc'},
  classes:{block:''},
  mobileSheet:{},
  i18n:{},
  target:'.locator-block',
  performance:{},
  debug:false,
},rawConfig||{});

cfg.mobileSheet=Object.assign({
  enabled:true,
  breakpoint:1024,
  initial:'mid',
  collapsedHeight:56,
  midHeight:0.4,
  expandedHeight:1
},cfg.mobileSheet||{});

cfg.performance=Object.assign({
  lazyInit:true,
  lazyRootMargin:'1200px 0px',
  priorityImages:true,
  maxPages:1,
  progressiveMaxPages:'all',
  filterIndex:'complete',
  filterIndexMaxPages:'all',
  domBatchSize:6,
  sessionCache:true,
  sessionCacheTTL:300,
  idleComplete:false,
},cfg.performance||{});

/* display — même modèle que Related Block / Query Block.
   groups définit la construction des cards (media + body).
   Chaque group a une className et des children.
   Par défaut : media avec image seule, body avec tous les champs texte.
   Surcharger dans window.LOCATOR_BLOCK_CONFIGS[n].display. */
cfg.display=Object.assign({
  /* Éléments à afficher (utilisés par les groups par défaut) */
  showImage:   true,
  showTitle:   true,
  showNumero:  false,
  showLieu:    true,
  showZones:   false,
  lieuIcon:    'location_on',
  showCount:   true,           /* afficher le compteur d'items */
  pageSize:    0,              /* 0 = tout afficher sans pagination */
  cardClickable:false,
  openInNewTab:false,
  cardLink:true,
  /* groups : définit la construction des cards.
     null = comportement par défaut (media:image, body:numero+title+lieu+zones)
     Voir exemple dans la config PCC pour la construction spécifique. */
  groups: null,
},cfg.display||{});

cfg.map=Object.assign({
  markerLabel:'numero',markerStyle:'pill',
  markerFontSize:13,      /* px — taille du label dans le marqueur SVG */
  markerShadow:true,      /* ombre portée sous les marqueurs */
  markerActiveBackground:'#f3f3f3',
  markerActiveText:'#111',
  markerActiveShadow:false,
  popup:true,popupShowImage:true,popupShowCategories:false,
  clustering:false,clusterMinCount:2,updateListOnMapMove:false,
  overlapStrategy:'spread',
  overlapRadiusMeters:18,
},cfg.map||{});

function log(){if(cfg.debug)console.log.apply(console,['[LocatorBlock]'].concat(Array.prototype.slice.call(arguments)));}

var CLS_CARD='cb-card lb-card';
var CLS_CARD_CLICKABLE='cb-card cb-card--clickable lb-card lb-card--clickable';
var CLS_MEDIA='cb-card__media lb-card__media';
var CLS_IMG_WRAP='cb-card__img-wrap lb-card__img-wrap';
var CLS_IMAGE='cb-card__img lb-card__img';
var CLS_BODY='cb-card__body lb-card__body';
var CLS_BODY_INLINE='cb-card__body--inline lb-card__body--inline';
var CLS_TITLE='cb-card__title lb-card__title';
var CLS_TAG_FIELD='cb-card__tag-field lb-card__tag-field';
var CLS_TAG_VALUE='cb-card__tag-value lb-card__tag-value';
var CLS_TAG_ICON='ui-icon cb-card__tag-icon lb-card__tag-icon';
var CLS_LINK='cb-card__link lb-card__link';
var CLS_GROUP='cb-card__group lb-card__group';
var CLS_GROUP_INLINE='cb-card__group--inline lb-card__group--inline';
function addClassNames(base, extra){var map={};String(base||'').split(/\s+/).concat(String(extra||'').split(/\s+/)).forEach(function(c){if(c)map[c]=true;});return Object.keys(map).join(' ');}
function addClasses(el, classes){String(classes||'').split(/\s+/).forEach(function(c){if(c)el.classList.add(c);});}
function removeClasses(el, classes){String(classes||'').split(/\s+/).forEach(function(c){if(c)el.classList.remove(c);});}

var CLS_BLOCK='cb-block lb-block';
var CLS_BLOCK_READY='cb-block--ready lb-block--ready';
var CLS_BLOCK_LOADING='cb-block--loading lb-block--loading';
var CLS_INNER='cb-block__inner lb-block__inner';
var CLS_INNER_GRID='cb-block__inner--grid lb-block__inner--grid';
var CLS_INNER_LIST='cb-block__inner--list lb-block__inner--list';
var CLS_SIDEBAR='cb-sidebar lb-sidebar';
var CLS_LIST='cb-grid lb-grid';
function listClass(){
  return addClassNames(CLS_LIST,cfg.layout==='grid'?'cb-grid--grid lb-grid--grid':'cb-grid--list lb-grid--list');
}
var CLS_MAP_WRAP='cb-map-wrap lb-map-wrap';
var CLS_MAP='cb-map lb-map';
var CLS_MAP_LOADING='cb-map--loading lb-map--loading';
var CLS_CONTROLS='cb-controls lb-controls';
var CLS_COUNTER='cb-counter lb-counter';
var CLS_FILTER_GROUP='cb-filter-group lb-filter-group';
var CLS_FILTER_BUTTONS='cb-filter-buttons lb-filter-buttons';
var CLS_FILTER_BTN='cb-filter-btn lb-filter-btn';
var CLS_FILTER_BTN_ACTIVE='cb-filter-btn--active lb-filter-btn--active';
var CLS_FILTER_WRAP='cb-filter-wrap lb-filter-wrap';
var CLS_FILTER_SELECT='cb-filter-select lb-filter-select';
var CLS_FILTER_ICON='cb-filter-icon lb-filter-icon ui-icon';
var CLS_LOAD_MORE_WRAP='cb-footer lb-footer';
var CLS_LOAD_MORE='cb-load-more lb-load-more';
var CLS_ERROR='cb-error lb-error';
var CLS_SKELETON_CARD='cb-card--skeleton lb-card--skeleton';

/* ── Utilitaires ── */
function escHtml(s){var utils=getCollectionUtils();if(utils&&typeof utils.escapeHTML==='function')return utils.escapeHTML(s);return String(s||'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#039;');}
function slugifyToken(s){var utils=getCollectionUtils();if(utils&&typeof utils.slugify==='function')return utils.slugify(s);return String(s||'').trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9]+/g,'-').replace(/^-+|-+$/g,'');}
function tagFieldModifier(name){var utils=getCollectionUtils();if(utils&&typeof utils.tagFieldModifier==='function'){var cls=utils.tagFieldModifier(name,'lb-card');return cls?' '+cls:'';}var slug=slugifyToken(name);return slug?' cb-card__tag-field--'+slug+' lb-card__tag-field--'+slug:'';}
function categoryModifier(name){var utils=getCollectionUtils();if(utils&&typeof utils.categoryModifier==='function'){var cls=utils.categoryModifier(name,'lb-card');return cls?' '+cls:'';}var slug=slugifyToken(name);return slug?' cb-card__category--'+slug+' lb-card__category--'+slug:'';}
function getCategoryLabel(cat){
  if(typeof cat==='string')return cat.trim();
  if(!cat||typeof cat!=='object')return '';
  return String(cat.title||cat.name||cat.displayName||cat.fullName||cat.slug||'').trim();
}
function normalizeCategories(cats){
  return (Array.isArray(cats)?cats:[]).map(getCategoryLabel).filter(Boolean);
}
function customCardClass(){return cfg.classes&&(cfg.classes.card||cfg.classes.cards||cfg.classes.item)||'';}
function dateStatusClass(item){var utils=getCollectionUtils();if(!utils||typeof utils.getDateStatus!=='function')return'';var status=utils.getDateStatus(item);return status?'is-'+status:'';}
function cardClass(clickable,item){return addClassNames(addClassNames(clickable?CLS_CARD_CLICKABLE:CLS_CARD,customCardClass()),dateStatusClass(item));}
function tagRe(p){return new RegExp('^'+p.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')+':\\s*','i');}
function getTag(tags,p){var utils=getCollectionUtils();if(utils&&typeof utils.getTagValuesByPrefix==='function'){var vals=utils.getTagValuesByPrefix({tags:tags||[]},p);return vals[0]||'';}if(!Array.isArray(tags))return'';var re=tagRe(p),t=tags.find(function(x){return re.test(String(x));});return t?String(t).replace(re,'').trim():'';}
function getTags(tags,p){var utils=getCollectionUtils();if(utils&&typeof utils.getTagValuesByPrefix==='function')return utils.getTagValuesByPrefix({tags:tags||[]},p);if(!Array.isArray(tags))return[];var re=tagRe(p);return tags.filter(function(x){return re.test(String(x));}).map(function(x){return String(x).replace(re,'').trim();});}
function formatISOValues(values,format,locale,options){var utils=getCollectionUtils();if(utils&&typeof utils.formatISOValues==='function')return utils.formatISOValues(values,format,locale,options);return(Array.isArray(values)?values:[]).map(function(v){if(format&&utils&&typeof utils.formatISOTag==='function')return utils.formatISOTag(v,format,locale);return String(v||'').trim();}).filter(Boolean);}

/* ── Image srcset ── */
var SW=[300,500,750,1000,1200,1500,2000,2500];
function getImageSizes(sizes,cfg){
  if(sizes)return sizes;
  var preset=(cfg.display&&cfg.display.imagePreset)||'standard';
  if(cfg.display&&cfg.display.imageSizes)return cfg.display.imageSizes;
  if(preset==='wide')return '100vw';
  return cfg.layout==='grid'?'(max-width:768px) 100vw,33vw':'(max-width:768px) 100vw,50vw';
}
var LOCATOR_RENDER_IMAGE_INDEX=0;

function buildSrcset(b){
  var utils=getCollectionUtils();
  if(utils&&typeof utils.buildSrcset==='function')return utils.buildSrcset(b,SW);
  return SW.map(function(w){return b+'?format='+w+'w '+w+'w';}).join(', ');
}

function getImgBase(item){
  var utils=getCollectionUtils();
  if(utils&&typeof utils.getImageBase==='function')return utils.getImageBase(item);
  return(item.assetUrl||item.thumbnailUrl||item.mainImageUrl||(item.media&&item.media[0]&&item.media[0].url)||'').split('?')[0];
}

function getFocalPos(point){
  var utils=getCollectionUtils();
  if(utils&&typeof utils.focalPoint==='function')return utils.focalPoint(point);
  point=point||{x:0.5,y:0.5};
  return Math.round(point.x*100)+'% '+Math.round(point.y*100)+'%';
}

function imgTag(base,alt,cls,sizes,fp,priority,dimensions){
  if(!base)return'';

  var useIndexPriority = priority == null;
  var idx = useIndexPriority ? LOCATOR_RENDER_IMAGE_INDEX++ : 999;
  var isPriority = priority === true || (
    useIndexPriority &&
    cfg.performance.priorityImages !== false &&
    idx < 3
  );

  var pos=fp||'50% 50%';
  var fallback=base+'?format=750w';
  var imageSizes=getImageSizes(sizes,cfg);
  var utils=getCollectionUtils();
  if(utils&&typeof utils.buildImgHTML==='function'){
    return utils.buildImgHTML(base,pos,alt,{
      imageDimensions:dimensions,
      imageClass:cls,
      sizes:imageSizes,
      widths:SW,
      priority:isPriority
    });
  }

  return '<img class="'+escHtml(cls)+'"'
    +' src="'+escHtml(fallback)+'"'
    +' srcset="'+escHtml(buildSrcset(base))+'"'
    +' sizes="'+escHtml(imageSizes)+'"'
    +' alt="'+escHtml(alt)+'"'
    +' loading="'+(isPriority?'eager':'lazy')+'"'
    +' fetchpriority="'+(isPriority?'high':'low')+'"'
    +' decoding="async"'
    +' style="object-position:'+escHtml(pos)+'">';
}

function imgWrapTag(base,alt,sizes,fp,priority,dimensions){
  if(!base)return'';
  var style=cfg.display.imageRatio?' style="--cb-card-image-ratio:'+escHtml(cfg.display.imageRatio)+'"':'';
  return '<div class="'+escHtml(CLS_IMG_WRAP)+'"'+style+'>'+imgTag(base,alt,CLS_IMAGE,sizes,fp,priority,dimensions)+'</div>';
}
   
/* ── Coordonnées ── */
function getCoords(loc){loc=loc||{};return{lat:parseFloat(loc.mapLat||loc.markerLat||''),lng:parseFloat(loc.mapLng||loc.markerLng||'')};}

function spreadOverlappingItems(items){
  if(!Array.isArray(items)||cfg.map.overlapStrategy!=='spread')return items;

  var groups={};
  items.forEach(function(item){
    var key=[Number(item.lat).toFixed(7),Number(item.lng).toFixed(7)].join(',');
    if(!groups[key])groups[key]=[];
    groups[key].push(item);
  });

  Object.keys(groups).forEach(function(key){
    var group=groups[key];
    if(group.length<2){
      group[0].markerLat=group[0].lat;
      group[0].markerLng=group[0].lng;
      return;
    }

    var radius=Number(cfg.map.overlapRadiusMeters||18);
    var latRad=group[0].lat*Math.PI/180;
    var metersPerLat=111320;
    var metersPerLng=Math.max(1,111320*Math.cos(latRad));

    group.forEach(function(item,index){
      var angle=(-Math.PI/2)+(Math.PI*2*index/group.length);
      item.markerLat=item.lat+(Math.sin(angle)*radius/metersPerLat);
      item.markerLng=item.lng+(Math.cos(angle)*radius/metersPerLng);
      item.hasOverlappingLocation=true;
      item.overlapCount=group.length;
    });
  });

  return items;
}

function getCollectionOptions(maxPages){
  return {
    maxPages: maxPages,
    ttl: Number(cfg.performance.sessionCacheTTL || 300),
    memoryCache: true,
    sessionCache: cfg.performance.sessionCache !== false,
    credentials: 'same-origin',
    keepFields: cfg.performance.keepFields || [
      'id',
      'title',
      'fullUrl',
      'sourceUrl',
      'urlId',
      'assetUrl',
      'imageDimensions',
      'originalSize',
      'mediaFocalPoint',
      'categories',
      'tags',
      'excerpt',
      'location',
      'venue',
      'displayIndex',
      'workflowState',
      'startDate',
      'publishOn',
      'addedOn',
      'updatedOn'
    ],
    stripFields: []
  };
}

/* ── Fetch SQS + pagination timestamp ── */
   async function fetchItemsState(maxPages){
  var sourcePath = cfg.sourceCollection && cfg.sourceCollection.path;
  if(!sourcePath) throw new Error('sourceCollection.path manquant');

  var dataApi=getCollectionBlocksDataAPI();

  if(!dataApi || typeof dataApi.get !== 'function'){
    throw new Error('CollectionBlocks requis pour Locator Block');
  }

  maxPages = maxPages || cfg.performance.maxPages || 1;

  var options = getCollectionOptions(maxPages);
  var state;

  if(typeof dataApi.getState === 'function'){
    state = await dataApi.getState(sourcePath, options);
  }else{
    state = {
      items: await dataApi.get(sourcePath, options),
      complete: maxPages === 'all',
      fetchError: null,
      pagesLoaded: Number(maxPages || 1)
    };
  }

  var all = state.items || [];

  log('Brut:', all.length);

  function asArray(value){
    if(value == null)return [];
    return Array.isArray(value)?value:[value];
  }

  function itemCategories(item){
    return normalizeCategories(item && item.categories).map(function(category){
      return String(category).trim().toLowerCase();
    });
  }

  function hasCategory(item, category){
    var needle = String(category || '').trim().toLowerCase();
    return needle ? itemCategories(item).indexOf(needle) !== -1 : false;
  }

  function hasAnyCategory(item, categories){
    return asArray(categories).some(function(category){return hasCategory(item, category);});
  }

  function passesPreFilter(item){
    var preFilter = cfg.preFilter || {};
    var utils = getCollectionUtils();
    if(utils && typeof utils.isItemExcluded === 'function' && utils.isItemExcluded(item, preFilter))return false;
    var includeCategories = asArray(preFilter.categories || preFilter.includeCategories);
    var excludeCategories = asArray(preFilter.excludeCategories);

    if(includeCategories.length && !hasAnyCategory(item, includeCategories))return false;
    if(excludeCategories.length && hasAnyCategory(item, excludeCategories))return false;
    return true;
  }

  function resolvedLocation(item){
    var resolve = getCollectionUtils().resolveLocation;
    return resolve ? resolve(item, cfg.location) : item.location;
  }

  var filtered = all.filter(function(item){
    var c = getCoords(resolvedLocation(item));

    if(isNaN(c.lat) || isNaN(c.lng)){
      log('Sans coords:', item.title);
      return false;
    }

    if(cfg.category){
      var cats = itemCategories(item);

      if(cats.indexOf(String(cfg.category).trim().toLowerCase()) === -1){
        log('Hors cat:', item.title);
        return false;
      }
    }

    if(!passesPreFilter(item)){
      log('Hors preFilter:', item.title);
      return false;
    }

    return true;
  });

  var items = filtered.map(function(item){
    var location = resolvedLocation(item) || {};
    var c = getCoords(location);
    var focalPos = getFocalPos(item.mediaFocalPoint);

    return {
      id: item.id || item.urlId || '',
      venueKey: item.venue && item.venue.key || '',
      navigationQuery: location.addressLine1 ? [location.addressLine1,
        location.addressLine2, location.addressCountry]
        .filter(Boolean).join(', ') : '',
      placeId: location.placeId || '',
      url: item.sourceUrl || item.fullUrl || item.url || '',
      title: item.title || '',
      tags: item.tags || [],
      numero: getTag(item.tags, cfg.tagNumero),
      lieu: getTag(item.tags, cfg.tagLieu),
      zones: getTags(item.tags, cfg.tagZone),
      categories: normalizeCategories(item.categories),
      imageBase: getImgBase(item),
      imageDimensions: getCollectionUtils().getImageDimensions
        ? getCollectionUtils().getImageDimensions(item) : null,
      focalPos: focalPos,
      lat: c.lat,
      lng: c.lng
    };
  });

  var sortType = cfg.sort && cfg.sort.type;
  var sortDir = cfg.sort && cfg.sort.direction === 'desc' ? -1 : 1;

  if(sortType === 'numero'){
    items.sort(function(a,b){
      return ((parseInt(a.numero, 10) || 999) - (parseInt(b.numero, 10) || 999)) * sortDir;
    });
  } else if(sortType === 'title'){
    items.sort(function(a,b){
      return a.title.localeCompare(b.title, 'fr') * sortDir;
    });
  }

  spreadOverlappingItems(items);

  return {
    items: items,
    complete: !!state.complete,
    fetchError: state.fetchError || null,
    pagesLoaded: state.pagesLoaded || Number(maxPages || 1)
  };
}
/* ── Rendu d'un child dans un group ── */
function renderChild(child,item){
  var d=cfg.display;
  if(child&&typeof child==='object'){
    if(child.type==='cta'){
      var ctaUtils=getCollectionUtils();
      var cta=ctaUtils&&typeof ctaUtils.buildCardCTA==='function'
        ?ctaUtils.buildCardCTA(child,{prefix:'lb-card',href:item.url,
          cardLinked:d.cardClickable===true,newTab:d.openInNewTab===true}):null;
      return cta?cta.outerHTML:'';
    }
    if(child.type==='tagPrefix'){
      var prefix=child.prefix||'';
      if(!prefix)return'';
      var rawVals=getTags(item.tags,prefix);
      if(child.maxItems)rawVals=rawVals.slice(0,Number(child.maxItems));
      var vals=formatISOValues(rawVals,child.displayFormat||null,child.locale||null,{compactSameDayTimes:child.compactSameDayTimes});
      if(!vals.length)return'';
      var icon=child.labelIcon?'<span class="'+escHtml(CLS_TAG_ICON)+'" aria-hidden="true">'+escHtml(child.labelIcon)+'</span>':'';
      var label=child.label?'<span class="cb-card__tag-label lb-card__tag-label">'+escHtml(child.label)+'</span>':'';
      var joinWith=child.joinWith!=null?child.joinWith:(child.inlineSeparator!=null?child.inlineSeparator:', ');
      return'<div class="'+escHtml(CLS_TAG_FIELD+tagFieldModifier(String(prefix).replace(/:$/,''))+(child.className?' '+child.className:''))+'" data-prefix="'+escHtml(String(prefix).replace(/:$/,''))+'">'+icon+label+'<span class="'+escHtml(CLS_TAG_VALUE)+'">'+escHtml(vals.join(joinWith))+'</span></div>';
    }
    return'';
  }
  if(child==='image'){
    if(!d.showImage||!item.imageBase)return'';
    return imgWrapTag(item.imageBase,item.title,'',item.focalPos,undefined,item.imageDimensions);
  }
  if(child==='title'){
    if(!d.showTitle||!item.title)return'';
    return'<div class="'+escHtml(CLS_TITLE)+'" role="heading" aria-level="3">'+escHtml(item.title)+'</div>';
  }
  if(child==='numero'){
    if(!d.showNumero||!item.numero)return'';
    return'<div class="'+escHtml(CLS_TAG_FIELD+tagFieldModifier('numero'))+'" data-prefix="'+escHtml(String(cfg.tagNumero||'Numéro').replace(/:$/,''))+'"><span class="'+escHtml(CLS_TAG_VALUE)+'">'+escHtml(item.numero)+'</span></div>';
  }
  if(child==='lieu'){
    if(!d.showLieu||!item.lieu)return'';
    var icon=d.lieuIcon?'<span class="'+escHtml(CLS_TAG_ICON)+'" aria-hidden="true">'+escHtml(d.lieuIcon)+'</span>':'';
    return'<div class="'+escHtml(CLS_TAG_FIELD+tagFieldModifier('lieu'))+'" data-prefix="'+escHtml(String(cfg.tagLieu||'Lieu').replace(/:$/,''))+'">'+icon+'<span class="'+escHtml(CLS_TAG_VALUE)+'">'+escHtml(item.lieu)+'</span></div>';
  }
  if(child==='zones'){
    if(!d.showZones||!item.zones.length)return'';
    var utils=getCollectionUtils();
    if(utils&&typeof utils.buildCategoriesHTML==='function')return utils.buildCategoriesHTML(item.zones,{prefix:'lb-card'});
    return'<div class="cb-card__categories lb-card__categories">'+item.zones.map(function(z){return'<span class="'+escHtml('cb-card__category lb-card__category'+categoryModifier(z))+'">'+escHtml(z)+'</span>';}).join('')+'</div>';
  }
  if(child==='categories'){
    if(!item.categories||!item.categories.length)return'';
    var utilsCats=getCollectionUtils();
    if(utilsCats&&typeof utilsCats.buildCategoriesHTML==='function')return utilsCats.buildCategoriesHTML(item.categories,{prefix:'lb-card'});
    return'<div class="cb-card__categories lb-card__categories">'+item.categories.map(function(c){return'<span class="'+escHtml('cb-card__category lb-card__category'+categoryModifier(c))+'">'+escHtml(c)+'</span>';}).join('')+'</div>';
  }
  if(child==='cardLink'){
    if(cfg.display.cardLink===false||!item.url)return'';
    var lt=cfg.display.openInNewTab?' target="_blank" rel="noopener noreferrer"':'';
    return'<a class="'+escHtml(CLS_LINK)+'" href="'+escHtml(item.url)+'"'+lt+' aria-label="Voir '+escHtml(item.title)+'"><span class="ui-icon" aria-hidden="true">arrow_forward</span></a>';
  }
  return'';
}

/* ── HTML card — construit via display.groups (modèle Related Block) ── */
function buildCardHTML(item){
  var d=cfg.display;
  var groups=d.groups;

  /* Si display.groups est défini, on utilise le modèle groups */
  if(groups&&Array.isArray(groups)){
    var html='';
    groups.forEach(function(group){
      var inner='';
      (group.children||[]).forEach(function(child){inner+=renderChild(child,item);});
      if(inner){
        var cls=group.className||'lb-card__body';
        var role=group.role||(group.children&&group.children.indexOf('image')!==-1?'media':(String(cls).indexOf('lb-card__body')!==-1||String(cls).indexOf('cb-card__body')!==-1?'body':'group'));
        var baseCls=role==='media'?CLS_MEDIA:(role==='body'?CLS_BODY:CLS_GROUP);
        var inlineCls=group.inline===true?(role==='body'?CLS_BODY_INLINE:CLS_GROUP_INLINE):'';
        var finalCls=addClassNames(addClassNames(baseCls, cls), inlineCls);
        html+='<div class="'+escHtml(finalCls)+'">'+inner+'</div>';
      }
    });
    /* cardLink toujours en dernier dans le dernier body group */
    var clHtml='';
    if(cfg.display.cardLink!==false&&item.url){var lt=cfg.display.openInNewTab?' target="_blank" rel="noopener noreferrer"':'';clHtml='<a class="'+escHtml(CLS_LINK)+'" href="'+escHtml(item.url)+'"'+lt+' aria-label="Voir '+escHtml(item.title)+'"><span class="ui-icon" aria-hidden="true">arrow_forward</span></a>';}
    if(cfg.display.cardClickable&&item.url){
      var lt=cfg.display.openInNewTab?' target="_blank" rel="noopener noreferrer"':'';
      return'<a class="'+escHtml(cardClass(true,item))+'" href="'+escHtml(item.url)+'"'+lt+' data-item-id="'+escHtml(item.id)+'">'+html+'</a>';
    }
    /* cardLink : si true et cardClickable=false, ajouter la flèche
       même si 'cardLink' n'est pas dans les children des groups */
    if(cfg.display.cardLink!==false&&item.url&&!cfg.display.cardClickable&&
      html.indexOf('cb-card__cta')===-1){
      var lt2=cfg.display.openInNewTab?' target="_blank" rel="noopener noreferrer"':'';
      html+='<a class="'+escHtml(CLS_LINK)+'" href="'+escHtml(item.url)+'"'+lt2+' aria-label="Voir '+escHtml(item.title)+'"><span class="ui-icon" aria-hidden="true">arrow_forward</span></a>';
    }
    return'<div class="'+escHtml(cardClass(false,item))+'" data-item-id="'+escHtml(item.id)+'">'+html+'</div>';
  }

  /* Comportement par défaut : media (image seule) + body (tous les champs texte) */
  var mediaHtml='';
  if(d.showImage&&item.imageBase)mediaHtml='<div class="'+escHtml(CLS_MEDIA)+'">'+imgWrapTag(item.imageBase,item.title,'',item.focalPos,undefined,item.imageDimensions)+'</div>';

  var bodyHtml='';
  if(d.showNumero&&item.numero)bodyHtml+='<div class="'+escHtml(CLS_TAG_FIELD+tagFieldModifier('numero'))+'" data-prefix="'+escHtml(String(cfg.tagNumero||'Numéro').replace(/:$/,''))+'"><span class="'+escHtml(CLS_TAG_VALUE)+'">'+escHtml(item.numero)+'</span></div>';
  if(d.showTitle&&item.title)bodyHtml+='<div class="'+escHtml(CLS_TITLE)+'" role="heading" aria-level="3">'+escHtml(item.title)+'</div>';
  if(d.showLieu&&item.lieu){var icon=d.lieuIcon?'<span class="'+escHtml(CLS_TAG_ICON)+'" aria-hidden="true">'+escHtml(d.lieuIcon)+'</span>':'';bodyHtml+='<div class="'+escHtml(CLS_TAG_FIELD+tagFieldModifier('lieu'))+'" data-prefix="'+escHtml(String(cfg.tagLieu||'Lieu').replace(/:$/,''))+'">'+icon+'<span class="'+escHtml(CLS_TAG_VALUE)+'">'+escHtml(item.lieu)+'</span></div>';}
  if(d.showZones&&item.zones.length){var utilsZones=getCollectionUtils();bodyHtml+=utilsZones&&typeof utilsZones.buildCategoriesHTML==='function'?utilsZones.buildCategoriesHTML(item.zones,{prefix:'lb-card'}):'<div class="cb-card__categories lb-card__categories">'+item.zones.map(function(z){return'<span class="'+escHtml('cb-card__category lb-card__category'+categoryModifier(z))+'">'+escHtml(z)+'</span>';}).join('')+'</div>';}

  var clHtml='';
  if(cfg.display.cardLink!==false&&item.url){var lt=cfg.display.openInNewTab?' target="_blank" rel="noopener noreferrer"':'';clHtml='<a class="'+escHtml(CLS_LINK)+'" href="'+escHtml(item.url)+'"'+lt+' aria-label="Voir '+escHtml(item.title)+'"><span class="ui-icon" aria-hidden="true">arrow_forward</span></a>';}

  return'<div class="'+escHtml(cardClass(false,item))+'" data-item-id="'+escHtml(item.id)+'">'+mediaHtml+(bodyHtml?'<div class="'+escHtml(CLS_BODY)+'">'+bodyHtml+clHtml+'</div>':'')+'</div>';
}

/* ── Popup OverlayView ── */
var CustomPopup=null;
function defineCustomPopup(){
  if(CustomPopup)return;
  CustomPopup=function(pos,item){this.position=pos;this.item=item;this.container=null;};
  CustomPopup.prototype=Object.create(google.maps.OverlayView.prototype);
  CustomPopup.prototype.onAdd=function(){
    var d=cfg.display,item=this.item;
    var im=(cfg.map.popupShowImage&&d.showImage&&item.imageBase)?'<div class="lb-popup-media">'+imgTag(item.imageBase,item.title,'lb-popup-image','240px',item.focalPos,false,item.imageDimensions)+'</div>':'';
    var b='';
    if(cfg.map.popupShowCategories&&item.categories&&item.categories.length){
      b+='<div class="cb-popup-categories lb-popup-categories">'+item.categories.map(function(cat){
        var slug=slugifyToken(cat);
        return '<span class="cb-popup-category lb-popup-category'+(slug?' cb-popup-category--'+escHtml(slug)+' lb-popup-category--'+escHtml(slug):'')+'">'+escHtml(cat)+'</span>';
      }).join('')+'</div>';
    }
    if(item.numero)b+='<div class="lb-popup-num">'+escHtml(item.numero)+'</div>';if(item.title)b+='<div class="lb-popup-title">'+escHtml(item.title)+'</div>';if(item.lieu)b+='<div class="lb-popup-lieu">'+escHtml(item.lieu)+'</div>';
    this.container=document.createElement('div');this.container.className='cb-popup-wrap lb-popup-wrap cb-popup-wrap--active lb-popup-wrap--active';
    var pt=cfg.display.openInNewTab?' target="_blank" rel="noopener noreferrer"':'';
    this.container.innerHTML='<button class="cb-popup-close lb-popup-close" type="button" aria-label="Fermer"><span class="ui-icon" aria-hidden="true">close</span></button><a class="cb-popup lb-popup cb-popup--active lb-popup--active" href="'+escHtml(item.url)+'"'+pt+'>'+im+(b?'<div class="cb-popup-body lb-popup-body">'+b+'</div>':'')+'</a>';
    var closeBtn=this.container.querySelector('.lb-popup-close');
    var popup=this;
    if(closeBtn)closeBtn.addEventListener('click',function(e){e.preventDefault();e.stopPropagation();popup.setMap(null);});
    this.getPanes().floatPane.appendChild(this.container);
  };
  CustomPopup.prototype.draw=function(){var proj=this.getProjection(),pos=proj.fromLatLngToDivPixel(this.position);if(!pos||!this.container)return;var w=this.container.offsetWidth||220;this.container.style.left=(pos.x-w/2)+'px';this.container.style.top=(pos.y-this.container.offsetHeight-56)+'px';};
  CustomPopup.prototype.onRemove=function(){if(this.container&&this.container.parentNode){this.container.parentNode.removeChild(this.container);this.container=null;}};
}

/* ── Marqueurs SVG ── */
function getMC(a){var p=a?'--locator-marker-active':'--locator-marker-color';return getComputedStyle(document.documentElement).getPropertyValue(p).trim()||(a?'#000':'#333');}
function pillSvg(bg,tc,label,border,active){
  label=label?String(label):'';
  var fs=cfg.map.markerFontSize||13;
  var charW=fs*0.6;
  var pH=label.length>2?10:8,tW=label.length*charW;
  /* Dimensions du pill */
  var pw=Math.max(32,tW+pH*2),ph=Math.max(26,fs+14),rx=ph/2;
  /* Padding autour pour que l'ombre ne soit pas rognée par le viewBox */
  var shadowEnabled=active?cfg.map.markerActiveShadow!==false:cfg.map.markerShadow!==false;
  var pad=shadowEnabled?8:0;
  /* Dimensions totales SVG avec padding */
  var sw=pw+pad*2,sh=ph+pad*2;
  /* Ombre */
  var shadowOp=shadowEnabled?'0.28':'0';
  var sEl='<filter id="s" x="-50%" y="-50%" width="200%" height="200%"><feDropShadow dx="0" dy="2" stdDeviation="3" flood-color="rgba(0,0,0,'+shadowOp+')"/></filter>';
  var fa=' filter="url(#s)"';
  /* Contour (état normal) */
  var bEl=border?'<rect x="'+(pad+.5)+'" y="'+(pad+.5)+'" width="'+(pw-1)+'" height="'+(ph-1)+'" rx="'+(rx-.5)+'" fill="none" stroke="rgba(0,0,0,0.15)" stroke-width="1"/>':'';
  /* Texte */
  var txt=label?'<text x="'+(sw/2)+'" y="'+(ph/2+pad+1)+'" text-anchor="middle" dominant-baseline="middle" font-family="system-ui,sans-serif" font-size="'+fs+'" fill="'+tc+'">'+label+'</text>':'';
  var svgContent='<svg xmlns="http://www.w3.org/2000/svg" width="'+sw+'" height="'+sh+'" viewBox="0 0 '+sw+' '+sh+'">'
    +'<defs>'+sEl+'</defs>'
    +'<rect x="'+pad+'" y="'+pad+'" width="'+pw+'" height="'+ph+'" rx="'+rx+'" fill="'+bg+'"'+fa+'/>'
    +bEl+txt+'</svg>';
  return'data:image/svg+xml;charset=UTF-8,'+encodeURIComponent(svgContent);
}
function dotSvg(c){var r=8;return'data:image/svg+xml;charset=UTF-8,'+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="'+(r*2)+'" height="'+(r*2)+'" viewBox="0 0 '+(r*2)+' '+(r*2)+'"><circle cx="'+r+'" cy="'+r+'" r="'+r+'" fill="'+c+'"/></svg>');}
function markerIcon(label,active){
  var style=cfg.map.markerStyle||'pill';
  if(style==='google')return null;
  var c=getMC(active),lbl=cfg.map.markerLabel==='none'?'':(label||'');
  if(style==='dot'){var r=active?10:8;return{url:dotSvg(c),scaledSize:new google.maps.Size(r*2,r*2),anchor:new google.maps.Point(r,r)};}
  var fs=cfg.map.markerFontSize||13;
  var pH=lbl.length>2?10:8,pw=Math.max(32,lbl.length*(fs*0.6)+pH*2),ph=Math.max(26,fs+14);
  var shadowEnabled=active?cfg.map.markerActiveShadow!==false:cfg.map.markerShadow!==false;
  var pad=shadowEnabled?8:0;
  var sw=pw+pad*2,sh=ph+pad*2;
  /* anchor : pointe en bas au centre du pill (pas du SVG total avec padding) */
  return{url:pillSvg(active?(cfg.map.markerActiveBackground||c):'#fff',active?(cfg.map.markerActiveText||'#111'):'#111',lbl,!active,active),scaledSize:new google.maps.Size(sw,sh),anchor:new google.maps.Point(sw/2,ph+pad)};
}

/* ── API Maps + clusterer ── */
function loadMapsAPI(){if(cfg.map.shared&&window.CollectionBlocksMap)return window.CollectionBlocksMap.load({apiKey:cfg.apiKey||undefined});if(window.google&&window.google.maps)return Promise.resolve();if(mapsApiPromise)return mapsApiPromise;mapsApiPromise=new Promise(function(resolve,reject){var cb='__locatorReady_'+Date.now();window[cb]=function(){delete window[cb];resolve();};var s=document.createElement('script');s.src='https://maps.googleapis.com/maps/api/js?key='+encodeURIComponent(cfg.apiKey)+'&callback='+cb+'&loading=async';s.async=true;s.onerror=function(){mapsApiPromise=null;reject(new Error('Google Maps inaccessible'));};document.head.appendChild(s);});return mapsApiPromise;}
function loadClusterer(){if(window.markerClusterer)return Promise.resolve();if(clustererPromise)return clustererPromise;clustererPromise=new Promise(function(resolve){var s=document.createElement('script');s.src='https://unpkg.com/@googlemaps/markerclusterer/dist/index.min.js';s.onload=function(){resolve();};s.onerror=function(){clustererPromise=null;resolve();};document.head.appendChild(s);});return clustererPromise;}

/* ── Contrôles + skeleton ── */
function buildControls(zones,total,activeZone,searchValue){
  var f='';
  if(cfg.showZoneFilter&&zones.length){
    var allLabel=(cfg.i18n&&cfg.i18n.allZones)||getI18n(cfg).allZones;
    var filterLabel=cfg.filterLabel||'Filtrer';
    if(cfg.filterMode==='buttons'){
      /* Boutons pill — même apparence que Query Block (qb-filter-btn) */
      var btns='';
      zones.forEach(function(z){var active=z===activeZone?' '+CLS_FILTER_BTN_ACTIVE:'';btns+='<button class="'+escHtml(CLS_FILTER_BTN+active)+'" data-zone="'+escHtml(z)+'" type="button">'+escHtml(z)+'</button>';});
      f='<div class="'+escHtml(CLS_FILTER_GROUP+' '+CLS_FILTER_BUTTONS)+'">'+btns+'</div>';
    }
    if(cfg.filterMode!=='buttons'||cfg.compactControls){
      /* Dropdown (défaut) */
      var opts=['<option value="">'+escHtml(allLabel)+'</option>']
        .concat(zones.map(function(z){return'<option value="'+escHtml(z)+'"'+(z===activeZone?' selected':'')+'>'+escHtml(z)+'</option>';})).join('');
      var outside=cfg.filterLabelPosition==='outside';
      var filterId='';
      if(outside){
        do{filterId='cb-lb-filter-'+(++nextFilterId);}while(document.getElementById(filterId));
      }
      var dropdown='<div class="'+escHtml((outside?'':CLS_FILTER_GROUP+' ')+CLS_FILTER_WRAP)+'">'
        +'<select class="'+escHtml(CLS_FILTER_SELECT)+'" '+(outside?'id="'+filterId+'"':'aria-label="'+escHtml(filterLabel)+'"')+'>'+opts+'</select>'
        +'<span class="'+escHtml(CLS_FILTER_ICON)+'" aria-hidden="true">expand_more</span>'
        +'</div>';
      if(outside){
        dropdown='<div class="'+escHtml(CLS_FILTER_GROUP+' cb-filter-group--labeled lb-filter-group--labeled')+'">'
          +'<label class="cb-filter-label lb-filter-label" for="'+filterId+'">'+escHtml(filterLabel)+'</label>'+dropdown+'</div>';
      }
      if(cfg.filterMode==='buttons'&&cfg.compactControls){
        dropdown='<div class="cb-compact-filter lb-compact-filter">'+dropdown+'</div>';
      }
      f+=dropdown;
    }
  }
  if(cfg.showSearch){
    if(cfg.compactControls)f+='<button type="button" class="cb-search-toggle lb-search-toggle" aria-expanded="false" aria-label="'+escHtml(getI18n(cfg).searchPlaceholder)+'"><span class="cb-search-toggle__icon lb-search-toggle__icon" aria-hidden="true">search</span></button>';
    f+='<div class="'+escHtml(CLS_FILTER_GROUP+' cb-filter-group--search lb-filter-group--search')+'">'
      +'<input class="cb-filter-search lb-filter-search" type="search" value="'+escHtml(searchValue||'')+'" placeholder="'+escHtml(getI18n(cfg).searchPlaceholder)+'" aria-label="'+escHtml(getI18n(cfg).searchPlaceholder)+'">'
      +'</div>';
  }
  var countHtml=cfg.display.showCount!==false
    ?'<span class="'+escHtml(CLS_COUNTER)+'">'+getI18n(cfg).itemCount(total)+'</span>':'';
  return'<div class="'+escHtml(CLS_CONTROLS)+'">'+countHtml+f+'</div>';
}
   function renderCardsProgressive(list, items, count, done){
  var n = cfg.display.pageSize > 0 ? Math.min(count, items.length) : items.length;
  var batchSize = Math.max(1, Number(cfg.performance.domBatchSize || 8));
  var utils = getCollectionUtils();
  var index = 0;
  var renderToken = {};
  list.__lbRenderToken = renderToken;
  function isCurrent() { return list.__lbRenderToken === renderToken; }

  var extensions = getCollectionBlocks() && getCollectionBlocks().extensions;
  if (extensions) extensions.destroy(list);
  function complete() {
    if (!isCurrent()) return;
    if (extensions) extensions.sync(list, cfg.extensions, {
      blockPrefix: 'lb', paginated: cfg.display.pageSize > 0
    });
    if (typeof done === 'function') done(n);
    document.dispatchEvent(new CustomEvent('cb:locator-render', {
      detail:{root:list.closest('.lb-block')}
    }));
  }
  list.innerHTML = '';
  LOCATOR_RENDER_IMAGE_INDEX = 0;

  if(utils&&typeof utils.appendProgressiveDOM==='function'){
    return utils.appendProgressiveDOM(items.slice(0,n),list,function(item){
      var wrap=document.createElement('div');
      wrap.innerHTML=buildCardHTML(item);
      return wrap.firstElementChild;
    },{
      batchSize:batchSize,
      isCurrent:isCurrent,
      done:complete
    });
  }

  function appendBatch(){
    if (!isCurrent()) return;
    var html = '';
    var end = Math.min(index + batchSize, n);

    for (; index < end; index++) {
      html += buildCardHTML(items[index]);
    }

    list.insertAdjacentHTML('beforeend', html);

    if (index < n) {
      requestAnimationFrame(appendBatch);
    } else {
      complete();
    }
  }

  appendBatch();
}
function buildSkeleton(){var s='';for(var i=0;i<4;i++)s+='<div class="'+escHtml(CLS_CARD+' '+CLS_SKELETON_CARD)+'"><div class="'+escHtml(CLS_MEDIA)+'"></div><div class="'+escHtml(CLS_BODY)+'"><div class="lb-skeleton-line" style="width:20%"></div><div class="lb-skeleton-line" style="width:70%"></div><div class="lb-skeleton-line" style="width:45%"></div></div></div>';return s;}

/* ── Instance ── */
function createInstance(root,allItems,fetchMoreItems,sourceComplete){
  var map,markers={},clusterer=null,activeId=null,activePopup=null,activeZone='',activeSearch='';
  var routePlaces=[],routeSignature='',highlighted=new Set();
  function routeMember(item){
    return routePlaces.some(function(place){
      return place.id===item.id || (place.venueKey&&place.venueKey===item.venueKey) ||
        (Number.isFinite(+place.lat)&&Number.isFinite(+place.lng)&&
        Math.abs(place.lat-item.lat)<0.00001&&Math.abs(place.lng-item.lng)<0.00001);
    });
  }
  function setRouteSelection(items){
    var signature=JSON.stringify((items||[]).map(function(item){return [item.id,item.venueKey,item.lat,item.lng];}));
    if(signature===routeSignature)return;
    routeSignature=signature;routePlaces=(items||[]).slice();
    var enabled=cfg.map.routeFocus&&routePlaces.length>=2;
    root.classList.toggle('cb-block--route-focused',!!enabled);
    root.classList.toggle('lb-block--route-focused',!!enabled);
    Object.keys(markers).forEach(function(id){updateMarker(id,id===activeId||highlighted.has(id));});
  }
  var urlState=cfg.urlState && cfg.urlState.enabled!==false ? cfg.urlState : null;
  var filterParam=urlState && (urlState.filter || 'categorie');
  var searchParam=urlState && (urlState.search || 'recherche');
  function readFilterURL(){
    if(!urlState)return;
    var params=new URLSearchParams(window.location.search);
    activeZone=params.get(filterParam)||'';
    activeSearch=(params.get(searchParam)||'').trim();
  }
  function writeFilterURL(){
    if(!urlState)return;
    var url=new URL(window.location.href);
    [[filterParam,activeZone],[searchParam,activeSearch]].forEach(function(pair){
      if(pair[1])url.searchParams.set(pair[0],pair[1]);else url.searchParams.delete(pair[0]);
    });
    window.history.replaceState(window.history.state,'',url.href);
  }
  readFilterURL();
  var mapTouched=false;
  var requestedPlace=null, focusedPlace=null, deepLinkOpened=false;
  var keepDirectory=cfg.deepLink && cfg.deepLink.filterList===false;
  if(cfg.deepLink){
    var params=new URLSearchParams(window.location.search);
    requestedPlace={venue:params.get('venue'),id:params.get('item'),
      lat:params.get('lat'),lng:params.get('lng'),title:params.get('place')||''};
  }
  function findRequestedPlace(){
    if(!requestedPlace)return null;
    return allItems.find(function(item){
      return requestedPlace.venue ? item.venueKey===requestedPlace.venue
        : requestedPlace.id && item.id===requestedPlace.id;
    })||null;
  }
  function openRequestedPlace(){
    if(!requestedPlace||deepLinkOpened)return;
    var item=findRequestedPlace();
    if(!item && requestedPlace.lat!==null && requestedPlace.lng!==null &&
        requestedPlace.lat.trim()!=='' && requestedPlace.lng.trim()!==''){
      var lat=Number(requestedPlace.lat),lng=Number(requestedPlace.lng);
      if(Number.isFinite(lat)&&Number.isFinite(lng)&&Math.abs(lat)<=90&&Math.abs(lng)<=180){
        item={id:'cb-native-place',lat:lat,lng:lng,title:requestedPlace.title,
          categories:[],zones:[],tags:[],url:'',imageBase:''};
        createMarker(item);
      }
    }
    if(!item)return;
    deepLinkOpened=true;
    focusedPlace=item;
    if(!keepDirectory){
      currentItems=getFilteredItems();
      syncVisibleMarkers();
      renderList(currentItems,currentItems.length);
      syncControls();
    }else if(markers[item.id]){
      markers[item.id].marker.setVisible(true);
    }
    mapTouched=true;
    google.maps.event.addListenerOnce(map,'idle',function(){
      if(keepDirectory&&focusedPlace!==item)return;
      activate(item.id,true,{scrollCard:false});
      showPopup(item);
    });
    map.setCenter(markerPosition(item));
    map.setZoom(cfg.mapZoomOnSelect||16);
  }
  function clearFocusedPlace(){
    if(!focusedPlace)return;
    if(keepDirectory && activeId)updateMarker(activeId,false);
    focusedPlace=null;
    closePopup();
    activeId=null;
    if(markers['cb-native-place']){
      markers['cb-native-place'].marker.setMap(null);
      delete markers['cb-native-place'];
    }
    var url=new URL(window.location.href);
    ['venue','item','lat','lng','place'].forEach(function(key){url.searchParams.delete(key);});
    window.history.replaceState(window.history.state,'',url.href);
    if(keepDirectory)return;
    currentItems=getFilteredItems();
    syncVisibleMarkers();renderList(currentItems,currentItems.length);syncControls();
    fitItemsOnMap(currentItems,true);
  }

  var currentItems=allItems,visibleCount=cfg.display.pageSize>0?cfg.display.pageSize:allItems.length;
  var zones=collectZones(allItems);
  currentItems=getFilteredItems();

  function isMobileSheetActive(){
    return root.classList.contains('lb-block--sheet-active');
  }

  function collectZones(items){
    var out=[];
    (items||[]).forEach(function(i){getFilterValues(i).forEach(function(z){if(out.indexOf(z)===-1)out.push(z);});});
    out.sort();
    if(Array.isArray(cfg.filterOrder)&&cfg.filterOrder.length){
      var order=cfg.filterOrder.map(function(v){return String(v).toLowerCase();});
      out.sort(function(a,b){
        var ai=order.indexOf(String(a).toLowerCase());
        var bi=order.indexOf(String(b).toLowerCase());
        if(ai===-1)ai=9999;
        if(bi===-1)bi=9999;
        if(ai!==bi)return ai-bi;
        return String(a).localeCompare(String(b),'fr');
      });
    }
    return out;
  }

  function getFilterValues(item){
    return cfg.filterSource==='categories' ? (item.categories||[]) : (item.zones||[]);
  }

  function matchesSearch(item){
    if(!activeSearch)return true;
    var q=String(activeSearch).toLowerCase();
    return [item.title,item.lieu,item.numero].concat(item.categories||[],item.zones||[]).join(' ').toLowerCase().indexOf(q)!==-1;
  }

  function getFilteredItems(){
    if(focusedPlace&&!keepDirectory)return [focusedPlace];
    return allItems.filter(function(i){
      var filterOk=!activeZone||getFilterValues(i).indexOf(activeZone)!==-1;
      return filterOk&&matchesSearch(i);
    });
  }

  function zonesEqual(a,b){
    if(!a||!b||a.length!==b.length)return false;
    for(var i=0;i<a.length;i++)if(a[i]!==b[i])return false;
    return true;
  }

  function syncControls(){
    var controls=root.querySelector('.lb-controls');
    if(!controls)return;
    controls.outerHTML=buildControls(zones,allItems.length,activeZone,activeSearch);
    if(focusedPlace&&!keepDirectory){
      var controlsNow=root.querySelector('.lb-controls');
      var clear=document.createElement('button');
      clear.type='button';clear.className='cb-locator-reset lb-locator-reset';
      clear.textContent=cfg.deepLink.clearLabel||'Voir tous les lieux';
      clear.addEventListener('click',clearFocusedPlace);
      controlsNow.appendChild(clear);
    }
    bindControls();
  }

  function bindControls(){
    var sel=root.querySelector('.lb-filter-select');
    if(sel)sel.addEventListener('change',function(){
      root.querySelectorAll('.lb-filter-btn').forEach(function(btn){
        removeClasses(btn,CLS_FILTER_BTN_ACTIVE);
        if(btn.dataset.zone===sel.value)addClasses(btn,CLS_FILTER_BTN_ACTIVE);
      });
      applyFilter(sel.value);
    });
    var search=root.querySelector('.lb-filter-search');
    if(search)search.addEventListener('input',function(){applySearch(search.value);});
    var toggle=root.querySelector('.lb-search-toggle');
    if(toggle){
      var controls=root.querySelector('.lb-controls');
      function showSearch(open,focus){
        controls.classList.toggle('cb-controls--search-open',open);
        controls.classList.toggle('lb-controls--search-open',open);
        toggle.setAttribute('aria-expanded',String(open));
        toggle.querySelector('span').textContent=open?'close':'search';
        if(focus&&search)search.focus();
      }
      showSearch(!!activeSearch,false);
      toggle.addEventListener('click',function(){
        var open=toggle.getAttribute('aria-expanded')!=='true';
        if(!open&&search){search.value='';applySearch('');}
        showSearch(open,open);
      });
      if(search)search.addEventListener('keydown',function(event){
        if(event.key==='Escape'){search.value='';applySearch('');showSearch(false,false);toggle.focus();}
      });
    }
    root.querySelectorAll('.lb-filter-btn').forEach(function(btn){
      btn.addEventListener('click',function(){
        var zone=btn.dataset.zone||'';
        var isAlreadyActive=btn.classList.contains('lb-filter-btn--active');
        root.querySelectorAll('.lb-filter-btn').forEach(function(b){removeClasses(b, CLS_FILTER_BTN_ACTIVE);});
        if(!isAlreadyActive){addClasses(btn, CLS_FILTER_BTN_ACTIVE);}else{zone='';}
        if(sel)sel.value=zone;
        applyFilter(zone);
      });
    });
  }

  function setupMobileSheet(){
    if(!cfg.mobileSheet||cfg.mobileSheet.enabled===false)return;

    var inner=root.querySelector('.lb-block__inner');
    var sidebar=root.querySelector('.lb-sidebar');
    if(!inner||!sidebar)return;

    root.removeAttribute('data-cb-classes');
    if(cfg.classes&&cfg.classes.block)addClasses(root, cfg.classes.block);
    addClasses(root,'cb-block--sheet lb-block--sheet');
    addClasses(inner,'cb-sheet lb-sheet');

    var breakpoint=Math.max(320,Number(cfg.mobileSheet.breakpoint||1024));
    var mq=window.matchMedia?window.matchMedia('(max-width: '+(breakpoint-1)+'px)'):null;
    if(!sidebar.id)sidebar.id='lb-sheet-'+(cfg.key||'locator')+'-'+Math.random().toString(36).slice(2,8);
    sidebar.setAttribute('role','region');
    sidebar.setAttribute('aria-label',(cfg.i18n&&cfg.i18n.mobileSheetLabel)||'Liste des lieux');

    var handle=sidebar.querySelector('.lb-sheet-handle');
    if(!handle){
      handle=document.createElement('button');
      handle.className='cb-sheet-handle lb-sheet-handle';
      handle.type='button';
      handle.innerHTML='<span class="cb-sheet-handle__bar lb-sheet-handle__bar" aria-hidden="true"></span>';
      sidebar.insertBefore(handle,sidebar.firstChild);
    }
    handle.setAttribute('aria-controls',sidebar.id);

    var states=['collapsed','mid','expanded'];
    var state=states.indexOf(cfg.mobileSheet.initial)!==-1?cfg.mobileSheet.initial:'collapsed';
    var isActive=false;
    var suppressClick=false;

    function getViewportHeight(){
      return (window.visualViewport&&window.visualViewport.height)||window.innerHeight||700;
    }

    function updateViewportVars(){
      var viewportHeight=getViewportHeight();
      root.style.setProperty('--locator-sheet-viewport-height',Math.round(viewportHeight)+'px');
      root.style.setProperty('--locator-sheet-collapsed',Math.round(stateVisible('collapsed'))+'px');
      root.style.setProperty('--locator-sheet-mid',Math.round(stateVisible('mid'))+'px');
      root.style.setProperty('--locator-sheet-expanded',Math.round(stateVisible('expanded'))+'px');
    }

    function getInnerHeight(){
      var rect=inner.getBoundingClientRect();
      return rect.height||getViewportHeight();
    }

    function stateVisible(targetState){
      var h=getInnerHeight();
      if(targetState==='expanded')return Math.max(160,Math.min(h-16,h*Number(cfg.mobileSheet.expandedHeight||1)));
      if(targetState==='mid')return Math.max(140,Math.min(h-16,h*Number(cfg.mobileSheet.midHeight||0.4)));
      return Math.max(44,Number(cfg.mobileSheet.collapsedHeight||56));
    }

    function refreshMap(){
      if(!map||!window.google||!google.maps||!google.maps.event)return;
      window.setTimeout(function(){
        var center=map.getCenter&&map.getCenter();
        google.maps.event.trigger(map,'resize');
        if(center&&map.setCenter)map.setCenter(center);
      },260);
    }

    function setState(nextState){
      if(states.indexOf(nextState)===-1)nextState='collapsed';
      state=nextState;
      updateViewportVars();
      states.forEach(function(s){removeClasses(root,'cb-block--sheet-'+s+' lb-block--sheet-'+s);});
      addClasses(root,'cb-block--sheet-'+state+' lb-block--sheet-'+state);
      root.setAttribute('data-lb-sheet-state',state);
      handle.setAttribute('aria-expanded',state==='collapsed'?'false':'true');
      handle.setAttribute('aria-label',state==='expanded'?'Réduire la liste':'Agrandir la liste');
      sidebar.style.removeProperty('--lb-sheet-visible');
      refreshMap();
    }

    function nextTapState(){
      if(state==='collapsed')return 'mid';
      if(state==='mid')return 'expanded';
      return 'collapsed';
    }

    function toggleSheetFromTap(){
      setState(nextTapState());
    }

    function nearestState(visible){
      var best=states[0],bestDist=Infinity;
      states.forEach(function(s){
        var d=Math.abs(stateVisible(s)-visible);
        if(d<bestDist){best=s;bestDist=d;}
      });
      return best;
    }

    handle.addEventListener('click',function(){
      if(!isActive)return;
      if(suppressClick){
        suppressClick=false;
        return;
      }
      toggleSheetFromTap();
    });

    handle.addEventListener('pointerdown',function(event){
      if(!isActive)return;
      if(event.button!=null&&event.button!==0)return;

      updateViewportVars();
      var startY=event.clientY;
      var startVisible=stateVisible(state);
      var maxVisible=stateVisible('expanded');
      var minVisible=stateVisible('collapsed');
      var moved=false;

      addClasses(root,'cb-block--sheet-dragging lb-block--sheet-dragging');
      handle.setPointerCapture&&handle.setPointerCapture(event.pointerId);

      function move(e){
        if(Math.abs(e.clientY-startY)>6)moved=true;
        var next=Math.max(minVisible,Math.min(maxVisible,startVisible-(e.clientY-startY)));
        sidebar.style.setProperty('--lb-sheet-visible',next+'px');
        e.preventDefault();
      }

      function end(e){
        removeClasses(root,'cb-block--sheet-dragging lb-block--sheet-dragging');
        handle.releasePointerCapture&&handle.releasePointerCapture(event.pointerId);
        var next=Math.max(minVisible,Math.min(maxVisible,startVisible-(e.clientY-startY)));
        window.removeEventListener('pointermove',move);
        window.removeEventListener('pointerup',end);
        window.removeEventListener('pointercancel',end);
        suppressClick=moved;
        setState(nearestState(next));
      }

      window.addEventListener('pointermove',move,{passive:false});
      window.addEventListener('pointerup',end);
      window.addEventListener('pointercancel',end);
    });

    function setActive(nextActive){
      isActive=!!nextActive;
      if(isActive){
        addClasses(root,'cb-block--sheet-active lb-block--sheet-active');
        handle.removeAttribute('aria-hidden');
        handle.removeAttribute('tabindex');
        setState(state);
      }else{
        removeClasses(root,'cb-block--sheet-active lb-block--sheet-active cb-block--sheet-dragging lb-block--sheet-dragging');
        states.forEach(function(s){removeClasses(root,'cb-block--sheet-'+s+' lb-block--sheet-'+s);});
        root.removeAttribute('data-lb-sheet-state');
        handle.setAttribute('aria-hidden','true');
        handle.setAttribute('tabindex','-1');
        handle.setAttribute('aria-expanded','false');
        sidebar.style.removeProperty('--lb-sheet-visible');
        refreshMap();
      }
    }

    function syncActive(){
      updateViewportVars();
      setActive(!mq||mq.matches);
    }

    if(mq){
      if(typeof mq.addEventListener==='function')mq.addEventListener('change',syncActive);
      else if(typeof mq.addListener==='function')mq.addListener(syncActive);
    }
    window.addEventListener('resize',syncActive);
    if(window.visualViewport)window.visualViewport.addEventListener('resize',syncActive);
    syncActive();
  }

  function buildMap(c){
    var controlPosition=google.maps&&google.maps.ControlPosition;
    var topRight=controlPosition&&controlPosition.RIGHT_TOP;
    var configuredMapId=(cfg.map&&cfg.map.mapId)||cfg.mapId||(cfg.mapOptions&&cfg.mapOptions.mapId)||null;
    var configuredStyle=(cfg.map&&cfg.map.style)||cfg.mapStyle||null;
    var resolvedStyle=configuredStyle==='clean'?clean:(Array.isArray(configuredStyle)?configuredStyle:null);
    var o=Object.assign({
      center:cfg.mapCenter||{lat:48.8566,lng:2.3522},
      zoom:cfg.mapZoom||12,
      mapId:configuredMapId||undefined,
      zoomControl:true,
      zoomControlOptions:topRight?{position:topRight}:undefined,
      mapTypeControl:false,
      streetViewControl:false,
      panControl:false,
      rotateControl:false,
      scaleControl:false,
      cameraControl:false,
      fullscreenControl:true,
      fullscreenControlOptions:topRight?{position:topRight}:undefined,
      gestureHandling:'greedy',
      clickableIcons:false
    },cfg.mapOptions||{});
    if(configuredMapId){
      delete o.styles;
      o.mapId=configuredMapId;
    }else if(resolvedStyle){
      o.styles=resolvedStyle;
    }
    if(cfg.map.shared&&window.CollectionBlocksMap){
      o=window.CollectionBlocksMap.options(cfg.map,o);
    }
    map=new google.maps.Map(c,o);
    map.addListener('click',function(){mapTouched=true;closePopup();});
    map.addListener('dragstart',function(){mapTouched=true;});
    if(c){
      ['wheel','touchstart','pointerdown'].forEach(function(type){
        c.addEventListener(type,function(){mapTouched=true;},{passive:true});
      });
    }
    /* updateListOnMapMove doit être dans map:{} dans la config, pas à la racine */
   if(cfg.map.updateListOnMapMove)map.addListener('idle',function(){
  var b=map.getBounds();
  if(!b)return;

  var v=currentItems.filter(function(i){
    return b.contains(new google.maps.LatLng(i.lat,i.lng));
  });

  var list=root.querySelector('.lb-grid');
  if(!list)return;

  renderCardsProgressive(list, v, v.length, function(){
    bindCards();
  });
});
  }
  function markerPosition(item){return{lat:item.markerLat||item.lat,lng:item.markerLng||item.lng};}
  function fitItemsOnMap(items,force){
    if(!map||!Array.isArray(items)||!items.length)return;
    if(mapTouched&&!force)return;
    if(cfg.mapCenter&&cfg.mapZoom){
      if(force||!mapTouched){
        map.setCenter(cfg.mapCenter);
        map.setZoom(cfg.mapZoom);
      }
      return;
    }
    var bounds=new google.maps.LatLngBounds();
    items.forEach(function(i){bounds.extend({lat:i.lat,lng:i.lng});});
    map.fitBounds(bounds,{padding:60});
  }
  function showPopup(item){if(!cfg.map.popup||!item)return;closePopup();defineCustomPopup();activePopup=new CustomPopup(new google.maps.LatLng(item.markerLat||item.lat,item.markerLng||item.lng),item);activePopup.setMap(map);}
  function closePopup(){if(activePopup){activePopup.setMap(null);activePopup=null;}}
  function createMarker(item){var icon=markerIcon(item.numero,false);var useCluster=cfg.map.clustering&&window.markerClusterer;var o={position:markerPosition(item),map:useCluster?null:map,title:item.title};if(icon!==null)o.icon=icon;var m=new google.maps.Marker(o);m.addListener('click',function(){var sheetActive=isMobileSheetActive();activate(item.id,!sheetActive,{scrollCard:!sheetActive});showPopup(item);});markers[item.id]={marker:m,item:item};
    m.addListener('mouseover',function(){highlighted.add(item.id);updateMarker(item.id,true);});
    m.addListener('mouseout',function(){highlighted.delete(item.id);updateMarker(item.id,item.id===activeId);});
    updateMarker(item.id,item.id===activeId);return m;}
  function addAllMarkers(){var ml=allItems.map(function(i){return createMarker(i);});if(cfg.map.clustering&&window.markerClusterer)clusterer=new markerClusterer.MarkerClusterer({map:map,markers:ml,algorithm:new markerClusterer.GridAlgorithm({maxDistance:40})});}
  function addMissingMarkers(items){
    var ml=[];
    items.forEach(function(i){if(!markers[i.id])ml.push(createMarker(i));});
    if(cfg.map.clustering&&ml.length){
      if(clusterer&&typeof clusterer.addMarkers==='function')clusterer.addMarkers(ml);
      else ml.forEach(function(m){m.setMap(map);});
    }
  }
  function syncMarkerPositions(items){
    items.forEach(function(i){
      if(markers[i.id]&&typeof markers[i.id].marker.setPosition==='function'){
        markers[i.id].item=i;
        markers[i.id].marker.setPosition(markerPosition(i));
      }
    });
  }
  function updateMarker(id,a){
    if(!markers[id])return;
    var entry=markers[id],chosen=routeMember(entry.item),focus=cfg.map.routeFocus;
    var muted=focus&&routePlaces.length>=2&&!chosen&&!a;
    var opacity=focus&&Number.isFinite(focus.opacity)?Math.max(.1,Math.min(1,focus.opacity)):.3;
    var icon=markerIcon(entry.item.numero,a);
    if(icon!==null)entry.marker.setIcon(icon);
    if(entry.marker.setOpacity)entry.marker.setOpacity(muted?opacity:1);
    entry.marker.setZIndex(a?999:chosen?100:0);
  }
  function activate(id,pan,opts){
    opts=opts||{};
    if(activeId===id)return;
    if(keepDirectory&&focusedPlace&&id!==focusedPlace.id){
      const previous=focusedPlace.id;
      clearFocusedPlace();
      const oldCard=root.querySelector('.lb-card[data-item-id="'+previous+'"]');
      if(oldCard)removeClasses(oldCard,'is-active cb-card--active lb-card--active');
    }
    if(activeId){updateMarker(activeId,false);var prev=root.querySelector('.lb-card[data-item-id="'+activeId+'"]');if(prev){prev.classList.remove('is-active');prev.classList.remove('cb-card--active');prev.classList.remove('lb-card--active');}}
    activeId=id;updateMarker(id,true);
    var card=root.querySelector('.lb-card[data-item-id="'+id+'"]');
    if(card){card.classList.add('is-active');card.classList.add('cb-card--active');card.classList.add('lb-card--active');if(opts.scrollCard!==false)card.scrollIntoView({behavior:'smooth',block:'nearest'});}
    if(pan&&markers[id]){
      mapTouched=true;
      map.panTo(markerPosition(markers[id].item));
      if(map.getZoom()<cfg.mapZoomOnSelect)map.setZoom(cfg.mapZoomOnSelect);
      /* Compenser la hauteur du popup (environ popup + marker + marge) */
      var popupH = cfg.map.popup ? 280 : 0;
      if(popupH > 0) setTimeout(function(){ map.panBy(0, -(popupH/2)); }, 50);
    }
  }
  function bindCards(){root.querySelectorAll('.lb-card:not(.lb-card--skeleton)').forEach(function(card){
    var id=card.dataset.itemId;
    if(card.dataset.lbInteractions)return;card.dataset.lbInteractions='true';
    /* Hover : allume le marker correspondant */
    function highlight(){highlighted.add(id);updateMarker(id,true);}
    function unhighlight(){if(card.matches(':hover')||card.contains(document.activeElement))return;highlighted.delete(id);updateMarker(id,id===activeId);}
    card.addEventListener('mouseenter',highlight);
    card.addEventListener('mouseleave',unhighlight);
    card.addEventListener('focusin',highlight);
    card.addEventListener('focusout',function(){requestAnimationFrame(unhighlight);});
    if(!cfg.display.cardClickable){
      /* Mode par défaut : clic → active carte + popup (navigation via card-link) */
      card.addEventListener('click',function(e){
        if(e.target.closest('a,button,input,select,textarea'))return;
        activate(id,true);showPopup(markers[id]&&markers[id].item);
      });
    } else {
      /* Mode cardClickable : card = <a>, clic navigue.
         On active quand même le marker au clic pour feedback visuel. */
      card.addEventListener('click',function(){activate(id,false);});
    }
  });}
  function renderList(items,count){
    var list=root.querySelector('.lb-grid');if(!list)return;
    var n=cfg.display.pageSize>0?Math.min(count,items.length):items.length;
    renderCardsProgressive(list, items, count, function(){
  bindCards();
  if(activeId){
    list.querySelectorAll('[data-item-id]').forEach(function(card){
      var active=card.getAttribute('data-item-id')===activeId;
      ['is-active','cb-card--active','lb-card--active'].forEach(function(name){
        card.classList.toggle(name,active);
      });
    });
  }
});
    var lw=root.querySelector('.lb-footer');if(lw)lw.remove();
    if(cfg.display.pageSize>0&&items.length>n){var sb=root.querySelector('.lb-sidebar');if(sb){sb.insertAdjacentHTML('beforeend','<div class="'+escHtml(CLS_LOAD_MORE_WRAP)+'"><button class="'+escHtml(CLS_LOAD_MORE)+'" type="button">Voir plus</button></div>');var btn=sb.querySelector('.lb-load-more');if(btn)btn.addEventListener('click',async function(){
  visibleCount = Math.min(visibleCount + cfg.display.pageSize, items.length);

  if(typeof fetchMoreItems === 'function' && visibleCount >= items.length){
    try{
      var result = await fetchMoreItems();
      if(result&&result.dataComplete!==undefined)sourceComplete=result.dataComplete;
      var nextItems = Array.isArray(result) ? result : (result && result.items);

      if(Array.isArray(nextItems)&&nextItems.length>allItems.length){
        allItems = nextItems;
        addMissingMarkers(allItems);
        syncMarkerPositions(allItems);
        var nextZones=collectZones(allItems);
        if(!zonesEqual(zones,nextZones)){zones=nextZones;syncControls();}
        currentItems = getFilteredItems();
        items = currentItems;
      }
    }catch(err){
      log('Fetch more failed:', err);
    }
  }

  renderList(items, visibleCount);
});}}
  }
  function applyFilter(zone){clearFocusedPlace();closePopup();activeZone=zone||'';writeFilterURL();currentItems=getFilteredItems();visibleCount=cfg.display.pageSize>0?cfg.display.pageSize:currentItems.length;renderList(currentItems,visibleCount);allItems.forEach(function(i){if(!markers[i.id])return;markers[i.id].marker.setVisible(currentItems.some(function(ci){return ci.id===i.id;}));});if(currentItems.length&&activeZone){var b=new google.maps.LatLngBounds();currentItems.forEach(function(i){b.extend({lat:i.lat,lng:i.lng});});map.fitBounds(b,{padding:60});}}
  function applySearch(value){clearFocusedPlace();closePopup();activeSearch=String(value||'').trim();writeFilterURL();currentItems=getFilteredItems();visibleCount=cfg.display.pageSize>0?cfg.display.pageSize:currentItems.length;renderList(currentItems,visibleCount);allItems.forEach(function(i){if(!markers[i.id])return;markers[i.id].marker.setVisible(currentItems.some(function(ci){return ci.id===i.id;}));});}
  function syncVisibleMarkers(){
    var visibleIds={};
    currentItems.forEach(function(i){visibleIds[i.id]=true;});
    Object.keys(markers).forEach(function(id){
      markers[id].marker.setVisible(!!visibleIds[id] ||
        !!(keepDirectory&&focusedPlace&&String(focusedPlace.id)===id));
    });
  }
  function setItems(nextItems,complete){
    if(complete!==undefined)sourceComplete=complete;
    if(!Array.isArray(nextItems)||!nextItems.length)return;
    allItems=nextItems;
    addMissingMarkers(allItems);
    syncMarkerPositions(allItems);
    var nextZones=collectZones(allItems);
    if(!zonesEqual(zones,nextZones)){
      zones=nextZones;
      if(activeZone&&zones.indexOf(activeZone)===-1)activeZone='';
      syncControls();
    }else{
      var counter=root.querySelector('.lb-counter');
      if(counter)counter.textContent=getI18n(cfg).itemCount(allItems.length);
    }
    currentItems=getFilteredItems();
    visibleCount=cfg.display.pageSize>0?Math.min(Math.max(visibleCount,cfg.display.pageSize),currentItems.length):currentItems.length;
    syncVisibleMarkers();
    renderList(currentItems,visibleCount);
    if(!activeZone)fitItemsOnMap(currentItems,false);
    openRequestedPlace();
  }

  /* En mode grid, la structure HTML est identique au mode list.
     Le CSS gère l'affichage : liste=grille multi-colonnes, carte=côté droit.
     --locator-grid-list-width contrôle la proportion (défaut: 50%). */
  var lc=cfg.layout==='grid'?' '+CLS_INNER_GRID:' '+CLS_INNER_LIST;
  var blockClass=cfg.classes&&cfg.classes.block?cfg.classes.block:'';
  addClasses(root, CLS_BLOCK+' '+CLS_BLOCK_READY+' '+blockClass);
  if(cfg.compactControls)addClasses(root,'cb-block--compact-controls lb-block--compact-controls');
  removeClasses(root, CLS_BLOCK_LOADING);
  root.removeAttribute('data-cb-classes');
  root.innerHTML='<div class="'+escHtml(CLS_INNER+lc)+'"><div class="'+escHtml(CLS_SIDEBAR)+'">'+buildControls(zones,allItems.length,activeZone,activeSearch)+'<div class="'+escHtml(listClass())+'"></div></div><div class="'+escHtml(CLS_MAP_WRAP)+'"><div class="'+escHtml(CLS_MAP)+'"></div></div></div>';
  var instance={root:root,config:cfg,setItems:setItems,setRouteSelection:setRouteSelection,
    getItems:function(){return allItems.slice();},
    getMap:function(){return map;},
    isComplete:function(){return !!sourceComplete;}};
  locatorInstances.set(root,instance);
  setupMobileSheet();
  buildMap(root.querySelector('.lb-map'));addAllMarkers();
  fitItemsOnMap(currentItems,true);
  syncVisibleMarkers();
  renderList(currentItems,visibleCount);
  bindControls();
  openRequestedPlace();
  if(urlState)window.addEventListener('popstate',function onFilterHistory(){
    if(!root.isConnected){window.removeEventListener('popstate',onFilterHistory);return;}
    clearFocusedPlace();readFilterURL();closePopup();
    currentItems=getFilteredItems();
    visibleCount=cfg.display.pageSize>0?cfg.display.pageSize:currentItems.length;
    renderList(currentItems,visibleCount);syncVisibleMarkers();syncControls();
    fitItemsOnMap(currentItems,true);
  });
  document.dispatchEvent(new CustomEvent('cb:locator-ready',{detail:{instance:instance}}));
  log('Instance:',allItems.length,'marqueurs');
  return instance;
}

/* ── Init ── */
async function init(){
  var roots=Array.from(document.querySelectorAll(cfg.target));
  log('Init —',roots.length,'conteneur(s)');if(!roots.length)return;
  roots.forEach(function(r){
    addClasses(r, CLS_BLOCK+' '+CLS_BLOCK_LOADING);
    if(cfg.classes&&cfg.classes.block)addClasses(r, cfg.classes.block);
    r.setAttribute('data-cb-key', cfg.key || 'locator');
    r.setAttribute('data-lb-key', cfg.key || 'locator');
    if(cfg.label){
      r.setAttribute('data-cb-label', cfg.label);
      r.setAttribute('data-lb-label', cfg.label);
    }
    r.removeAttribute('data-cb-classes');
  });
  if(!cfg.apiKey&&!(cfg.map.shared&&window.COLLECTION_BLOCKS_MAP_CONFIG&&window.COLLECTION_BLOCKS_MAP_CONFIG.apiKey)){roots.forEach(function(r){removeClasses(r, CLS_BLOCK_LOADING);addClasses(r, CLS_BLOCK_READY);r.innerHTML='<p class="'+escHtml(CLS_ERROR)+'">apiKey manquant</p>';});return;}
  roots.forEach(function(r){r.innerHTML='<div class="'+escHtml(CLS_INNER+' '+(cfg.layout==='grid'?CLS_INNER_GRID:CLS_INNER_LIST))+'"><div class="'+escHtml(CLS_SIDEBAR)+'"><div class="'+escHtml(listClass())+'">'+buildSkeleton()+'</div></div><div class="'+escHtml(CLS_MAP_WRAP)+'"><div class="'+escHtml(CLS_MAP+' '+CLS_MAP_LOADING)+'"></div></div></div>';});
  try{
    var initialMaxPages = cfg.performance.maxPages || 1;
    var loaders=[fetchItemsState(initialMaxPages),loadMapsAPI()];if(cfg.map.clustering)loaders.push(loadClusterer());
    var results=await Promise.all(loaders);var itemState=results[0];var items=itemState.items||[];log('Items:',items.length);
    var loadedMaxPages = initialMaxPages;
    var progressiveMaxPages = cfg.performance.progressiveMaxPages || 'all';
    var sourceComplete = !!(itemState.complete || itemState.fetchError);
    var dataComplete = !!itemState.complete && !itemState.fetchError;
    var isFetchingMore = false;

    if(cfg.performance.filterIndex !== false && !sourceComplete){
      try{
        var completeState = await fetchItemsState(cfg.performance.filterIndexMaxPages || progressiveMaxPages || 'all');
        if(completeState && Array.isArray(completeState.items) && completeState.items.length >= items.length){
          items = completeState.items;
          loadedMaxPages = completeState.pagesLoaded || loadedMaxPages;
          sourceComplete = !!(completeState.complete || completeState.fetchError);
          dataComplete = !!completeState.complete && !completeState.fetchError;
        }
      }catch(filterErr){
        log('Filter index failed:', filterErr);
      }
    }

    if(!items.length){roots.forEach(function(r){removeClasses(r, CLS_BLOCK_LOADING);addClasses(r, CLS_BLOCK_READY);r.innerHTML='<p class="'+escHtml(CLS_ERROR)+'">'+getI18n(cfg).noResults+'</p>';});return;}

async function fetchMoreItems(){
  if(sourceComplete || isFetchingMore){
    return {items:items, changed:false, complete:sourceComplete, dataComplete:dataComplete};
  }

  if(progressiveMaxPages !== 'all' && Number(loadedMaxPages) >= Number(progressiveMaxPages)){
    sourceComplete = true;
    return {items:items, changed:false, complete:sourceComplete};
  }

  isFetchingMore = true;

  try{
    loadedMaxPages = progressiveMaxPages === 'all'
      ? Number(loadedMaxPages || 1) + 1
      : Math.min(Number(loadedMaxPages || 1) + 1, Number(progressiveMaxPages));

    var nextState = await fetchItemsState(loadedMaxPages);
    var more = nextState.items || [];
    var changed = more.length > items.length;
    sourceComplete = !!(nextState.complete || nextState.fetchError);
    dataComplete = !!nextState.complete && !nextState.fetchError;

    if(changed){
      items = more;
    }

    return {items:items, changed:changed, complete:sourceComplete, dataComplete:dataComplete};
  }finally{
    isFetchingMore = false;
  }
}

var instances=roots.map(function(r){return createInstance(r,items,fetchMoreItems,dataComplete);});

function completeInIdle(){
  if (typeof fetchMoreItems !== 'function') return;

  fetchMoreItems().then(function(result){
    if (!result) return;

    if (result.changed || result.dataComplete) {
      items = result.items || items;

      instances.forEach(function(instance){
        if(instance&&typeof instance.setItems==='function')instance.setItems(items,result.dataComplete);
      });
    }

    if (!result.complete && cfg.performance.progressiveMaxPages === 'all') {
      scheduleIdleCompletion();
    }
  }).catch(function(err){
    log('Idle fetch failed:', err);
  });
}

function scheduleIdleCompletion(){
  if ('requestIdleCallback' in window) {
    window.requestIdleCallback(completeInIdle, { timeout: 2000 });
  } else {
    window.setTimeout(completeInIdle, 800);
  }
}

if (cfg.performance.idleComplete === true || cfg.performance.idlePreload === true) {
  scheduleIdleCompletion();
}
  }catch(err){console.error('Locator Block:',err);roots.forEach(function(r){removeClasses(r, CLS_BLOCK_LOADING);addClasses(r, CLS_BLOCK_READY);r.innerHTML='<p class="'+escHtml(CLS_ERROR)+'">Erreur: '+escHtml(err.message)+'</p>';});}
}

function scheduleInit(){
  var roots=Array.from(document.querySelectorAll(cfg.target));
  log('Schedule —',roots.length,'conteneur(s)');
  if(!roots.length){
    var waitObserver=new MutationObserver(function(){
      roots=Array.from(document.querySelectorAll(cfg.target));
      if(!roots.length)return;
      waitObserver.disconnect();
      scheduleInit();
    });
    waitObserver.observe(document.documentElement,{childList:true,subtree:true});
    return;
  }

  if(cfg.performance.lazyInit===false||!('IntersectionObserver'in window)){
    init();
    return;
  }

  var started=false;
  var obs=new IntersectionObserver(function(entries){
    if(started)return;
    var hit=entries.some(function(e){return e.isIntersecting;});
    if(!hit)return;
    started=true;
    obs.disconnect();
    init();
  },{rootMargin:cfg.performance.lazyRootMargin||'1200px 0px'});

  roots.forEach(function(r){obs.observe(r);});
}

if(document.readyState==='loading'){
  document.addEventListener('DOMContentLoaded',scheduleInit,{once:true});
}else{
  scheduleInit();
}

}

function getLocatorConfigs(){
  if(Array.isArray(window.LOCATOR_BLOCK_CONFIGS)){
    return window.LOCATOR_BLOCK_CONFIGS;
  }

  return [];
}

getLocatorConfigs().forEach(function(locatorConfig){
  if(locatorConfig && locatorConfig.enabled !== false){
    setupLocatorBlock(locatorConfig);
  }
});

})();
