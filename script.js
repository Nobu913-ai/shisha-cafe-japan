(function () {
  'use strict';

  var TAG_ORDER = ['Wi-Fi', '電源', 'クレカ可', '個室', '駐車場', 'テラス席', 'アルコール', 'フリードリンク', 'ノンニコチン', 'シェア台'];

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

  function insertShopPhoto(photo, shopName) {
    var existing = document.getElementById('shop-modal-photo-wrap');
    if (existing) existing.remove();
    if (!photo || !photo.photoUrl) return;
    var aiDesc = shopModal ? shopModal.querySelector('.shop-modal-ai-desc') : null;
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

  // 店舗ページの公式サイト・電話のクリックを、モーダルと同じイベント名で計測する（2026-12-23）
  if (document.body.classList.contains('shop-page')) {
    document.addEventListener('click', function (e) {
      var link = e.target.closest('main a');
      if (!link || typeof gtag !== 'function') return;
      var ev = link.protocol === 'tel:' ? 'shop_phone_click' : link.textContent.indexOf('公式サイト') === 0 ? 'shop_official_click' : '';
      if (!ev) return;
      var h1 = document.querySelector('main h1');
      var areaEl = document.querySelector('main .shop-modal-area');
      gtag('event', ev, { shop_name: h1 ? h1.textContent.trim() : '', shop_area: areaEl ? areaEl.textContent.trim() : '' });
    });
  }

  // 店舗個別ページの写真（モーダルと同じ写真Worker・7日キャッシュ）。
  // 店舗ページ: 今日の曜日の営業時間を強調し、店名の下にも出す（日本時間で判定）
  var hourRows = document.querySelectorAll('.shop-hours li[data-day]');
  if (hourRows.length) {
    var jstDay = new Date(Date.now() + 9 * 3600 * 1000).getUTCDay();
    var todayLine = document.getElementById('shop-today');
    hourRows.forEach(function (li) {
      if (Number(li.getAttribute('data-day')) !== jstDay) return;
      li.classList.add('is-today');
      if (!todayLine) return;
      var label = document.createElement('b');
      label.textContent = li.firstChild.textContent + '曜日 ' + li.textContent.slice(1);
      todayLine.appendChild(label);
      todayLine.hidden = false;
    });
  }

  // ページ側に placeId を持つ空の枠（.shop-page-photo-slot）があるときだけ動く。
  var photoSlot = document.querySelector('.shop-page-photo-slot[data-shop-photo]');
  if (photoSlot && photoSlot.getAttribute('data-shop-photo')) {
    fetchShopPhoto(photoSlot.getAttribute('data-shop-photo'), function (photo) {
      if (!photo || !photo.photoUrl) return;
      var wrap = document.createElement('div');
      wrap.className = 'shop-modal-photo-wrap';
      var img = document.createElement('img');
      img.className = 'shop-modal-photo';
      img.src = photo.photoUrl;
      var nm = photoSlot.getAttribute('data-shop-name');
      img.alt = nm ? nm + 'の店舗写真' : '店舗写真';
      img.loading = 'lazy';
      wrap.appendChild(img);
      wrap.appendChild(buildAttributionEl(photo.attributions));
      photoSlot.appendChild(wrap);
    });
  }

  function shopScore(shop) {
    var r = Number(shop.rating) || 0;
    var c = Number(shop.ratingCount) || 0;
    if (!r) return -1;
    return r * Math.log(c + 1);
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

  function scrollToHash(hash, smooth) {
    var el = document.getElementById(hash);
    if (!el) return;
    var headerH = document.querySelector('.header') ? document.querySelector('.header').offsetHeight : 0;
    var top = el.getBoundingClientRect().top + window.pageYOffset - headerH - 16;
    window.scrollTo({ top: top, behavior: smooth ? 'smooth' : 'auto' });
  }

  document.querySelectorAll('.nav a[href^="#"]').forEach(function (link) {
    link.addEventListener('click', function (e) {
      var hash = link.getAttribute('href').slice(1);
      if (hash && document.getElementById(hash)) {
        e.preventDefault();
        scrollToHash(hash, true);
      }
    });
  });

  if (window.location.hash) {
    var hash = window.location.hash.slice(1);
    setTimeout(function () { scrollToHash(hash, false); }, 100);
  }

  var aboutDetailModal = document.getElementById('about-detail-modal');
  var aboutDetailBody = document.getElementById('about-detail-body');
  var aboutDetailBackdrop = document.querySelector('.about-detail-backdrop');
  var aboutDetailClose = document.querySelector('.about-detail-close');

  function openAboutDetail(key) {
    if (!aboutDetailModal || !aboutDetailBody) return;
    var tpl = document.getElementById('about-detail-' + key);
    if (!tpl || !tpl.content) return;
    aboutDetailBody.innerHTML = '';
    var clone = document.importNode(tpl.content, true);
    aboutDetailBody.appendChild(clone);
    aboutDetailModal.classList.add('is-open');
    aboutDetailModal.setAttribute('aria-hidden', 'false');
    document.body.style.overflow = 'hidden';
  }

  function closeAboutDetail() {
    if (!aboutDetailModal) return;
    aboutDetailModal.classList.remove('is-open');
    aboutDetailModal.setAttribute('aria-hidden', 'true');
    document.body.style.overflow = '';
  }

  document.querySelectorAll('.about-card--clickable').forEach(function (btn) {
    btn.addEventListener('click', function () {
      var key = this.getAttribute('data-about-detail');
      if (key) openAboutDetail(key);
    });
  });
  if (aboutDetailClose) aboutDetailClose.addEventListener('click', closeAboutDetail);
  if (aboutDetailBackdrop) aboutDetailBackdrop.addEventListener('click', closeAboutDetail);
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && aboutDetailModal && aboutDetailModal.classList.contains('is-open')) closeAboutDetail();
  });

  var shopModal = document.getElementById('shop-modal');
  var shopModalBackdrop = shopModal ? shopModal.querySelector('.shop-modal-backdrop') : null;
  var shopModalClose = shopModal ? shopModal.querySelector('.shop-modal-close') : null;
  var shopModalShareBtn = document.getElementById('shop-modal-share-btn');
  var shopModalShareFeedback = document.getElementById('shop-modal-share-feedback');
  var currentShopForShare = null;

  /** Google Maps URL（`?cid=...`）からCIDを取り出す。
   *  CIDはデータのキーで店名・エリアが変わっても不変なので共有URLに使う。 */
  function computeShopCid(url) {
    var m = /[?&]cid=(\d+)/.exec(url || '');
    return m ? m[1] : '';
  }

  /** 共有URL。店舗ページがあればそれを、無ければ検索ページのディープリンクを返す。 */
  function buildShareUrlForShop(shop) {
    var cid = computeShopCid(shop && shop.url);
    if (!cid) return window.location.origin + window.location.pathname;
    return window.location.origin + '/search?shop=' + cid;
  }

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
        if (ok) resolve(); else reject(new Error('execCommand copy failed'));
      } catch (e) { reject(e); }
    });
  }

  function showShareFeedback(el, message, isError) {
    if (!el) return;
    el.textContent = message;
    el.classList.toggle('is-error', !!isError);
    setTimeout(function () { el.textContent = ''; el.classList.remove('is-error'); }, 2400);
  }

  /** 共有ボタンの共通配線。モーダルにも店舗ページにも同じ挙動を与える。 */
  function wireShareButton(btn, feedbackEl, getUrl) {
    if (!btn) return;
    btn.addEventListener('click', function () {
      var url = getUrl();
      if (!url) return;
      copyTextToClipboard(url).then(function () {
        showShareFeedback(feedbackEl, 'URLをコピーしました', false);
      }).catch(function () {
        showShareFeedback(feedbackEl, 'コピーできませんでした', true);
      });
    });
  }

  wireShareButton(shopModalShareBtn, shopModalShareFeedback, function () {
    return currentShopForShare ? buildShareUrlForShop(currentShopForShare) : '';
  });

  // 店舗個別ページ（/shop/<CID>）の共有ボタン。共有するのはページ自身のURL。
  var pageShareBtn = document.getElementById('shop-page-share-btn');
  if (pageShareBtn) {
    wireShareButton(pageShareBtn, document.getElementById('shop-page-share-feedback'), function () {
      return window.location.origin + window.location.pathname;
    });
  }

  window.openShopModal = openShopModal;
  function openShopModal(shop) {
    if (!shopModal || !shop) return;
    var area = shop.area || '';
    var name = shop.name || '';
    var description = shop.description || '—';
    var hours = formatHoursMultiline(shop.hoursNote || '') || '店舗に要確認';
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
    document.getElementById('shop-modal-hours').textContent = hours;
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
        insertShopPhoto(photo, shop.name);
      });
    }

    // 店舗詳細の開封を計測（search.js 側と同じイベント名で揃える）。
    // トップ・ランキングのモーダルは replaceState を呼ばないため、
    // これまで開封が一切計測されていなかった。
    if (typeof gtag === 'function') {
      gtag('event', 'shop_modal_open', { shop_name: shop.name, shop_area: shop.area });
    }

    currentShopForShare = shop;
    if (shopModalShareFeedback) shopModalShareFeedback.textContent = '';

    shopModal.classList.add('is-open');
    shopModal.setAttribute('aria-hidden', 'false');
    document.body.style.overflow = 'hidden';
  }

  function closeShopModal() {
    if (!shopModal) return;
    shopModal.classList.remove('is-open');
    shopModal.setAttribute('aria-hidden', 'true');
    document.body.style.overflow = '';
  }

  if (shopModalClose) shopModalClose.addEventListener('click', closeShopModal);
  if (shopModalBackdrop) shopModalBackdrop.addEventListener('click', closeShopModal);
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && shopModal && shopModal.classList.contains('is-open')) closeShopModal();
  });

  // ── ランキング: タブ切り替え＆カードクリック（HTML は事前レンダリング済み） ──
  var rankContainer = document.getElementById('ranking-container');
  if (rankContainer) {
    var tabBar = rankContainer.querySelector('.rank-tabs');
    if (tabBar) {
      tabBar.addEventListener('click', function (e) {
        var btn = e.target.closest('.rank-tab');
        if (!btn) return;
        var rid = btn.getAttribute('data-region');
        tabBar.querySelectorAll('.rank-tab').forEach(function (t) {
          var active = t.getAttribute('data-region') === rid;
          t.classList.toggle('is-active', active);
          t.setAttribute('aria-selected', active ? 'true' : 'false');
        });
        rankContainer.querySelectorAll('.rank-panel').forEach(function (p) {
          var active = p.id === 'rank-panel-' + rid;
          p.classList.toggle('is-active', active);
          p.hidden = !active;
        });
      });
    }

    rankContainer.addEventListener('click', function (e) {
      if (e.target.closest('a')) return;   // 「店舗ページを見る」はページ遷移させる
      var card = e.target.closest('.rank-card');
      if (!card) return;
      var raw = card.getAttribute('data-shop');
      if (!raw) return;
      try { openShopModal(JSON.parse(raw)); } catch (err) {}
    });
  }
})();
