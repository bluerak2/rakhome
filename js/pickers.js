// 락홈 v1.2.0 — 네이티브 회색 팝업 대신 앱 테마에 맞는 커스텀 선택 시트 · 달력 시트
// 락홈 v1.2.10 — 기본 <input type="time"> OS 시간 선택 팝업 대신 커스텀 시간 선택 시트(#rk-time-picker)
// <select> 요소는 DOM에 그대로 두고 클릭만 가로채 시트로 띄운다 → 기존 .value·change 핸들러·테스트 그대로 동작.
import { esc, todayKST, isValidDateStr, isValidTimeStr } from './util.js';
import { openSheet, closeSheet } from './ui.js';
import { iconSvg } from './icons.js';

function store() { return window.__rakhome && window.__rakhome.store; }
function pad2(n) { return String(n).padStart(2, '0'); }
function daysInMonth(y, m) { return new Date(Date.UTC(y, m, 0)).getUTCDate(); }

// ── 커스텀 선택 시트 (<select> 대체) ───────────────────────────
export function openSelectSheet(sel) {
  if (!sel || sel.disabled) return;
  const opts = [...sel.options].map((o, i) => ({ i, label: (o.textContent || '').trim() || ' ', disabled: !!o.disabled, sel: o.selected }));
  if (!opts.length) return;
  let title = '선택';
  try {
    if (sel.id) { const lb = document.querySelector(`label[for="${sel.id}"]`); if (lb && lb.textContent.trim()) title = lb.textContent.trim(); }
    if (title === '선택' && sel.getAttribute('aria-label')) title = sel.getAttribute('aria-label');
  } catch (e) {}
  const html = `<div class="pick-list" role="listbox" aria-label="${esc(title)}">${opts.map(o => `<button type="button" class="pick-row${o.sel ? ' active' : ''}" role="option" aria-selected="${o.sel ? 'true' : 'false'}" data-pick-index="${o.i}"${o.disabled ? ' disabled' : ''}><span class="pick-label">${esc(o.label)}</span>${o.sel ? '<span class="pick-check" aria-hidden="true">✓</span>' : ''}</button>`).join('')}</div>`;
  openSheet({
    title, html, nested: true, wide: false, id: 'rk-select-sheet',
    onMount(sheet) {
      sheet.addEventListener('click', (e) => {
        const row = e.target.closest('[data-pick-index]');
        if (!row) return;
        const idx = Number(row.dataset.pickIndex);
        const opt = sel.options[idx];
        if (!opt || opt.disabled) return;
        try { sel.selectedIndex = idx; } catch (er) {}
        closeSheet(); // 이 선택 시트만 닫는다(아래 시트 유지)
        try { sel.dispatchEvent(new Event('input', { bubbles: true })); } catch (er) {}
        try { sel.dispatchEvent(new Event('change', { bubbles: true })); } catch (er) {}
      });
    },
  });
}

function shouldEnhanceSelect(sel) {
  return !!(sel && sel.tagName === 'SELECT' && !sel.disabled && !sel.multiple && (!sel.size || sel.size <= 1) && sel.dataset.nativeSelect !== '1');
}
let _lastSelOpen = { el: null, t: 0 };
function onSelectActivate(e) {
  const sel = e.target && e.target.closest ? e.target.closest('select') : null;
  if (!shouldEnhanceSelect(sel)) return;
  if (e.type === 'keydown') {
    if (!['Enter', ' ', 'ArrowDown', 'ArrowUp'].includes(e.key)) return;
  }
  if (e.type === 'click' && _lastSelOpen.el === sel && Date.now() - _lastSelOpen.t < 600) {
    e.preventDefault(); e.stopPropagation(); return;
  }
  e.preventDefault();
  e.stopPropagation();
  _lastSelOpen = { el: sel, t: Date.now() };
  openSelectSheet(sel);
}

// ── 커스텀 달력 시트 (📅 버튼 대체) ───────────────────────────
export function openDatePickerSheet(textInput) {
  if (!textInput) return;
  const mode = textInput.dataset.dateInput === 'month' ? 'month' : 'date';
  const today = todayKST();
  const cur = String(textInput.value || '').trim();
  const valid = isValidDateStr(cur, mode) ? cur : '';
  let viewY = valid ? Number(valid.slice(0, 4)) : Number(today.slice(0, 4));
  let viewM = valid ? Number(valid.slice(5, 7)) : Number(today.slice(5, 7));
  let selDate = valid && mode === 'date' ? valid : '';
  let weekStart = 'sun';
  try { const st = store(); weekStart = (st && st.state && st.state.settings && st.state.settings.week_start) || 'sun'; } catch (e) {}
  const wd = weekStart === 'mon' ? ['월', '화', '수', '목', '금', '토', '일'] : ['일', '월', '화', '수', '목', '금', '토'];

  const gridHTML = () => {
    const firstDow = new Date(Date.UTC(viewY, viewM - 1, 1)).getUTCDay();
    const offsetRaw = weekStart === 'mon' ? (firstDow + 6) % 7 : firstDow;
    const dim = daysInMonth(viewY, viewM);
    const prevM = viewM === 1 ? 12 : viewM - 1, prevY = viewM === 1 ? viewY - 1 : viewY;
    const prevDim = daysInMonth(prevY, prevM);
    const nextM = viewM === 12 ? 1 : viewM + 1, nextY = viewM === 12 ? viewY + 1 : viewY;
    const cells = [];
    for (let i = offsetRaw - 1; i >= 0; i--) cells.push({ d: prevDim - i, y: prevY, m: prevM, other: true });
    for (let d = 1; d <= dim; d++) cells.push({ d, y: viewY, m: viewM, other: false });
    const trail = (7 - (cells.length % 7)) % 7;
    for (let d = 1; d <= trail; d++) cells.push({ d, y: nextY, m: nextM, other: true });
    const dayBtn = (c) => {
      const iso = `${c.y}-${pad2(c.m)}-${pad2(c.d)}`;
      const cls = ['dp-day'];
      if (c.other) cls.push('other');
      if (iso === today) cls.push('today');
      if (iso === selDate) cls.push('sel');
      const dow = new Date(Date.UTC(c.y, c.m - 1, c.d)).getUTCDay();
      if (dow === 0) cls.push('sun'); else if (dow === 6) cls.push('sat');
      return `<button type="button" class="${cls.join(' ')}" data-dp-day="${iso}" aria-label="${c.y}년 ${c.m}월 ${c.d}일${iso === today ? ' (오늘)' : ''}"${iso === selDate ? ' aria-pressed="true"' : ''}>${c.d}</button>`;
    };
    return `<div class="dp-grid dp-week">${wd.map((w, i) => `<div class="dp-wd${(weekStart === 'sun' && i === 0) || (weekStart === 'mon' && i === 6) ? ' sun' : ((weekStart === 'sun' && i === 6) || (weekStart === 'mon' && i === 5)) ? ' sat' : ''}">${w}</div>`).join('')}</div>
      <div class="dp-grid">${cells.map(dayBtn).join('')}</div>`;
  };

  const monthOpts = Array.from({ length: 12 }, (_, i) => `<option value="${i + 1}"${viewM === i + 1 ? ' selected' : ''}>${i + 1}월</option>`).join('');
  const html = `<div class="stack dp-wrap">
    <div class="dp-top">
      <button type="button" class="btn ghost sq dp-nav" data-dp-nav="pm" aria-label="이전 달">${iconSvg('chevron-left', 18)}</button>
      <div class="dp-title" id="dp-title">${viewY}년 ${viewM}월</div>
      <button type="button" class="btn ghost sq dp-nav" data-dp-nav="nm" aria-label="다음 달">${iconSvg('chevron-right', 18)}</button>
    </div>
    <div class="row" style="gap:6px;align-items:flex-end">
      <div class="field" style="flex:0 0 104px"><label for="dp-year-input">연도</label><input class="input" id="dp-year-input" inputmode="numeric" maxlength="4" value="${viewY}" autocomplete="off" aria-label="연도 입력"></div>
      <div class="field grow"><label for="dp-month-sel">월</label><select class="input" id="dp-month-sel">${monthOpts}</select></div>
    </div>
    <div id="dp-grid-wrap" class="mt4">${gridHTML()}</div>
    <div class="row between mt4" style="gap:6px">
      <button type="button" class="btn soft sq grow" data-dp-today>오늘</button>
      ${mode === 'month' ? '<button type="button" class="btn primary sq grow" data-dp-apply>이 달 선택</button>' : ''}
      <button type="button" class="btn ghost sq" data-dp-clear>비우기</button>
    </div>
  </div>`;

  const apply = (value) => {
    textInput.value = value || '';
    textInput.dataset.touched = '1';
    // util.js 의 캡처 input 핸들러가 형식·유효성·.date-native 동기화·change 이벤트를 그대로 처리한다
    textInput.dispatchEvent(new Event('input', { bubbles: true }));
  };

  openSheet({
    title: mode === 'month' ? '연월 선택' : '날짜 선택', html, nested: true, wide: false, id: 'rk-date-picker',
    onMount(sheet) {
      const title = sheet.querySelector('#dp-title');
      const yInput = sheet.querySelector('#dp-year-input');
      const mSel = sheet.querySelector('#dp-month-sel');
      const gridWrap = sheet.querySelector('#dp-grid-wrap');
      const syncHeader = (skipYearInput = false) => {
        title.textContent = `${viewY}년 ${viewM}월`;
        if (!skipYearInput && yInput && document.activeElement !== yInput) yInput.value = String(viewY);
        if (mSel && Number(mSel.value) !== viewM) mSel.value = String(viewM);
      };
      const refreshGrid = (skipYearInput = false) => { gridWrap.innerHTML = gridHTML(); syncHeader(skipYearInput); };

      sheet.addEventListener('click', (e) => {
        const nav = e.target.closest('[data-dp-nav]');
        if (nav) {
          const k = nav.dataset.dpNav;
          if (k === 'pm') { viewM -= 1; if (viewM < 1) { viewM = 12; viewY -= 1; } }
          else { viewM += 1; if (viewM > 12) { viewM = 1; viewY += 1; } }
          refreshGrid(); return;
        }
        const day = e.target.closest('[data-dp-day]');
        if (day) {
          const iso = day.dataset.dpDay;
          if (mode === 'month') { apply(iso.slice(0, 7)); closeSheet(); return; }
          apply(iso); closeSheet(); return;
        }
        if (e.target.closest('[data-dp-today]')) {
          apply(mode === 'month' ? today.slice(0, 7) : today); closeSheet(); return;
        }
        if (e.target.closest('[data-dp-apply]')) { apply(`${viewY}-${pad2(viewM)}`); closeSheet(); return; }
        if (e.target.closest('[data-dp-clear]')) { apply(''); closeSheet(); return; }
      });
      sheet.addEventListener('input', (e) => {
        if (e.target.id !== 'dp-year-input') return;
        const digits = e.target.value.replace(/\D/g, '').slice(0, 4);
        if (digits !== e.target.value) e.target.value = digits;
        if (digits.length === 4) {
          const y = Number(digits);
          if (y >= 1900 && y <= 2100) { viewY = y; refreshGrid(true); }
        }
      });
      sheet.addEventListener('change', (e) => {
        if (e.target.id === 'dp-month-sel') { viewM = Number(e.target.value) || viewM; refreshGrid(); }
        else if (e.target.id === 'dp-year-input') {
          const y = Number(e.target.value.replace(/\D/g, ''));
          if (y >= 1900 && y <= 2100) { viewY = y; refreshGrid(); }
        }
      });
    },
  });
}

function nowHM() { return new Date(Date.now() + 9 * 3600e3).toISOString().slice(11, 16); }

// ── v1.2.24: 3열 휠 다이얼 시간 선택 시트 (오전/오후 · 1~12시 · 00~59분) ─────────────
// 락홈 v1.2.25 — 시(1~12)·분(00~59) 열 무한 순환.
//  · 같은 항목을 TP_BANDS(5)밴드로 복제해 가운데 밴드(TP_MID_BAND=2 → 2n + 값)에서 시작한다.
//  · 가장자리 밴드에 닿으면(가운데 인덱스 v < n 또는 v ≥ 4n) 같은 값의 가운데 밴드로 정확히 2n칸
//    scrollTop만 대입해 조용히 옮긴다. 복제된 항목은 글자·이웃이 같아 화면 변화가 0(깜빡임·튐 없음).
//    이동은 스크롤이 멈춘 뒤(scrollend 또는 140ms 디바운스)에만 하고, 손가락이 스크롤 중일 때는 하지 않는다.
//  · 오전/오후 열은 항목이 2개뿐이라 복제 없이 기존 그대로(비순환).
//  · 값 형식은 기존 그대로 24시간제 'HH:MM' — 자정 00:xx = 오전 12:xx, 정오 12:xx = 오후 12:xx, 13:xx~23:xx = 오후 1~11:xx
//  · scroll-snap 3열 휠(중앙 선택 하이라이트 밴드 + 위/아래 페이드) · 항목 탭 즉시 선택+스무스 이동 · 마우스 휠 · 키보드 ↑/↓/Home/End 순환
//  · [적용] 확정(input.value='HH:MM' + input·change 이벤트), 닫기는 취소 · [지금]은 초안만 채우고 유지
//  · [비우기]는 비울 수 있는 필드(data-time-empty="1")에만 노출 → '' 확정 후 닫기
export const TP_ITEM_H = 44;   // 휠 항목 한 칸 높이(px) — CSS --tp-item-h 와 일치
export const TP_BANDS = 5;     // v1.2.25: 순환 열(시·분)의 복제 밴드 수(홀수) — 가운데 밴드 = TP_MID_BAND
export const TP_MID_BAND = 2;  // 가운데 밴드 번호(0부터) — 시작·복귀 위치
export const TP_LOOP = { ampm: false, hour: true, min: true };   // v1.2.25: 시·분 열 무한 순환(오전/오후는 2개뿐이라 그대로)

export function timeStrToWheel(hm) {
  const v = String(hm == null ? '' : hm).trim();
  if (!isValidTimeStr(v)) return null;
  const h = Number(v.slice(0, 2));
  const m = Number(v.slice(3, 5));
  return { ampm: h < 12 ? 0 : 1, h12: (h % 12) || 12, m };
}
export function wheelToTimeStr(ampm, h12, m) {
  const hh = (Number(h12) % 12) + (ampm ? 12 : 0);
  const mm = Math.max(0, Math.min(59, Math.trunc(Number(m)) || 0));
  return `${pad2(hh)}:${pad2(mm)}`;
}
export function formatTimeKo(ampm, h12, m) {
  const mm = Math.max(0, Math.min(59, Math.trunc(Number(m)) || 0));
  return `${ampm ? '오후' : '오전'} ${Number(h12) || 12}:${pad2(mm)}`;
}

export function openTimePickerSheet(input) {
  if (!input || input.disabled) return;
  const init = timeStrToWheel(input.value) || timeStrToWheel(nowHM()) || { ampm: 0, h12: 12, m: 0 };
  const draft = { ampm: init.ampm, h12: init.h12, m: init.m };
  const canClear = input.dataset.timeEmpty === '1';
  const COLS = ['ampm', 'hour', 'min'];
  const KEY_OF = { ampm: 'ampm', hour: 'h12', min: 'm' };
  const LEN_OF = { ampm: 2, hour: 12, min: 60 };
  const CFG = {};
  COLS.forEach(col => {
    const n = LEN_OF[col], loop = !!TP_LOOP[col], bands = loop ? TP_BANDS : 1;
    CFG[col] = { n, loop, bands, total: n * bands };
  });
  const itemRows = {
    ampm: [[0, '오전'], [1, '오후']],
    hour: Array.from({ length: 12 }, (_, i) => [i, String(i + 1)]),
    min: Array.from({ length: 60 }, (_, i) => [i, pad2(i)]),
  };
  const itemId = (col, idx, band) => (band === 0 ? `tp-${col}-${idx}` : `tp-${col}-${idx}-b${band}`);
  const colHTML = (col, label, rows) => {
    const cf = CFG[col];
    let btns = '';
    for (let b = 0; b < cf.bands; b++) {
      for (let i = 0; i < rows.length; i++) {
        const idx = rows[i][0], text = rows[i][1], v = b * cf.n + i;
        btns += `<button type="button" class="tp-item" role="option" tabindex="-1" id="${itemId(col, idx, b)}" data-tp-idx="${idx}" data-tp-vidx="${v}" aria-selected="false">${text}</button>`;
      }
    }
    return `<div class="tp-col" role="listbox" tabindex="0" aria-label="${esc(label)}" data-tp-col="${col}">
      <div class="tp-pad" aria-hidden="true"></div>${btns}<div class="tp-pad" aria-hidden="true"></div>
    </div>`;
  };
  const html = `<div class="stack tp-wrap">
    <div class="tp-now" aria-live="polite"><span class="tp-now-main" data-tp-preview>${formatTimeKo(draft.ampm, draft.h12, draft.m)}</span><span class="tp-now-24" data-tp-preview24>${wheelToTimeStr(draft.ampm, draft.h12, draft.m)}</span></div>
    <div class="tp-heads" aria-hidden="true"><span>오전/오후</span><span>시</span><span>분</span></div>
    <div class="tp-cols">
      <div class="tp-band" aria-hidden="true"></div>
      ${colHTML('ampm', '오전 오후', itemRows.ampm)}
      ${colHTML('hour', '시', itemRows.hour)}
      ${colHTML('min', '분', itemRows.min)}
      <div class="tp-fade tp-fade-top" aria-hidden="true"></div>
      <div class="tp-fade tp-fade-bottom" aria-hidden="true"></div>
    </div>
  </div>`;
  const foot = `${canClear ? '<button class="btn ghost sq" type="button" data-tp-clear>비우기</button>' : ''}<button class="btn soft sq" type="button" data-tp-now>지금</button><button class="btn primary tp-apply" type="button" data-tp-apply>적용</button>`;
  openSheet({
    title: '시간 선택', html, foot, nested: true, wide: false, id: 'rk-time-picker',
    onMount(sheet) {
      const cols = {}, items = {};
      COLS.forEach(c => {
        cols[c] = sheet.querySelector(`[data-tp-col="${c}"]`);
        items[c] = Array.from(cols[c].querySelectorAll('.tp-item'));
      });
      const preview = sheet.querySelector('[data-tp-preview]');
      const preview24 = sheet.querySelector('[data-tp-preview24]');
      const locks = { ampm: 0, hour: 0, min: 0 };
      const lockTimers = { ampm: 0, hour: 0, min: 0 };
      const settleTimers = { ampm: 0, hour: 0, min: 0 };
      const selEl = { ampm: null, hour: null, min: null };
      const selV = { ampm: -1, hour: -1, min: -1 };
      let reduceMotion = false;
      try { reduceMotion = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches); } catch (e) {}
      const idxOf = (col) => { const v = draft[KEY_OF[col]]; return col === 'hour' ? v - 1 : v; };   // 실제 인덱스 0..n-1
      const valOf = (col, realIdx) => (col === 'hour' ? realIdx + 1 : realIdx);
      const clampV = (col, v) => Math.max(0, Math.min(CFG[col].total - 1, v));
      const centerV = (col) => clampV(col, Math.round(cols[col].scrollTop / TP_ITEM_H));
      const realOf = (col, v) => (CFG[col].loop ? ((v % CFG[col].n) + CFG[col].n) % CFG[col].n : clampV(col, v));
      const valueAtV = (col, v) => valOf(col, realOf(col, v));
      const initV = (col) => (CFG[col].loop ? TP_MID_BAND * CFG[col].n + idxOf(col) : idxOf(col));
      // 현재 중앙 위치에서 가장 가까운 '같은 값' 항목의 가상 인덱스(밴드 포함)
      const nearestV = (col, realIdx) => {
        const cf = CFG[col];
        if (!cf.loop) return realIdx;
        const cur = centerV(col);
        let best = realIdx, bd = Infinity;
        for (let v = realIdx; v < cf.total; v += cf.n) { const d = Math.abs(v - cur); if (d < bd) { bd = d; best = v; } }
        return best;
      };
      const applySelAt = (col, v) => {
        if (selV[col] === v && selEl[col] === items[col][v]) return;
        const prev = selEl[col];
        if (prev) { prev.classList.remove('sel'); prev.setAttribute('aria-selected', 'false'); }
        const el = items[col][v] || null;
        if (el) { el.classList.add('sel'); el.setAttribute('aria-selected', 'true'); cols[col].setAttribute('aria-activedescendant', el.id); }
        selEl[col] = el; selV[col] = v;
      };
      const paintPreview = () => {
        preview.textContent = formatTimeKo(draft.ampm, draft.h12, draft.m);
        preview24.textContent = wheelToTimeStr(draft.ampm, draft.h12, draft.m);
      };
      const paint = (only = null) => {
        paintPreview();
        (only ? [only] : COLS).forEach(col => applySelAt(col, nearestV(col, idxOf(col))));
      };
      // v1.2.25: 가장자리 밴드 → 같은 값의 가운데 밴드로 조용히 이동(±2n칸). 스크롤이 멈춘 뒤에만 호출.
      const recenter = (col) => {
        const cf = CFG[col];
        if (!cf.loop || locks[col]) return;
        const v = centerV(col);
        if (v >= cf.n && v < (cf.bands - 1) * cf.n) return;
        const nv = v < cf.n ? v + 2 * cf.n : v - 2 * cf.n;
        if (nv < 0 || nv >= cf.total) return;
        cols[col].scrollTop = nv * TP_ITEM_H;
        applySelAt(col, nv);
      };
      const finishProg = (col) => {
        if (!locks[col]) return;
        locks[col] = 0;
        clearTimeout(lockTimers[col]);
        clearTimeout(settleTimers[col]);
        const v = centerV(col);
        const k = KEY_OF[col], val = valueAtV(col, v);
        if (draft[k] !== val) { draft[k] = val; paintPreview(); }
        applySelAt(col, v);
        recenter(col);
      };
      const scrollToV = (col, v, smooth) => {
        const c = cols[col], cf = CFG[col], top = clampV(col, v) * TP_ITEM_H;
        clearTimeout(lockTimers[col]); clearTimeout(settleTimers[col]);
        if (!smooth || reduceMotion || Math.abs(c.scrollTop - top) < 1) {
          locks[col] = 0; c.scrollTop = top;
          if (cf.loop && (v < cf.n || v >= (cf.bands - 1) * cf.n)) recenter(col);
          return;
        }
        locks[col] = Date.now();
        try { c.scrollTo({ top, behavior: 'smooth' }); } catch (e) { c.scrollTop = top; locks[col] = 0; finishProg(col); return; }
        lockTimers[col] = setTimeout(() => finishProg(col), 600);
      };
      const selectV = (col, v, smooth) => {
        v = clampV(col, v);
        draft[KEY_OF[col]] = valueAtV(col, v);
        paintPreview();
        applySelAt(col, v);
        scrollToV(col, v, smooth);
      };
      const selectIdx = (col, realIdx, smooth) => {
        const n = CFG[col].n;
        realIdx = ((realIdx % n) + n) % n;
        selectV(col, nearestV(col, realIdx), smooth);
      };
      COLS.forEach(col => {
        const c = cols[col];
        c.addEventListener('scroll', () => {
          if (locks[col]) { clearTimeout(lockTimers[col]); lockTimers[col] = setTimeout(() => finishProg(col), 160); return; }
          const v = centerV(col);
          const k = KEY_OF[col], val = valueAtV(col, v);
          if (draft[k] !== val) { draft[k] = val; paintPreview(); }
          applySelAt(col, v);
          clearTimeout(settleTimers[col]);
          settleTimers[col] = setTimeout(() => recenter(col), 140);
        }, { passive: true });
        c.addEventListener('scrollend', () => { if (locks[col]) finishProg(col); else recenter(col); });
        c.addEventListener('keydown', (e) => {
          const step = { ArrowUp: -1, ArrowDown: 1, PageUp: -5, PageDown: 5 }[e.key];
          let target = null;
          if (step != null) target = idxOf(col) + step;
          else if (e.key === 'Home') target = 0;
          else if (e.key === 'End') target = CFG[col].n - 1;
          if (target == null) return;
          e.preventDefault(); e.stopPropagation();
          selectIdx(col, target, true);
        });
        c.scrollTop = initV(col) * TP_ITEM_H;
      });
      sheet.addEventListener('click', (e) => {
        const item = e.target.closest ? e.target.closest('.tp-item') : null;
        if (!item) return;
        const colEl = item.closest('.tp-col');
        if (!colEl) return;
        const col = colEl.dataset.tpCol;
        const v = item.dataset.tpVidx != null ? Number(item.dataset.tpVidx) : Number(item.dataset.tpIdx);
        selectV(col, v, true);
      });
      const apply = (value) => {
        const v = String(value == null ? '' : value).trim();
        if (v && !isValidTimeStr(v)) return;
        input.value = v;
        input.dataset.touched = '1';
        try { input.dispatchEvent(new Event('input', { bubbles: true })); } catch (e) {}
        try { input.dispatchEvent(new Event('change', { bubbles: true })); } catch (e) {}
      };
      sheet.querySelector('[data-tp-apply]').addEventListener('click', () => {
        const val = wheelToTimeStr(draft.ampm, draft.h12, draft.m);
        if (!isValidTimeStr(val)) return;
        apply(val); closeSheet();
      });
      sheet.querySelector('[data-tp-now]').addEventListener('click', () => {
        const w = timeStrToWheel(nowHM());
        if (!w) return;
        draft.ampm = w.ampm; draft.h12 = w.h12; draft.m = w.m;
        paint();
        COLS.forEach(col => scrollToV(col, nearestV(col, idxOf(col)), true));
      });
      const clearBtn = sheet.querySelector('[data-tp-clear]');
      if (clearBtn) clearBtn.addEventListener('click', () => { apply(''); closeSheet(); });
      paint();
    },
  });
}

let _installed = false;
export function installPickers() {
  if (_installed || typeof document === 'undefined') return;
  _installed = true;
  ['mousedown', 'click', 'keydown'].forEach(t => document.addEventListener(t, onSelectActivate, true));
  document.addEventListener('click', (e) => {
    if (!e.target || !e.target.closest) return;
    const nat = e.target.closest('.date-native');
    if (!nat) return;
    e.preventDefault(); e.stopPropagation();
    const id = nat.dataset.dateNative;
    const text = (id && document.getElementById(id)) || (nat.closest('.date-input') || { querySelector: () => null }).querySelector('[data-date-input]');
    if (text) openDatePickerSheet(text);
  }, true);
  document.addEventListener('click', (e) => {
    if (!e.target || !e.target.closest) return;
    const pick = e.target.closest('.date-pick');
    if (!pick) return;
    e.preventDefault(); e.stopPropagation();
    const wrap = pick.closest('.date-input');
    const text = wrap && wrap.querySelector('[data-date-input]');
    if (text) openDatePickerSheet(text);
  }, true);
  // v1.2.10: 커스텀 시간 입력([data-time-input]) — 읽기 전용 텍스트칸 클릭·키보드로 #rk-time-picker 시트
  document.addEventListener('click', (e) => {
    if (!e.target || !e.target.closest) return;
    const el = e.target.closest('[data-time-input]');
    if (!el || el.disabled) return;
    e.preventDefault(); e.stopPropagation();
    openTimePickerSheet(el);
  }, true);
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    const el = document.activeElement;
    if (!el || !el.matches || !el.matches('[data-time-input]')) return;
    e.preventDefault(); e.stopPropagation();
    openTimePickerSheet(el);
  }, true);
}
