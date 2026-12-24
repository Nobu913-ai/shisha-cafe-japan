(function () {
  'use strict';

  var PHOTO_API_ENDPOINT = 'https://shisha-cafe-place-photo.shisha-cafe.workers.dev';
  var photoCache = {};
  var currentModalPhotoRequestId = 0;

  function escapeHtml(str) {
    var div = document.createElement('div');
    div.appendChild(document.createTextNode(str));
    return div.innerHTML;
  }

  function buildAttributionEl(attributions) {
    var wrap = document.createElement('div');
    wrap.className = 'shop-modal-photo-attribution';
    var text = '写真: Google Maps';
    var names = [];
    if (attributions && attributions.length) {
      for (var i = 0; i < attributions.length; i++) {
        if (attributions[i].displayName) names.push(attributions[i].displayName);
      }
    }
    if (names.length) {
      text += ' / 撮影: ' + names.join(', ');
    }
    wrap.textContent = text;
    return wrap;
  }

  function fetchShopPhoto(placeId, callback) {
    if (!placeId || !PHOTO_API_ENDPOINT) {
      callback(null);
      return;
    }
    if (photoCache[placeId]) {
      callback(photoCache[placeId]);
      return;
    }
    var requestId = ++currentModalPhotoRequestId;
    fetch(PHOTO_API_ENDPOINT + '?placeId=' + encodeURIComponent(placeId) + '&width=640')
      .then(function (res) { return res.ok ? res.json() : null; })
      .then(function (data) {
        if (requestId !== currentModalPhotoRequestId) return;
        if (data && data.photoUrl) {
          photoCache[placeId] = data;
          callback(data);
        } else {
          callback(null);
        }
      })
      .catch(function () {
        if (requestId !== currentModalPhotoRequestId) return;
        callback(null);
      });
  }

  function insertShopPhoto(photo, modalEl, shopName) {
    var existing = document.getElementById('shop-modal-photo-wrap');
    if (existing) existing.remove();
    if (!photo || !photo.photoUrl) return;
    var aiDesc = modalEl ? modalEl.querySelector('.shop-modal-ai-desc') : null;
    if (!aiDesc) return;
    var wrap = document.createElement('div');
    wrap.className = 'shop-modal-photo-wrap';
    wrap.id = 'shop-modal-photo-wrap';
    var img = document.createElement('img');
    img.className = 'shop-modal-photo';
    img.src = photo.photoUrl;
    img.alt = shopName ? shopName + 'の店舗写真' : '店舗写真';
    img.loading = 'lazy';
    wrap.appendChild(img);
    wrap.appendChild(buildAttributionEl(photo.attributions));
    aiDesc.parentNode.insertBefore(wrap, aiDesc);
  }

  /** 営業時間を曜日ごとに改行して表示（「、」「 / 」区切りや既存の改行に対応） */
  /** 「13時00分～5時00分」→「13:00〜翌5:00」。検索カード・店舗ページ（gen_shop_pages.py の clock_ranges）と同じ表記 */
  function clockRanges(text) {
    return text.replace(/(\d{1,2})時(\d{2})分\s*[～〜]\s*(\d{1,2})時(\d{2})分/g, function (_, h1, m1, h2, m2) {
      return h1 + ':' + m1 + '〜' + (+h2 * 60 + +m2 <= +h1 * 60 + +m1 ? '翌' : '') + h2 + ':' + m2;
    });
  }

  function formatHoursMultiline(text) {
    if (!text || typeof text !== 'string') return '';
    var t = clockRanges(text.trim());
    if (!t) return '';
    if (/\n/.test(t)) return t;
    if (t.indexOf('、') !== -1) {
      return t.split('、').map(function (s) { return s.trim(); }).filter(Boolean).join('\n');
    }
    if (t.indexOf(' / ') !== -1) {
      return t.split(' / ').map(function (s) { return s.trim(); }).filter(Boolean).join('\n');
    }
    return t;
  }

  var menuBtn = document.querySelector('.menu-btn');
  var nav = document.querySelector('.nav');
  if (menuBtn && nav) {
    menuBtn.addEventListener('click', function () {
      var expanded = menuBtn.getAttribute('aria-expanded') !== 'true';
      menuBtn.setAttribute('aria-expanded', expanded);
      nav.classList.toggle('is-open', expanded);
    });
  }

  function getInitialArea() {
    var params = new URLSearchParams(window.location.search);
    var area = params.get('area') || '';
    if (['tokyo', 'osaka', 'nagoya', 'fukuoka', 'other'].indexOf(area) !== -1) return area;
    return null;
  }

  function getInitialSubarea() {
    var params = new URLSearchParams(window.location.search);
    var sub = params.get('subarea') || '';
    return sub ? decodeURIComponent(sub) : null;
  }

  var searchResultsContainer = document.getElementById('search-results-container');
  var searchLoading = document.getElementById('search-loading');
  var searchFilterClear = document.getElementById('search-filter-clear');
  var searchKeyword = document.getElementById('search-keyword');
  var searchResultCountValue = document.getElementById('search-result-count-value');
  var searchResultConditions = document.getElementById('search-result-conditions');
  var searchResultSummary = document.getElementById('search-result-summary');
  var searchResultsToolbar = document.getElementById('search-results-toolbar');
  var searchSubareaButtons = document.getElementById('search-subarea-buttons');
  var searchSubareaPanel = document.getElementById('search-subarea-group');
  var searchSubareaSummary = document.getElementById('search-subarea-summary');
  var searchJumpToFeaturesWrap = document.getElementById('search-jump-to-features-wrap');
  var searchJumpToFeatures = document.getElementById('search-jump-to-features');

  var regionAreasMap = {};
  var regionHierarchy = {};

  var filterState = {
    regionId: getInitialArea(),
    regionName: '',
    subArea: getInitialSubarea(),
    subAreaLabel: null,
    keyword: '',
    featureTags: [],
    station: null,
    nearbyMode: false,
    userLat: null,
    userLng: null,
    nearbyRadius: 5,
    nearbySort: 'distance'
  };

  /** 全店舗データ（fetch 後に格納、現在地検索で使用） */
  var allShops = [];
  var regionsData = [];
  var shopIdMap = {};
  var totalShopCount = 0;

  // ── 段階レンダリング設定 ──
  var REGION_PAGE_SIZE = 50;     // エリア選択時、1ページあたりのカード数
  var TOP_PICKS_INITIAL = 20;    // 初期表示（おすすめ順）の件数
  var TOP_PICKS_STEP = 20;       // 「もっと見る」1回あたりの追加件数
  // regionId -> { block, grid, moreBtn, rendered, full } のレンダリング状態
  var regionRenderState = {};
  // おすすめ順（全国スコア降順）の flat リストと描画済み件数
  var topPicksList = [];
  var topPicksRendered = 0;

  /** Haversine 公式: 2点間の距離 (km) */
  function haversineDistance(lat1, lng1, lat2, lng2) {
    var R = 6371;
    var dLat = (lat2 - lat1) * Math.PI / 180;
    var dLng = (lng2 - lng1) * Math.PI / 180;
    var a = Math.sin(dLat / 2) * Math.sin(dLat / 2) +
            Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) *
            Math.sin(dLng / 2) * Math.sin(dLng / 2);
    return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  }

  function formatDistance(km) {
    if (km < 1) return Math.round(km * 1000) + 'm';
    return km.toFixed(1) + 'km';
  }

  var STATION_RE = /([^\s　]+駅)/;

  function extractStation(access) {
    if (!access) return '';
    var m = String(access).match(STATION_RE);
    return m ? m[1] : '';
  }

  var AREAS = [
    { id: 'tokyo', name: '東京' },
    { id: 'osaka', name: '大阪' },
    { id: 'nagoya', name: '名古屋' },
    { id: 'fukuoka', name: '福岡' },
    { id: 'other', name: 'その他' }
  ];

  var TAG_ORDER = ['Wi-Fi', '電源', 'クレカ可', '個室', '駐車場', 'テラス席', 'アルコール', 'フリードリンク', 'ノンニコチン', 'シェア台', '24時間営業', '深夜営業'];

  function shopScore(shop) {
    var r = Number(shop.rating) || 0;
    var c = Number(shop.ratingCount) || 0;
    if (!r) return -1;
    return r * Math.log(c + 1);
  }

  function sortShopsByScore(shops) {
    return shops.slice().sort(function (a, b) {
      return shopScore(b) - shopScore(a);
    });
  }

  var FEATURE_CATEGORIES = [
    { label: '設備', tags: ['Wi-Fi', '電源', 'クレカ可', '個室', '駐車場', 'テラス席'] },
    { label: 'サービス', tags: ['アルコール', 'フリードリンク', 'ノンニコチン', 'シェア台', '24時間営業', '深夜営業'] }
  ];

  /** URLの `feature` パラメータ（カンマ区切り）から既知の設備タグだけを取り出す。
   *  例: /search?feature=ノンニコチン → ['ノンニコチン']
   *  機能別LP（/feature/<slug>）から絞り込み済みの状態で遷移させるために使う。 */
  function getInitialFeatures() {
    var params = new URLSearchParams(window.location.search);
    var raw = params.get('feature');
    if (!raw) return [];
    var valid = [];
    FEATURE_CATEGORIES.forEach(function (category) {
      valid = valid.concat(category.tags);
    });
    return raw.split(',')
      .map(function (t) { return t.trim(); })
      .filter(function (t) { return t && valid.indexOf(t) !== -1; });
  }

  /** キーワードの表記をそろえる（全角英数→半角・大文字→小文字） */
  function normalizeKeyword(text) {
    var t = String(text || '');
    return (t.normalize ? t.normalize('NFKC') : t).toLowerCase();
  }

  /** 空白で区切った語をすべて含むか（「渋谷 個室」のような検索に対応） */
  function matchesKeyword(searchable, keyword) {
    return normalizeKeyword(keyword).split(/\s+/).every(function (w) { return !w || searchable.indexOf(w) !== -1; });
  }

  /** 絞り込みに使う値を店ごとに1回だけ作って覚えておく */
  function shopMeta(shop, regionId) {
    if (shop.__meta) return shop.__meta;
    var na = typeof normalizeShopArea === 'function'
      ? normalizeShopArea(shop, regionId || '')
      : { key: shop.area || '', display: shop.area || '' };
    var tags = (shop.tags || []).concat(shop.features || []).sort(function (a, b) {
      var ia = TAG_ORDER.indexOf(a);
      var ib = TAG_ORDER.indexOf(b);
      if (ia === -1) ia = TAG_ORDER.length;
      if (ib === -1) ib = TAG_ORDER.length;
      return ia - ib;
    });
    shop.__meta = {
      area: na,
      tags: tags,
      station: extractStation(shop.access),
      searchable: normalizeKeyword([shop.name, na.display, na.key, shop.area, shop.description, shop.access, shop.address].concat(tags).join(' '))
    };
    return shop.__meta;
  }

  /** 選択中の市区町村に当てはまるか */
  function matchesSubArea(areaKey, subArea) {
    if (!subArea || areaKey === subArea) return true;
    if (filterState.regionId === 'tokyo' && TOKYO_23KU[subArea]) return areaKey === '東京都' + subArea;
    return filterState.regionId === 'other' && areaKey.indexOf(subArea) === 0;
  }

  // ── カードの「今日の営業時間・料金の目安」（2026-12-24） ──
  var WEEKDAYS = ['日', '月', '火', '水', '木', '金', '土'];

  /** hoursNote から指定した曜日の部分を取り出す（例: 「13時00分～5時00分」「定休日」）。無ければ '' */
  function hoursOfDay(hoursNote, day) {
    var m = String(hoursNote || '').match(new RegExp(WEEKDAYS[day] + '曜日:\\s*([^、]+)'));
    return m ? m[1].trim() : '';
  }

  /** 「13時00分～5時00分, …」を分の組にする */
  function parseHourRanges(text) {
    var out = [];
    var re = /(\d{1,2})時(\d{2})分\s*[～〜]\s*(\d{1,2})時(\d{2})分/g;
    var m;
    while ((m = re.exec(text)) !== null) {
      var from = +m[1] * 60 + +m[2];
      var to = +m[3] * 60 + +m[4];
      if (to <= from) to += 1440; // 翌日にまたがる営業
      out.push([from, to]);
    }
    return out;
  }

  function clockText(min) {
    var over = min > 1440;
    var v = over ? min - 1440 : min;
    return (over ? '翌' : '') + Math.floor(v / 60) + ':' + ('0' + (v % 60)).slice(-2);
  }

  /** 今日（日本時間）の営業時間。深夜0時を過ぎても前日の営業が続いている店は、前日の分を出す */
  function todayHoursText(hoursNote, now) {
    var jst = new Date((now || Date.now()) + 9 * 3600000);
    var day = jst.getUTCDay();
    var min = jst.getUTCHours() * 60 + jst.getUTCMinutes();
    var prev = (day + 6) % 7;
    if (parseHourRanges(hoursOfDay(hoursNote, prev)).some(function (r) { return r[1] > min + 1440; })) day = prev;
    var text = hoursOfDay(hoursNote, day);
    if (!text) return '';
    // 「今日」と言い切らず曜日で出す（臨時休業や年末年始の変更は反映できないため）
    var label = WEEKDAYS[day] + '曜 ';
    if (text.indexOf('定休') !== -1) return label + '定休日';
    if (/24\s*時間営業/.test(text)) return label + '24時間営業';
    var ranges = parseHourRanges(text);
    if (!ranges.length) return '';
    return label + ranges.map(function (r) { return clockText(r[0]) + '〜' + clockText(r[1]); }).join('、');
  }

  /** 「目安 3,000円〜4,000円（Googleマップ…）」→「目安 3,000〜4,000円」。gen_top_shops.py の _card_price と同じ規則 */
  function cardPriceText(priceNote) {
    var m = String(priceNote || '').match(/([\d,]+)円〜(?:([\d,]+)円)?/);
    if (!m) return '';
    if (!m[2]) return '目安 ' + m[1] + '円〜';
    return '目安 ' + (m[1] === '1' ? '' : m[1]) + '〜' + m[2] + '円';
  }

  function buildCardInfo(shop) {
    var hours = todayHoursText(shop.hoursNote);
    var price = cardPriceText(shop.priceNote);
    if (!hours && !price) return null;
    var p = document.createElement('p');
    p.className = 'spot-info';
    [['spot-info-hours', hours], ['spot-info-price', price]].forEach(function (x) {
      if (!x[1]) return;
      var span = document.createElement('span');
      span.className = x[0];
      span.textContent = x[1];
      p.appendChild(span);
    });
    return p;
  }

  function buildShopCard(shop, regionIdForArea) {
    var meta0 = shopMeta(shop, regionIdForArea);
    var na = meta0.area;
    var allTags = meta0.tags;
    var shopData = {
      name: shop.name || '',
      area: na.display,
      description: shop.description || '',
      hoursNote: shop.hoursNote || '',
      tags: shop.tags || [],
      access: shop.access || '',
      address: shop.address || shop.住所 || '',
      priceNote: shop.priceNote || '',
      reservation: shop.reservation || '',
      features: shop.features || [],
      payment: shop.payment || '',
      closedDay: shop.closedDay || shop.定休日 || '',
      url: shop.url || '',
      phone: shop.phone || '',
      officialUrl: shop.officialUrl || shop.official || '',
      rating: shop.rating,
      ratingCount: shop.ratingCount,
      _lat: shop._lat,
      _lng: shop._lng,
      placeId: shop.placeId || ''
    };
    // 絞り込みで選択中のタグはフッターで先頭に寄せる（applyFilters からも再描画）
    var selectedFeatureTags = (filterState.featureTags || []).slice();

    var card = document.createElement('article');
    card.className = 'spot-card';
    card.setAttribute('data-tags', allTags.join(','));
    card.setAttribute('data-shop', JSON.stringify(shopData));
    card.style.cursor = 'pointer';

    // ヘッダー: 左=エリア / 右=評価（店舗名より上段）
    var header = document.createElement('div');
    header.className = 'spot-card-header';
    var areaSpan = document.createElement('span');
    areaSpan.className = 'spot-area';
    areaSpan.textContent = na.display;
    header.appendChild(areaSpan);
    if (shop.rating != null) {
      var ratingEl = document.createElement('span');
      ratingEl.className = 'spot-rating';
      var starEl = document.createElement('span');
      starEl.className = 'spot-rating-star';
      starEl.textContent = '★';
      var ratingNum = document.createElement('span');
      ratingNum.textContent = Number(shop.rating).toFixed(1);
      ratingEl.appendChild(starEl);
      ratingEl.appendChild(ratingNum);
      if (shop.ratingCount != null) {
        var countEl = document.createElement('span');
        countEl.className = 'spot-rating-count';
        countEl.textContent = '（' + Number(shop.ratingCount).toLocaleString() + '件）';
        ratingEl.appendChild(countEl);
      }
      header.appendChild(ratingEl);
    }
    card.appendChild(header);

    // 店舗名: ヘッダー直下にフル幅で独立表示
    var nameEl = document.createElement('h4');
    nameEl.className = 'spot-name';
    nameEl.textContent = shop.name || '';
    card.appendChild(nameEl);
    if (shop.description) {
      var descWrap = document.createElement('div');
      descWrap.className = 'spot-desc-wrap';
      var descLabel = document.createElement('span');
      descLabel.className = 'spot-desc-label';
      descLabel.textContent = 'AI紹介';
      descWrap.appendChild(descLabel);
      var descText = document.createElement('p');
      descText.className = 'spot-desc';
      descText.textContent = shop.description;
      descWrap.appendChild(descText);
      card.appendChild(descWrap);
    }
    var meta = document.createElement('div');
    meta.className = 'spot-meta';
    if (shop.access) {
      var accessEl = document.createElement('p');
      accessEl.className = 'spot-access';
      accessEl.textContent = shop.access;
      meta.appendChild(accessEl);
    }
    var addr = (shop.address || shop.住所 || '').replace(/^〒\s*\d{3}-?\d{4}\s*/, '');
    if (addr) {
      var addrEl = document.createElement('p');
      addrEl.className = 'spot-address';
      addrEl.textContent = addr;
      meta.appendChild(addrEl);
    }
    if (meta.childNodes.length) {
      card.appendChild(meta);
    }
    var info = buildCardInfo(shop);
    if (info) card.appendChild(info);

    // フッター: 設備タグ（選択中を先頭に最大3件 + 残数）
    if (allTags.length) {
      var footer = document.createElement('div');
      footer.className = 'spot-card-footer';
      card.appendChild(footer);
      renderCardTagFooter(footer, allTags, selectedFeatureTags);
    }

    return card;
  }

  // カード下部のタグ行。以前は1枚ごとに画面上で測り直していて、絞り込みが遅い原因だった（2026-12-24）。
  // タグの幅とカードの幅を1回だけ測り、何個入るかは計算で決める。
  var cardMetrics = null;

  function measureCardMetrics() {
    if (cardMetrics || !searchResultsContainer) return cardMetrics;
    var block = document.createElement('div');
    block.className = 'spot-block';
    block.style.cssText = 'height:0;margin:0;overflow:hidden;visibility:hidden';
    block.setAttribute('aria-hidden', 'true');
    var html = '';
    TAG_ORDER.forEach(function (t) {
      html += '<span class="spot-tag">' + t + '</span><span class="spot-tag spot-tag--matched">' + t + '</span>';
    });
    block.innerHTML = '<div class="spot-grid"><article class="spot-card" style="content-visibility:visible"><div class="spot-card-footer">' +
      html + '<span class="spot-tag spot-tag--more">+8</span></div></article></div>';
    searchResultsContainer.appendChild(block);
    var footer = block.querySelector('.spot-card-footer');
    var spans = footer.children;
    var m = { width: footer.clientWidth, gap: parseFloat(getComputedStyle(footer).columnGap) || 0, tag: {}, matched: {}, more: 0 };
    TAG_ORDER.forEach(function (t, i) {
      m.tag[t] = spans[i * 2].getBoundingClientRect().width;
      m.matched[t] = spans[i * 2 + 1].getBoundingClientRect().width;
    });
    m.more = spans[spans.length - 1].getBoundingClientRect().width;
    searchResultsContainer.removeChild(block);
    if (m.width > 0) cardMetrics = m;
    return cardMetrics;
  }

  /** タグ行を描画する（選択中のタグを先頭に、1行に入らない分は +N にまとめる） */
  function renderCardTagFooter(footerEl, allTags, selectedTags) {
    if (!footerEl) return;
    footerEl.textContent = '';
    var selected = selectedTags || [];
    var ordered = allTags.filter(function (t) { return selected.indexOf(t) !== -1; })
      .concat(allTags.filter(function (t) { return selected.indexOf(t) === -1; }));
    var count = ordered.length;
    var m = measureCardMetrics();
    if (m) {
      var widths = ordered.map(function (t) {
        var w = (selected.indexOf(t) !== -1 ? m.matched : m.tag)[t];
        return w === undefined ? t.length * 14 + 20 : w;
      });
      var used = 0;
      var fitAll = 0; // +N なしで入る数
      var fitMore = 0; // +N を付けても入る数
      for (var i = 0; i < widths.length; i++) {
        used += widths[i] + (i ? m.gap : 0);
        if (used <= m.width) fitAll = i + 1;
        if (used + m.gap + m.more + (widths.length - i > 10 ? 9 : 0) <= m.width) fitMore = i + 1;
      }
      count = fitAll === ordered.length ? fitAll : Math.max(1, fitMore);
    }
    for (var k = 0; k < count; k++) {
      var tagSpan = document.createElement('span');
      tagSpan.className = selected.indexOf(ordered[k]) !== -1 ? 'spot-tag spot-tag--matched' : 'spot-tag';
      tagSpan.textContent = ordered[k];
      footerEl.appendChild(tagSpan);
    }
    if (count < ordered.length) {
      var moreSpan = document.createElement('span');
      moreSpan.className = 'spot-tag spot-tag--more';
      moreSpan.textContent = '+' + (ordered.length - count);
      footerEl.appendChild(moreSpan);
    }
  }

  /** 表示中のカードのタグ行を描き直す（画面の幅や文字の種類が変わったとき） */
  function refitAllVisibleCardFooters() {
    if (!searchResultsContainer) return;
    cardMetrics = null;
    measureCardMetrics();
    var featureTags = filterState.featureTags || [];
    searchResultsContainer.querySelectorAll('.spot-card').forEach(function (card) {
      var footer = card.querySelector('.spot-card-footer');
      if (footer) renderCardTagFooter(footer, (card.getAttribute('data-tags') || '').split(',').filter(Boolean), featureTags);
    });
  }

  var refitTimer = null;
  function scheduleRefit() {
    if (refitTimer) clearTimeout(refitTimer);
    refitTimer = setTimeout(refitAllVisibleCardFooters, 150);
  }
  var lastWindowWidth = window.innerWidth;
  window.addEventListener('resize', function () {
    // スマホはスクロールでバーが出入りするたびに高さだけ変わるので、幅が変わったときだけ
    if (window.innerWidth === lastWindowWidth) return;
    lastWindowWidth = window.innerWidth;
    scheduleRefit();
  });
  if (document.fonts && document.fonts.addEventListener) document.fonts.addEventListener('loadingdone', scheduleRefit);

  function buildFilterConditionsText() {
    var parts = [];
    if (filterState.nearbyMode) {
      var rLabel = filterState.nearbyRadius ? '現在地から' + filterState.nearbyRadius + 'km以内' : '現在地周辺';
      var sLabel = filterState.nearbySort === 'rating' ? '評価順' : '距離順';
      parts.push(rLabel + '・' + sLabel);
    }
    if (filterState.regionId && filterState.regionName) {
      parts.push('地域：' + filterState.regionName);
    }
    if (filterState.subArea) {
      parts.push('エリア：' + (filterState.subAreaLabel || filterState.subArea));
    }
    if (filterState.station) {
      parts.push('最寄駅：' + filterState.station);
    }
    var kw = (searchKeyword && searchKeyword.value.trim()) || '';
    if (kw) {
      parts.push('キーワード：「' + kw + '」');
    }
    if (filterState.featureTags && filterState.featureTags.length) {
      parts.push('設備・サービス：' + filterState.featureTags.join('、'));
    }
    if (parts.length) {
      return '絞り込み：' + parts.join('　｜　');
    }
    return '絞り込み条件：なし（すべての地域・店舗が対象）';
  }

  function updateSearchResultToolbar(visibleCount) {
    if (searchResultCountValue) {
      searchResultCountValue.textContent = visibleCount + ' 件の店舗';
    }
    if (searchResultConditions) {
      searchResultConditions.textContent = buildFilterConditionsText();
    }
  }

  function prefersReducedMotion() {
    return window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  }

  /** 1 カラム（スマホ等）：リストのリフレッシュアニメ・スクロール戻しは行わない */
  function isNarrowSearchViewport() {
    return window.matchMedia && window.matchMedia('(max-width: 900px)').matches;
  }

  /** マウス主体の PC ではキーボード用の visualViewport 調整をしない（誤スクロール防止） */
  function shouldAlignSearchInputForTouchKeyboard() {
    return isNarrowSearchViewport() && window.matchMedia && window.matchMedia('(pointer: coarse)').matches;
  }

  /** 入力の実際にスクロールする祖先（オーバーレイの inner または document） */
  function getSearchInputScrollParent(el) {
    var node = el.parentElement;
    while (node && node !== document.body && node !== document.documentElement) {
      var st = window.getComputedStyle(node);
      var oy = st.overflowY;
      var canY = (oy === 'auto' || oy === 'scroll' || oy === 'overlay') && node.scrollHeight > node.clientHeight + 1;
      if (canY) return node;
      node = node.parentElement;
    }
    return document.scrollingElement || document.documentElement;
  }

  /** iOS Chrome / Android Chrome は Safari より visualViewport 高さが小さく出ることがあり、上方向へ過剰スクロールしやすい */
  function isMobileChromeVisualViewportQuirk() {
    var ua = navigator.userAgent || '';
    if (/CriOS\//.test(ua)) return true;
    if (/Android/.test(ua) && /Chrome\//.test(ua) && !/Edg\//.test(ua)) return true;
    return false;
  }

  function applySearchInputScrollDelta(el, delta) {
    var sp = getSearchInputScrollParent(el);
    if (sp === document.documentElement || sp === document.body) {
      window.scrollBy({ left: 0, top: delta, behavior: 'auto' });
    } else {
      sp.scrollTop += delta;
    }
  }

  /**
   * キーボード表示後の visualViewport 内に入力欄全体が収まるようスクロールする。
   * 以前の「スクロール位置を戻す」処理はキーボード分の余白を打ち消すため行わない。
   */
  function alignSearchInputToKeyboard(el) {
    if (!el || !shouldAlignSearchInputForTouchKeyboard()) return;
    var vv = window.visualViewport;
    if (!vv) {
      try {
        el.scrollIntoView({ block: 'center', behavior: 'auto', inline: 'nearest' });
      } catch (e) {}
      return;
    }
    var chromeQuirk = isMobileChromeVisualViewportQuirk();
    /* Chrome: vv 下端を実際より少し下に見なして、上スクロール量を抑える */
    var slack = chromeQuirk ? Math.min(80, Math.round((window.innerHeight || 640) * 0.085)) : 0;
    var pad = chromeQuirk ? 16 : 14;
    var iter;
    for (iter = 0; iter < 6; iter++) {
      var rect = el.getBoundingClientRect();
      var viewTop = vv.offsetTop;
      var viewBottom = vv.offsetTop + vv.height + slack;
      var delta = 0;
      /* 上はみ出しを先に直す（過剰スクロール直後の状態に効く） */
      if (rect.top < viewTop + pad) {
        delta = rect.top - (viewTop + pad);
      } else if (rect.bottom > viewBottom - pad) {
        delta = rect.bottom - (viewBottom - pad);
      }
      if (Math.abs(delta) < 2) break;
      applySearchInputScrollDelta(el, delta);
    }
  }

  function bindSearchInputKeyboardAlign() {
    var stationIn = document.getElementById('search-station-input');
    var inputs = [searchKeyword, stationIn].filter(Boolean);
    if (!inputs.length) return;

    inputs.forEach(function (el) {
      var vvResizeTimer = null;
      var vvHandlers = null;

      el.addEventListener('focusin', function () {
        if (!shouldAlignSearchInputForTouchKeyboard()) return;

        function scheduleAlign() {
          alignSearchInputToKeyboard(el);
        }

        scheduleAlign();
        requestAnimationFrame(scheduleAlign);
        [40, 120, 280, 450].forEach(function (ms) {
          window.setTimeout(scheduleAlign, ms);
        });

        if (window.visualViewport) {
          vvHandlers = function () {
            if (vvResizeTimer) clearTimeout(vvResizeTimer);
            vvResizeTimer = window.setTimeout(scheduleAlign, 20);
          };
          window.visualViewport.addEventListener('resize', vvHandlers);
          window.visualViewport.addEventListener('scroll', vvHandlers);
        }

        el.addEventListener('focusout', function onBlur() {
          if (vvResizeTimer) clearTimeout(vvResizeTimer);
          if (window.visualViewport && vvHandlers) {
            window.visualViewport.removeEventListener('resize', vvHandlers);
            window.visualViewport.removeEventListener('scroll', vvHandlers);
          }
          el.removeEventListener('focusout', onBlur);
        }, { once: true });
      });
    });
  }

  /** 右カラムの表示を先頭へ（sticky バーではなくアンカーでウィンドウスクロール） */
  function scrollSearchResultsColumnToTop() {
    if (isNarrowSearchViewport()) return;
    if (searchResultsContainer && searchResultsContainer.scrollTop) {
      searchResultsContainer.scrollTop = 0;
    }
    var anchor = document.getElementById('search-results-top-anchor');
    var behavior = prefersReducedMotion() ? 'auto' : 'smooth';
    if (anchor) {
      anchor.scrollIntoView({ behavior: behavior, block: 'start' });
      return;
    }
    var toolbar = searchResultsToolbar || document.getElementById('search-results-toolbar');
    if (toolbar) {
      toolbar.scrollIntoView({ behavior: behavior, block: 'start' });
    }
  }

  /** 店舗リストだけ再表示アニメ（件数・条件バーは常に表示）。一覧の表示位置は先頭へ */
  function scrollSearchResultsToolbarIntoView() {
    if (isNarrowSearchViewport()) return;
    var listEl = searchResultsContainer;
    var animEls = listEl ? [listEl] : [];

    function clearPulse() {
      animEls.forEach(function (node) {
        node.classList.remove('search-refresh--pulse');
      });
    }

    if (prefersReducedMotion() || animEls.length === 0) {
      requestAnimationFrame(function () {
        requestAnimationFrame(function () {
          scrollSearchResultsColumnToTop();
        });
      });
      return;
    }

    clearPulse();
    void listEl.offsetWidth;
    listEl.classList.add('search-refresh--pulse');
    scrollSearchResultsColumnToTop();
    window.setTimeout(clearPulse, 240);
  }

  function getRegionData(regionId) {
    for (var i = 0; i < regionsData.length; i++) {
      if (regionsData[i].id === regionId) return regionsData[i];
    }
    return null;
  }

  /** リージョンの「もっと見る」ボタンの表示/件数を更新する。 */
  function updateRegionMoreBtn(regionId) {
    var st = regionRenderState[regionId];
    if (!st || !st.moreBtn) return;
    var region = getRegionData(regionId);
    var remaining = region ? region.shops.length - st.rendered : 0;
    if (remaining <= 0) {
      st.moreBtn.style.display = 'none';
    } else {
      st.moreBtn.style.display = '';
      var next = Math.min(REGION_PAGE_SIZE, remaining);
      st.moreBtn.textContent = 'さらに表示（残り' + remaining.toLocaleString() + '件・次の' + next + '件）';
    }
  }

  /** 指定リージョンのカードを最大 count 件まで追加描画する（chunk 描画）。 */
  function renderRegion(regionId, count) {
    var region = getRegionData(regionId);
    if (!region) return;
    if (typeof count !== 'number') count = REGION_PAGE_SIZE;

    var st = regionRenderState[regionId];
    if (!st) {
      var block = document.createElement('div');
      block.className = 'spot-block';
      block.setAttribute('data-region', region.id);
      var title = document.createElement('h3');
      title.className = 'spot-block-title';
      title.textContent = region.name;
      block.appendChild(title);
      var grid = document.createElement('div');
      grid.className = 'spot-grid';
      block.appendChild(grid);

      var moreBtn = document.createElement('button');
      moreBtn.type = 'button';
      moreBtn.className = 'search-more-btn';
      moreBtn.style.display = 'none';
      moreBtn.addEventListener('click', function () {
        renderRegion(region.id, REGION_PAGE_SIZE);
      });
      block.appendChild(moreBtn);

      searchResultsContainer.appendChild(block);
      st = regionRenderState[regionId] = { block: block, grid: grid, moreBtn: moreBtn, rendered: 0, full: false };
    }

    var shops = region.shops;
    var end = Math.min(st.rendered + count, shops.length);
    var frag = document.createDocumentFragment();
    for (var i = st.rendered; i < end; i++) {
      frag.appendChild(buildShopCard(shops[i], region.id));
    }
    st.grid.appendChild(frag);
    st.rendered = end;
    if (st.rendered >= shops.length) st.full = true;
    updateRegionMoreBtn(regionId);
  }

  /** 最初の1ページだけを保証する（未描画なら描画、描画済みなら何もしない）。 */
  function ensureRegionRendered(regionId) {
    if (!regionRenderState[regionId]) renderRegion(regionId, REGION_PAGE_SIZE);
  }

  // ── 絞り込み結果：該当する店だけを、見えるところから順に描く（2026-12-24） ──
  // 以前は全1,600店超のカードを作ってから隠していた。
  var FIRST_CARDS = 24;   // すぐ描く枚数
  var NEXT_CARDS = 40;    // 続きを1回に描く枚数
  var renderToken = 0;    // 条件が変わったら、前の条件の続きは描かない

  /** items を順に描く。place(item) はカードを入れる場所を返す */
  function renderCardsInSteps(items, build, place) {
    var token = ++renderToken;
    var pos = 0;
    function step(count) {
      if (token !== renderToken) return;
      var end = Math.min(pos + count, items.length);
      var frag = document.createDocumentFragment();
      var target = null;
      for (; pos < end; pos++) {
        var next = place(items[pos]);
        if (target && next !== target) { target.appendChild(frag); }
        target = next;
        frag.appendChild(build(items[pos]));
      }
      if (target) target.appendChild(frag);
      if (pos < items.length) window.setTimeout(function () { step(NEXT_CARDS); }, 16);
    }
    step(FIRST_CARDS);
  }

  function clearFilteredBlocks() {
    renderToken++;
    searchResultsContainer.querySelectorAll('.spot-block--filtered').forEach(function (b) { b.remove(); });
  }

  /** 条件に合う店を集めて描く。件数を返す */
  function renderFilteredResults(regionId, subArea, keyword, featureTags, station) {
    var items = [];
    regionsData.forEach(function (region) {
      if (regionId && region.id !== regionId) return;
      region.shops.forEach(function (shop) {
        var m = shopMeta(shop, region.id);
        if (!matchesSubArea(m.area.key, subArea)) return;
        if (station && m.station !== station) return;
        if (!featureTags.every(function (t) { return m.tags.indexOf(t) !== -1; })) return;
        if (keyword && !matchesKeyword(m.searchable, keyword)) return;
        items.push({ shop: shop, region: region });
      });
    });
    if (!items.length) {
      if (regionsData.length) {
        var none = document.createElement('div');
        none.className = 'spot-block spot-block--filtered';
        var p = document.createElement('p');
        p.className = 'search-nearby-empty';
        p.textContent = '条件に合うお店が見つかりませんでした。条件を減らすか、別の言葉で検索してみてください。';
        none.appendChild(p);
        searchResultsContainer.appendChild(none);
      }
      return 0;
    }
    var grids = {};
    renderCardsInSteps(items, function (it) {
      return buildShopCard(it.shop, it.region.id);
    }, function (it) {
      if (grids[it.region.id]) return grids[it.region.id];
      var block = document.createElement('div');
      block.className = 'spot-block spot-block--filtered';
      block.setAttribute('data-region', it.region.id);
      var title = document.createElement('h3');
      title.className = 'spot-block-title';
      title.textContent = it.region.name;
      block.appendChild(title);
      var grid = document.createElement('div');
      grid.className = 'spot-grid';
      block.appendChild(grid);
      searchResultsContainer.appendChild(block);
      return (grids[it.region.id] = grid);
    });
    return items.length;
  }

  // ── 初期表示：おすすめ順（全国スコア降順）の上位を表示 ──

  function ensureTopPicksList() {
    if (topPicksList.length || !allShops.length) return;
    topPicksList = allShops.slice().sort(function (a, b) {
      return shopScore(b.shop) - shopScore(a.shop);
    });
  }

  /** 初期おすすめブロックを生成し、TOP_PICKS_INITIAL 件を描画する。 */
  function renderTopPicks() {
    ensureTopPicksList();
    var block = document.getElementById('search-top-picks');
    if (block && block.classList.contains('is-static')) {
      // 最初の20件は gen_top_shops.py が search.html に埋め込んでいる。続きのボタンだけ足す
      block.classList.remove('is-static');
      topPicksRendered = block.querySelectorAll('.spot-card').length;
      block.appendChild(createTopPicksMoreBtn());
      renderTopPicksChunk(0);
      refitAllVisibleCardFooters();
    }
    if (!block) {
      block = document.createElement('div');
      block.className = 'spot-block';
      block.id = 'search-top-picks';
      block.setAttribute('data-region', '__top__');
      var title = document.createElement('h3');
      title.className = 'spot-block-title';
      title.textContent = '注目のシーシャカフェ';
      block.appendChild(title);
      var note = document.createElement('p');
      note.className = 'spot-block-note';
      note.textContent = 'Googleの評価・口コミ数をもとにした注目店を表示しています。地域・駅・設備で絞り込むと全店から探せます。';
      block.appendChild(note);
      var grid = document.createElement('div');
      grid.className = 'spot-grid';
      grid.id = 'search-top-picks-grid';
      block.appendChild(grid);
      block.appendChild(createTopPicksMoreBtn());
      searchResultsContainer.appendChild(block);
      topPicksRendered = 0;
      renderTopPicksChunk(TOP_PICKS_INITIAL);
    }
    block.classList.remove('spot-block--hidden');
    block.style.display = '';
  }

  function createTopPicksMoreBtn() {
    var btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'search-more-btn';
    btn.id = 'search-top-picks-more';
    btn.addEventListener('click', function () { renderTopPicksChunk(TOP_PICKS_STEP); });
    return btn;
  }

  function renderTopPicksChunk(count) {
    var grid = document.getElementById('search-top-picks-grid');
    if (!grid) return;
    var end = Math.min(topPicksRendered + count, topPicksList.length);
    var frag = document.createDocumentFragment();
    for (var i = topPicksRendered; i < end; i++) {
      frag.appendChild(buildShopCard(topPicksList[i].shop, topPicksList[i].regionId));
    }
    grid.appendChild(frag);
    topPicksRendered = end;
    var moreBtn = document.getElementById('search-top-picks-more');
    if (moreBtn) {
      var remaining = topPicksList.length - topPicksRendered;
      if (remaining <= 0) {
        moreBtn.style.display = 'none';
      } else {
        moreBtn.style.display = '';
        var next = Math.min(TOP_PICKS_STEP, remaining);
        moreBtn.textContent = 'さらに表示（次の' + next + '件）';
      }
    }
  }

  function hideTopPicks() {
    var block = document.getElementById('search-top-picks');
    if (block) block.style.display = 'none';
  }

  function applyFilters(options) {
    options = options || {};
    if (!searchResultsContainer) return;
    if (!regionsData.length) {
      // 全店データがまだ届いていない。条件は覚えておき、届いたら自動で反映する（「0件」と出さない）
      if (searchResultCountValue) searchResultCountValue.textContent = '読み込み中…';
      if (searchResultConditions) searchResultConditions.textContent = buildFilterConditionsText();
      return;
    }
    if (filterState.nearbyMode) {
      applyNearbyFilters();
      return;
    }
    refreshStationCounts();
    var regionId = filterState.regionId;
    var subArea = filterState.subArea || null;
    var keyword = (filterState.keyword || '').trim().toLowerCase();
    var featureTags = filterState.featureTags || [];
    var visibleCount = 0;

    clearFilteredBlocks();
    var hasActiveFilter = regionId || keyword || featureTags.length || filterState.station;
    if (!hasActiveFilter && totalShopCount > 0) {
      searchResultsContainer.querySelectorAll('.spot-block').forEach(function (block) {
        if (block.id === 'search-top-picks') return;
        block.classList.add('spot-block--hidden');
      });
      if (searchLoading) searchLoading.classList.remove('is-hidden');
      renderTopPicks();
      updateSearchResultToolbar(totalShopCount);
      updateJumpToFeaturesLink();
      return;
    }

    hideTopPicks();
    if (searchLoading) searchLoading.classList.add('is-hidden');
    // エリアを選んだだけなら50件ずつ、ほかの条件があれば該当店だけを描く
    var regionOnly = regionId && !(subArea || keyword || featureTags.length || filterState.station);
    if (regionOnly) ensureRegionRendered(regionId);
    searchResultsContainer.querySelectorAll('.spot-block').forEach(function (block) {
      if (block.id === 'search-top-picks') return;
      block.classList.toggle('spot-block--hidden', !(regionOnly && block.getAttribute('data-region') === regionId));
    });
    if (regionOnly) {
      var rd = getRegionData(regionId);
      if (rd) visibleCount = rd.shops.length;
    } else {
      visibleCount = renderFilteredResults(regionId, subArea, keyword, featureTags, filterState.station);
    }

    updateSearchResultToolbar(visibleCount);
    updateJumpToFeaturesLink();

    var doScroll = options.scrollToResults !== false;
    if (doScroll) {
      scrollSearchResultsToolbarIntoView();
    }
  }

  function updateJumpToFeaturesLink() {
    if (!searchJumpToFeaturesWrap) return;
    if (filterState.subArea) {
      searchJumpToFeaturesWrap.removeAttribute('hidden');
    } else {
      searchJumpToFeaturesWrap.setAttribute('hidden', '');
    }
  }

  function openSearchSidebarIfCollapsed() {
    var inner = document.getElementById('search-sidebar-inner');
    var toggle = document.getElementById('search-sidebar-toggle');
    if (inner && !inner.classList.contains('is-open')) {
      inner.classList.add('is-open');
      if (toggle) {
        toggle.classList.add('is-open');
        toggle.textContent = '検索条件を閉じる ▲';
      }
    }
  }

  /**
   * 左の検索パネル内だけスクロール（ウィンドウは動かさない）。#search-sidebar または折りたたみ時の .search-sidebar-inner。
   */
  function scrollFilterPanelToElement(target) {
    if (!target) return;
    var inner = document.getElementById('search-sidebar-inner');
    var sidebar = document.getElementById('search-sidebar');
    var container = null;
    var behavior = prefersReducedMotion() ? 'auto' : 'smooth';

    /* 絞り込み枠全体がスクロールする場合は sidebar を優先 */
    if (sidebar && sidebar.scrollHeight > sidebar.clientHeight + 2) {
      container = sidebar;
    }
    if (!container && inner && inner.classList.contains('is-open') && inner.scrollHeight > inner.clientHeight + 2) {
      container = inner;
    }

    if (container) {
      var pad = 10;
      var cRect = container.getBoundingClientRect();
      var tRect = target.getBoundingClientRect();
      var delta = tRect.top - cRect.top - pad;
      var nextTop = container.scrollTop + delta;
      container.scrollTo({ top: Math.max(0, nextTop), behavior: behavior });
      return;
    }

    /* スマホ等：内側スクロール無し（overflow: visible）のときはページスクロールで表示 */
    target.scrollIntoView({ behavior: behavior, block: 'start' });
  }

  function clearFilters() {
    deactivateNearbyMode();
    filterState.regionId = null;
    filterState.regionName = '';
    filterState.subArea = null;
    filterState.subAreaLabel = null;
    filterState.keyword = '';
    filterState.featureTags = [];
    filterState.station = null;
    if (searchKeyword) searchKeyword.value = '';
    var stationInput = document.getElementById('search-station-input');
    if (stationInput) stationInput.value = '';
    searchResultsContainer.querySelectorAll('.spot-block').forEach(function (block) {
      block.classList.add('spot-block--hidden');
    });
    if (searchLoading) searchLoading.classList.remove('is-hidden');
    document.querySelectorAll('.search-area-btn').forEach(function (btn) {
      btn.classList.remove('is-active');
    });
    renderSubareaButtons(null);
    renderStationButtons('');
    document.querySelectorAll('.search-feature-tag').forEach(function (btn) {
      btn.classList.remove('is-active');
    });
    applyFilters({ scrollToResults: true });
  }

  /** 住所から都道府県（〒付き・文中の県名にも対応） */
  function extractPrefecture(address) {
    if (!address) return null;
    var s = String(address).replace(/\s+/g, '').replace(/^〒?[0-9０-９]{3}-?[0-9０-９]{4}/, '');
    var prefRe = /(北海道|東京都|京都府|大阪府|(?:青森|岩手|宮城|秋田|山形|福島|茨城|栃木|群馬|埼玉|千葉|神奈川|新潟|富山|石川|福井|山梨|長野|岐阜|静岡|愛知|三重|滋賀|兵庫|奈良|和歌山|鳥取|島根|岡山|広島|山口|徳島|香川|愛媛|高知|福岡|佐賀|長崎|熊本|大分|宮崎|鹿児島|沖縄)県)/;
    var m = s.match(new RegExp('^' + prefRe.source));
    if (m) return m[1];
    m = s.match(prefRe);
    return m ? m[1] : null;
  }

  var TOKYO_23KU = (typeof window !== 'undefined' && window.AREA_TOKYO_23KU) ? window.AREA_TOKYO_23KU : {};
  if (!TOKYO_23KU || !TOKYO_23KU['世田谷区']) {
    TOKYO_23KU = {};
    '千代田区,中央区,港区,新宿区,文京区,台東区,墨田区,江東区,品川区,目黒区,大田区,世田谷区,渋谷区,中野区,杉並区,豊島区,北区,荒川区,板橋区,練馬区,足立区,葛飾区,江戸川区'.split(',').forEach(function (k) { TOKYO_23KU[k] = true; });
  }

/** その他タブ: 都道府県の並び（北海道→沖縄）。データがある県・府はこの順で表示 */
  var OTHER_PREF_ORDER = [
    '北海道', '青森県', '岩手県', '宮城県', '秋田県', '山形県', '福島県',
    '茨城県', '栃木県', '群馬県', '埼玉県', '千葉県', '東京都', '神奈川県',
    '新潟県', '富山県', '石川県', '福井県', '山梨県', '長野県', '岐阜県', '静岡県', '愛知県', '三重県',
    '滋賀県', '京都府', '大阪府', '兵庫県', '奈良県', '和歌山県',
    '鳥取県', '島根県', '岡山県', '広島県', '山口県',
    '徳島県', '香川県', '愛媛県', '高知県',
    '福岡県', '佐賀県', '長崎県', '熊本県', '大分県', '宮崎県', '鹿児島県', '沖縄県'
  ];
  function countTreeShops(node) {
    var c = 0;
    if (node.items) node.items.forEach(function (it) { c += it.count || 0; });
    if (node.children) node.children.forEach(function (ch) { c += countTreeShops(ch); });
    return c;
  }

  function sortByCount(arr) {
    return arr.sort(function (a, b) { return (b.count || 0) - (a.count || 0); });
  }

  /** エリアキーから都道府県プレフィックスを除去して表示名を短縮 */
  function stripPrefFromArea(area) {
    var m = area.match(/^(?:北海道|東京都|京都府|大阪府|.+?県)(.+)/);
    return (m && m[1]) ? m[1] : area;
  }

  /**
   * その他タブ用: エリアキーを市区郡町村単位にまとめる（区の細分はまとめて1ボタン）。
   * full は絞り込み用プレフィックス（例: 神奈川県横浜市）、display はボタン表記（例: 横浜市）。
   */
  function otherRegionCityBucket(pref, areaKey) {
    if (!areaKey || !pref || areaKey.indexOf(pref) !== 0) {
      return { filterPrefix: areaKey, display: stripPrefFromArea(areaKey) };
    }
    var rest = areaKey.slice(pref.length);
    var m;
    if (/^.+市市/.test(rest)) {
      m = rest.match(/^(.+市市)/);
    } else {
      m = rest.match(/^(.+?市)/) || rest.match(/^(.+?郡)/) || rest.match(/^(.+?[町村])/);
    }
    if (!m) {
      return { filterPrefix: areaKey, display: stripPrefFromArea(areaKey) };
    }
    return { filterPrefix: pref + m[1], display: m[1] };
  }

  function buildOtherPrefectureFlatCityTree(pref, list, counts) {
    var bucket = {};
    list.forEach(function (areaKey) {
      var b = otherRegionCityBucket(pref, areaKey);
      var fp = b.filterPrefix;
      if (!bucket[fp]) {
        bucket[fp] = { display: b.display, count: 0 };
      }
      bucket[fp].count += counts[areaKey] || 0;
    });
    var items = Object.keys(bucket).map(function (fp) {
      return { full: fp, display: bucket[fp].display, count: bucket[fp].count };
    });
    sortByCount(items);
    return { children: [], items: items };
  }

  function buildUnknownAreaFlatItems(list, counts) {
    var items = list.map(function (a) {
      return { full: a, display: stripPrefFromArea(a), count: counts[a] || 0 };
    });
    sortByCount(items);
    return { children: [], items: items };
  }

  function buildCityTree(areas, counts) {
    var cityMap = {};
    var flat = [];
    areas.forEach(function (area) {
      var cnt = counts[area] || 0;
      var m = area.match(/^(.+[市])(.+[区])$/);
      if (m) {
        if (!cityMap[m[1]]) cityMap[m[1]] = [];
        cityMap[m[1]].push({ full: area, display: m[2], count: cnt });
      } else {
        flat.push({ full: area, display: stripPrefFromArea(area), count: cnt });
      }
    });
    var node = { children: [], items: [] };
    Object.keys(cityMap).forEach(function (city) {
      var list = sortByCount(cityMap[city]);
      var sub = { items: list };
      var sc = countTreeShops(sub);
      /* 区が1つだけの市も「市名（件数）」見出しの下に置き、浜松・静岡・横浜などの階層を揃える */
      node.children.push({
        label: stripPrefFromArea(city) + '（' + sc + '）',
        items: list,
        _shopCount: sc
      });
    });
    sortByCount(flat);
    flat.forEach(function (item) {
      node.items.push(item);
    });
    sortByCount(node.items);
    node.children.sort(function (a, b) { return (b._shopCount || 0) - (a._shopCount || 0); });
    return node;
  }

  function buildOsakaNagoyaFukuokaHierarchy(kind, areas, counts) {
    var bucketFn;
    var stripPref;
    if (kind === 'osaka') {
      bucketFn = function (key) {
        if (/大阪府大阪市/.test(key)) return '大阪市';
        if (/大阪府堺市/.test(key)) return '堺市';
        if (/大阪府東大阪市/.test(key)) return '東大阪市';
        if (key === '大阪府') return '大阪府（住所から市区が特定できない店）';
        var m = key.match(/^大阪府(.+?市)/);
        return m ? m[1] : '大阪府（周辺エリア）';
      };
      stripPref = function (key) {
        if (key.indexOf('大阪府') === 0) return key.slice(3);
        return key;
      };
    } else if (kind === 'nagoya') {
      bucketFn = function (key) {
        if (/愛知県名古屋市/.test(key)) return '名古屋市';
        var m = key.match(/^愛知県(.+?市)/);
        return m ? m[1] : '愛知県（周辺エリア）';
      };
      stripPref = function (key) { return key.indexOf('愛知県') === 0 ? key.slice(3) : key; };
    } else {
      bucketFn = function (key) {
        if (/福岡県福岡市/.test(key)) return '福岡市';
        if (/福岡県北九州市/.test(key)) return '北九州市';
        var m = key.match(/^福岡県(.+?市)/);
        return m ? m[1] : '福岡県（周辺エリア）';
      };
      stripPref = function (key) { return key.indexOf('福岡県') === 0 ? key.slice(3) : key; };
    }
    var buckets = {};
    areas.forEach(function (key) {
      var b = bucketFn(key);
      if (!buckets[b]) buckets[b] = [];
      var disp = stripPref(key) || key;
      // バケット名（市名など）が先頭に重複する場合は除去して区名だけにする
      if (b && disp.indexOf(b) === 0) disp = disp.slice(b.length) || disp;
      buckets[b].push({ full: key, display: disp, count: counts[key] || 0 });
    });
    var children = Object.keys(buckets).map(function (b) {
      var items = sortByCount(buckets[b]);
      var sub = { items: items };
      return {
        label: b + '（' + countTreeShops(sub) + '）',
        items: items,
        _shopCount: countTreeShops(sub)
      };
    });
    children.sort(function (a, b) { return (b._shopCount || 0) - (a._shopCount || 0); });
    return { children: children, items: [] };
  }

  function buildHierarchy(regionId, areas, areaAddresses, areaCounts) {
    var counts = areaCounts || {};
    if (regionId === 'osaka') {
      return buildOsakaNagoyaFukuokaHierarchy('osaka', areas, counts);
    }
    if (regionId === 'nagoya') {
      return buildOsakaNagoyaFukuokaHierarchy('nagoya', areas, counts);
    }
    if (regionId === 'fukuoka') {
      return buildOsakaNagoyaFukuokaHierarchy('fukuoka', areas, counts);
    }
    if (regionId === 'tokyo') {
      var ku = [], shi = [];
      areas.forEach(function (a) {
        var ward = a.indexOf('東京都') === 0 ? a.slice(3) : a;
        var item = { full: a, display: ward, count: counts[a] || 0 };
        if (TOKYO_23KU[ward]) ku.push(item);
        else shi.push(item);
      });
      sortByCount(ku);
      sortByCount(shi);
      var node = { children: [], items: [] };
      if (ku.length) {
        node.children.push({
          label: '23区（' + ku.length + '）',
          items: ku
        });
      }
      if (shi.length) {
        node.children.push({
          label: '23区以外（' + shi.length + '）',
          items: shi
        });
      }
      return node;
    }
    if (regionId === 'other') {
      var prefAreas = {};
      areas.forEach(function (a) {
        var pref = extractPrefecture(areaAddresses[a]);
        if (!pref) {
          if (!prefAreas.__unknown__) prefAreas.__unknown__ = [];
          prefAreas.__unknown__.push(a);
        } else {
          if (!prefAreas[pref]) prefAreas[pref] = [];
          prefAreas[pref].push(a);
        }
      });
      var root = { children: [], items: [] };
      OTHER_PREF_ORDER.forEach(function (pref) {
        var list = prefAreas[pref];
        if (!list || !list.length) return;
        var ct = buildOtherPrefectureFlatCityTree(pref, list, counts);
        var sc = countTreeShops(ct);
        if (sc === 0) return;
        root.children.push({
          label: pref + '（' + sc + '）',
          children: ct.children,
          items: ct.items,
          _shopCount: sc
        });
      });
      if (prefAreas.__unknown__ && prefAreas.__unknown__.length) {
        var ctU = buildUnknownAreaFlatItems(prefAreas.__unknown__, counts);
        if (countTreeShops(ctU) > 0) {
          root.children.push({
            label: '住所不明（' + countTreeShops(ctU) + '）',
            children: ctU.children,
            items: ctU.items
          });
        }
      }
      return root;
    }
    return buildCityTree(areas, counts);
  }

  function createSubareaBtn(fullArea, displayText, shopCount) {
    var btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'search-area-btn search-subarea-btn';
    btn.textContent = displayText + '（' + shopCount + '）';
    btn.setAttribute('data-subarea', fullArea);
    btn.addEventListener('click', function () {
      if (filterState.subArea === fullArea) {
        filterState.subArea = null;
        filterState.subAreaLabel = null;
      } else {
        filterState.subArea = fullArea;
        filterState.subAreaLabel = displayText;
      }
      filterState.station = null;
      var si = document.getElementById('search-station-input');
      if (si) si.value = '';
      document.querySelectorAll('.search-subarea-btn').forEach(function (b) {
        b.classList.toggle('is-active', b.getAttribute('data-subarea') === filterState.subArea);
      });
      renderStationButtons('');
      applyFilters();
    });
    if (filterState.subArea === fullArea) btn.classList.add('is-active');
    return btn;
  }

  function renderTree(container, node, depth) {
    if (node.children && node.children.length > 0) {
      node.children.forEach(function (child) {
        var hasNested = child.children && child.children.length > 0;
        if (!hasNested && child.items && child.items.length > 0) {
          var groupTitle = document.createElement('p');
          groupTitle.className = 'search-subarea-group-title';
          groupTitle.textContent = child.label;
          container.appendChild(groupTitle);
          var flatWrap = document.createElement('div');
          flatWrap.className = 'search-hier-buttons search-hier-buttons--flat';
          child.items.forEach(function (item) {
            flatWrap.appendChild(createSubareaBtn(item.full, item.display, item.count || 0));
          });
          container.appendChild(flatWrap);
          return;
        }
        var det = document.createElement('details');
        det.className = 'search-hier-group search-hier-d' + Math.min(depth, 3);
        var sum = document.createElement('summary');
        sum.className = 'search-hier-summary';
        sum.textContent = child.label;
        det.appendChild(sum);
        var inner = document.createElement('div');
        inner.className = 'search-hier-inner';
        renderTree(inner, child, depth + 1);
        det.appendChild(inner);
        container.appendChild(det);
      });
    }
    if (node.items && node.items.length > 0) {
      var wrap = document.createElement('div');
      wrap.className = 'search-hier-buttons';
      node.items.forEach(function (item) {
        wrap.appendChild(createSubareaBtn(item.full, item.display, item.count || 0));
      });
      container.appendChild(wrap);
    }
  }

  function renderSubareaButtons(regionId) {
    if (!searchSubareaButtons) return;
    searchSubareaButtons.innerHTML = '';
    if (!regionId || !regionHierarchy[regionId]) {
      if (searchSubareaPanel) {
        searchSubareaPanel.setAttribute('hidden', '');
      }
      return;
    }
    if (searchSubareaPanel) {
      searchSubareaPanel.removeAttribute('hidden');
    }
    if (searchSubareaSummary) {
      var regionName = '';
      AREAS.forEach(function (a) { if (a.id === regionId) regionName = a.name; });
      searchSubareaSummary.textContent = regionName + 'のエリア';
    }
    renderTree(searchSubareaButtons, regionHierarchy[regionId], 0);
  }

  /* ── 最寄駅フィルター ── */
  // 件数は、いま選んでいる設備・キーワードも反映した「押したら出てくる店の数」にする
  function buildStationCounts(regionId) {
    var counts = {};
    var tags = filterState.featureTags || [];
    var keyword = (filterState.keyword || '').trim().toLowerCase();
    regionsData.forEach(function (region) {
      if (regionId && region.id !== regionId) return;
      region.shops.forEach(function (shop) {
        var m = shopMeta(shop, region.id);
        if (!m.station || !matchesSubArea(m.area.key, filterState.subArea)) return;
        if (!tags.every(function (t) { return m.tags.indexOf(t) !== -1; })) return;
        if (keyword && !matchesKeyword(m.searchable, keyword)) return;
        counts[m.station] = (counts[m.station] || 0) + 1;
      });
    });
    return counts;
  }

  var stationCountKey = '';
  function stationKey() {
    return (filterState.featureTags || []).join() + '|' + (filterState.keyword || '').trim();
  }

  /** 設備・キーワードが変わったときだけ、駅の件数を出し直す */
  function refreshStationCounts() {
    if (stationCountKey === stationKey()) return;
    var input = document.getElementById('search-station-input');
    renderStationButtons(input ? input.value : '');
  }

  function renderStationButtons(query) {
    var container = document.getElementById('search-station-buttons');
    if (!container) return;
    container.innerHTML = '';
    var q = (query || '').replace(/\s+/g, '');
    // 地域も駅名も指定がないときは、全国の駅を並べても選べないので出さない
    var counts = filterState.regionId || q ? buildStationCounts(filterState.regionId) : {};
    // 選んでいる駅は、0件になっても解除できるように残す
    if (filterState.station && (filterState.regionId || q) && !counts[filterState.station]) counts[filterState.station] = 0;
    stationCountKey = stationKey();
    var entries = Object.keys(counts)
      .filter(function (st) { return !q || st.indexOf(q) !== -1; })
      .sort(function (a, b) { return counts[b] - counts[a]; });
    entries.forEach(function (st) {
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'search-station-btn';
      btn.textContent = st.replace(/駅$/, '') + '（' + counts[st] + '）';
      btn.setAttribute('data-station', st);
      if (filterState.station === st) btn.classList.add('is-active');
      btn.addEventListener('click', function () {
        filterState.station = filterState.station === st ? null : st;
        container.querySelectorAll('.search-station-btn').forEach(function (b) {
          b.classList.toggle('is-active', b.getAttribute('data-station') === filterState.station);
        });
        applyFilters();
      });
      container.appendChild(btn);
    });
  }

  var searchStationInput = document.getElementById('search-station-input');
  if (searchStationInput) {
    searchStationInput.addEventListener('input', function () {
      renderStationButtons(this.value);
    });
  }

  var searchAreaButtons = document.getElementById('search-area-buttons');
  if (searchAreaButtons) {
    AREAS.forEach(function (area) {
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'search-area-btn';
      btn.textContent = area.name;
      btn.setAttribute('data-filter', area.id);
      btn.setAttribute('data-region-name', area.name);
      btn.addEventListener('click', function () {
        deactivateNearbyMode();
        filterState.regionId = filterState.regionId === area.id ? null : area.id;
        filterState.regionName = filterState.regionId ? area.name : '';
        filterState.subArea = null;
        filterState.subAreaLabel = null;
        filterState.station = null;
        var si = document.getElementById('search-station-input');
        if (si) si.value = '';
        document.querySelectorAll('.search-area-btn:not(.search-subarea-btn)').forEach(function (b) {
          b.classList.toggle('is-active', b.getAttribute('data-filter') === filterState.regionId);
        });
        renderSubareaButtons(filterState.regionId);
        renderStationButtons('');
        applyFilters();
      });
      searchAreaButtons.appendChild(btn);
    });
  }

  if (searchKeyword) {
    searchKeyword.addEventListener('input', function () {
      filterState.keyword = this.value;
      applyFilters({ scrollToResults: false });
    });
  }

  bindSearchInputKeyboardAlign();

  if (searchJumpToFeatures) {
    searchJumpToFeatures.addEventListener('click', function (e) {
      e.preventDefault();
      openSearchSidebarIfCollapsed();
      var target = document.getElementById('search-features-section');
      requestAnimationFrame(function () {
        requestAnimationFrame(function () {
          if (!target) return;
          scrollFilterPanelToElement(target);
          try {
            target.focus({ preventScroll: true });
          } catch (err) {
            target.focus();
          }
        });
      });
    });
  }

  var searchFeatureTagsEl = document.getElementById('search-feature-tags');
  if (searchFeatureTagsEl) {
    FEATURE_CATEGORIES.forEach(function (category) {
      var categoryBlock = document.createElement('div');
      categoryBlock.className = 'search-feature-category';
      var categoryTitle = document.createElement('span');
      categoryTitle.className = 'search-feature-category-title';
      categoryTitle.textContent = category.label;
      categoryBlock.appendChild(categoryTitle);
      var tagsWrap = document.createElement('div');
      tagsWrap.className = 'search-feature-tags';
      category.tags.forEach(function (tag) {
        var btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'search-feature-tag';
        btn.textContent = tag;
        btn.setAttribute('data-tag', tag);
        btn.addEventListener('click', function () {
          var idx = filterState.featureTags.indexOf(tag);
          if (idx === -1) filterState.featureTags.push(tag);
          else filterState.featureTags.splice(idx, 1);
          this.classList.toggle('is-active', filterState.featureTags.indexOf(tag) !== -1);
          applyFilters();
        });
        tagsWrap.appendChild(btn);
      });
      categoryBlock.appendChild(tagsWrap);
      searchFeatureTagsEl.appendChild(categoryBlock);
    });
  }

  if (searchFilterClear) searchFilterClear.addEventListener('click', clearFilters);

  // 最初から埋め込んである20件のタグ行を、画面の幅に合わせる
  if (document.querySelector('#search-top-picks.is-static')) refitAllVisibleCardFooters();
  // 今日の営業時間は日によって変わるので、埋め込み済みのカードにもここで入れる
  document.querySelectorAll('#search-top-picks.is-static .spot-card').forEach(function (card) {
    var old = card.querySelector('.spot-info');
    var info = buildCardInfo(JSON.parse(card.getAttribute('data-shop')));
    if (old && info) old.replaceWith(info);
    else if (old) old.remove();
  });
  // 条件つきで開いたときは、データが届くまで全国の件数を出さない
  if (searchResultCountValue && document.documentElement.classList.contains('has-query')) searchResultCountValue.textContent = '読み込み中…';

  var shopModal = document.getElementById('shop-modal');
  var shopModalClose = document.querySelector('.shop-modal-close');
  var shopModalBackdrop = document.querySelector('.shop-modal-backdrop');
  var shopModalShareBtn = document.getElementById('shop-modal-share-btn');
  var shopModalShareFeedback = document.getElementById('shop-modal-share-feedback');
  var currentShopForShare = null;
  var shareFeedbackTimer = null;

  /** DJB2ハッシュで店舗IDを算出（名前+エリアから安定した短いIDを生成） */
  function computeShopId(name, area) {
    var input = (name || '') + '|' + (area || '');
    var hash = 5381;
    for (var i = 0; i < input.length; i++) {
      hash = ((hash << 5) + hash + input.charCodeAt(i)) | 0;
    }
    return (hash >>> 0).toString(36);
  }

  /** Google Maps URL（`?cid=...`）からCIDを取り出す。
   *  CIDはデータのキーであり店名・エリアが変わっても不変なので、
   *  共有URLや外部からのリンクにはこちらを使う。
   *  computeShopId は店名+エリアのハッシュのため、月次更新で店名が変わるとIDが変わってしまう。 */
  function computeShopCid(url) {
    var m = /[?&]cid=(\d+)/.exec(url || '');
    return m ? m[1] : '';
  }

  /** クリップボードへコピー（Clipboard API優先、フォールバックあり） */
  function copyTextToClipboard(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      return navigator.clipboard.writeText(text);
    }
    return new Promise(function (resolve, reject) {
      try {
        var ta = document.createElement('textarea');
        ta.value = text;
        ta.setAttribute('readonly', '');
        ta.style.position = 'fixed';
        ta.style.top = '0';
        ta.style.left = '0';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        var ok = document.execCommand('copy');
        document.body.removeChild(ta);
        if (ok) resolve();
        else reject(new Error('execCommand copy failed'));
      } catch (e) { reject(e); }
    });
  }

  function showShareFeedback(message, isError) {
    if (!shopModalShareFeedback) return;
    shopModalShareFeedback.textContent = message;
    shopModalShareFeedback.classList.toggle('is-error', !!isError);
    shopModalShareFeedback.classList.add('is-visible');
    if (shareFeedbackTimer) clearTimeout(shareFeedbackTimer);
    shareFeedbackTimer = setTimeout(function () {
      if (shopModalShareFeedback) {
        shopModalShareFeedback.classList.remove('is-visible');
      }
    }, 2000);
  }

  function hideShareFeedback() {
    if (!shopModalShareFeedback) return;
    shopModalShareFeedback.classList.remove('is-visible');
    shopModalShareFeedback.classList.remove('is-error');
    shopModalShareFeedback.textContent = '';
    if (shareFeedbackTimer) {
      clearTimeout(shareFeedbackTimer);
      shareFeedbackTimer = null;
    }
  }

  /** モーダル開閉に合わせてURLの `shop` パラメータを更新（他のパラメータは保持） */
  function updateUrlShopParam(shopId) {
    if (!window.history || !window.history.replaceState) return;
    try {
      var params = new URLSearchParams(window.location.search);
      if (shopId) {
        params.set('shop', shopId);
      } else {
        params.delete('shop');
      }
      var query = params.toString();
      var newUrl = window.location.pathname + (query ? '?' + query : '') + window.location.hash;
      window.history.replaceState(null, '', newUrl);
    } catch (e) {}
  }

  /** 共有用のクリーンなURL（フィルタ条件を含まず、`?shop=<id>` のみ）を生成 */
  function buildShareUrlForShop(shop) {
    var id = computeShopCid(shop.url) || computeShopId(shop.name, shop.area);
    return window.location.origin + window.location.pathname + '?shop=' + id;
  }

  /** URLに `?shop=<id>` があれば shopIdMap から店舗データを探してモーダルを開く */
  function tryOpenShopFromUrl() {
    try {
      var params = new URLSearchParams(window.location.search);
      var targetId = params.get('shop');
      if (!targetId) return;
      var shopData = shopIdMap[targetId];
      if (shopData) {
        openShopModal(shopData);
      }
    } catch (e) {}
  }

  function openShopModal(shop) {
    if (!shopModal || !shop) return;
    var area = shop.area || '';
    var name = shop.name || '';
    var description = shop.description || '—';
    var accessRaw = shop.access && String(shop.access).trim();
    var access = accessRaw || '—';
    var priceNote = (shop.priceNote && String(shop.priceNote).trim()) || '—';
    var reservation = (shop.reservation && String(shop.reservation).trim()) || '—';
    var payment = (shop.payment && String(shop.payment).trim()) || '—';
    var tags = shop.tags || [];
    var features = shop.features || [];
    var allFeatures = tags.concat(features).filter(Boolean).sort(function (a, b) {
      var ia = TAG_ORDER.indexOf(a);
      var ib = TAG_ORDER.indexOf(b);
      if (ia === -1) ia = TAG_ORDER.length;
      if (ib === -1) ib = TAG_ORDER.length;
      return ia - ib;
    });
    var url = shop.url || '';
    var phone = shop.phone || '';
    var address = shop.address || shop.住所 || '';
    var closedDay = shop.closedDay || shop.定休日 || '';
    var officialUrl = shop.officialUrl || shop.official || '';
    var rating = shop.rating != null ? Number(shop.rating) : null;
    var ratingCount = shop.ratingCount != null ? Number(shop.ratingCount) : null;

    document.getElementById('shop-modal-area').textContent = area;
    document.getElementById('shop-modal-name').textContent = name;
    document.getElementById('shop-modal-access').textContent = access || '—';
    var addressEl = document.getElementById('shop-modal-address');
    if (addressEl) addressEl.textContent = address || '—';
    var phoneDd = document.getElementById('shop-modal-phone');
    if (phoneDd) {
      phoneDd.innerHTML = '';
      if (phone) {
        var phoneLink = document.createElement('a');
        phoneLink.href = 'tel:' + phone.replace(/\D/g, '');
        phoneLink.className = 'shop-modal-phone-link';
        phoneLink.textContent = phone;
        phoneLink.addEventListener('click', function () {
          if (typeof gtag === 'function') gtag('event', 'shop_phone_click', { shop_name: name, shop_area: area });
        });
        phoneDd.appendChild(phoneLink);
      } else {
        phoneDd.textContent = '—';
      }
    }
    var closedEl = document.getElementById('shop-modal-closed');
    if (closedEl) closedEl.textContent = closedDay || '—';
    document.getElementById('shop-modal-hours').textContent =
      formatHoursMultiline(shop.hoursNote || '') || '店舗に要確認';
    document.getElementById('shop-modal-price').textContent = priceNote;
    document.getElementById('shop-modal-reservation').textContent = reservation;
    document.getElementById('shop-modal-payment').textContent = payment;
    document.getElementById('shop-modal-desc').textContent = description;

    var featuresEl = document.getElementById('shop-modal-features');
    if (allFeatures.length) {
      featuresEl.textContent = allFeatures.join('、');
    } else {
      featuresEl.textContent = '—';
    }

    var reviewEl = document.getElementById('shop-modal-review');
    if (reviewEl) {
      reviewEl.innerHTML = '';
      // shop.url は Google Maps の cid 付きプレイスURL。直接開けば口コミ欄が表示される
      var reviewUrl = url;
      if (!reviewUrl) {
        var googleQuery = name + (address ? ' ' + address : '');
        reviewUrl = 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(googleQuery);
      }
      var reviewLink = document.createElement('a');
      reviewLink.href = reviewUrl;
      reviewLink.target = '_blank';
      reviewLink.rel = 'noopener noreferrer';
      reviewLink.className = 'shop-modal-inline-link';
      reviewLink.textContent = rating != null && ratingCount != null ? '★' + rating + '（' + ratingCount + '件）・Googleマップで口コミを見る' : 'Googleマップで評価・口コミを見る';
      reviewEl.appendChild(reviewLink);
    }

    var mapEl = document.getElementById('shop-modal-map');
    if (mapEl) {
      mapEl.innerHTML = '';
      var lat = shop._lat;
      var lng = shop._lng;
      var isMobile = window.innerWidth <= 640;
      if (!isMobile && lat != null && lng != null) {
        var iframe = document.createElement('iframe');
        iframe.className = 'shop-modal-map-iframe';
        iframe.src = 'https://maps.google.com/maps?q=' + lat + ',' + lng + '&z=16&output=embed&hl=ja';
        iframe.width = '100%';
        iframe.height = '250';
        iframe.setAttribute('frameborder', '0');
        iframe.setAttribute('allowfullscreen', '');
        iframe.setAttribute('loading', 'lazy');
        iframe.setAttribute('referrerpolicy', 'no-referrer-when-downgrade');
        mapEl.appendChild(iframe);
      }
    }

    var officialEl = document.getElementById('shop-modal-official');
    if (officialEl) {
      officialEl.innerHTML = '';
      if (officialUrl) {
        var officialLink = document.createElement('a');
        officialLink.href = officialUrl;
        officialLink.target = '_blank';
        officialLink.rel = 'noopener noreferrer';
        officialLink.className = 'shop-modal-inline-link';
        officialLink.textContent = '公式サイトを開く ↗';
        officialLink.addEventListener('click', function () {
          if (typeof gtag === 'function') gtag('event', 'shop_official_click', { shop_name: name, shop_area: area });
        });
        officialEl.appendChild(officialLink);
      } else {
        officialEl.textContent = '—';
      }
    }

    var linksEl = document.getElementById('shop-modal-links');
    linksEl.innerHTML = '';
    appendShopPageLink(linksEl, shop, function () { return currentShopForShare === shop; });

    var existingPhoto = document.getElementById('shop-modal-photo-wrap');
    if (existingPhoto) existingPhoto.remove();
    if (shop.placeId) {
      fetchShopPhoto(shop.placeId, function (photo) {
        insertShopPhoto(photo, shopModal, shop.name);
      });
    }

    currentShopForShare = shop;
    hideShareFeedback();
    updateUrlShopParam(computeShopCid(shop.url) || computeShopId(shop.name, shop.area));

    // 店舗詳細の開封を計測する。以前は updateUrlShopParam の replaceState を
    // GA4拡張計測が page_view として拾っていたが、その設定を切った（2026-08-02）ため
    // 明示的なイベントで数える。PVと違いモーダル開封だけを正確に数えられる。
    if (typeof gtag === 'function') {
      gtag('event', 'shop_modal_open', { shop_name: shop.name, shop_area: shop.area });
    }

    shopModal.classList.add('is-open');
    shopModal.setAttribute('aria-hidden', 'false');
    document.body.style.overflow = 'hidden';
  }

  function closeShopModal() {
    if (!shopModal) return;
    shopModal.classList.remove('is-open');
    shopModal.setAttribute('aria-hidden', 'true');
    document.body.style.overflow = '';
    currentShopForShare = null;
    hideShareFeedback();
    updateUrlShopParam(null);
  }

  if (shopModalShareBtn) {
    shopModalShareBtn.addEventListener('click', function () {
      if (!currentShopForShare) return;
      var shareUrl = buildShareUrlForShop(currentShopForShare);
      copyTextToClipboard(shareUrl).then(function () {
        showShareFeedback('URLをコピーしました');
        if (typeof gtag === 'function') {
          try {
            gtag('event', 'share_shop', {
              shop_name: currentShopForShare.name || '',
              shop_id: computeShopId(currentShopForShare.name, currentShopForShare.area)
            });
          } catch (e) {}
        }
      }).catch(function () {
        showShareFeedback('コピーに失敗しました', true);
      });
    });
  }

  if (shopModalClose) shopModalClose.addEventListener('click', closeShopModal);
  if (shopModalBackdrop) shopModalBackdrop.addEventListener('click', closeShopModal);
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && shopModal && shopModal.classList.contains('is-open')) closeShopModal();
  });

  if (searchResultsContainer) {
    searchResultsContainer.addEventListener('click', function (e) {
      var card = e.target.closest('.spot-card');
      if (!card) return;
      var raw = card.getAttribute('data-shop');
      if (!raw) return;
      try {
        openShopModal(JSON.parse(raw));
      } catch (err) {}
    });
  }

  // ── 現在地から探す ──

  var nearbyBtn = document.getElementById('search-nearby-btn');
  var nearbyStatus = document.getElementById('search-nearby-status');
  var nearbyOptionsWrap = document.getElementById('search-nearby-options');
  var nearbyRadiusWrap = document.getElementById('search-nearby-radius');
  var nearbySortWrap = document.getElementById('search-nearby-sort');
  var nearbyResultsBlock = null;
  var NEARBY_MAX = 50;

  function buildNearbyCard(entry) {
    var card = buildShopCard(entry.shop, entry.regionId);
    if (entry.distance != null) {
      var header = card.querySelector('.spot-card-header');
      if (header) {
        var badge = document.createElement('span');
        badge.className = 'spot-distance';
        badge.textContent = formatDistance(entry.distance);
        var areaEl = header.querySelector('.spot-area');
        if (areaEl) {
          areaEl.insertAdjacentElement('afterend', badge);
        } else {
          header.insertBefore(badge, header.firstChild);
        }
      }
    }
    return card;
  }

  function renderNearbyResults(entries, capped) {
    // 通常ブロックを隠す
    searchResultsContainer.querySelectorAll('.spot-block').forEach(function (b) {
      b.style.display = 'none';
    });

    if (!nearbyResultsBlock) {
      nearbyResultsBlock = document.createElement('div');
      nearbyResultsBlock.id = 'nearby-results';
      nearbyResultsBlock.className = 'spot-block';
      searchResultsContainer.appendChild(nearbyResultsBlock);
    }
    clearFilteredBlocks();
    nearbyResultsBlock.innerHTML = '';
    nearbyResultsBlock.style.display = '';

    if (entries.length === 0) {
      var empty = document.createElement('p');
      empty.className = 'search-nearby-empty';
      var radiusKm = filterState.nearbyRadius;
      empty.textContent = radiusKm
        ? '半径' + radiusKm + 'km以内にシーシャカフェが見つかりませんでした。距離を広げて検索してみてください。'
        : '条件に一致するシーシャカフェが見つかりませんでした。';
      nearbyResultsBlock.appendChild(empty);
      updateSearchResultToolbar(0);
      return;
    }

    var grid = document.createElement('div');
    grid.className = 'spot-grid';
    nearbyResultsBlock.appendChild(grid);
    renderCardsInSteps(entries, buildNearbyCard, function () { return grid; });

    if (capped) {
      var note = document.createElement('p');
      note.className = 'search-nearby-cap-note';
      note.textContent = '近い順に' + NEARBY_MAX + '件を表示しています。距離を指定すると範囲内の全店舗を表示できます。';
      nearbyResultsBlock.appendChild(note);
    }

    updateSearchResultToolbar(entries.length);
  }

  function applyNearbyFilters() {
    if (!filterState.nearbyMode || filterState.userLat == null) return;
    if (!allShops.length) return; // データが届いたら applyFilters から呼ばれる
    if (searchLoading) searchLoading.classList.add('is-hidden');
    var keyword = (filterState.keyword || '').trim().toLowerCase();
    var featureTags = filterState.featureTags || [];

    var filtered = allShops.filter(function (entry) {
      var shop = entry.shop;
      if (shop._lat == null || shop._lng == null) return false;
      var m = shopMeta(shop, entry.regionId);
      var matchKeyword = !keyword || matchesKeyword(m.searchable, keyword);
      var matchFeatures = featureTags.every(function (t) { return m.tags.indexOf(t) !== -1; });
      return matchKeyword && matchFeatures;
    });

    filtered.forEach(function (entry) {
      entry.distance = haversineDistance(filterState.userLat, filterState.userLng, entry.shop._lat, entry.shop._lng);
    });

    var radiusKm = filterState.nearbyRadius;
    if (radiusKm) {
      filtered = filtered.filter(function (e) { return e.distance <= radiusKm; });
    }

    // 距離順で並べる（制限なし時の上位抽出用）
    filtered.sort(function (a, b) { return a.distance - b.distance; });

    if (!radiusKm) {
      var capped = filtered.length > NEARBY_MAX;
      filtered = filtered.slice(0, NEARBY_MAX);
      if (filterState.nearbySort === 'rating') {
        filtered.sort(function (a, b) { return shopScore(b.shop) - shopScore(a.shop); });
      }
      renderNearbyResults(filtered, capped);
    } else {
      if (filterState.nearbySort === 'rating') {
        filtered.sort(function (a, b) { return shopScore(b.shop) - shopScore(a.shop); });
      }
      renderNearbyResults(filtered);
    }
  }

  function activateNearbyMode(lat, lng) {
    filterState.nearbyMode = true;
    filterState.userLat = lat;
    filterState.userLng = lng;
    // 地域フィルタをクリア（全国から距離順で表示）
    filterState.regionId = null;
    filterState.regionName = '';
    filterState.subArea = null;
    filterState.subAreaLabel = null;
    filterState.station = null;
    document.querySelectorAll('.search-area-btn').forEach(function (btn) {
      btn.classList.remove('is-active');
    });
    renderSubareaButtons(null);
    if (nearbyBtn) nearbyBtn.classList.add('is-active');
    if (nearbyStatus) { nearbyStatus.textContent = ''; nearbyStatus.classList.remove('is-error'); }
    if (nearbyOptionsWrap) nearbyOptionsWrap.classList.add('is-visible');
    applyNearbyFilters();
  }

  function deactivateNearbyMode() {
    if (!filterState.nearbyMode) return;
    filterState.nearbyMode = false;
    filterState.userLat = null;
    filterState.userLng = null;
    // UIを即座に更新（ボタン・オプション非表示）
    if (nearbyBtn) nearbyBtn.classList.remove('is-active');
    if (nearbyStatus) { nearbyStatus.textContent = ''; nearbyStatus.classList.remove('is-error'); }
    if (nearbyOptionsWrap) nearbyOptionsWrap.classList.remove('is-visible');
    // nearby結果を消す（通常ブロックの復元は後続の applyFilters に委ねる）
    if (nearbyResultsBlock) {
      nearbyResultsBlock.style.display = 'none';
    }
    searchResultsContainer.querySelectorAll('.spot-block:not(#nearby-results)').forEach(function (b) {
      b.style.display = '';
    });
  }

  if (nearbyBtn) {
    nearbyBtn.addEventListener('click', function () {
      if (filterState.nearbyMode) {
        deactivateNearbyMode();
        requestAnimationFrame(function () {
          applyFilters({ scrollToResults: false });
        });
        return;
      }
      if (!navigator.geolocation) {
        if (nearbyStatus) {
          nearbyStatus.textContent = '位置情報に非対応のブラウザです';
          nearbyStatus.classList.add('is-error');
        }
        return;
      }
      if (nearbyStatus) {
        nearbyStatus.textContent = '位置情報を取得中…';
        nearbyStatus.classList.remove('is-error');
      }
      nearbyBtn.disabled = true;
      navigator.geolocation.getCurrentPosition(
        function (pos) {
          nearbyBtn.disabled = false;
          activateNearbyMode(pos.coords.latitude, pos.coords.longitude);
        },
        function (err) {
          nearbyBtn.disabled = false;
          if (!nearbyStatus) return;
          var msg = '位置情報を取得できませんでした';
          if (err && err.code === 1) msg = '位置情報の許可が必要です';
          else if (err && err.code === 3) msg = '取得がタイムアウトしました';
          else if (location.protocol !== 'https:') msg = 'HTTPS環境でのみ利用できます';
          nearbyStatus.textContent = msg;
          nearbyStatus.classList.add('is-error');
        },
        { enableHighAccuracy: true, timeout: 10000 }
      );
    });
  }

  if (nearbyRadiusWrap) {
    nearbyRadiusWrap.addEventListener('click', function (e) {
      var btn = e.target.closest('.search-nearby-radius-btn');
      if (!btn) return;
      var r = Number(btn.getAttribute('data-radius'));
      filterState.nearbyRadius = r;
      nearbyRadiusWrap.querySelectorAll('.search-nearby-radius-btn').forEach(function (b) {
        b.classList.toggle('is-active', b === btn);
      });
      applyNearbyFilters();
    });
  }

  if (nearbySortWrap) {
    nearbySortWrap.addEventListener('click', function (e) {
      var item = e.target.closest('.search-nearby-sort-item');
      if (!item || item.classList.contains('is-current')) return;
      e.preventDefault();
      filterState.nearbySort = item.getAttribute('data-sort');
      nearbySortWrap.querySelectorAll('.search-nearby-sort-item').forEach(function (el) {
        var isCurrent = el === item;
        if (isCurrent) {
          var span = document.createElement('span');
          span.className = 'search-nearby-sort-item is-current';
          span.setAttribute('data-sort', el.getAttribute('data-sort'));
          span.textContent = el.textContent;
          el.parentNode.replaceChild(span, el);
        } else if (el.classList.contains('is-current')) {
          var a = document.createElement('a');
          a.href = '#';
          a.className = 'search-nearby-sort-item';
          a.setAttribute('data-sort', el.getAttribute('data-sort'));
          a.textContent = el.textContent;
          el.parentNode.replaceChild(a, el);
        }
      });
      applyNearbyFilters();
    });
  }

  // ── 店舗個別ページへのリンク（2026-11-08） ──
  // どの店に /shop/<CID> があるかは gen_shop_pages.py が出力する shop-pages.json で判定する。
  // モーダルを初めて開いたときに1回だけ読み込む（約5KB）。
  var shopPagesSet = null;
  var shopPagesLoading = null;
  function loadShopPages(callback) {
    // 読み込み済みでも必ず非同期で呼ぶ（呼び出し元が currentShopForShare を設定し終えてから判定させるため）
    if (shopPagesSet) { Promise.resolve(shopPagesSet).then(callback); return; }
    if (!shopPagesLoading) {
      shopPagesLoading = fetch('/shop-pages.json')
        .then(function (res) { return res.ok ? res.json() : []; })
        .then(function (list) {
          shopPagesSet = {};
          (list || []).forEach(function (c) { shopPagesSet[c] = true; });
          return shopPagesSet;
        })
        .catch(function () { shopPagesSet = {}; return shopPagesSet; });
    }
    shopPagesLoading.then(callback);
  }

  // ポップアップの下端に常に見えるボタンとして出す（2026-12-23。以前は地図の下の文字リンクで気づかれにくかった）
  function appendShopPageLink(linksEl, shop, isStillCurrent) {
    var inner = linksEl && linksEl.closest('.shop-modal-inner');
    if (!inner) return;
    var old = inner.querySelector('.shop-modal-cta');
    if (old) old.remove();
    inner.classList.remove('has-cta');
    var m = String(shop.url || '').match(/cid=(\d+)/);
    if (!m) return;
    var cid = m[1];
    loadShopPages(function (set) {
      if (!set[cid] || !isStillCurrent() || inner.querySelector('.shop-modal-cta')) return;
      var bar = document.createElement('div');
      bar.className = 'shop-modal-cta';
      var a = document.createElement('a');
      a.href = '/shop/' + cid;
      a.textContent = 'この店舗のページを見る';
      a.addEventListener('click', function () {
        if (typeof gtag === 'function') gtag('event', 'shop_page_click', { shop_name: shop.name, shop_area: shop.area });
      });
      bar.appendChild(a);
      inner.appendChild(bar);
      inner.classList.add('has-cta');
    });
  }

  var url = new URL('shops.json', window.location.href).href;
  fetch(url)
    .then(function (res) { return res.ok ? res.json() : Promise.reject(new Error('読み込み失敗')); })
    .then(function (data) {
      var regions = data.regions || [];
      regionAreasMap = {};
      regionHierarchy = {};
      regions.forEach(function (region) {
        var set = {};
        var areaAddresses = {};
        var areaCounts = {};
        (region.shops || []).forEach(function (shop) {
          var na = typeof normalizeShopArea === 'function'
            ? normalizeShopArea(shop, region.id)
            : { key: shop.area || '', display: shop.area || '' };
          var key = na.key;
          if (!key) return;
          set[key] = true;
          areaCounts[key] = (areaCounts[key] || 0) + 1;
          if (!areaAddresses[key] && shop.address) {
            areaAddresses[key] = shop.address;
          }
        });
        regionAreasMap[region.id] = Object.keys(set).sort();
        regionHierarchy[region.id] = buildHierarchy(region.id, Object.keys(set), areaAddresses, areaCounts);
      });

      var initialArea = getInitialArea();
      if (initialArea) {
        filterState.regionId = initialArea;
        var names = { tokyo: '東京', osaka: '大阪', nagoya: '名古屋', fukuoka: '福岡', other: 'その他' };
        filterState.regionName = names[initialArea] || '';
      }

      var initialFeatures = getInitialFeatures();
      if (initialFeatures.length) {
        filterState.featureTags = initialFeatures;
      }

      // トップページの検索欄・構造化データの SearchAction から `?keyword=` で渡される
      var initialKeyword = (new URLSearchParams(window.location.search).get('keyword') || '').trim();
      if (initialKeyword) {
        filterState.keyword = initialKeyword;
        if (searchKeyword) searchKeyword.value = initialKeyword;
      }

      // 全店舗を flat 配列に格納（現在地検索で使用）
      allShops = [];
      regions.forEach(function (region) {
        (region.shops || []).forEach(function (shop) {
          allShops.push({ shop: shop, regionId: region.id });
        });
      });

      // ソート済みデータを保存（オンデマンドレンダリング用）
      regionsData = regions.map(function (region) {
        return { id: region.id, name: region.name, shops: sortShopsByScore(region.shops || []) };
      });
      totalShopCount = allShops.length;

      // shopIdMap を構築（?shop= パラメータ用）
      allShops.forEach(function (entry) {
        var shop = entry.shop;
        var na = typeof normalizeShopArea === 'function'
          ? normalizeShopArea(shop, entry.regionId)
          : { key: shop.area || '', display: shop.area || '' };
        var shopData = {
          name: shop.name || '',
          area: na.display,
          description: shop.description || '',
          hoursNote: shop.hoursNote || '',
          tags: shop.tags || [],
          access: shop.access || '',
          address: shop.address || shop['住所'] || '',
          priceNote: shop.priceNote || '',
          reservation: shop.reservation || '',
          features: shop.features || [],
          payment: shop.payment || '',
          closedDay: shop.closedDay || shop['定休日'] || '',
          url: shop.url || '',
          phone: shop.phone || '',
          officialUrl: shop.officialUrl || shop.official || '',
          rating: shop.rating,
          ratingCount: shop.ratingCount,
          _lat: shop._lat,
          _lng: shop._lng,
          placeId: shop.placeId || ''
        };
        // ハッシュIDとCIDの両方をキーにする。
        // エリアLPのJSON-LDは `/search?shop=<CID>` を出力しているため、
        // CIDを受け付けないと当該リンクがモーダルを開けない（2026-09-05 修正）。
        var id = computeShopId(shopData.name, shopData.area);
        shopIdMap[id] = shopData;
        var cid = computeShopCid(shopData.url);
        if (cid) shopIdMap[cid] = shopData;
      });

      // 初期エリア指定がある場合のみそのリージョンをレンダリング（chunk 描画）
      if (initialArea) {
        ensureRegionRendered(initialArea);
        if (searchLoading) searchLoading.classList.add('is-hidden');
      }
      // 初期エリア指定がない場合は applyFilters でおすすめ順を表示する

      document.querySelectorAll('#search-area-buttons > .search-area-btn').forEach(function (btn) {
        btn.classList.toggle('is-active', btn.getAttribute('data-filter') === filterState.regionId);
      });

      if (filterState.subArea && !filterState.subAreaLabel && filterState.regionId) {
        var sk = filterState.subArea;
        var rid = filterState.regionId;
        if (rid === 'tokyo' && sk.indexOf('東京都') === 0) filterState.subAreaLabel = sk.slice(3);
        else if (rid === 'osaka' && sk.indexOf('大阪府') === 0) filterState.subAreaLabel = sk.slice(3);
        else if (rid === 'nagoya' && sk.indexOf('愛知県') === 0) filterState.subAreaLabel = sk.slice(3);
        else if (rid === 'fukuoka' && sk.indexOf('福岡県') === 0) filterState.subAreaLabel = sk.slice(3);
        else if (rid === 'other') filterState.subAreaLabel = stripPrefFromArea(sk) || sk;
        else filterState.subAreaLabel = sk;
      }

      renderSubareaButtons(filterState.regionId);
      document.querySelectorAll('.search-subarea-btn').forEach(function (b) {
        b.classList.toggle('is-active', b.getAttribute('data-subarea') === filterState.subArea);
      });
      renderStationButtons('');
      document.querySelectorAll('.search-feature-tag').forEach(function (btn) {
        btn.classList.toggle('is-active', filterState.featureTags.indexOf(btn.getAttribute('data-tag')) !== -1);
      });
      applyFilters({ scrollToResults: false });

      // URLの `shop` パラメータがあれば対応する店舗モーダルを自動で開く
      tryOpenShopFromUrl();

      // トップページの「現在地から探す」は `?nearby=1` で来る
      if (nearbyBtn && new URLSearchParams(window.location.search).get('nearby') === '1') nearbyBtn.click();
    })
    .catch(function () {
      if (searchLoading) {
        if (searchResultsContainer) searchResultsContainer.classList.add('is-failed');
        searchLoading.textContent = '店舗情報の読み込みに失敗しました。しばらくしてから再読み込みしてください。';
        searchLoading.classList.remove('is-hidden');
      }
      if (searchResultConditions) {
        searchResultConditions.textContent = '店舗データを読み込めませんでした。';
      }
      if (searchResultCountValue) {
        searchResultCountValue.textContent = '—';
      }
    });
})();
