// ② 캘린더 · 가계부 (통합) — 요약 바 · 필터 4 · 3단 슬롯 달력 · 상세 패널 · 통계 드릴다운 · 관리비 분석
import {
  esc, fmtWon, fmtMan, fmtCellAmount, fmtSignedMan, todayKST, currentMonthKST, prettyDate, weekdayKR,
  monthRange, addMonths, monthOf, parseDate, diffDays, ddayInfo, fmtDateUTC, uid, numOrNull, textOrNull, fmtPct,
  memberName, ownerName, processImageSquare, isLikelyImageFile, photoErrorMessage, photoErrorShort, dateInputHTML, timeInputHTML, enableDragSort, reorderSubset,
  addDays, eventSpanDays, eventCovers, eventEndDate, HOLIDAYS, visibleAppliances,
  CAL_THEME_IDS, normalizeCalTheme, ganjiYear, lunarDate, solarTerm, fmtKoDate, fmtKoDateNB, fmtKoRange, fmtKoMonth,
} from './util.js';
import { renderPolaroid, exportPolaroidPng } from './polaroid.js';
import { openLightbox } from './lightbox.js';
import { groupRepCategory } from './categories.js';
import { polaroidDateText } from './polaroid-theme.js';
import {
  getTxSums, getMonthIncome, getLivingBudget, getActivePlan, getUpcoming,
  catById, categoryLabel, ensureCategory, monthlyAmount,
  isRecurringEntryDone, isBillPaid, syncBillFromEvent,
} from './engine.js';
import { openSheet, closeSheet, toast, confirmSheet } from './ui.js';
import { iconSvg } from './icons.js';
import { openScanModal } from './scan.js';
import { openBenefitsSheet } from './views-extra.js';
import { openSpendChartSheet } from './spend-chart.js';
import { computeCycleAnalysis, cycleCalendarMap } from './cycle.js';
import { LEAVE_KIND_LABEL } from './engine.js';
import { calendarCellTitle, LONG_PERIOD_MIN_DAYS, leaveSpanDays, longLeaveBadges, isMultiDayEvent, isLongEvent, longEventBadges } from './widgets.js';

export { HOLIDAYS } from './util.js';

let statsSeg = 'expense'; // 지출 | transfer | income
enableDragSort('day-events', (ids) => {
  const st = window.__rakhome && window.__rakhome.store; if (!st) return;
  st.state.events = reorderSubset(st.state.events || [], ids);
  st.save('event-order');
});
let statsOpen = false;
let selGroup = null; // {type, group}
let selGroupOpen = null;
// v1.2.12: 기능 찾기의 '월 통계' 결과에서 통계 카드를 펼친 채로 달력 탭을 연다
export function setCalendarStatsOpen(v) { statsOpen = !!v; selGroup = null; }

const OWNER_CLASS = { me: 'me', wife: 'wife', shared: 'shared' };
const FILTER_LABEL = { all: '전체', event: '일정', ledger: '가계부', plan: '예정' };

// 날짜별 추억(폴라로이드 사진·일기)
function memoriesByDay(state, month) {
  const map = {};
  for (const m of (state.memories || [])) {
    if (monthOf(m.date) !== month) continue;
    (map[m.date] = map[m.date] || []).push(m);
  }
  return map;
}

function catType(kind) { return kind === 'income' ? 'income' : kind === 'transfer' ? 'transfer' : 'expense'; }

// v1.2.21: 분류 이름이 항목 이름에 이미 들어 있으면(분리수거 · 분리수거 배출) 한 번만 — engine.js·tabs-care.js와 같은 규칙
function careLabel(group, name) {
  const g = String(group || ''), n = String(name || '');
  return g && !n.startsWith(g) ? `${g} ${n}` : n;
}

// 날짜별 예정(구독·이체·케어) 목록
function planItemsByDay(state, month) {
  const map = {};
  const add = (date, label, cls) => {
    if (!date || monthOf(date) !== month) return;
    (map[date] = map[date] || []).push({ label, cls });
  };
  const { days } = monthRange(month);
  // v1.2.11: 홈 '임박' 시트에서 완료 체크된 결제일·만기·해지·관리비는 달력 '예정' 칩에서도 즉시 빠진다
  for (const r of state.recurring) {
    if (r.status === 'canceled') continue;
    if (r.status === 'active' && r.pay_day) {
      const d = Math.min(r.pay_day, days);
      const payDate = `${month}-${String(d).padStart(2, '0')}`;
      if (!isRecurringEntryDone(r, 'payment', payDate)) add(payDate, `${r.name} 결제`, 'plan');
    }
    if (r.status === 'active' && r.due_date && !isRecurringEntryDone(r, 'maturity', r.due_date)) add(r.due_date, `${r.name} 만기·갱신`, 'plan');
    const sub = state.subscriptions[r.id];
    if (r.status === 'cancel_planned' && sub && sub.cancel_effective_on && !isRecurringEntryDone(r, 'cancel', sub.cancel_effective_on)) add(sub.cancel_effective_on, `${r.name} 해지`, 'plan');
  }
  for (const c of state.consumables) if (c.care_type === 'fabric' && c.next_due_on) add(c.next_due_on, `${c.name} 세탁`, 'plan');
  // v1.2.16: 숨긴 가전 4종(정수기·찜기·휴지통·큐커)은 달력 예정에도 넣지 않는다
  for (const ap of visibleAppliances(state)) {
    if (ap.status !== 'active') continue;
    for (const tk of (ap.tasks || [])) if (tk.next_due_on) add(tk.next_due_on, careLabel(ap.kind, tk.name), 'plan');
  }
  for (const hc of state.home_care) if (hc.next_due_on) add(hc.next_due_on, careLabel(hc.group_name, hc.name), 'plan');
  for (const b of state.utility_bills) if (b.due_date && !isBillPaid(state, b)) add(b.due_date, `${b.billing_month} 관리비 납부`, 'plan');
  for (const r of state.reminders) if (!r.done && r.due_date && r.kind !== 'benefit' && r.kind !== 'season') add(r.due_date, r.title, 'plan');
  if (state.profile.child_stage === 'pregnant' && state.profile.expected_due_date) add(state.profile.expected_due_date, '출산예정일', 'plan');
  // v1.2.22: 로봇청소기 자동 청소 루틴 제거 — robot_routines 데이터는 보존하되 달력 예정에 넣지 않는다
  return map;
}

function eventsByDay(state, month) {
  // v1.2.8 — 연속 일정은 기간의 모든 날짜에 들어간다(칸에서는 2~14일은 바, 15일+는 배지/시작·끝 칩)
  const map = {};
  for (const ev of (state.events || [])) {
    if (!ev || !ev.date) continue;
    // v1.2.11: 완료 체크된 일정은 달력 칸(칩·바·긴 기간 배지)에서 빠진다 — 상세 패널에는 취소선으로 남는다
    if (ev.done) continue;
    const end = eventEndDate(ev);
    if (eventSpanDays(ev) === 1) {
      if (monthOf(ev.date) === month) (map[ev.date] = map[ev.date] || []).push(ev);
      continue;
    }
    let ds = ev.date;
    for (let guard = 0; guard < 400 && ds && ds <= end; guard++) {
      if (monthOf(ds) === month) (map[ds] = map[ds] || []).push(ev);
      ds = addDays(ds, 1);
    }
  }
  return map;
}

// v1.2.7 — 기간 일정을 길이로 나눈다: 긴 기간(15일+)은 칸에 매일 반복하지 않고 달력 위 1줄 슬림 배지로,
//  짧은 다일(2~14일)은 시작일 칸에만 칩 + 이어지는 날 칸 아래 얇은 선, 단발은 칸 안 텍스트 칩으로.
function leaveLayout(state, month, today) {
  const { days } = monthRange(month);
  const mStart = `${month}-01`, mEnd = `${month}-${String(days).padStart(2, '0')}`;
  const out = { longStart: {}, longEnd: {}, shortStart: {}, shortEnd: {}, shortCover: {}, hasLeave: false, longBadges: [] };
  for (const l of (state.leave_periods || [])) {
    if (!l || (!l.start_date && !l.end_date)) continue;
    const s = l.start_date || '0000-01-01';
    const e = l.end_date || '9999-12-31';
    if (s > mEnd || e < mStart) continue;
    out.hasLeave = true;
    const label = LEAVE_KIND_LABEL[l.kind] || '휴직';
    const memberLabel = memberName(state.profile, l.member);
    const item = { id: l.id, member: l.member, kind: l.kind, label, memberLabel, start_date: l.start_date, end_date: l.end_date };
    if (leaveSpanDays(l) >= LONG_PERIOD_MIN_DAYS) {
      if (l.start_date && monthOf(l.start_date) === month) (out.longStart[l.start_date] = out.longStart[l.start_date] || []).push(item);
      if (l.end_date && monthOf(l.end_date) === month) (out.longEnd[l.end_date] = out.longEnd[l.end_date] || []).push(item);
      continue;
    }
    if (l.start_date && l.end_date && l.end_date > l.start_date) {
      if (monthOf(l.start_date) === month) (out.shortStart[l.start_date] = out.shortStart[l.start_date] || []).push(item);
      if (monthOf(l.end_date) === month) (out.shortEnd[l.end_date] = out.shortEnd[l.end_date] || []).push(item);
      for (let d = 1; d <= days; d++) {
        const ds = `${month}-${String(d).padStart(2, '0')}`;
        if (ds >= l.start_date && ds <= l.end_date) (out.shortCover[ds] = out.shortCover[ds] || []).push(item);
      }
    } else {
      const ds = l.start_date || l.end_date;
      if (ds && monthOf(ds) === month) (out.shortStart[ds] = out.shortStart[ds] || []).push(item);
    }
  }
  out.longBadges = longLeaveBadges(state, today, month);
  return out;
}
function leaveCovering(state, date) {
  return (state.leave_periods || []).filter(l => {
    if (!l.start_date && !l.end_date) return false;
    if (l.start_date && date < l.start_date) return false;
    if (l.end_date && date > l.end_date) return false;
    return true;
  });
}

// v1.2.7 — 달력 칸 텍스트 칩 목록.
//  우선순위: 1) 예정(결제·만기)과 시간 있는 일정 → 2) 시간 없는 단발 일정·휴직 시작/끝 → 3) 짧은 다일 일정.
//  같은 순위 안에서는 시간순, 다음으로 소유자 순서(공동 → 나 → 배우자).
//  긴 기간(15일+) 일정은 진행 중인 날짜에 칩을 반복하지 않는다 (상단 슬림 배지가 담당).
// v1.2.20 — 달력 칸 텍스트 칩 목록 (일정 모드 = 일정 + 흡수된 예정).
//  우선순위: 1) 시간 있는 일정 → 2) 시간 없는 단발 일정·휴직 시작/끝 → 3) 짧은 다일 일정 → 4) 예정(구독·카드·케어·관리비·알림, 회색 칩).
//  같은 순위 안에서는 시간순, 다음으로 소유자 순서(공동 → 나 → 배우자).
//  긴 기간(15일+) 일정은 진행 중인 날짜에 칩을 반복하지 않는다 (상단 슬림 배지가 담당).
export function calendarChipItems(state, date, data) {
  const { evMap, planMap, filter, leaveLayout: ll, profile, evLongStart, evLongEnd } = data;
  const mode = data.mode || (filter === 'ledger' ? 'ledger' : 'event');
  if (mode === 'ledger') return [];
  const items = [];
  const seen = new Set();
  // v1.2.19(최종검수): 줄인 제목만으로 중복을 판정하면 '하늘 운동'·'바다 운동'처럼 칸 제목이 같아지는 다른 일정이 합쳐져 사라진다.
  //  중복 키는 분류(cls)+원제목(full)으로 잡고, 예정과 일정의 같은 제목 병합(관리비 예정↔관리비 일정)만 유지한다.
  const planTitles = new Set();
  const add = (it) => {
    const short = String(it.title || '').replace(/\s+/g, '');
    const key = `${it.cls}|${String(it.full || it.title).replace(/\s+/g, '')}`;
    if (!short || seen.has(key) || (it.kind === 'event' && planTitles.has(short))) return;
    seen.add(key);
    if (it.kind === 'plan') planTitles.add(short);
    items.push(it);
  };
  const ownerRank = { shared: 0, me: 1, wife: 2 };
  // v1.2.20: 예정(구독·카드·케어·관리비·알림)은 「일정」 모드 칸에 회색 칩(care)으로 흡수한다
  for (const p of (planMap[date] || [])) {
    if (p.cls !== 'plan') continue;
    add({ kind: 'plan', cls: 'care', rank: 3, time: '', ownerRank: 0, title: calendarCellTitle(p.label, profile, 10) || '예정', full: p.label });
  }
  const evs = (evMap[date] || []).slice().sort((a, b) => {
    const ta = a.time ? String(a.time) : '99:99', tb = b.time ? String(b.time) : '99:99';
    return ta.localeCompare(tb) || (ownerRank[a.owner] ?? 1) - (ownerRank[b.owner] ?? 1);
  });
  for (const ev of evs) {
    // v1.2.8: 2~14일 연속 일정은 아래 '연속 바'가 그리고, 15일 이상 긴 기간은 아래 시작/끝 칩으로만 표시한다
    if (isMultiDayEvent(ev) || isLongEvent(ev)) continue;
    add({ kind: 'event', cls: OWNER_CLASS[ev.owner] || 'shared', rank: ev.time ? 0 : 1, time: ev.time || '', ownerRank: ownerRank[ev.owner] ?? 1, title: calendarCellTitle(ev.title, profile, 10), full: ev.title, timed: !!ev.time });
  }
  for (const l of (ll.longStart[date] || [])) add({ kind: 'leave', cls: 'leave', rank: 1, time: '', ownerRank: 0, title: '휴직 시작', full: `${l.memberLabel} ${l.label} 시작` });
  for (const l of (ll.longEnd[date] || [])) add({ kind: 'leave', cls: 'leave', rank: 1, time: '', ownerRank: 0, title: '휴직 끝', full: `${l.memberLabel} ${l.label} 종료` });
  for (const l of (ll.shortStart[date] || [])) add({ kind: 'leave', cls: 'leave', rank: 2, time: '', ownerRank: 0, title: calendarCellTitle(l.label, profile, 10) || '휴직', full: `${l.memberLabel} ${l.label} 시작` });
  // v1.2.8: 15일 이상 긴 기간 일정(휴직과 같은 규칙) — 시작일·종료일 칸에만 짧은 칩
  for (const e of ((evLongStart || {})[date] || [])) add({ kind: 'event', cls: OWNER_CLASS[e.owner] || 'shared', rank: 1, time: '', ownerRank: ownerRank[e.owner] ?? 1, title: calendarCellTitle(e.title, profile, 10) || '시작', full: `${e.title} 시작` });
  for (const e of ((evLongEnd || {})[date] || [])) add({ kind: 'event', cls: OWNER_CLASS[e.owner] || 'shared', rank: 1, time: '', ownerRank: ownerRank[e.owner] ?? 1, title: '끝', full: `${e.title} 종료` });
  items.sort((a, b) => a.rank - b.rank || String(a.time || '99:98').localeCompare(String(b.time || '99:98')) || a.ownerRank - b.ownerRank);
  return items;
}

// v1.2.8 — 연속(2~14일) 일정 바: 한 칸 안의 조그만 조각이지만 칸 여백을 넘어 이어져 한 줄 띠처럼 보인다.
//  · 시작 칸과 주 첫 칸(col 0)에만 제목 라벨, 중간/끝 칸은 색 띠만
//  · 같은 칸에 바가 있으면 바가 항상 첫 줄(들)을 차지한다
export function calendarBarItems(state, date, data) {
  const { evMap, filter, profile } = data;
  const mode = data.mode || (filter === 'ledger' ? 'ledger' : 'event');
  if (mode !== 'event') return [];
  const col = (data.colMap && data.colMap[date] != null) ? data.colMap[date] : 0;
  const ownerRank = { shared: 0, me: 1, wife: 2 };
  const list = (evMap[date] || []).filter(ev => isMultiDayEvent(ev)).slice().sort((a, b) =>
    String(a.date).localeCompare(String(b.date)) || (ownerRank[a.owner] ?? 1) - (ownerRank[b.owner] ?? 1) || String(a.title || '').localeCompare(String(b.title || '')));
  return list.slice(0, 2).map(ev => {
    const end = eventEndDate(ev);
    const label = ev.date === date || col === 0;
    return {
      id: ev.id,
      cls: OWNER_CLASS[ev.owner] || 'shared',
      label,
      text: label ? (calendarCellTitle(ev.title, profile, 10) || '일정') : '',
      title: `${ev.title} (${String(ev.date).slice(5).replace('-', '/')}~${String(end).slice(5).replace('-', '/')}, ${eventSpanDays(ev)}일)`,
      leftCont: date > ev.date && col > 0,
      rightCont: date < end && col < 6,
    };
  });
}

// v1.2.20 — 칸(일정 모드: 날짜 원 + 칩/연속 바 + 하단 주기 띠 · 가계부 모드: 날짜 원 + 금액)
//  · 오늘 = 테두리 원, 선택 = 채움 원(검정/다크 흰색), 오늘+선택 = 강조색 채움 원 — 지름 20px로 두 자리 숫자(29·16)도 겹침 0
function renderCalendarCell(state, date, inMonth, today, data, opt = {}) {
  const { sums, filter, selected, leaveLayout: ll, cycleMap, showCycle, memMap, narrow } = data;
  const mode = data.mode || (filter === 'ledger' ? 'ledger' : 'event');
  const dnum = +date.slice(8, 10);
  const isWall = data.calTheme === 'wall'; // v1.2.34: 옛날 벽걸이 테마 — 음력·24절기 표시
  const lunar = isWall ? lunarDate(date) : null;
  const term = isWall ? solarTerm(date) : '';
  const dt = parseDate(date);
  const dow = dt ? dt.getUTCDay() : 0;
  const hol = HOLIDAYS[date];
  const interactive = data.slotInteractive !== false; // v1.2.21: 옆 달 슬롯은 장식용 — 클릭·선택 표시 없음
  const isToday = date === today;
  const isSel = interactive && date === selected;
  const actAttrs = interactive ? ` data-act="cal-select" data-date="${date}"` : ' tabindex="-1"';
  const cyc = showCycle ? (cycleMap[date] || []) : [];
  const day = sums.byDay[date] || { exp: 0, inc: 0, count: 0 };
  const dcls = `${hol ? 'hol' : dow === 0 ? 'sun' : dow === 6 ? 'sat' : ''}`;
  // v1.2.33: 종료일 없이 추정한 생리일(est)은 실제 생리일(진한 분홍 띠·진한 칸)과 구분해 예정일과 같은 연한 파스텔 톤(predicted-day)으로 칠한다
  const dayPeriods = cyc.filter(c => c.type === 'period');
  const dayActualPeriod = dayPeriods.some(c => !c.est);
  const cycCls = (dayActualPeriod || cyc.some(c => c.type === 'predicted')) ? ' period-day' : dayPeriods.length ? ' predicted-day' : cyc.some(c => c.type === 'fertile') ? ' fertile-day' : cyc.some(c => c.type === 'ovulation' || c.type === 'ovulation_confirmed') ? ' ovul-day' : '';
  const cls = `cal-cell${inMonth ? '' : ' out'}${isToday ? ' today' : ''}${isSel ? ' sel' : ''}${cycCls}${opt.inSelWeek ? ' in-sel-week' : ''}${opt.hide ? ' cal-hide' : ''}`;
  const selAria = isSel ? ' aria-pressed="true"' : '';

  if (mode === 'ledger') {
    let amt = '';
    if (inMonth) {
      if (day.exp > 0) amt = `<span class="cal-amt exp">${day.inc > 0 ? '<i class="cal-incdot" aria-hidden="true"></i>' : ''}${esc(fmtCellAmount(-day.exp, narrow))}</span>`;
      else if (day.inc > 0) amt = `<span class="cal-amt inc">${esc(fmtCellAmount(day.inc, narrow))}</span>`;
    }
    const bits = [date];
    if (hol) bits.push(hol);
    if (inMonth && day.exp > 0) bits.push(`지출 ${fmtWon(day.exp)}`);
    if (inMonth && day.inc > 0) bits.push(`입금 ${fmtWon(day.inc)}`);
    return `<button type="button" class="${cls}"${actAttrs} aria-label="${esc(bits.join(' · '))}"${selAria}>
    <span class="cal-top"><span class="cal-d ${dcls}">${dnum}</span></span>${amt}
  </button>`;
  }

  // 일정 모드 점 — 주기(생리·가임기·배란)는 아래 3px 띠로, 점은 관계일·피임약·추억만
  const dots = [];
  const addDot = (c, label = '') => { if (!dots.some(d => d.cls === c)) dots.push({ cls: c, label }); };
  if (memMap && memMap[date] && memMap[date].length) addDot('memory', '추억');
  if (cyc.some(c => c.type === 'intimacy')) addDot('intimacy', '관계일');
  if (cyc.some(c => c.type === 'pill_day' || c.type === 'pill_off')) addDot('pill', '피임약');
  const dotsHTML = dots.length ? `<span class="cal-dots">${dots.slice(0, 4).map(d => `<span class="dot ${d.cls}"${d.label ? ` aria-label="${d.label}"` : ''}></span>`).join('')}</span>` : '';

  // v1.2.31 하단 주기 연결 바 — 생리·생리 예정·추정·가임기 실선 연결 바 · 배란(연보라 짧은 막대)
  //  · v1.2.33: 예정·추정 생리도 점선 무늬 없이 매끈한 실선 바로 이어지고, 실제 생리일(진한 분홍)과 예정·추정일(연한 파스텔 분홍)은 색 진하기로 구분한다
  //  · 같은 종류가 옆 칸(같은 주 안)에 이어지면 칸 경계까지 붙여 끊김 없는 연결 바를 만든다(주가 바뀌면 새 줄에서 둥글게 시작 · 마지막 칸은 둥글게 끝난다)
  let bandType = '';
  if (cyc.some(c => c.type === 'period')) bandType = 'period';
  else if (cyc.some(c => c.type === 'predicted')) bandType = 'pred';
  else if (cyc.some(c => c.type === 'ovulation' || c.type === 'ovulation_confirmed')) bandType = 'ovul';
  else if (cyc.some(c => c.type === 'fertile')) bandType = 'fertile';
  let bandHTML = '';
  if (bandType) {
    const col = (data.colMap && data.colMap[date] != null) ? data.colMap[date] : 0;
    const prev = showCycle ? (cycleMap[addDays(date, -1)] || []) : [];
    const next = showCycle ? (cycleMap[addDays(date, 1)] || []) : [];
    const hasBandType = (arr, t) => t === 'period' ? arr.some(c => c.type === 'period')
      : t === 'pred' ? arr.some(c => c.type === 'predicted')
      : t === 'fertile' ? arr.some(c => c.type === 'fertile') && !arr.some(c => c.type === 'ovulation' || c.type === 'ovulation_confirmed')
      : false;
    if (bandType === 'period' || bandType === 'pred' || bandType === 'fertile') {
      const l = hasBandType(prev, bandType) && col !== 0;
      const r = hasBandType(next, bandType) && col !== 6;
      const estOnly = bandType === 'period' && dayPeriods.length > 0 && !dayActualPeriod; // 추정 생리일(종료일 없는 기록) — 점선 대신 연한 파스텔 실선
      bandHTML = `<span class="cal-band ${bandType}${estOnly ? ' est' : ''}${l ? ' l' : ''}${r ? ' r' : ''}" aria-hidden="true"></span>`;
    } else bandHTML = `<span class="cal-band ${bandType}" aria-hidden="true"></span>`;
  }

  const bars = calendarBarItems(state, date, data);
  const items = calendarChipItems(state, date, data);
  const maxLines = data.collapsed ? 1 : (data.maxLines || 3); // v1.2.39(클로드 검수): 한 주 1줄(확대·한 주 보기)에서는 칩 1줄만 — 두 번째 칩이 잘리지 않고 '+N'은 나머지 개수 그대로
  const lineBudget = maxLines - (bandType ? 1 : 0);
  const barShown = bars.slice(0, lineBudget);
  const cap = Math.max(0, lineBudget - barShown.length);
  const shown = items.slice(0, cap);
  // (2차 검수 반영) 줄이 모자라 잘린 연속 바도 '+N'에 포함
  const rest = (bars.length - barShown.length) + (items.length - shown.length);
  const barsHTML = barShown.map(b => `<span class="cal-bar ${b.cls}${b.leftCont ? ' bl' : ''}${b.rightCont ? ' br' : ''}${b.label ? '' : ' n'}" title="${esc(b.title)}">${b.label ? esc(b.text) : ''}</span>`).join('');
  const chipsHTML = shown.map(it => `<span class="cal-chip ${it.cls}${it.timed ? ' timed' : ''}" title="${esc(it.full || it.title)}"><span class="cci-t">${esc(it.title)}</span></span>`).join('');
  const inner = barsHTML + chipsHTML;
  const topMore = rest > 0 ? `<span class="cal-top-more" aria-label="외 ${rest}개">+${rest}</span>` : '';
  // 짧은 다일 휴직이 이어지는 날 — 칸 아래 얇은 색 선
  const multiHTML = ((ll.shortCover[date] || []).length) ? '<span class="cal-multi" aria-hidden="true"></span>' : '';

  // 날짜 버튼 aria-label: 보이는 칩·연속 바·외 N개·점 요약
  const shownTitles = [...barShown.filter(b => b.label && b.text).map(b => b.text), ...shown.map(it => it.title)].filter(Boolean);
  const dotLabels = dots.map(d => d.label).filter(Boolean);
  // v1.2.33: 하단 주기 연결 바도 aria-label 에 담는다(생리 · 생리 추정 · 생리 예정 · 가임기 · 배란)
  const bandLabels = [];
  if (cyc.some(c => c.type === 'period' && !c.est)) bandLabels.push('생리');
  if (cyc.some(c => c.type === 'period' && c.est)) bandLabels.push('생리 추정');
  if (cyc.some(c => c.type === 'predicted')) bandLabels.push('생리 예정');
  if (cyc.some(c => c.type === 'ovulation_confirmed')) bandLabels.push('배란 확인');
  else if (cyc.some(c => c.type === 'ovulation')) bandLabels.push('배란 예정');
  if (cyc.some(c => c.type === 'fertile')) bandLabels.push('가임기');
  const ariaBits = [];
  if (hol) ariaBits.push(hol);
  if (lunar) ariaBits.push(lunar.full);
  if (term) ariaBits.push(`절기 ${term}`);
  if (dotLabels.length) ariaBits.push(dotLabels.join(' '));
  if (bandLabels.length) ariaBits.push(bandLabels.join(' '));
  if (shownTitles.length) ariaBits.push(`${shownTitles.join(', ')}${rest > 0 ? ` 외 ${rest}개` : ''}`);
  else if (rest > 0) ariaBits.push(`일정 외 ${rest}개`);
  const cellAria = `${date}${ariaBits.length ? ' · ' + ariaBits.join(' · ') : ''}`;
  // v1.2.34: 옛날 벽걸이 — 날짜 옆 오른쪽에 음력(초하루·보름) · 24절기 · 남은 일정 +N 을 세로로 쌓는다(바·칸과 절대 안 겹침)
  const wallLR = isWall ? `<span class="cal-lr">${lunar ? `<span class="cal-lunar" title="${esc(lunar.full)}">${esc(lunar.text)}</span>` : ''}${term ? `<span class="cal-term" title="24절기 ${esc(term)}">${esc(term)}</span>` : ''}${topMore}</span>` : topMore;
  return `<button type="button" class="${cls}"${actAttrs} aria-label="${esc(cellAria)}"${selAria}>
    <span class="cal-top"><span class="cal-d ${dcls}">${dnum}</span>${dotsHTML}${wallLR}</span>
    ${inner || multiHTML ? `<span class="cal-chips">${inner}</span>${multiHTML}` : ''}${bandHTML}
  </button>`;
}

// v1.2.21 — 고정 분할 선택일 패널: 그 모드의 항목만 (일정 모드 = 일정·할 일·휴직·예정·주기·추억 · 가계부 모드 = 그날 수입·지출·이체만)
//  · 다른 모드 구획·교차 링크는 없앴다(사용자 #39080: 가계부 탭에서 날짜를 고르면 일정 말고 가계부가 나오게). 빈 날은 '＋ 일정 추가 / ＋ 내역 추가' 버튼.
function renderDetail(state, date, sums, opt = {}) {
  const today = todayKST();
  const mode = opt.mode || 'event';
  const planMap = opt.planMap || {};
  const collapsed = !!opt.collapsed;
  const daysLong = opt.longBadges || [];
  // v1.2.8: 선택한 날짜를 걸쳐 있는 연속 일정도 함께 보여 준다 (날짜순 → 시작일 첫 번째)
  const evs = state.events.filter(e => eventCovers(e, date))
    .sort((a, b) => (a.date === date ? 0 : 1) - (b.date === date ? 0 : 1) || String(a.date).localeCompare(String(b.date)));
  const leaves = leaveCovering(state, date);
  const txs = state.transactions.filter(t => t.entry_date === date).sort((a, b) => (b.created_at || '').localeCompare(a.created_at || ''));
  const memories = (state.memories || []).filter(m => m.date === date);
  const plans = (planMap[date] || []).filter(p => p.cls === 'plan');
  const cycState = state.cycles || { periods: [], pills: [], ovulations: [], luteal: 14, intercourse: [] };
  const cycleAn = computeCycleAnalysis({ periods: cycState.periods, pills: cycState.pills, ovulations: cycState.ovulations, luteal: cycState.luteal, today });
  const cycMap = state.settings.show_cycle_layer === false ? {} : cycleCalendarMap(cycleAn, cycState.intercourse || []);
  const cycItems = cycMap[date] || [];
  const cycLabel = { period: '🩸 생리', predicted: '🩸 생리 예정', fertile: '🌱 가임기', ovulation: '🥚 배란 예정', ovulation_confirmed: '🥚 배란 확인', pill_day: '💊 피임약 복용일', pill_off: '💊 휴약기', intimacy: '💗 관계일' };
  const PROTC_LABEL = { none: '피임 미사용', used: '피임 사용', unknown: '피임 미입력' };
  const intimacyItems = cycItems.filter(c => c.type === 'intimacy');
  const cycleOnlyItems = cycItems.filter(c => c.type !== 'intimacy');
  const cycDotOf = (t) => (t === 'period' || t === 'predicted') ? 'cycle' : (t === 'ovulation' || t === 'ovulation_confirmed') ? 'ovul' : t === 'fertile' ? 'fertile' : t === 'pill_day' ? 'pill' : '';
  const cycDots = [...new Set(cycleOnlyItems.map(c => cycDotOf(c.type)).filter(Boolean))];
  const cycDotsHTML = cycDots.map(cls => `<span class="dot entry-dot ${cls}" aria-hidden="true"></span>`).join('');
  const cycSub = (cycleAn.pill && cycleAn.pill.active) ? '피임약 복용 기간'
    : cycleAn.autoAdjusted ? `추정 · 참고용 · 최근 기록 평균(주기 ${cycleAn.avgCycle}일${cycleAn.periodAdjusted ? ` · 생리 ${cycleAn.avgPeriod}일 · 완료 ${cycleAn.recentCompletedCount}회` : ' · 생리 5일(기본)'})`
    : '추정 · 참고용 · 기본값 28일/5일 (기록이 쌓이면 자동 보정)';
  const cycHTML = (cycleOnlyItems.length ? `<div class="cal-row cal-cycle-row"><span class="cal-vbar cyc"><i></i></span><span class="cal-rmain"><span class="cal-rtitle">${cycDotsHTML}${cycleOnlyItems.map(c => esc(cycLabel[c.type] || c.label)).filter((v, i, arr) => arr.indexOf(v) === i).join(' · ')}</span><span class="cal-rsub">${esc(cycSub)}</span></span></div>` : '')
    + (intimacyItems.length ? intimacyItems.map(c => `<div class="cal-row cal-cycle-row"><span class="cal-vbar cyc"><i></i></span><span class="cal-rmain"><span class="cal-rtitle"><span class="dot entry-dot intimacy" aria-hidden="true"></span>관계일</span><span class="cal-rsub">${esc(PROTC_LABEL[c.protection || 'unknown'] || '피임 미입력')}${c.memo ? ' · ' + esc(c.memo) : ''}</span></span></div>`).join('') : '');

  const mdw = (ds) => fmtKoDateNB(ds) || ds;
  const evRows = evs.map(ev => {
    const ocls = OWNER_CLASS[ev.owner] || 'shared';
    const span = eventSpanDays(ev);
    const end = eventEndDate(ev);
    const multiRange = span >= 2 ? `${mdw(ev.date)} ~ ${mdw(end)} · ${span}일` : '';
    return `<div class="cal-row cal-event-row${ev.done ? ' is-done' : ''}" data-drag-item data-id="${esc(ev.id)}">
      <button type="button" class="cal-vbar ${ocls}" data-drag-handle aria-label="끌어서 순서 바꾸기" title="끌어서 순서 바꾸기"><i></i></button>
      <button type="button" class="cal-chk ${ocls}${ev.done ? ' done' : ''}" data-act="event-toggle" data-id="${esc(ev.id)}" aria-label="${ev.done ? '완료 해제' : '완료 확인'}"></button>
      <button type="button" class="cal-rmain" data-act="edit-event" data-id="${esc(ev.id)}">
        <span class="cal-rtitle">${esc(ev.title)}</span>
        <span class="cal-rsub">${ev.kind === 'todo' ? '할 일' : '일정'} · <span class="cal-ob ${ocls}">${esc(ownerName(state, ev.owner))}</span>${multiRange ? ' · ' + esc(multiRange) : ''}</span>
      </button>
      <span class="cal-rtime${ev.time ? '' : ' mut'}">${ev.time ? esc(ev.time) : '종일'}</span>
    </div>`;
  }).join('');
  const leaveRows = leaves.map(l => {
    const endD = l.end_date ? diffDays(today, l.end_date) : null;
    const ml = memberName(state.profile, l.member);
    const kl = LEAVE_KIND_LABEL[l.kind] || '휴직';
    let note = '';
    if (l.end_date && l.end_date === date) note = endD != null ? ` · 복직 ${endD === 0 ? '오늘' : 'D-' + endD}${endD < 0 ? ' (종료됨)' : ''}` : '';
    else if (l.start_date === date) note = ' · 시작';
    return `<button type="button" class="cal-row cal-row-btn cal-leave-row" data-act="edit-leave" data-id="${esc(l.id)}" aria-label="${esc(ml)} ${esc(kl)} 기간 수정">
      <span class="cal-vbar leave"><i></i></span>
      <span class="cal-rmain"><span class="cal-rtitle"><span class="dot entry-dot leave" aria-hidden="true"></span>${esc(ml)} ${esc(kl)}</span><span class="cal-rsub"><span class="nw">${esc(fmtKoDate(l.start_date) || '시작일 미입력')}</span> ~ <span class="nw">${esc(fmtKoDate(l.end_date) || '종료일 미정')}</span>${esc(note)}</span></span>
      <span class="cal-redit">수정 ›</span>
    </button>`;
  }).join('');
  const planRows = plans.map(p => `<div class="cal-row cal-plan-row">
      <span class="cal-vbar plan"><i></i></span>
      <span class="cal-rmain"><span class="cal-rtitle">${esc(p.label)}</span><span class="cal-rsub">예정</span></span>
      <span class="cal-rtime mut">예정</span>
    </div>`).join('');
  const txRows = txs.map(t => {
    const cat = catById(state, t.category_id);
    const ocls = OWNER_CLASS[t.member] || 'shared';
    const sign = t.kind === 'income' ? '+' : t.kind === 'transfer' ? '↔' : '-';
    // v1.2.40: 분류 하나만 골라 저장한 내역(group_only)은 메모가 없을 때 세부분류 대신 분류(그룹) 이름을 제목으로 보여 준다.
    //  · 예전에 세부분류를 직접 고른 내역(예: 식비·장보기 exp-1-1 — 그룹 대표 id 와 같은 id)은 group_only 가 없어 예전처럼 세부분류 이름으로 보인다.
    const gname = cat ? cat.group_name : '분류 미정';
    const isGroupOnly = !!t.group_only && !!cat;
    const title = t.memo || (cat ? (isGroupOnly ? gname : cat.sub_name) : '분류 미정');
    const subBits = [];
    if (t.memo || !isGroupOnly) subBits.push(esc(gname));
    subBits.push(`<span class="cal-ob ${ocls}">${esc(ownerName(state, t.member))}</span>`);
    if (t.payment_method) subBits.push(esc(t.payment_method));
    return `<button type="button" class="cal-row cal-row-btn cal-tx-row" data-act="edit-tx" data-id="${esc(t.id)}">
      <span class="cal-rmain">
        <span class="cal-rtitle">${esc(title)}${t.needs_check ? ' <span class="check-need">확인</span>' : ''}</span>
        <span class="cal-rsub">${subBits.join(' · ')}</span>
      </span>
      <span class="cal-ramt${t.kind === 'income' ? ' inc' : t.kind === 'transfer' ? ' trf' : ''}">${sign}${esc(fmtWon(t.amount))}</span>
    </button>`;
  }).join('');
  // v1.2.26: 추억 썸네일을 누르면 추억 수정 폼 대신 읽기 전용 뷰어(openLightbox, kind:'polaroid')가 열린다. 수정은 뷰어의 [수정]에서만.
  const memHTML = memories.length ? `<div class="mem-list cal-mem-list">${memories.map(m => `<div class="mem-card" data-memory-id="${esc(m.id)}">
      <button type="button" class="mem-thumb" data-act="memory-view" data-id="${esc(m.id)}" aria-label="${esc(m.title || '추억')} · ${esc(prettyDate(m.date))} 크게 보기"><img src="${esc(m.photo)}" alt="${esc(m.title || '추억')} · ${esc(fmtKoDate(m.date))}"></button>
      <div class="grow" style="min-width:0">
        <button type="button" class="mem-title-btn small bold ellipsis" data-act="memory-view" data-id="${esc(m.id)}"><span class="dot entry-dot memory" aria-hidden="true"></span>${esc(m.title || '추억')}</button>
        ${m.note ? `<div class="tiny muted" style="overflow-wrap:anywhere">${esc(m.note)}</div>` : ''}
        <div class="row mt4" style="gap:4px">
          <button type="button" class="btn ghost sq" style="min-height:44px;padding:0 10px" data-act="memory-polaroid" data-id="${esc(m.id)}">사진 저장</button>
          <button type="button" class="btn ghost sq" style="min-height:44px;padding:0 10px" data-act="memory-edit" data-id="${esc(m.id)}">수정</button>
          <button type="button" class="btn danger icon" data-act="memory-del" data-id="${esc(m.id)}" aria-label="삭제" title="삭제">${iconSvg('trash', 18)}</button>
        </div>
      </div>
    </div>`).join('')}</div>` : '';

  const expDay = txs.filter(t => t.kind === 'expense').reduce((a, t) => a + t.amount, 0);
  const incDay = txs.filter(t => t.kind === 'income').reduce((a, t) => a + t.amount, 0);

  // 머리줄 — 날짜(누르면 선택 주만 접기) · 휴직 D-day 칩 · 합계 · 추억 사진
  const activeLeave = daysLong.find(b => b.phase === 'active') || daysLong[0] || null;
  const leaveChip = (mode === 'event' && activeLeave) ? `<span class="cal-leavechip" title="${esc(activeLeave.long)}">휴직 ${esc(activeLeave.ddayText)}</span>` : '';
  const sumHTML = mode === 'ledger'
    ? (expDay > 0 ? `<span class="cal-psum">-${esc(fmtWon(expDay))}</span>` : incDay > 0 ? `<span class="cal-psum inc">+${esc(fmtWon(incDay))}</span>` : '')
    : '';

  // v1.2.21: 빈 날 안내 + 바로 추가 버튼 (그 모드 등록 폼을 선택일로 연다)
  const emptyEventHTML = `<div class="cal-empty-state"><span class="cal-empty">일정 없음</span><button type="button" class="cal-empty-add" data-act="add-event" data-date="${esc(date)}" aria-label="${esc(prettyDate(date))} 일정 추가">+ 일정 추가</button></div>`;
  const emptyTxHTML = `<div class="cal-empty-state"><span class="cal-empty">내역 없음</span><button type="button" class="cal-empty-add" data-act="add-tx" data-date="${esc(date)}" aria-label="${esc(prettyDate(date))} 내역 추가">+ 내역 추가</button></div>`;

  let mainHTML = '';
  if (mode === 'event') {
    // v1.2.21: 주기 참고 줄(가임기·배란 추정)만 있는 날도 일정은 없으니 '일정 없음 + 일정 추가'를 보여 준다
    const hasAny = evs.length || leaves.length || plans.length || memories.length;
    const dragWrap = (evs.length ? `<div class="cal-drag" data-drag-sort="day-events">${evRows}</div>` : '');
    const empty = !hasAny ? emptyEventHTML : '';
    mainHTML = `${memHTML}${dragWrap}${leaveRows}${planRows}${cycHTML}${empty}`;
  } else {
    // v1.2.21(검수): 가계부 모드에는 추억 카드도 넣지 않는다 — '가계부만' 보이게
    mainHTML = txs.length ? txRows : emptyTxHTML;
  }

  const peek = opt.peek != null ? !!opt.peek : !!state.settings.cal_panel_collapsed; // v1.2.33: 손잡이를 아래로 쓸어내리면 날짜 상세 접힘 — 달력이 화면 가득 · v1.2.34 가로 2단 스플릿은 항상 펼침
  // v1.2.39: 3단(접힘 · 기본 · 확대=선택한 주만 보기) — 손잡이 라벨·설명을 단마다 다르게
  const pstage = peek ? 'peek' : (collapsed ? 'expanded' : 'normal');
  const grabLabel = pstage === 'peek' ? '날짜 상세 펼치기' : pstage === 'expanded' ? '날짜 상세 줄이기' : '날짜 상세 접고 달력 크게 보기';
  const grabTitle = pstage === 'peek' ? '아래로 쓸어내려 달력 크게 보기 · 다시 탭하면 펼침' : pstage === 'expanded' ? '위로 더 펼치기 · 아래로 쓸어내리거나 탭하면 기본 크기' : '위로 쓸어올려 날짜 상세 크게 보기 · 아래로 쓸어내리면 접힘';
  return `<div class="cal-panel detail-panel${peek ? ' is-peek' : ''}" data-mode="${mode}" data-peek="${peek ? '1' : '0'}" data-stage="${pstage}">
    <button type="button" class="cal-grab" aria-label="${grabLabel}" aria-expanded="${peek ? 'false' : 'true'}" title="${grabTitle}"><i></i></button>
    <div class="cal-phead">
      <button type="button" class="cal-pdate" data-act="cal-week-toggle" aria-expanded="${collapsed ? 'false' : 'true'}" aria-label="${esc(prettyDate(date))} · ${collapsed ? '이번 주만 보기 해제' : '선택한 주만 보기'} · ${esc(prettyDate(date))}">${esc(prettyDate(date))}</button>
      ${leaveChip}
      <span class="cal-pspacer"></span>
      ${sumHTML}
      <button type="button" class="cal-icbtn cal-pic" data-act="memory-add" data-date="${date}" aria-label="${esc(prettyDate(date))} 추억 사진 추가" title="추억 사진 추가"><span class="cal-pic-pill">${iconSvg('camera', 16)}<span class="cal-pic-txt">추억</span></span></button>
    </div>
    <div class="cal-plist">${mainHTML}</div>
  </div>`;
}

function renderStats(state, month) {
  const sums = getTxSums(state, month);
  const catOf = id => catById(state, id);
  const groups = {};
  let total = 0;
  for (const t of sums.txs) {
    const kind = t.kind;
    if (kind !== statsSeg) continue;
    const c = catOf(t.category_id);
    const g = c ? c.group_name : '분류 미정';
    if (!groups[g]) groups[g] = { sum: 0, subs: {} };
    groups[g].sum += t.amount; total += t.amount;
    const s = t.group_only ? g : (c ? c.sub_name : '분류 미정'); // v1.2.40: 분류만 고른 내역은 세부 항목에도 분류(그룹) 이름으로
    groups[g].subs[s] = (groups[g].subs[s] || 0) + t.amount;
  }
  const rows = Object.entries(groups).sort((a, b) => b[1].sum - a[1].sum);
  const segLabel = { expense: '지출', transfer: '저축·이체', income: '수입' };
  return `<div class="card" id="cal-stats-card">
    <div class="row between">
      <div><div class="section-title">통계</div><div class="section-sub">${segLabel[statsSeg]} ${esc(fmtWon(total))}</div></div>
      <button class="btn ghost sq" type="button" data-act="toggle-stats">${statsOpen ? '접기' : '펼치기'}</button>
    </div>
    ${statsOpen ? `
      <div class="seg mt8" role="tablist">
        <button type="button" class="${statsSeg === 'expense' ? 'active' : ''}" data-act="stats-seg" data-seg="expense">지출</button>
        <button type="button" class="${statsSeg === 'transfer' ? 'active' : ''}" data-act="stats-seg" data-seg="transfer">저축·이체</button>
        <button type="button" class="${statsSeg === 'income' ? 'active' : ''}" data-act="stats-seg" data-seg="income">수입</button>
      </div>
      ${selGroup && selGroup.type === statsSeg ? renderGroupDrill(state, month, selGroup.group) : ''}
      ${rows.length ? `<div class="mt8">${rows.map(([g, v]) => `<button type="button" class="stat-group-row" data-act="stats-group" data-group="${esc(g)}">
          <span class="stat-group-name">${esc(g)}</span>
          <span class="stat-bar"><i style="width:${total > 0 ? Math.max(3, Math.round(v.sum / total * 100)) : 0}%"></i></span>
          <span class="stat-amt">${esc(fmtWon(v.sum))}</span>
        </button>`).join('')}</div>` : `<div class="empty mt8">${segLabel[statsSeg]} 내역이 없어요</div>`}
      <hr class="divider">
      <div class="row between"><span class="small muted">분류</span><button class="btn ghost sq" type="button" data-act="manage-categories">관리</button></div>
    ` : ''}
  </div>`;
}

function renderGroupDrill(state, month, group) {
  const sums = getTxSums(state, month);
  const subs = {};
  let total = 0;
  for (const t of sums.txs) {
    if (t.kind !== statsSeg) continue;
    const c = catById(state, t.category_id);
    if ((c ? c.group_name : '분류 미정') !== group) continue;
    const s = t.group_only ? group : (c ? c.sub_name : '분류 미정');
    subs[s] = (subs[s] || 0) + t.amount; total += t.amount;
  }
  const list = Object.entries(subs).sort((a, b) => b[1] - a[1]);
  return `<div class="card soft mt8">
    <div class="row between"><div class="bold small">${esc(group)} · 세부 항목</div><button class="link-btn" type="button" data-act="stats-group-close">닫기</button></div>
    ${list.map(([s, v]) => `<button type="button" class="stat-group-row" data-act="stats-sub" data-group="${esc(group)}" data-sub="${esc(s)}">
      <span class="stat-group-name">${esc(s)}</span>
      <span class="stat-bar"><i style="width:${total > 0 ? Math.max(3, Math.round(v / total * 100)) : 0}%"></i></span>
      <span class="stat-amt">${esc(fmtWon(v))}</span>
    </button>`).join('')}
  </div>`;
}

function renderBillAnalysis(state, ctx) {
  if (!state.utility_bills.length) return '';
  const bills = [...state.utility_bills].sort((a, b) => (b.billing_month || '').localeCompare(a.billing_month || ''));
  const b = bills[0];
  const prev = bills.find(x => x.billing_month < b.billing_month) || null;
  const budget = state.settings.housing_budget;
  const rollover = budget != null && b.total_amount != null ? budget - b.total_amount : null;
  const dday = b.due_date ? ddayInfo(b.due_date) : null;
  // Top 3 변동 항목
  let tops = (b.items || []).filter(it => it.diff_prev != null && it.diff_prev !== 0);
  if (!tops.length && prev) {
    tops = (b.items || []).map(it => {
      const p = (prev.items || []).find(x => x.name === it.name);
      return p && it.amount != null && p.amount != null ? { ...it, diff_prev: it.amount - p.amount } : null;
    }).filter(Boolean).filter(x => x.diff_prev !== 0);
  }
  const up = tops.filter(t => t.diff_prev > 0).sort((a, b2) => b2.diff_prev - a.diff_prev).slice(0, 3);
  const down = tops.filter(t => t.diff_prev < 0).sort((a, b2) => a.diff_prev - b2.diff_prev).slice(0, 2);
  const longTerm = b.items && b.items.find(it => it.name === '장기수선충당금');
  const cumLong = bills.reduce((a, x) => { const it = (x.items || []).find(i => i.name === '장기수선충당금'); return a + (it && it.amount ? it.amount : 0); }, 0);
  // 에너지 사용량 미니 차트 (3개월 이상)
  const energy = [['전기료', 'kWh'], ['수도료', '㎥'], ['온수료', '㎥'], ['난방비', 'MWh']].map(([nm, unit]) => {
    const vals = bills.slice(0, 6).reverse().map(x => { const it = (x.items || []).find(i => i.name === nm); return it && it.usage != null ? { m: x.billing_month, v: it.usage, u: it.unit || unit } : null; }).filter(Boolean);
    return { name: nm, vals };
  }).filter(e => e.vals.length >= 1);
  const insights = [];
  if (b.mom_diff != null && b.mom_diff > 0) insights.push(`전월 대비 +${fmtWon(b.mom_diff)} — 상승 상위: ${up.map(t => `${t.name} +${fmtWon(t.diff_prev)}`).join(', ') || '항목 확인'}`);
  const heating = tops.filter(t => /난방|온수/.test(t.name) && t.diff_prev > 0);
  if (heating.length) insights.push('난방·온수 급등 시 보일러 외출 모드·온수 온도를 점검해 보세요.');
  const electric = tops.find(t => t.name === '전기료' && t.diff_prev > 0);
  if (electric) insights.push('전기료 상승 — 에어컨·전열기·건조기 사용 메모를 남겨 다음 달과 비교해 보세요.');
  const tv = (b.items || []).find(it => it.name === 'TV수신료');
  if (tv) insights.push('TV수신료는 분리징수 여부와 자동납부 혜택을 점검해 보세요.');

  const itemRow = (t, tone) => `<div class="row between" style="padding:4px 0;min-height:32px"><span class="small bold">${esc(t.name)}</span><span class="small num bold" style="color:${tone === 'up' ? 'var(--danger-text)' : 'var(--ok-text)'}">${t.diff_prev > 0 ? '+' : '−'}${esc(fmtWon(Math.abs(t.diff_prev)))}</span></div>`;
  return `<div class="card" id="bill-analysis-card">
    <div class="row between">
      <div><div class="section-title">관리비 분석</div><div class="section-sub">${esc(fmtKoMonth(b.billing_month))}분 · 총 ${esc(fmtWon(b.total_amount))}${b.mom_diff != null ? ` · 전월 대비 ${b.mom_diff >= 0 ? '+' : '−'}${esc(fmtWon(Math.abs(b.mom_diff)))}` : ''}</div></div>
      <button class="btn ghost sq" type="button" data-act="bill-detail">상세</button>
    </div>
    <div class="item-line">${b.due_date ? `<span class="dday tone-${dday ? dday.tone : 'muted'}">${dday ? esc(dday.label) : '미확인'}</span><span>납부 마감 <span class="nw">${esc(fmtKoDate(b.due_date))}</span></span>` : '<span class="chip-unknown">납부 마감일 미확인</span>'}${b.payment_method ? `<span class="badge tone-muted">${esc(b.payment_method)}</span>` : ''}</div>
    <div class="row wrap mt8" style="gap:6px">
      ${rollover != null ? `<span class="badge ${rollover >= 0 ? 'tone-ok' : 'tone-danger'}">관리비 예산 ${esc(fmtMan(budget))} 대비 ${rollover >= 0 ? '+' : '−'}${esc(fmtMan(Math.abs(rollover)))} ${rollover >= 0 ? '이월' : '초과'}</span>` : ''}
      ${longTerm && longTerm.amount != null ? `<span class="badge tone-muted">장기수선충당금 ${esc(fmtWon(longTerm.amount))}${bills.length > 1 ? ` · 누적 ${esc(fmtWon(cumLong))}` : ''}</span>` : ''}
    </div>
    ${(up.length || down.length) ? `<div class="mt8"><div class="small bold muted">전월 대비 많이 바뀐 것</div>${up.map(t => itemRow(t, 'up')).join('')}${down.map(t => itemRow(t, 'down')).join('')}</div>` : ''}
    ${energy.length ? `<div class="mt8"><div class="small bold muted">에너지 사용량 (최근 ${Math.min(6, bills.length)}개월)</div>
      ${energy.map(e => `<div class="row" style="gap:6px;padding:3px 0"><span class="tiny bold" style="width:44px;flex:none">${esc(e.name)}</span><span class="grow" style="display:flex;gap:4px;align-items:flex-end;height:22px">${e.vals.map(v => {
        const max = Math.max(...e.vals.map(x => x.v));
        const h = max > 0 ? Math.max(4, Math.round(v.v / max * 20)) : 4;
        return `<span title="${esc(v.m)} ${v.v}${esc(v.u)}" style="display:inline-block;width:14px;height:${h}px;background:var(--accent);border-radius:3px 3px 0 0"></span>`;
      }).join('')}</span><span class="tiny muted num">${esc(String(e.vals[e.vals.length - 1].v))}${esc(e.vals[e.vals.length - 1].u)}</span></div>`).join('')}
    </div>` : ''}
    ${insights.length ? `<div class="mt8 small muted">${insights.map(s => `· ${esc(s)}`).join('<br>')}</div>` : ''}
  </div>`;
}

let lastLegendHTML = ''; // v1.2.20: 월 선택 시트 아래 '이 달의 색' 범례 (render에서 매번 갱신)
let calPickerYear = null; // 월 선택 시트에서 보고 있는 해

// v1.2.21 — 달력 3슬롯 가로 슬라이드 페이저: [이전 달 | 이번 달 | 다음 달]
//  · 달 하나(요일 헤더 + 긴 기간 배지 + 5~6주 그리드)를 슬롯 하나로 묶는다. 이번 달 슬롯만 상호작용(선택 표시·data-act·data-date),
//    이전·다음 달 슬롯은 손가락으로 끌어오는 동안 옆에서 같이 따라오는 장식용(inert · aria-hidden · data-date 없음).
function monthAnchorDate(month, today) { // 그 달로 넘겼을 때 선택일이 될 날짜 — setCalMonth 정책과 동일(이 달에 오늘이 있으면 오늘, 없으면 1일)
  return monthOf(today) === month ? today : `${month}-01`;
}
function monthInfo(state, month, o) {
  const { today, mode, filter, cycleMap, showCycle, weekStart, short, narrow, selected, interactive } = o;
  const sums = getTxSums(state, month);
  const evMap = eventsByDay(state, month);
  const planMap = planItemsByDay(state, month);
  const leaveLayoutData = leaveLayout(state, month, today);
  const memMap = memoriesByDay(state, month);
  const [y, m] = month.split('-').map(Number);
  const first = `${month}-01`;
  const firstDow = parseDate(first).getUTCDay();
  const startOffset = weekStart === 'mon' ? (firstDow + 6) % 7 : firstDow;
  const { days } = monthRange(month);
  const cells = [];
  for (let i = startOffset; i >= 1; i--) {
    const d = new Date(Date.UTC(y, m - 1, 1 - i));
    cells.push({ date: fmtDateUTC(d), inMonth: false });
  }
  for (let d = 1; d <= days; d++) cells.push({ date: `${month}-${String(d).padStart(2, '0')}`, inMonth: true });
  let nextD = 1;
  while (cells.length % 7 !== 0) {
    const nm = addMonths(month, 1);
    cells.push({ date: `${nm}-${String(nextD++).padStart(2, '0')}`, inMonth: false });
  }
  const colMap = {}; cells.forEach((c, i) => { colMap[c.date] = i % 7; });
  // v1.2.8: 15일 이상 긴 기간 일정 — 칸에는 시작/끝 칩만, 패널 머리의 칩/배지로 진행 상태를 알린다 (휴직과 같은 규칙)
  const longEv = longEventBadges(state, today, month);
  const evLongStart = {}, evLongEnd = {};
  for (const b of longEv) {
    const item = { id: b.id, title: b.label, owner: b.owner || 'shared' };
    if (b.start_date && monthOf(b.start_date) === month) (evLongStart[b.start_date] = evLongStart[b.start_date] || []).push(item);
    if (b.end_date && monthOf(b.end_date) === month) (evLongEnd[b.end_date] = evLongEnd[b.end_date] || []).push(item);
  }
  const selIdx = cells.findIndex(c => c.date === selected);
  const selWeek = selIdx >= 0 ? Math.floor(selIdx / 7) : -1;
  const collapsed = !!state.settings.cal_week_collapsed && selWeek >= 0;
  // v1.2.34: 넓은 화면(≥700px)에서는 주 수에 맞춰 4~5줄, 좁은 화면은 기존 2~3줄
  const maxLines = o.wide ? (Math.ceil(cells.length / 7) >= 6 ? 4 : 5) : (short ? 2 : 3);
  const data = { sums, evMap, planMap, mode, filter, selected, leaveLayout: leaveLayoutData, cycleMap, showCycle, memMap, profile: state.profile, colMap, evLongStart, evLongEnd, maxLines, narrow, collapsed, slotInteractive: interactive, calTheme: o.calTheme };
  const grid = cells.map((c, i) => renderCalendarCell(state, c.date, c.inMonth, today, data, { inSelWeek: Math.floor(i / 7) === selWeek, hide: collapsed && Math.floor(i / 7) !== selWeek })).join('');
  return { month, y, m, sums, evMap, planMap, leaveLayoutData, memMap, longEv, cells, colMap, selWeek, collapsed, grid };
}
function monthSlotHTML(month, info, slot, weekdaysHTML, weekStart) {
  const isCur = slot === 'cur';
  const longLine = info.longEv.length ? `<div class="cal-longline" role="list" aria-label="긴 기간 일정">${info.longEv.slice(0, 2).map(b => `<span class="cal-longchip" role="listitem" title="${esc(b.long)}">${esc(b.long)}</span>`).join('')}</div>` : '';
  return `<div class="cal-slot slot-${slot}" data-slot="${slot}" data-month="${month}"${isCur ? '' : ' aria-hidden="true" inert'}>
      <div class="cal-weekdays" data-week-start="${weekStart}">${weekdaysHTML}</div>
      ${longLine}
      <div class="cal-grid${info.collapsed ? ' collapsed' : ''}" role="grid" data-week-start="${weekStart}">${info.grid}</div>
    </div>`;
}

export function render(state) {
  const today = todayKST();
  const month = state.settings.calendar_month || currentMonthKST();
  const selected = state.settings.selected_date || today;
  const rawFilter = state.settings.calendar_filter;
  const mode = rawFilter === 'ledger' ? 'ledger' : 'event'; // v1.2.20: 「일정 | 가계부」 2모드 (예전 all·plan 값은 일정으로)
  const filter = mode;
  const inc = getMonthIncome(state, month);
  const livingBudget = getLivingBudget(state, month);
  const showCycle = state.settings.show_cycle_layer !== false;
  const cycState = state.cycles || { periods: [], pills: [], ovulations: [], luteal: 14, intercourse: [] };
  const cycleAn = computeCycleAnalysis({ periods: cycState.periods, pills: cycState.pills, ovulations: cycState.ovulations, luteal: cycState.luteal, today });
  const cycleMap = showCycle ? cycleCalendarMap(cycleAn, cycState.intercourse || []) : {};
  const weekStart = state.settings.week_start === 'mon' ? 'mon' : 'sun';
  const calTheme = normalizeCalTheme(state.settings.cal_theme); // v1.2.34 달력 테마 5종
  const weekdays = weekStart === 'mon' ? ['월', '화', '수', '목', '금', '토', '일'] : ['일', '월', '화', '수', '목', '금', '토'];
  // v1.2.34 테마별 요일 표기 — 옛날 벽걸이: 한자 요일(日 月 火 水 木 金 土) · 에디토리얼 포스터: 영문 대문자(SUN MON …)
  const WD_HANJA = { '일': '日', '월': '月', '화': '火', '수': '水', '목': '木', '금': '金', '토': '土' };
  const WD_EN = { '일': 'SUN', '월': 'MON', '화': 'TUE', '수': 'WED', '목': 'THU', '금': 'FRI', '토': 'SAT' };
  const wdLabel = (w) => calTheme === 'wall' ? WD_HANJA[w] : calTheme === 'poster' ? WD_EN[w] : w;
  const weekdaysHTML = weekdays.map(w => `<span class="${w === '일' ? 'sun' : w === '토' ? 'sat' : ''}">${wdLabel(w)}</span>`).join('');
  const wide = typeof window !== 'undefined' && window.innerWidth >= 700; // v1.2.34: 폴드 8 펼침(≥700px) — 칸에 최대 4~5줄
  // v1.2.34: 가로 2단 스플릿(≥700px 가로)은 손잡이 숨김 · 항상 펼침 상태로 그린다(접힘 설정은 세로에서만 적용)
  const splitLandscape = wide && typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(orientation: landscape)').matches;
  const peekPanel = !!state.settings.cal_panel_collapsed && !splitLandscape;
  const short = typeof window !== 'undefined' && window.innerWidth < 700 && window.innerHeight <= 700;
  const narrow = typeof window !== 'undefined' && window.innerWidth <= 360;
  const selDateRaw = parseDate(selected) ? selected : today;
  // v1.2.20(검수 반영): 보고 있는 달과 선택일이 어긋나면(월만 바꾼 경우) 그 달의 오늘, 오늘이 없으면 1일을 선택일로 쓴다
  const selDate = monthOf(selDateRaw) === month ? selDateRaw : monthAnchorDate(month, today);
  const prevMonth = addMonths(month, -1), nextMonth = addMonths(month, 1);
  const base = { today, mode, filter, cycleMap, showCycle, weekStart, short, narrow, wide, calTheme };
  const curInfo = monthInfo(state, month, { ...base, selected: selDate, interactive: true });
  const prevInfo = monthInfo(state, prevMonth, { ...base, selected: monthAnchorDate(prevMonth, today), interactive: false });
  const nextInfo = monthInfo(state, nextMonth, { ...base, selected: monthAnchorDate(nextMonth, today), interactive: false });
  const [y, m] = [curInfo.y, curInfo.m];
  const sums = curInfo.sums;
  const evMap = curInfo.evMap, planMap = curInfo.planMap, leaveLayoutData = curInfo.leaveLayoutData, memMap = curInfo.memMap;
  const totalIn = sums.income + inc.total;
  const expense = sums.expense;
  const balance = totalIn - expense;
  const budgetPct = livingBudget > 0 ? Math.round((sums.livingExpense / livingBudget) * 100) : 0;
  const collapsed = curInfo.collapsed;

  // 1줄 색 범례 — 이 달에 실제로 쓰인 색만 (월 선택 시트 안에 표시)
  const legend = [];
  const lg = (cls, label) => legend.push(`<span class="cal-legend-item"><span class="dot ${cls}" aria-hidden="true"></span>${esc(label)}</span>`);
  const evOwnerSeen = { me: false, wife: false, shared: false };
  Object.values(evMap).forEach(list => list.forEach(ev => { const c = OWNER_CLASS[ev.owner] || 'shared'; evOwnerSeen[c] = true; }));
  if (evOwnerSeen.me) lg('me', memberName(state.profile, 'me'));
  if (evOwnerSeen.wife) lg('wife', memberName(state.profile, 'wife'));
  if (evOwnerSeen.shared) lg('shared', '공동');
  if (Object.values(planMap).some(a => a.some(p => p.cls === 'plan'))) lg('plan', '예정');
  if (leaveLayoutData.hasLeave || leaveLayoutData.longBadges.length) lg('leave', '휴직');
  if (showCycle) {
    const cycAll = Object.values(cycleMap).flat();
    const has = (types) => cycAll.some(c => types.includes(c.type));
    // v1.2.33: 생리(진한 분홍)와 생리 예정·추정(연한 파스텔)을 범례로 나눠 표시
    if (cycAll.some(c => c.type === 'period' && !c.est)) lg('cycle', '생리');
    if (cycAll.some(c => (c.type === 'period' && c.est) || c.type === 'predicted')) lg('pred', '생리 예정·추정');
    if (has(['fertile'])) lg('fertile', '가임기');
    if (has(['ovulation', 'ovulation_confirmed'])) lg('ovul', '배란');
    if (has(['pill_day', 'pill_off'])) lg('pill', '피임약');
    if (has(['intimacy'])) lg('intimacy', '관계일');
  }
  if (mode === 'ledger' && Object.values(sums.byDay).some(v => (v.exp || 0) > 0 || (v.inc || 0) > 0)) lg('tx', '결제·내역');
  if (Object.values(memMap).some(a => a.length)) lg('memory', '추억');
  lastLegendHTML = legend.length ? `<div class="cal-legend" role="list" aria-label="달력 색 범례">${legend.join('')}</div>` : '';

  // 가계부 모드 1줄 요약 — 입금 | 지출·예산 N% | 잔액
  const summaryHTML = mode === 'ledger' ? `<div class="summary-bar" role="group" aria-label="이번 달 요약">
      <div class="sb-cell sb-l"><div class="sb-label">입금</div><div class="sb-val num">${esc(fmtWon(totalIn))}</div><div class="sb-sub">${inc.total ? '급여' : ''}${inc.total && sums.income ? '+' : ''}${sums.income ? '수입' : ''}${!inc.total && !sums.income ? '없음' : ''}</div></div>
      <button type="button" class="sb-cell sb-c sb-c-btn" data-act="open-spend-chart" data-month="${month}" aria-label="${y}년 ${m}월 카테고리별 지출 다이어그램 보기"><div class="sb-label${budgetPct > 100 ? ' over' : ''}">${budgetPct > 100 ? '지출 · 예산 초과' : `지출 · 예산 ${budgetPct}%`}</div><div class="sb-val num"${budgetPct > 100 ? ' style="color:var(--danger-text)"' : ''}>${esc(fmtWon(expense))}</div><div class="sb-sub">${budgetPct > 100 ? '예산 초과' : `예산 ${budgetPct}%`}</div></button>
      <div class="sb-cell sb-r"><div class="sb-label">잔액</div><div class="sb-val num" style="${balance < 0 ? 'color:var(--danger-text)' : ''}">${esc(fmtWon(balance))}</div><div class="sb-sub">입금−지출</div></div>
    </div>` : '';

  const addAct = mode === 'ledger' ? 'add-tx' : 'add-event';
  const addLabel = mode === 'ledger' ? '지출 추가' : '일정 등록';
  // v1.2.34 테마별 월 표기 — 벽걸이 12月 · 에디토리얼 DEC. · 모노하 12 / 기본·갤러리는 기존 '2026년 12월'
  const MON_EN = ['JAN.', 'FEB.', 'MAR.', 'APR.', 'MAY', 'JUN.', 'JUL.', 'AUG.', 'SEP.', 'OCT.', 'NOV.', 'DEC.'];
  const MON_EN_FULL = ['JANUARY', 'FEBRUARY', 'MARCH', 'APRIL', 'MAY', 'JUNE', 'JULY', 'AUGUST', 'SEPTEMBER', 'OCTOBER', 'NOVEMBER', 'DECEMBER'];
  const MON_EN_TITLE = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  // v1.2.35: 옛날 벽걸이는 거대한 숫자(1 / 12)만 — 月 생략, 옆에 2027 JANUARY 丁未年
  const themedMonth = calTheme === 'wall' ? String(m) : calTheme === 'poster' ? MON_EN_TITLE[m - 1] : calTheme === 'monoha' ? String(m) : '';
  // v1.2.34: 옛날 벽걸이 헤더 — 丙午年 간지 + 음력 범위(이 달 1일~마지막 날의 음력)
  const lastInMonth = `${month}-${String(curInfo.cells.filter(c => c.inMonth).length).padStart(2, '0')}`;
  const lFirst = calTheme === 'wall' ? lunarDate(`${month}-01`) : null;
  const lLast = calTheme === 'wall' ? lunarDate(lastInMonth) : null;
  const lunarRange = lFirst && lLast ? `음력 ${lFirst.leap ? '윤' : ''}${lFirst.m}.${lFirst.d}–${lLast.leap ? '윤' : ''}${lLast.m}.${lLast.d}` : '';
  const themedHTML = calTheme === 'wall'
    ? `<span class="ct-m">${esc(themedMonth)}</span><span class="ct-side"><span class="ct-y">${y} ${MON_EN_FULL[m - 1]} <span class="ct-gj">${esc(ganjiYear(y))}年</span></span>${lunarRange ? `<span class="ct-lr">${esc(lunarRange)}</span>` : ''}</span>`
    : (themedMonth ? `<span class="ct-y">${y}</span><span class="ct-m">${esc(themedMonth)}</span>` : '');
  const monthBtnInner = `${themedMonth ? `<span class="cal-mb-full">${y}년 ${m}월</span><span class="cal-mb-themed" aria-hidden="true">${themedHTML}</span>` : `<span class="cal-mb-full">${y}년 ${m}월</span>`}${iconSvg('chevron-down', 13)}`;
  return `<div class="cal-app" data-mode="${mode}" data-panel="${peekPanel ? 'peek' : 'full'}" data-week="${collapsed ? '1' : '0'}" data-cal-theme="${esc(calTheme)}" data-weeks="${Math.round(curInfo.cells.length / 7)}">
    <div class="cal-hdr">
      <button class="cal-month-btn" type="button" data-act="cal-month-pick" aria-label="${y}년 ${m}월 · 월 선택과 주기 설정">${monthBtnInner}</button>
      <button class="cal-today-pill" type="button" data-act="cal-today" aria-label="오늘로 이동"><span>오늘</span></button>
      <div class="cal-mode-seg" role="group" aria-label="달력 모드">
        <button type="button" class="cal-mode-btn cal-filter-chip${mode === 'event' ? ' active' : ''}" data-act="cal-filter" data-filter="event" aria-pressed="${mode === 'event' ? 'true' : 'false'}"><span>일정</span></button>
        <button type="button" class="cal-mode-btn cal-filter-chip${mode === 'ledger' ? ' active' : ''}" data-act="cal-filter" data-filter="ledger" aria-pressed="${mode === 'ledger' ? 'true' : 'false'}"><span>가계부</span></button>
      </div>
      <button class="cal-icbtn cal-addbtn" type="button" data-act="${addAct}" data-date="${esc(selDate)}" aria-label="${addLabel}" title="${addLabel}"><span class="cal-addcircle">${iconSvg('plus', 21)}</span></button>
      <button class="cal-icbtn" type="button" data-act="open-drawer" aria-label="더보기" title="더보기">${iconSvg('menu', 21)}</button>
    </div>
    ${summaryHTML}
    <div class="cal-pager" role="group" aria-label="${y}년 ${m}월 달력 · 좌우로 밀어 이전·다음 달" data-month="${month}">
      <div class="cal-track">
        ${monthSlotHTML(prevMonth, prevInfo, 'prev', weekdaysHTML, weekStart)}
        ${monthSlotHTML(month, curInfo, 'cur', weekdaysHTML, weekStart)}
        ${monthSlotHTML(nextMonth, nextInfo, 'next', weekdaysHTML, weekStart)}
      </div>
    </div>
    ${renderDetail(state, selDate, sums, { mode, planMap, longBadges: leaveLayoutData.longBadges || [], collapsed, peek: peekPanel })}
  </div>`;
}

// v1.2.20 — 월 선택 시트: 연도 이동 · 12개월 격자 · 🌸 주기 ON/OFF · 이 달의 색 범례
// v1.2.20(검수 반영): 달을 바꾸면 선택일도 그 달 안으로 — 이 달의 오늘, 오늘이 없으면 1일
function setCalMonth(state, month) {
  state.settings.calendar_month = month;
  const today = todayKST();
  const sel = state.settings.selected_date;
  if (!sel || monthOf(sel) !== month) state.settings.selected_date = monthOf(today) === month ? today : `${month}-01`;
}
function calMenuSheetHTML(state) {
  const month = state.settings.calendar_month || currentMonthKST();
  const y0 = Number(month.slice(0, 4));
  if (calPickerYear == null) calPickerYear = y0;
  const year = calPickerYear;
  const showCycle = state.settings.show_cycle_layer !== false;
  return `<div class="calmenu">
    <div class="calmenu-yr">
      <button type="button" class="calmenu-arrow" data-act="cal-year-prev" aria-label="이전 해">‹</button>
      <div class="calmenu-yr-txt num" id="calmenu-year">${year}년</div>
      <button type="button" class="calmenu-arrow" data-act="cal-year-next" aria-label="다음 해">›</button>
    </div>
    <div class="calmenu-grid" role="group" aria-label="월 선택">
      ${Array.from({ length: 12 }, (_, i) => { const mm = `${year}-${String(i + 1).padStart(2, '0')}`; const on = mm === month; return `<button type="button" class="calmenu-mo${on ? ' active' : ''}" data-act="cal-month-set" data-month="${mm}" aria-pressed="${on ? 'true' : 'false'}">${i + 1}월</button>`; }).join('')}
    </div>
    <hr class="divider">
    <div class="calmenu-links">
      <button type="button" class="calmenu-link" data-act="open-stats">월 통계 <span aria-hidden="true">›</span></button>
      <button type="button" class="calmenu-link" data-act="open-bill">관리비 분석 <span aria-hidden="true">›</span></button>
      <button type="button" class="calmenu-link calmenu-link-wide" data-act="open-bill-scan">📷 관리비 스캔 (사진으로 추가) <span aria-hidden="true">›</span></button>
    </div>
    <button type="button" class="cal-cycle-toggle${showCycle ? ' active' : ''}" data-act="cal-cycle-layer" aria-pressed="${showCycle ? 'true' : 'false'}">🌸 주기 ${showCycle ? 'ON' : 'OFF'}</button>
    ${lastLegendHTML ? `<div class="calmenu-legend"><div class="cf-label">이 달의 색 범례</div>${lastLegendHTML}</div>` : ''}
  </div>`;
}
function openCalMenuSheet(state) {
  openSheet({ title: '달력', html: calMenuSheetHTML(state), id: 'cal-menu-sheet' });
}
// 월 선택 시트가 열려 있으면 본문만 교체(시트를 다시 열어 뒤로가기 기록이 쌓이지 않게)
function refreshCalMenuSheet(state) {
  const sheet = document.querySelector('#cal-menu-sheet');
  if (!sheet) return;
  const body = sheet.querySelector('.sheet-body');
  if (body) body.innerHTML = calMenuSheetHTML(state);
}

// ── 시트: 일정 추가/수정 ───────────────────────────────
// ── 전체 화면: 일정 | 할 일 | 휴직 단순 등록 폼 (v1.2.20) ───────────────
export function openEventSheet(state, ctx, date, eventId) {
  const ev = eventId ? state.events.find(e => e.id === eventId) : null;
  const d = ev ? ev.date : (date || todayKST());
  const evEnd = ev && ev.endDate && ev.endDate > ev.date ? ev.endDate : '';
  const title = ev ? '일정 수정' : '일정 등록';
  let formMode = ev && ev.kind === 'todo' ? 'todo' : 'event';
  let ownerState = ev ? (ev.owner || 'shared') : 'shared';
  const ownerOpts = [['me', memberName(state.profile, 'me')], ['wife', memberName(state.profile, 'wife')], ['shared', '공동']];
  const html = `<div class="cal-form">
    <div class="cf-seg" role="tablist" aria-label="종류">
      <button type="button" class="cf-segbtn" data-cf-seg="event" role="tab">일정</button>
      <button type="button" class="cf-segbtn" data-cf-seg="todo" role="tab">할 일</button>
      <button type="button" class="cf-segbtn" data-cf-seg="leave" role="tab">휴직</button>
    </div>
    <div class="cf-title-row" id="ev-title-row">
      <span class="cf-dot ${ownerState}" data-cf-dot></span>
      <input id="ev-title" class="cf-title" value="${esc(ev ? ev.title : '')}" placeholder="제목" maxlength="60" autocomplete="off" aria-label="제목">
    </div>
    <div id="ev-normal">
      <div class="cf-label">내역 정보</div>
    </div>
    <div class="cf-own" id="ev-own" role="group" aria-label="담당">
      ${ownerOpts.map(([v, l]) => `<button type="button" class="cf-ownbtn ${v}" data-cf-owner="${v}" aria-pressed="false"><i class="od ${v}"></i>${esc(l)}</button>`).join('')}
    </div>
    <div class="cf-label" id="ev-when-label">일시</div>
    <div class="cf-fields">
      <div class="cf-row"><label class="cf-fl" for="ev-date">시작일</label><div class="cf-fv-wrap">${dateInputHTML('ev-date', d, { label: '시작일' })}</div></div>
      <div class="cf-row" id="ev-time-f"><label class="cf-fl" for="ev-time">시간</label><div class="cf-fv-wrap">${timeInputHTML('ev-time', ev && ev.time ? ev.time : '', { label: '시간', placeholder: '종일', allowEmpty: true })}</div></div>
      <div class="cf-row" id="ev-end-f"><label class="cf-fl" for="ev-end">종료일</label><div class="cf-fv-wrap">${dateInputHTML('ev-end', evEnd, { label: '종료일(선택)' })}</div></div>
      <div class="cf-row hidden" id="ev-leave-kind-f"><label class="cf-fl" for="ev-leave-kind">종류</label><select class="cf-fv cf-select" id="ev-leave-kind">${Object.entries(LEAVE_KIND_LABEL).map(([v, l]) => `<option value="${v}">${l}</option>`).join('')}</select></div>
      <div class="cf-row hidden" id="ev-leave-end-f"><label class="cf-fl" for="ev-leave-end">종료일</label><div class="cf-fv-wrap">${dateInputHTML('ev-leave-end', '', { label: '종료일' })}</div></div>
      <div class="cf-row"><label class="cf-fl" for="ev-note">메모</label><input class="cf-fv" id="ev-note" value="${esc(ev && ev.note ? ev.note : '')}" placeholder="선택 입력" maxlength="80" autocomplete="off"></div>
    </div>
    <div class="cf-note" id="ev-hint">여러 날 일정은 종료일을 정하면 달력에 연속 바로 이어져요. ‘휴직’을 고르면 종류·종료일·메모만 입력해요.</div>
    <select id="ev-mode" class="hidden" aria-hidden="true" tabindex="-1"><option value="normal">일정 · 할 일</option><option value="leave">🏖️ 휴직</option></select>
    <select id="ev-kind" class="hidden" aria-hidden="true" tabindex="-1"><option value="event">일정</option><option value="todo">할 일</option></select>
    <select id="ev-owner" class="hidden" aria-hidden="true" tabindex="-1">${ownerOpts.map(([v, l]) => `<option value="${v}">${esc(l)}</option>`).join('')}</select>
  </div>`;
  const foot = `${ev ? '<button class="cf-del" type="button" data-del>삭제</button>' : ''}<button class="cf-save" type="button" data-save>${ev ? '저장' : '등록'}</button>`;
  let mounted = false;
  openSheet({
    title, html, foot, screen: true, id: 'event-form', dirty: () => mounted,
    onMount(sheet) {
      const q = s => sheet.querySelector(s);
      const apply = () => {
        const isLeave = formMode === 'leave';
        // v1.2.20(검수 반영): 휴직은 두 사람 중 한 명 — 공동은 고를 수 없으니 남아 있으면 본인으로
        if (isLeave && ownerState === 'shared') ownerState = 'me';
        if (q('#ev-mode')) q('#ev-mode').value = formMode === 'leave' ? 'leave' : 'normal';
        if (q('#ev-kind')) q('#ev-kind').value = formMode === 'todo' ? 'todo' : 'event';
        if (q('#ev-owner')) q('#ev-owner').value = ownerState;
        sheet.querySelectorAll('[data-cf-seg]').forEach(b => { const on = b.dataset.cfSeg === formMode; b.classList.toggle('on', on); b.setAttribute('aria-selected', on ? 'true' : 'false'); });
        sheet.querySelectorAll('[data-cf-owner]').forEach(b => { const on = b.dataset.cfOwner === ownerState; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on ? 'true' : 'false'); });
        const dot = q('[data-cf-dot]'); if (dot) dot.className = `cf-dot ${ownerState}`;
        q('#ev-normal').classList.toggle('hidden', isLeave);
        const sharedBtn = q('[data-cf-owner="shared"]'); if (sharedBtn) sharedBtn.classList.toggle('hidden', isLeave);
        q('#ev-title-row').classList.toggle('hidden', isLeave);
        q('#ev-time-f').classList.toggle('hidden', isLeave);
        q('#ev-end-f').classList.toggle('hidden', isLeave);
        q('#ev-leave-kind-f').classList.toggle('hidden', !isLeave);
        q('#ev-leave-end-f').classList.toggle('hidden', !isLeave);
        const wl = q('#ev-when-label'); if (wl) wl.textContent = isLeave ? '휴직 기간' : '일시';
        const hint = q('#ev-hint'); if (hint) hint.textContent = isLeave ? '휴직은 시작일·종료일(모르면 비움)과 종류·메모만 입력해요.' : '여러 날 일정은 종료일을 정하면 달력에 연속 바로 이어져요. ‘휴직’을 고르면 종류·종료일·메모만 입력해요.';
      };
      // (검수 반영) dirty는 실제로 종류·담당을 누르거나 글자를 입력했을 때만 true
      const leaveSeg = sheet.querySelector('[data-cf-seg="leave"]'); if (leaveSeg && ev) leaveSeg.classList.add('hidden');
      sheet.querySelectorAll('[data-cf-seg]').forEach(b => b.addEventListener('click', () => { formMode = b.dataset.cfSeg; mounted = true; apply(); }));
      sheet.querySelectorAll('[data-cf-owner]').forEach(b => b.addEventListener('click', () => { ownerState = b.dataset.cfOwner; mounted = true; apply(); }));
      sheet.addEventListener('input', () => { mounted = true; });
      sheet.addEventListener('change', () => { mounted = true; });
      if (q('#ev-mode')) q('#ev-mode').addEventListener('change', () => { formMode = q('#ev-mode').value === 'leave' ? 'leave' : 'event'; mounted = true; apply(); });
      apply();
      const save = () => {
        if (formMode === 'leave') {
          const member = ownerState === 'wife' ? 'wife' : 'me';
          const start = q('#ev-date').value; const end = textOrNull(q('#ev-leave-end').value);
          if (!start) { toast('시작일을 선택해 주세요'); return; }
          if (end && end < start) { toast('종료일은 시작일보다 빠를 수 없어요'); return; }
          mounted = false;
          import('./store.js').then(({ store }) => {
            store.state.leave_periods = store.state.leave_periods || [];
            store.state.leave_periods.push({ id: uid('lv'), member, kind: q('#ev-leave-kind').value, start_date: start, end_date: end, memo: textOrNull(q('#ev-note').value) });
            store.save('leave-add');
            closeSheet(true);
            toast(`${memberName(store.state.profile, member)} 휴직 기간을 등록했어요`);
          });
          return;
        }
        const t = textOrNull(q('#ev-title').value);
        const dt = q('#ev-date').value;
        if (!t) { toast('제목을 입력해 주세요'); return; }
        if (!dt) { toast('날짜를 선택해 주세요'); return; }
        // v1.2.8: 종료일(선택) — 시작일보다 빠르면 막고, 같거나 비면 하루 일정(endDate 없음)
        const endRaw = textOrNull(q('#ev-end').value);
        if (endRaw && endRaw < dt) { toast('종료일은 시작일보다 빠를 수 없어요'); return; }
        const endDate = endRaw && endRaw > dt ? endRaw : null;
        const payload = { title: t, date: dt, endDate, time: textOrNull(q('#ev-time').value), owner: ownerState, kind: formMode === 'todo' ? 'todo' : 'event', note: textOrNull(q('#ev-note').value) };
        if (!endDate) delete payload.endDate;
        if (ev) { Object.assign(ev, payload); if (!endDate) delete ev.endDate; }
        else state.events.push({ id: uid('ev'), done: false, done_at: null, ...payload });
        mounted = false;
        import('./store.js').then(({ store }) => store.save('event'));
        closeSheet(true);
        toast(ev ? '일정을 수정했어요' : '일정을 추가했어요');
      };
      q('[data-save]').addEventListener('click', save);
      const cancelBtn = sheet.querySelector('[data-cancel]');
      if (cancelBtn) cancelBtn.addEventListener('click', () => { mounted = false; closeSheet(true); });
      const del = sheet.querySelector('[data-del]');
      if (del) del.addEventListener('click', () => {
        mounted = false;
        closeSheet(true);
        import('./store.js').then(({ store }) => {
          const idx = store.state.events.findIndex(e => e.id === ev.id);
          if (idx >= 0) { const [removed] = store.state.events.splice(idx, 1); store.save('event-del'); toast('일정을 삭제했어요', { action: '되돌리기', onAction: () => { store.state.events.push(removed); store.save('undo'); } }); }
        });
      });
    },
  });
}

// ── 시트: 휴직 기간 수정(달력 상세의 휴직 줄을 눌러 바로 열림) ───────────────
function openLeaveEditSheet(state, ctx, leaveId) {
  const l = (state.leave_periods || []).find(x => x.id === leaveId);
  if (!l) { toast('휴직 기록을 찾지 못했어요'); return; }
  const html = `<div class="form-stack">
    <div class="form-grid">
      <div class="field"><label for="lv-member">누구</label><select class="input" id="lv-member"><option value="me"${l.member === 'me' ? ' selected' : ''}>${esc(memberName(state.profile, 'me'))}</option><option value="wife"${l.member === 'wife' ? ' selected' : ''}>${esc(memberName(state.profile, 'wife'))}</option></select></div>
      <div class="field"><label for="lv-kind">종류</label><select class="input" id="lv-kind">${Object.entries(LEAVE_KIND_LABEL).map(([v, lab]) => `<option value="${v}"${l.kind === v ? ' selected' : ''}>${esc(lab)}</option>`).join('')}</select></div>
      <div class="field"><label for="lv-start">시작일</label>${dateInputHTML('lv-start', l.start_date || '', { label: '시작일' })}</div>
      <div class="field"><label for="lv-end">종료일 (모르면 비움)</label>${dateInputHTML('lv-end', l.end_date || '', { label: '종료일' })}</div>
      <div class="field full"><label for="lv-memo">메모</label><input class="input" id="lv-memo" value="${esc(l.memo || '')}" placeholder="선택"></div>
    </div>
    <div class="tiny muted">날짜는 숫자만 쳐도 돼요 (예: 20261226 → 2026-12-26)</div>
  </div>`;
  const foot = '<button class="btn danger auto" type="button" data-del>삭제</button><button class="btn ghost auto" type="button" data-cancel>취소</button><button class="btn primary" type="button" data-save>저장</button>';
  openSheet({
    title: '휴직 기간 수정', html, foot, id: 'leave-edit-sheet',
    onMount(sheet) {
      const q = s => sheet.querySelector(s);
      q('[data-cancel]').addEventListener('click', () => closeSheet(true));
      q('[data-save]').addEventListener('click', () => {
        const start = textOrNull(q('#lv-start').value);
        const end = textOrNull(q('#lv-end').value);
        if (!start && !end) { toast('시작일이나 종료일을 하나 이상 입력해 주세요'); return; }
        if (start && end && end < start) { toast('종료일은 시작일보다 빠를 수 없어요'); return; }
        const st = window.__rakhome.store;
        const cur = (st.state.leave_periods || []).find(x => x.id === leaveId);
        if (!cur) return;
        cur.member = q('#lv-member').value === 'wife' ? 'wife' : 'me';
        cur.kind = q('#lv-kind').value;
        cur.start_date = start; cur.end_date = end;
        cur.memo = textOrNull(q('#lv-memo').value);
        st.save('leave-edit');
        closeSheet(true);
        toast('휴직 기간을 저장했어요');
      });
      const del = q('[data-del]');
      if (del) del.addEventListener('click', () => {
        confirmSheet({
          title: '휴직 기간 삭제', lines: [`<b>${esc(memberName(state.profile, l.member))} ${esc(LEAVE_KIND_LABEL[l.kind] || '휴직')}</b> 기간을 삭제할까요?`], confirmText: '삭제', tone: 'danger',
          onConfirm: () => { const st = window.__rakhome.store; st.state.leave_periods = (st.state.leave_periods || []).filter(x => x.id !== leaveId); st.save('leave-del'); toast('휴직 기간을 삭제했어요'); },
        });
      });
    },
  });
}

// ── 시트: 지출/수입/이체 입력 ───────────────────────────────
let txDraft = null;
// v1.2.39(사용자 요청 · 클로드 협의): 분류 검색 입력칸 제거 · 금액 바로 아래에 내용(옛 메모) 입력 — 탭별 직관적인 이름과 예시
const TX_MEMO_LABEL = { expense: '지출 내용', income: '수입 내용', transfer: '이체 내용' };
const TX_MEMO_PH = { expense: '예: 마트 장보기', income: '예: 1월 급여', transfer: '예: 적금 이체' };
const txMemoLabel = (k) => TX_MEMO_LABEL[k] || TX_MEMO_LABEL.expense;
const txMemoPh = (k) => TX_MEMO_PH[k] || TX_MEMO_PH.expense;
export function openTxSheet(state, ctx, { date, txId = null, prefill = null } = {}) {
  const tx = txId ? state.transactions.find(t => t.id === txId) : null;
  const curDate = tx ? tx.entry_date : (date || state.settings.selected_date || todayKST());
  const draft = tx
    ? { kind: tx.kind, amount: String(tx.amount), category_id: tx.category_id, group_only: !!tx.group_only, member: tx.member, payment_method: tx.payment_method || '', memo: tx.memo || '', budget_scope: tx.budget_scope || 'living', date: tx.entry_date, needs_check: !!tx.needs_check }
    : { kind: (prefill && prefill.kind) || 'expense', amount: prefill && prefill.amount ? String(prefill.amount) : '', category_id: null, group_only: false, member: (prefill && prefill.member) || 'shared', payment_method: (prefill && prefill.payment_method) || '', memo: (prefill && prefill.memo) || '', budget_scope: 'living', date: curDate, needs_check: !!(prefill && prefill.needs_check) };
  txDraft = draft;
  const origCatId = tx ? tx.category_id : null; // v1.2.40: 기존 내역 수정 시 원래 category_id(세부분류 포함) 보존용
  const catById2 = id => state.categories.find(c => c.id === id);

  // v1.2.40(사용자 요청): 분류(큰 분류) 하나만 고른다 — 세부분류 선택 영역 제거.
  //  · 새 선택은 groupRepCategory(그 그룹의 대표 id)로 저장 · 기존 내역 수정 시 같은 그룹이면 원래 category_id 보존.
  function activeGroups(type) {
    const groups = [];
    for (const c of state.categories) {
      if (c.type !== type || !c.is_active) continue;
      let g = groups.find(x => x.name === c.group_name);
      if (!g) { g = { name: c.group_name, icon: c.icon || '🏷️' }; groups.push(g); }
    }
    return groups;
  }
  function recentGroups(type) {
    const groups = activeGroups(type);
    const byName = new Map(groups.map(g => [g.name, g]));
    const fav = new Set(state.category_favorites || []);
    const scores = new Map();
    for (const c of state.categories) {
      if (!c || c.type !== type || !c.is_active || !byName.has(c.group_name)) continue;
      const sc = (fav.has(c.id) ? 1000 : 0) + (c.use_count || 0) * 10;
      if (sc > 0) scores.set(c.group_name, (scores.get(c.group_name) || 0) + sc);
    }
    const ranked = [...scores.entries()].sort((a, b) => b[1] - a[1]).map(([n]) => byName.get(n)).filter(Boolean);
    return (ranked.length ? ranked : groups).slice(0, 6);
  }
  function pickGroup(name) {
    const d = txDraft;
    const type = catType(d.kind);
    const cur = d.category_id ? catById2(d.category_id) : null;
    if (cur && cur.type === type && cur.group_name === name) return; // 이미 이 그룹 — 기존 id 그대로
    const orig = origCatId ? catById2(origCatId) : null;
    if (orig && orig.type === type && orig.group_name === name) { d.category_id = orig.id; d.group_only = !!tx.group_only; return; } // 원래 그룹으로 되돌아오면 원래 id·표식 보존
    const rep = groupRepCategory(state.categories, type, name);
    if (rep) { d.category_id = rep.id; d.group_only = true; }
  }
  function catBodyHTML() {
    const d = txDraft;
    const type = catType(d.kind);
    const selCat = d.category_id ? catById2(d.category_id) : null;
    const selGroup = selCat ? selCat.group_name : '';
    const pins = recentGroups(type);
    const groups = activeGroups(type);
    const catBtn = (g) => `<button type="button" class="btn ghost cat-btn${selGroup === g.name ? ' active' : ''}" data-group="${esc(g.name)}" aria-pressed="${selGroup === g.name ? 'true' : 'false'}"><span class="ico" aria-hidden="true">${esc(g.icon)}</span><span class="cat-name">${esc(g.name)}</span></button>`;
    const groupChip = (g) => `<button type="button" class="chip${selGroup === g.name ? ' active' : ''}" data-group-pick="${esc(g.name)}" aria-pressed="${selGroup === g.name ? 'true' : 'false'}">${esc(g.name)}</button>`;
    let html = '';
    if (selCat) html += `<div class="badge tone-accent" style="margin-bottom:6px">선택: ${esc(selCat.group_name)}</div>`;
    html += `<div class="small bold muted" style="margin:4px 0">최근</div>
        <div class="chip-row chip-scroll" style="margin-bottom:8px">${pins.map(groupChip).join('')}</div>`;
    html += `<div class="small bold muted" style="margin:4px 0">분류</div>
        <div class="cat-grid">${groups.map(catBtn).join('')}</div>`;
    return html;
  }

  function sheetHTML() {
    const d = txDraft;
    return `<div class="form-stack">
      <div class="seg" role="tablist" aria-label="종류">
        <button type="button" class="${d.kind === 'expense' ? 'active' : ''}" data-kind="expense">지출</button>
        <button type="button" class="${d.kind === 'income' ? 'active' : ''}" data-kind="income">수입</button>
        <button type="button" class="${d.kind === 'transfer' ? 'active' : ''}" data-kind="transfer">이체</button>
      </div>
      <div class="field"><label for="tx-amount">금액</label>
        <div class="input-wrap"><input class="input" id="tx-amount" inputmode="numeric" data-money placeholder="0" value="${esc(d.amount)}" style="font-size:20px;font-weight:800"><span class="suffix">원</span></div>
      </div>
      <div class="field"><label for="tx-memo">${txMemoLabel(d.kind)}</label><input class="input" id="tx-memo" enterkeyhint="done" autocomplete="off" placeholder="${esc(txMemoPh(d.kind))}" value="${esc(d.memo)}"></div>
      <div id="tx-cat-body">${catBodyHTML()}</div>
      <div class="form-grid">
        <div class="field"><label for="tx-date">날짜</label>${dateInputHTML('tx-date', d.date, { label: '날짜' })}</div>
        <div class="field"><label for="tx-member">결제</label><select class="input" id="tx-member">${[['me', memberName(state.profile, 'me')], ['wife', memberName(state.profile, 'wife')], ['shared', '공동']].map(([v, l]) => `<option value="${v}"${d.member === v ? ' selected' : ''}>${esc(l)}</option>`).join('')}</select></div>
        <div class="field"><label for="tx-pay">결제 수단</label><input class="input" id="tx-pay" placeholder="선택" value="${esc(d.payment_method)}"></div>
        <div class="field"><label for="tx-scope">예산 포함</label><select class="input" id="tx-scope"><option value="living"${d.budget_scope === 'living' ? ' selected' : ''}>생활비 포함</option><option value="other"${d.budget_scope === 'other' ? ' selected' : ''}>별도</option></select></div>
      </div>
      ${d.needs_check ? '<div class="check-need">확인 필요 — 사진 인식값을 확인해 주세요</div>' : ''}
    </div>`;
  }
  const foot = `${tx ? '<button class="btn danger auto" type="button" data-del>삭제</button>' : ''}<button class="btn ghost auto" type="button" data-cancel>취소</button><button class="btn primary" type="button" data-save>저장</button>`;
  let mounted = false;
  openSheet({
    title: tx ? '지출/수입 수정' : '지출/수입 추가', html: sheetHTML(), foot, dirty: () => mounted, wide: true,
    onMount(sheet) {
      const q = sel => sheet.querySelector(sel);
      const collect = () => {
        const d = txDraft;
        d.amount = q('#tx-amount').value; d.date = q('#tx-date').value;
        d.member = q('#tx-member').value; d.payment_method = q('#tx-pay').value;
        d.budget_scope = q('#tx-scope').value; d.memo = q('#tx-memo').value;
      };
      const repaintCats = () => { q('#tx-cat-body').innerHTML = catBodyHTML(); };
      sheet.addEventListener('click', (e) => {
        const kindBtn = e.target.closest('[data-kind]');
        if (kindBtn) {
          collect(); const prevType = catType(txDraft.kind);
          txDraft.kind = kindBtn.dataset.kind;
          if (catType(txDraft.kind) !== prevType) { txDraft.category_id = null; txDraft.group_only = false; }
          sheet.querySelectorAll('[data-kind]').forEach(b => b.classList.toggle('active', b.dataset.kind === txDraft.kind));
          const ml = sheet.querySelector('label[for="tx-memo"]'); if (ml) ml.textContent = txMemoLabel(txDraft.kind);
          const mi = q('#tx-memo'); if (mi) mi.placeholder = txMemoPh(txDraft.kind);
          repaintCats();
          return;
        }
        const groupBtn = e.target.closest('[data-group]');
        if (groupBtn) { pickGroup(groupBtn.dataset.group); mounted = true; repaintCats(); return; }
        const groupPick = e.target.closest('[data-group-pick]');
        if (groupPick) { pickGroup(groupPick.dataset.groupPick); mounted = true; repaintCats(); return; }
      });
      sheet.addEventListener('input', (e) => {
        if (e.target.id === 'tx-amount' || e.target.id === 'tx-date' || e.target.id === 'tx-member' || e.target.id === 'tx-pay' || e.target.id === 'tx-scope' || e.target.id === 'tx-memo') { collect(); mounted = true; }
      });
      q('[data-cancel]').addEventListener('click', () => { mounted = false; closeSheet(true); });
      const save = () => {
        collect();
        const amt = numOrNull(txDraft.amount);
        if (!amt || amt <= 0) { toast('금액을 입력해 주세요'); q('#tx-amount').focus(); return; }
        if (!txDraft.category_id) { toast('분류를 골라 주세요'); return; }
        if (!txDraft.date) { toast('날짜를 선택해 주세요'); return; }
        const cat = catById2(txDraft.category_id);
        const payload = {
          entry_date: txDraft.date, kind: txDraft.kind, amount: Math.round(amt), category_id: txDraft.category_id, group_only: !!txDraft.group_only,
          budget_scope: txDraft.kind === 'expense' ? txDraft.budget_scope : 'other', member: txDraft.member,
          payment_method: textOrNull(txDraft.payment_method), memo: textOrNull(txDraft.memo), needs_check: !!txDraft.needs_check,
        };
        mounted = false;
        import('./store.js').then(({ store }) => {
          if (tx) {
            const cur = store.state.transactions.find(t => t.id === tx.id);
            if (cur) Object.assign(cur, payload);
          } else {
            store.state.transactions.push({ id: uid('tx'), created_at: new Date(Date.now() + 9 * 3600e3).toISOString().replace('T', ' ').slice(0, 16), photo_path: null, ...payload });
            if (cat) cat.use_count = (cat.use_count || 0) + 1;
          }
          store.state.settings.selected_date = payload.entry_date;
          store.save('tx');
          closeSheet(true);
          toast(tx ? '내역을 수정했어요' : `${fmtWon(payload.amount)} 저장했어요`);
        });
      };
      q('[data-save]').addEventListener('click', save);
      const del = q('[data-del]');
      if (del) del.addEventListener('click', () => {
        mounted = false;
        import('./store.js').then(({ store }) => {
          const idx = store.state.transactions.findIndex(t => t.id === tx.id);
          if (idx >= 0) {
            const [removed] = store.state.transactions.splice(idx, 1);
            store.save('tx-del');
            closeSheet(true);
            toast('내역을 삭제했어요', { action: '되돌리기', onAction: () => { store.state.transactions.push(removed); store.save('undo'); } });
          }
        });
      });
      mounted = true;
    },
  });
}

// ── 관리비 상세 시트 ───────────────────────────────
export function openBillDetailSheet(state, ctx, billId) {
  const bills = [...state.utility_bills].sort((a, b) => (b.billing_month || '').localeCompare(a.billing_month || ''));
  const b = bills.find(x => x.id === billId) || bills[0];
  if (!b) { toast('저장된 관리비가 없어요'); return; }
  const items = [...(b.items || [])].sort((a, b2) => (b2.amount || 0) - (a.amount || 0));
  const html = `<div class="stack">
    <div class="card soft tight">
      <div class="row between"><span class="bold">${esc(fmtKoMonth(b.billing_month))}분</span><span class="item-amt">${esc(fmtWon(b.total_amount))}</span></div>
      <div class="small muted mt4">납부 마감 <span class="nw">${esc(fmtKoDate(b.due_date) || '미확인')}</span>${b.payment_method ? ' · ' + esc(b.payment_method) : ''}${b.mom_diff != null ? ` · 전월 대비 ${b.mom_diff >= 0 ? '+' : '−'}${esc(fmtWon(Math.abs(b.mom_diff)))}` : ''}</div>
    </div>
    <div class="card tight">
      <div class="small bold muted" style="margin-bottom:4px">항목 ${items.length}</div>
      ${items.map(it => `<div class="row between" style="padding:5px 0;border-bottom:1px solid var(--line);min-height:34px">
        <span class="small bold">${esc(it.name)}${it.usage != null ? `<span class="muted" style="font-weight:600"> ${esc(String(it.usage))}${esc(it.unit || '')}</span>` : ''}</span>
        <span class="row" style="gap:6px"><span class="small num bold">${esc(fmtWon(it.amount))}</span>${it.diff_prev != null && it.diff_prev !== 0 ? `<span class="tiny bold" style="color:${it.diff_prev > 0 ? 'var(--danger-text)' : 'var(--ok-text)'}">${it.diff_prev > 0 ? '▲' : '▼'}${esc(fmtMan(Math.abs(it.diff_prev)))}</span>` : ''}</span>
      </div>`).join('')}
    </div>
    <button class="btn danger block" type="button" data-act="bill-delete" data-id="${esc(b.id)}">이 관리비 기록 삭제</button>
  </div>`;
  openSheet({ title: '관리비 상세', html, wide: true });
}

// ── v1.2.26: 추억 읽기 전용 뷰어 — 공용 라이트박스(인화지 질감 + 날짜·시간 + 제목 + 일기 + [수정][사진 저장]) ──
function openMemoryViewer(mem, ctx) {
  // v1.2.33(사용자 지시): 날짜·시간은 사진 안 주황 스탬프에만 — 상단 헤더·사진 밑 여백의 날짜 문구 제거 · 여백은 직접 쓰는 한 줄 손글씨 메모
  openLightbox({
    kind: 'polaroid',
    heading: mem.title || '추억',
    badge: mem.title ? '추억' : '',
    onMemoChange: (val) => {
      const st = import_store().store; if (!st) return;
      const cur = (st.state.memories || []).find(x => x.id === mem.id); if (!cur) return;
      cur.memo = val || null; st.save('memory-memo');
    },
    items: [{
      kind: 'polaroid', src: mem.photo || '', title: mem.title || '', note: mem.note || '', ...(Object.prototype.hasOwnProperty.call(mem, 'memo') ? { memo: mem.memo || '' } : {}),
      date: mem.date || '', time: mem.taken_time || '', stamp: mem.stamp !== false,
      alt: [mem.title || '추억', mem.date || '', mem.taken_time || ''].filter(Boolean).join(' · '),
    }],
    actions: [
      { id: 'edit', label: '✎ 수정', onClick: ({ close }) => { close('action'); const st = import_store().state; openMemorySheet(st, ctx, null, mem.id); } },
      { id: 'save', label: '사진 저장', primary: true, onClick: async () => {
        try {
          const stNow = import_store().store; const fresh = ((stNow && stNow.state.memories) || []).find(x => x.id === mem.id) || mem; // 방금 고친 메모를 저장 PNG 에 반영
          const info = await exportPolaroidPng(fresh);
          window.__rakhome.lastPolaroid = info;
          if (info.android) toast(info.ok === false ? (info.message || '사진을 저장하지 못했어요') : (info.message || '사진으로 저장했어요'));
          else toast(`사진으로 저장 · ${info.width}×${info.height}`);
        } catch (err) { toast('사진을 만들지 못했어요'); }
      } },
    ],
  });
}

// ── 시트: 캘린더 추억(폴라로이드 사진 + 일기) ───────────────────────────────
function openMemorySheet(state, ctx, date, memoryId = null) {
  const mem = memoryId ? (state.memories || []).find(m => m.id === memoryId) : null;
  const d = mem ? mem.date : (date || state.settings.selected_date || todayKST());
  const nowHM = new Date(Date.now() + 9 * 3600 * 1000).toISOString().slice(11, 16);
  let photoData = mem ? mem.photo : null;
  const html = `<div class="form-stack">
    <div id="mem-preview-wrap"></div>
    <div id="mem-photo-err" class="mem-photo-err" role="alert" hidden></div>
    <canvas id="mem-canvas" class="mem-canvas hidden" aria-label="폴라로이드 미리보기"></canvas>
    <div class="row" style="gap:6px">
      <button class="btn soft sq grow" type="button" id="mem-pick">사진 선택</button>
      <button class="btn ghost sq" type="button" id="mem-export">사진으로 저장</button>
      <input type="file" id="mem-file" accept="image/*" class="hidden">
    </div>
    <div class="field"><label for="mem-title">한 줄 제목</label><input class="input" id="mem-title" value="${esc(mem ? (mem.title || '') : '')}" placeholder="한 줄 제목" maxlength="40"></div>
    <div class="field"><label for="mem-memo">사진 밑 한 줄 메모 <span class="tiny muted">(손글씨)</span></label><input class="input" id="mem-memo" value="${esc(mem ? (('memo' in mem) ? (mem.memo || '') : (mem.note || '').slice(0, 60)) : '')}" placeholder="예: 크리스마스 저녁, 촛불 하나" maxlength="60"><span class="hint">사진 밑 여백에 교보손글씨로 들어가요 · 비우면 여백이 깔끔하게 비어요 (뷰어에서 여백을 눌러도 바로 입력)</span></div>
    <div class="field"><label for="mem-note">일기</label><textarea class="input" id="mem-note" rows="2" placeholder="짧은 메모" maxlength="120">${esc(mem ? (mem.note || '') : '')}</textarea><span class="hint">사진에 담기는 건 한 줄 메모까지예요</span></div>
    <div class="form-grid">
      <div class="field"><label for="mem-date">날짜</label>${dateInputHTML('mem-date', d, { label: '날짜' })}</div>
      <div class="field"><label for="mem-time">시간</label>${timeInputHTML('mem-time', mem ? (mem.taken_time || '') : nowHM, { label: '시간' })}</div>
    </div>
    <label class="row small bold" style="gap:6px;min-height:44px"><input type="checkbox" id="mem-stamp" ${(!mem || mem.stamp !== false) ? 'checked' : ''} style="width:20px;height:20px"> 날짜·시간 넣기</label>
  </div>`;
  const foot = `${mem ? '<button class="btn danger auto" type="button" data-del>삭제</button>' : ''}<button class="btn ghost auto" type="button" data-cancel>취소</button><button class="btn primary" type="button" data-save>저장</button>`;
  openSheet({
    title: mem ? '추억 수정' : '추억', html, foot, wide: true,
    onMount(sheet) {
      const q = s2 => sheet.querySelector(s2);
      if (mem) q('#mem-pick').textContent = '사진 변경';
      const form = () => ({ date: q('#mem-date').value || d, title: textOrNull(q('#mem-title').value), note: textOrNull(q('#mem-note').value), memo: textOrNull(q('#mem-memo').value), taken_time: textOrNull(q('#mem-time').value), stamp: q('#mem-stamp').checked, photo: photoData });
      const draw = async () => {
        const cv = q('#mem-canvas'); const wrap = q('#mem-preview-wrap');
        if (!photoData) { cv.classList.add('hidden'); if (wrap) wrap.innerHTML = '<div class="empty">사진을 추가하면 폴라로이드로 보여요</div>'; return; }
        try {
          const f = form();
          const c = await renderPolaroid(photoData, { title: f.title || '', note: f.note || '', memo: f.memo || '', date: f.date, time: f.taken_time || '', stamp: f.stamp });
          cv.width = c.width; cv.height = c.height;
          cv.getContext('2d').drawImage(c, 0, 0);
          cv.classList.remove('hidden');
          if (wrap) wrap.innerHTML = '';
        } catch (e) { console.warn('[rakhome] polaroid', e); }
      };
      draw();
      const setPhotoErr = (msg) => { const el = q('#mem-photo-err'); if (!el) return; if (msg) { el.textContent = msg; el.hidden = false; } else { el.textContent = ''; el.hidden = true; } };
      let pickSeq = 0;
      let photoBusy = false;
      let pickLabel = mem ? '사진 변경' : '사진 선택';
      q('#mem-pick').addEventListener('click', () => q('#mem-file').click());
      q('#mem-file').addEventListener('change', async (e) => {
        const inp = e.target;
        const f = inp.files && inp.files[0];
        if (!f) { try { inp.value = ''; } catch (e0) {} return; }
        const seq = ++pickSeq;
        if (!isLikelyImageFile(f)) { const m = '사진 파일만 추가할 수 있어요'; setPhotoErr(m); toast(m); try { inp.value = ''; } catch (e0) {} return; }
        const pickBtn = q('#mem-pick');
        photoBusy = true;
        if (pickBtn) { pickBtn.disabled = true; pickBtn.textContent = '불러오는 중…'; }
        try {
          // v1.2.22: processImageSquare가 25MB 선검사 → 원본 바이트 읽기 → magic byte 판별 → bitmap/blob/data 폴백 → 캔버스 640px
          const out = await processImageSquare(f, 640, 0.78);
          if (seq !== pickSeq) return;
          photoData = out;
          pickLabel = '사진 변경';
          setPhotoErr('');
          draw();
        } catch (err) {
          if (seq !== pickSeq) return;
          console.warn('[rakhome] memory photo', err);
          // 실패해도 기존에 골라 둔 사진·제목·일기·날짜·시간은 그대로 둔다. 자세한 진단은 시트 안에, 짧은 요약은 토스트로.
          setPhotoErr(photoErrorMessage(err));
          toast('사진을 불러오지 못했어요 · ' + photoErrorShort(err));
        } finally {
          photoBusy = false;
          if (pickBtn) { pickBtn.disabled = false; pickBtn.textContent = pickLabel; }
          try { inp.value = ''; } catch (e0) {}   // v1.2.22: 처리(성공·실패)가 끝난 뒤에만 입력을 비운다(Android content 파일 보호)
        }
      });
      ['#mem-title', '#mem-memo', '#mem-note', '#mem-date', '#mem-time', '#mem-stamp'].forEach(sel => {
        const el = q(sel); if (!el) return;
        el.addEventListener('input', () => draw());
        el.addEventListener('change', () => draw());
      });
      q('#mem-export').addEventListener('click', async () => {
        if (photoBusy) { toast('사진을 불러오는 중이에요'); return; }
        if (!photoData) { toast('사진을 먼저 추가해 주세요'); return; }
        try {
          const info = await exportPolaroidPng({ ...form(), id: 'preview' });
          window.__rakhome.lastPolaroid = info;
          if (info.android) toast(info.ok === false ? (info.message || '사진을 저장하지 못했어요') : (info.message || '사진으로 저장했어요'));
          else toast(`사진으로 저장 · ${info.width}×${info.height}`);
        } catch (err) { toast('사진을 만들지 못했어요'); }
      });
      q('[data-cancel]').addEventListener('click', () => closeSheet(true));
      q('[data-save]').addEventListener('click', () => {
        if (photoBusy) { toast('사진을 불러오는 중이에요'); return; }
        if (!photoData) { toast('사진을 먼저 추가해 주세요'); return; }
        const f = form();
        const st = window.__rakhome.store;
        st.state.memories = st.state.memories || [];
        const snapshot = JSON.stringify(st.state.memories);
        let newId = null;
        if (mem) { const cur = st.state.memories.find(x => x.id === mem.id); if (cur) Object.assign(cur, f); }
        else { newId = uid('mem'); st.state.memories.push({ id: newId, created_at: new Date(Date.now() + 9 * 3600e3).toISOString().replace('T', ' ').slice(0, 16), ...f }); }
        const prevSel = st.state.settings.selected_date;
        st.state.settings.selected_date = f.date;
        const saved = st.save('memory');
        if (saved === false) {
          // 저장 실패(용량 초과 등) — 메모리 상태를 되돌리고 시트를 유지해 사용자가 알 수 있게 한다
          st.state.memories = JSON.parse(snapshot);
          st.state.settings.selected_date = prevSel;
          st.emit('revert');
          toast('저장 공간이 부족해요. 오래된 사진이나 백업을 정리해 주세요.');
          return;
        }
        closeSheet(true);
        toast(mem ? '추억을 수정했어요' : '추억을 저장했어요');
      });
      const del = q('[data-del]');
      if (del) del.addEventListener('click', () => {
        // 수정 시트 위에 확인 시트를 쌓는다 — 취소하면 수정 시트로 돌아오고, 확인하면 둘 다 닫힌다
        confirmSheet({
          title: '추억 삭제', lines: [`<b>${esc(mem.title || mem.date)}</b> 삭제할까요?`], confirmText: '삭제', tone: 'danger',
          onConfirm: () => { const st = window.__rakhome.store; st.state.memories = (st.state.memories || []).filter(x => x.id !== mem.id); st.save('memory-del'); toast('삭제했어요'); },
        });
      });
    },
  });
}

// v1.2.20 — 월 통계 시트 (달력 ⌄ → 월 통계 / 기능 찾기) · 관리비 분석 시트
function statsSheetBody(state) {
  const month = state.settings.calendar_month || currentMonthKST();
  const sums = getTxSums(state, month);
  const segLabel = { expense: '지출', transfer: '저축·이체', income: '수입' };
  const groups = {}; let total = 0;
  for (const t of sums.txs) {
    if (t.kind !== statsSeg) continue;
    const c = catById(state, t.category_id);
    const g = c ? c.group_name : '분류 미정';
    if (!groups[g]) groups[g] = { sum: 0, subs: {} };
    groups[g].sum += t.amount; total += t.amount;
    const s = t.group_only ? g : (c ? c.sub_name : '분류 미정'); // v1.2.40: 분류만 고른 내역은 세부 항목에도 분류(그룹) 이름으로
    groups[g].subs[s] = (groups[g].subs[s] || 0) + t.amount;
  }
  const rows = Object.entries(groups).sort((a, b) => b[1].sum - a[1].sum);
  const drill = (selGroup && selGroup.type === statsSeg && groups[selGroup.group]) ? (() => {
    const subs = Object.entries(groups[selGroup.group].subs).sort((a, b) => b[1] - a[1]);
    return `<div class="card soft mt8" id="cal-stats-drill"><div class="row between"><div class="bold small">${esc(selGroup.group)} · 세부 항목</div><button class="link-btn" type="button" data-st-close>닫기</button></div>${subs.map(([sub, v]) => `<button type="button" class="stat-group-row" data-st-sub="${esc(sub)}" data-st-group="${esc(selGroup.group)}"><span class="stat-group-name">${esc(sub)}</span><span class="stat-amt">${esc(fmtWon(v))}</span></button>`).join('')}</div>`;
  })() : '';
  return `<div class="card" id="cal-stats-card">
    <div class="seg" role="tablist" aria-label="통계 구분">
      ${['expense', 'transfer', 'income'].map(k => `<button type="button" class="${statsSeg === k ? 'active' : ''}" data-st-seg="${k}" aria-pressed="${statsSeg === k ? 'true' : 'false'}">${segLabel[k]}</button>`).join('')}
    </div>
    <div class="section-sub mt8">${segLabel[statsSeg]} ${esc(fmtWon(total))}</div>
    ${drill}
    ${rows.length ? `<div class="mt8">${rows.map(([g, v]) => `<button type="button" class="stat-group-row" data-st-group="${esc(g)}">
        <span class="stat-group-name">${esc(g)}</span>
        <span class="stat-bar"><i style="width:${total > 0 ? Math.max(3, Math.round(v.sum / total * 100)) : 0}%"></i></span>
        <span class="stat-amt">${esc(fmtWon(v.sum))}</span>
      </button>`).join('')}</div>` : `<div class="empty mt8">${segLabel[statsSeg]} 내역이 없어요</div>`}
    <hr class="divider">
    <div class="row between"><span class="small muted">분류</span><button class="btn ghost sq" type="button" data-st-cat>관리</button></div>
  </div>`;
}
export function openStatsSheet() {
  const st = import_store().store; if (!st) return;
  openSheet({
    title: '월 통계', id: 'stats-sheet', html: statsSheetBody(st.state),
    onMount(sheet) {
      const rer = () => { const b = sheet.querySelector('.sheet-body'); if (b) b.innerHTML = statsSheetBody(st.state); };
      rer(); // 뒤로 오기·수정 뒤에도 최신 내용
      sheet.addEventListener('click', (e) => {
        const el = e.target.closest('[data-st-seg],[data-st-group],[data-st-close],[data-st-sub],[data-st-cat]');
        if (!el) return;
        if (el.dataset.stSeg) { statsSeg = el.dataset.stSeg; selGroup = null; rer(); }
        else if (el.dataset.stClose !== undefined) { selGroup = null; rer(); }
        else if (el.dataset.stGroup) { selGroup = { type: statsSeg, group: el.dataset.stGroup }; rer(); }
        else if (el.dataset.stSub) { openSubListSheet(st.state, el.dataset.stGroup, el.dataset.stSub); }
        else if (el.dataset.stCat !== undefined) { openCategoryManagerSheet(st.state); }
      });
    },
  });
}
export function openBillAnalysisSheet() {
  const st = import_store().store; if (!st) return;
  const bodyHTML = () => renderBillAnalysis(st.state, null) || '<div class="empty">저장된 관리비가 없어요</div>';
  openSheet({ title: '관리비 분석', id: 'bill-analysis-sheet', html: bodyHTML(), onMount(sheet) { const b = sheet.querySelector('.sheet-body'); if (b) b.innerHTML = bodyHTML(); } });
}

export const actions = {
  'cal-prev': (ds, el, e, ctx) => { swipeCancel(); import('./store.js').then(({ store }) => { setCalMonth(store.state, addMonths(store.state.settings.calendar_month || currentMonthKST(), -1)); store.save('month'); }); },
  'cal-next': (ds, el, e, ctx) => { swipeCancel(); import('./store.js').then(({ store }) => { setCalMonth(store.state, addMonths(store.state.settings.calendar_month || currentMonthKST(), 1)); store.save('month'); }); },
  // v1.2.19(검수): '오늘'은 달을 오늘로 되돌리는 이동 버튼 — 자동 스크롤 없음
  'cal-today': () => { swipeCancel(); import('./store.js').then(({ store }) => { store.state.settings.calendar_month = currentMonthKST(); store.state.settings.selected_date = todayKST(); store.save('today'); }); },
  // v1.2.20: 「일정 | 가계부」 2모드 전환 (예전 all·plan 값은 일정으로 흡수)
  'cal-filter': (ds) => { swipeCancel(); import('./store.js').then(({ store }) => { store.state.settings.calendar_filter = ds.filter === 'ledger' ? 'ledger' : 'event'; store.save('filter'); }); },
  'cal-cycle-layer': () => { import('./store.js').then(({ store }) => { store.state.settings.show_cycle_layer = !(store.state.settings.show_cycle_layer !== false); store.save('cycle-layer'); refreshCalMenuSheet(store.state); }); },
  'cal-select': (ds) => { swipeCancel(); import('./store.js').then(({ store }) => { store.state.settings.selected_date = ds.date; if (monthOf(ds.date) !== store.state.settings.calendar_month) store.state.settings.calendar_month = monthOf(ds.date); if (store.state.settings.cal_panel_collapsed) store.state.settings.cal_panel_collapsed = false; /* v1.2.33: 날짜를 다시 누르면 날짜 상세 펼침 */ store.save('select'); }); },
  // v1.2.20: 선택 주 접기 — 선택한 날이 있는 주 한 줄만 남겨 아래 목록에 자리를 준다
  'cal-week-toggle': () => { swipeCancel(); const st = import_store().store; if (!st) return; if (st.state.settings.cal_panel_collapsed) { st.state.settings.cal_panel_collapsed = false; st.save('panel-peek'); return; } /* v1.2.33(클로드 2차): 접힌 상태에서 날짜를 누르면 한 주 접기가 아니라 날짜 상세 펼치기 */ st.state.settings.cal_week_collapsed = !st.state.settings.cal_week_collapsed; st.save('week-collapse'); },
  'cal-month-pick': () => { const st = import_store().store; if (!st) return; calPickerYear = null; openCalMenuSheet(st.state); },
  'cal-year-prev': () => { const st = import_store().store; if (!st) return; const mm = st.state.settings.calendar_month || currentMonthKST(); calPickerYear = (calPickerYear == null ? Number(mm.slice(0, 4)) : calPickerYear) - 1; if (document.querySelector('#cal-menu-sheet')) refreshCalMenuSheet(st.state); else openCalMenuSheet(st.state); },
  'cal-year-next': () => { const st = import_store().store; if (!st) return; const mm = st.state.settings.calendar_month || currentMonthKST(); calPickerYear = (calPickerYear == null ? Number(mm.slice(0, 4)) : calPickerYear) + 1; if (document.querySelector('#cal-menu-sheet')) refreshCalMenuSheet(st.state); else openCalMenuSheet(st.state); },
  'cal-month-set': (ds) => { swipeCancel(); const st = import_store().store; if (!st) return; calPickerYear = null; closeSheet(true); setCalMonth(st.state, ds.month); st.save('month'); },
  'open-stats': () => openStatsSheet(),
  'open-spend-chart': (ds) => openSpendChartSheet({ month: ds.month || undefined, seg: 'expense' }),
  'open-bill': () => openBillAnalysisSheet(),
  'memory-add': (ds, el, e, ctx) => openMemorySheet(import_store().state, ctx, ds.date, null),
  // v1.2.26: 읽기 전용 추억 뷰어 → [수정]을 눌렀을 때만 수정 폼
  'memory-view': (ds, el, e, ctx) => { const st = import_store(); const m = (st.state.memories || []).find(x => x.id === ds.id); if (m) openMemoryViewer(m, ctx); },
  'memory-edit': (ds, el, e, ctx) => openMemorySheet(import_store().state, ctx, null, ds.id),
  'memory-polaroid': (ds) => {
    const st = import_store().store; const m = (st.state.memories || []).find(x => x.id === ds.id); if (!m) return;
    exportPolaroidPng(m).then(info => {
      window.__rakhome.lastPolaroid = info;
      if (info.android) toast(info.ok === false ? (info.message || '사진을 저장하지 못했어요') : (info.message || '사진으로 저장했어요'));
      else toast(`사진으로 저장 · ${info.width}×${info.height}`);
    }).catch(() => toast('사진을 만들지 못했어요'));
  },
  'memory-del': (ds) => {
    const st = import_store().store; const m = (st.state.memories || []).find(x => x.id === ds.id); if (!m) return;
    confirmSheet({ title: '추억 삭제', lines: [`<b>${esc(m.title || m.date)}</b> 삭제할까요?`], confirmText: '삭제', tone: 'danger', onConfirm: () => { st.state.memories = (st.state.memories || []).filter(x => x.id !== ds.id); st.save('memory-del'); toast('삭제했어요'); } });
  },
  'add-event': (ds, el, e, ctx) => openEventSheet(import_store().state, ctx, ds.date, null),
  'edit-event': (ds, el, e, ctx) => openEventSheet(import_store().state, ctx, null, ds.id),
  'edit-leave': (ds, el, e, ctx) => openLeaveEditSheet(import_store().state, ctx, ds.id),
  'event-toggle': (ds) => { const st = import_store(); const ev = st.store.state.events.find(x => x.id === ds.id); if (ev) { ev.done = !ev.done; ev.done_at = ev.done ? new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 16) : null; syncBillFromEvent(st.store.state, ev); st.store.save('event-toggle'); } },
  'add-tx': (ds, el, e, ctx) => openTxSheet(import_store().state, ctx, { date: ds.date }),
  'edit-tx': (ds, el, e, ctx) => openTxSheet(import_store().state, ctx, { txId: ds.id }),
  'open-bill-scan': (ds, el, e, ctx) => openScanModal('bill', ctx),
  'toggle-stats': () => { statsOpen = !statsOpen; import_store().ctxRerender(); },
  'stats-seg': (ds) => { statsSeg = ds.seg; selGroup = null; import_store().ctxRerender(); },
  'stats-group': (ds) => { selGroup = { type: statsSeg, group: ds.group }; import_store().ctxRerender(); },
  'stats-group-close': () => { selGroup = null; import_store().ctxRerender(); },
  'stats-sub': (ds) => openSubListSheet(import_store().store.state, ds.group, ds.sub),
  'manage-categories': () => openCategoryManagerSheet(import_store().store.state),
  'bill-detail': () => openBillDetailSheet(import_store().store.state, null),
  'bill-delete': (ds) => {
    confirmSheet({
      title: '관리비 기록 삭제', lines: ['저장된 관리비 기록과 연결된 가계부 지출(자동 생성분)을 함께 삭제할까요?'], confirmText: '삭제', tone: 'danger',
      onConfirm: () => { const { store } = import_store(); store.state.utility_bills = store.state.utility_bills.filter(b => b.id !== ds.id); store.state.transactions = store.state.transactions.filter(t => t.source_bill_id !== ds.id); store.save('bill-del'); toast('관리비 기록을 삭제했어요'); },
    });
  },
};

function import_store() {
  // 동적 import 없이 접근할 수 있도록 store 참조 (모듈 순환 방지)
  const st = window.__rakhome && window.__rakhome.store;
  return { store: st, get state() { return st ? st.state : null; }, ctxRerender: () => { if (window.__rakhome && window.__rakhome.store) st.emit('rerender'); } };
}

function openSubListSheet(state, group, sub) {
  const month = state.settings.calendar_month || currentMonthKST();
  const txs = state.transactions.filter(t => monthOf(t.entry_date) === month && t.kind === statsSeg).filter(t => {
    const c = catById(state, t.category_id);
    if (!c || c.group_name !== group) return false;
    return (t.group_only ? c.group_name : c.sub_name) === sub; // v1.2.40: 분류만 고른 내역은 세부 항목 이름 = 분류(그룹) 이름
  }).sort((a, b) => b.entry_date.localeCompare(a.entry_date));
  const html = txs.length ? txs.map(t => `<div class="entry-row"><div class="entry-main"><div class="entry-title">${esc(t.memo || sub)}</div><div class="entry-sub"><span class="nw">${esc(fmtKoDate(t.entry_date))}</span> · ${esc(ownerName(state, t.member))}${t.payment_method ? ' · ' + esc(t.payment_method) : ''}</div></div><span class="entry-amt">${esc(fmtWon(t.amount))}</span></div>`).join('') : '<div class="empty">내역이 없어요</div>';
  openSheet({ title: `${sub} 내역`, html });
}

// ── 카테고리 관리 시트 ───────────────────────────────
export function openCategoryManagerSheet(state) {
  function body() {
    const groups = [];
    for (const c of state.categories) {
      let g = groups.find(x => x.type === c.type && x.name === c.group_name);
      if (!g) { g = { type: c.type, name: c.group_name, icon: c.icon, subs: [] }; groups.push(g); }
      g.subs.push(c);
    }
    return `<div class="small muted" style="margin-bottom:8px">눌러서 숨기기/보이기 · 분류 추가</div>
      <div class="form-grid" style="margin-bottom:10px">
        <div class="field"><label for="cm-type">구분</label><select class="input" id="cm-type"><option value="expense">지출</option><option value="income">수입</option><option value="transfer">이체·저축</option></select></div>
        <div class="field"><label for="cm-group">분류</label><input class="input" id="cm-group" placeholder="예: 식비"></div>
        <div class="field full"><label for="cm-sub">새 작은 분류</label><input class="input" id="cm-sub" placeholder="예: 반려동물 간식"></div>
      </div>
      <button class="btn soft block" type="button" data-act="cat-add">+ 분류 추가</button>
      <div class="mt8">${groups.filter(g => g.type === 'expense' || g.type === 'income' || g.type === 'transfer').map(g => `<div class="card tight" style="margin-top:6px"><div class="small bold">${esc(g.icon || '')} ${esc(g.name)} <span class="tiny muted">(${g.type})</span></div><div class="chip-row mt4">${g.subs.map(c => `<button type="button" class="chip" style="min-height:44px;font-size:12px" data-act="cat-toggle" data-id="${c.id}" title="눌러서 숨김/표시"><span style="text-decoration:${c.is_active ? 'none' : 'line-through'};opacity:${c.is_active ? 1 : .55}">${esc(c.sub_name)}</span></button>`).join('')}</div></div>`).join('')}</div>`;
  }
  openSheet({
    title: '분류 관리', html: body(), wide: true,
    onMount(sheet) {
      sheet.addEventListener('click', (e) => {
        const add = e.target.closest('[data-act="cat-add"]');
        if (add) {
          const type = sheet.querySelector('#cm-type').value;
          const grp = textOrNull(sheet.querySelector('#cm-group').value) || (type === 'income' ? '부수입' : type === 'transfer' ? '저축' : '기타');
          const sub = textOrNull(sheet.querySelector('#cm-sub').value);
          if (!sub) { toast('분류 이름을 입력해 주세요'); return; }
          ensureCategory(state, type, grp, sub);
          import_store().store.save('cat-add');
          sheet.querySelector('.sheet-body').innerHTML = body();
          toast('분류를 추가했어요');
          return;
        }
        const tg = e.target.closest('[data-act="cat-toggle"]');
        if (tg) {
          const c = state.categories.find(x => x.id === tg.dataset.id);
          if (c) { c.is_active = !c.is_active; import_store().store.save('cat-toggle'); sheet.querySelector('.sheet-body').innerHTML = body(); }
        }
      });
    },
  });
}


// ── v1.2.21: 달력 손가락 좌우 슬라이드 (3슬롯 실시간 추적 · 스냅 · 전환 완료 시 커밋) ─────────────
const SWIPE_MIN = 10;        // 가로로 인정하는 최소 이동(px)
const SWIPE_RATIO = 1.25;    // |dx| > |dy| * 1.25 일 때만 가로 슬라이드
const SWIPE_SNAP = 0.27;     // 너비의 27% 이상 이동하면 다음/이전 달로 안착
const SWIPE_FLICK_V = 0.45;  // 빠른 플릭 기준(px/ms)
const SWIPE_FLICK_MIN = 24;  // 플릭으로 인정할 최소 이동(px)
const SWIPE_MS = 260;        // 전환 애니메이션 길이 (CSS .cal-track/.cal-pager transition과 동일)
const swipe = { pager: null, track: null, pointerId: null, active: false, axis: null, locked: false, animating: false,
  startX: 0, startY: 0, startT: 0, dx: 0, width: 0, hCur: 0, hPrev: 0, hNext: 0, samples: [], suppressClick: false, suppressTimer: 0, endTimer: 0, cancel: null, baseMonth: null };

function swipeReduced() { try { return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches); } catch (e) { return false; } }
function swipeSlotEl(name) { return swipe.pager ? swipe.pager.querySelector(`.cal-slot[data-slot="${name}"]`) : null; }
function swipeReset() {
  clearTimeout(swipe.endTimer);
  if (swipe.pager && swipe.pager.isConnected) { swipe.pager.classList.remove('swiping'); swipe.pager.style.height = ''; }
  if (swipe.track && swipe.track.isConnected) { swipe.track.classList.remove('dragging'); swipe.track.style.transform = ''; }
  swipe.pager = null; swipe.track = null; swipe.pointerId = null; swipe.active = false; swipe.axis = null; swipe.locked = false; swipe.animating = false;
  swipe.dx = 0; swipe.width = 0; swipe.hCur = 0; swipe.hPrev = 0; swipe.hNext = 0; swipe.samples = []; swipe.cancel = null; swipe.baseMonth = null;
}
// 안착 애니메이션 중 다른 이동(오늘·월 선택·모드 전환·날짜 선택 등)이 시작되면 진행 중 스와이프를 취소한다
function swipeCancel() { if (swipe.cancel) swipe.cancel(); }
function swipeSuppressClick() {
  swipe.suppressClick = true;
  clearTimeout(swipe.suppressTimer);
  swipe.suppressTimer = setTimeout(() => { swipe.suppressClick = false; }, 400);
}
// 드래그·슬라이드 제스처에서 발생한 클릭(날짜 셀 선택)은 캡처 단계에서 삼켜 버린다
if (typeof document !== 'undefined') document.addEventListener('click', (e) => {
  if (!swipe.suppressClick) return;
  swipe.suppressClick = false; clearTimeout(swipe.suppressTimer);
  e.preventDefault(); e.stopPropagation();
  if (e.stopImmediatePropagation) e.stopImmediatePropagation();
}, true);

function swipeBegin(pid) {
  swipe.axis = 'x'; swipe.locked = true;
  const st0 = window.__rakhome && window.__rakhome.store;
  swipe.baseMonth = st0 ? (st0.state.settings.calendar_month || currentMonthKST()) : null;
  const cur = swipeSlotEl('cur'), prev = swipeSlotEl('prev'), next = swipeSlotEl('next');
  swipe.hCur = cur ? cur.offsetHeight : swipe.pager.offsetHeight;
  swipe.hPrev = prev ? prev.offsetHeight : swipe.hCur;
  swipe.hNext = next ? next.offsetHeight : swipe.hCur;
  swipe.samples = [{ x: swipe.startX, t: swipe.startT }];
  swipe.pager.classList.add('swiping'); // 전환 없이 1:1 추적
  swipe.track.classList.add('dragging');
  try { swipe.pager.setPointerCapture(pid); } catch (e) {}
}

function swipeOnDown(e) {
  // v1.2.21(검수): 새 포인터가 내려오면 이전 제스처의 클릭 억제를 맨 먼저 해제 — 터치 드래그 뒤에는 click이 오지 않아
  //  남은 억제가 그사이 누른 ＋·모드·하단 탭을 한 번 삼키는 일이 없게
  if (e.isPrimary !== false) { swipe.suppressClick = false; clearTimeout(swipe.suppressTimer); }
  if (e.pointerType === 'mouse' && e.button !== 0) return;
  if (e.isPrimary === false) return; // 두 번째 손가락 무시
  if (swipe.animating) return;       // 안착 애니메이션 중 연타 무시
  const pager = e.target && e.target.closest ? e.target.closest('.cal-pager') : null;
  if (!pager || !pager.isConnected) return;
  if (document.querySelector('.sheet-backdrop') || document.querySelector('.lock-screen')) return;
  const track = pager.querySelector('.cal-track');
  if (!track) return;
  swipe.pager = pager; swipe.track = track; swipe.pointerId = e.pointerId;
  swipe.active = true; swipe.axis = null; swipe.locked = false;
  swipe.startX = e.clientX; swipe.startY = e.clientY; swipe.startT = performance.now();
  swipe.dx = 0; swipe.width = pager.clientWidth || 1; swipe.samples = [];
}

function swipeOnMove(e) {
  if (!swipe.active || e.pointerId !== swipe.pointerId) return;
  if (!swipe.pager || !swipe.pager.isConnected) { swipeReset(); return; }
  const dx = e.clientX - swipe.startX, dy = e.clientY - swipe.startY;
  if (!swipe.axis) {
    const adx = Math.abs(dx), ady = Math.abs(dy);
    if (adx > SWIPE_MIN && adx > ady * SWIPE_RATIO) swipeBegin(e.pointerId);
    else if (ady > SWIPE_MIN) { swipe.axis = 'y'; return; } // 세로 스크롤·드래그 정렬에 양보
    else return;
  }
  if (swipe.axis !== 'x') return;
  if (e.cancelable) e.preventDefault();
  const W = swipe.width;
  swipe.dx = dx;
  swipe.samples.push({ x: e.clientX, t: performance.now() });
  if (swipe.samples.length > 8) swipe.samples.shift();
  let tx = dx;
  if (tx > W) tx = W + (tx - W) * 0.15; else if (tx < -W) tx = -W + (tx + W) * 0.15;
  swipe.track.style.transform = `translate3d(${tx}px,0,0)`;
  // 옆 달로 갈수록 높이도 그 달의 주 수에 맞춰 함께 늘고 줄어든다 (5주↔6주에서 패널이 튀지 않게)
  const targetH = dx < 0 ? swipe.hNext : swipe.hPrev;
  const p = Math.min(1, Math.abs(dx) / W);
  swipe.pager.style.height = (swipe.hCur + (targetH - swipe.hCur) * p) + 'px';
}

function swipeOnUp(e) {
  if (!swipe.active || e.pointerId !== swipe.pointerId) return;
  const locked = swipe.locked;
  swipe.active = false;
  if (!locked) { swipe.pointerId = null; swipe.axis = null; return; }
  if (!swipe.pager || !swipe.pager.isConnected) { swipeReset(); return; }
  swipeSuppressClick(); // 이 제스처의 클릭(날짜 선택) 차단
  try { swipe.pager.releasePointerCapture(swipe.pointerId); } catch (err) {}
  const W = swipe.width, dx = swipe.dx, dist = Math.abs(dx);
  const now = performance.now();
  // v1.2.21(검수): 최근 120ms 샘플이 2개 미만이면(멈춘 뒤 손 떼기) 속도 0 — 오래된 샘플로 플릭 오인하지 않는다
  const recent = swipe.samples.filter(s => now - s.t <= 120);
  const v = recent.length >= 2 && now - recent[0].t > 0 ? (e.clientX - recent[0].x) / (now - recent[0].t) : 0; // px/ms
  const fast = Math.abs(v) >= SWIPE_FLICK_V && dist >= SWIPE_FLICK_MIN;
  const sameFlick = fast && Math.sign(v) === Math.sign(dx);
  const oppFlick = fast && Math.sign(v) === -Math.sign(dx); // 27%를 넘긴 뒤 반대로 튕기면 복귀
  const snap = e.type !== 'pointercancel' && !oppFlick && (dist >= W * SWIPE_SNAP || sameFlick);
  swipeAnimate(snap ? (dx < 0 ? 1 : -1) : 0); // 1 = 다음 달(왼쪽으로), -1 = 이전 달(오른쪽으로)
}

function swipeAnimate(dir) {
  const pager = swipe.pager, track = swipe.track;
  const W = swipe.width;
  const targetX = dir === 1 ? -W : dir === -1 ? W : 0;
  const targetH = dir === 1 ? swipe.hNext : dir === -1 ? swipe.hPrev : swipe.hCur;
  const reduced = swipeReduced();
  pager.classList.remove('swiping');
  track.classList.remove('dragging');
  swipe.animating = true;
  let done = false;
  const onEnd = (ev) => { if (ev.target === track && ev.propertyName === 'transform') finish(); };
  // v1.2.21(검수): 안착 중 월 이동(오늘·월 선택·이전/다음)이 일어나면 이 스와이프는 취소 — 뒤늦은 커밋이 새 달을 덮어쓰지 않게
  swipe.cancel = () => {
    if (done) return; done = true;
    clearTimeout(swipe.endTimer);
    if (track.isConnected) track.removeEventListener('transitionend', onEnd);
    swipeReset();
  };
  const finish = () => {
    if (done) return; done = true;
    swipe.cancel = null;
    clearTimeout(swipe.endTimer);
    if (track.isConnected) track.removeEventListener('transitionend', onEnd);
    swipe.animating = false;
    if (dir === 0) { swipeReset(); return; }
    // 전환 완료 시점에만 상태 커밋 — 새 렌더는 방금 끌어온 슬롯이 가운데(transform 0)라 이어져 보인다
    const st = window.__rakhome && window.__rakhome.store;
    const baseMonth = swipe.baseMonth;
    const stale = !pager.isConnected; // 그사이 다시 그려졌으면(다른 액션·동기화) 커밋하지 않는다
    swipe.pager = null; swipe.track = null; swipe.active = false; swipe.axis = null; swipe.locked = false; swipe.pointerId = null; swipe.dx = 0; swipe.samples = []; swipe.baseMonth = null;
    if (!st || stale) return;
    const cur = st.state.settings.calendar_month || currentMonthKST();
    if (baseMonth && cur !== baseMonth) return;
    setCalMonth(st.state, addMonths(cur, dir === 1 ? 1 : -1));
    st.save(dir === 1 ? 'month-swipe-next' : 'month-swipe-prev');
  };
  track.addEventListener('transitionend', onEnd);
  if (reduced) { // prefers-reduced-motion: 전환 생략 · 즉시 이동
    track.style.transform = `translate3d(${targetX}px,0,0)`;
    pager.style.height = targetH + 'px';
    finish();
    return;
  }
  requestAnimationFrame(() => {
    if (!track.isConnected || !pager.isConnected) { finish(); return; }
    track.style.transform = `translate3d(${targetX}px,0,0)`;
    pager.style.height = targetH + 'px';
  });
  swipe.endTimer = setTimeout(finish, SWIPE_MS + 160);
}

// v1.2.33(사용자 지시) — 날짜 상세 시트 손잡이: 아래로 쓸어내리면 시트가 접히고 달력이 화면 가득 · 위로 쓸어올리거나 탭하면 복귀
// v1.2.34: 손가락을 따라 시트 높이가 실시간으로 움직이고, 손을 떼면 cubic-bezier(0.22, 1, 0.36, 1) 감속 애니메이션으로 접힘/펼침에 안착한다
// v1.2.39(클로드 협의): 3단(접힘 54 ↔ 기본 ↔ 확대='선택한 주만 보기' 재사용) — 위로 끌면 확대(달력은 선택한 주 1줄),
//  아래로 끌면 기본→접힘. 탭은 접힘↔기본(확대에서 탭하면 기본) · 키보드 ↑↓는 한 단씩 · 스냅: 26px 이상 또는 0.5px/ms 이상이면 끈 방향 한 단,
//  다음 단의 중간을 넘게 끌면 두 단 이동.
const PEEK_H = 54;             // 접힘 시트 높이(.cal-panel.is-peek min-height)
const PEEK_ANIM_MS = 320;      // 안착 모션 길이(styles.css .cal-app.peek-anim transition)
const PEEK_SNAP_DIST = 26;     // 이만큼(px) 이상 끌거나
const PEEK_SNAP_VEL = 0.5;     // 이 속도(px/ms) 이상이면 한 단 이동
let peekDrag = null;
let peekAnim = null;
function peekReduced() { try { return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches); } catch (e) { return false; } }
function peekStages() { return ['peek', 'normal', 'expanded']; }
function peekStageOf(panel, app) { return panel && panel.classList.contains('is-peek') ? 'peek' : (app && app.dataset.week === '1' ? 'expanded' : 'normal'); }
function peekSplit(app) { // v1.2.34: 가로 2단 스플릿(폴드 펼친 가로·PC 와이드)은 세로 높이 드래그 대신 탭/스와이프 토글만
  try { return getComputedStyle(app).display === 'grid'; } catch (e) { return false; }
}
function peekWidePortrait() { try { return !!(window.matchMedia && window.matchMedia('(min-width: 700px) and (orientation: portrait)').matches); } catch (e) { return false; } }
// 현재 DOM 상태(접힘/기본/확대)에서 헤더를 뺀 전체 높이와 세 단의 패널 높이를 계산
function peekMetrics() {
  const app = document.querySelector('.cal-app'); if (!app) return null;
  const panel = app.querySelector('.cal-panel'), pager = app.querySelector('.cal-pager'); if (!panel || !pager) return null;
  const cur = peekStageOf(panel, app);
  const total = pager.offsetHeight + panel.offsetHeight; // 헤더를 뺀 달력+상세 전체 높이 (드래그 중에도 인라인 높이 합 = 같은 값)
  const slot = pager.querySelector('.cal-slot[data-slot="cur"]');
  const wk = slot && slot.querySelector('.cal-weekdays'), ll = slot && slot.querySelector('.cal-longline');
  const wkH = wk ? wk.offsetHeight : 0;
  const llH = ll ? ll.offsetHeight : 0;
  const cs = getComputedStyle(app);
  const num = (name, dv) => { const v = parseFloat(cs.getPropertyValue(name)); return isFinite(v) ? v : dv; };
  const evh = num(app.dataset.mode === 'ledger' ? '--cal-ldh' : '--cal-evh', 62);
  const wrow = num('--cal-wrow', 52);
  const weeks = Math.max(1, Number(app.dataset.weeks) || 5);
  const weekPagerH = wkH + llH + wrow; // 확대(선택 주 1줄) 달력 높이
  let normalPanelH;
  if (peekWidePortrait()) {
    const minPanelH = num('--cal-phead', 30) + 3 * num('--cal-row', 42) + 2; // CSS min-height 와 같은 값 — 일정 3줄이 온전히 보이는 높이
    normalPanelH = Math.max(Math.round(total / 5), minPanelH);               // 넓은 세로: 달력 4 : 상세 1
  } else {
    normalPanelH = total - (wkH + llH + weeks * evh);                        // 좁은 화면: 달력 자연 높이(주 수 × 칸 높이), 남는 공간이 패널
  }
  const stages = {
    peek: PEEK_H,
    normal: Math.max(PEEK_H, Math.min(total, normalPanelH)),
    expanded: Math.max(PEEK_H + 1, total - weekPagerH),
  };
  return { app, panel, pager, total, stages, cur };
}
// 끌기/토글 중 임시 레이아웃 — data-panel="drag": 달력이 남은 높이를 1fr 로 채우고 상세 패널은 인라인 높이를 따른다
function peekBeginDrag(d) {
  const { app, panel, pager } = d; if (!app || !panel || !pager) return;
  d.wasPeekCls = panel.classList.contains('is-peek');
  panel.classList.remove('is-peek');
  app.dataset.panel = 'drag';
  app.classList.add('peek-dragging');
  app.dataset.week = d.wasPeek === 'expanded' ? '1' : '0'; // 확대에서 시작하면 선택 주 1줄 그대로, 아니면 한 달 그리드
  panel.style.flex = '0 0 auto';
  panel.style.height = d.panelH + 'px';
  pager.style.height = Math.max(0, d.total - d.panelH) + 'px';
}
// v1.2.33(검수): 상태를 실제로 커밋(store.save → 다시 그리기). 그리기 후 손잡이 포커스 유지
function peekCommit(stage, hadFocus) {
  const st = window.__rakhome && window.__rakhome.store; if (!st) return;
  const s = st.state.settings;
  const cur = s.cal_panel_collapsed ? 'peek' : (s.cal_week_collapsed ? 'expanded' : 'normal');
  if (cur === stage) { peekRestoreDom(); return; }
  if (stage === 'peek') { s.cal_week_collapsed = false; s.cal_panel_collapsed = true; }       // v1.2.33(클로드 2차): 접힘(달력 크게)은 항상 한 달 전체로
  else if (stage === 'expanded') { s.cal_panel_collapsed = false; s.cal_week_collapsed = true; } // v1.2.39: 확대 = 선택한 주만 보기(기존 기능 재사용)
  else { s.cal_panel_collapsed = false; s.cal_week_collapsed = false; }
  st.save('panel-peek');
  if (hadFocus) requestAnimationFrame(() => { const g2 = document.querySelector('.cal-grab'); if (g2) { try { g2.focus({ preventScroll: true }); } catch (err) {} } });
}
function peekRestoreDom() { // 커밋 없이 원래 상태의 DOM 모습으로 되돌림
  const app = document.querySelector('.cal-app'); if (!app) return;
  const panel = app.querySelector('.cal-panel'), pager = app.querySelector('.cal-pager'); if (!panel || !pager) return;
  panel.style.height = ''; pager.style.height = ''; panel.style.flex = '';
  app.classList.remove('peek-anim', 'peek-dragging');
  const st = window.__rakhome && window.__rakhome.store;
  const s = st ? st.state.settings : {};
  const stage = s.cal_panel_collapsed ? 'peek' : (s.cal_week_collapsed ? 'expanded' : 'normal');
  app.dataset.panel = stage === 'peek' ? 'peek' : 'full';
  app.dataset.week = stage === 'expanded' ? '1' : '0';
  panel.classList.toggle('is-peek', stage === 'peek');
}
function peekCancelAnim() {
  if (!peekAnim) return;
  const a = peekAnim; peekAnim = null;
  try { a.cancel(); } catch (e) {}
}
// 손을 뗀 뒤 목표 단까지 부드럽게 안착 → transition 끝(또는 320ms+여유)에 커밋
function peekSettle(d, target) {
  const { app, panel, pager } = d; if (!app || !panel || !pager || !app.isConnected) { peekCommit(target, d.hadFocus); return; }
  const targetPanelH = d.stages[target];
  const targetPagerH = Math.max(0, d.total - targetPanelH);
  if (peekReduced()) { peekCommit(target, d.hadFocus); return; }
  app.classList.remove('peek-dragging');
  app.classList.add('peek-anim');
  app.dataset.week = target === 'expanded' ? '1' : '0'; // 안착할 단의 달력 모양으로 모션 동안 보여 준다
  let done = false;
  const finish = () => {
    if (done) return; done = true;
    clearTimeout(timer); app.removeEventListener('transitionend', onEnd);
    app.classList.remove('peek-anim'); peekAnim = null;
    peekCommit(target, d.hadFocus);
  };
  const onEnd = (ev) => { if (ev.target === panel && ev.propertyName === 'height') finish(); };
  app.addEventListener('transitionend', onEnd);
  const timer = setTimeout(finish, PEEK_ANIM_MS + 120);
  peekAnim = { cancel: () => { if (done) return; done = true; clearTimeout(timer); app.removeEventListener('transitionend', onEnd); app.classList.remove('peek-anim'); peekRestoreDom(); } };
  requestAnimationFrame(() => {
    if (!app.isConnected) { finish(); return; }
    panel.style.height = targetPanelH + 'px';
    pager.style.height = targetPagerH + 'px';
  });
}
// 탭·키보드 토글: 접힘→기본 · 기본→접힘 · 확대→기본 (to 를 주면 그 단으로)
function peekStartToggle(g, to) {
  const panel = g.closest('.cal-panel'), app = panel && panel.closest('.cal-app'); if (!app) return;
  const m = peekMetrics(); if (!m) return;
  const from = m.cur;
  const target = to || (from === 'normal' ? 'peek' : 'normal');
  if (target === from) return;
  const d = { g, app, panel: m.panel, pager: m.pager, total: m.total, stages: m.stages, panelH: m.panel.offsetHeight, wasPeek: from, hadFocus: document.activeElement === g, split: peekSplit(app) };
  if (peekReduced() || d.split) { peekCommit(target, d.hadFocus); return; }
  peekBeginDrag(d);
  peekSettle(d, target);
}
function peekOnDown(e) {
  const g = e.target && e.target.closest && e.target.closest('.cal-grab'); if (!g) return;
  const panel = g.closest('.cal-panel'); if (!panel) return;
  const app = panel.closest('.cal-app');
  peekCancelAnim();
  peekDrag = { pointerId: e.pointerId, y: e.clientY, x: e.clientX, dy: 0, wasPeek: peekStageOf(panel, app), t: performance.now(), moved: false, g, hadFocus: document.activeElement === g, split: peekSplit(app) };
  try { g.setPointerCapture(e.pointerId); } catch (err) {}
  try { e.preventDefault(); } catch (err) {}
}
function peekOnMove(e) {
  if (!peekDrag || e.pointerId !== peekDrag.pointerId) return;
  const d = peekDrag;
  d.dy = e.clientY - d.y;
  if (d.split) return;
  if (!d.moved) {
    if (Math.abs(d.dy) < 3) return;
    const m = peekMetrics(); if (!m) return;
    d.moved = true;
    d.app = m.app; d.panel = m.panel; d.pager = m.pager; d.total = m.total; d.stages = m.stages; d.panelH = m.panel.offsetHeight;
    d.weekOn = d.wasPeek === 'expanded';
    peekBeginDrag(d);
  }
  if (!d.app || !d.app.isConnected) return;
  const raw = d.panelH - d.dy; // 위로 끌면(dy<0) 시트가 커지고, 아래로 끌면(dy>0) 달력이 커진다
  const top = d.stages.expanded, bottom = PEEK_H;
  let h = raw;
  if (h < bottom) h = bottom - (bottom - h) * 0.18;              // 바닥·천장에서는 약한 저항 — 뚝 끊기지 않게
  else if (h > top) h = top + (h - top) * 0.18;
  h = Math.max(bottom - 14, Math.min(top + 28, h));
  d.panel.style.height = h + 'px';
  d.pager.style.height = Math.max(0, d.total - h) + 'px';
  // v1.2.39(클로드 검수): 기본에서 위로 끌면 기본을 넘는 순간 선택 주 1줄로 · 확대에서 아래로 끌면 줄어들기 시작하는 즉시 한 달 6줄로(끌기 중 화면이 튀지 않게)
  const wk = d.wasPeek === 'expanded' ? (raw >= d.panelH - 0.5) : (raw > d.stages.normal + 0.5);
  if (wk !== !!d.weekOn) { d.weekOn = wk; d.app.dataset.week = wk ? '1' : '0'; }
}
function peekOnUp(e) {
  if (!peekDrag || e.pointerId !== peekDrag.pointerId) return;
  const d = peekDrag; peekDrag = null;
  const dy = d.dy, dist = Math.abs(dy), dt = Math.max(1, performance.now() - d.t);
  if (!d.moved) { // 탭 → 접기/펼치기
    if (dist < 10 && dt < 700) peekStartToggle(d.g);
    return;
  }
  const order = peekStages(); const i = Math.max(0, order.indexOf(d.wasPeek));
  const speed = dist / dt;
  let target = d.wasPeek; // 26px 미만이면서 느리면 제자리
  if (dist >= PEEK_SNAP_DIST || speed >= PEEK_SNAP_VEL) {
    const dir = dy < 0 ? 1 : -1; // 위로 끌면 더 펼침(확대 방향), 아래로 끌면 접힘 방향
    let j = Math.max(0, Math.min(order.length - 1, i + dir));
    const hNow = d.panelH - dy;
    if (dir > 0 && i + 2 < order.length && hNow > (d.stages[order[i + 1]] + d.stages[order[i + 2]]) / 2) j = i + 2;      // 다음 단의 중간을 넘으면 두 단
    if (dir < 0 && i - 2 >= 0 && hNow < (d.stages[order[i - 1]] + d.stages[order[i - 2]]) / 2) j = i - 2;
    target = order[j];
  }
  try { d.g.releasePointerCapture(e.pointerId); } catch (err) {}
  peekSettle(d, target);
}
// v1.2.33(클로드 1차): 제스처 취소(pointercancel)는 접힘/펼침을 바꾸지 않는다 · 키보드 Enter/Space(click detail 0)는 탭과 같은 토글
function peekOnCancel(e) {
  if (!peekDrag || e.pointerId !== peekDrag.pointerId) return;
  const d = peekDrag; peekDrag = null;
  if (d.moved) peekSettle(d, d.wasPeek); // 원래 상태로 부드럽게 복귀(토글 없음)
}
function peekOnClick(e) {
  if (e.detail !== 0) return; // 포인터 탭은 pointerup 에서 처리
  const g = e.target && e.target.closest && e.target.closest('.cal-grab'); if (!g) return;
  const panel = g.closest('.cal-panel'); if (!panel) return;
  peekCancelAnim();
  peekStartToggle(g);
}
// v1.2.39: 손잡이에서 ↑/↓ — 한 단씩 펼침(↑)/접힘(↓)
function peekOnKey(e) {
  if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
  const g = e.target && e.target.closest && e.target.closest('.cal-grab'); if (!g) return;
  const panel = g.closest('.cal-panel'), app = panel && panel.closest('.cal-app'); if (!app) return;
  const m = peekMetrics(); if (!m) return;
  const order = peekStages(); const i = Math.max(0, order.indexOf(m.cur));
  const j = Math.max(0, Math.min(order.length - 1, i + (e.key === 'ArrowUp' ? 1 : -1)));
  if (j === i) return;
  e.preventDefault();
  peekCancelAnim();
  peekStartToggle(g, order[j]);
}
if (typeof document !== 'undefined') {
  document.addEventListener('pointerdown', swipeOnDown, { passive: true });
  document.addEventListener('pointermove', swipeOnMove, { passive: false });
  document.addEventListener('pointerup', swipeOnUp);
  document.addEventListener('pointercancel', swipeOnUp);
  document.addEventListener('pointerdown', peekOnDown, { passive: false });
  document.addEventListener('pointermove', peekOnMove, { passive: true });
  document.addEventListener('pointerup', peekOnUp);
  document.addEventListener('pointercancel', peekOnCancel);
  document.addEventListener('click', peekOnClick);
  document.addEventListener('keydown', peekOnKey);
}

// v1.2.34: 폴드 펼치기·접기(≥700px) · 가로↔세로 회전 · 높이 700px 경계가 바뀌면 달력을 다시 그려 줄 수(3↔5줄)와 레이아웃을 맞춘다
if (typeof window !== 'undefined' && window.matchMedia) {
  try {
    const calMqls = [window.matchMedia('(min-width: 700px)'), window.matchMedia('(orientation: landscape)'), window.matchMedia('(max-height: 700px)')];
    let calMediaTimer = 0;
    const onCalMedia = () => {
      clearTimeout(calMediaTimer);
      calMediaTimer = setTimeout(() => {
        if (document.documentElement.dataset.tab !== 'calendar') return;
        if (peekDrag || peekAnim) return;
        const ctx = window.__rakhome && window.__rakhome.ctx;
        if (ctx && ctx.rerender) ctx.rerender();
      }, 80);
    };
    calMqls.forEach(mq => { if (mq.addEventListener) mq.addEventListener('change', onCalMedia); else if (mq.addListener) mq.addListener(onCalMedia); });
  } catch (e) {}
}

export { renderDetail, planItemsByDay };
