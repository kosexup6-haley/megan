'use strict';
// 畫面：相簿（一疊卡片，原地翻面）、新增、改文字。
var view = 'album';
var idx = 0;          // 相簿現在看第幾張（0 是最新的）
var flipped = false;
var delArmed = false;
var slide = '';       // 換張時的進場方向
var menuOpen = false;
var ritual = false;     // 剛存好一張，正在播「寄出」的動畫
var PEN_SVG = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 20h4l10.5-10.5a2.1 2.1 0 0 0-3-3L5 17v3z"/><path d="M14 8l3 3"/></svg>';
var draft = null;     // 正在新增的那張
var snapSeq = 0;

var root = document.getElementById('app');

function sorted() {
  return DB.cards.slice().sort(function (a, b) { return b.created - a.created; });
}

function cur() {
  var list = sorted();
  if (idx >= list.length) idx = Math.max(0, list.length - 1);
  return list[idx] || null;
}

function show(name) {
  view = name;
  delArmed = false;
  menuOpen = false;
  if (name === 'album') root.innerHTML = albumHtml();
  if (name === 'add') { root.innerHTML = addHtml(); paintPreview(); }
  if (name === 'edit') root.innerHTML = editHtml();
  slide = '';
}

/* ---------- 相簿 ---------- */
function savedDate(ts) {
  var d = new Date(ts);
  return d.getFullYear() + '/' + (d.getMonth() + 1) + '/' + d.getDate() + ' 存';
}

function sizeClass(msg) {
  var n = Array.from(msg || '').length;
  return n <= 60 ? '' : n <= 110 ? ' m' : n <= 180 ? ' s' : ' xs';
}

function albumHtml() {
  var list = sorted();
  var c = cur();
  var head = '<div class="top"><div class="tt"><h1>明信片</h1><p>' +
    (list.length ? '點一下卡片翻到背面' : '還沒有明信片') + '</p></div></div>';
  var fab = '<button class="fab" data-act="add" aria-label="新增">＋</button>';
  if (!c) {
    return head + '<div class="scroll"><div class="empty">' + (NATIVE && NATIVE.clipAsync ? '在 Windy 看到喜歡的風景，<br>複製那台攝影機的連結，<br>回來按右下角「＋」貼上。' : '在 Windy 看到喜歡的風景，<br>按分享、選「明信片」，<br>或按右下角「＋」貼上連結。') + '</div></div>' + fab;
  }
  var st = stampOf(c);
  var card =
    '<div class="stack' + (list.length < 2 ? ' single' : '') + '">' +
    '<div class="peek" id="peek" hidden><img alt=""></div>' +
    '<div class="drag" id="drag">' +
    '<div class="flip' + (flipped ? ' on' : '') + (slide ? ' in-' + slide : '') + '" id="flip" data-act="flip">' +
      '<div class="face front"><img src="' + imgUrl(c.img) + '" alt=""></div>' +
      '<div class="face back">' +
        '<div class="left' + sizeClass(c.msg) + '">' + esc(c.msg) + '</div>' +
        '<div class="right">' +
          '<div class="mark' + (ritual ? ' thump' : '') + '" style="--rot:' + markRotOf(c) + 'deg">' + markSvg(c) + '</div>' +
          '<div class="stamp"><b>' + st.icon + '</b>' + esc(st.label) + '</div>' +
          '<div class="place">' + esc(c.place || '沒寫地點') + '</div>' +
          (c.src === 'photo'
            // 自己拍的：只寫拍的時間（帶年份），不寫哪天存的，背面才放得下
            ? (c.when ? '<div class="meta">' + esc(c.when) + '</div>' : '')
            // 攝影機：當地時間就是存的那一刻，年份看下面那行「存」就好
            : (c.when ? '<div class="meta">當地 ' + esc(c.when.replace(/^\d{4}\//, '')) + '</div>' : '') +
              '<div class="meta">' + savedDate(c.created) + '</div>') +
          (nowLine(c) ? '<div class="meta now" id="nowline">' + esc(nowLine(c)) + '</div>' : '') +
          '<div class="to">' + esc(OWNER) + '</div>' +
          '<button class="pen" data-act="menu" aria-label="編輯">' + PEN_SVG + '</button>' +
        '</div>' +
      '</div>' +
    '</div>' +
    '</div>' +
    '<div class="menu' + (menuOpen ? ' show' : '') + '" id="menu">' +
      '<button data-act="edit">改文字</button><button data-act="gallery">存到手機相簿</button>' +
      (c.cam ? '<button data-act="live">看現在的畫面</button>' : '') +
      '<button class="del" data-act="del">' + (delArmed ? '再按一次刪除' : '刪除') + '</button></div>' +
    '</div>';
  var pager = '<div class="pager">' +
    '<button data-act="prev" aria-label="上一張"' + (idx === 0 ? ' disabled' : '') + '>‹</button>' +
    '<span>' + (idx + 1) + '／' + list.length + '</span>' +
    '<button data-act="next" aria-label="下一張"' + (idx >= list.length - 1 ? ' disabled' : '') + '>›</button></div>';
  return head + '<div class="scroll"><div class="stage" id="stage">' + card + pager + trailHtml(list, c) + '</div></div>' + fab;
}

// 足跡：每張明信片從哪裡寄的，現在這張畫一條虛線飛回台灣
function trailHtml(list, c) {
  if (inTaiwan(c)) return twTrailHtml(list, c);
  var home = mapXY(HOME.lat, HOME.lng);
  var places = 0, dots = '', arc = '';
  list.forEach(function (x) {
    if (typeof x.lat !== 'number' || typeof x.lng !== 'number') return;
    places++;
    if (x.id === c.id || inTaiwan(x)) return;   // 台灣的都疊在「家」上，留給台灣地圖畫
    var p = mapXY(x.lat, x.lng);
    dots += '<circle cx="' + p.x.toFixed(1) + '" cy="' + p.y.toFixed(1) + '" r="3" fill="#D9A9C0" stroke="#fff" stroke-width="1"/>' +
      '<circle class="hit" data-act="jump" data-id="' + x.id + '" cx="' + p.x.toFixed(1) + '" cy="' + p.y.toFixed(1) + '" r="10" fill="transparent"/>';
  });
  if (typeof c.lat === 'number' && typeof c.lng === 'number') {
    var p = mapXY(c.lat, c.lng);
    var dist = Math.sqrt(Math.pow(p.x - home.x, 2) + Math.pow(p.y - home.y, 2));
    var mx = (p.x + home.x) / 2, my = Math.max(4, (p.y + home.y) / 2 - dist * 0.28);
    var d = 'M' + p.x.toFixed(1) + ' ' + p.y.toFixed(1) + ' Q' + mx.toFixed(1) + ' ' + my.toFixed(1) + ' ' + home.x + ' ' + home.y;
    var late = ritual ? ' late' : '';
    arc = '<mask id="fly"><path class="reveal' + late + '" d="' + d + '" pathLength="1" fill="none" stroke="#fff" stroke-width="5" stroke-linecap="round"/></mask>' +
      '<path d="' + d + '" mask="url(#fly)" fill="none" stroke="#9A8FC4" stroke-width="1.3" stroke-dasharray="3 3" stroke-linecap="round"/>' +
      '<circle class="here" cx="' + p.x.toFixed(1) + '" cy="' + p.y.toFixed(1) + '" r="4.2" fill="#9A8FC4" stroke="#fff" stroke-width="1.3"/>';
  }
  var homeDot = '<circle cx="' + home.x + '" cy="' + home.y + '" r="3" fill="#6F6790" stroke="#fff" stroke-width="1"/>' +
    '<text x="' + (home.x + 6) + '" y="' + (home.y + 3.5) + '" font-size="8" fill="#6F6790">家</text>';
  var note = places ? list.length + ' 張明信片，從 ' + places + ' 個地方寄回家' : list.length + ' 張明信片';
  var km = kmFromHome(c);
  if (km !== null) note = '<b>' + (inTaiwan(c) ? '這張就在台灣' : '這張離家 ' + km.toLocaleString('en-US') + ' 公里') + '</b>' + note;
  return '<div class="trail"><svg viewBox="0 0 360 130" aria-hidden="true"><g fill="#D2CCE4">' + worldDots() + '</g>' +
    dots + arc + homeDot + '</svg><p>' + note + '</p></div>';
}

// 台灣的明信片：換成台灣地圖，島上的每一張都有一個點
function twTrailHtml(list, c) {
  var dots = '', n = 0;
  list.forEach(function (x) {
    if (!inTaiwan(x)) return;
    n++;
    if (x.id === c.id) return;
    var p = twXY(x.lat, x.lng);
    dots += '<circle cx="' + p.x.toFixed(1) + '" cy="' + p.y.toFixed(1) + '" r="4" fill="#D9A9C0" stroke="#fff" stroke-width="1.2"/>' +
      '<circle class="hit" data-act="jump" data-id="' + x.id + '" cx="' + p.x.toFixed(1) + '" cy="' + p.y.toFixed(1) + '" r="12" fill="transparent"/>';
  });
  var p = twXY(c.lat, c.lng);
  var here = '<circle class="here" cx="' + p.x.toFixed(1) + '" cy="' + p.y.toFixed(1) + '" r="5.5" fill="#9A8FC4" stroke="#fff" stroke-width="1.5"/>';
  return '<div class="trail"><svg viewBox="0 0 360 250" aria-hidden="true"><g fill="#D2CCE4">' + taiwanDots() + '</g>' + dots + here + '</svg>' +
    '<p><b>這張就在台灣</b>' + list.length + ' 張明信片，島上有 ' + n + ' 張</p></div>';
}

// 表單裡的小地圖：點一下標出照片大概在哪。台灣用台灣地圖，國外用放大的世界地圖（可以左右滑）
var pin = null;        // 正在編輯的位置 {lat, lng}，沒點是 null
var pinMode = 'tw';    // 'tw' 或 'world'
var pinFrom = null;    // 位置哪來的：'auto' 打字認出來的、'manual' 自己點的或照片帶的、'cleared' 剛清掉、null 還沒有
var pinName = '';      // 自動定位時認出的地名
var clearedName = '';  // 按「清掉」當下地名欄認出的地名；之後換了別的地名才再自動定位
function pinMapHtml() {
  var has = !!pin, world = pinMode === 'world', dot = '';
  if (has && world) {
    var w = mapXY(pin.lat, pin.lng);
    dot = '<circle cx="' + w.x.toFixed(1) + '" cy="' + w.y.toFixed(1) + '" r="1.5" fill="#9A8FC4" stroke="#fff" stroke-width=".5"/>';
  } else if (has && inTaiwan(pin)) {
    var t = twXY(pin.lat, pin.lng);
    dot = '<circle cx="' + t.x.toFixed(1) + '" cy="' + t.y.toFixed(1) + '" r="6" fill="#9A8FC4" stroke="#fff" stroke-width="1.6"/>';
  }
  var svg = world
    ? '<div class="pinscroll" id="pinscroll"><svg id="pinmap" class="wide" viewBox="0 0 360 130"><rect width="360" height="130" fill="transparent"/>' + fineWorld() + fineLabels() + dot + '</svg></div>'
    : '<svg id="pinmap" viewBox="76 0 208 250"><rect x="76" y="0" width="208" height="250" fill="transparent"/><g fill="#D2CCE4">' + taiwanDots() + '</g>' + dot + '</svg>';
  var hint = world ? (has ? '點別的地方可以移動，地圖可以拖著滑。' : '地圖可以上下左右拖，在拍照的地方點一下。')
    : has && !inTaiwan(pin) ? '這張標在國外，切到「國外」看得到。'
    : has ? '點別的地方可以移動。' : '在島上點一下，這張就會出現在台灣地圖上。';
  return '<div class="lb">大概在哪裡（可以不點）</div>' +
    '<div class="seg"><button data-act="pinTw"' + (world ? '' : ' class="on"') + '>台灣</button><button data-act="pinWorld"' + (world ? ' class="on"' : '') + '>國外</button></div>' +
    '<div class="pinmap">' + svg + (has ? '<button class="again" data-act="unpin">清掉</button>' : '') + '</div>' +
    '<div class="hint">' + hint + '</div>';
}
function paintPin(recenter) {
  var box = document.getElementById('pinbox');
  if (!box) return;
  var showIt = view === 'edit' || (draft && draft.src === 'photo' && draft.state === 'ok');
  var sc = document.getElementById('pinscroll'), left = sc ? sc.scrollLeft : null, top = sc ? sc.scrollTop : 0;
  box.innerHTML = showIt ? pinMapHtml() : '';
  sc = document.getElementById('pinscroll');
  if (!sc) return;
  if (left !== null && !recenter) { sc.scrollLeft = left; sc.scrollTop = top; return; }
  // 一開始把畫面對到標的位置；還沒標就對到東亞
  var m = mapXY(pin ? pin.lat : 30, pin ? pin.lng : 127);
  sc.scrollLeft = m.x / 360 * sc.scrollWidth - sc.clientWidth / 2;
  sc.scrollTop = m.y / 130 * sc.scrollHeight - sc.clientHeight / 2;
}
function setPin(p) {
  pin = p;
  pinFrom = p ? 'manual' : 'cleared';
  var cm = p ? null : geoFind(placeText());
  clearedName = cm ? cm.n : '';
  applyPin();
  paintGeo();
}
function applyPin() {
  var p = pin, recenter = arguments[0];
  if (view === 'add' && draft) { draft.lat = p ? p.lat : null; draft.lng = p ? p.lng : null; paintPreview(); }
  paintPin(recenter);
}
function startPin(lat, lng) {
  pin = typeof lat === 'number' && typeof lng === 'number' ? { lat: lat, lng: lng } : null;
  pinMode = pin && !inTaiwan(pin) ? 'world' : 'tw';
  pinFrom = pin ? 'manual' : null;
  pinName = '';
}
// 這個畫面現在能不能用地名定位（自己拍的照片才有）
function geoOn() {
  return view === 'edit' ? !!(cur() && canPin(cur())) : !!(view === 'add' && draft && draft.src === 'photo' && draft.state === 'ok');
}
function placeText() {
  var el = document.getElementById('f-place');
  return el ? el.value : '';
}
// 地名欄有變動：認得就自動定位；自己點過地圖的不會被蓋掉
function geoUpdate(force) {
  if (!geoOn()) return;
  var m = geoFind(placeText());
  if (pinFrom === 'cleared' && m && m.n !== clearedName) pinFrom = null;
  if (m && (force || pinFrom === null || pinFrom === 'auto')) {
    if (!pin || pinFrom !== 'auto' || pin.lat !== m.lat || pin.lng !== m.lng) {
      pin = { lat: m.lat, lng: m.lng };
      pinFrom = 'auto';
      pinName = m.n + (m.rough ? '（只知道國家，位置是大概的）' : '');
      pinMode = inTaiwan(pin) ? 'tw' : 'world';
      applyPin(true);
    }
  } else if (!m && pinFrom === 'auto') {
    pin = null; pinFrom = null; pinName = '';
    applyPin();
  }
  paintGeo();
}
function paintGeo() {
  var box = document.getElementById('geobox');
  if (!box) return;
  if (!geoOn()) { box.innerHTML = ''; return; }
  var text = placeText(), m = geoFind(text), html = '';
  if (pin && pinFrom === 'auto') {
    html = '<div class="geo"><i></i>已定位：' + esc(pinName) + '</div>';
  } else if (m && pin && (Math.abs(pin.lat - m.lat) > 0.6 || Math.abs(pin.lng - m.lng) > 0.6)) {
    html = '<div class="geo plain">地圖上的位置不是「' + esc(m.n) + '」<button data-act="useGeo">改用' + esc(m.n) + '</button></div>';
  } else if (m && !pin) {
    html = '<div class="geo plain"><button data-act="useGeo">用「' + esc(m.n) + '」定位</button></div>';
  }
  if (!m || m.rough) {   // 只認出國家時，還是提示城市
    var sug = geoSuggest(text);
    if (sug.length) html += '<div class="sug">' + sug.map(function (p) { return '<button data-act="pickGeo" data-n="' + esc(p.n) + '">' + esc(p.n) + '</button>'; }).join('') + '</div>';
  }
  box.innerHTML = html;
}

function go(step) {
  var n = sorted().length;
  var next = idx + step;
  if (next < 0 || next >= n) return;
  idx = next;
  flipped = false;
  slide = step > 0 ? 'next' : 'prev';
  show('album');
}

/* ---------- 新增 ---------- */
function startAdd(text) {
  draft = { id: newId(), src: 'cam', cam: null, link: '', lat: null, lng: null, img: null, state: 'idle',
            place: '', when: '', msg: '', hour: null, mark: null, raw: text || '' };
  pin = null;
  show('add');
  if (text) useLink(text);
}

function addHtml() {
  return '<div class="top"><button class="icon" data-act="back" aria-label="返回">‹</button>' +
    '<div class="tt"><h1>新的明信片</h1><p>貼上 Windy 連結，或挑一張自己拍的</p></div></div>' +
    '<div class="scroll"><div class="form">' +
    '<div class="linkrow"><input type="text" id="f-link" placeholder="windy.com/webcams/…" value="' + esc(draft.raw) + '" autocomplete="off">' +
    '<button class="btn soft" data-act="paste">貼上</button></div>' +
    '<button class="btn soft pick" data-act="pick">從相簿挑一張自己拍的</button>' +
    '<div class="pv" id="pv"></div>' +
    '<div class="lb">這是哪裡</div><input type="text" id="f-place" placeholder="例如：挪威・特羅姆瑟" value="' + esc(draft.place) + '" autocomplete="off">' +
    '<div id="geobox"></div><div id="pinbox"></div>' +
    '<div class="lb">當地時間</div><input type="text" id="f-when" placeholder="例如：2026/12/9 中午 12:40" value="' + esc(draft.when) + '">' +
    '<div class="hint" id="when-hint"></div>' +
    '<div class="lb">想寫的話</div><textarea id="f-msg" placeholder="寫給自己的一兩句">' + esc(draft.msg) + '</textarea>' +
    '<button class="btn wide" id="f-save" data-act="save">存成明信片</button>' +
    '</div></div>';
}

function paintPreview() {
  var pv = document.getElementById('pv');
  var btn = document.getElementById('f-save');
  if (!pv) return;
  if (draft.state === 'idle') pv.innerHTML = '<div class="msgx">貼上連結或挑一張照片，<br>畫面會出現在這裡</div>';
  if (draft.state === 'loading') pv.innerHTML = '<div class="msgx">正在抓現在的畫面…</div>';
  if (draft.state === 'bad') pv.innerHTML = '<div class="msgx">這不像 Windy 攝影機的連結<br>要有 webcams/ 加一串數字</div>';
  if (draft.state === 'fail') pv.innerHTML = '<div class="msgx">抓不到畫面，可能是網路或這台攝影機離線</div>' +
    '<button class="again" data-act="refetch">再試一次</button>';
  if (draft.state === 'ok' && draft.src === 'photo') pv.innerHTML = '<img src="' + imgUrl(draft.img) + '" alt=""><span>自己拍的</span>' +
    '<button class="again" data-act="pick">換一張</button>';
  else if (draft.state === 'ok') pv.innerHTML = '<img src="' + imgUrl(draft.img) + '" alt=""><span>剛剛抓的畫面</span>' +
    '<button class="again" data-act="refetch">重抓</button>';
  if (btn) btn.disabled = draft.state !== 'ok';
  var hint = document.getElementById('when-hint');
  if (hint) hint.textContent = draft.state !== 'ok' ? ''
    : draft.src === 'photo' ? (draft.timeFrom === null ? '這張照片沒記拍攝時間，請自己填，例如：2026/10/24 傍晚 5:47'
      : draft.timeFrom === 'file' ? '這是照檔案日期猜的，不一定是拍的時間，不對請自己改。' : '')
    : draft.lat !== null ? '' : '這個連結沒帶位置，時間請自己填。';
}

function useLink(text) {
  var p = parseLink(text);
  if (!p.cam) {
    if (draft.src === 'photo' && draft.img) return;   // 已經挑了照片，亂打的連結不動它
    draft.state = text.trim() ? 'bad' : 'idle';
    draft.cam = null;
    paintPreview();
    return;
  }
  if (p.cam === draft.cam && draft.state !== 'fail') return;
  draft.cam = p.cam; draft.link = p.link; draft.lat = p.lat; draft.lng = p.lng;
  fetchSnap();
}

function fetchSnap() {
  if (!draft || !draft.cam) return;
  dropDraftImg();
  draft.src = 'cam';
  draft.photoReq = null;
  draft.state = 'loading';
  pin = null; pinFrom = null; pinName = '';
  paintPreview();
  paintPin();
  paintGeo();
  var req = draft.id + '_' + (++snapSeq);
  draft.req = req;
  if (NATIVE) NATIVE.fetchSnap(req, draft.cam);
  else setTimeout(function () { window.onSnap(req, null); }, 300);
}

function dropDraftImg() {
  if (draft && draft.img && NATIVE) NATIVE.deleteImg(draft.img);
  if (draft) draft.img = null;
}

window.onSnap = function (req, name) {
  if (!draft || draft.req !== req) {
    if (name && NATIVE) NATIVE.deleteImg(name);
    return;
  }
  if (!name) { draft.state = 'fail'; paintPreview(); return; }
  draft.img = name;
  draft.src = 'cam';
  draft.state = 'ok';
  var now = localNow(draft.lat, draft.lng);
  if (now) {
    draft.hour = now.hour;
    draft.mark = now.mark;
    var w = document.getElementById('f-when');
    if (w) w.value = now.text;
  } else {
    var d = new Date();
    draft.mark = [String(d.getFullYear()).slice(-2) + '.' + ('0' + (d.getMonth() + 1)).slice(-2) + '.' + ('0' + d.getDate()).slice(-2)];
  }
  paintPreview();
};

// 從相簿挑自己拍的照片：外殼縮好圖、讀出拍攝位置和時間後呼叫 onPhoto
function pickPhoto() {
  if (!draft) return;
  var req = draft.id + '_p' + (++snapSeq);
  draft.photoReq = req;
  if (NATIVE) NATIVE.pickPhoto(req);
  else setTimeout(function () { var t = window.TEST_PHOTO || []; window.onPhoto(req, t[0] || null, t[1], t[2], t[3] || null, t[4] || null); }, 300);
}

window.onPhoto = function (req, name, lat, lng, taken, from) {
  if (!draft || draft.photoReq !== req) {
    if (name && NATIVE) NATIVE.deleteImg(name);
    return;
  }
  draft.photoReq = null;
  if (!name) {
    if (taken === 'fail') toast('這張照片讀不進來，換一張試試');
    return;
  }
  dropDraftImg();
  draft.req = null;
  draft.src = 'photo';
  draft.cam = null; draft.link = ''; draft.raw = '';
  draft.lat = typeof lat === 'number' ? lat : null;
  draft.lng = typeof lng === 'number' ? lng : null;
  if (draft.lat === null || draft.lng === null) { draft.lat = null; draft.lng = null; }
  draft.img = name;
  draft.state = 'ok';
  // 照片沒記時間就留白讓她自己填，不拿「現在」冒充
  var t = parseTaken(taken);
  draft.hour = t ? t.hour : null;
  draft.mark = t ? t.mark : null;
  draft.timeFrom = t ? (from || 'exif') : null;
  var link = document.getElementById('f-link'), w = document.getElementById('f-when');
  if (link) link.value = '';
  if (w) w.value = t ? t.text : '';
  startPin(draft.lat, draft.lng);
  paintPreview();
  paintPin(true);
  geoUpdate();
};

function readForm() {
  var g = function (id) { var el = document.getElementById(id); return el ? el.value.trim() : ''; };
  return { place: g('f-place'), when: g('f-when'), msg: g('f-msg') };
}

function saveDraft() {
  if (!draft || draft.state !== 'ok') return;
  var f = readForm();
  var pw = parseWhen(f.when);
  if (pw) { draft.mark = pw.mark; if (pw.hour !== null) draft.hour = pw.hour; }
  DB.cards.push({ id: draft.id, src: draft.src, cam: draft.cam, link: draft.link, lat: draft.lat, lng: draft.lng, img: draft.img,
                  place: f.place, when: f.when, msg: f.msg, hour: draft.hour, mark: draft.mark, created: Date.now() });
  saveDb();
  draft = null;
  idx = 0;
  flipped = true;
  ritual = true;
  show('album');
  ritual = false;
  setTimeout(function () { if (NATIVE && NATIVE.buzz) NATIVE.buzz(); }, 560);
  setTimeout(function () {
    if (view === 'album' && flipped && !menuOpen && idx === 0) ACT.flip();
    toast('寄回家了');
  }, 2500);
}

/* ---------- 改文字 ---------- */
// 自己拍的照片可以在地圖上標（或改）位置
function canPin(c) {
  return c.src === 'photo';
}
function editHtml() {
  var c = cur();
  return '<div class="top"><button class="icon" data-act="back" aria-label="返回">‹</button>' +
    '<div class="tt"><h1>改文字</h1><p>照片不會變</p></div></div>' +
    '<div class="scroll"><div class="form">' +
    '<div class="lb">這是哪裡</div><input type="text" id="f-place" value="' + esc(c.place) + '" autocomplete="off">' +
    (canPin(c) ? '<div id="geobox"></div><div id="pinbox"></div>' : '') +
    '<div class="lb">當地時間</div><input type="text" id="f-when" value="' + esc(c.when) + '">' +
    '<div class="lb">想寫的話</div><textarea id="f-msg">' + esc(c.msg) + '</textarea>' +
    '<button class="btn wide" data-act="saveEdit">存起來</button></div></div>';
}

function exportCard() {
  var c = cur();
  if (!c) return;
  toast('正在做成圖片…');
  drawCard(c, function (dataUrl) {
    if (!dataUrl) { toast('做不出圖片，照片可能壞了'); return; }
    if (!NATIVE) { toast('（瀏覽器測試：圖片已產生）'); window.lastCard = dataUrl; return; }
    NATIVE.saveCard(dataUrl, c.place || '明信片');
  });
}

window.onSaved = function (ok) { toast(ok ? '已存到相簿的 Postcards 資料夾' : '存不進去，再試一次'); };
window.onSaveError = function () { toast('資料沒存成功，手機空間可能滿了'); };

/* ---------- 事件 ---------- */
var ACT = {
  add: function () { startAdd(''); },
  back: function () { window.onBack(); },
  flip: function () {
    flipped = !flipped;
    closeMenu();
    var f = document.getElementById('flip');
    f.classList.remove('in-next', 'in-prev');
    f.classList.toggle('on', flipped);
  },
  menu: function () {
    if (menuOpen) { closeMenu(); return; }
    menuOpen = true;
    document.getElementById('menu').classList.add('show');
  },
  jump: function (el) {
    var list = sorted();
    for (var i = 0; i < list.length; i++) {
      if (list[i].id === el.dataset.id) {
        slide = i > idx ? 'next' : 'prev';
        idx = i;
        flipped = false;
        show('album');
        return;
      }
    }
  },
  prev: function () { go(-1); },
  next: function () { go(1); },
  paste: function () {
    var use = function (t) {
      if (!t) { toast(NATIVE && NATIVE.clipAsync ? '貼不上來，長按輸入框自己貼' : '剪貼簿是空的'); return; }
      var el = document.getElementById('f-link');
      if (!el || !draft) return;
      el.value = t; draft.raw = t; useLink(t);
    };
    if (NATIVE && NATIVE.clipAsync) NATIVE.clipAsync(use); else use(NATIVE ? NATIVE.clip() : '');
  },
  refetch: function () { fetchSnap(); },
  pick: function () { pickPhoto(); },
  save: function () { saveDraft(); },
  gallery: function () { closeMenu(); exportCard(); },
  edit: function () {
    var c = cur();
    if (c && canPin(c)) startPin(c.lat, c.lng); else pin = null;
    show('edit');
    paintPin(true);
    paintGeo();
  },
  unpin: function () { setPin(null); },
  useGeo: function () { geoUpdate(true); },
  pickGeo: function (el) {
    var inp = document.getElementById('f-place');
    if (!inp) return;
    // 把最後一段換成選的地名
    var v = inp.value, cut = Math.max.apply(null, ['\u30FB', '\u2022', '\u00B7', '|', '｜', '/', '／', ',', '，', '、', ' '].map(function (c) { return v.lastIndexOf(c); }));
    inp.value = v.slice(0, cut + 1) + el.dataset.n;
    geoUpdate(pinFrom !== 'manual');
    inp.focus();
  },
  pinTw: function () { pinMode = 'tw'; paintPin(); },
  pinWorld: function () { pinMode = 'world'; paintPin(true); },
  saveEdit: function () {
    var c = cur(), f = readForm();
    if (f.when !== c.when) { var pw = parseWhen(f.when); if (pw) { c.mark = pw.mark; if (pw.hour !== null) c.hour = pw.hour; } }
    c.place = f.place; c.when = f.when; c.msg = f.msg;
    if (canPin(c)) { c.lat = pin ? pin.lat : null; c.lng = pin ? pin.lng : null; }
    saveDb();
    flipped = true;
    show('album');
    toast('改好了');
  },
  live: function () {
    var c = cur();
    if (!c) return;
    closeMenu();
    if (NATIVE) NATIVE.openUrl(c.link); else window.open(c.link);
  },
  del: function () {
    var c = cur();
    if (!c) return;
    if (!delArmed) {
      delArmed = true;
      document.querySelector('.menu .del').textContent = '再按一次刪除';
      return;
    }
    if (NATIVE) NATIVE.deleteImg(c.img);
    DB.cards = DB.cards.filter(function (x) { return x.id !== c.id; });
    saveDb();
    flipped = false;
    show('album');
    toast('刪掉了');
  }
};

function closeMenu() {
  menuOpen = false;
  delArmed = false;
  var m = document.getElementById('menu');
  if (m) {
    m.classList.remove('show');
    var del = m.querySelector('.del');
    if (del) del.textContent = '刪除';
  }
}

document.addEventListener('click', function (e) {
  if (Date.now() < skipClickUntil) return;
  // 選單開著時，點別的地方只是把選單收起來
  if (menuOpen && !e.target.closest('#menu') && !e.target.closest('.pen')) { closeMenu(); return; }
  var pm = e.target.closest('#pinmap');
  if (pm) {
    var pt = pm.createSVGPoint();
    pt.x = e.clientX; pt.y = e.clientY;
    var q = pt.matrixTransform(pm.getScreenCTM().inverse());
    var wp = { lat: Math.max(-56, Math.min(74, 74 - q.y)), lng: Math.max(-180, Math.min(180, q.x - 180)) };
    setPin(pinMode === 'world' ? (snapSpot(wp.lat, wp.lng) || wp) : twLatLng(q.x, q.y));
    return;
  }
  var el = e.target.closest('[data-act]');
  if (el && !el.disabled && ACT[el.dataset.act]) ACT[el.dataset.act](el);
});

document.addEventListener('input', function (e) {
  if (e.target.id === 'f-link' && draft) { draft.raw = e.target.value; useLink(e.target.value); }
  if (e.target.id === 'f-place') geoUpdate();
});

// 卡片跟著手指拖：拖過一段就換張，不夠就彈回來；沒有下一張時拖起來會變重
var drag = null, skipClickUntil = 0;
function dragTarget(dx) {
  var list = sorted(), to = idx + (dx < 0 ? 1 : -1);
  return to >= 0 && to < list.length ? list[to] : null;
}
function dragEnd(commit) {
  var d = drag;
  drag = null;
  if (!d || !d.on) return;
  skipClickUntil = Date.now() + 400;
  var el = d.el, peek = document.getElementById('peek');
  el.classList.remove('dragging');
  if (commit && d.to) {
    var step = d.dx < 0 ? 1 : -1;
    el.classList.add('fly');
    el.style.transform = 'translateX(' + (-step * 115) + '%) rotate(' + (-step * 9) + 'deg)';
    setTimeout(function () {
      if (view !== 'album') return;
      idx += step;
      flipped = false;
      show('album');
    }, 200);
    return;
  }
  el.classList.add('spring');
  el.style.transform = '';
  setTimeout(function () {
    el.classList.remove('spring');
    if (peek && !drag) peek.hidden = true;
  }, 320);
}
document.addEventListener('touchstart', function (e) {
  if (view !== 'album' || menuOpen || drag || e.touches.length !== 1 || !e.target.closest('#flip') || e.target.closest('.pen')) return;
  var el = document.getElementById('drag');
  if (!el || el.classList.contains('fly')) return;
  drag = { x: e.touches[0].clientX, y: e.touches[0].clientY, el: el, on: false, dx: 0, to: null, dir: 0 };
}, { passive: true });
document.addEventListener('touchmove', function (e) {
  if (!drag) return;
  var dx = e.touches[0].clientX - drag.x, dy = e.touches[0].clientY - drag.y;
  if (!drag.on) {
    if (Math.abs(dy) > 10 && Math.abs(dy) >= Math.abs(dx)) { drag = null; return; }
    if (Math.abs(dx) < 8) return;
    drag.on = true;
    drag.el.classList.remove('spring');
    drag.el.classList.add('dragging');
    var f = document.getElementById('flip');
    if (f) f.classList.remove('in-next', 'in-prev');
  }
  var dir = dx < 0 ? -1 : 1;
  if (dir !== drag.dir) {
    drag.dir = dir;
    drag.to = dragTarget(dx);
    var peek = document.getElementById('peek');
    if (peek) {
      peek.hidden = !drag.to;
      if (drag.to) peek.firstChild.src = imgUrl(drag.to.img);
    }
  }
  var eff = drag.to ? dx : dx * 0.28;
  drag.dx = dx;
  drag.el.style.transform = 'translateX(' + eff.toFixed(1) + 'px) rotate(' + (eff * 0.035).toFixed(2) + 'deg)';
}, { passive: true });
document.addEventListener('touchend', function () {
  if (drag) dragEnd(Math.abs(drag.dx) > 64);
});
document.addEventListener('touchcancel', function () { dragEnd(false); });

// 回傳 true 表示已處理；false 交給系統（離開 app）
window.onBack = function () {
  if (view === 'add') { dropDraftImg(); draft = null; show('album'); return true; }
  if (view === 'edit') { flipped = true; show('album'); return true; }
  if (view === 'album' && menuOpen) { closeMenu(); return true; }
  if (view === 'album' && flipped) { ACT.flip(); return true; }
  return false;
};

// 從別的 app 分享文字進來
window.onShare = function (text) {
  if (!parseLink(text).cam) { toast('這段分享裡沒有 Windy 攝影機的連結'); return; }
  if (view === 'add') dropDraftImg();
  startAdd(text);
};

// 「那邊現在幾點」每半分鐘對一次時
setInterval(function () {
  var el = document.getElementById('nowline'), c = view === 'album' ? cur() : null;
  if (el && c) el.textContent = nowLine(c);
}, 30000);

loadDb();
show('album');
