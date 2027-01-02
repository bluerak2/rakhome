// 락홈(RakHome) v1.2.30 — 앱 셸: 라우터(하단 5탭: 홈·달력·자산·케어·기록)·테마/포인트·잠금·전역 액션
import { store } from './store.js';
import { APP_VERSION, todayKST, prettyDate, esc, sha256Hex, processImageSquare, processImageCover, isLikelyImageFile, photoErrorMessage, memberName, memberInitial } from './util.js';
import { openSheet, closeSheet, toast, confirmSheet, resetSheetHistory } from './ui.js';
import { setRuntimeMacro, setRuntimeLatestMacro } from './engine.js';
import { loadBundledBenefits } from './benefits.js';
import * as Home from './tabs-home.js';
import * as Calendar from './tabs-calendar.js';
import * as Assets from './tabs-assets.js';
import * as Care from './tabs-care.js';
import * as Records from './records.js';
import * as Extra from './views-extra.js';
import { openScanModal } from './scan.js';
import { iconSvg } from './icons.js';
import { installPickers } from './pickers.js';
import { installNotifyHook, syncReminders } from './notify.js';
import { syncWidgetNow, queueWidgetSync } from './widget-sync.js';
import '../lib/supabase-adapter.js';
import { createSyncEngine } from '../lib/sync-engine.js';

// v1.2.40: iOS 홈 화면 앱(standalone) 감지 — iOS 26 홈 화면 앱에서만 상단 시스템 블러(스크롤 엣지 효과)를 막는 불투명 띠를 켠다(헤더·내용은 띠 아래에서 시작).
//  · navigator.standalone 은 iOS 홈 화면 웹 앱에서만 true — Safari 탭·Android 앱/크롬에는 영향 없음.
try { if (navigator.standalone === true) document.documentElement.classList.add('ios-standalone'); } catch (e) {}

// v1.2.16: 냉장고 탭 제거 — 하단 4탭(홈·달력·자산·케어) · v1.2.30: 「기록」 탭 추가(전체 화면 · 펼친 책 아이콘) — 하단 5탭(홈·달력·자산·케어·기록)
const TABS = [
  { id: 'home', label: '홈', icon: 'home', mod: Home },
  { id: 'calendar', label: '달력', icon: 'calendar', mod: Calendar },
  { id: 'assets', label: '자산', icon: 'wallet', mod: Assets },
  { id: 'care', label: '케어', icon: 'broom', mod: Care },
  { id: 'records', label: '기록', icon: 'book-open', mod: Records },
];
// 예전 저장값·딥링크·해시(#fridge)로 들어오면 홈으로 폴백한다
const LEGACY_TAB_FALLBACK = Object.freeze({ fridge: 'home' });
function legacyTabFor(t) {
  return Object.prototype.hasOwnProperty.call(LEGACY_TAB_FALLBACK, t) ? LEGACY_TAB_FALLBACK[t] : null;
}
function resolveTabId(raw) {
  const t = String(raw || '').trim().toLowerCase();
  const mapped = legacyTabFor(t) || t;
  return TABS.some(x => x.id === mapped) ? mapped : null;
}

let currentTab = resolveTabId(sessionStorage.getItem('rakhome_tab')) || 'home';
try {
  const h = String(location.hash || '').replace(/^#\/?/, '').trim().toLowerCase();
  // #__proto__·#constructor 처럼 객체 기본 속성 이름이 와도 탭 ID로 삼지 않는다
  if (h && (legacyTabFor(h) || !TABS.some(x => x.id === h))) {
    currentTab = legacyTabFor(h) || 'home';
    history.replaceState(null, '', location.pathname + location.search);
  }
} catch (e) {}

const ctx = {
  rerender: () => renderView(),
  renderTopbar: () => renderTopbar(),
  switchTab: (tab) => switchTab(tab),
  toast, openSheet, closeSheet, confirmSheet,
  openScanModal: (preset) => openScanModal(preset, ctx),
  // v1.2.12: ＋추가(FAB) 시트의 '지출 입력·일정 추가'와 기능 찾기에서 기존 입력 시트를 그대로 연다
  openTxSheet: (opts) => Calendar.openTxSheet(store.state, ctx, opts || {}),
  openEventSheet: (opts) => Calendar.openEventSheet(store.state, ctx, (opts && opts.date) || todayKST(), null),
  currentTab: () => currentTab,
};

// ── 테마·포인트 ───────────────────────────────
const mq = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;
export function resolveTheme(setting) {
  if (setting === 'dark') return 'dark';
  if (setting === 'light') return 'light';
  return mq && mq.matches ? 'dark' : 'light';
}
export function applyTheme() {
  const s = store.state.settings;
  const theme = resolveTheme(s.theme || 'light');
  const accent = s.accent === 'emerald' ? 'emerald' : 'coral';
  const html = document.documentElement;
  html.dataset.theme = theme;
  html.dataset.accent = accent;
  html.dataset.themeSetting = s.theme || 'light';
  const isLight = theme !== 'dark';
  const barBg = isLight ? '#F6F7F8' : '#131417';
  const meta = document.getElementById('meta-theme');
  if (meta) meta.setAttribute('content', barBg);
  // v1.2.0: 휴대폰 상태표시줄(시계·배터리)·하단 내비게이션 바 배경도 테마에 맞춘다 (Android APK 브리지)
  try { if (window.RakHomeSave && typeof window.RakHomeSave.setSystemBars === 'function') window.RakHomeSave.setSystemBars(barBg, isLight); } catch (e) {}
}
if (mq && mq.addEventListener) mq.addEventListener('change', () => { if ((store.state.settings.theme || 'light') === 'system') { applyTheme(); queueWidgetSync(store.state); } });

function cycleTheme() {
  const cur = store.state.settings.theme || 'light';
  const next = cur === 'light' ? 'dark' : cur === 'dark' ? 'system' : 'light';
  store.set(s => { s.settings.theme = next; }, 'theme');
  const label = { light: '라이트', dark: '다크', system: '시스템' }[next];
  toast(`테마: ${label}`);
  applyTheme(); renderTopbar();
}
function toggleAccent() {
  const next = (store.state.settings.accent === 'emerald') ? 'coral' : 'emerald';
  store.set(s => { s.settings.accent = next; }, 'accent');
  applyTheme(); renderTopbar();
  toast(`포인트 색: ${next === 'emerald' ? '에메랄드' : '코랄'}`);
}
export function refreshThemeFromSettings() { applyTheme(); renderTopbar(); }

// ── 상단 바 ───────────────────────────────
function avatarHTML(kind, profile, size = '') {
  const photo = kind === 'me' ? profile.me_photo : profile.wife_photo;
  const name = memberName(profile, kind);
  if (photo) return `<span class="avatar ${size}" title="${esc(name)}"><img src="${esc(photo)}" alt=""></span>`;
  return `<span class="avatar ${size}" title="${esc(name)}">${esc(memberInitial(profile, kind))}</span>`;
}
export function renderTopbar() {
  const el = document.getElementById('topbar');
  if (!el) return;
  const s = store.state;
  const themeSet = s.settings.theme || 'light';
  const resolved = resolveTheme(themeSet);
  const themeIcon = themeSet === 'system' ? iconSvg('monitor', 20) : resolved === 'dark' ? iconSvg('moon', 20) : iconSvg('sun', 20);
  const accent = s.settings.accent === 'emerald' ? 'emerald' : 'coral';
  el.innerHTML = `<div class="topbar-inner">
    <div class="brand">
      <img class="brand-logo" src="./icons/icon-192.png" alt="락홈" width="30" height="30">
      <div class="grow">
        <div class="brand-name">락홈</div>
        <div class="brand-date">${esc(prettyDate(todayKST()))}</div>
      </div>
      <div class="avatars"><button type="button" class="avatar-btn" data-act="photo-open" data-kind="me" aria-label="${esc(memberName(s.profile, 'me'))} 사진 변경" title="${esc(memberName(s.profile, 'me'))} 사진 변경">${avatarHTML('me', s.profile)}</button><button type="button" class="avatar-btn" data-act="photo-open" data-kind="wife" aria-label="${esc(memberName(s.profile, 'wife'))} 사진 변경" title="${esc(memberName(s.profile, 'wife'))} 사진 변경">${avatarHTML('wife', s.profile)}</button></div>
    </div>
    <div class="topbar-actions">
      <button class="icon-btn" type="button" data-act="theme-cycle" aria-label="테마 전환 (${esc(themeSet)})" title="테마: ${esc(themeSet)}">${themeIcon}</button>
      <button class="icon-btn" type="button" data-act="accent-toggle" aria-label="포인트 색 전환 (${accent === 'emerald' ? '에메랄드' : '코랄'})" title="포인트 색: ${accent === 'emerald' ? '에메랄드' : '코랄'}" style="color:var(--accent)">${iconSvg('droplet', 20)}</button>
      <button class="icon-btn" type="button" data-act="open-settings" aria-label="설정" title="설정">${iconSvg('settings', 21)}</button>
      <button class="icon-btn" type="button" data-act="open-drawer" aria-label="더보기" title="더보기">${iconSvg('menu', 21)}</button>
    </div>
  </div>`;
  // v1.2.12: 탭 안의 칩·세그를 상단바 바로 아래에 고정(sticky)하기 위한 실제 높이
  try { document.documentElement.style.setProperty('--topbar-h', Math.round(el.getBoundingClientRect().height) + 'px'); } catch (e) {}
}

// ── 본문/탭 ───────────────────────────────
function renderView() {
  const view = document.getElementById('view');
  const tab = TABS.find(t => t.id === currentTab) || TABS[0];
  // 다시 그려도 펼쳐 둔 접힘 카드(details)는 그대로 펼친 상태 유지
  const openKeys = new Set();
  if (view) [...view.querySelectorAll('details')].forEach((d, i) => { if (d.open) openKeys.add(d.id || ('__idx' + i)); });
  try {
    view.innerHTML = tab.mod.render(store.state, ctx);
  } catch (e) {
    console.error('[rakhome] render error', e);
    view.innerHTML = `<div class="card"><div class="bold">화면을 그리는 중 문제가 생겼어요</div><div class="small muted mt4">${esc(String(e && e.message || e))}</div></div>`;
  }
  if (openKeys.size) [...view.querySelectorAll('details')].forEach((d, i) => { if (openKeys.has(d.id || ('__idx' + i))) d.open = true; });
  // v1.2.30: 탭 모듈이 DOM을 붙인 뒤 자기 화면을 그리거나 이벤트를 연결할 수 있게 한다(기록 탭 — 전체 화면 기록장)
  if (view && tab.mod.afterRender) { try { tab.mod.afterRender(view, ctx); } catch (e) { console.error('[rakhome] afterRender error', e); } }
  document.querySelectorAll('.nav-btn').forEach(b => {
    const on = b.dataset.tab === currentTab;
    b.classList.toggle('active', on);
    if (on) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
  });
  window.__rakhome = window.__rakhome || {};
  window.__rakhome.tab = currentTab;
  // v1.2.20: 달력 탭 전용 레이아웃(전역 상단바·FAB 숨김 · 화면 고정 높이)을 CSS가 고를 수 있게 현재 탭을 html에 붙인다
  try { document.documentElement.dataset.tab = currentTab; } catch (e) {}
  // v1.2.40: 달력 테마 배경색을 iOS standalone 상단 띠(#ios-edge-bar)와 맞추기 위해 현재 달력 테마를 html 에도 붙인다(달력 탭일 때만)
  try {
    const calApp = currentTab === 'calendar' && view ? view.querySelector('.cal-app') : null;
    if (calApp && calApp.dataset.calTheme) document.documentElement.dataset.calTheme = calApp.dataset.calTheme;
    else delete document.documentElement.dataset.calTheme;
  } catch (e) {}
  // 달력 탭에서는 전역 상단바를 비워(숨김) 헤더의 ☰·＋만 남긴다 — 다른 탭으로 돌아오면 다시 그린다
  try {
    const tb = document.getElementById('topbar');
    if (tb) {
      if (currentTab === 'calendar') { if (tb.innerHTML) tb.innerHTML = ''; }
      else if (!tb.innerHTML) renderTopbar();
    }
  } catch (e) {}
  // v1.2.30: 탭에 처음 들어올 때 한 번만 하는 일(기록 탭 — 내 비공개 기록 pull 등)
  if (lastEnterTab !== currentTab) {
    lastEnterTab = currentTab;
    if (tab.mod.onEnter) { try { tab.mod.onEnter(ctx); } catch (e) { console.error('[rakhome] onEnter error', e); } }
  }
  requestAnimationFrame(updateFabGuard);
}
let lastEnterTab = null;
// 카메라 FAB가 저장 버튼·입력칸 등 다른 컨트롤 위에 겹치면 잠시 숨긴다(가림 0).
function updateFabGuard() {
  const fab = document.querySelector('.fab');
  if (!fab) return;
  if (document.querySelector('.sheet-backdrop') || document.querySelector('.lock-screen')) { fab.classList.add('tucked'); return; }
  // transform(tucked)의 영향을 받지 않는 레이아웃 위치로 판정해야 숨김↔표시 진동이 없다
  const w = fab.offsetWidth, h = fab.offsetHeight;
  const r = { left: fab.offsetLeft, top: fab.offsetTop, right: fab.offsetLeft + w, bottom: fab.offsetTop + h, width: w, height: h };
  if (!w || !h || r.bottom < 0 || r.top > window.innerHeight || r.right < 0 || r.left > window.innerWidth) { fab.classList.remove('tucked'); return; }
  let hit = false;
  const ctrls = document.querySelectorAll('#app button, #app a, #app input, #app select, #app textarea, #app [role="button"], #app [data-act]');
  for (const el of ctrls) {
    if (el === fab || fab.contains(el) || el.closest('.fab') || el.closest('.bottomnav') || el.closest('.topbar')) continue;
    const b = el.getBoundingClientRect();
    if (b.width === 0 || b.height === 0 || b.bottom < 0 || b.top > window.innerHeight) continue;
    if (!(b.right <= r.left + 1 || b.left >= r.right - 1 || b.bottom <= r.top + 1 || b.top >= r.bottom - 1)) { hit = true; break; }
  }
  fab.classList.toggle('tucked', hit);
}
function runFabGuard() { const f = (window.__rakhome && window.__rakhome.updateFabGuard) || updateFabGuard; f(); }
window.addEventListener('scroll', () => requestAnimationFrame(runFabGuard), { passive: true });
window.addEventListener('resize', () => requestAnimationFrame(runFabGuard));
window.addEventListener('resize', () => { const tb = document.getElementById('topbar'); if (tb) { document.documentElement.style.setProperty('--topbar-h', Math.round(tb.getBoundingClientRect().height) + 'px'); } });
// <details> 접힘 카드 토글처럼 DOM 높이가 바뀔 때도 FAB 가림을 다시 판정한다
document.addEventListener('toggle', () => requestAnimationFrame(runFabGuard), true);
// localStorage 용량 초과 등 저장 실패는 무음으로 넘기지 않는다
window.addEventListener('rakhome-save-failed', () => { try { toast('저장 공간이 부족해요. 오래된 사진이나 백업을 정리해 주세요.'); } catch (e) {} });
// v1.2.26: 더 새로운 스키마의 데이터를 구버전 앱이 덮어쓰지 않도록 저장을 막았을 때 알림
window.addEventListener('rakhome-schema-newer', () => { try { toast('더 새로운 버전의 데이터예요 — 앱을 업데이트한 뒤 수정해 주세요'); } catch (e) {} });
// 날짜 칸을 잘못 입력한 채 저장을 누르면 알려 준다(빨간 표시는 입력칸에 함께 표시)
window.addEventListener('rakhome-date-invalid', () => { try { toast('날짜를 확인해 주세요 (예: 1990-01-31)'); } catch (e) {} });
function switchTab(tab) {
  const t = resolveTabId(tab);
  if (!t) return;
  const prev = TABS.find(x => x.id === currentTab);
  if (prev && prev.mod.resetTransient) { try { prev.mod.resetTransient(); } catch (e) {} }
  currentTab = t;
  sessionStorage.setItem('rakhome_tab', t);
  closeSheet(true);
  renderView();
  window.scrollTo({ top: 0 });
}

// ── 사진 관리 (로컬 전용 · 외부 업로드 없음) ───────────────────────────────
const PHOTO_KINDS = [
  ['cover', '커버 사진', 'cover_photo', 720, 720, 0.82],
  ['me', '프로필 사진 1', 'me_photo', 256, 256, 0.82],
  ['wife', '프로필 사진 2', 'wife_photo', 256, 256, 0.82],
];
function openPhotoSheet(kind = 'cover') {
  const prof = store.state.profile;
  const rows = PHOTO_KINDS.map(([k, label, field]) => {
    const cur = prof[field];
    const nm = k === 'me' ? memberName(prof, 'me') : k === 'wife' ? memberName(prof, 'wife') : label;
    const rowLabel = k === 'cover' ? label : `${nm} 사진`;
    return `<div class="card tight" data-photo-row="${k}">
      <div class="row" style="gap:10px">
        <span class="photo-preview ${k === 'cover' ? 'wide' : ''}">${cur ? `<img src="${esc(cur)}" alt="">` : '<span class="tiny muted">사진 없음</span>'}</span>
        <div class="grow" style="min-width:0">
          <div class="small bold">${esc(rowLabel)}</div>
          <div class="row wrap mt4" style="gap:6px">
            <button class="btn primary sq" type="button" data-act="photo-pick" data-kind="${k}">${cur ? '변경' : '첨부'}</button>
            ${cur ? `<button class="btn ghost sq" type="button" data-act="photo-reset" data-kind="${k}">초기화</button>` : ''}
          </div>
        </div>
      </div>
      <input type="file" id="photo-file-${k}" accept="image/*" class="hidden" data-photo-input="${k}">
    </div>`;
  }).join('');
  const html = `<div class="stack">
    <div class="tiny muted">기기에만 저장 · 외부 전송 없음</div>
    ${rows}
  </div>`;
  const sheet = openSheet({ title: '📷 부부 사진 관리', html, wide: true, id: 'photo-sheet' });
  const body = sheet.querySelector('.sheet-body');
  body.addEventListener('click', async (e) => {
    const pick = e.target.closest('[data-act="photo-pick"]');
    if (pick) { const inp = body.querySelector(`#photo-file-${pick.dataset.kind}`); if (inp) inp.click(); return; }
    const reset = e.target.closest('[data-act="photo-reset"]');
    if (reset) {
      const def = PHOTO_KINDS.find(x => x[0] === reset.dataset.kind); if (!def) return;
      store.state.profile[def[2]] = null;
      store.save('photo-reset');
      closeSheet(true);
      toast('사진을 초기화했어요');
    }
  });
  body.addEventListener('change', async (e) => {
    const inp = e.target.closest('[data-photo-input]');
    if (!inp || !inp.files || !inp.files[0]) return;
    const def = PHOTO_KINDS.find(x => x[0] === inp.dataset.photoInput); if (!def) return;
    const file = inp.files[0];
    if (!isLikelyImageFile(file)) { toast('사진 파일만 넣을 수 있어요'); try { inp.value = ''; } catch (e0) {} return; }
    try {
      const dataUrl = def[0] === 'cover'
        ? await processImageCover(file, def[3], def[4], def[5])
        : await processImageSquare(file, def[3], def[5]);
      const prev = store.state.profile[def[2]];
      store.state.profile[def[2]] = dataUrl;
      const ok = store.save('photo');
      if (!ok) {
        // 저장 공간(쿼터) 초과 등 — 사진 변경을 되돌리고 시트를 유지한다
        store.state.profile[def[2]] = prev;
        store.emit('photo-rollback');
        toast('저장 공간이 부족해요. 오래된 사진이나 백업을 정리해 주세요.');
        return;
      }
      closeSheet(true);
      toast('사진을 저장했어요 · 이 기기에만');
    } catch (err) {
      console.warn('[rakhome] photo error', err);
      toast(photoErrorMessage(err));
    } finally { try { inp.value = ''; } catch (e0) {} }   // v1.2.22: 처리 종료 후에만 입력을 비운다
  });
}

// ── 전역 액션 ───────────────────────────────
const GLOBAL_ACTIONS = {
  'photo-open': (ds) => openPhotoSheet(ds.kind || 'cover'),
  'theme-cycle': () => cycleTheme(),
  'accent-toggle': () => toggleAccent(),
  'open-settings': () => Extra.openSettingsSheet(ctx),
  'open-drawer': () => Extra.openDrawerSheet(ctx),
  'open-records': () => { switchTab('records'); }, // v1.2.30: 기록장은 시트가 아니라 전체 화면 「기록」 탭
  'open-scan': () => openScanModal(null, ctx),
  'switch-tab': (ds) => switchTab(ds.tab),
  'noop': () => {},
};

document.addEventListener('click', (e) => {
  const nav = e.target.closest('[data-tab]');
  if (nav && nav.classList.contains('nav-btn')) { switchTab(nav.dataset.tab); return; }
  const el = e.target.closest('[data-act]');
  if (!el) return;
  const act = el.dataset.act;
  const ds = { ...el.dataset };
  const tab = TABS.find(t => t.id === currentTab);
  try {
    if (tab && tab.mod.actions && tab.mod.actions[act]) { tab.mod.actions[act](ds, el, e, ctx); return; }
    if (GLOBAL_ACTIONS[act]) { GLOBAL_ACTIONS[act](ds, el, e, ctx); return; }
    if (Extra.actions && Extra.actions[act]) { Extra.actions[act](ds, el, e, ctx); return; }
  } catch (err) {
    console.error('[rakhome] action error', act, err);
    toast('처리 중 문제가 생겼어요');
  }
});

// 급여 입력 분할 항목 — 입력 중 합계 미리보기
 document.addEventListener('input', (e) => {
  const box = e.target && e.target.closest ? e.target.closest('[data-inc-box]') : null;
  if (!box) return;
  const out = box.querySelector('[data-inc-total]');
  let sum = 0, any = false;
  box.querySelectorAll('input[data-inc-field], input[data-extra-amount]').forEach(inp => {
    const digits = String(inp.value || '').replace(/[^0-9]/g, '');
    if (digits) { sum += Number(digits); any = true; }
  });
  if (out) out.textContent = any ? `${sum.toLocaleString('ko-KR')}원` : '미입력';
});

// ── 잠금 화면 (선택 PIN) ───────────────────────────────
let pinBuffer = '';
function showLockIfNeeded(onUnlock = null) {
  const hash = store.state.settings.pin_hash;
  if (!hash) return false;
  if (sessionStorage.getItem('rakhome_unlocked') === hash.slice(0, 16)) return false;
  resetSheetHistory(); // v1.2.12: 잠금 화면이 뜨면 시트 '뒤로' 기록도 비운다
  const el = document.createElement('div');
  el.className = 'lock-screen';
  el.id = 'lock-screen';
  el.innerHTML = `
    <img class="brand-logo" src="./icons/icon-192.png" alt="락홈" style="width:48px;height:48px">
    <div class="bold">락홈 잠금</div>
    <div class="small muted">4자리 PIN을 입력해 주세요</div>
    <div class="pin-dots" id="pin-dots">${'<span class="pin-dot"></span>'.repeat(4)}</div>
    <div class="pin-err" id="pin-err"></div>
    <div class="keypad">${[1, 2, 3, 4, 5, 6, 7, 8, 9].map(n => `<button type="button" data-pin="${n}">${n}</button>`).join('')}<button type="button" data-pin="clear">C</button><button type="button" data-pin="0">0</button><button type="button" data-pin="back">⌫</button></div>`;
  document.body.appendChild(el);
  pinBuffer = '';
  const paint = () => el.querySelectorAll('.pin-dot').forEach((d, i) => d.classList.toggle('on', i < pinBuffer.length));
  el.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-pin]');
    if (!b) return;
    const v = b.dataset.pin;
    if (v === 'clear') pinBuffer = '';
    else if (v === 'back') pinBuffer = pinBuffer.slice(0, -1);
    else if (pinBuffer.length < 4) pinBuffer += v;
    paint();
    if (pinBuffer.length === 4) {
      const h = await sha256Hex(pinBuffer + '|rakhome');
      if (h === hash) {
        sessionStorage.setItem('rakhome_unlocked', hash.slice(0, 16));
        el.remove();
        if (onUnlock) onUnlock();
      } else {
        el.querySelector('#pin-err').textContent = 'PIN이 맞지 않아요';
        pinBuffer = ''; paint();
      }
    }
  });
  return true;
}

// ── 부팅 ───────────────────────────────
const MACRO_CACHE_KEY = 'rakhome_macro_latest_v1';
let uiStarted = false;
let notifySyncTimer = null;
let quickAddPending = false;
let quickRecordPending = null; // v1.2.28: 기록장 빠른 작성 위젯(rakhom://quick-record/diary|review) 대기 값
let syncEngine = null; // v1.2.13: Supabase 무료 실시간 2인 동기화 엔진(연결 전에는 완전한 로컬 모드)
// v1.2.7: 달력 위젯 탭(rakhome://tab/calendar · extra rakhome_open_tab)으로 열렸을 때 이동할 탭
let openTabPending = null;
// v1.2.3: 위젯 4×2 '+ 빠른 입력' → MainActivity(rakhome://quick-add)가 앱 부팅 후 호출하는 훅
function openQuickAdd() {
  try {
    if (!uiStarted || document.querySelector('.lock-screen')) { quickAddPending = true; return false; }
    Calendar.openTxSheet(store.state, ctx, { date: todayKST() });
    return true;
  } catch (e) {
    console.warn('[rakhome] quick add failed', e);
    return false;
  }
}
window.onRakHomeQuickAdd = () => openQuickAdd();
// v1.2.28: 「기록장 빠른 작성」 위젯 → rakhom://quick-record/diary|review → 기록장 편집 시트를 바로 연다(콜드/웜 스타트).
function openQuickRecord(type) {
  const t = type === 'diary' ? 'diary' : 'review';
  try {
    if (!uiStarted || document.querySelector('.lock-screen')) { quickRecordPending = t; return false; }
    import('./records.js').then(m => { if (t === 'diary') m.openDiaryEditor(); else m.openRecordEditor({}); }).catch(() => {});
    return true;
  } catch (e) { console.warn('[rakhome] quick record failed', e); return false; }
}
window.onRakHomeQuickRecord = (type) => openQuickRecord(type);
function consumeNativeQuickRecord() {
  try {
    const v = (window.RakHomeWidget && typeof window.RakHomeWidget.consumeQuickRecord === 'function') ? window.RakHomeWidget.consumeQuickRecord() : '';
    return v ? String(v).trim().toLowerCase() : '';
  } catch (e) { return ''; }
}
function consumeNativeQuickAdd() {
  try {
    return !!(window.RakHomeWidget && typeof window.RakHomeWidget.consumeQuickAdd === 'function' && window.RakHomeWidget.consumeQuickAdd());
  } catch (e) { return false; }
}
// v1.2.7: 위젯(월간 달력·다가오는 4일·임박 D-day) 본문 탭 → rakhom://tab/calendar · extra rakhome_open_tab → 달력 탭.
// · 잠금 화면(PIN)이 떠 있거나 앱 부팅 전이면 대기시켰다가 잠금 해제(startUI) 후에 이동시킨다.
// · 이미 떠 있을 때(onNewIntent)는 MainActivity 가 window.onRakHomeOpenTab(tab) 를 바로 호출한다.
function openTab(tab) {
  const t = resolveTabId(tab);
  if (!t) return false;
  if (!uiStarted || document.querySelector('.lock-screen')) { openTabPending = t; return true; }
  try { if (window.RakHomeWidget && typeof window.RakHomeWidget.consumeOpenTab === 'function') window.RakHomeWidget.consumeOpenTab(); } catch (e) {}
  if (t === currentTab) { renderView(); window.scrollTo({ top: 0 }); }
  else switchTab(t);
  return true;
}
window.onRakHomeOpenTab = (tab) => openTab(tab); // v1.2.32: 기록장 위젯 헤더·본문 탭도 rakhom://tab/records → 기록 탭으로 이 경로를 쓴다
function consumeNativeOpenTab() {
  try {
    const v = (window.RakHomeWidget && typeof window.RakHomeWidget.consumeOpenTab === 'function') ? window.RakHomeWidget.consumeOpenTab() : '';
    return v ? String(v).trim().toLowerCase() : '';
  } catch (e) { return ''; }
}
function queueReminderSync() {
  // Android 네이티브 앱에서만 예약 알림을 다시 맞춘다(웹은 테스트 알림만).
  if (!window.RakHomeNotify) return;
  try { clearTimeout(notifySyncTimer); } catch (e) {}
  notifySyncTimer = setTimeout(() => { try { syncReminders(store.state); } catch (e) { console.warn('[rakhome] reminder sync failed', e); } }, 800);
}

function startUI() {
  if (uiStarted) return;
  uiStarted = true;
  renderTopbar();
  renderView();
  store.subscribe(() => { renderTopbar(); renderView(); queueReminderSync(); queueWidgetSync(store.state); });
  // v1.2.3: 위젯 '+ 빠른 입력'(rakhome://quick-add)으로 열렸으면 지출/수입 추가 시트를 바로 연다.
  const nativeQuick = consumeNativeQuickAdd();
  // v1.2.7: 위젯 탭(rakhom://tab/calendar)으로 열렸으면 달력 탭으로 이동한다 (콜드 스타트 · PIN 해제 후 포함).
  const nativeTab = consumeNativeOpenTab();
  if (nativeTab) openTabPending = nativeTab;
  if (openTabPending) {
    const t = openTabPending; openTabPending = null;
    setTimeout(() => { try { openTab(t); } catch (e) { console.warn('[rakhome] open tab failed', e); } }, 30);
  }
  if (quickAddPending || nativeQuick) {
    quickAddPending = false;
    setTimeout(() => { try { Calendar.openTxSheet(store.state, ctx, { date: todayKST() }); } catch (e) { console.warn('[rakhome] quick add open failed', e); } }, 80);
  }
  // v1.2.28: '기록장 빠른 작성' 위젯(일기·리뷰)으로 열렸으면 편집 시트를 바로 연다 (콜드 스타트 · PIN 해제 후 포함)
  const nativeQR = consumeNativeQuickRecord();
  const qr = nativeQR || quickRecordPending;
  if (qr) {
    quickRecordPending = null;
    setTimeout(() => { try { openQuickRecord(qr); } catch (e) { console.warn('[rakhome] quick record open failed', e); } }, 90);
  }
}
// v1.2.30: PC Chrome·Edge PWA 설치 프롬프트를 잡아 둔다(설정 › PC 앱 설치에서 띄운다)
try {
  window.addEventListener('beforeinstallprompt', (e) => { try { e.preventDefault(); } catch (err) {} window.__pwaInstallPrompt = e; });
} catch (e) {}
async function boot() {
  installPickers();
  try { Records.installRecordsShortcuts(ctx); } catch (e) {} // v1.2.30: Ctrl+K 검색 · Alt+N(또는 N) 새 기록
  installNotifyHook();
  store.init();
  // v1.2.26: 기록장 사진 자산 — 30일 지난 삭제 표식(tombstone)을 부팅 때 실제로 정리하고,
  //   IndexedDB에만 남은 자산(storage:'idb')은 동기화가 연결돼 있으면 Storage로 다시 올린다.
  try { import('./media-store.js').then(m => m.purgeExpiredAssets().then(() => m.retryPendingUploads(store.state))).catch(() => {}); } catch (e) {}
  try {
    syncEngine = createSyncEngine(store);
    syncEngine.start();
    // v1.2.26: 동기화가 'synced'로 바뀔 때마다 idb 자산 재업로드 재시도(연결 직후·재연결 포함)
    try {
      let prevSyncState = '';
      syncEngine.subscribe((stSync) => {
        const now = stSync && stSync.state;
        if (now === 'synced' && prevSyncState !== 'synced' && syncEngine.client) {
          import('./media-store.js').then(m => m.retryPendingUploads(store.state)).catch(() => {});
        }
        prevSyncState = now || '';
      });
    } catch (e) {}
  } catch (e) { console.warn('[rakhome] sync init failed', e); }
  applyTheme();
  // v1.2.2: Android 앱이면 시작할 때 홈 화면 위젯에 지금 요약을 바로 푸시한다.
  try { syncWidgetNow(store.state); } catch (e) { console.warn('[rakhome] widget sync failed', e); }
  document.getElementById('app').innerHTML = `
    <header class="topbar" id="topbar"></header>
    <main class="app-main"><section class="view" id="view"></section></main>
    <button class="fab" type="button" data-act="open-scan" aria-label="추가 — 지출·일정·사진" title="추가">${iconSvg('plus', 22)}</button>
    <nav class="bottomnav" aria-label="하단 탭"><div class="bottomnav-inner">${TABS.map(t => `<button class="nav-btn" type="button" data-tab="${t.id}"><span class="nav-ico" aria-hidden="true">${iconSvg(t.icon, 22)}</span><span>${t.label}</span></button>`).join('')}</div></nav>`;
  // v1.2.31: 새로고침으로 기록 탭에 바로 들어올 때 afterRender·onEnter 가 window.__rakhome.store 를 먼저 읽으므로 미리 붙여 둔다
  window.__rakhome = Object.assign(window.__rakhome || {}, { version: APP_VERSION, store, getState: () => store.state, ctx });
  // PIN 잠금 설정 시에는 화면 내용을 먼저 그리지 않고, 잠금 해제 후에만 렌더한다.
  const locked = showLockIfNeeded(startUI);
  if (!locked) startUI();

  try {
    const res = await fetch('./data/macro_ko.json', { cache: 'no-cache' });
    if (res.ok) { const j = await res.json(); setRuntimeMacro(j); if (uiStarted && currentTab === 'assets') renderView(); }
  } catch (e) { /* 오프라인 등 — 무시 */ }
  // 공개 자료 자동 갱신값(금리·물가) — 오프라인일 때는 지난번에 받아 둔 값을 캐시로 쓴다
  try {
    const cached = localStorage.getItem(MACRO_CACHE_KEY);
    if (cached) { setRuntimeLatestMacro(JSON.parse(cached)); if (uiStarted && currentTab === 'assets') renderView(); }
  } catch (e) {}
  try {
    const resL = await fetch('./data/macro_latest.json', { cache: 'no-cache' });
    if (resL.ok) {
      const jl = await resL.json();
      setRuntimeLatestMacro(jl);
      try { localStorage.setItem(MACRO_CACHE_KEY, JSON.stringify(jl)); } catch (e) {}
      if (uiStarted && currentTab === 'assets') renderView();
    }
  } catch (e) { /* 오프라인 — 캐시된 자동값 유지 */ }
  await loadBundledBenefits();
  if (uiStarted && currentTab === 'home') renderView();

  // v1.2.36: iOS Safari·PWA 에서도 새 버전이 확실히 반영되게 — sw.js 를 캐시하지 않고(updateViaCache:'none') 열 때마다·화면으로 돌아올 때마다 update() 를 부른다.
  //  · 새 SW 가 설치되면 SKIP_WAITING → controllerchange → (이전 컨트롤러가 있던 경우에만) 한 번 새로고침
  //  · 첫 설치 때는 controllerchange 가 와도 새로고침하지 않는다(이중 로딩 방지)
  if ('serviceWorker' in navigator) {
    try {
      const hadController = !!navigator.serviceWorker.controller;
      let swReloaded = false;
      try {
        navigator.serviceWorker.addEventListener('controllerchange', () => {
          if (!hadController || swReloaded) return;
          swReloaded = true;
          try { window.location.reload(); } catch (e) {}
        });
      } catch (e) {}
      navigator.serviceWorker.register('./sw.js', { updateViaCache: 'none' }).then((reg) => {
        const checkUpdate = () => { try { reg.update().catch(() => {}); } catch (e) {} };
        checkUpdate();
        try {
          reg.addEventListener('updatefound', () => {
            const nw = reg.installing;
            if (!nw) return;
            nw.addEventListener('statechange', () => {
              if (nw.state === 'installed' && navigator.serviceWorker.controller) { try { nw.postMessage({ type: 'SKIP_WAITING' }); } catch (e) {} }
            });
          });
        } catch (e) {}
        document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') checkUpdate(); });
        window.addEventListener('focus', checkUpdate);
      }).catch(() => {});
    } catch (e) { console.warn('SW register failed', e); }
  }
  // 앱을 열 때마다 예약 알림을 최신 데이터로 다시 맞춘다(Android 네이티브 · 권한 있을 때만).
  setTimeout(() => { try { syncReminders(store.state); } catch (e) {} }, 1200);

  window.__rakhome = {
    version: APP_VERSION, store, tab: currentTab, applyTheme, refreshThemeFromSettings, ctx,
    getState: () => store.state, updateFabGuard, quickAdd: () => openQuickAdd(),
    openTab: (tab) => openTab(tab),
    get sync() { return syncEngine; },
    isQuickAddOpen: () => { const s = document.getElementById('sheet-root'); return !!(s && s.querySelector('.sheet') && /지출\/수입 추가/.test(s.innerText || '')); },
  };
}
boot().catch(e => { console.error('[rakhome] boot failed', e); });
