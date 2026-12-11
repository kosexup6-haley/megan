'use strict';
// 把一張明信片（正面風景＋背面的話）畫成一張圖，給「存到手機相簿」和「分享」用。

function wrapText(ctx, text, maxWidth) {
  var lines = [];
  String(text || '').split('\n').forEach(function (para) {
    var line = '';
    Array.from(para).forEach(function (ch) {
      if (ctx.measureText(line + ch).width > maxWidth && line) {
        lines.push(line);
        line = ch;
      } else {
        line += ch;
      }
    });
    lines.push(line);
  });
  return lines;
}

function drawCard(card, done) {
  var img = new Image();
  img.onload = function () {
    var mark = new Image();
    mark.onload = function () { done(paintCard(card, img, mark)); };
    mark.onerror = function () { done(paintCard(card, img, null)); };
    mark.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(markSvg(card, true));
  };
  img.onerror = function () { done(null); };
  img.src = imgUrl(card.img);
}

function paintCard(card, img, mark) {
  var W = 1080, M = 36, FONT = '"Noto Sans TC","Noto Sans CJK TC",sans-serif';
  var photoW = W - M * 2;
  var photoH = Math.round(photoW * img.naturalHeight / img.naturalWidth);
  if (photoH > 900) photoH = 900;

  var probe = document.createElement('canvas').getContext('2d');
  probe.font = '44px ' + FONT;
  var lines = wrapText(probe, card.msg, W - M * 2 - 80);
  var rows = Math.max(3, lines.length);
  var LH = 88;
  var backTop = M + photoH + M;
  var textTop = backTop + 250;
  var H = textTop + rows * LH + 150;

  var cv = document.createElement('canvas');
  cv.width = W;
  cv.height = H;
  var c = cv.getContext('2d');
  c.fillStyle = '#FFFFFF';
  c.fillRect(0, 0, W, H);

  // 正面：照片置中裁切
  var scale = Math.max(photoW / img.naturalWidth, photoH / img.naturalHeight);
  var sw = photoW / scale, sh = photoH / scale;
  c.drawImage(img, (img.naturalWidth - sw) / 2, (img.naturalHeight - sh) / 2, sw, sh, M, M, photoW, photoH);

  // 地點和時間
  c.fillStyle = '#4B4658';
  c.font = '500 46px ' + FONT;
  c.textBaseline = 'alphabetic';
  c.fillText(card.place || '', M + 40, backTop + 86, W - 520);
  c.fillStyle = '#9D98A8';
  c.font = '32px ' + FONT;
  c.fillText(card.when || '', M + 40, backTop + 140, W - 520);

  // 郵票
  var st = stampOf(card);
  var sx = W - M - 40 - 168, sy = backTop + 20;
  c.strokeStyle = '#D9A9C0';
  c.lineWidth = 5;
  c.setLineDash([16, 10]);
  c.strokeRect(sx, sy, 168, 198);
  c.setLineDash([]);
  c.fillStyle = '#B9809C';
  c.textAlign = 'center';
  c.font = '64px ' + FONT;
  if (st.cam) {
    c.save();
    c.translate(sx + 84 - 39, sy + 82 - 39);
    c.scale(3.25, 3.25);
    c.strokeStyle = '#B9809C';
    c.lineWidth = 1.6;
    c.lineJoin = 'round';
    c.stroke(new Path2D(CAMERA_PATH));
    c.restore();
  } else {
    c.fillText(st.icon, sx + 84, sy + 104);
  }
  c.font = '30px ' + FONT;
  if (st.label) c.fillText(st.label, sx + 84, sy + 160);

  // 郵戳
  var mx = sx - 70, my = sy + 120, r = 100;
  if (mark) {
    c.save();
    c.translate(mx, my);
    c.rotate(markRotOf(card) * Math.PI / 180);
    c.globalAlpha = 0.82;
    c.drawImage(mark, -r, -r, r * 3, r * 2);
    c.restore();
  }

  // 橫線和留言
  c.textAlign = 'left';
  c.strokeStyle = '#EAE6F0';
  c.lineWidth = 3;
  for (var i = 0; i < rows; i++) {
    var y = textTop + (i + 1) * LH;
    c.beginPath();
    c.moveTo(M + 40, y);
    c.lineTo(W - M - 40, y);
    c.stroke();
  }
  c.fillStyle = '#4B4658';
  c.font = '44px ' + FONT;
  lines.forEach(function (ln, i) {
    c.fillText(ln, M + 40, textTop + (i + 1) * LH - 24);
  });

  c.fillStyle = '#9D98A8';
  c.font = '34px ' + FONT;
  c.textAlign = 'right';
  c.fillText(OWNER, W - M - 40, textTop + rows * LH + 84);
  c.textAlign = 'left';

  return cv.toDataURL('image/jpeg', 0.92);
}
