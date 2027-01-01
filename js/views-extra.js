// 보조 서랍(집 관리 수첩·경조사·혜택·계절·만기·합의 보드·진료 메모·목표) · 설정 · 혜택 매칭 · 경제지표 · PIN
import {
  esc, fmtWon, fmtMan, todayKST, currentMonthKST, prettyDate, ddayInfo, ddayChip, uid, textOrNull, numOrNull,
  sha256Hex, downloadText, readFileText, processImageSquare, processImageCover, isLikelyImageFile, photoErrorMessage, dateInputHTML, APP_VERSION, memberName, memberInitial, fmtKoDate,
  CAL_THEME_META, normalizeCalTheme,
} from './util.js';
import { computeAllocation, getFixedSummary, applyAllocation, getMacro, getLatestMacro, hasManualMacro, regimeOf, REGIME_LABEL, STAGE_LABEL, WORK_LABEL, HOUSING_LABEL } from './engine.js';
import { openSheet, closeSheet, toast, confirmSheet, resetSheetHistory } from './ui.js';
import { STORAGE_KEY } from './store.js';
import { loadBundledBenefits, getBenefitsData, matchBenefits, estimateBracket, medianIncome, STATUS_LABEL, STATUS_TONE, stageFromProfile } from './benefits.js';
import * as Supa from '../lib/supabase-adapter.js';
import { buildWidgetSnapshot } from './widgets.js';
import { iconSvg } from './icons.js';
import { NOTIFY_PREF_META, notifyPrefs, notifyPlatform, notifyPermissionStatus, notifyStatusText, requestNotifyPermission, sendTestNotification, syncReminders, installNotifyHook } from './notify.js';

function store() { return window.__rakhome.store; }
function rerender() { try { window.__rakhome.store.emit('rerender'); } catch (e) {} }

// v1.2.9 — JSON 불러오기 모드 1줄 안내(드롭다운 아래에서 즉시 바뀜). 기본값은 비파괴 '빈 칸만 채우기'.
export const IMPORT_MODE_HINTS = {
  merge: '이미 있는 일정·내역은 그대로 두고 빈 항목만 채워요.',
  replace: '담당·날짜·연속 일정까지 파일 내용으로 완전히 바꿔요.',
};
export function importModeHint(mode) { return IMPORT_MODE_HINTS[mode === 'replace' ? 'replace' : 'merge']; }

// ── 보조 서랍 (v1.2.26: 자주 쓰는 것 3칸 + 한 줄 8행 · 탭 구조 불변) ───────────────────────────────
//  B안 + 클로드 수정: 12타일 → 3 고정 칸 + 그룹별 한 줄 목록(8행).
//  집 수첩·연락처와 진료·복약은 성격이 달라 합치지 않고 같은 화면의 탭으로 둔다(이름은 분리 유지).
//  받을 혜택+체크리스트 · 만기·해지일+계절 점검 · 공동 목표+큰 구매·결정도 같은 화면 탭으로 묶어 진입을 줄인다.
export const DRAWER_PIN_FEATURES = [
  ['benefits', 'gift', '받을 혜택', 'open-benefits'],
  ['notes', 'notebook', '집 수첩', 'drawer-notes'],
  ['clinic', 'clinic', '진료·복약', 'drawer-clinic'],
  ['reminders', 'hourglass', '만기·해지일', 'drawer-reminders'],
  ['season', 'leaf', '계절 점검', 'drawer-season'],
  ['goals', 'target', '공동 목표', 'drawer-goals'],
  ['gifts', 'ribbon', '경조사·선물', 'drawer-gifts'],
  ['decisions', 'handshake', '큰 구매·결정', 'drawer-decisions'],
  ['checklist', 'checklist', '혜택 체크리스트', 'drawer-benefitlist'],
  // v1.2.33 (사용자 지시): '홈 위젯 미리보기'(widgets) · '육아수첩'(baby) 메뉴는 더보기에서 없앤다 — 육아는 「기록 › 육아」로 일원화
];
const DRAWER_PIN_BY_ID = Object.fromEntries(DRAWER_PIN_FEATURES.map(x => [x[0], x]));
// v1.2.30: 기록장은 하단 「기록」 탭으로 — 자주 쓰는 것 기본값과 목록에서 기록장을 뺀다(기존 저장값 drawer_pinned 의 'records' 는 자동으로 걸러짐)
export const DRAWER_PIN_DEFAULT = ['benefits', 'notes', 'reminders'];
export function drawerPinnedIds(s) {
  const raw = s && s.settings && Array.isArray(s.settings.drawer_pinned) ? s.settings.drawer_pinned : [];
  const out = raw.filter(id => DRAWER_PIN_BY_ID[id]);
  for (const id of DRAWER_PIN_DEFAULT) if (out.length < 3 && !out.includes(id)) out.push(id);
  return out.slice(0, 3).map(id => DRAWER_PIN_BY_ID[id]);
}
function drawerHTML(s) {
  const pinned = drawerPinnedIds(s);
  const rows = [
    ['돈·기한', [
      ['open-benefits', 'gift', '받을 혜택 · 체크리스트', `맞는 정책 찾기 · 신청 ${s.reminders.filter(r => r.kind === 'benefit' && !r.done).length}건`],
      ['drawer-reminders', 'hourglass', '만기·해지일 · 계절 점검', `${s.reminders.filter(r => r.kind !== 'benefit' && r.kind !== 'season' && !r.done).length}건 예정 · ${s.reminders.filter(r => r.kind === 'season').length}개 항목`],
      ['drawer-gifts', 'ribbon', '경조사·선물', `${s.gifts.length}건`],
      ['drawer-goals', 'target', '공동 목표 · 큰 구매 결정', `${s.goals.length}개 목표 · ${s.decisions.length}건`],
    ]],
    ['집·가족', [
      ['drawer-notes', 'notebook', '집 수첩 · 진료·복약', `${s.notes.filter(n => n.category !== 'clinic').length}개 메모 · 진료 ${s.notes.filter(n => n.category === 'clinic').length}개`],
      // v1.2.33: 「홈 위젯 미리보기」·「육아수첩」 줄 제거 — 더보기 › 집·가족에는 집 수첩만 남는다
    ]],
  ];
  return `<div class="drawer-stack">
    <button type="button" class="drawer-search" data-act="open-search" aria-label="기능 찾기">${iconSvg('search', 16)}<span>기능 찾기 — 기록장·관리비·영양제…</span></button>
    <div class="drawer-group-title drawer-pin-head"><span>자주 쓰는 것 <span class="drawer-pin-hint">길게 눌러 바꾸기</span></span></div>
    <div class="drawer-pinned" role="group" aria-label="자주 쓰는 것">${pinned.map((p, i) => `<button type="button" class="drawer-pin" data-act="${p[3]}" data-pin-slot="${i}" aria-label="${esc(p[2])} · 길게 눌러 자주 쓰는 기능 바꾸기"><span class="drawer-pin-ico" aria-hidden="true">${iconSvg(p[1], 18)}</span><span class="drawer-pin-title">${esc(p[2])}</span></button>`).join('')}</div>
    ${rows.map(([gname, items]) => `<div class="drawer-group-title">${esc(gname)}</div><div class="drawer-rows">${items.map(([act, icon, title, sub]) => `<button type="button" class="drawer-row drawer-item" data-act="${act}">
      <span class="summary-ico" aria-hidden="true">${iconSvg(icon, 16)}</span>
      <span class="grow"><span class="bold drawer-title">${esc(title)}</span>${sub ? `<span class="tiny muted drawer-sub">${esc(sub)}</span>` : ''}</span>
      <span class="summary-arrow" aria-hidden="true">›</span>
    </button>`).join('')}</div>`).join('')}</div>`;
}

let drawerPinLong = 0;      // 길게 누르기 타이머
let drawerPinFiredAt = 0;  // 길게 누르기 직후 따라오는 click 차단(시간 제한)
function openPinChooser(slot) {
  const cur = drawerPinnedIds(store().state);
  const html = `<div class="stack">
    <div class="tiny muted">‘${esc(cur[slot] ? cur[slot][2] : '')}’ 칸에 넣을 기능을 골라요.</div>
    <div class="drawer-rows">${DRAWER_PIN_FEATURES.map(([id, icon, title]) => `<button type="button" class="drawer-row drawer-item" data-pin-pick="${esc(id)}" data-pin-slot="${slot}">
      <span class="summary-ico" aria-hidden="true">${iconSvg(icon, 16)}</span><span class="grow"><span class="bold drawer-title">${esc(title)}</span></span>${cur.some(p => p[0] === id) ? '<span class="badge tone-accent">고정됨</span>' : ''}
    </button>`).join('')}</div>
  </div>`;
  openSheet({
    title: '자주 쓰는 것 바꾸기', html, wide: true, nested: true, id: 'drawer-pin-sheet',
    onMount(sheet) {
      sheet.addEventListener('click', (e) => {
        const b = e.target.closest('[data-pin-pick]');
        if (!b) return;
        const id = b.dataset.pinPick; const st = store(); const slotIdx = Number(b.dataset.pinSlot) || 0;
        let ids = drawerPinnedIds(st.state).map(p => p[0]);
        const exist = ids.indexOf(id);
        if (exist >= 0) { const tmp = ids[slotIdx]; ids[slotIdx] = id; ids[exist] = tmp; } // 이미 고정된 것은 자리 교환
        else ids[slotIdx] = id;
        st.state.settings.drawer_pinned = ids.slice(0, 3);
        st.save('drawer-pinned');
        closeSheet(); // 바꾸기 시트만 닫고 더보기 유지
        const body = document.querySelector('#drawer-sheet .sheet-body');
        if (body) body.innerHTML = drawerHTML(store().state);
        const picked = DRAWER_PIN_BY_ID[id];
        toast('자주 쓰는 것에 ' + (picked ? picked[2] : '') + ' 고정했어요');
      });
    },
  });
}

export function openDrawerSheet(ctx) {
  resetSheetHistory(); // 더보기(≡)는 최상위 진입 — 이전 시트 '뒤로' 기록을 물려받지 않는다
  openSheet({
    title: '더보기', html: '', wide: true, id: 'drawer-sheet',
    onMount(sheet) {
      const body = sheet.querySelector('.sheet-body');
      body.innerHTML = drawerHTML(store().state);
      // 길게 누르기(550ms) → 자주 쓰는 것 자리 교체
      sheet.addEventListener('pointerdown', (e) => {
        const pin = e.target.closest && e.target.closest('.drawer-pin');
        if (!pin) return;
        clearTimeout(drawerPinLong);
        const slot = Number(pin.dataset.pinSlot) || 0;
        drawerPinLong = setTimeout(() => { drawerPinFiredAt = Date.now(); try { openPinChooser(slot); } catch (err) { console.error('[rakhome] pin chooser', err); } }, 550);
      });
      const cancel = () => { clearTimeout(drawerPinLong); drawerPinLong = 0; };
      sheet.addEventListener('pointerup', cancel); sheet.addEventListener('pointercancel', cancel);
      sheet.addEventListener('pointerleave', cancel, true);
      sheet.addEventListener('contextmenu', (e) => { if (e.target.closest && e.target.closest('.drawer-pin')) e.preventDefault(); });
      sheet.addEventListener('click', (e) => {
        if (drawerPinFiredAt && Date.now() - drawerPinFiredAt < 700) { drawerPinFiredAt = 0; e.preventDefault(); e.stopImmediatePropagation(); }
      }, true);
    },
  });
}

// ── 같은 화면 탭(쌍으로 묶은 보조 서랍) — 받을 혜택·체크리스트 / 만기·계절 / 목표·결정 / 집 수첩·진료 ──
function pairTabsHTML(activeId) {
  const tabs = [
    ['benefits', '받을 혜택'], ['benefit-list', '혜택 체크리스트'],
    ['reminders', '만기·해지일'], ['season', '계절 점검'],
    ['goals', '공동 목표'], ['decisions', '큰 구매·결정'],
    ['notes', '집 수첩·연락처'], ['clinic', '진료·복약'],
  ];
  const groups = [['benefits', 'benefit-list'], ['reminders', 'season'], ['goals', 'decisions'], ['notes', 'clinic']];
  const grp = groups.find(g => g.includes(activeId)) || [];
  if (!grp.length) return '';
  return `<div class="seg pair-seg" role="tablist" aria-label="같은 화면 탭">${grp.map(id => { const label = tabs.find(t => t[0] === id)[1]; return `<button type="button" role="tab" aria-selected="${id === activeId ? 'true' : 'false'}" class="${id === activeId ? 'active' : ''}" data-pair="pair-${id}">${esc(label)}</button>`; }).join('')}</div>`;
}
const PAIR_ACTIONS = {
  'pair-benefits': () => openBenefitsSheet(store().state, window.__rakhome && window.__rakhome.ctx),
  'pair-benefit-list': () => openRemindersSheet('benefit'),
  'pair-reminders': () => openRemindersSheet('admin'),
  'pair-season': () => openRemindersSheet('season'),
  'pair-goals': () => openGoalsSheet(),
  'pair-decisions': () => openDecisionsSheet(),
  'pair-notes': () => openNotesSheet('home'),
  'pair-clinic': () => openNotesSheet('clinic'),
};
if (typeof document !== 'undefined') {
  document.addEventListener('click', (e) => {
    const b = e.target && e.target.closest ? e.target.closest('[data-pair]') : null;
    if (!b) return;
    e.preventDefault(); e.stopPropagation();
    const fn = PAIR_ACTIONS[b.dataset.pair];
    if (fn) { try { fn(); } catch (err) { console.error('[rakhome] pair tab', err); } }
  }, true);
}

// ── 🔍 기능 찾기 (v1.2.12) — 정적 동작 인덱스: 데이터 검색이 아니라 화면·시트로 바로 가는 목록 ──────────
function searchNorm(v) { return String(v || '').toLowerCase().replace(/[\s·・.\-()]/g, ''); }
function searchGoTab(ctx, tab, patch, after) {
  const st = store();
  if (patch) { Object.assign(st.state.settings, patch); st.save('search-go'); }
  if (ctx && typeof ctx.switchTab === 'function') ctx.switchTab(tab);
  if (after) setTimeout(after, 90);
}
function searchScroll(sel, openDetails = false) {
  const el = document.querySelector(sel);
  if (!el) return;
  if (openDetails && 'open' in el) el.open = true;
  try { el.scrollIntoView({ block: 'start' }); } catch (e) {}
}

const SEARCH_INDEX = [
  // 하단 4탭 (v1.2.16: 냉장고 탭 제거)
  { id: 'tab-home', name: '홈', path: '하단 탭', icon: 'home', kw: ['홈', '대시보드', '생활비', '남은 생활비', '예산'], run: (ctx) => searchGoTab(ctx, 'home') },
  { id: 'tab-calendar', name: '달력', path: '하단 탭', icon: 'calendar', kw: ['달력', '캘린더', '일정', '월간'], run: (ctx) => searchGoTab(ctx, 'calendar') },
  { id: 'tab-assets', name: '자산', path: '하단 탭', icon: 'wallet', kw: ['자산', '돈', '재산', '급여', '월급', '예산'], run: (ctx) => searchGoTab(ctx, 'assets') },
  { id: 'tab-care', name: '케어', path: '하단 탭', icon: 'broom', kw: ['케어', '집안일', '관리'], run: (ctx) => searchGoTab(ctx, 'care') },
  // 추가·입력
  { id: 'tx-add', name: '지출·수입 추가', path: '달력 › 가계부', icon: 'payment', kw: ['지출', '수입', '가계부', '쓰기', '기록', '영수증', '결제', '추가'], run: (ctx) => { if (ctx && ctx.openTxSheet) ctx.openTxSheet({ date: todayKST() }); } },
  { id: 'event-add', name: '일정 추가', path: '달력 › 일정', icon: 'event', kw: ['일정', '약속', '캘린더', '기념일', '추가'], run: (ctx) => { if (ctx && ctx.openEventSheet) ctx.openEventSheet({ date: todayKST() }); } },
  { id: 'scan', name: '사진으로 추가 (OCR)', path: '＋ 추가', icon: 'camera', kw: ['사진', '스캔', '영수증', 'ocr', '라벨', '캡처', '사진으로 추가', '명세서', '급여명세서', '월급명세서'], run: (ctx) => { if (ctx && ctx.openScanModal) ctx.openScanModal(null); } },
  // 달력·가계부
  { id: 'bill-analysis', name: '관리비 분석', path: '달력 › 관리비', icon: 'chart', kw: ['관리비', '아파트', '납부', '분석'], run: (ctx) => searchGoTab(ctx, 'calendar', null, () => { import('./tabs-calendar.js').then(m => m.openBillAnalysisSheet()); }) },
  { id: 'bill-scan', name: '관리비 스캔', path: '달력 › 관리비', icon: 'payment', kw: ['관리비', '아파트아이', '스캔', '캡처', '청구서'], run: (ctx) => { if (ctx && ctx.openScanModal) ctx.openScanModal('bill'); } },
  { id: 'cal-stats', name: '월 통계', path: '달력 › 통계', icon: 'chart', kw: ['통계', '결산', '분류별', '지출 통계', '카테고리'], run: (ctx) => searchGoTab(ctx, 'calendar', null, () => { import('./tabs-calendar.js').then(m => m.openStatsSheet()); }) },
  { id: 'categories', name: '분류 관리', path: '달력 › 통계 › 분류', icon: 'checklist', kw: ['분류', '카테고리', '항목', '관리'], run: () => { import('./tabs-calendar.js').then(m => m.openCategoryManagerSheet(store().state)); } },
  // 더보기 — 돈·기한
  { id: 'benefits', name: '받을 혜택', path: '더보기 › 돈·기한', icon: 'gift', kw: ['혜택', '정책', '지원금', '보조금', '복지', '매칭'], run: (ctx) => openBenefitsSheet(store().state, ctx) },
  { id: 'benefit-list', name: '혜택 체크리스트', path: '더보기 › 돈·기한', icon: 'checklist', kw: ['혜택', '체크리스트', '신청'], run: () => openRemindersSheet('benefit') },
  { id: 'reminders', name: '만기·해지일', path: '더보기 › 돈·기한', icon: 'hourglass', kw: ['만기', '해지', '해지일', '갱신', '리마인더', '행정', '디데이', 'dday'], run: () => openRemindersSheet('admin') },
  { id: 'gifts', name: '경조사·선물', path: '더보기 › 돈·기한', icon: 'ribbon', kw: ['경조사', '선물', '축의금', '부조', '조의금', '기록장'], run: () => openGiftsSheet() },
  { id: 'goals', name: '공동 목표', path: '더보기 › 돈·기한', icon: 'target', kw: ['목표', '저축', '기념일', '적금'], run: () => openGoalsSheet() },
  { id: 'budget', name: '예산·예비비 수정', path: '자산 › 이번 달', icon: 'wallet', kw: ['예산', '예산 수정', '예비비', '생활비', '관리비', '의료비 예비비', '이사 예비비', '4분할'], run: () => { import('./tabs-assets.js').then(m => m.openBudgetEditSheet(store().state)); } },
  // 더보기 — 집·건강
  { id: 'notes', name: '집 수첩·연락처', path: '더보기 › 집·가족', icon: 'notebook', kw: ['집 수첩', '수첩', '연락처', '비상', '보일러', '메모', '도어락'], run: () => openNotesSheet('home') },
  { id: 'clinic', name: '진료·복약', path: '더보기 › 집·가족', icon: 'clinic', kw: ['진료', '병원', '복약', '약', '처방', '메모'], run: () => openNotesSheet('clinic') },
  { id: 'season', name: '계절 점검', path: '더보기 › 돈·기한', icon: 'leaf', kw: ['계절', '점검', '체크리스트', '여름', '겨울', '장마'], run: () => openRemindersSheet('season') },
  { id: 'decisions', name: '큰 구매·결정', path: '더보기 › 돈·기한', icon: 'handshake', kw: ['함께 살 것', '살 것', '정하기', '결정', '구매', '살까', '큰'], run: () => openDecisionsSheet() },
  // 더보기 — 집·가족 그룹
  { id: 'records', name: '기록장', path: '하단 탭 › 기록', icon: 'book-open', kw: ['기록장', '문화', '게임', '영화', '드라마', '책', '공연', '뮤지컬', '일기', '별점', '다이어리', '리뷰'], run: (ctx) => { if (ctx && ctx.switchTab) ctx.switchTab('records'); else import('./records.js').then(m => m.openRecordsSheet(ctx)); } },
  // v1.2.33: 육아수첩 메뉴 제거 → 기능 찾기는 「기록 › 육아」의 육아일기·육아 가이드로 연결
  { id: 'baby-diary', name: '육아일기', path: '기록 › 육아', icon: 'bottle', kw: ['육아', '육아일기', '아기', '성장', '접종', '임신', '출산', '태교', '준비', '육아수첩'], run: (ctx) => { import('./records.js').then(m => m.openRecordsBaby(ctx, 'diary')); } },
  { id: 'baby-guide', name: '육아 가이드', path: '기록 › 육아', icon: 'bottle', kw: ['육아', '가이드', '임신', '신생아', '영아', '예방접종', '영유아 검진', '수면', '이유식', '출산'], run: (ctx) => { import('./records.js').then(m => m.openRecordsBaby(ctx, 'guide')); } },
  // 설정
  { id: 'settings', name: '설정', path: '상단 ⚙', icon: 'settings', kw: ['설정', '테마', '다크', '다크모드', '색', '잠금', '비번', '비밀번호', 'pin', '알림', '초기화', 'supabase'], run: (ctx) => openSettingsSheet(ctx) },
  { id: 'backup', name: '백업·불러오기', path: '설정 › 백업', icon: 'box', kw: ['백업', '내보내기', '불러오기', '가져오기', '복원', 'json', '이전'], run: (ctx) => { openSettingsSheet(ctx); setTimeout(() => searchScroll('#set-backup-card'), 120); } },
  { id: 'macro', name: '금리·물가', path: '설정 › 금리·물가', icon: 'chart', kw: ['금리', '물가', '환율', '기준금리', '예금', '소비자물가', '달러'], run: () => openMacroSheet() },
  // 케어
  { id: 'appliance', name: '가전', path: '케어 › 가전', icon: 'broom', kw: ['가전', '로봇청소기', '청소기', '필터', '모델', '렌탈', '에어컨'], run: (ctx) => searchGoTab(ctx, 'care', { care_filter: 'appliance' }) },
  { id: 'fabric', name: '세탁', path: '케어 › 세탁', icon: 'box', kw: ['세탁', '침구', '수건', '빨래'], run: (ctx) => searchGoTab(ctx, 'care', { care_filter: 'fabric' }) },
  { id: 'clean', name: '청소', path: '케어 › 청소', icon: 'broom', kw: ['청소', '분리수거', '욕실', '화장실'], run: (ctx) => searchGoTab(ctx, 'care', { care_filter: 'clean' }) },
  { id: 'shopping', name: '장보기', path: '케어 › 장보기', icon: 'cart', kw: ['장보기', '쇼핑', '마트', '장바구니', '구매'], run: (ctx) => searchGoTab(ctx, 'care', { care_filter: 'shopping' }) },
  { id: 'health', name: '건강검진', path: '케어 › 건강', icon: 'clinic', kw: ['건강검진', '검진', '건강', '결과지', '검진결과'], run: (ctx) => searchGoTab(ctx, 'care', { care_filter: 'health' }) },
  { id: 'supplements', name: '영양제', path: '케어 › 건강', icon: 'bottle', kw: ['영양제', '비타민', '엽산', '유산균', '오메가', '철분'], run: (ctx) => searchGoTab(ctx, 'care', { care_filter: 'health' }, () => searchScroll('#supp-card', true)) },
  { id: 'cycle', name: '생리·주기', path: '케어 › 생리', icon: 'leaf', kw: ['생리', '생리주기', '생리 주기', '배란', '가임기', '피임약', '관계일', '주기'], run: (ctx) => searchGoTab(ctx, 'care', { care_filter: 'cycle' }) },
  // 자산
  { id: 'stock', name: '주식·투자', path: '자산 › 이번 달 › 주식', icon: 'chart', kw: ['주식', '투자', 'isa', 'cma', '잔고', '수익률', '나무증권'], run: (ctx) => searchGoTab(ctx, 'assets', { assets_segment: 'month' }, () => searchScroll('#stock-card', true)) },
  { id: 'fixed', name: '고정지출·구독', path: '자산 › 고정지출', icon: 'wallet', kw: ['고정', '고정지출', '구독', '정기결제', '자동이체'], run: (ctx) => searchGoTab(ctx, 'assets', { assets_segment: 'fixed' }) },
  { id: 'timeline', name: '만기 타임라인', path: '자산 › 만기·해지', icon: 'hourglass', kw: ['만기', '갱신', '타임라인', '해지', '재계약'], run: (ctx) => searchGoTab(ctx, 'assets', { assets_segment: 'timeline' }) },
  // v1.2.22: 로봇 청소 루틴 항목 제거
];
const SEARCH_BY_ID = Object.fromEntries(SEARCH_INDEX.map(x => [x.id, x]));
const SEARCH_QUICK = ['budget', 'reminders', 'supplements', 'bill-analysis', 'gifts'];

function searchScore(it, q) {
  const name = searchNorm(it.name);
  if (name === q) return 1;
  if (name.startsWith(q)) return 2;
  if (name.includes(q)) return 3;
  const kws = (it.kw || []).map(searchNorm);
  if (kws.includes(q)) return 4;
  if (kws.some(k => k.startsWith(q))) return 5;
  if (kws.some(k => k.includes(q))) return 6;
  if (kws.some(k => k.length >= 2 && q.includes(k))) return 6;
  if (searchNorm(it.path).includes(q)) return 7;
  return 0;
}

function searchResultRow(it) {
  return `<button type="button" class="card tight drawer-item search-row" data-search-id="${esc(it.id)}">
    <span class="summary-ico" aria-hidden="true">${iconSvg(it.icon || 'dot', 16)}</span>
    <span class="grow"><span class="bold drawer-title">${esc(it.name)}</span><span class="tiny muted drawer-sub">${esc(it.path)}</span></span>
    <span class="summary-arrow" aria-hidden="true">›</span>
  </button>`;
}

function searchResultsHTML(query) {
  const q = searchNorm(query);
  if (!q) {
    return `<div class="drawer-group-title">자주 찾는 기능</div>
      <div class="drawer-grid">${SEARCH_QUICK.map(id => SEARCH_BY_ID[id]).filter(Boolean).map(searchResultRow).join('')}</div>
      <div class="tiny muted mt8">기능 이름이나 동의어로 찾아요 — 예: 관리비 · 영양제 · 백업 · 생리</div>`;
  }
  const hits = SEARCH_INDEX.map(it => ({ it, s: searchScore(it, q) })).filter(x => x.s > 0)
    .sort((a, b) => a.s - b.s || a.it.name.localeCompare(b.it.name, 'ko'));
  if (!hits.length) return '<div class="empty">찾는 기능이 없어요 — 다른 말로 검색해 보세요</div>';
  return `<div class="tiny muted" style="margin:0 2px 4px">${hits.length}개 — 눌러서 바로 가기</div>
    <div class="drawer-grid">${hits.map(x => searchResultRow(x.it)).join('')}</div>`;
}

export function openSearchSheet(ctx) {
  const html = `<div class="stack">
    <div class="field"><input class="input" id="rk-search-input" type="search" inputmode="search" autocomplete="off" enterkeyhint="search" aria-label="기능 찾기" placeholder="기능 이름·동의어 (예: 관리비 · 영양제 · 백업)"></div>
    <div id="rk-search-results"></div>
  </div>`;
  openSheet({
    title: '🔍 기능 찾기', html, wide: true, id: 'rk-search-sheet',
    onMount(sheet) {
      const input = sheet.querySelector('#rk-search-input');
      const box = sheet.querySelector('#rk-search-results');
      // 한글 조합 중에는 입력칸을 다시 그리지 않고 결과 목록만 갱신한다
      const paint = () => { box.innerHTML = searchResultsHTML(input.value); };
      sheet.addEventListener('input', (e) => { if (e.target === input) paint(); });
      sheet.addEventListener('click', (e) => {
        const row = e.target.closest('[data-search-id]');
        if (row) {
          const it = SEARCH_BY_ID[row.dataset.searchId];
          if (it) { try { it.run(ctx); } catch (err) { console.error('[rakhome] search run', err); toast('화면을 여는 중 문제가 생겼어요'); } }
          return;
        }
        const q = e.target.closest('[data-search-q]');
        if (q) { input.value = q.dataset.searchQ; paint(); input.focus(); }
      });
      paint();
    },
  });
}

// ── 혜택 매칭 ───────────────────────────────
let benefitNoneOpen = false;
let benefitViewMode = false;

export async function openBenefitsSheet(state, ctx) {
  await loadBundledBenefits();
  let noneOpen = false;
  let condOpen = false, moreOpen = false, basisOpen = false;
  const paint = (sheet) => {
    if (!sheet || !sheet.isConnected) return;
    const st = store().state;
    const data = getBenefitsData(st);
    const bp = st.benefit_profile;
    const m = matchBenefits(data, st, bp);
    const est = m.bracket;
    const isHoliday = st.profile.work_status_me !== 'normal' || st.profile.work_status_wife !== 'normal';
    const list = m.results.filter(r => noneOpen || r.status !== 'none');
    const regionOpts = (data.regions || ['전국']).map(r => `<option value="${esc(r)}"${bp.region === r ? ' selected' : ''}>${esc(r)}</option>`).join('');
    const bracketAuto = bp.bracket_pct == null;
    const incomeType = bp.income_net != null ? 'net' : (bp.income_gross != null ? 'gross' : 'net');
    const incomeVal = incomeType === 'net' ? bp.income_net : bp.income_gross;
    const med = medianIncome(data, st, Number(bp.households || 2));
    const stage = stageFromProfile(st.profile);
    const condSummary = `${Number(bp.households || 2)}인 · ${(bp.region || '지역 미선택').split(' ').pop()} · ${stage.label}`;
    const html = `<div class="stack">
      ${pairTabsHTML('benefits')}
      <div class="row between wrap">
        <div><span class="badge tone-accent">자료 기준일: ${esc(fmtKoDate(data.updated_at) || data.updated_at || '미확인')}</span> ${st.settings.benefits_override ? '<span class="badge tone-ok">최신 자료</span>' : '<span class="badge tone-muted">기본 자료</span>'}</div>
        <div class="row" style="gap:6px">
          <button class="btn ghost sq" type="button" data-bn="guide">❓ 조회하는 법</button>
          <button class="btn soft sq" type="button" data-bn="load-json">최신 자료 불러오기</button>
          <input type="file" id="bn-json-file" accept=".json,application/json" class="hidden">
        </div>
      </div>
      <div class="card tight">
        <details class="basis-details" id="bn-cond-details" ${condOpen ? 'open' : ''}>
          <summary class="basis-summary"><span class="small bold">내 조건</span><span class="basis-line tiny muted">${esc(condSummary)}</span><span class="basis-more">수정</span></summary>
          <div class="form-grid mt8">
            <div class="field"><label for="bn-households">식구</label><select class="input" id="bn-households">${[1, 2, 3, 4, 5, 6].map(n => `<option value="${n}"${Number(bp.households) === n ? ' selected' : ''}>${n}인</option>`).join('')}</select></div>
            <div class="field"><label for="bn-region">지역</label><select class="input" id="bn-region"><option value="">지역 선택</option>${regionOpts}</select></div>
            <div class="field"><label for="bn-stage">가족 단계</label><select class="input" id="bn-stage">${[['none', '자녀 계획 없음'], ['preparing', '난임·임신 준비'], ['pregnant', '임신 중'], ['parenting', '출산·육아']].map(([v, l]) => `<option value="${v}"${st.profile.child_stage === v ? ' selected' : ''}>${l}</option>`).join('')}</select></div>
            <div class="field"><label for="bn-income">월 소득</label><div class="input-wrap"><input class="input" id="bn-income" inputmode="numeric" data-money value="${incomeVal != null ? Number(incomeVal).toLocaleString('ko-KR') : ''}" placeholder="비워 둠"><span class="suffix">원</span></div></div>
          </div>
          <details class="basis-details mt8" id="bn-more-details" ${moreOpen ? 'open' : ''}>
            <summary class="basis-summary"><span class="tiny muted">상세 조건 (중위소득·소득 기준·건보료)</span><span class="basis-more">열기</span></summary>
            <div class="form-grid mt8">
              <div class="field"><label for="bn-bracket">중위소득</label><select class="input" id="bn-bracket">
                <option value=""${bracketAuto ? ' selected' : ''}>자동</option>
                ${[60, 100, 120, 150, 180, 200].map(p => `<option value="${p}"${bp.bracket_pct != null && Number(bp.bracket_pct) === p ? ' selected' : ''}>약 ${p}% 이하</option>`).join('')}
                <option value="999"${bp.bracket_pct != null && Number(bp.bracket_pct) >= 999 ? ' selected' : ''}>200% 초과</option>
              </select></div>
              <div class="field"><label for="bn-income-type">소득 기준</label><select class="input" id="bn-income-type"><option value="net"${incomeType === 'net' ? ' selected' : ''}>세후(실수령)</option><option value="gross"${incomeType === 'gross' ? ' selected' : ''}>세전</option></select></div>
              <div class="field"><label for="bn-nhis-type">건보료 유형</label><select class="input" id="bn-nhis-type"><option value="">선택 안 함</option><option value="work"${bp.nhis_type === 'work' ? ' selected' : ''}>직장가입자</option><option value="region"${bp.nhis_type === 'region' ? ' selected' : ''}>지역가입자</option></select></div>
              <div class="field"><label for="bn-nhis">건보료</label><div class="input-wrap"><input class="input" id="bn-nhis" inputmode="numeric" value="${bp.nhis_premium != null ? Number(bp.nhis_premium).toLocaleString('ko-KR') : ''}" placeholder="월 금액"><span class="suffix">원</span></div></div>
            </div>
          </details>
        </details>
        <div class="card soft tight mt8">
          <div class="row between wrap" style="gap:4px"><div class="small bold grow">자동 추정: ${esc(est.label)}</div>${est.tableConfirmed ? '' : '<span class="check-need" style="flex:none">기준표 확인 필요</span>'}</div>
          <details class="basis-details mt4" id="bn-basis-details" ${basisOpen ? 'open' : ''}>
            <summary class="basis-summary"><span class="basis-more">기준 안내</span></summary>
            ${est.source === 'estimated' ? `<div class="tiny muted mt4">${Number(bp.households || 2)}인 기준 중위소득 100% = ${esc(fmtWon(est.median))}${est.usingNet ? ' (세후 실수령 기준)' : ' (세전 기준)'}</div>` : ''}
            ${!est.tableConfirmed ? `<div class="row wrap mt4" style="gap:6px"><span class="tiny muted">${esc(est.medianNote || '')}</span>${Number(bp.households || 2) === 2 ? `<span class="row" style="gap:4px"><input class="input" id="bn-median" inputmode="numeric" style="min-height:40px;width:130px;font-size:14px" value="${med.value != null ? Number(med.value).toLocaleString('ko-KR') : ''}" aria-label="2인 기준 중위소득 100% 수정"><button class="btn ghost sq" type="button" data-bn="save-median">기준값 수정</button></span>` : ''}</div>` : `<div class="tiny muted mt4">${esc(est.medianSource || '')}</div>`}
          </details>
        </div>
        ${isHoliday ? '<div class="check-need mt8">휴직 중에는 실수령액과 건강보험료 부과 기준(보수월액)이 다를 수 있어요 — 최종 신청 전 실제 건강보험료 본인부담금 확인 권장</div>' : ''}
        <div class="row wrap mt8" style="gap:6px">
          <button class="btn primary sq" type="button" data-bn="match">이 조건으로 다시 찾기</button>
          <span class="small muted">해당 가능 <b>${m.counts.eligible}</b> · 확인 필요 <b>${m.counts.check}</b> · 해당 없음 <b>${m.counts.none}</b></span>
        </div>
      </div>
      <div class="stack" id="bn-results">
        ${list.map(r => `<button type="button" class="card item-card" style="display:block;width:100%;text-align:left" data-bn-detail="${esc(r.item.id)}">
          <div class="item-head"><div class="grow"><div class="item-title">${esc(r.item.title)}</div>
            <div class="item-line"><span class="badge tone-muted">${esc(r.item.level)}</span><span class="badge tone-muted">${esc(r.item.region)}</span><span class="badge tone-accent">${esc(r.item.category)}</span></div></div>
            <span class="badge tone-${STATUS_TONE[r.status]}">${STATUS_LABEL[r.status]}</span></div>
          <div class="item-sub mt4">${esc(r.item.summary)}</div>
          ${r.reasons.length ? `<div class="tiny muted mt4">${esc(r.reasons[0])}</div>` : ''}
        </button>`).join('')}
        ${!list.length ? '<div class="empty">조건에 맞는 혜택이 없어요 — 지역·소득을 입력해 보세요</div>' : ''}
        ${m.counts.none > 0 ? `<button class="btn ghost block" type="button" data-bn="toggle-none">${noneOpen ? '해당 없음 접기' : `해당 없음 ${m.counts.none}건 보기`}</button>` : ''}
      </div>
      <div class="tiny muted">※ 금액·조건은 해·지역마다 바뀔 수 있어요. 신청 전 공식 사이트에서 확인하세요. 자료 파일만 바꾸면 앱을 다시 만들지 않아도 최신 정책이 반영돼요.</div>
    </div>`;
    sheet.querySelector('.sheet-body').innerHTML = html;
  };

  openSheet({
    title: '🎁 받을 수 있는 혜택', html: '<div class="empty">불러오는 중…</div>', wide: true, id: 'benefits-sheet',
    onMount(sheet) {
      paint(sheet);
      const collect = () => {
        const q = s => sheet.querySelector(s);
        const st = store();
        const bp = st.state.benefit_profile;
        bp.households = Number(q('#bn-households').value) || 2;
        bp.region = q('#bn-region').value || '';
        const stg = q('#bn-stage');
        if (stg) st.state.profile.child_stage = stg.value || st.state.profile.child_stage;
        const br = q('#bn-bracket').value;
        bp.bracket_pct = br === '' ? null : Number(br);
        const type = q('#bn-income-type').value;
        const inc = numOrNull(q('#bn-income').value);
        if (type === 'net') { bp.income_net = inc; bp.income_gross = null; } else { bp.income_gross = inc; bp.income_net = null; }
        bp.nhis_type = q('#bn-nhis-type').value || null;
        bp.nhis_premium = numOrNull(q('#bn-nhis').value);
        st.save('benefit-profile');
      };
      sheet.addEventListener('toggle', (e) => {
        if (e.target && e.target.id === 'bn-cond-details') condOpen = e.target.open;
        if (e.target && e.target.id === 'bn-more-details') moreOpen = e.target.open;
        if (e.target && e.target.id === 'bn-basis-details') basisOpen = e.target.open;
      }, true);
      sheet.addEventListener('change', async (e) => {
        const t = e.target;
        if (!t || !t.closest) return;
        if (t.id === 'bn-json-file') {
          if (!t.files || !t.files[0]) return;
          try {
            const txt = await readFileText(t.files[0]);
            const json = JSON.parse(txt);
            if (!json || !Array.isArray(json.benefits)) throw new Error('benefits 배열이 없어요');
            const st = store();
            st.state.settings.benefits_override = json;
            st.save('benefits-json');
            if (sheet.isConnected) paint(sheet);
            toast(`최신 자료 적용 · 기준일 ${esc(fmtKoDate(json.updated_at) || json.updated_at || '미확인')}`);
          } catch (err) { toast('JSON을 읽지 못했어요: ' + (err.message || '')); }
          return;
        }
        if (t.closest('#bn-results')) return;
        collect();
        // 파일 선택창으로 포커스가 넘어가며 발생하는 blur성 change는 다시 그리지 않음(파일 change 유실·DOM 교체 충돌 방지)
        if (document.activeElement && document.activeElement.id === 'bn-json-file') return;
        // 이벤트 전파 중에 innerHTML을 동기로 바꾸면 브라우저가 노드를 제거하다 충돌하므로 다음 틱에 다시 그린다
        setTimeout(() => { if (sheet.isConnected) paint(sheet); }, 0);
      });
      sheet.addEventListener('click', async (e) => {
        const btn = e.target.closest('[data-bn]');
        if (btn) {
          const act = btn.dataset.bn;
          if (act === 'match') { collect(); paint(sheet); toast('조건을 저장하고 다시 찾았어요'); }
          else if (act === 'toggle-none') { collect(); noneOpen = !noneOpen; paint(sheet); }
          else if (act === 'guide') { openBenefitsGuideSheet(); }
          else if (act === 'load-json') { sheet.querySelector('#bn-json-file').click(); }
          else if (act === 'save-median') {
            const v = numOrNull(sheet.querySelector('#bn-median').value);
            if (!v || v < 1000000) { toast('2인 기준 중위소득(월)을 입력해 주세요'); return; }
            const st = store(); st.state.settings.median_override_2p = v; st.save('median-override'); paint(sheet); toast('2인 기준 중위소득 기준값을 수정했어요');
          }
          return;
        }
        const card = e.target.closest('[data-bn-detail]');
        if (card) {
          const st = store().state;
          const data = getBenefitsData(st);
          const m = matchBenefits(data, st, st.benefit_profile);
          const r = m.results.find(x => x.item.id === card.dataset.bnDetail);
          if (r) openBenefitDetailSheet(r, m.bracket);
        }
      });
    },
  });
}

function openBenefitsGuideSheet() {
  const html = `<div class="stack">
    <div class="card">
      <div class="section-title" style="font-size:16px">건강보험료 본인부담금 조회 (직장가입자)</div>
      <ol style="margin:8px 0 0;padding-left:20px;font-size:14px;line-height:1.7">
        <li><b>The건강보험</b> 앱(또는 <b>nhis.or.kr</b>)에 로그인 (간편인증·공동인증서)</li>
        <li><b>민원여기요</b> → <b>조회</b> → <b>보험료 조회</b> → <b>직장보험료</b></li>
        <li>본인부담 건강보험료를 확인하세요. <b>장기요양보험료 제외</b> 금액인지 꼭 확인!</li>
        <li>확인한 금액을 락홈의 건강보험료 본인부담금 칸에 입력</li>
      </ol>
    </div>
    <div class="card">
      <div class="section-title" style="font-size:16px">공무원 급여명세서로 확인</div>
      <div class="small mt4" style="line-height:1.7"><b>나이스(교육)</b> 또는 <b>인사랑(e-사람)</b> 급여명세서의 공제 항목 중 <b>건강보험료</b> 칸을 확인하세요. (노인장기요양보험료 제외)</div>
    </div>
    <div class="card">
      <div class="section-title" style="font-size:16px">중위소득 구간 · 소득·재산 모의계산 (공식)</div>
      <div class="small mt4" style="line-height:1.7"><b>복지로(bokjiro.go.kr)</b> → <b>복지서비스</b> → <b>모의계산</b>에서 가구원 수·소득·재산을 넣으면 내 가구의 기준 중위소득 대비 비율과 받을 수 있는 서비스를 확인할 수 있어요.</div>
      <a class="btn soft block mt8" href="https://www.bokjiro.go.kr" target="_blank" rel="noopener noreferrer">복지로 모의계산 열기 ↗</a>
      <a class="btn ghost block mt4" href="https://www.nhis.or.kr" target="_blank" rel="noopener noreferrer">국민건강보험공단 열기 ↗</a>
    </div>
    <div class="card">
      <div class="section-title" style="font-size:16px">📷 캡처로 자동 채우기</div>
      <div class="small mt4" style="line-height:1.7">급여명세서나 건강보험료 조회 화면을 캡처해서 <b>📷 사진으로 추가 → 급여명세서·건강보험료</b>에 올리면 로컬 OCR로 금액 후보를 읽어 입력을 도와줘요. 인식값은 항상 <b>확인 필요</b> 표시 후 검증해야 저장돼요.</div>
    </div>
    <div class="card soft tight small">휴직(질병·난임 등) 중에는 실수령액과 건강보험료 부과 기준(보수월액)이 달라질 수 있어요. 최종 신청 전 실제 건강보험료 본인부담금을 꼭 확인하세요.</div>
  </div>`;
  openSheet({ title: '❓ 내 건강보험료 · 중위소득 구간 조회하는 법', html, wide: true });
}

function openBenefitDetailSheet(r, bracket) {
  const it = r.item;
  const st = store().state;
  const m = matchBenefits(getBenefitsData(st), st, st.benefit_profile);
  const bp = st.benefit_profile;
  const html = `<div class="stack">
    <div class="row wrap"><span class="badge tone-${STATUS_TONE[r.status]}">${STATUS_LABEL[r.status]}</span><span class="badge tone-muted">${esc(it.level)}</span><span class="badge tone-muted">${esc(it.region)}</span><span class="badge tone-accent">${esc(it.category)}</span></div>
    <div class="card tight"><div class="small bold muted">지원 내용</div><div class="small mt4" style="line-height:1.6">${esc(it.benefit_detail)}</div></div>
    <div class="card tight"><div class="small bold muted">소득 · 건강보험료 기준</div>
      <div class="small mt4">${esc(it.income_rule)}</div>
      <div class="tiny muted mt4">내 추정: ${esc(m.bracket.label)}${bp.nhis_premium != null ? ` · 건강보험료 ${esc(fmtWon(bp.nhis_premium))} (${bp.nhis_type === 'region' ? '지역' : '직장'})` : ' · 건강보험료 미입력'}</div>
      ${r.reasons.length ? `<div class="tiny mt4">${r.reasons.map(x => `· ${esc(x)}`).join('<br>')}</div>` : ''}
    </div>
    <div class="card tight"><div class="small bold muted">신청 방법</div>
      <ol style="margin:6px 0 0;padding-left:20px;font-size:14px;line-height:1.7">${(it.apply_method || []).map(s => `<li>${esc(s)}</li>`).join('')}</ol>
    </div>
    <div class="card tight"><div class="small bold muted">준비 서류</div>
      <ul style="margin:6px 0 0;padding-left:20px;font-size:14px;line-height:1.7">${(it.required_docs || []).map(s => `<li>${esc(s)}</li>`).join('')}</ul>
    </div>
    <a class="btn primary block big" href="${esc(it.official_url)}" target="_blank" rel="noopener noreferrer">공식 신청·안내 페이지 열기 ↗</a>
    <div class="tiny muted">${esc(it.note || '')} · 정책 데이터 기준일 ${esc(fmtKoDate(it.updated_at) || it.updated_at || '미확인')}</div>
  </div>`;
  openSheet({ title: it.title, html, wide: true });
}

// ── 보조 서랍 하위 시트들 ───────────────────────────────
function simpleListSheet({ title, items, addForm, note, top = '', onAdd, onDelete, onToggle }) {
  openSheet({
    title, wide: true,
    html: `<div class="stack">${top}${note ? `<div class="small muted">${esc(note)}</div>` : ''}${addForm ? `<div class="card">${addForm}</div>` : ''}<div id="simple-list">${items}</div></div>`,
    onMount(sheet) {
      sheet.addEventListener('click', (e) => {
        const add = e.target.closest('[data-sl-add]');
        if (add) { onAdd(sheet); return; }
        const del = e.target.closest('[data-sl-del]');
        if (del) { onDelete(del.dataset.slDel); return; }
        const tg = e.target.closest('[data-sl-toggle]');
        if (tg) { onToggle(tg.dataset.slToggle); }
      });
    },
  });
}

function openNotesSheet(category = 'home') {
  const isClinic = category === 'clinic';
  const renderList = () => {
    const list = store().state.notes.filter(n => isClinic ? n.category === 'clinic' : n.category !== 'clinic');
    return list.length ? list.map(n => `<div class="card tight"><div class="row between"><span class="bold small">${esc(n.title)}</span><button type="button" class="btn danger icon" data-sl-del="${esc(n.id)}" aria-label="삭제" title="삭제">🗑️</button></div>${n.content ? `<div class="small muted mt4" style="white-space:pre-line">${esc(n.content)}</div>` : ''}${n.phone ? `<div class="small mt4">📞 <a href="tel:${esc(n.phone.replace(/[^0-9+]/g, ''))}">${esc(n.phone)}</a></div>` : ''}</div>`).join('') : '<div class="empty">메모가 없어요</div>';
  };
  const form = `<div class="form-stack">
    <div class="form-grid">
      <div class="field full"><label for="nt-title">제목</label><input class="input" id="nt-title" placeholder="${isClinic ? '예: 다음 산부인과 예약 · 영양제 메모' : '예: 보일러 — 현관 벽 안쪽'}"></div>
      <div class="field full"><label for="nt-content">내용</label><textarea class="input" id="nt-content" placeholder="상세 주소·비밀번호는 적지 마세요"></textarea></div>
      ${!isClinic ? `<div class="field"><label for="nt-phone">전화(선택)</label><input class="input" id="nt-phone" inputmode="tel" placeholder="예: 관리사무소·AS 번호"></div>` : ''}
      <div class="field"><label for="nt-cat">종류</label><select class="input" id="nt-cat">${isClinic ? '<option value="clinic">진료·복약</option>' : [['emergency', '비상·응급(게코 응급병원 포함)'], ['utility', '보일러·수도·분전함'], ['waste', '쓰레기·재활용·음식물 배출'], ['as', '가전 AS·보증'], ['contact', '연락처·기타']].map(([v, l]) => `<option value="${v}">${l}</option>`).join('')}</select></div>
    </div>
    <button class="btn soft block" type="button" data-sl-add>+ 메모 추가</button>
  </div>`;
  simpleListSheet({
    title: isClinic ? '🏥 진료 · 복약 메모' : '📒 집 관리 수첩 · 비상 연락처',
    top: pairTabsHTML(isClinic ? 'clinic' : 'notes'),
    note: isClinic ? '다음 진료일은 달력 일정으로도 등록해 두세요. 비공개로 둘 의료 내용은 백업 파일에서 빠져요.' : '상세 주소·동호수·비밀번호는 저장하지 않아요. 비상·야간 진료와 특수동물(게코) 응급 병원을 상단에 적어 두세요.',
    addForm: form, items: renderList(),
    onAdd(sheet) {
      const title = textOrNull(sheet.querySelector('#nt-title').value);
      if (!title) { toast('제목을 입력해 주세요'); return; }
      const st = store();
      st.state.notes.push({ id: uid('note'), category: sheet.querySelector('#nt-cat').value, title, content: textOrNull(sheet.querySelector('#nt-content').value), phone: sheet.querySelector('#nt-phone') ? textOrNull(sheet.querySelector('#nt-phone').value) : null, sort_order: st.state.notes.length, updated_by: 'local', updated_at: todayKST() });
      st.save('note');
      sheet.querySelector('#simple-list').innerHTML = renderList();
      sheet.querySelector('#nt-title').value = ''; sheet.querySelector('#nt-content').value = ''; if (sheet.querySelector('#nt-phone')) sheet.querySelector('#nt-phone').value = '';
      toast('메모를 추가했어요');
    },
    onDelete(id) { const st = store(); st.state.notes = st.state.notes.filter(n => n.id !== id); st.save('note-del'); sheetRefresh(); },
    onToggle() {},
  });
}
function sheetRefresh() { const b = document.querySelector('.sheet-backdrop'); if (b) { const closeBtn = b.querySelector('[data-sheet-close]'); if (closeBtn) closeBtn.click(); } }

function openGiftsSheet() {
  const listHTML = () => {
    const list = [...store().state.gifts].sort((a, b) => (b.given_on || '').localeCompare(a.given_on || ''));
    if (!list.length) return '<div class="empty">기록이 없어요</div>';
    const totals = {};
    for (const g of list) { const t = totals[g.person] = totals[g.person] || { received: 0, given: 0 }; t[g.direction] += Number(g.amount || 0); }
    return `<div class="card tight"><div class="small bold">인물별 합계</div>${Object.entries(totals).map(([p, t]) => `<div class="row between small" style="padding:3px 0"><span>${esc(p)}</span><span class="num">받음 ${esc(fmtWon(t.received))} · 줌 ${esc(fmtWon(t.given))}</span></div>`).join('')}</div>` +
      list.map(g => `<div class="card tight"><div class="row between"><span class="bold small">${esc(g.person)} · ${g.direction === 'received' ? '받음' : '줌'} ${g.occasion ? '· ' + esc(g.occasion) : ''}</span><button type="button" class="btn danger icon" data-sl-del="${esc(g.id)}" aria-label="삭제" title="삭제">🗑️</button></div><div class="tiny muted mt4"><span class="nw">${esc(fmtKoDate(g.given_on) || '날짜 미입력')}</span>${g.kind ? ' · ' + esc(g.kind) : ''}${g.amount != null ? ' · ' + esc(fmtWon(g.amount)) : ''}${g.memo ? ' · ' + esc(g.memo) : ''}</div></div>`).join('');
  };
  const form = `<div class="form-grid">
    <div class="field"><label for="gf-person">인물</label><input class="input" id="gf-person" placeholder="예: 친구 이름"></div>
    <div class="field"><label for="gf-dir">받음/줌</label><select class="input" id="gf-dir"><option value="received">받음</option><option value="given">줌</option></select></div>
    <div class="field"><label for="gf-occ">어떤 일</label><input class="input" id="gf-occ" placeholder="예: 결혼·생일"></div>
    <div class="field"><label for="gf-kind">품목</label><input class="input" id="gf-kind" placeholder="예: 현금·선물"></div>
    <div class="field"><label for="gf-amount">금액</label><input class="input" id="gf-amount" inputmode="numeric" placeholder="원"></div>
    <div class="field"><label for="gf-date">날짜</label>${dateInputHTML('gf-date', todayKST(), { label: '날짜' })}</div>
    <div class="field full"><label for="gf-memo">메모</label><input class="input" id="gf-memo" placeholder="비워도 돼요"></div>
  </div><button class="btn soft block mt8" type="button" data-sl-add>+ 기록 추가</button>`;
  simpleListSheet({
    title: '🎀 경조사 · 선물 기록장', addForm: form, items: listHTML(), note: '인물별로 얼마 받았고 줬는지 합계를 보여줘요.',
    onAdd(sheet) {
      const person = textOrNull(sheet.querySelector('#gf-person').value);
      if (!person) { toast('인물을 입력해 주세요'); return; }
      const st = store();
      st.state.gifts.push({ id: uid('gf'), person, direction: sheet.querySelector('#gf-dir').value, occasion: textOrNull(sheet.querySelector('#gf-occ').value), kind: textOrNull(sheet.querySelector('#gf-kind').value), amount: numOrNull(sheet.querySelector('#gf-amount').value), given_on: textOrNull(sheet.querySelector('#gf-date').value), memo: textOrNull(sheet.querySelector('#gf-memo').value) });
      st.save('gift'); sheet.querySelector('#simple-list').innerHTML = listHTML();
      sheet.querySelector('#gf-person').value = ''; sheet.querySelector('#gf-amount').value = ''; sheet.querySelector('#gf-memo').value = '';
      toast('기록했어요');
    },
    onDelete(id) { const st = store(); st.state.gifts = st.state.gifts.filter(g => g.id !== id); st.save('gift-del'); const b = document.querySelector('.sheet-backdrop'); if (b) b.querySelector('.sheet-body').innerHTML = `<div class="stack"><div id="simple-list">${listHTML()}</div></div>`; },
    onToggle() {},
  });
}

function openRemindersSheet(kindFilter) {
  // kindFilter: 'benefit' | 'season' | 'admin'
  const match = (r) => kindFilter === 'benefit' ? r.kind === 'benefit' : kindFilter === 'season' ? r.kind === 'season' : (r.kind !== 'benefit' && r.kind !== 'season');
  const title = kindFilter === 'benefit' ? '✅ 혜택 체크리스트' : kindFilter === 'season' ? '🍂 계절 점검 체크리스트' : '⏳ 만기 · 행정 · 해지 D-day';
  const listHTML = () => {
    const list = store().state.reminders.filter(match).sort((a, b) => Number(a.done) - Number(b.done) || (a.due_date || '9999').localeCompare(b.due_date || '9999'));
    if (!list.length) return '<div class="empty">항목이 없어요</div>';
    return list.map(r => `<div class="card tight"><div class="row" style="gap:8px">
      <button type="button" class="check-circle${r.done ? ' done' : ''}" data-sl-toggle="${esc(r.id)}" aria-label="완료">${r.done ? '✓' : ''}</button>
      <div class="grow"><div class="bold small" ${r.done ? 'style="text-decoration:line-through;color:var(--muted)"' : ''}>${esc(r.title)}</div>
        <div class="tiny muted">${r.due_date ? `<span class="nw">${esc(fmtKoDate(r.due_date))}</span> ` + (ddayInfo(r.due_date) ? `<span class="dday tone-${ddayInfo(r.due_date).tone}">${esc(ddayInfo(r.due_date).label)}</span>` : '') : ''}${r.repeat_rule ? ' · ' + esc(r.repeat_rule) : ''}${r.memo ? ' · ' + esc(r.memo) : ''}</div>
        ${r.link ? `<a class="tiny" href="${esc(r.link)}" target="_blank" rel="noopener noreferrer">공식 확인 링크 ↗</a>` : ''}</div>
      <button type="button" class="btn danger icon" data-sl-del="${esc(r.id)}" aria-label="삭제" title="삭제">🗑️</button>
    </div></div>`).join('');
  };
  const form = `<div class="form-grid">
    <div class="field full"><label for="rm-title">항목</label><input class="input" id="rm-title" placeholder="${kindFilter === 'benefit' ? '예: 산후조리비 지원 신청' : kindFilter === 'season' ? '예: 에어컨 가동 전 전문 청소' : '예: 자동차 보험 만기'}"></div>
    <div class="field"><label for="rm-date">날짜(선택)</label>${dateInputHTML('rm-date', '', { label: '날짜' })}</div>
    <div class="field"><label for="rm-repeat">반복/분류(선택)</label><input class="input" id="rm-repeat" placeholder="${kindFilter === 'season' ? '예: 봄·장마·겨울' : '예: 전월세 갱신청구권 D-90'}"></div>
    <div class="field full"><label for="rm-link">공식 링크(선택)</label><input class="input" id="rm-link" inputmode="url" placeholder="https://..."></div>
    <div class="field full"><label for="rm-memo">메모</label><input class="input" id="rm-memo" placeholder="비워도 돼요"></div>
  </div><button class="btn soft block mt8" type="button" data-sl-add>+ 항목 추가</button>`;
  const repaint = (sheet) => { const box = sheet.querySelector('#simple-list'); if (box) box.innerHTML = listHTML(); };
  simpleListSheet({
    title, addForm: form, items: listHTML(),
    top: pairTabsHTML(kindFilter === 'benefit' ? 'benefit-list' : kindFilter === 'season' ? 'season' : 'reminders'),
    note: kindFilter === 'benefit' ? '금액은 시점·지자체별로 달라질 수 있어요 — 공식 링크로 확인하고 신청 완료만 체크하세요.' : kindFilter === 'season' ? '계절마다 반복 점검 — 체크하면 완료 처리돼요.' : '임박하면 홈 D-day 배지에 표시돼요.',
    onAdd(sheet) {
      const t = textOrNull(sheet.querySelector('#rm-title').value);
      if (!t) { toast('항목을 입력해 주세요'); return; }
      const st = store();
      st.state.reminders.push({ id: uid('rm'), kind: kindFilter === 'benefit' ? 'benefit' : kindFilter === 'season' ? 'season' : 'admin_expiry', title: t, due_date: textOrNull(sheet.querySelector('#rm-date').value), repeat_rule: textOrNull(sheet.querySelector('#rm-repeat').value), link: textOrNull(sheet.querySelector('#rm-link').value), memo: textOrNull(sheet.querySelector('#rm-memo').value), done: false });
      st.save('reminder'); repaint(sheet);
      sheet.querySelector('#rm-title').value = ''; sheet.querySelector('#rm-memo').value = '';
      toast('추가했어요');
    },
    onDelete(id) { const st = store(); st.state.reminders = st.state.reminders.filter(r => r.id !== id); st.save('reminder-del'); const sheet = document.querySelector('.sheet-body'); const list = document.querySelector('#simple-list'); if (list) list.innerHTML = listHTML(); },
    onToggle(id) { const st = store(); const r = st.state.reminders.find(x => x.id === id); if (r) { r.done = !r.done; st.save('reminder-toggle'); const list = document.querySelector('#simple-list'); if (list) list.innerHTML = listHTML(); } },
  });
}

function openDecisionsSheet() {
  const listHTML = () => {
    const list = store().state.decisions;
    if (!list.length) return '<div class="empty">합의 중인 항목이 없어요</div>';
    const tone = { discussing: 'warn', hold: 'muted', decided: 'ok' };
    const label = { discussing: '상의 중', hold: '보류', decided: '확정' };
    return list.map(d => `<div class="card tight"><div class="row between"><span class="bold small">${esc(d.title)}</span><span class="row" style="gap:4px"><span class="badge tone-${tone[d.status]}">${label[d.status]}</span><button type="button" class="btn danger icon" data-sl-del="${esc(d.id)}" aria-label="삭제" title="삭제">🗑️</button></span></div>
      <div class="tiny muted mt4">${d.est_price != null ? '예상가 ' + esc(fmtWon(d.est_price)) : '예상가 미입력'}${d.memo ? ' · ' + esc(d.memo) : ''}</div>
      <div class="chip-row mt4">${Object.entries(label).map(([k, l]) => `<button type="button" class="chip${d.status === k ? ' active' : ''}" style="min-height:44px;font-size:12px" data-sl-status="${esc(d.id)}" data-status="${k}">${l}</button>`).join('')}</div></div>`).join('');
  };
  const form = `<div class="form-grid">
    <div class="field full"><label for="dc-title">품목</label><input class="input" id="dc-title" placeholder="예: 로봇청소기 업그레이드 · 출산용품"></div>
    <div class="field"><label for="dc-price">예상가</label><input class="input" id="dc-price" inputmode="numeric" placeholder="원"></div>
    <div class="field"><label for="dc-memo">메모</label><input class="input" id="dc-memo" placeholder="비워도 돼요"></div>
  </div><button class="btn soft block mt8" type="button" data-sl-add>+ 항목 추가</button>`;
  openSheet({
    title: '🤝 함께 살 것 · 정하기', wide: true,
    html: `<div class="stack">${pairTabsHTML('decisions')}<div class="small muted">가전·출산용품·이사 조건처럼 큰 항목을 상태 칩으로 같이 정해요.</div><div class="card">${form}</div><div id="simple-list">${listHTML()}</div></div>`,
    onMount(sheet) {
      const repaint = () => { const l = sheet.querySelector('#simple-list'); if (l) l.innerHTML = listHTML(); };
      sheet.addEventListener('click', (e) => {
        if (e.target.closest('[data-sl-add]')) {
          const title = textOrNull(sheet.querySelector('#dc-title').value);
          if (!title) { toast('품목을 입력해 주세요'); return; }
          const st = store();
          st.state.decisions.push({ id: uid('dc'), title, est_price: numOrNull(sheet.querySelector('#dc-price').value), status: 'discussing', memo: textOrNull(sheet.querySelector('#dc-memo').value), updated_at: todayKST() });
          st.save('decision'); repaint(); sheet.querySelector('#dc-title').value = ''; sheet.querySelector('#dc-price').value = '';
          return;
        }
        const del = e.target.closest('[data-sl-del]');
        if (del) { const st = store(); st.state.decisions = st.state.decisions.filter(d => d.id !== del.dataset.slDel); st.save('decision-del'); repaint(); return; }
        const stBtn = e.target.closest('[data-sl-status]');
        if (stBtn) { const st = store(); const d = st.state.decisions.find(x => x.id === stBtn.dataset.slStatus); if (d) { d.status = stBtn.dataset.status; st.save('decision-status'); repaint(); } }
      });
    },
  });
}

function openGoalsSheet() {
  const listHTML = () => {
    const list = store().state.goals;
    if (!list.length) return '<div class="empty">목표가 없어요</div>';
    return list.map(g => {
      const pct = g.target_amount > 0 ? Math.min(100, Math.round((g.saved_amount || 0) / g.target_amount * 100)) : 0;
      return `<div class="card tight"><div class="row between"><span class="bold small">${esc(g.name)}</span><button type="button" class="btn danger icon" data-sl-del="${esc(g.id)}" aria-label="삭제" title="삭제">🗑️</button></div>
        <div class="tiny muted mt4">${esc(fmtWon(g.saved_amount || 0))} / ${esc(fmtWon(g.target_amount))}${g.due_date ? ` · <span class="nw">${esc(fmtKoDate(g.due_date))}</span> ${ddayChip(g.due_date)}` : ''}</div>
        <div class="progress mt4"><i style="width:${pct}%"></i></div></div>`;
    }).join('');
  };
  const form = `<div class="form-grid">
    <div class="field full"><label for="gl-name">목표 이름</label><input class="input" id="gl-name" placeholder="예: 비상금 · 출산 준비 · 여행"></div>
    <div class="field"><label for="gl-target">목표액</label><input class="input" id="gl-target" inputmode="numeric" placeholder="원"></div>
    <div class="field"><label for="gl-saved">현재 적립</label><input class="input" id="gl-saved" inputmode="numeric" placeholder="원"></div>
    <div class="field"><label for="gl-date">목표일(선택)</label>${dateInputHTML('gl-date', '', { label: '목표일' })}</div>
  </div><button class="btn soft block mt8" type="button" data-sl-add>+ 목표 추가</button>`;
  openSheet({
    title: '🎯 공동 목표 저축 · 기념일', wide: true,
    html: `<div class="stack">${pairTabsHTML('goals')}<div class="card">${form}</div><div id="simple-list">${listHTML()}</div><div class="card tight tiny muted">기념일(결혼기념일·생일)은 캘린더 [+ 일정]에 반복 일정으로 등록해 두면 매년 표시돼요.</div></div>`,
    onMount(sheet) {
      const repaint = () => { const l = sheet.querySelector('#simple-list'); if (l) l.innerHTML = listHTML(); };
      sheet.addEventListener('click', (e) => {
        if (e.target.closest('[data-sl-add]')) {
          const name = textOrNull(sheet.querySelector('#gl-name').value);
          const target = numOrNull(sheet.querySelector('#gl-target').value);
          if (!name || !target) { toast('이름과 목표액을 입력해 주세요'); return; }
          const st = store();
          st.state.goals.push({ id: uid('gl'), name, target_amount: target, saved_amount: numOrNull(sheet.querySelector('#gl-saved').value) || 0, due_date: textOrNull(sheet.querySelector('#gl-date').value) });
          st.save('goal'); repaint(); sheet.querySelector('#gl-name').value = ''; sheet.querySelector('#gl-target').value = '';
          return;
        }
        const del = e.target.closest('[data-sl-del]');
        if (del) { const st = store(); st.state.goals = st.state.goals.filter(g => g.id !== del.dataset.slDel); st.save('goal-del'); repaint(); }
      });
    },
  });
}

// ── 금리 · 물가 (직접 입력 + 자동 갱신값 보기·복원) ───────────────────────────────
function macroAutoStamp(auto) {
  if (!auto) return '';
  const ind = auto.indicators || {};
  if (!Object.values(ind).some(x => x && x.value != null)) return '';
  return String(auto.updated_at || (auto.fetched_at || '').slice(0, 10) || auto.as_of || '');
}
function macroAutoDetail(auto) {
  if (!auto || !auto.indicators) return '';
  return [['기준금리', auto.indicators.base_rate], ['물가', auto.indicators.cpi_yoy], ['예금', auto.indicators.deposit_rate], ['환율', auto.indicators.usd_krw]]
    .filter(([, x]) => x && x.value != null)
    .map(([l, x]) => `${l} ${x.as_of || ''}`.trim()).join(' · ');
}
export function openMacroSheet() {
  const st0 = store().state;
  const manual = hasManualMacro(st0);
  const m = getMacro(st0);
  const auto = getLatestMacro();
  const autoStamp = macroAutoStamp(auto);
  const ind = m.indicators || {};
  const num = (k) => ind[k] && ind[k].value != null ? ind[k].value : '';
  const topCard = manual
    ? `<div class="row between" style="gap:6px"><span class="small bold">직접 입력한 값을 쓰고 있어요.</span><button class="btn ghost sq" type="button" data-reset-inline>자동값 복원</button></div>`
    : (autoStamp
      ? `<div class="row between" style="gap:6px"><span class="small bold" data-macro-auto-label>자동 갱신 · ${esc(autoStamp)}</span><span class="tiny muted">공개 자료</span></div>${macroAutoDetail(auto) ? `<div class="tiny muted mt4">${esc(macroAutoDetail(auto))}</div>` : ''}`
      : `<span class="muted">기준금리·물가·예금금리·환율은 필요할 때 직접 넣는 값이에요. 비워 두면 계산 안내에서 빠져요.</span>`);
  const html = `<div class="stack">
    <div class="card soft tight small">${topCard}</div>
    <div class="form-grid">
      <div class="field"><label for="mc-asof">기준일</label>${dateInputHTML('mc-asof', m.as_of || '', { label: '기준일' })}</div>
      <div class="field"><label for="mc-status">상태</label><select class="input" id="mc-status"><option value="manual"${(m.fetch_status || 'manual') === 'manual' ? ' selected' : ''}>직접 입력</option><option value="ok"${m.fetch_status === 'ok' ? ' selected' : ''}>자동 갱신</option><option value="stale"${m.fetch_status === 'stale' ? ' selected' : ''}>예전 값</option></select></div>
      <div class="field"><label for="mc-base">기준금리 (%)</label><input class="input" id="mc-base" inputmode="decimal" value="${esc(num('base_rate'))}" placeholder="미입력"></div>
      <div class="field"><label for="mc-cpi">물가 상승률 (%)</label><input class="input" id="mc-cpi" inputmode="decimal" value="${esc(num('cpi_yoy'))}" placeholder="미입력"></div>
      <div class="field"><label for="mc-dep">예금 금리 (%)</label><input class="input" id="mc-dep" inputmode="decimal" value="${esc(num('deposit_rate'))}" placeholder="미입력"></div>
      <div class="field"><label for="mc-fx">원/달러 환율 (원)</label><input class="input" id="mc-fx" inputmode="decimal" value="${esc(num('usd_krw'))}" placeholder="미입력"></div>
    </div>
    <div class="field"><label for="mc-note">메모(선택)</label><input class="input" id="mc-note" value="${esc(m.notes || '')}" placeholder="예: 확인한 곳"></div>
  </div>`;
  openSheet({
    title: '📈 금리 · 물가', html, foot: '<button class="btn ghost auto" type="button" data-reset>자동값 복원</button><button class="btn ghost auto" type="button" data-cancel>취소</button><button class="btn primary" type="button" data-save>저장</button>',
    onMount(sheet) {
      const restore = () => {
        const st = store(); st.state.settings.macro = null; st.save('macro-restore'); closeSheet(true);
        toast(autoStamp ? '자동 갱신값으로 되돌렸어요' : '직접 입력값을 비웠어요');
      };
      sheet.querySelector('[data-cancel]').addEventListener('click', () => closeSheet(true));
      sheet.querySelector('[data-reset]').addEventListener('click', restore);
      const inline = sheet.querySelector('[data-reset-inline]'); if (inline) inline.addEventListener('click', restore);
      sheet.querySelector('[data-save]').addEventListener('click', () => {
        const q = s => sheet.querySelector(s);
        const baseTh = (auto && auto.thresholds) || { tight_cpi: 3.0, tight_base_rate: 3.5, easing_cpi: 2.5 };
        const macro = {
          as_of: textOrNull(q('#mc-asof').value), fetched_at: null, fetch_status: 'manual',
          indicators: {
            base_rate: { value: numOrNull(q('#mc-base').value), prev: null, unit: '%', source: '수동 입력', as_of: textOrNull(q('#mc-asof').value) },
            cpi_yoy: { value: numOrNull(q('#mc-cpi').value), prev: null, unit: '%', source: '수동 입력', as_of: textOrNull(q('#mc-asof').value) },
            deposit_rate: { value: numOrNull(q('#mc-dep').value), prev: null, unit: '%', source: '수동 입력', as_of: textOrNull(q('#mc-asof').value) },
            usd_krw: { value: numOrNull(q('#mc-fx').value), prev: null, unit: '원', source: '수동 입력', as_of: textOrNull(q('#mc-asof').value) },
          },
          thresholds: { tight_cpi: baseTh.tight_cpi != null ? baseTh.tight_cpi : 3.0, tight_base_rate: baseTh.tight_base_rate != null ? baseTh.tight_base_rate : 3.5, easing_cpi: baseTh.easing_cpi != null ? baseTh.easing_cpi : 2.5 },
          benefits: [], notes: textOrNull(q('#mc-note').value),
        };
        const st = store(); st.state.settings.macro = macro; st.save('macro');
        closeSheet(true);
        toast(`금리·물가 저장 · ${REGIME_LABEL[regimeOf(macro)]}`);
      });
    },
  });
}

// ── 설정 ───────────────────────────────
function notifyPermText(perm) { return notifyStatusText(perm); }
function storageUsageText() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY) || '';
    const bytes = new Blob([raw]).size;
    const pct = Math.min(100, Math.round((bytes / (5 * 1024 * 1024)) * 100));
    const size = bytes < 0.1 * 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))}KB` : `${(bytes / (1024 * 1024)).toFixed(2)}MB`;
    return `${size} / 약 5MB (${pct}%)`;
  } catch (e) { return '확인하지 못했어요'; }
}
// ── Supabase 무료 실시간 2인 동기화 (v1.2.13) ───────────────────────────────
function syncEngineRef() {
  try { return (window.__rakhome && window.__rakhome.sync) || null; } catch (e) { return null; }
}
export function supaStatusInfo(connected, status) {
  if (!connected) return { label: '연결 안 함', cls: 'tone-muted', hint: '지금은 이 기기에만 저장돼요.' };
  const st = (status && status.state) || 'connecting';
  if (st === 'synced') return { label: '동기화됨', cls: 'tone-ok', hint: '' };
  if (st === 'syncing' || st === 'connecting') return { label: '동기화 중…', cls: 'tone-muted', hint: '' };
  if (st === 'auth-required') return { label: '다시 로그인 필요', cls: 'tone-danger', hint: '연결 해제 후 다시 로그인해 주세요.' };
  if (st === 'offline') return { label: '오프라인', cls: 'tone-muted', hint: '연결되면 자동으로 동기화돼요.' };
  if (st === 'error') return { label: '오류', cls: 'tone-danger', hint: (status && status.message) || '잠시 후 다시 시도해 주세요.' };
  return { label: '연결됨', cls: 'tone-ok', hint: '' };
}
export function supaSyncedLabel(status) {
  const iso = status && status.lastSyncedAt;
  if (!iso) return '';
  try {
    const k = new Date(new Date(iso).getTime() + 9 * 3600e3);
    const hh = String(k.getUTCHours()).padStart(2, '0');
    const mm = String(k.getUTCMinutes()).padStart(2, '0');
    const today = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);
    const sameDay = k.toISOString().slice(0, 10) === today;
    return sameDay ? `${hh}:${mm}` : `${k.getUTCMonth() + 1}/${k.getUTCDate()} ${hh}:${mm}`;
  } catch (e) { return ''; }
}
export function supabaseCardHTML(s) {
  const cfg = (s && s.supabase) || {};
  const eng = syncEngineRef();
  const status = eng ? eng.getStatus() : { state: 'off' };
  const connected = !!cfg.connected;
  const info = supaStatusInfo(connected, status);
  const syncedAt = connected ? supaSyncedLabel(status) : '';
  const hint = info.hint || (syncedAt ? `마지막 동기화 ${syncedAt}` : '');
  const loginBlock = `
    <div class="small muted">아래에 무료 Supabase 프로젝트의 주소·공개 키와 로그인 정보를 넣으면 두 분 폰이 같은 내용을 실시간으로 주고받아요.</div>
    <div class="form-grid">
      <div class="field full"><label for="set-supa-url">Supabase 주소</label><input class="input" id="set-supa-url" value="${esc(cfg.url || '')}" placeholder="https://xxxx.supabase.co" autocomplete="off"></div>
      <div class="field full"><label for="set-supa-key">공개 키 (publishable / anon)</label><input class="input" id="set-supa-key" value="${esc(cfg.anon_key || '')}" placeholder="sb_publishable_… 또는 eyJ…" autocomplete="off"></div>
      <div class="field full"><label for="set-supa-email">이메일</label><input class="input" id="set-supa-email" type="email" value="${esc(cfg.email || '')}" placeholder="로그인 이메일" autocomplete="off"></div>
      <div class="field full"><label for="set-supa-pw">비밀번호</label><input class="input" id="set-supa-pw" type="password" value="" placeholder="로그인 비밀번호" autocomplete="new-password"></div>
    </div>
    <div class="row wrap" style="gap:6px"><button class="btn ghost sq" type="button" data-supa-test>연결 확인</button><button class="btn primary sq" type="button" data-supa-login>로그인 · 동기화 시작</button><span class="small muted" id="supa-test-msg"></span></div>
    <div class="tiny muted">한 번 로그인하면 이 기기에서는 로그인이 유지돼요. 주소·키·비밀번호는 이 기기 안에만 저장돼요.</div>`;
  const connectedBlock = `
    <div class="small muted">${esc(cfg.email || '')} 계정으로 연결됨 · 이 기기 데이터와 서버를 자동으로 맞춰요.</div>
    <div class="row wrap" style="gap:6px">
      <button class="btn soft sq" type="button" data-supa-sync>지금 바로 동기화</button>
      <button class="btn ghost sq" type="button" data-supa-off>연결 해제 (로컬로 돌아가기)</button>
    </div>
    <div class="tiny muted" id="supa-sync-msg"></div>`;
  return `<details class="card tight set-card" id="set-supa-card">
        <summary class="set-title" style="cursor:pointer;min-height:44px;display:flex;align-items:center">Supabase 둘 다 같이 쓰기 (실시간 동기화)</summary>
        <div class="row between"><span class="small bold">동기화 상태</span><span class="badge ${info.cls}" id="supa-status">${esc(connected ? info.label : '연결 안 함')}</span></div>
        <div class="tiny muted" id="supa-hint">${esc(hint)}</div>
        ${connected ? connectedBlock : loginBlock}
      </details>`;
}
function refreshSupaDom(sheet) {
  try {
    const card = sheet && sheet.querySelector('#set-supa-card');
    if (!card) return;
    const cfg = (store().state.settings && store().state.settings.supabase) || {};
    const eng = syncEngineRef();
    const status = eng ? eng.getStatus() : { state: 'off' };
    const info = supaStatusInfo(!!cfg.connected, status);
    const badge = card.querySelector('#supa-status');
    if (badge) { badge.textContent = cfg.connected ? info.label : '연결 안 함'; badge.className = `badge ${info.cls}`; }
    const hint = card.querySelector('#supa-hint');
    if (hint) hint.textContent = info.hint || (cfg.connected && supaSyncedLabel(status) ? `마지막 동기화 ${supaSyncedLabel(status)}` : '');
  } catch (e) {}
}
function openSupaChoiceSheet(eng, onDone) {
  const html = `<div class="stack">
    <div class="small muted">서버에도 내용이 있고 이 기기에도 내용이 있어요. 어떻게 맞출까요?</div>
    <button type="button" class="card tight" data-supa-choice="merge" style="text-align:left"><div class="bold">둘 다 합치기</div><div class="tiny muted">양쪽의 일정·내역을 합쳐요. 같은 항목을 둘 다 바꿨으면 이 기기 내용을 우선해요.</div></button>
    <button type="button" class="card tight" data-supa-choice="remote" style="text-align:left"><div class="bold">서버 내용으로 맞추기</div><div class="tiny muted">두 번째 폰이라면 이걸 고르세요. 이 기기의 내용은 서버 내용으로 바뀌어요.</div></button>
    <button type="button" class="card tight" data-supa-choice="local" style="text-align:left"><div class="bold">이 기기 내용을 서버로 올리기</div><div class="tiny muted">먼저 쓰던 폰이라면 이걸 고르세요. 서버 내용은 이 기기 내용으로 바뀌어요.</div></button>
  </div>`;
  openSheet({
    title: '동기화 방향 선택', html, wide: true, nested: true,
    onMount(sh) {
      sh.addEventListener('click', async (e) => {
        const b = e.target.closest('[data-supa-choice]');
        if (!b) return;
        sh.querySelectorAll('[data-supa-choice]').forEach(x => { x.disabled = true; });
        const res = await eng.resolveInitial(b.dataset.supaChoice);
        if (!res.ok) { toast(res.message || '맞추지 못했어요'); sh.querySelectorAll('[data-supa-choice]').forEach(x => { x.disabled = false; }); return; }
        closeSheet();
        try { onDone && onDone(); } catch (err) {}
        toast('동기화를 시작했어요');
      });
    },
  });
}
// v1.2.30: PC 앱(PWA) 설치 안내 — Chrome·Edge 설치 아이콘 · 첫 연결(서버 데이터 가져오기) · 단축키
export function openPwaGuide() {
  const html = `<div class="stack rec-pwa-guide">
    <div class="card tight"><div class="set-title">설치 방법 (Chrome · Edge)</div>
      <ol class="pwa-guide">
        <li>PC에서 <b>https://bluerak2.github.io/rakhome/</b> 을 엽니다.</li>
        <li>주소창 오른쪽의 설치 아이콘(모니터 ↓)을 누르거나 메뉴에서 설치합니다 — Chrome: 메뉴 › 캐스트·저장 및 공유 › 바로가기 만들기(창으로 열기), Edge: 메뉴 › 앱 › 이 사이트를 앱으로 설치.</li>
        <li>설치하면 작업 표시줄·바탕화면에서 앱 창으로 바로 열려요.</li>
      </ol>
    </div>
    <div class="card tight"><div class="set-title">처음 연결</div>
      <div class="tiny muted">① 설정 › Supabase 둘 다 같이 쓰기 에 폰과 같은 주소·공개 키를 넣고 로그인합니다.<br>② 처음 열면 ‘서버 데이터 가져오기’로 폰에서 쓰던 기록을 이 PC로 가져옵니다.<br>③ 이 PC에서도 설정 › 기록장 이 기기 사용자와 표지·정보 검색 키를 따로 골라 주세요(기기마다 저장 · 동기화 안 함).</div>
    </div>
    <div class="card tight"><div class="set-title">알아 둘 점</div>
      <div class="tiny muted">· 🔒 나만 보기 기록의 사진 원본은 만든 기기에만 있어요 — PC에서는 썸네일만 보입니다.<br>· 같은 기록을 PC와 폰에서 동시에 고치면 이 기기에서 저장한 쪽이 우선될 수 있어요.<br>· 단축키: Ctrl+K 검색 · Alt+N 새 기록(기록 탭에서는 N도) · Esc 닫기.<br>· 손글씨 글꼴(교보손글씨 2020 박도연)은 CDN 웹폰트라 오프라인에서는 대체 글꼴로 보여요.</div>
    </div>
  </div>`;
  return openSheet({ title: '💻 PC 앱 설치 안내', html, wide: true, nested: true, id: 'pwa-guide-sheet' });
}

// v1.2.34 달력 테마 5종 — 설정 화면 미니 프리뷰 카드(7열 격자 · 월 표기 · 요일)
export function calThemeCardHTML(state) {
  const cur = normalizeCalTheme(state.settings.cal_theme);
  const wd = ['일', '월', '화', '수', '목', '금', '토'];
  const cell = (i) => `<i${[3, 10, 17, 21, 24].includes(i) ? ' class="on"' : ''}></i>`;
  const prev = {
    default: { m: '12월', wd }, wall: { m: '12月', wd: ['日', '月', '火', '水', '木', '金', '土'] },
    poster: { m: 'DEC.', wd: ['S', 'M', 'T', 'W', 'T', 'F', 'S'] }, monoha: { m: '12', wd }, gallery: { m: '12월', wd },
  };
  const meta = CAL_THEME_META.find(x => x.id === cur) || CAL_THEME_META[0];
  return `<div class="card set-card set-cal-theme-card" id="set-cal-theme-card">
    <div class="set-title">달력 테마</div>
    <div class="tiny muted">종이·격자·숫자 분위기 — 이 기기에만 적용돼요</div>
    <div class="cth-row" role="group" aria-label="달력 테마 5종">
      ${CAL_THEME_META.map(t => { const p = prev[t.id]; return `<button type="button" class="cth-card${cur === t.id ? ' active' : ''}" data-set-cal-theme="${t.id}" data-cal-theme="${t.id}" aria-pressed="${cur === t.id ? 'true' : 'false'}">
        <span class="cth-name">${esc(t.name)}</span>
        <span class="cth-prev" aria-hidden="true"><span class="cth-m">${esc(p.m)}</span><span class="cth-wd">${p.wd.map(w => `<span>${esc(w)}</span>`).join('')}</span><span class="cth-grid">${Array.from({ length: 28 }, (_, i) => cell(i)).join('')}</span></span>
      </button>`; }).join('')}
    </div>
    <div class="tiny muted cth-desc" data-cth-desc>${esc(meta.desc)}</div>
  </div>`;
}

export function openSettingsSheet(ctx) {
  let includeSensitive = false;
  const renderBody = (sheet) => {
    const st = store().state;
    const s = st.settings, p = st.profile;
    const sel = (v, cur) => String(cur) === String(v) ? ' selected' : '';
    const html = `<div class="stack">
      <div class="card set-card">
        <div class="set-title">테마 · 색</div>
        <div class="seg" role="group" aria-label="테마">
          <button type="button" class="${s.theme === 'light' ? 'active' : ''}" data-set-theme="light">☀️ 라이트</button>
          <button type="button" class="${s.theme === 'dark' ? 'active' : ''}" data-set-theme="dark">🌙 다크</button>
          <button type="button" class="${s.theme === 'system' ? 'active' : ''}" data-set-theme="system">🖥️ 시스템</button>
        </div>
        <div class="seg" role="group" aria-label="포인트 색">
          <button type="button" class="${s.accent !== 'emerald' ? 'active' : ''}" data-set-accent="coral">코랄</button>
          <button type="button" class="${s.accent === 'emerald' ? 'active' : ''}" data-set-accent="emerald">에메랄드</button>
        </div>
        <div class="set-row"><span class="small bold">달력 시작</span>
          <div class="seg" style="flex:0 0 150px" role="group" aria-label="달력 시작 요일">
            <button type="button" class="${s.week_start !== 'mon' ? 'active' : ''}" data-set-week-start="sun">일요일</button>
            <button type="button" class="${s.week_start === 'mon' ? 'active' : ''}" data-set-week-start="mon">월요일</button>
          </div>
        </div>
      </div>

      ${calThemeCardHTML(st)}

      <div class="card set-card">
        <div class="set-title">이름 · 사진</div>
        <div class="person-row">
          <div class="avatar lg" aria-hidden="true">${p.me_photo ? `<img src="${esc(p.me_photo)}" alt="">` : esc(memberInitial(p, 'me'))}</div>
          <div class="field grow" style="min-width:0"><label for="set-name-me">이름 1</label><input class="input" id="set-name-me" value="${esc(p.display_name_me || '')}" placeholder="예: 이름"></div>
          <button class="btn ghost sq" type="button" data-set-pick="me" style="flex:none">${esc(memberName(p, 'me'))} 사진</button>
        </div>
        <div class="person-row">
          <div class="avatar lg" aria-hidden="true">${p.wife_photo ? `<img src="${esc(p.wife_photo)}" alt="">` : esc(memberInitial(p, 'wife'))}</div>
          <div class="field grow" style="min-width:0"><label for="set-name-wife">이름 2</label><input class="input" id="set-name-wife" value="${esc(p.display_name_wife || '')}" placeholder="예: 이름"></div>
          <button class="btn ghost sq" type="button" data-set-pick="wife" style="flex:none">${esc(memberName(p, 'wife'))} 사진</button>
        </div>
        <input type="file" id="set-file-me" accept="image/*" class="hidden"><input type="file" id="set-file-wife" accept="image/*" class="hidden"><input type="file" id="set-file-cover" accept="image/*" class="hidden">
        <div class="row mt4" style="gap:6px"><button class="btn ghost sq" type="button" data-set-pick="cover">커버 사진 ${p.cover_photo ? '변경' : '추가'}</button>${p.cover_photo ? '<button class="btn ghost sq" type="button" data-set-clear="cover">제거</button>' : ''}<span class="tiny muted">이 기기에만</span></div>
      </div>

      <div class="card set-card">
        <div class="set-title">기본 정보</div>
        <div class="form-grid">
          <div class="field full"><label for="set-stage">자녀 계획</label><select class="input" id="set-stage">${Object.entries(STAGE_LABEL).map(([v, l]) => `<option value="${v}"${sel(v, p.child_stage)}>${l}</option>`).join('')}</select></div>
          <div class="field"><label for="set-edd">출산예정일</label>${dateInputHTML('set-edd', p.expected_due_date || '', { label: '출산예정일' })}</div>
          <div class="field"><label for="set-me-birth">${esc(memberName(p, 'me'))} 생년월일</label>${dateInputHTML('set-me-birth', p.me_birth_date || '', { label: memberName(p, 'me') + ' 생년월일' })}</div>
          <div class="field"><label for="set-wife-birth">${esc(memberName(p, 'wife'))} 생년월일</label>${dateInputHTML('set-wife-birth', p.wife_birth_date || '', { label: memberName(p, 'wife') + ' 생년월일' })}</div>
          <div class="field"><label for="set-work-me">${esc(memberName(p, 'me'))} 근무</label><select class="input" id="set-work-me">${Object.entries(WORK_LABEL).map(([v, l]) => `<option value="${v}"${sel(v, p.work_status_me)}>${l}</option>`).join('')}</select></div>
          <div class="field"><label for="set-work-wife">${esc(memberName(p, 'wife'))} 근무</label><select class="input" id="set-work-wife">${Object.entries(WORK_LABEL).map(([v, l]) => `<option value="${v}"${sel(v, p.work_status_wife)}>${l}</option>`).join('')}</select></div>
          <div class="field"><label for="set-housing">사는 집</label><select class="input" id="set-housing">${Object.entries(HOUSING_LABEL).map(([v, l]) => `<option value="${v}"${sel(v, p.housing_type)}>${l}</option>`).join('')}</select></div>
          <div class="field"><label for="set-hplan">이사 계획</label><select class="input" id="set-hplan"><option value=""${!p.housing_plan ? ' selected' : ''}>미정</option><option value="stay"${p.housing_plan === 'stay' ? ' selected' : ''}>지금 집 유지</option><option value="independent"${p.housing_plan === 'independent' ? ' selected' : ''}>독립·분가</option><option value="jeonse_move"${p.housing_plan === 'jeonse_move' ? ' selected' : ''}>전세 이사</option><option value="purchase"${p.housing_plan === 'purchase' ? ' selected' : ''}>매매</option></select></div>
          <div class="field"><label for="set-hreserve">이사 예비비 (월)</label><input class="input" id="set-hreserve" inputmode="numeric" data-money value="${p.transition_reserve_monthly != null ? Number(p.transition_reserve_monthly).toLocaleString('ko-KR') : ''}" placeholder="비워 두면 안 씀"></div>
          <div class="field"><label for="set-btarget">출산 준비 목표</label><input class="input" id="set-btarget" inputmode="numeric" data-money value="${p.birth_reserve_target != null ? Number(p.birth_reserve_target).toLocaleString('ko-KR') : ''}" placeholder="예: 검사·용품·조리원"></div>
          <div class="field"><label for="set-bsaved">출산 준비 모은 돈</label><input class="input" id="set-bsaved" inputmode="numeric" data-money value="${p.birth_reserve_saved != null ? Number(p.birth_reserve_saved).toLocaleString('ko-KR') : ''}" placeholder="원"></div>
          <div class="field"><label for="set-region">거주 지역</label><input class="input" id="set-region" value="${esc(p.region || '')}" placeholder="예: 경기도 ○○시"></div>
          <div class="field"><label for="set-gecko">게코 사육장</label><select class="input" id="set-gecko"><option value="paper"${sel('paper', p.gecko_enclosure_type)}>일반(키친타올)</option><option value="bioactive"${sel('bioactive', p.gecko_enclosure_type)}>자연형(바이오액티브)</option></select></div>
          <div class="field full"><label for="set-family-note">비공개 메모</label><input class="input" id="set-family-note" value="${esc(p.family_note || '')}" placeholder="집 관련 참고 메모"></div>
        </div>
        <div class="row" style="justify-content:flex-end"><button class="btn primary sq" type="button" data-set-save-profile>저장</button></div>
      </div>

      <div class="card set-card" id="set-budget-card">
        <div class="row between">
          <div>
            <div class="set-title">생활비 · 예비비</div>
            <div class="tiny muted">생활비 ${esc(fmtWon(s.living_budget || 0))} · 관리비 ${esc(fmtWon(s.housing_budget || 0))} · 의료비 예비비 ${esc(fmtWon(s.buffer_target || 0))} · 이사 예비비 ${esc(fmtWon(p.transition_reserve_monthly || 0))}</div>
          </div>
          <button class="btn soft sq" type="button" data-act="open-budget-edit">예산 수정 ›</button>
        </div>
      </div>

      <div class="card tight set-card">
        <div class="row between">
          ${(() => {
            const mm = getMacro(st), rg = regimeOf(mm), auto = getLatestMacro();
            const manual = hasManualMacro(st);
            const stamp = macroAutoStamp(auto);
            const parts = [];
            if (manual) parts.push('직접 입력');
            else if (stamp) parts.push(`자동 갱신 · ${stamp}`);
            parts.push(rg === 'unknown' ? '아직 안 넣었어요' : REGIME_LABEL[rg]);
            if (rg !== 'unknown' && mm.as_of) parts.push(mm.as_of);
            return `<div><div class="set-title">금리 · 물가</div><div class="tiny muted">${esc(parts.join(' · '))}</div></div>`;
          })()}
          <button class="btn ghost sq" type="button" data-act="open-macro">입력</button>
        </div>
      </div>

      <div class="card set-card">
        <div class="row between"><div class="set-title">앱 잠금</div><span class="badge ${s.pin_hash ? 'tone-ok' : 'tone-muted'}">${s.pin_hash ? '잠금 켜짐' : '잠금 꺼짐'}</span></div>
        <div class="row" style="gap:6px"><input class="input grow" id="set-pin" inputmode="numeric" maxlength="4" placeholder="4자리 숫자" type="password" autocomplete="off"><button class="btn soft sq" type="button" data-set-pin>${s.pin_hash ? '변경' : '켜기'}</button>${s.pin_hash ? '<button class="btn ghost sq" type="button" data-set-pin-off>끄기</button>' : ''}</div>
      </div>

      <div class="card set-card">
        <div class="row between"><div class="set-title">알림<span class="tiny muted" data-notify-limit style="margin-left:6px;font-weight:400">7일 이상 앱을 안 열면 알림 예약이 끊겨요</span></div><span class="small muted" id="set-notify-status" data-notify-platform="${notifyPlatform()}">${esc(notifyStatusText(notifyPermissionStatus()))}</span></div>
        <div class="row wrap" style="gap:6px"><button class="btn ghost sq" type="button" data-set-notify>알림 켜기</button><button class="btn ghost sq" type="button" data-set-notify-test>테스트 알림</button></div>
        <div class="notify-prefs">
          ${NOTIFY_PREF_META.map(m => `<label class="notify-pref"><input type="checkbox" data-notify-pref="${m.key}" ${notifyPrefs(st)[m.key] ? 'checked' : ''}><span class="np-label"><span class="np-name">${esc(m.label)}</span><span class="np-hint">${esc(m.hint)}</span></span></label>`).join('')}
        </div>
      </div>

      <div class="card set-card" id="set-records-card">
        <div class="set-title">기록장 이 기기 사용자</div>
        <div class="tiny muted">이 기기에서 기록장을 쓰는 사람이에요. 🔒 나만 보기는 이 이름으로 남긴 기록만 고를 수 있어요(기기마다 1회 선택 · 동기화 안 함).</div>
        <div class="seg" role="group" aria-label="기록장 이 기기 사용자">
          <button type="button" class="${s.records_self === 'me' ? 'active' : ''}" aria-pressed="${s.records_self === 'me' ? 'true' : 'false'}" data-set-records-self="me">${esc(memberName(p, 'me'))}</button>
          <button type="button" class="${s.records_self === 'wife' ? 'active' : ''}" aria-pressed="${s.records_self === 'wife' ? 'true' : 'false'}" data-set-records-self="wife">${esc(memberName(p, 'wife'))}</button>
        </div>
      </div>

      <div class="card set-card" id="set-meta-card">
        <div class="set-title">기록장 표지·정보 검색</div>
        <div class="tiny muted">제목만 넣으면 아래 키 없이도 무료 공개 검색(AniList · 위키백과 · TVMaze · Open Library 등)으로 표지를 찾아요. 키를 넣으면 정확도가 더 올라가고, 이 기기에만 저장돼요(동기화 안 함).</div>
        <div class="field"><label for="set-meta-worker">Worker 주소 <span class="tiny muted">(게임 Steam · 공연 KOPIS)</span></label><input class="input" id="set-meta-worker" value="${esc(s.meta_worker_url || '')}" placeholder="https://example.workers.dev" autocomplete="off"></div>
        <div class="field"><label for="set-meta-tmdb">TMDB API 키 <span class="tiny muted">(영화 · 드라마 · 애니메이션)</span></label><input class="input" id="set-meta-tmdb" type="password" value="${esc(s.meta_tmdb_key || '')}" placeholder="TMDB v4 Read Access Token" autocomplete="off"></div>
        <div class="field"><label for="set-meta-kakao">카카오 REST API 키 <span class="tiny muted">(책)</span></label><input class="input" id="set-meta-kakao" type="password" value="${esc(s.meta_kakao_key || '')}" placeholder="Kakao REST API 키" autocomplete="off"></div>
        <div class="row" style="justify-content:flex-end"><button class="btn soft sq" type="button" data-set-save-meta>저장</button></div>
      </div>

      <div class="card set-card" id="set-pc-card">
        <div class="set-title">PC 앱으로 설치 (Chrome · Edge)</div>
        <div class="tiny muted">PC 브라우저에서 락홈을 전용 앱 창으로 열 수 있어요. 같은 계정으로 Supabase 로그인하면 폰과 기록이 실시간으로 오가요.</div>
        <div class="row wrap mt4" style="gap:6px">
          <button class="btn soft sq" type="button" data-set-pwa-install>PC 앱 설치</button>
          <button class="btn ghost sq" type="button" data-set-pwa-guide>설치 안내</button>
        </div>
      </div>

      <div class="card set-card" id="set-backup-card">
        <div class="set-title">백업 · 불러오기</div>
        <label class="row small bold" style="gap:6px;min-height:44px"><input type="checkbox" id="set-include-sensitive" ${includeSensitive ? 'checked' : ''} style="width:20px;height:20px"> 비공개 메모 포함해서 내보내기</label>
        <div class="row wrap" style="gap:6px">
          <button class="btn soft sq" type="button" data-set-export>백업 파일 내보내기</button>
          <select class="input grow" id="set-import-mode" style="min-width:110px"><option value="merge" selected>빈 칸만 채우기</option><option value="replace">전체 바꾸기</option></select>
          <button class="btn primary sq" type="button" data-set-import>파일 고르기</button>
        </div>
        <div class="import-hint" id="set-import-hint" role="status" aria-live="polite">${esc(importModeHint('merge'))}</div>
        <div class="tiny muted">처음에 받은 데이터 파일(JSON)을 고르면 초기값이 한 번에 채워져요.</div>
        <div class="tiny muted" data-storage-usage>저장 공간 사용량 ${esc(storageUsageText())}</div>
        <input type="file" id="set-import-file" accept="*/*" class="hidden">
        <hr class="divider">
        <button class="btn danger sq" type="button" data-set-reset>삭제하고 빈 화면으로 초기화</button>
      </div>

      ${supabaseCardHTML(s)}

      <div class="card tight center tiny muted">락홈 v${esc(APP_VERSION)} · 이 기기에 저장${s.supabase.connected ? ' · Supabase 동기화 켜짐' : ' · Supabase 연결 안 함'}<br>비밀번호·카드번호 저장 안 함</div>
    </div>`;
    sheet.querySelector('.sheet-body').innerHTML = html;
  };

  openSheet({
    title: '⚙ 설정', html: '', wide: true,
    onMount(sheet) {
      renderBody(sheet);
      const q = s => sheet.querySelector(s);
      const reopenSupa = () => { renderBody(sheet); const d = sheet.querySelector('#set-supa-card'); if (d) { d.open = true; try { d.scrollIntoView({ block: 'nearest' }); } catch (e) {} } };
      const syncEng = syncEngineRef();
      let unsubSync = null;
      if (syncEng) unsubSync = syncEng.subscribe(() => {
        if (!document.body.contains(sheet)) { try { unsubSync && unsubSync(); } catch (e) {} unsubSync = null; return; }
        refreshSupaDom(sheet);
      });
      installNotifyHook((status) => {
        const el = q('#set-notify-status'); if (el) el.textContent = notifyStatusText(status);
        if (status === 'granted') { syncReminders(store().state); toast('알림을 켰어요'); }
      });
      // 폰 알림 설정 화면에서 돌아왔을 때 상태를 다시 읽어 표시
      const onNotifyFocus = () => {
        if (!document.body.contains(sheet)) { window.removeEventListener('focus', onNotifyFocus); return; }
        const perm = notifyPermissionStatus();
        const el = q('#set-notify-status'); if (el) el.textContent = notifyStatusText(perm);
        if (perm === 'granted') syncReminders(store().state);
      };
      window.addEventListener('focus', onNotifyFocus);
      const st = () => store();
      sheet.addEventListener('click', async (e) => {
        const t = e.target;
        const th = t.closest('[data-set-theme]');
        if (th) { st().state.settings.theme = th.dataset.setTheme; st().save('theme'); window.__rakhome.applyTheme(); window.__rakhome.refreshThemeFromSettings(); renderBody(sheet); return; }
        const ac = t.closest('[data-set-accent]');
        if (ac) { st().state.settings.accent = ac.dataset.setAccent; st().save('accent'); window.__rakhome.applyTheme(); window.__rakhome.refreshThemeFromSettings(); renderBody(sheet); return; }
        const ws = t.closest('[data-set-week-start]');
        if (ws) { st().state.settings.week_start = ws.dataset.setWeekStart === 'mon' ? 'mon' : 'sun'; st().save('week-start'); renderBody(sheet); toast(`달력 시작: ${st().state.settings.week_start === 'mon' ? '월요일' : '일요일'}`); return; }
        const cth = t.closest('[data-set-cal-theme]');
        if (cth) { const id = normalizeCalTheme(cth.dataset.setCalTheme); const changed = st().state.settings.cal_theme !== id; st().state.settings.cal_theme = id; st().save('cal-theme'); renderBody(sheet); const card = sheet.querySelector('#set-cal-theme-card'); if (card) { const b = card.querySelector(`[data-set-cal-theme="${id}"]`); if (b) { try { b.focus({ preventScroll: true }); } catch (err) {} } } toast(`달력 테마: ${(CAL_THEME_META.find(x => x.id === id) || CAL_THEME_META[0]).name}${changed ? '' : ' (이미 사용 중)'}`); return; }
        const pick = t.closest('[data-set-pick]');
        if (pick) { const k = pick.dataset.setPick; q(k === 'cover' ? '#set-file-cover' : k === 'me' ? '#set-file-me' : '#set-file-wife').click(); return; }
        const clr = t.closest('[data-set-clear]');
        if (clr) { st().state.profile.cover_photo = null; st().save('cover-clear'); renderBody(sheet); return; }
        if (t.closest('[data-set-save-profile]')) {
          const s = st().state; const p = s.profile;
          const stage = q('#set-stage').value;
          const edd = textOrNull(q('#set-edd').value);
          if (stage === 'pregnant' && !edd) { toast('임신 중이면 출산예정일(EDD)을 입력해 주세요'); return; }
          p.child_stage = stage; p.expected_due_date = stage === 'pregnant' ? edd : null;
          p.me_birth_date = textOrNull(q('#set-me-birth').value); p.wife_birth_date = textOrNull(q('#set-wife-birth').value);
          p.work_status_me = q('#set-work-me').value; p.work_status_wife = q('#set-work-wife').value;
          p.housing_type = q('#set-housing').value; p.housing_plan = textOrNull(q('#set-hplan').value);
          p.transition_reserve_monthly = numOrNull(q('#set-hreserve').value);
          p.birth_reserve_target = numOrNull(q('#set-btarget').value); p.birth_reserve_saved = numOrNull(q('#set-bsaved').value);
          p.region = textOrNull(q('#set-region').value);
          p.gecko_enclosure_type = q('#set-gecko').value;
          p.family_note = textOrNull(q('#set-family-note').value);
          p.display_name_me = textOrNull(q('#set-name-me').value); p.display_name_wife = textOrNull(q('#set-name-wife').value);
          if (p.region && !s.benefit_profile.region) {
            // 지역 표기 정규화: 입력한 시/군을 혜택 데이터(regions)의 지역명과 일치시켜 선택
            const opts = (getBenefitsData(st().state).regions || ['전국', '경기도']);
            const hit = opts.find(o => o !== '전국' && p.region.startsWith(o)) || (p.region.includes('경기도') ? '경기도' : '');
            if (hit) s.benefit_profile.region = hit;
          }
          st().save('profile'); renderBody(sheet); toast('프로필을 저장했어요');
          return;
        }
        if (t.closest('[data-set-pin]')) {
          const pin = q('#set-pin').value;
          if (!/^\d{4}$/.test(pin)) { toast('4자리 숫자를 입력해 주세요'); return; }
          const hash = await sha256Hex(pin + '|rakhome');
          st().state.settings.pin_hash = hash; sessionStorage.setItem('rakhome_unlocked', hash.slice(0, 16));
          st().save('pin'); renderBody(sheet); toast('PIN 잠금을 설정했어요');
          return;
        }
        if (t.closest('[data-set-pin-off]')) {
          st().state.settings.pin_hash = null; sessionStorage.removeItem('rakhome_unlocked'); st().save('pin-off'); renderBody(sheet); toast('잠금을 껐어요');
          return;
        }
        if (t.closest('[data-set-notify]')) {
          const perm = await requestNotifyPermission();
          const el = q('#set-notify-status'); if (el) el.textContent = notifyStatusText(perm);
          if (perm === 'granted') { syncReminders(st().state); sendTestNotification(); toast('알림을 켰어요'); }
          else if (perm === 'denied') toast('알림이 꺼져 있어요 — 폰 설정에서 켜 주세요');
          return;
        }
        if (t.closest('[data-set-notify-test]')) {
          const perm = notifyPermissionStatus();
          if (perm !== 'granted') { toast(notifyStatusText(perm)); return; }
          if (sendTestNotification()) toast('테스트 알림을 보냈어요'); else toast('알림을 보내지 못했어요');
          return;
        }
        const rself = t.closest('[data-set-records-self]');
        if (rself) {
          const v = rself.dataset.setRecordsSelf === 'wife' ? 'wife' : 'me';
          st().state.settings.records_self = v; st().save('records-self'); renderBody(sheet);
          toast(`기록장 이 기기 사용자: ${memberName(st().state.profile, v)}`);
          return;
        }
        if (t.closest('[data-set-save-meta]')) {
          const mm = st().state.settings;
          mm.meta_worker_url = textOrNull(q('#set-meta-worker').value);
          mm.meta_tmdb_key = textOrNull(q('#set-meta-tmdb').value);
          mm.meta_kakao_key = textOrNull(q('#set-meta-kakao').value);
          st().save('meta-settings'); renderBody(sheet); toast('검색 설정을 저장했어요');
          return;
        }
        if (t.closest('[data-set-pwa-install]')) {
          // v1.2.30: PC 앱 설치 — beforeinstallprompt 가 잡혀 있으면 바로 설치 창, 없으면 안내 시트
          const p = window.__pwaInstallPrompt;
          if (p && typeof p.prompt === 'function') { try { p.prompt(); } catch (e) {} window.__pwaInstallPrompt = null; toast('설치 창을 열었어요'); return; }
          openPwaGuide(); toast('PC Chrome·Edge에서 설치할 수 있어요'); return;
        }
        if (t.closest('[data-set-pwa-guide]')) { openPwaGuide(); return; }
        if (t.closest('[data-set-export]')) {
          const payload = st().exportPayload({ includeSensitive });
          const res = downloadText(`rakhome_backup_${todayKST()}.json`, JSON.stringify(payload, null, 2));
          if (res && res.android) toast(res.ok ? (res.message || '백업 파일을 내보냈어요') : '백업 파일을 저장하지 못했어요');
          else toast('백업 파일을 내보냈어요');
          return;
        }
        if (t.closest('[data-set-import]')) { q('#set-import-file').click(); return; }
        const testBtn = t.closest('[data-supa-test]');
        if (testBtn) {
          const url = q('#set-supa-url').value.trim(), key = q('#set-supa-key').value.trim();
          if (!url || !key) { toast('주소와 공개 키를 입력해 주세요'); return; }
          const msg = q('#supa-test-msg'); msg.textContent = '확인 중…';
          const res = await Supa.testConnection(url, key);
          msg.textContent = res.ok ? '연결 성공' : `실패: ${res.message || res.status}`;
          return;
        }
        if (t.closest('[data-supa-login]')) {
          const url = q('#set-supa-url').value.trim(), key = q('#set-supa-key').value.trim();
          const email = q('#set-supa-email').value.trim(), pw = q('#set-supa-pw').value;
          if (!url || !key) { toast('주소와 공개 키를 입력해 주세요'); return; }
          if (!email || !pw) { toast('이메일과 비밀번호를 입력해 주세요'); return; }
          const eng = syncEngineRef();
          if (!eng) { toast('동기화 엔진을 불러오지 못했어요'); return; }
          const msg = q('#supa-test-msg'); if (msg) msg.textContent = '로그인 중…';
          const res = await eng.connect({ url, anonKey: key, email, password: pw });
          if (!res.ok) { if (msg) msg.textContent = `실패: ${res.message || ''}`; toast(res.message || '연결하지 못했어요'); return; }
          if (res.mode === 'needs-choice') { openSupaChoiceSheet(eng, reopenSupa); return; }
          reopenSupa();
          toast(res.mode === 'downloaded' ? '서버 내용을 가져왔어요' : res.mode === 'uploaded' ? '이 기기 내용을 서버에 올렸어요' : '동기화를 시작했어요');
          return;
        }
        if (t.closest('[data-supa-sync]')) {
          const eng = syncEngineRef();
          if (!eng) { toast('동기화 엔진을 불러오지 못했어요'); return; }
          const msg = q('#supa-sync-msg'); if (msg) msg.textContent = '동기화 중…';
          const res = await eng.syncNow();
          if (msg) msg.textContent = res.ok ? '동기화했어요' : (res.message || '동기화하지 못했어요');
          toast(res.ok ? '지금 바로 동기화했어요' : (res.message || '동기화하지 못했어요'));
          refreshSupaDom(sheet);
          return;
        }
        if (t.closest('[data-supa-off]')) {
          confirmSheet({ title: '연결 해제', lines: ['자동 동기화만 멈추고 이 기기의 락홈 데이터는 그대로 남아요.', '다시 쓰려면 같은 주소·키·이메일로 로그인하면 돼요.'], confirmText: '연결 해제', tone: 'danger', onConfirm: async () => {
            const eng = syncEngineRef(); if (eng) await eng.disconnect();
            toast('연결을 해제했어요 — 이 기기에만 저장해요');
          } });
          return;
        }
        if (t.closest('[data-set-reset]')) {
          confirmSheet({ title: '모든 데이터 지우고 처음부터', lines: ['이 기기의 모든 락홈 데이터가 지워져요. 되돌릴 수 없어요.'], confirmText: '초기화', tone: 'danger', onConfirm: () => { st().reset(); window.__rakhome.applyTheme(); closeSheet(true); toast('초기화했어요'); } });
        }
      });
      sheet.addEventListener('change', async (e) => {
        const f = e.target;
        if (f.id === 'set-include-sensitive') { includeSensitive = f.checked; return; }
        if (f.id === 'set-import-mode') {
          const hint = q('#set-import-hint');
          if (hint) hint.textContent = importModeHint(f.value);
          return;
        }
        if (f.dataset && f.dataset.notifyPref) {
          const key = f.dataset.notifyPref;
          st().state.settings.notify_prefs = { ...notifyPrefs(st().state), [key]: !!f.checked };
          st().save('notify-prefs');
          syncReminders(st().state);
          return;
        }
        if (f.id === 'set-import-file' && f.files && f.files[0]) {
          // 전체 파일 고르기(*/*) — 내용을 먼저 검증하고, 기본은 비파괴 '빈 칸만 채우기'
          const file = f.files[0];
          const mode = q('#set-import-mode').value;
          try {
            const txt = await readFileText(file);
            let obj;
            try { obj = JSON.parse(txt); }
            catch (pe) { toast('JSON 파일을 읽지 못했어요. 락홈 백업 파일인지 확인해 주세요'); return; }
            if (!obj || typeof obj !== 'object' || Array.isArray(obj) || (!obj.state && !obj.data && !obj.schema)) {
              toast('락홈 백업 파일이 아니에요'); return;
            }
            if (mode === 'replace') {
              confirmSheet({
                title: '전체 바꾸기',
                lines: ['지금 기기의 락홈 데이터를 모두 지우고 이 파일로 바꿔요.', '바꾸기 전 상태는 자동으로 한 번 따로 보관해요.'],
                confirmText: '전체 바꾸기', tone: 'danger',
                onConfirm: () => {
                  st().importPayload(obj, { mode: 'replace' });
                  window.__rakhome.applyTheme(); window.__rakhome.refreshThemeFromSettings();
                  toast('파일을 불러왔어요');
                },
              });
              return;
            }
            st().importPayload(obj, { mode: 'merge' });
            window.__rakhome.applyTheme(); window.__rakhome.refreshThemeFromSettings();
            closeSheet(true);
            toast('빈 칸을 채웠어요');
          } catch (err) { toast('JSON을 읽지 못했어요: ' + (err.message || '')); }
          finally { try { f.value = ''; } catch (e2) {} }
          return;
        }
        if (f.id === 'set-file-me' || f.id === 'set-file-wife' || f.id === 'set-file-cover') {
          if (!f.files || !f.files[0]) return;
          const file = f.files[0];
          if (!isLikelyImageFile(file)) { toast('사진 파일만 넣을 수 있어요'); try { f.value = ''; } catch (e0) {} return; }
          try {
            const dataUrl = f.id === 'set-file-cover'
              ? await processImageCover(file, 720, 720, 0.82)
              : await processImageSquare(file, 512, 0.8);
            const s = st().state;
            const field = f.id === 'set-file-me' ? 'me_photo' : f.id === 'set-file-wife' ? 'wife_photo' : 'cover_photo';
            const prev = s.profile[field];
            s.profile[field] = dataUrl;
            const ok = st().save('photo');
            if (!ok) {
              // 저장 공간(쿼터) 초과 — 사진 변경 되돌리고 시트 유지
              s.profile[field] = prev;
              st().emit('photo-rollback');
              toast('저장 공간이 부족해요. 오래된 사진이나 백업을 정리해 주세요.');
              return;
            }
            window.__rakhome.refreshThemeFromSettings(); renderBody(sheet); toast('사진을 저장했어요');
          } catch (err) { console.warn('[rakhome] photo', err); toast(photoErrorMessage(err)); }
          finally { try { f.value = ''; } catch (e0) {} }   // v1.2.22: 처리 종료 후에만 입력을 비운다
        }
      });
    },
  });
}

// ── 홈 위젯 미리보기 & 구성 ───────────────────────────────
export function openWidgetsSheet(ctx) {
  let style = 'transparent';
  const snap = () => buildWidgetSnapshot(store().state);
  const previewHTML = () => {
    const s = snap();
    const up = s.widgets.upcoming_4x2, bg = s.widgets.budget_2x2, dd = s.widgets.dday_2x2, mo = s.widgets.month_4x4;
    const wcls = `widget-preview w-${style}`;
    const w = (extra = '') => style === 'dark' ? wcls : style === 'light' ? wcls : wcls;
    return `<div class="stack wg-keep">
      <div class="card soft tight small wg-keep">지금 데이터로 미리 보여줘요. <b>안드로이드 앱</b>은 <b>홈 화면 길게 누르기 → 위젯 → '락홈' 검색</b>으로 놓을 수 있어요. 아이폰은 단축어 앱에서 이 파일을 받아 표시할 수 있어요.</div>
      <div class="row wrap between" style="gap:6px"><div class="seg" style="max-width:300px;width:100%"><button type="button" class="${style === 'transparent' ? 'active' : ''}" data-wg-style="transparent">투명</button><button type="button" class="${style === 'light' ? 'active' : ''}" data-wg-style="light">라이트</button><button type="button" class="${style === 'dark' ? 'active' : ''}" data-wg-style="dark">다크</button></div><button class="btn primary sq" type="button" data-wg-export>위젯 파일 내보내기</button></div>
      <div class="small bold muted wg-keep">① 4×2 다가오는 4일 일정 + 오늘 지출·남은 생활비 + 빠른 입력</div>
      <div class="${w()}" data-widget="upcoming_4x2">
        <div class="row between"><b style="font-size:14px">${esc(up.title)}</b><span class="widget-sub">4×2</span></div>
        ${up.days.map(d => `<div class="widget-day"><b>${esc(d.label)}</b><span class="grow">${d.items.length ? d.items.map(i => esc(i.title)).join(' · ') : '<span class="widget-sub">일정 없음</span>'}${d.more ? ` <span class="widget-sub">+${d.more}</span>` : ''}</span></div>`).join('')}
        <div class="row between" style="margin-top:6px"><span class="widget-sub">오늘 지출 ${esc(fmtWon(up.today_spent))} · 남은 생활비 ${esc(fmtWon(up.remaining_living))}</span><span class="widget-chip">+ 빠른 입력</span></div>
      </div>
      <div class="wg-cols">
        <div class="wg-col"><div class="small bold muted wg-title">② 2×2 남은 생활비 · 예산</div>
          <div class="${w()} widget-2x2" data-widget="budget_2x2">
            <div><div class="widget-sub">${esc(bg.title)}</div><div class="widget-num">${esc(fmtWon(bg.remaining_living))}</div></div>
            <div><div class="progress"><i style="width:${Math.min(100, Math.max(0, bg.pct))}%"></i></div><div class="widget-sub" style="margin-top:4px"><span class="wg-line">예산 ${esc(fmtMan(bg.living_budget))} 중 ${bg.pct}% 사용</span><span class="wg-line">하루 ${esc(fmtMan(bg.per_day))} 가능</span></div></div>
          </div></div>
        <div class="wg-col"><div class="small bold muted wg-title">③ 2×2 임박 D-day</div>
          <div class="${w()} widget-2x2" data-widget="dday_2x2">
            <div><div class="widget-sub">${esc(dd.title)}</div></div>
            <div class="wg-dday-list">${dd.items.length ? dd.items.map(i => `<div class="wg-dday-row"><span class="wg-dday-title">${esc(i.title)}</span><span class="widget-chip">${esc(i.label || '')}</span></div>`).join('') : '<div class="widget-sub">임박 항목 없음</div>'}</div>
            <div class="widget-sub">${esc(s.generated_at)} 기준</div>
          </div></div>
      </div>
      <div class="small bold muted wg-title">④ 4×4 월간 달력 · 이번 주</div>
      <div class="${w()} widget-month" data-widget="month_4x4">
        <div class="wm-head-row"><div class="wm-head">${esc(mo.label)}</div>${mo.periodBadge ? `<span class="wm-period">${esc(mo.periodBadge)}</span>` : ''}</div>
        <div class="wm-grid">
          ${['일', '월', '화', '수', '목', '금', '토'].map((wd, i) => `<span class="wm-wd${i === 0 ? ' sun' : i === 6 ? ' sat' : ''}">${wd}</span>`).join('')}
          ${mo.days.slice(0, (mo.rows || 6) * 7).map(dd => {
            const band = dd.span ? ` band${dd.span === 'cont' ? ' cont' : ''}${dd.owner ? ' o-' + esc(dd.owner) : ''}` : '';
            const l1 = dd.span
              ? `<em class="wm-chip wm-c1${band}${dd.chipText ? ' on' : ''}">${esc(dd.chipText || '')}</em>`
              : (dd.chipText ? `<em class="wm-chip wm-c1 on${dd.owner ? ' o-' + esc(dd.owner) : ''}">${esc(dd.chipText)}</em>` : '<em class="wm-chip wm-c1"></em>');
            const l2 = dd.chip2 ? `<em class="wm-chip wm-c2 on${dd.owner2 ? ' o-' + esc(dd.owner2) : ''}">${esc(dd.chip2)}</em>` : '';
            return `<span class="wm-day${dd.inMonth ? '' : ' out'}${dd.isToday ? ' today' : ''}${dd.isHoliday ? ' hol' : ''}${dd.isSun ? ' sun' : ''}${dd.isSat ? ' sat' : ''}${dd.span ? ' span ' + dd.span + ' o-' + esc(dd.owner || 'shared') : ''}"><b class="wm-num">${dd.d}</b>${l1}${l2}</span>`;
          }).join('')}
        </div>
        ${(mo.rows || 6) === 6 ? '' : (() => {
          const maxW = (mo.rows || 6) === 5 ? 2 : 5;
          const evs = mo.weekEvents.slice(0, maxW);
          const extra = Math.max(0, (mo.weekTotal || mo.weekEvents.length) - evs.length);
          const head = `<div class="wm-week-head">이번 주</div>`;
          if (!evs.length) return `${head}<div class="widget-sub">이번 주 일정이 없습니다</div>`;
          return `${head}${evs.map((ev, i) => `<div class="wm-ev"><span class="wm-ev-date">${esc(ev.dateLabel)}</span>${esc(ev.title)}${ev.time ? `<span class="wm-ev-time">${esc(ev.time)}</span>` : ''}${(i === evs.length - 1 && extra > 0) ? `<span class="wm-ev-more"> 외 ${extra}건</span>` : ''}</div>`).join('')}`;
        })()}
        <div class="row between" style="margin-top:6px"><span class="widget-sub">오늘 지출 ${esc(fmtWon(up.today_spent))} · 남은 생활비 ${esc(fmtWon(up.remaining_living))}</span><span class="widget-chip">+ 빠른 입력</span></div>
      </div>
      <div class="tiny muted wg-keep">테마는 위 미리보기 배경만 바꿔요. 위젯 색은 앱의 테마·포인트 색(코랄/에메랄드)을 따릅니다.</div>
    </div>`;
  };
  openSheet({
    title: '📱 홈 위젯 미리보기 & 구성', html: '', wide: true,
    onMount(sheet) {
      const paint = () => { sheet.querySelector('.sheet-body').innerHTML = previewHTML(); };
      paint();
      sheet.addEventListener('click', (e) => {
        const sb = e.target.closest('[data-wg-style]');
        if (sb) { style = sb.dataset.wgStyle; paint(); return; }
        if (e.target.closest('[data-wg-export]')) {
          downloadText('widget-snapshot.json', JSON.stringify(snap(), null, 2));
          toast('위젯 파일을 내보냈어요');
        }
      });
    },
  });
}

export const actions = {
  'open-search': (ds, el, e, ctx) => { openSearchSheet(ctx); },
  'open-budget-edit': () => { import('./tabs-assets.js').then(m => m.openBudgetEditSheet(store().state)); },
  'open-benefits': (ds, el, e, ctx) => { const st = store(); openBenefitsSheet(st.state, ctx); },
  'open-widgets': (ds, el, e, ctx) => { openWidgetsSheet(ctx); },
  'drawer-notes': () => openNotesSheet('home'),
  'drawer-clinic': () => openNotesSheet('clinic'),
  'drawer-gifts': () => openGiftsSheet(),
  'drawer-benefitlist': () => openRemindersSheet('benefit'),
  'drawer-season': () => openRemindersSheet('season'),
  'drawer-reminders': () => openRemindersSheet('admin'),
  'drawer-decisions': () => openDecisionsSheet(),
  'drawer-goals': () => openGoalsSheet(),
  'drawer-shopping': () => { closeSheet(true); if (window.__rakhome && window.__rakhome.store) { store().state.settings.care_filter = 'shopping'; store().save('care-filter'); window.__rakhome.store.emit('rerender'); } const ev = new CustomEvent('rakhome:tab', { detail: 'care' }); document.querySelector('.nav-btn[data-tab="care"]')?.click(); },
  'open-macro': () => openMacroSheet(),
  'open-records': (ds, el, e, ctx) => { if (ctx && ctx.switchTab) ctx.switchTab('records'); else import('./records.js').then(m => m.openRecordsSheet(ctx)); },
  'open-baby-journal': () => { import('./baby.js').then(m => m.openBabyJournalSheet()); },
};
