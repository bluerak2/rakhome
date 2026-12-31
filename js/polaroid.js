// 폴라로이드 감성 사진 카드 — 오프라인 Canvas 렌더/PNG 내보내기 (외부 라이브러리·업로드 없음)
// v1.2.26: 실제 인화지 질감 — js/polaroid-theme.js 의 POLAROID 상수(화면 CSS .po-* 와 동일 값)로
//   따뜻한 아이보리 매트 그라데이션 + 종이 grain + 3겹 바깥 그림자 + 가장자리 하이라이트 + 사진 안쪽 inset
//   + 클래식 하단 여백(사진 높이의 26%) + 마루부리 캡션 + 기존 주황 날짜 스탬프(보존).
import { saveBase64Native, nativeSaveMessage } from './util.js';
import { POLAROID, polaroidDateText, polaroidStampText } from './polaroid-theme.js';

export function loadImage(src) {
  return new Promise((res, rej) => {
    const im = new Image();
    im.onload = () => res(im);
    im.onerror = () => rej(new Error('이미지를 읽지 못했어요'));
    im.src = src;
  });
}

function wrapLines(ctx, text, maxWidth) {
  const out = [];
  for (const para of String(text || '').split('\n')) {
    let line = '';
    for (const ch of para) {
      if (ctx.measureText(line + ch).width > maxWidth && line) { out.push(line); line = ch; }
      else line += ch;
    }
    out.push(line);
  }
  return out;
}

function roundRectPath(ctx, x, y, w, h, r) {
  const rr = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

// photoSrc(정사각 크롭 권장) → 폴라로이드 캔버스(인화지 프레임 + 사진 + 캡션 + 선택 날짜/시간 스탬프 + 그림자 여백)
export async function renderPolaroid(photoSrc, { title = '', note = '', memo, date = '', time = '', stamp = true, width = 1080 } = {}) {
  const img = await loadImage(photoSrc);
  const s = width / POLAROID.refWidth; // 372px 설계 기준 → 실제 폭 배율
  const fsTitle = Math.round(POLAROID.titlePx * s);
  const fsDate = Math.round(POLAROID.datePx * s);
  const fsNote = Math.round(POLAROID.notePx * s);
  const fsMemo = Math.round(POLAROID.memoPx * s);
  try { if (typeof document !== 'undefined' && document.fonts && document.fonts.load) { await document.fonts.load(`700 ${fsTitle}px "MaruBuri"`); await document.fonts.load(`400 ${fsMemo}px "KyoboHandwriting2020A"`, '한 줄 메모'); if (document.fonts.ready) await document.fonts.ready; } } catch (e) {}

  const margin = Math.round(18 * s);           // 그림자가 들어갈 바깥 여백
  const cardW = width - margin * 2;
  const pad = Math.round(POLAROID.pad * s);    // 좌·우·상 16px(372 기준)
  const photoSize = cardW - pad * 2;
  const maxW = photoSize - Math.round(8 * s);
  const capGap = Math.round(14 * s);
  const dateGap = Math.round(6 * s);
  const capPad = Math.round(12 * s);

  const mctx = document.createElement('canvas').getContext('2d');
  mctx.font = `700 ${fsTitle}px ${POLAROID.titleFont}`;
  const titleLines = title ? wrapLines(mctx, title, maxW).slice(0, 3) : [];
  // v1.2.33: 사진 밑 여백 = 한 줄 손글씨 메모(교보손글씨 2020 박도연) · 날짜·시간은 사진 안 스탬프에만
  // v1.2.33(클로드 1차): memo 가 주어지면(빈 문자열 포함) 그대로 쓴다 · memo 가 없을 때만 옛 note 로 폴백
  const memoText = String(memo === undefined ? (note || '') : (memo || '')).replace(/\s+/g, ' ').trim();
  mctx.font = `400 ${fsMemo}px ${POLAROID.handFont}`;
  let memoLine = memoText;
  if (memoLine && mctx.measureText(memoLine).width > maxW) {
    let lo = 0, hi = memoLine.length;
    while (lo < hi) { const mid = Math.ceil((lo + hi) / 2); if (mctx.measureText(memoLine.slice(0, mid) + '…').width <= maxW) lo = mid; else hi = mid - 1; }
    memoLine = memoLine.slice(0, lo) + '…';
  }
  const dateLine = '';

  const capBottom = Math.round(22 * s); // v1.2.33(클로드 1차): 메모 아래 하단 여유
  let capNeed = capGap + capPad + capBottom;
  if (titleLines.length) capNeed += titleLines.length * fsTitle * 1.22;
  if (memoLine) capNeed += fsMemo * 1.5 + Math.round(2 * s);
  const captionH = Math.max(Math.round(photoSize * POLAROID.bottomRatio), Math.round(capNeed));
  const cardH = pad + photoSize + captionH;
  const height = margin * 2 + cardH;

  const canvas = document.createElement('canvas');
  canvas.width = width; canvas.height = height;
  const ctx = canvas.getContext('2d');
  const cX = margin, cY = margin;

  // 배경(내보내기 PNG는 투명이 아니다) — 인화지가 놓인 따뜻한 종이 바탕 위에 그림자가 보이도록
  ctx.fillStyle = '#EFEAE0'; ctx.fillRect(0, 0, width, height);

  // 바깥 그림자 3겹
  const cardR = Math.round(POLAROID.radius * s);
  for (const sh of POLAROID.shadowLayers) {
    ctx.save();
    ctx.shadowColor = `rgba(${sh.rgb},${sh.a})`;
    ctx.shadowOffsetX = 0; ctx.shadowOffsetY = Math.round(sh.oy * s); ctx.shadowBlur = Math.round(sh.blur * s);
    ctx.fillStyle = '#F7F0E0';
    roundRectPath(ctx, cX, cY, cardW, cardH, cardR); ctx.fill();
    ctx.restore();
  }

  // 프레임 바탕: linear-gradient(162deg, #FDF9EF 0%, #F7F0E0 46%, #EDE3CD 100%)
  const ang = (POLAROID.bgAngle - 90) * Math.PI / 180;
  const dx = Math.sin(ang), dy = -Math.cos(ang);
  const ccx = cX + cardW / 2, ccy = cY + cardH / 2;
  const half = (Math.abs(dx) * cardW + Math.abs(dy) * cardH) / 2;
  const grad = ctx.createLinearGradient(ccx - dx * half, ccy - dy * half, ccx + dx * half, ccy + dy * half);
  POLAROID.bg.forEach((c, i) => grad.addColorStop(POLAROID.bgStops[i], c));
  ctx.save();
  roundRectPath(ctx, cX, cY, cardW, cardH, cardR);
  ctx.fillStyle = grad; ctx.fill(); ctx.clip();

  // 종이 grain (fractal noise · rgb(92,76,51) · 알파 0.14 · multiply)
  try {
    const gN = 128;
    const noise = document.createElement('canvas'); noise.width = gN; noise.height = gN;
    const nctx = noise.getContext('2d');
    const nimg = nctx.createImageData(gN, gN);
    const [gr, gg, gb] = POLAROID.grainRGB.split(',').map(Number);
    for (let i = 0; i < nimg.data.length; i += 4) {
      const v = Math.random();
      nimg.data[i] = gr; nimg.data[i + 1] = gg; nimg.data[i + 2] = gb;
      nimg.data[i + 3] = Math.round(v * v * 255 * POLAROID.grainAlpha * 0.45);
    }
    nctx.putImageData(nimg, 0, 0);
    const pat = ctx.createPattern(noise, 'repeat');
    // CSS background-size(180px)·카드 폭 비율처럼 노이즈를 키워 1px 모래알이 아닌 은은한 종이 결로 보이게
    try { if (pat && pat.setTransform && typeof DOMMatrix === 'function') pat.setTransform(new DOMMatrix().scale(3.2, 3.2)); } catch (e0) {}
    ctx.save(); ctx.globalCompositeOperation = 'multiply'; ctx.fillStyle = pat; ctx.fillRect(cX, cY, cardW, cardH); ctx.restore();
  } catch (e) { /* grain 생략 */ }
  // v1.2.33 종이 섬유 결 + 빛바랜 가장자리 비네트 (프레임 안쪽에만)
  try {
    let seed = 20261231;
    const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
    const [fr, fg, fb] = POLAROID.fiberRGB.split(',').map(Number);
    ctx.save(); ctx.globalCompositeOperation = 'multiply';
    for (let i = 0; i < POLAROID.fiberCount; i++) {
      const horiz = rnd() > 0.4;
      const len = (0.12 + rnd() * 0.55) * (horiz ? cardW : cardH);
      const x0 = cX + rnd() * cardW, y0 = cY + rnd() * cardH;
      const dx = horiz ? len : (rnd() - 0.5) * 6 * s, dy = horiz ? (rnd() - 0.5) * 6 * s : len;
      const a = POLAROID.fiberAlpha * (0.35 + rnd() * 0.9);
      ctx.strokeStyle = `rgba(${fr},${fg},${fb},${a.toFixed(3)})`;
      ctx.lineWidth = Math.max(1, (0.6 + rnd() * 1.1) * s);
      ctx.beginPath(); ctx.moveTo(x0, y0); ctx.quadraticCurveTo(x0 + dx / 2 + (rnd() - 0.5) * 5 * s, y0 + dy / 2 + (rnd() - 0.5) * 5 * s, x0 + dx, y0 + dy); ctx.stroke();
    }
    const [vr, vg, vb] = POLAROID.vignetteRGB.split(',').map(Number);
    const vg0 = ctx.createRadialGradient(cX + cardW / 2, cY + cardH / 2, Math.min(cardW, cardH) * 0.28, cX + cardW / 2, cY + cardH / 2, Math.max(cardW, cardH) * 0.74);
    vg0.addColorStop(0, `rgba(${vr},${vg},${vb},0)`); vg0.addColorStop(0.72, `rgba(${vr},${vg},${vb},0)`); vg0.addColorStop(1, `rgba(${vr},${vg},${vb},${POLAROID.vignetteAlpha})`);
    ctx.fillStyle = vg0; ctx.fillRect(cX, cY, cardW, cardH);
    ctx.restore();
  } catch (e) { /* 섬유 생략 */ }
  ctx.restore();

  // 가장자리 1px 하이라이트 + 얇은 테두리
  //  v1.2.26(검수 반영): 위·왼쪽 하이라이트가 또렷한 직선으로 보이지 않도록 둥근 카드로 클립하고 알파를 낮춘다
  ctx.save();
  const edge = Math.max(1, Math.round(s));
  roundRectPath(ctx, cX + edge / 2, cY + edge / 2, cardW - edge, cardH - edge, cardR);
  ctx.lineWidth = edge; ctx.strokeStyle = POLAROID.edgeBorder; ctx.stroke();
  ctx.save();
  roundRectPath(ctx, cX + edge / 2, cY + edge / 2, cardW - edge, cardH - edge, cardR);
  ctx.clip();
  ctx.globalAlpha = 0.5;
  ctx.beginPath();
  ctx.moveTo(cX + edge, cY + edge / 2 + edge * 0.4); ctx.lineTo(cX + cardW - edge, cY + edge / 2 + edge * 0.4);
  ctx.lineWidth = edge * 0.8; ctx.strokeStyle = POLAROID.edgeTop; ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(cX + edge / 2 + edge * 0.4, cY + edge); ctx.lineTo(cX + edge / 2 + edge * 0.4, cY + cardH - edge);
  ctx.lineWidth = edge * 0.8; ctx.strokeStyle = POLAROID.edgeLeft; ctx.stroke();
  ctx.restore();
  ctx.restore();

  // 사진 영역(정사각 중앙 크롭) + 안쪽 inset shadow
  const px = cX + pad, py = cY + pad;
  const photoR = Math.max(1, Math.round(POLAROID.photoRadius * s));
  ctx.save();
  roundRectPath(ctx, px, py, photoSize, photoSize, photoR); ctx.clip();
  ctx.fillStyle = '#E9E7E0'; ctx.fillRect(px, py, photoSize, photoSize);
  const side = Math.min(img.width, img.height);
  ctx.drawImage(img, (img.width - side) / 2, (img.height - side) / 2, side, side, px, py, photoSize, photoSize);
  // inset 0 3px 7px rgba(20,12,0,.38) — 위쪽 어두운 안쪽 그림자
  const insetH = Math.round(7 * s * 2.2);
  const gTop = ctx.createLinearGradient(0, py, 0, py + insetH);
  gTop.addColorStop(0, 'rgba(20,12,0,.38)'); gTop.addColorStop(1, 'rgba(20,12,0,0)');
  ctx.fillStyle = gTop; ctx.fillRect(px, py, photoSize, insetH);
  // inset 0 -1px 3px rgba(0,0,0,.18) — 아래쪽 은은한 그림자
  const botH = Math.round(3 * s);
  const gBot = ctx.createLinearGradient(0, py + photoSize - botH, 0, py + photoSize);
  gBot.addColorStop(0, 'rgba(0,0,0,0)'); gBot.addColorStop(1, 'rgba(0,0,0,.18)');
  ctx.fillStyle = gBot; ctx.fillRect(px, py + photoSize - botH, photoSize, botH);
  // inset 0 0 0 1px rgba(0,0,0,.22)
  ctx.strokeStyle = 'rgba(0,0,0,.22)'; ctx.lineWidth = Math.max(1, Math.round(s));
  roundRectPath(ctx, px + ctx.lineWidth / 2, py + ctx.lineWidth / 2, photoSize - ctx.lineWidth, photoSize - ctx.lineWidth, photoR);
  ctx.stroke();
  // 날짜·시간 스탬프 (필름 카메라 감성 주황 글씨 — 기존 형식 보존)
  if (stamp) {
    const txt = polaroidStampText(date, time);
    if (txt) {
      const fs = Math.round(POLAROID.titlePx * 0.9 * s);
      ctx.font = `700 ${fs}px "Courier New", Consolas, monospace`;
      ctx.textAlign = 'right'; ctx.textBaseline = 'bottom';
      const x = px + photoSize - Math.round(13 * s), y = py + photoSize - Math.round(11 * s);
      const off = Math.max(1, Math.round(1.2 * s));
      ctx.fillStyle = POLAROID.stampShadow; ctx.fillText(txt, x + off, y + off);
      ctx.fillStyle = POLAROID.stampColor; ctx.fillText(txt, x, y);
    }
  }
  ctx.restore();

  // 캡션 — 가운데 정렬: 제목(마루부리 Bold 22px #39322A) · 일기(선택) · 날짜(13px #8A7C64, 자간 .04em)
  ctx.textAlign = 'center'; ctx.textBaseline = 'top';
  const midX = cX + cardW / 2;
  let y = py + photoSize + capGap + capPad;
  if (titleLines.length) {
    ctx.fillStyle = POLAROID.titleColor;
    ctx.font = `700 ${fsTitle}px ${POLAROID.titleFont}`;
    for (const ln of titleLines) { ctx.fillText(ln, midX, y); y += fsTitle * 1.22; }
  }
  if (memoLine) {
    ctx.fillStyle = POLAROID.memoColor;
    ctx.font = `400 ${fsMemo}px ${POLAROID.handFont}`;
    ctx.textBaseline = 'middle';
    ctx.fillText(memoLine, midX, y + fsMemo * 0.75);
    ctx.textBaseline = 'top';
  }
  return canvas;
}

export function canvasToBlob(canvas) {
  return new Promise((resolve) => {
    if (canvas.toBlob) canvas.toBlob((b) => resolve(b), 'image/png');
    else resolve(null);
  });
}

export async function exportPolaroidPng(memory, opts = {}) {
  const hasMemo = Object.prototype.hasOwnProperty.call(memory, 'memo');
  const canvas = await renderPolaroid(memory.photo, {
    title: memory.title || '', note: memory.note || '', ...(hasMemo ? { memo: memory.memo || '' } : {}), date: memory.date || '', time: memory.taken_time || '', stamp: memory.stamp !== false, ...opts,
  });
  const blob = await canvasToBlob(canvas);
  const name = `rakhome_polaroid_${memory.date || 'photo'}${memory.taken_time ? '_' + memory.taken_time.replace(':', '') : ''}.png`;
  // Android APK WebView는 blob <a download>를 저장하지 못한다 — 네이티브 저장 다리(Downloads/RakHome 또는 공유 시트)로 보낸다
  try {
    const dataUrl = canvas.toDataURL('image/png');
    if (dataUrl.startsWith('data:image/png')) {
      const res = saveBase64Native(name, 'image/png', dataUrl.split(',')[1]);
      if (res !== null) {
        return { name, width: canvas.width, height: canvas.height, bytes: blob ? blob.size : 0, android: true, ok: res.indexOf('err:') !== 0, result: res, message: nativeSaveMessage(res, name) };
      }
    }
  } catch (e) {}
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
  return { name, width: canvas.width, height: canvas.height, bytes: blob ? blob.size : 0, android: false };
}
