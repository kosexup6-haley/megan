'use strict';
// 資料與小工具。原生外殼提供 window.Android；在瀏覽器測試時退回 localStorage。
var NATIVE = window.Android || null;
var DB = { v: 1, cards: [] };

function loadDb() {
  try {
    var raw = NATIVE ? NATIVE.load() : localStorage.getItem('postcards');
    if (raw) {
      var d = JSON.parse(raw);
      if (d && Array.isArray(d.cards)) DB = d;
    }
  } catch (e) {
    // 讀不到就從空相簿開始
  }
}

function saveDb() {
  var raw = JSON.stringify(DB);
  if (NATIVE) NATIVE.save(raw);
  else localStorage.setItem('postcards', raw);
}

function newId() {
  return 'c' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
}

function esc(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
    return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
  });
}

// 網頁版（給 iPhone）圖片存在瀏覽器裡，web.js 會備好 WEBIMG 這張對照表；Android 殼直接讀 img/ 底下的檔
function imgUrl(name) {
  if (!name) return '';
  return window.WEBIMG ? (window.WEBIMG[name] || '') : 'img/' + name;
}
// 明信片右下角的署名：由使用的人第一次打開時自己填
var OWNER = window.WEB_OWNER || '';

// 從貼上或分享進來的文字找出攝影機編號和（可能有的）座標
function parseLink(text) {
  var out = { cam: null, lat: null, lng: null, link: '' };
  if (!text) return out;
  var m = /webcams\/(\d{4,15})/.exec(text);
  if (!m) return out;
  out.cam = m[1];
  out.link = 'https://www.windy.com/webcams/' + m[1];
  var q = /webcams\/\d+\?(-?\d{1,2}(?:\.\d+)?),(-?\d{1,3}(?:\.\d+)?)/.exec(text);
  if (q) {
    var la = parseFloat(q[1]), lo = parseFloat(q[2]);
    if (Math.abs(la) <= 90 && Math.abs(lo) <= 180) { out.lat = la; out.lng = lo; }
  }
  return out;
}

function period(h) {
  if (h < 5) return '凌晨';
  if (h < 11) return '早上';
  if (h < 13) return '中午';
  if (h < 17) return '下午';
  if (h < 19) return '傍晚';
  return '晚上';
}

// 某個座標「現在」的當地時間；沒有座標就回 null
function localNow(lat, lng) {
  if (typeof lat !== 'number' || typeof lng !== 'number' || typeof tzlookup !== 'function') return null;
  try {
    var zone = tzlookup(lat, lng);
    var parts = new Intl.DateTimeFormat('en-US', {
      timeZone: zone, year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: '2-digit', hour12: false
    }).formatToParts(new Date());
    var p = {};
    parts.forEach(function (x) { p[x.type] = x.value; });
    var h = parseInt(p.hour, 10) % 24;
    var h12 = h % 12 === 0 ? 12 : h % 12;
    return {
      zone: zone, month: +p.month, day: +p.day, hour: h, minute: p.minute,
      text: p.year + '/' + p.month + '/' + p.day + ' ' + period(h) + ' ' + h12 + ':' + p.minute,
      mark: [String(p.year).slice(-2) + '.' + ('0' + p.month).slice(-2) + '.' + ('0' + p.day).slice(-2), ('0' + h).slice(-2) + ':' + p.minute]
    };
  } catch (e) {
    return null;
  }
}

// 「那邊現在幾點」：只要時段和時間，不帶日期
function nowLine(card) {
  if (inTaiwan(card)) return '';   // 就在台灣，跟手機同一個時間，不用講
  var n = localNow(card.lat, card.lng);
  if (!n) return '';
  var h12 = n.hour % 12 === 0 ? 12 : n.hour % 12;
  return '那邊現在 ' + period(n.hour) + ' ' + h12 + ':' + n.minute;
}

// 離家多遠（公里，大圓距離）
function kmFromHome(card) {
  if (typeof card.lat !== 'number' || typeof card.lng !== 'number') return null;
  var R = 6371, rad = Math.PI / 180;
  var dLat = (card.lat - HOME.lat) * rad, dLng = (card.lng - HOME.lng) * rad;
  var a = Math.pow(Math.sin(dLat / 2), 2) + Math.cos(HOME.lat * rad) * Math.cos(card.lat * rad) * Math.pow(Math.sin(dLng / 2), 2);
  return Math.round(2 * R * Math.asin(Math.sqrt(a)));
}

// 照片裡記的拍攝時間（「2026:12:05 14:32:10」，就是拍的當地時間）
function parseTaken(t) {
  var m = /^(\d{4}):(\d{2}):(\d{2}) (\d{2}):(\d{2})/.exec(t || '');
  if (!m || +m[2] < 1 || +m[2] > 12 || +m[3] < 1 || +m[3] > 31 || +m[4] > 23 || +m[5] > 59) return null;
  var h = +m[4], h12 = h % 12 === 0 ? 12 : h % 12;
  return { hour: h, text: m[1] + '/' + (+m[2]) + '/' + (+m[3]) + ' ' + period(h) + ' ' + h12 + ':' + m[5], mark: [m[1].slice(-2) + '.' + m[2] + '.' + m[3], m[4] + ':' + m[5]] };
}

// 家只設在台灣中心，島內算公里數沒意義，改說「就在台灣」
function inTaiwan(card) {
  if (typeof card.lat !== 'number' || typeof card.lng !== 'number') return false;
  return card.lat >= 21.8 && card.lat <= 25.46 && card.lng >= 119.14 && card.lng <= 122.14;   // 本島加澎湖，和台灣地圖的範圍一致
}

// 從「當地時間」那格的字讀回日期時間（例如「10/24 傍晚 5:47」），讀不懂回 null。郵戳跟著這格走
function parseWhen(text) {
  text = String(text || '');
  var d = /(?:(\d{4})\s*[\/.\-年]\s*)?(\d{1,2})\s*[\/.\-月]\s*(\d{1,2})/.exec(text);
  if (!d) return null;
  var mo = +d[2], day = +d[3];
  if (mo < 1 || mo > 12 || day < 1 || day > 31) return null;
  var z = function (n) { return ('0' + n).slice(-2); };
  var out = { hour: null, mark: [(d[1] ? d[1].slice(-2) + '.' : '') + z(mo) + '.' + z(day)] };
  var t = /(\d{1,2})\s*[:：]\s*(\d{2})/.exec(text.slice(d.index + d[0].length));
  if (t) {
    var h = +t[1], mi = +t[2];
    if (/下午|傍晚|晚上|PM|pm/.test(text) && h < 12) h += 12;
    else if (/凌晨|早上|上午|AM|am/.test(text) && h === 12) h = 0;
    if (h <= 23 && mi <= 59) { out.hour = h; out.mark.push(z(h) + ':' + z(mi)); }
  }
  return out;
}

// 郵票上的小圖和字
var CAMERA_PATH = 'M5.5 7h13a2.5 2.5 0 0 1 2.5 2.5v7a2.5 2.5 0 0 1-2.5 2.5h-13a2.5 2.5 0 0 1-2.5-2.5v-7a2.5 2.5 0 0 1 2.5-2.5zM8.6 7l1.3-2.2h4.2l1.3 2.2M15.3 13a3.3 3.3 0 1 1-6.6 0a3.3 3.3 0 0 1 6.6 0z';
function stampOf(card) {
  if (card.src === 'photo') {
    return {
      cam: true,
      icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" stroke-linecap="round"><path d="' + CAMERA_PATH + '"/></svg>',
      label: typeof card.lat === 'number' ? Math.round(Math.abs(card.lat)) + '°' + (card.lat >= 0 ? 'N' : 'S') : ''
    };
  }
  var h = typeof card.hour === 'number' ? card.hour : 12;
  var icon = h >= 6 && h < 17 ? '☀' : (h >= 17 && h < 19) || (h >= 5 && h < 6) ? '◐' : '☾';
  var label = '';
  if (typeof card.lat === 'number') {
    label = Math.round(Math.abs(card.lat)) + '°' + (card.lat >= 0 ? 'N' : 'S');
  }
  return { icon: icon, label: label };
}

function toast(msg) {
  var el = document.getElementById('toast');
  el.textContent = msg;
  el.hidden = false;
  clearTimeout(toast.t);
  toast.t = setTimeout(function () { el.hidden = true; }, 2600);
}

// 郵戳上的地名：取「・」後面那段。中文最多五個字，英文最多十四個字母，才塞得進圓圈
function markNameOf(place) {
  var parts = String(place || '').split(/[\u30FB\u2022\u00B7\u2027\uFF65\u2219\u22C5|｜\/／,，、]+/).map(function (x) { return x.trim(); }).filter(Boolean);
  var last = parts.length ? parts[parts.length - 1] : '';
  var latin = !/[\u2E80-\u9FFF\uAC00-\uD7AF\uF900-\uFAFF]/.test(last);
  return Array.from(last).slice(0, latin ? 14 : 5).join('');
}

// 點點世界地圖（用 world.js 的陸地遮罩，算一次就記住）
var HOME = { lat: 23.7, lng: 121.0 };
var worldCache = null;
function mapXY(lat, lng) {
  return { x: lng + 180, y: 74 - lat };
}
function worldDots() {
  if (worldCache !== null) return worldCache;
  var out = '';
  var rows = typeof WORLD === 'undefined' ? [] : WORLD;
  for (var r = 0; r < rows.length; r++) {
    for (var c = 0; c < rows[r].length; c++) {
      if (rows[r].charAt(c) !== '1') continue;
      var p = mapXY(72 - r * 3, -178.5 + c * 3);
      out += '<circle cx="' + p.x + '" cy="' + p.y + '" r="0.95"/>';
    }
  }
  worldCache = out;
  return out;
}

// 台灣點點地圖（本島和澎湖）。座標和 taiwan.js 的格子對齊
var TW = { lat1: 25.45, lat0: 21.81, lng0: 119.15, lng1: 122.13, step: 0.07, cos: 0.916, k: 64, ox: 92, oy: 8 };
var twCache = null;
function twXY(lat, lng) {
  return { x: TW.ox + (lng - TW.lng0) * TW.cos * TW.k, y: TW.oy + (TW.lat1 - lat) * TW.k };
}
function twLatLng(x, y) {
  var lat = TW.lat1 - (y - TW.oy) / TW.k, lng = TW.lng0 + (x - TW.ox) / (TW.cos * TW.k);
  return { lat: Math.min(TW.lat1, Math.max(TW.lat0, lat)), lng: Math.min(TW.lng1, Math.max(TW.lng0, lng)) };
}
function taiwanDots() {
  if (twCache !== null) return twCache;
  var out = '', rows = typeof TAIWAN === 'undefined' ? [] : TAIWAN;
  for (var r = 0; r < rows.length; r++) {
    for (var c = 0; c < rows[r].length; c++) {
      if (rows[r].charAt(c) !== '1') continue;
      var p = twXY(TW.lat1 - (r + 0.5) * TW.step, TW.lng0 + (c + 0.5) * TW.step / TW.cos);
      out += '<circle cx="' + p.x.toFixed(1) + '" cy="' + p.y.toFixed(1) + '" r="1.55"/>';
    }
  }
  twCache = out;
  return out;
}

// 「標位置」用的細世界地圖：一格一度，整片陸地畫成一條路徑（每格一個圓頭的點）
var fineCache = null;
function fineWorld() {
  if (fineCache !== null) return fineCache;
  var d = '', rows = typeof WORLD_FINE === 'undefined' ? [] : WORLD_FINE;
  for (var r = 0; r < rows.length; r++) {
    if (!rows[r]) continue;
    var a = rows[r].split(',');
    for (var i = 0; i < a.length; i += 2) {
      for (var c = +a[i], end = +a[i] + (+a[i + 1]); c < end; c++) d += 'M' + (c + 0.5) + ' ' + (r + 0.5) + 'h0';
    }
  }
  fineCache = '<path d="' + d + '" fill="none" stroke="#D2CCE4" stroke-width=".74" stroke-linecap="round"/>';
  return fineCache;
}
// 地圖上的地名（緯度、經度是字的位置，盡量放在海上或國土中間）
var PLACE_LABELS = [
  ['日本', 34.2, 142.5], ['北海道', 43.3, 148.5], ['沖繩', 26.5, 131.5], ['韓國', 36.6, 127.9], ['中國', 34, 105], ['香港', 20.2, 115.2],
  ['泰國', 16, 101], ['越南', 12.5, 112], ['菲律賓', 13, 128], ['馬來西亞', 4.5, 96], ['新加坡', -0.5, 106.5], ['印尼', -3, 114],
  ['關島', 13.5, 148.5], ['澳洲', -25, 134], ['紐西蘭', -41, 180], ['印度', 22, 79], ['土耳其', 39, 35], ['埃及', 26, 30],
  ['英國', 54.5, -9], ['法國', 46.5, 2.5], ['德國', 51.5, 10.5], ['西班牙', 40, -4], ['義大利', 41, 17], ['瑞士', 47.8, 8.2], ['挪威', 62, 9], ['冰島', 65, -18],
  ['美國', 39, -98], ['加拿大', 57, -105], ['夏威夷', 20, -150], ['墨西哥', 24, -102], ['巴西', -10, -52]
];
// 小地方在地圖上只有一兩顆點，另外畫一個圈標出真正的位置；點在圈或字附近會自動吸過去
var PLACE_SPOTS = { '香港': [22.3, 114.17], '沖繩': [26.33, 127.8], '北海道': [43.06, 141.35], '新加坡': [1.35, 103.82], '關島': [13.45, 144.78], '夏威夷': [21.3, -157.85] };
function snapSpot(lat, lng) {
  var best = null, bestD = 2.6;
  PLACE_LABELS.forEach(function (l) {
    var s = PLACE_SPOTS[l[0]];
    if (!s) return;
    var d = Math.min(Math.hypot(lat - s[0], lng - s[1]), Math.hypot(lat - l[1], (lng - l[2]) / 2.2));
    if (d < bestD) { bestD = d; best = { lat: s[0], lng: s[1] }; }
  });
  return best;
}
function fineLabels() {
  var out = '', spots = '';
  PLACE_LABELS.forEach(function (l) {
    var p = mapXY(l[1], l[2]);
    out += '<text x="' + p.x + '" y="' + (p.y + 0.9) + '">' + l[0] + '</text>';
    var s = PLACE_SPOTS[l[0]];
    if (s) { var q = mapXY(s[0], s[1]); spots += '<circle cx="' + q.x.toFixed(2) + '" cy="' + q.y.toFixed(2) + '" r=".8" fill="#fff" stroke="#9A8FC4" stroke-width=".4"/>'; }
  });
  var h = mapXY(HOME.lat, HOME.lng);
  return '<g font-size="2.5" text-anchor="middle" fill="#6F6790" stroke="#fff" stroke-width=".7" paint-order="stroke" stroke-linejoin="round">' + out +
    '<text x="' + (h.x + 3.2) + '" y="' + (h.y + 0.9) + '">家</text></g>' + spots +
    '<circle cx="' + h.x + '" cy="' + h.y + '" r="1" fill="#6F6790" stroke="#fff" stroke-width=".4"/>';
}
