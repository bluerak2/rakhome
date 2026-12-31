// 락홈 v1.2.26 — 공용 라이트박스(openLightbox)
//  · 추억 읽기 전용 뷰어(kind:'polaroid' — 인화지 질감 프레임 + 날짜·시간 + 제목 + 일기 + [수정][사진 저장])
//  · 기록장 표지·스크린샷 확대(kind:'photo' — 좌우 스와이프 · 페이지 점 · 닫기 X/배경 탭/Esc)
//  · Android 뒤로가기: 열릴 때 history.pushState → 뒤로가기는 라이트박스를 먼저 닫는다(앱 종료 방지).
//    뒤로가기(popstate)로 닫히면 history.back()을 다시 부르지 않는다.
import { esc } from './util.js';
import { POLAROID, polaroidGrainDataUri, polaroidDateText, polaroidStampText } from './polaroid-theme.js';

const LB_STATE_KEY = 'rkLightbox';
let active = null;

export function isLightboxOpen() { return !!active; }

function safePush(token) {
  try {
    const st = Object.assign({}, (history.state && typeof history.state === 'object') ? history.state : {}, { [LB_STATE_KEY]: token });
    history.pushState(st, '');
  } catch (e) {}
}

export function openLightbox({ items = [], index = 0, heading = '', badge = '', actions = [], kind = 'photo', onClose = null, onMemoChange = null } = {}) {
  const list = (Array.isArray(items) ? items : []).filter(Boolean);
  if (!list.length) return null;
  if (active) active.close('replace');
  let cur = Math.max(0, Math.min(list.length - 1, Number(index) || 0));
  const multi = list.length > 1;
  const token = 'lb_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  const grain = polaroidGrainDataUri();

  const slideHtml = (it, i) => {
    if (it.kind === 'polaroid') {
      // v1.2.33: 날짜·시간은 사진 안 주황 스탬프에만 — 사진 밑 여백은 직접 쓰는 한 줄 손글씨 메모(탭해서 입력)
      const stampTxt = polaroidStampText(it.date, it.time);
      const stamp = it.stamp !== false && stampTxt;
      const alt = it.alt || [it.title || '추억', it.date || '', it.time || ''].filter(Boolean).join(' · ');
      // v1.2.33(클로드 1차): memo 가 한 번이라도 저장된 기록이면 그 값을 그대로 존중한다(빈 문자열·null → 여백 비움) · memo 키가 없는 옛 기록만 note 를 보여 준다
      const memoVal = String((it.memo !== undefined ? it.memo : it.note) || '').trim();
      return `<div class="lb-slide lb-slide-polaroid" data-lb-slide="${i}">
        <div class="po-card" data-lb-card>
          <div class="po-grain" aria-hidden="true"></div>
          <div class="po-fiber" aria-hidden="true"></div>
          <div class="po-photo">
            <img src="${esc(it.src || '')}" alt="${esc(alt)}" data-lb-img draggable="false" referrerpolicy="no-referrer">
            ${stamp ? `<span class="po-stamp" data-lb-stamp>${esc(stampTxt)}</span>` : ''}
          </div>
          <div class="po-cap">
            ${it.title ? `<div class="po-title">${esc(it.title)}</div>` : ''}
            <div class="po-memo-wrap">
              <button type="button" class="po-memo${memoVal ? '' : ' is-empty'}" data-lb-memo aria-label="사진 밑 한 줄 메모 — 눌러서 입력">${esc(memoVal || '여기를 눌러 한 줄 메모')}</button>
              <input class="po-memo-input" data-lb-memo-input type="text" maxlength="60" placeholder="한 줄 메모 (비우면 여백)" aria-label="사진 밑 한 줄 메모" hidden>
            </div>
          </div>
        </div>
      </div>`;
    }
    const alt = it.alt || [it.title || '사진', it.date || ''].filter(Boolean).join(' · ');
    return `<div class="lb-slide lb-slide-photo" data-lb-slide="${i}">
      <img class="lb-photo" src="${esc(it.src || '')}" alt="${esc(alt)}" data-lb-img draggable="false" referrerpolicy="no-referrer">
    </div>`;
  };

  const el = document.createElement('div');
  el.className = 'lb-backdrop';
  el.id = 'rk-lightbox';
  el.dataset.lbKind = kind;
  el.setAttribute('role', 'dialog');
  el.setAttribute('aria-modal', 'true');
  el.setAttribute('aria-label', heading || '사진 크게 보기');
  el.innerHTML = `
    <div class="lb-top">
      <div class="lb-head">
        <div class="lb-heading" data-lb-heading>${esc(heading || '')}</div>
        ${badge ? `<div class="lb-sub" data-lb-badge>${esc(badge)}</div>` : ''}
      </div>
      <button class="lb-x" type="button" data-lb-close aria-label="닫기" title="닫기">✕</button>
    </div>
    <div class="lb-stage" data-lb-stage>
      <div class="lb-track" data-lb-track tabindex="0" aria-label="사진 ${cur + 1} / ${list.length}">${list.map(slideHtml).join('')}</div>
    </div>
    ${multi ? `<div class="lb-dots" data-lb-dots>${list.map((_, i) => `<button type="button" class="lb-dot${i === cur ? ' on' : ''}" data-lb-dot="${i}" aria-label="사진 ${i + 1} 보기"></button>`).join('')}</div>` : ''}
    <div class="lb-foot" data-lb-foot>${actions.length ? actions.map(a => `<button type="button" class="btn ${a.primary ? 'primary' : 'ghost'} lb-act" data-lb-act="${esc(a.id)}">${esc(a.label)}</button>`).join('') : ''}</div>`;
  document.body.appendChild(el);
  try { el.querySelectorAll('.po-grain').forEach(g => { g.style.backgroundImage = grain; }); } catch (e0) {}
  el.classList.add('is-open');
  document.documentElement.classList.add('lb-open');

  let closed = false;
  const track = el.querySelector('[data-lb-track]');
  const dots = el.querySelectorAll('[data-lb-dot]');
  const headingEl = el.querySelector('[data-lb-heading]');
  const foot = el.querySelector('[data-lb-foot]');
  if (!actions.length) foot.style.display = 'none';

  const goTo = (i, smooth = true) => {
    const n = list.length;
    cur = ((Math.round(i) % n) + n) % n;
    if (track && multi) {
      try { track.scrollTo({ left: cur * track.clientWidth, behavior: smooth ? 'smooth' : 'auto' }); } catch (e) { track.scrollLeft = cur * track.clientWidth; }
    }
    dots.forEach((d, k) => d.classList.toggle('on', k === cur));
    if (multi) track.setAttribute('aria-label', `사진 ${cur + 1} / ${list.length}`);
    if (multi && typeof list[cur].heading === 'string' && headingEl) headingEl.textContent = list[cur].heading;
  };

  const onPop = () => { if (!closed) close('history'); };
  const onKey = (e) => {
    if (closed) return;
    if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation ? e.stopImmediatePropagation() : e.stopPropagation(); close('esc'); return; }
    if (multi && e.key === 'ArrowRight') { e.preventDefault(); e.stopImmediatePropagation ? e.stopImmediatePropagation() : e.stopPropagation(); goTo(cur + 1); return; }
    if (multi && e.key === 'ArrowLeft') { e.preventDefault(); e.stopImmediatePropagation ? e.stopImmediatePropagation() : e.stopPropagation(); goTo(cur - 1); }
  };

  const close = (reason = 'manual') => {
    if (closed) return;
    closed = true;
    window.removeEventListener('popstate', onPop);
    document.removeEventListener('keydown', onKey, true);
    try { el.remove(); } catch (e) {}
    document.documentElement.classList.remove('lb-open');
    if (active && active.el === el) active = null;
    try { if (typeof onClose === 'function') onClose(reason); } catch (e) {}
    if (reason !== 'history') {
      try { if (history.state && history.state[LB_STATE_KEY] === token) history.back(); } catch (e) {}
    }
  };
  active = { el, close, token };

  const commitMemo = (slide) => {
    if (!slide) return;
    const memoBtn = slide.querySelector('[data-lb-memo]'); const inp = slide.querySelector('[data-lb-memo-input]');
    if (!memoBtn || !inp) return;
    const val = String(inp.value || '').replace(/\s+/g, ' ').trim().slice(0, 60);
    const i = Number(slide.dataset.lbSlide);
    if (list[i]) list[i].memo = val;
    memoBtn.textContent = val || '여기를 눌러 한 줄 메모';
    memoBtn.classList.toggle('is-empty', !val);
    inp.hidden = true; memoBtn.hidden = false;
    try { if (typeof onMemoChange === 'function') onMemoChange(val, i); } catch (err) { console.error('[rakhome] memo', err); }
  };
  el.addEventListener('focusout', (e) => {
    const inp = e.target.closest && e.target.closest('[data-lb-memo-input]');
    if (inp && !inp.hidden) commitMemo(inp.closest('.lb-slide'));
  });
  el.addEventListener('keydown', (e) => {
    const inp = e.target.closest && e.target.closest('[data-lb-memo-input]');
    if (!inp) return;
    if (e.key === 'Enter') { e.preventDefault(); commitMemo(inp.closest('.lb-slide')); }
    if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation ? e.stopImmediatePropagation() : e.stopPropagation(); const sl = inp.closest('.lb-slide'); const mb = sl && sl.querySelector('[data-lb-memo]'); inp.hidden = true; if (mb) mb.hidden = false; }
  }, true);
  el.addEventListener('click', (e) => {
    if (e.target.closest('[data-lb-close]')) { close('x'); return; }
    const memoBtn = e.target.closest('[data-lb-memo]');
    if (memoBtn) {
      const slide = memoBtn.closest('.lb-slide'); const inp = slide && slide.querySelector('[data-lb-memo-input]'); const i = Number(slide && slide.dataset.lbSlide);
      if (inp) { inp.value = String((list[i] && list[i].memo !== undefined ? list[i].memo : (list[i] && list[i].note)) || '').trim(); inp.hidden = false; memoBtn.hidden = true; try { inp.focus(); inp.select(); } catch (e0) {} }
      return;
    }
    if (e.target.closest('[data-lb-memo-input]')) return;
    const act = e.target.closest('[data-lb-act]');
    if (act) {
      const a = actions.find(x => x.id === act.dataset.lbAct);
      if (a && typeof a.onClick === 'function') { try { a.onClick({ close, index: cur }); } catch (err) { console.error('[rakhome] lightbox action', err); } }
      return;
    }
    const dot = e.target.closest('[data-lb-dot]');
    if (dot) { goTo(Number(dot.dataset.lbDot)); return; }
    // 배경(오버레이 바깥·빈 무대·빈 트랙) 탭 → 닫기. 사진/카드/버튼 위는 제외
    if (e.target === el || e.target.classList.contains('lb-stage') || e.target.classList.contains('lb-track')) { close('backdrop'); }
  });
  el.addEventListener('error', (e) => {
    const img = e.target;
    if (img && img.matches && img.matches('[data-lb-img]')) img.classList.add('lb-img-broken');
  }, true);

  if (multi && track) {
    let raf = 0;
    track.addEventListener('scroll', () => {
      if (raf) return;
      raf = requestAnimationFrame(() => {
        raf = 0;
        const w = track.clientWidth || 1;
        const i = Math.max(0, Math.min(list.length - 1, Math.round(track.scrollLeft / w)));
        if (i !== cur) { cur = i; dots.forEach((d, k) => d.classList.toggle('on', k === cur)); track.setAttribute('aria-label', `사진 ${cur + 1} / ${list.length}`); }
      });
    }, { passive: true });
    track.addEventListener('keydown', (e) => { if (e.key === 'ArrowRight') { e.preventDefault(); goTo(cur + 1); } else if (e.key === 'ArrowLeft') { e.preventDefault(); goTo(cur - 1); } });
  }

  window.addEventListener('popstate', onPop);
  document.addEventListener('keydown', onKey, true);
  safePush(token);
  // 시작 위치
  if (multi && track) {
    requestAnimationFrame(() => { try { track.scrollLeft = cur * track.clientWidth; } catch (e) {} });
  }
  return { close, el, get index() { return cur; }, goTo, token };
}
