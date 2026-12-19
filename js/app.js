// 락홈(RakHome) v1.0.0 — 앱 셸: 라우터(5탭)·테마/포인트·잠금·전역 액션
import { store } from './store.js';
import { APP_VERSION, todayKST, prettyDate, esc, sha256Hex, processImageSquare, processImageCover } from './util.js';
import { openSheet, closeSheet, toast, confirmSheet } from './ui.js';
import { setRuntimeMacro } from './engine.js';
import { loadBundledBenefits } from './benefits.js';
import * as Home from './tabs-home.js';
import * as Calendar from './tabs-calendar.js';
import * as Assets from './tabs-assets.js';
import * as Fridge from './tabs-fridge.js';
import * as Care from './tabs-care.js';
import * as Extra from './views-extra.js';
import { openScanModal } from './scan.js';
import '../lib/supabase-adapter.js';

const TABS = [
  { id: 'home', label: '홈', icon: '🏠', mod: Home },
  { id: 'calendar', label: '캘린더', icon: '📅', mod: Calendar },
  { id: 'assets', label: '자산', icon: '💰', mod: Assets },
  { id: 'fridge', label: '냉장고', icon: '🧊', mod: Fridge },
  { id: 'care', label: '케어', icon: '🧹', mod: Care },
];

let currentTab = sessionStorage.getItem('rakhome_tab') || 'home';
if (!TABS.find(t => t.id === currentTab)) currentTab = 'home';

const ctx = {
  rerender: () => renderView(),
  renderTopbar: () => renderTopbar(),
  switchTab: (tab) => switchTab(tab),
  toast, openSheet, closeSheet, confirmSheet,
  openScanModal: (preset) => openScanModal(preset),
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
  const meta = document.getElementById('meta-theme');
  if (meta) meta.setAttribute('content', theme === 'dark' ? '#121417' : '#F8F9FB');
}
if (mq && mq.addEventListener) mq.addEventListener('change', () => { if ((store.state.settings.theme || 'light') === 'system') applyTheme(); });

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
  const initial = kind === 'me' ? (profile.display_name_me ? profile.display_name_me.slice(0, 1) : '청') : (profile.display_name_wife ? profile.display_name_wife.slice(0, 1) : '은');
  if (photo) return `<span class="avatar ${size}" title="${kind === 'me' ? '본인' : '아내'}"><img src="${esc(photo)}" alt=""></span>`;
  return `<span class="avatar ${size}" title="${kind === 'me' ? '본인' : '아내'}">${esc(initial)}</span>`;
}
export function renderTopbar() {
  const el = document.getElementById('topbar');
  if (!el) return;
  const s = store.state;
  const themeSet = s.settings.theme || 'light';
  const resolved = resolveTheme(themeSet);
  const themeIcon = themeSet === 'system' ? '🖥️' : resolved === 'dark' ? '🌙' : '☀️';
  const accent = s.settings.accent === 'emerald' ? 'emerald' : 'coral';
  el.innerHTML = `<div class="topbar-inner">
    <div class="brand">
      <img class="brand-logo" src="./icons/icon-192.png" alt="락홈" width="30" height="30">
      <div class="grow">
        <div class="brand-name">락홈</div>
        <div class="brand-date">${esc(prettyDate(todayKST()))}${s.meta.seed_loaded ? ' · 초기 시드 적용됨' : ''}</div>
      </div>
      <div class="avatars"><button type="button" class="avatar-btn" data-act="photo-open" data-kind="me" aria-label="본인 사진 변경" title="본인 사진 변경">${avatarHTML('me', s.profile)}</button><button type="button" class="avatar-btn" data-act="photo-open" data-kind="wife" aria-label="아내 사진 변경" title="아내 사진 변경">${avatarHTML('wife', s.profile)}</button></div>
    </div>
    <div class="topbar-actions">
      <button class="icon-btn" type="button" data-act="theme-cycle" aria-label="테마 전환 (${esc(themeSet)})" title="테마: ${esc(themeSet)}">${themeIcon}</button>
      <button class="icon-btn" type="button" data-act="accent-toggle" aria-label="포인트 색 전환 (${accent === 'emerald' ? '에메랄드' : '코랄'})" title="포인트 색: ${accent === 'emerald' ? '에메랄드' : '코랄'}"><span class="dot" style="width:14px;height:14px;background:var(--accent);border-radius:4px;display:inline-block"></span></button>
      <button class="icon-btn" type="button" data-act="open-settings" aria-label="설정" title="설정">⚙️</button>
      <button class="icon-btn" type="button" data-act="open-drawer" aria-label="보조 서랍" title="보조 서랍">☰</button>
    </div>
  </div>`;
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
  document.querySelectorAll('.nav-btn').forEach(b => {
    const on = b.dataset.tab === currentTab;
    b.classList.toggle('active', on);
    if (on) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
  });
  window.__rakhome = window.__rakhome || {};
  window.__rakhome.tab = currentTab;
}
function switchTab(tab) {
  if (!TABS.find(t => t.id === tab)) return;
  currentTab = tab;
  sessionStorage.setItem('rakhome_tab', tab);
  closeSheet(true);
  renderView();
  window.scrollTo({ top: 0 });
}

// ── 사진 관리 (로컬 전용 · 외부 업로드 없음) ───────────────────────────────
const PHOTO_KINDS = [
  ['cover', '결혼사진 (홈 히어로 카드)', 'cover_photo', 720, 720, 0.82],
  ['me', '본인 프로필 사진', 'me_photo', 256, 256, 0.82],
  ['wife', '아내 프로필 사진', 'wife_photo', 256, 256, 0.82],
];
function openPhotoSheet(kind = 'cover') {
  const prof = store.state.profile;
  const rows = PHOTO_KINDS.map(([k, label, field]) => {
    const cur = prof[field];
    return `<div class="card tight" data-photo-row="${k}">
      <div class="row" style="gap:10px">
        <span class="photo-preview ${k === 'cover' ? 'wide' : ''}">${cur ? `<img src="${esc(cur)}" alt="">` : '<span class="tiny muted">사진 없음</span>'}</span>
        <div class="grow" style="min-width:0">
          <div class="small bold">${esc(label)}</div>
          <div class="tiny muted">${cur ? '현재 사진이 기기에 저장되어 있어요' : '아직 등록된 사진이 없어요'}</div>
          <div class="row wrap mt4" style="gap:6px">
            <button class="btn primary sq" type="button" data-act="photo-pick" data-kind="${k}">${cur ? '사진 변경' : '사진 첨부'}</button>
            ${cur ? `<button class="btn ghost sq" type="button" data-act="photo-reset" data-kind="${k}">초기화</button>` : ''}
          </div>
        </div>
      </div>
      <input type="file" id="photo-file-${k}" accept="image/*" class="hidden" data-photo-input="${k}">
    </div>`;
  }).join('');
  const html = `<div class="stack">
    <div class="small muted">눌러서 사진을 첨부·변경·초기화할 수 있어요. 사진은 리사이즈·WebP 압축 후 <b>이 기기(로컬)</b>에만 저장되며 외부로 전송·업로드되지 않아요.</div>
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
      toast(def[1] + ' 사진을 초기화했어요');
    }
  });
  body.addEventListener('change', async (e) => {
    const inp = e.target.closest('[data-photo-input]');
    if (!inp || !inp.files || !inp.files[0]) return;
    const def = PHOTO_KINDS.find(x => x[0] === inp.dataset.photoInput); if (!def) return;
    try {
      const file = inp.files[0];
      if (!/^image\//.test(file.type || '')) { toast('이미지 파일만 첨부할 수 있어요'); return; }
      const dataUrl = def[0] === 'cover'
        ? await processImageCover(file, def[3], def[4], def[5])
        : await processImageSquare(file, def[3], def[5]);
      store.state.profile[def[2]] = dataUrl;
      store.save('photo');
      closeSheet(true);
      toast(def[1] + ' 사진을 저장했어요 (기기에만 저장)');
    } catch (err) {
      console.error('[rakhome] photo error', err);
      toast('사진을 처리하지 못했어요 — 다른 이미지로 시도해 주세요');
    }
  });
}

// ── 전역 액션 ───────────────────────────────
const GLOBAL_ACTIONS = {
  'photo-open': (ds) => openPhotoSheet(ds.kind || 'cover'),
  'theme-cycle': () => cycleTheme(),
  'accent-toggle': () => toggleAccent(),
  'open-settings': () => Extra.openSettingsSheet(ctx),
  'open-drawer': () => Extra.openDrawerSheet(ctx),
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
let uiStarted = false;
function startUI() {
  if (uiStarted) return;
  uiStarted = true;
  renderTopbar();
  renderView();
  store.subscribe(() => { renderTopbar(); renderView(); });
}
async function boot() {
  store.init();
  applyTheme();
  document.getElementById('app').innerHTML = `
    <header class="topbar" id="topbar"></header>
    <main class="app-main"><section class="view" id="view"></section></main>
    <button class="fab" type="button" data-act="open-scan" aria-label="사진으로 추가" title="사진으로 추가">📷</button>
    <nav class="bottomnav" aria-label="하단 탭"><div class="bottomnav-inner">${TABS.map(t => `<button class="nav-btn" type="button" data-tab="${t.id}"><span class="nav-ico" aria-hidden="true">${t.icon}</span><span>${t.label}</span></button>`).join('')}</div></nav>`;
  // PIN 잠금 설정 시에는 화면 내용을 먼저 그리지 않고, 잠금 해제 후에만 렌더한다.
  const locked = showLockIfNeeded(startUI);
  if (!locked) startUI();

  try {
    const res = await fetch('./data/macro_ko.json', { cache: 'no-cache' });
    if (res.ok) { const j = await res.json(); setRuntimeMacro(j); if (uiStarted && currentTab === 'assets') renderView(); }
  } catch (e) { /* 오프라인 등 — 무시 */ }
  await loadBundledBenefits();
  if (uiStarted && currentTab === 'home') renderView();

  if ('serviceWorker' in navigator) {
    try { navigator.serviceWorker.register('./sw.js'); } catch (e) { console.warn('SW register failed', e); }
  }

  window.__rakhome = {
    version: APP_VERSION, store, tab: currentTab, applyTheme, refreshThemeFromSettings,
    getState: () => store.state,
  };
}
boot().catch(e => { console.error('[rakhome] boot failed', e); });
