'use strict';
/* 網頁版的外殼：頂替 Android 殼提供的 window.Android。
   文字資料放 localStorage，照片放 IndexedDB；啟動時先把照片備成 blob 網址，再載入 app 本體。 */
(function () {
  var APP = ['tz.js', 'world.js', 'taiwan.js', 'worldfine.js', 'data.js', 'places.js', 'mark.js', 'card.js', 'views.js'];
  var WINDY = 'https://imgproxy.windy.com/_/';
  var db = null;
  window.WEBIMG = {};

  function openDb(cb) {
    var rq;
    try { rq = indexedDB.open('postcard', 1); } catch (e) { cb(); return; }
    rq.onupgradeneeded = function () { rq.result.createObjectStore('img'); };
    rq.onsuccess = function () { db = rq.result; cb(); };
    rq.onerror = function () { cb(); };
  }
  function loadAll(cb) {
    if (!db) { cb(); return; }
    var rq = db.transaction('img').objectStore('img').openCursor();
    rq.onsuccess = function () {
      var c = rq.result;
      if (!c) { cb(); return; }
      try { window.WEBIMG[c.key] = URL.createObjectURL(c.value); } catch (e) { /* 壞掉的略過 */ }
      c.continue();
    };
    rq.onerror = function () { cb(); };
  }
  function putImg(name, blob, cb) {
    function done(ok) { if (ok) window.WEBIMG[name] = URL.createObjectURL(blob); cb(ok); }
    if (!db) { done(false); return; }
    try {
      var tx = db.transaction('img', 'readwrite');
      tx.objectStore('img').put(blob, name);
      tx.oncomplete = function () { done(true); };
      tx.onerror = tx.onabort = function () { done(false); };
    } catch (e) { done(false); }
  }
  function call(fn) { var a = [].slice.call(arguments, 1); setTimeout(function () { if (window[fn]) window[fn].apply(null, a); }, 0); }

  /* ---------- 照片：讀 EXIF（位置、拍攝時間），縮到長邊 1600 ---------- */
  function exif(buf) {
    var out = { lat: null, lng: null, taken: null }, v = new DataView(buf), p = 2, n = v.byteLength;
    try {
      if (v.getUint16(0) !== 0xFFD8) return out;
      while (p + 4 < n) {
        var mk = v.getUint16(p), len = v.getUint16(p + 2);
        if (mk === 0xFFE1 && v.getUint32(p + 4) === 0x45786966) { tiff(p + 10); break; }
        if ((mk & 0xFF00) !== 0xFF00 || mk === 0xFFDA) break;
        p += 2 + len;
      }
    } catch (e) { /* 讀不懂就當沒有 */ }
    return out;
    function tiff(t) {
      var le = v.getUint16(t) === 0x4949;
      function u16(o) { return v.getUint16(o, le); }
      function u32(o) { return v.getUint32(o, le); }
      function str(o, c) { var s = ''; for (var i = 0; i < c; i++) { var ch = v.getUint8(o + i); if (!ch) break; s += String.fromCharCode(ch); } return s; }
      function ifd(o, each) { var c = u16(o); for (var i = 0; i < c && i < 200; i++) { var e = o + 2 + i * 12; each(u16(e), u16(e + 2), u32(e + 4), e + 8); } }
      function ascii(cnt, vo) { return str(cnt > 4 ? t + u32(vo) : vo, cnt); }
      function dms(vo) { var o = t + u32(vo), r = 0, d = [1, 60, 3600]; for (var i = 0; i < 3; i++) { var den = u32(o + i * 8 + 4); r += den ? u32(o + i * 8) / den / d[i] : 0; } return r; }
      var ex = 0, gps = 0, dt = null, orig = null, digi = null;
      ifd(t + u32(t + 4), function (tag, ty, cnt, vo) {
        if (tag === 0x8769) ex = u32(vo); else if (tag === 0x8825) gps = u32(vo); else if (tag === 0x0132) dt = ascii(cnt, vo);
      });
      if (ex) ifd(t + ex, function (tag, ty, cnt, vo) { if (tag === 0x9003) orig = ascii(cnt, vo); else if (tag === 0x9004) digi = ascii(cnt, vo); });
      if (gps) {
        var la = null, lo = null, lar = 'N', lor = 'E';
        ifd(t + gps, function (tag, ty, cnt, vo) {
          if (tag === 1) lar = str(vo, 1); else if (tag === 2) la = dms(vo); else if (tag === 3) lor = str(vo, 1); else if (tag === 4) lo = dms(vo);
        });
        if (la != null && lo != null && (la || lo) && la <= 90 && lo <= 180) { out.lat = lar === 'S' ? -la : la; out.lng = lor === 'W' ? -lo : lo; }
      }
      var tk = orig || digi || dt;
      if (tk && /^(19|20)\d\d:\d\d:\d\d \d\d:\d\d/.test(tk)) out.taken = tk;
    }
  }
  function pad(x) { return (x < 10 ? '0' : '') + x; }
  function takenOf(file, ex) {
    if (ex.taken) return [ex.taken, 'exif'];
    var m = /(?:^|\D)((?:19|20)\d{2})[-_.]?(\d{2})[-_.]?(\d{2})[-_ T.]?(\d{2})[-_.:]?(\d{2})[-_.:]?(\d{2})(?!\d)/.exec(file.name || '');
    if (m && +m[2] >= 1 && +m[2] <= 12 && +m[3] >= 1 && +m[3] <= 31 && +m[4] < 24 && +m[5] < 60) return [m[1] + ':' + m[2] + ':' + m[3] + ' ' + m[4] + ':' + m[5] + ':' + m[6], 'name'];
    if (file.lastModified) {
      var d = new Date(file.lastModified);
      return [d.getFullYear() + ':' + pad(d.getMonth() + 1) + ':' + pad(d.getDate()) + ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes()) + ':' + pad(d.getSeconds()), 'file'];
    }
    return [null, null];
  }
  function importPhoto(req, file) {
    var fr = new FileReader();
    fr.onerror = function () { call('onPhoto', req, null, null, null, 'fail', null); };
    fr.onload = function () {
      var ex = exif(fr.result), tk = takenOf(file, ex), url = URL.createObjectURL(file), im = new Image();
      im.onerror = function () { URL.revokeObjectURL(url); call('onPhoto', req, null, null, null, 'fail', null); };
      im.onload = function () {
        var w = im.naturalWidth, h = im.naturalHeight, k = Math.min(1, 1600 / Math.max(w, h));
        var cv = document.createElement('canvas'); cv.width = Math.round(w * k); cv.height = Math.round(h * k);
        cv.getContext('2d').drawImage(im, 0, 0, cv.width, cv.height);
        URL.revokeObjectURL(url);
        cv.toBlob(function (blob) {
          if (!blob) { call('onPhoto', req, null, null, null, 'fail', null); return; }
          var name = req + '.jpg';
          putImg(name, blob, function (ok) {
            if (ok) call('onPhoto', req, name, ex.lat, ex.lng, tk[0], tk[1]);
            else { toastSoon('存不進去，手機空間可能滿了'); call('onPhoto', req, null, null, null, 'fail', null); }
          });
        }, 'image/jpeg', 0.88);
      };
      im.src = url;
    };
    fr.readAsArrayBuffer(file);
  }
  function toastSoon(t) { setTimeout(function () { if (window.toast) window.toast(t); }, 50); }

  /* ---------- 存成圖片：開一張大圖，讓人分享或長按存 ---------- */
  function showCard(dataUrl, title) {
    var old = document.getElementById('webcard'); if (old) old.parentNode.removeChild(old);
    var box = document.createElement('div'); box.id = 'webcard';
    var file = null;
    try {
      var bin = atob(dataUrl.split(',')[1]), arr = new Uint8Array(bin.length), i;
      for (i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
      file = new File([arr], 'postcard-' + Date.now() + '.jpg', { type: /^data:image\/png/.test(dataUrl) ? 'image/png' : 'image/jpeg' });
    } catch (e) { file = null; }
    var canShare = !!(file && navigator.canShare && navigator.canShare({ files: [file] }));
    box.innerHTML = '<div class="wc-in"><img alt="明信片"><p>' + (canShare ? '按「分享／存到相簿」，或長按圖片' : '長按圖片就能存到相簿') + '</p><div class="wc-row"></div></div>';
    box.querySelector('img').src = dataUrl;
    var row = box.querySelector('.wc-row');
    function btn(text, cls, fn) { var b = document.createElement('button'); b.textContent = text; b.className = cls; b.onclick = fn; row.appendChild(b); return b; }
    if (canShare) btn('分享／存到相簿', 'wc-main', function () { navigator.share({ files: [file], title: title || '明信片' }).catch(function () { /* 取消就算了 */ }); });
    else {
      var a = document.createElement('a'); a.textContent = '下載圖片'; a.className = 'wc-main'; a.href = dataUrl; a.download = 'postcard-' + Date.now() + '.jpg'; row.appendChild(a);
    }
    btn('關掉', 'wc-plain', function () { box.parentNode.removeChild(box); });
    document.body.appendChild(box);
  }

  /* ---------- 頂替 window.Android ---------- */
  var Bridge = {
    load: function () { try { return localStorage.getItem('postcards') || ''; } catch (e) { return ''; } },
    save: function (json) { try { localStorage.setItem('postcards', json); } catch (e) { call('onSaveError'); } },
    fetchSnap: function (req, cam) {
      if (!/^\d{1,15}$/.test(String(cam))) { call('onSnap', req, null); return; }
      var tail = '/plain/current/' + cam + '/original.jpg';
      function get(kind) {
        return fetch(WINDY + kind + tail, { mode: 'cors', cache: 'no-store' }).then(function (r) {
          if (!r.ok || !/^image\//.test(r.headers.get('content-type') || '')) throw new Error('bad');
          return r.blob();
        });
      }
      get('full').catch(function () { return get('preview'); }).then(function (blob) {
        var name = req + '.jpg';
        putImg(name, blob, function (ok) { call('onSnap', req, ok ? name : null); });
      }, function () { call('onSnap', req, null); });
    },
    pickPhoto: function (req) {
      var inp = document.createElement('input'), done = false;
      inp.type = 'file'; inp.accept = 'image/*'; inp.style.cssText = 'position:fixed;left:-99px;top:0;opacity:0';
      function finish(file) {
        if (done) return; done = true;
        if (inp.parentNode) inp.parentNode.removeChild(inp);
        if (file) importPhoto(req, file); else call('onPhoto', req, null, null, null, null, null);
      }
      inp.onchange = function () { finish(inp.files && inp.files[0]); };
      inp.addEventListener('cancel', function () { finish(null); });
      document.body.appendChild(inp);
      inp.click();
    },
    deleteImg: function (name) {
      if (window.WEBIMG[name]) { try { URL.revokeObjectURL(window.WEBIMG[name]); } catch (e) { /* 沒差 */ } delete window.WEBIMG[name]; }
      if (db) { try { db.transaction('img', 'readwrite').objectStore('img').delete(name); } catch (e) { /* 沒差 */ } }
    },
    saveCard: function (dataUrl, title) { showCard(dataUrl, title); },
    buzz: function () { try { if (navigator.vibrate) navigator.vibrate(18); } catch (e) { /* iPhone 不會震 */ } },
    clip: function () { return ''; },
    clipAsync: function (cb) {
      try { navigator.clipboard.readText().then(function (t) { cb((t || '').trim()); }, function () { cb(''); }); } catch (e) { cb(''); }
    },
    openUrl: function (url) { if (/^https:\/\//.test(url)) window.open(url, '_blank', 'noopener'); }
  };

  /* ---------- 第一次用：問署名 ---------- */
  function askOwner(cb) {
    var name = '';
    try { name = localStorage.getItem('owner') || ''; } catch (e) { name = ''; }
    if (name) { cb(name); return; }
    var box = document.createElement('div'); box.id = 'webask';
    box.innerHTML = '<div class="wc-in"><h2>明信片要署誰的名字？</h2><p>會印在每張明信片的右下角，之後不能改，想好再填。</p>' +
      '<input id="webask-in" maxlength="8" autocomplete="off" placeholder="妳的名字或暱稱"><div class="wc-row"><button class="wc-main">開始</button></div></div>';
    document.body.appendChild(box);
    var inp = box.querySelector('input');
    function go() {
      var v = inp.value.trim();
      if (!v) { inp.focus(); return; }
      try { localStorage.setItem('owner', v); } catch (e) { /* 存不了就這次先用 */ }
      box.parentNode.removeChild(box); cb(v);
    }
    box.querySelector('button').onclick = go;
    inp.addEventListener('keydown', function (e) { if ((e.key === 'Enter' || e.keyCode === 13) && !e.isComposing && e.keyCode !== 229) go(); });
  }

  function loadScripts(i) {
    if (i >= APP.length) return;
    var s = document.createElement('script');
    s.src = APP[i]; s.onload = function () { loadScripts(i + 1); };
    document.body.appendChild(s);
  }

  /* 請瀏覽器不要自己清掉資料（不保證答應） */
  try { if (navigator.storage && navigator.storage.persist) navigator.storage.persist(); } catch (e) { /* 沒差 */ }

  window.Android = Bridge;
  openDb(function () { loadAll(function () { askOwner(function (name) { window.WEB_OWNER = name; loadScripts(0); }); }); });
})();
