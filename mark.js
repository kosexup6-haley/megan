'use strict';
// 郵戳：六款樣式，每張明信片依自己的編號固定抽到一款和一個歪斜角度。
// 畫面上和「存到手機相簿」的圖共用同一份 SVG。
var MARK_INK = '#9A8FC4', MARK_TEXT = '#8377B4';
var MARK_ROTS = [-16, -11, -7, 6, 10, -20];

function markHash(s) {
  var h = 2166136261;
  s = String(s || '');
  for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}
function markStyleOf(card) { return markHash(card.id) % 6; }
function markRotOf(card) { return MARK_ROTS[(markHash(card.id) >>> 5) % MARK_ROTS.length]; }

// 字的寬度（以字級為單位）：中日韓算一格，英數算半格多一點
function markUnits(s) {
  var n = 0;
  Array.from(s).forEach(function (ch) { n += /[⺀-鿿가-힯豈-﫿＀-￯]/.test(ch) ? 1 : 0.6; });
  return n || 1;
}
function markFit(s, avail, max) { return Math.min(max, avail / markUnits(s)); }
function markTxt(s, x, y, fs, extra) {
  if (!s) return '';
  return '<text x="' + x + '" y="' + y.toFixed(1) + '" font-size="' + fs.toFixed(1) + '"' + (extra || '') + '>' + esc(s) + '</text>';
}
// 把幾行字以 cy 為中心直排開來
function markLines(rows, cy, gap) {
  rows = rows.filter(function (r) { return r.s; });
  var total = 0;
  rows.forEach(function (r) { total += r.fs; });
  total += gap * (rows.length - 1);
  var y = cy - total / 2, out = '';
  rows.forEach(function (r) {
    out += markTxt(r.s, 50, y + r.fs * 0.86, r.fs);
    y += r.fs + gap;
  });
  return out;
}
function markRing(r, w) {
  return '<circle cx="50" cy="50" r="' + r + '" fill="none" stroke="' + MARK_INK + '" stroke-width="' + w + '"/>';
}

var MARK_STYLES = [
  // 0 單圈
  function (n, d, t) {
    return markRing(46.5, 2.8) +
      markLines([{ s: n, fs: markFit(n, 56, 15) }, { s: d, fs: markFit(d, 62, 14) }, { s: t, fs: 14 }], 50, 4);
  },
  // 1 雙圈，地名沿著上緣彎
  function (n, d, t, uid) {
    var fs = markFit(n, 80, 12.5);
    var sp = markUnits(n) === Array.from(n).length ? ' letter-spacing="3"' : '';
    return markRing(46.5, 2.4) + markRing(28, 1.5) +
      '<path id="' + uid + '" d="M16.5 50A33.5 33.5 0 0 1 83.5 50" fill="none"/>' +
      (n ? '<text font-size="' + fs.toFixed(1) + '"' + sp + '><textPath href="#' + uid + '" startOffset="50%">' + esc(n) + '</textPath></text>' : '') +
      '<g fill="' + MARK_INK + '"><circle cx="50" cy="88.3" r="2"/><circle cx="36.5" cy="85.6" r="1.4"/><circle cx="63.5" cy="85.6" r="1.4"/></g>' +
      markLines([{ s: d, fs: markFit(d, 46, 13) }, { s: t, fs: 12 }], 50, 3);
  },
  // 2 日式櫛型：上段地名、中段日期時間、下段梳齒
  function (n, d, t) {
    var mid = [d, t].filter(Boolean).join(' ');
    var teeth = '';
    for (var x = 26; x <= 74; x += 6) {
      var y2 = 50 + Math.sqrt(46.5 * 46.5 - (x - 50) * (x - 50)) - 2.5;
      teeth += 'M' + x + ' 66V' + y2.toFixed(1);
    }
    return markRing(46.5, 2.6) +
      '<path d="M6.2 36H93.8M6.2 64H93.8' + teeth + '" fill="none" stroke="' + MARK_INK + '" stroke-width="1.8"/>' +
      markTxt(n, 50, 30.5, markFit(n, 58, 12.5)) +
      markTxt(mid, 50, 50 + markFit(mid, 72, 13) * 0.36, markFit(mid, 72, 13));
  },
  // 3 波浪銷戳：圓戳右邊拖著幾道波浪，蓋過郵票
  function (n, d, t) {
    var waves = '';
    for (var y = 28; y <= 72; y += 11) waves += 'M97 ' + y + 'q6.5 -5.5 13 0t13 0t13 0t13 0';
    return markRing(44.5, 2.6) +
      '<path d="' + waves + '" fill="none" stroke="' + MARK_INK + '" stroke-width="2.2" stroke-linecap="round"/>' +
      markLines([{ s: n, fs: markFit(n, 60, 14) }, { s: d, fs: markFit(d, 62, 13.5) }, { s: t, fs: 13.5 }], 50, 4);
  },
  // 4 圓角方戳
  function (n, d, t) {
    return '<rect x="5" y="5" width="90" height="90" rx="15" fill="none" stroke="' + MARK_INK + '" stroke-width="2.8"/>' +
      '<rect x="10.5" y="10.5" width="79" height="79" rx="10.5" fill="none" stroke="' + MARK_INK + '" stroke-width="1.1"/>' +
      markLines([{ s: n, fs: markFit(n, 70, 15) }, { s: d, fs: markFit(d, 70, 14) }, { s: t, fs: 14 }], 50, 4.5);
  },
  // 5 花邊圓戳
  function (n, d, t) {
    var N = 18, R = 42.5, path = '';
    for (var i = 0; i <= N; i++) {
      var a = i * 2 * Math.PI / N - Math.PI / 2;
      var px = (50 + R * Math.cos(a)).toFixed(1), py = (50 + R * Math.sin(a)).toFixed(1);
      path += i ? 'A8.2 8.2 0 0 1 ' + px + ' ' + py : 'M' + px + ' ' + py;
    }
    return '<path d="' + path + 'Z" fill="none" stroke="' + MARK_INK + '" stroke-width="2.2" stroke-linejoin="round"/>' +
      markRing(35.5, 1.3) +
      markLines([{ s: n, fs: markFit(n, 58, 12.5) }, { s: d, fs: markFit(d, 56, 12.5) }, { s: t, fs: 12 }], 50, 3.5);
  }
];

// standalone＝true 時產生可以單獨當圖片載入的 SVG（寬 150，把波浪也包進去）
function markSvg(card, standalone) {
  var mk = card.mark || [];
  var body = MARK_STYLES[markStyleOf(card)](markNameOf(card.place), mk[0] || '', mk[1] || '', 'mk' + markHash(card.id));
  var font = ' font-family="&quot;Noto Sans TC&quot;,&quot;Noto Sans CJK TC&quot;,sans-serif" text-anchor="middle" fill="' + MARK_TEXT + '"';
  if (standalone) {
    return '<svg xmlns="http://www.w3.org/2000/svg" width="450" height="300" viewBox="0 0 150 100"' + font + '>' + body + '</svg>';
  }
  return '<svg viewBox="0 0 100 100"' + font + ' aria-hidden="true">' + body + '</svg>';
}
