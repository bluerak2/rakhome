// ① 홈 대시보드 v1.2.17 「오늘 한 장」 — 날짜 제목 · 급여 알림 · 남은 생활비 Hero(40px) · 날짜순 목록(오늘·결제·케어) · 부부 사진 · 혜택/달력
import { esc, fmtWon, fmtSignedMan, todayKST, prettyDate, ddayInfo, monthOf, diffDays, memberInitial, memberName, visibleAppliances, parseDate } from './util.js';
import { getHomeSummary, getUpcoming, getCareSummary, getNextRobotRun, getMissingCount, getFixedSummary, getActivePlan, getLeaveSummary, isUpcomingCheckType, isUpcomingDone, setUpcomingDone } from './engine.js';
import { openSheet, toast } from './ui.js';
import { completeCare, toggleCareDone, undoCareComplete } from './tabs-care.js';
import * as Extra from './views-extra.js';
import { computeCycleAnalysis, CYCLE_DISCLAIMER } from './cycle.js';
import { iconSvg } from './icons.js';

// v1.2.0: 이모지 대신 공통 커스텀 SVG 아이콘 이름
var UP_ICON = { event: 'event', payment: 'payment', maturity: 'hourglass', cancel: 'ban', care: 'broom', bill: 'home', reminder: 'bell', edd: 'bottle', leave: 'umbrella' };
export { UP_ICON };
const UP_LABEL = { event: '오늘 일정', payment: '결제일', maturity: '만기·갱신', cancel: '해지 예정', care: '케어', bill: '관리비', reminder: '만기·해지일', edd: '출산예정일', leave: '휴직' };
function dlabel(dateStr, today) { const d = diffDays(today, dateStr); return d == null ? '' : d === 0 ? '오늘' : d > 0 ? `D-${d}` : `D+${-d}`; }
function cycleHomeLines(state, today) {
  const c = state.cycles || { periods: [], pills: [], ovulations: [], luteal: 14 };
  const an = computeCycleAnalysis({ periods: c.periods, pills: c.pills, ovulations: c.ovulations, luteal: c.luteal, today });
  if (!an.recordCount && !(an.pill && an.pill.active)) return [];
  const lines = [];
  if (an.pill && an.pill.active) {
    lines.push(`🌸 피임약 ${an.pill.phase} ${an.pill.dayInPack}일차${an.pill.nextPackDate ? ` · 다음 팩 ${dlabel(an.pill.nextPackDate, today)}` : ''}`);
    return lines;
  }
  if (an.nextStart) lines.push(`🌸 다음 생리 ${an.overdueDays != null ? `지연 ${an.overdueDays}일` : dlabel(an.nextStart, today)}`);
  if (an.ovulationDate) lines.push(`배란 ${an.ovulationSource === 'confirmed' ? '확인' : '예정'} ${dlabel(an.ovulationDate, today)}`);
  if (an.fertileStart && an.fertileEnd) {
    if (today >= an.fertileStart && today <= an.fertileEnd) lines.push('가임기 기간');
    else if (an.fertileStart > today) lines.push(`가임기 ${dlabel(an.fertileStart, today)}`);
  }
  return lines;
}

export function upcomingRow(u, today, profile, doneState = false) {
  const care = u.type === 'care' && !!u.careKey;
  const checkable = care || isUpcomingCheckType(u);
  const checked = checkable && !!doneState;
  // v1.2.8: 체크(✓) 상태에서는 D-day 배지를 숨기고 다음 일정만 보여 준다 (완료와 D-day가 충돌하지 않게)
  const d = checked ? '' : (u.dday ? `<span class="dday tone-${u.dday.tone}">${esc(u.dday.label)}</span>` : `<span class="chip-unknown">날짜 없음</span>`);
  const dateStr = u.date ? prettyDate(u.date) : '';
  // v1.2.7: 담당 표시가 raw 소유자 키(shared/me/wife)면 대칭 호칭(공동/이름)으로 바꿔 보여 준다.
  let sub = u.sub || '';
  if (u.type === 'care' && ['shared', 'me', 'wife'].includes(sub)) sub = memberName(profile || {}, sub);
  let subLine;
  if (checked) {
    if (care) {
      // v1.2.8: 체크된 케어 카드는 오늘 완료임을 보여 주고 다음 예정일을 함께 적는다
      const nextStr = u.date ? prettyDate(u.date) : '';
      subLine = ['케어', '오늘 완료', nextStr ? `다음 ${nextStr}` : '', sub].filter(Boolean).join(' · ');
    } else {
      // v1.2.11: 관리비·결제·만기·해지·리마인더는 완료 문구와 원래 날짜를 보여 준다
      const doneWord = u.type === 'bill' ? '납부 완료' : u.type === 'payment' ? '결제 완료' : '완료';
      const upLabel = UP_LABEL[u.type] || '';
      const extraSub = sub && sub !== upLabel ? sub : '';
      subLine = [upLabel, doneWord, dateStr, extraSub].filter(Boolean).join(' · ');
    }
  } else {
    subLine = [UP_LABEL[u.type] || '', u.time || '', dateStr, sub].filter(Boolean).join(' · ');
  }
  // v1.2.8: 완료 버튼 대신 ○↔✓ 토글 체크박스 (aria: role=checkbox)
  // v1.2.11: 케어뿐 아니라 관리비·결제일·만기·해지·리마인더에도 같은 ○↔✓ 토글을 붙인다
  let toggle = '';
  if (care) {
    toggle = `<button class="care-toggle${checked ? ' done' : ''}" type="button" role="checkbox" aria-checked="${checked}" data-act="upcoming-care-toggle" data-care-key="${esc(u.careKey)}" data-ref="${esc(u.ref || '')}" aria-label="${esc(u.title)} ${checked ? '완료 취소' : '완료로 표시'}"><span class="care-box" aria-hidden="true">${checked ? '✓' : ''}</span></button>`;
  } else if (isUpcomingCheckType(u)) {
    toggle = `<button class="care-toggle${checked ? ' done' : ''}" type="button" role="checkbox" aria-checked="${checked}" data-act="upcoming-done-toggle" data-up-id="${esc(u.id)}" data-up-type="${esc(u.type)}" data-ref="${esc(u.ref || '')}" data-up-date="${esc(u.date || '')}" aria-label="${esc(u.title)} ${checked ? '완료 취소' : '완료로 표시'}"><span class="care-box" aria-hidden="true">${checked ? '✓' : ''}</span></button>`;
  }
  return `<div class="entry-row up-row${checked ? ' care-done-row' : ''}">
    <span class="summary-ico" aria-hidden="true">${iconSvg(UP_ICON[u.type] || 'dot', 16)}</span>
    <div class="entry-main">
      <div class="entry-title">${esc(u.title)}</div>
      <div class="entry-sub">${esc(subLine)}</div>
    </div>
    <div class="up-actions">${d}${toggle}</div>
  </div>`;
}

// v1.2.8 — 열려 있는 '임박' 시트가 쓰는 케어 토글 핸들러 (액션 맵에서 호출)
let upcomingCareToggle = null;
// v1.2.11 — 관리비·결제·만기·해지·리마인더 토글 핸들러
let upcomingDoneToggle = null;

export function openUpcomingSheet(state, ctx, filterType = 'all') {
  const today = todayKST();
  // 시트가 열려 있는 동안 체크한 케어 항목: careKey → 되돌리기 토큰 (시트를 닫으면 사라진다)
  const doneMap = new Map();
  // v1.2.11: 체크하면 getUpcoming()에서 빠지는 항목(관리비·결제·만기·해지·리마인더)은 시트가 열려 있는 동안만
  //  체크 직전 스냅샷을 들고 있어 제자리에 취소선 카드로 남긴다 — 다시 누르면 즉시 해제된다.
  const doneSnaps = new Map();
  // v1.2.8: 체크해도 카드가 제자리에 있도록 시트를 연 시점의 항목 순서를 기억한다 (임박순 재정렬 방지)
  let order = null;
  const filterList = (ups) => {
    let list = ups;
    if (filterType === 'pay') list = ups.filter(u => ['payment', 'maturity', 'cancel', 'bill', 'reminder'].includes(u.type));
    else if (filterType === 'care') list = ups.filter(u => u.type === 'care');
    else if (filterType === 'today') list = ups.filter(u => u.type === 'event');
    return list;
  };
  const build = () => {
    const live = filterList(getUpcoming(state, today));
    if (!order) order = live.map(u => u.id);
    const liveIds = new Set(live.map(u => u.id));
    const list = live.slice();
    for (const [id, su] of [...doneSnaps]) {
      if (!isUpcomingDone(state, su)) { doneSnaps.delete(id); continue; }
      if (!liveIds.has(id)) list.push(su);
    }
    const rank = (id) => { const i = order.indexOf(id); return i < 0 ? 9999 : i; };
    list.sort((a, b) => rank(a.id) - rank(b.id));
    return list.length
      ? `<div class="stack">${list.map(u => {
          const care = u.type === 'care' && !!u.careKey;
          const checked = care ? doneMap.has(u.careKey) : isUpcomingDone(state, u);
          return `<div class="card tight${checked ? ' care-checked' : ''}" data-upcoming-id="${esc(u.id)}" data-upcoming-type="${esc(u.type || '')}"${checked ? ' data-care-checked="1"' : ''}>${upcomingRow(u, today, state.profile, checked)}</div>`;
        }).join('')}</div>`
      : `<div class="empty">임박한 항목이 없어요</div>`;
  };
  openSheet({
    title: '임박', html: build(), wide: true, id: 'upcoming-sheet',
    onMount(sheet, backdrop) {
      // 완료·해제 등으로 상태가 바뀌면 열려 있는 시트 내용을 바로 갱신한다 (닫히면 구독 해지).
      let unsub = null;
      const refresh = () => {
        if (!document.body.contains(backdrop)) { if (unsub) { unsub(); unsub = null; } if (upcomingCareToggle === toggle) upcomingCareToggle = null; if (upcomingDoneToggle === toggleDone) upcomingDoneToggle = null; return; }
        const body = sheet.querySelector('.sheet-body');
        if (body) body.innerHTML = build();
      };
      const toggle = (careKey, ref) => {
        if (doneMap.has(careKey)) {
          const token = doneMap.get(careKey);
          doneMap.delete(careKey);
          const ok = undoCareComplete(token);
          if (!ok) { doneMap.set(careKey, token); toast('이전 상태를 찾지 못해 되돌리지 못했어요'); }
          refresh();
        } else {
          const token = toggleCareDone(careKey, ref);
          if (token) doneMap.set(careKey, token);
          refresh();
        }
      };
      // v1.2.11: 관리비·결제·만기·해지·리마인더 — 상태에 저장하고(토스트 없음) 다시 누르면 즉시 해제한다
      const toggleDone = (id, type, ref, date) => {
        const st = window.__rakhome.store;
        const u = { id, type, ref, date };
        const wasDone = isUpcomingDone(st.state, u);
        if (!wasDone) {
          const snap = getUpcoming(st.state, today).find(x => x.id === id);
          if (snap) doneSnaps.set(id, snap);
        } else {
          doneSnaps.delete(id);
        }
        if (setUpcomingDone(st.state, u, !wasDone)) st.save('upcoming-done');
        refresh();
      };
      upcomingCareToggle = toggle;
      upcomingDoneToggle = toggleDone;
      unsub = window.__rakhome.store.subscribe(refresh);
    },
  });
}

export function openMissingSheet(state, ctx) {
  const lines = [];
  for (const r of state.recurring) {
    if (r.status === 'canceled') continue;
    const miss = [];
    if (!r.institution) miss.push('금융사');
    if (r.amount == null) miss.push('금액');
    if (r.kind !== 'allowance' && !r.pay_day) miss.push('이체일');
    if (r.date_kind && !r.due_date) miss.push(r.date_kind === 'maturity' ? '만기일' : '갱신일');
    if (r.kind !== 'allowance' && !r.source_account) miss.push('출금 계좌');
    if (r.is_flexible === null || r.is_flexible === undefined) miss.push('자유적립식 여부');
    if (miss.length) lines.push(`<div class="entry-row"><div class="entry-main"><div class="entry-title">${esc(r.name)}</div><div class="entry-sub">${esc(miss.join(' · '))}</div></div><span class="chip-unknown">미확인 ${miss.length}</span></div>`);
  }
  for (const ap of visibleAppliances(state)) {
    if (ap.status !== 'active') continue;
    const miss = [];
    if (!ap.model_confirmed) miss.push('모델명 라벨 확인 전(후보)');
    for (const tk of (ap.tasks || [])) if (tk.cycle_days == null) miss.push(`${tk.name} 주기`);
    if (miss.length) lines.push(`<div class="entry-row"><div class="entry-main"><div class="entry-title">${esc(ap.kind)}${ap.model_name ? ' · ' + esc(ap.model_name) : ''}</div><div class="entry-sub">${esc(miss.join(' · '))}</div></div><span class="chip-unknown">미확인</span></div>`);
  }
  const html = lines.length ? lines.join('') : `<div class="empty">미확인 항목 없음</div>`;
  openSheet({ title: `미확인 항목 ${getMissingCount(state)}개`, html, wide: true });
}

function heroWon(n) {
  const s = fmtWon(n);
  const m = /^(.*?)(원)$/.exec(s);
  return m ? `${esc(m[1])}<small>원</small>` : esc(s);
}

export function render(state) {
  const hs = getHomeSummary(state);
  const today = hs.today;
  const ups = getUpcoming(state, today);
  const care = getCareSummary(state, today);
  const robot = getNextRobotRun(state, today);
  const missing = getMissingCount(state);
  const profile = state.profile;

  // v1.2.17 「오늘 한 장」 — 날짜 제목(마루부리 Bold 28px, v1.2.18)
  const dt = parseDate(today);
  const wdKR = dt ? '일월화수목금토'[dt.getUTCDay()] : '';
  const dateTitle = `<div class="home-date"><small>${today.slice(0, 4)}년 ${+today.slice(5, 7)}월</small><h1 class="date-title">${+today.slice(8, 10)}일 ${wdKR}요일</h1></div>`;

  const cover = profile.cover_photo ? `<button type="button" class="couple-hero home-photo" data-act="photo-open" data-kind="cover" aria-label="부부 사진 변경 (이 기기에만 저장)">
    <img src="${esc(profile.cover_photo)}" alt="부부 사진" style="object-position:center 20%">
    <span class="couple-scrim"></span>
    <span class="couple-top"><span class="avatars"><span class="avatar sm">${profile.me_photo ? `<img src="${esc(profile.me_photo)}" alt="">` : esc(memberInitial(profile, 'me'))}</span><span class="avatar sm">${profile.wife_photo ? `<img src="${esc(profile.wife_photo)}" alt="">` : esc(memberInitial(profile, 'wife'))}</span></span><span class="couple-actions"><span class="couple-edit" aria-hidden="true">${iconSvg('camera', 13)} 변경</span></span></span>
    <span class="couple-cap"><span class="couple-title" style="display:block">오늘도 함께</span>${(() => { const pet = (profile.pets || [])[0]; if (!pet || !pet.birth_date) return ''; const b = pet.birth_date; const y = +today.slice(0, 4); let next = `${y}-${b.slice(5)}`; if (next < today) next = `${y + 1}-${b.slice(5)}`; const d = diffDays(today, next); return `<span class="couple-sub" style="display:block">🐾 ${esc(pet.name || '반려동물')} 생일 ${d === 0 ? '오늘' : 'D-' + d}</span>`; })()}</span>
  </button>` : `<button type="button" class="couple-hero cover-empty home-photo" data-act="photo-open" data-kind="cover" aria-label="부부 사진 추가">${iconSvg('camera', 20)} 부부 사진 추가</button>`;

  // 조건부 알림 (급여 미입력 / 월급 나누기 전) — 있을 때만
  let banner = '';
  if (!hs.hasIncomeInput) {
    banner = `<div class="alert"><span class="alert-ico" aria-hidden="true">${iconSvg('coins', 20)}</span><span class="alert-txt"><b>이번 달 급여 미입력</b><span>입력하면 남은 예산을 계산해 드려요</span></span><button class="btn primary sq" type="button" data-act="go-assets">입력</button></div>`;
  } else if (!hs.plan) {
    banner = `<div class="alert"><span class="alert-ico" aria-hidden="true">${iconSvg('chart', 20)}</span><span class="alert-txt"><b>월급 나누기 전</b><span>이번 달 예산을 먼저 나눠 두면 좋아요</span></span><button class="btn primary sq" type="button" data-act="go-assets">보기</button></div>`;
  }

  // Hero — 남은 생활비 (40px · tabular-nums)
  const pct = hs.livingBudget > 0 ? Math.min(100, Math.max(0, hs.livingPct)) : 0;
  const neg = hs.remaining < 0;
  const incomeLine = hs.hasIncomeInput
    ? `급여 <b>${fmtWon(hs.income.total)}</b> · 쓸 돈 <b>${fmtWon(hs.available)}</b> · 남는 돈 <b>${hs.remainder >= 0 ? '+' : '−'}${fmtWon(Math.abs(hs.remainder)).replace('원', '')}원</b>`
    : `급여 <b>미입력</b> · 쓸 돈 <b>—</b> · 남는 돈 <b>—</b>`;
  const moneyBlock = `<section class="home-money" aria-label="남은 생활비">
    <div class="hero-label">남은 생활비</div>
    <div class="hero-num num ${neg ? 'neg' : ''}">${heroWon(hs.remaining)}</div>
    <div class="progress ${hs.livingPct > 100 ? 'over' : ''}" role="progressbar" aria-label="생활비 예산 사용률" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.min(100, Math.round(hs.livingPct))}"><i style="width:${pct}%"></i></div>
    <details class="basis-details">
      <summary class="basis-summary hero-sub"><span class="hs-main"><b class="num">${hs.leftDays}</b>일 남음 · 하루 <b class="num">${esc(fmtWon(hs.perDay))}</b></span><span class="basis-more">급여·쓸 돈·남는 돈 ›</span></summary>
      <div class="basis-body"><div class="small muted" style="margin-bottom:2px">쓴 생활비 <b class="num" style="color:var(--text)">${esc(fmtWon(hs.livingSpent))}</b> / 예산 <b class="num" style="color:var(--text)">${esc(fmtWon(hs.livingBudget))}</b> (${Math.round(hs.livingPct)}%)</div>
      <div class="hero-sub" style="display:flex;justify-content:space-between;align-items:center;gap:6px;flex-wrap:wrap">
        <span style="min-width:0;word-break:keep-all;overflow-wrap:anywhere">${incomeLine}</span>
        ${banner ? '' : '<button type="button" class="link-btn" style="flex:none" data-act="go-assets">월급 나누기 ›</button>'}
      </div></div>
    </details>
  </section>`;

  // 날짜순 목록 — 오늘 일정 · 결제 · 케어 (D-day는 행 왼쪽 열에 통합, 제목–D-day 사이 nbsp로 고아 줄바꿈 방지)
  const todayEvents = ups.filter(u => u.type === 'event');
  const paySoon = ups.filter(u => ['payment', 'maturity', 'cancel', 'bill', 'reminder'].includes(u.type) && u.dday && u.dday.days <= 30);
  const careSoon = ups.filter(u => u.type === 'care' && u.dday && u.dday.days <= 7);
  const rows = [];
  if (todayEvents.length) {
    const u = todayEvents[0];
    rows.push({
      type: 'today', icon: 'event', whenTop: '오늘', whenSub: u.time || '일정', tone: '', days: -1,
      main: `${esc(u.title)}${todayEvents.length > 1 ? ` <span class="muted">외 ${todayEvents.length - 1}건</span>` : ''}`,
      sub: [memberName(profile, u.owner || 'shared'), u.sub || '일정'].filter(Boolean).join(' · '),
    });
  }
  if (paySoon.length) {
    const u = paySoon[0]; const d = u.dday; const lbl = d.days === 0 ? '오늘' : d.label;
    rows.push({
      type: 'pay', icon: 'payment', whenTop: lbl, whenSub: '결제', tone: d.tone, days: d.days,
      main: `${esc(u.title)}\u00a0${lbl}${paySoon.length > 1 ? ` <span class="muted">외 ${paySoon.length - 1}건</span>` : ''}`,
      sub: [UP_LABEL[u.type] || '결제', u.sub || ''].filter(Boolean).join(' · '),
    });
  }
  if (careSoon.length) {
    const u = careSoon[0]; const d = u.dday; const lbl = d.days === 0 ? '오늘' : d.label;
    const subTxt = [u.sub ? memberName(profile, u.sub) : '', u.cycleDays != null ? `주기 ${u.cycleDays}일` : '', UP_LABEL[u.type] || '케어'].filter(Boolean).join(' · ');
    rows.push({
      type: 'care', icon: 'broom', whenTop: lbl, whenSub: '케어', tone: d.tone, days: d.days,
      main: `${esc(u.title)}${careSoon.length > 1 ? ` <span class="muted">외 ${careSoon.length - 1}건</span>` : ''}`,
      sub: subTxt,
    });
  }
  rows.sort((a, b) => a.days - b.days);
  const listHTML = rows.length ? `<div class="home-list">${rows.map(r => `<button class="summary-row list-row" type="button" data-act="open-upcoming" data-type="${r.type}">
      <span class="row-when"><span class="summary-ico" aria-hidden="true">${iconSvg(r.icon, 16)}</span><b class="num${r.tone ? ' when-' + r.tone : ''}">${esc(r.whenTop)}</b><span>${esc(r.whenSub)}</span></span>
      <span class="summary-text"><span class="st-title">${esc(UP_LABEL[r.type === 'pay' ? 'payment' : r.type === 'care' ? 'care' : 'event'] || '')}</span><span class="list-what">${r.main}</span><span class="list-sub">${esc(r.sub)}</span></span>
      <span class="summary-arrow" aria-hidden="true">›</span>
    </button>`).join('')}</div>` : '';

  // D-day 배지 (임박 1~2개) + 같은 줄 오른쪽 '더보기 ›' — 아래 목록과 겹치는 유형(결제·케어)은 빼고 일정·기념일·휴직만
  const SUMMARY_ROW_TYPES = ['payment', 'maturity', 'cancel', 'bill', 'reminder', 'care'];
  const badges = ups.filter(u => u.dday && u.dday.days <= 14 && !SUMMARY_ROW_TYPES.includes(u.type) && !(u.type === 'event' && u.dday.days <= 0)).slice(0, 2);
  const badgeHTML = badges.length ? `<div class="dday-badges">${badges.map(u => `<button class="dday-pill" type="button" data-act="open-upcoming" data-type="all"><span class="dday tone-${u.dday.tone}">${esc(u.dday.label)}</span><span class="dday-ellipsis">${esc(u.title)}</span></button>`).join('')}<button class="dday-pill dday-more" type="button" data-act="open-upcoming" data-type="all" aria-label="임박 항목 전체 보기 (${ups.length}개)">더보기 ›</button></div>` : '';

  // 최하단 보조 1줄
  let robotLine;
  if (robot) {
    const when = robot.isToday ? '오늘' : robot.isTomorrow ? '내일' : prettyDate(robot.date, false);
    robotLine = `<span>자동 청소 ${esc(when)} ${esc(robot.time)}${robot.zones ? ' · ' + esc(robot.zones) : ''}</span>`;
  } else {
    robotLine = `<span>자동 청소 미입력 · <button type="button" data-act="add-robot-routine" class="link-btn" style="min-height:0">+ 등록</button></span>`;
  }

  // 휴직·생리·주기 요약 (부부 공유 기본 ON · 홈 표시 토글 가능)
  const leaveSummary = getLeaveSummary(state, today);
  const leaveLines = leaveSummary.map(l => {
    if (l.active) return l.end_date ? `🏖️ ${l.memberLabel} ${l.kindLabel} 진행 중 · 종료 ${dlabel(l.end_date, today)}` : `🏖️ ${l.memberLabel} ${l.kindLabel} 진행 중 · 종료일 미확정`;
    if (l.upcoming) return `🏖️ ${dlabel(l.start_date, today)} ${l.memberLabel} ${l.kindLabel} 시작 예정`;
    if (!l.start_date && l.end_date) return `🏖️ ${l.memberLabel} ${l.kindLabel} 종료 ${dlabel(l.end_date, today)}${l.endDday != null && l.endDday >= 0 ? '' : ' (지남)'} · 시작일 미입력`;
    return null;
  }).filter(Boolean);
  const showCycleHome = state.settings.show_cycle_home !== false;
  const cycleLines = showCycleHome ? cycleHomeLines(state, today) : [];
  const lifeLines = [...leaveLines, ...cycleLines];
  const lifeCard = (leaveLines.length || cycleLines.length) ? `<div class="card tight life-card">
    ${lifeLines.length ? lifeLines.map(l => `<div class="small bold" style="padding:3px 0">${esc(l)}</div>`).join('') : `<div class="small muted">휴직·주기 요약 없음</div>`}
    ${cycleLines.length ? `<div class="tiny muted" style="margin-top:4px">${esc(CYCLE_DISCLAIMER)}</div>` : ''}
    <div class="row between mt4"><button type="button" class="link-btn" data-act="cycle-home-toggle">주기 표시 ${showCycleHome ? 'ON' : 'OFF'}</button><button type="button" class="link-btn" data-act="go-care-cycle">주기 기록 ›</button></div>
  </div>` : '';

  // 하단 보조: 혜택 · 달력 보기 (48px 2열) + 자동 청소·미확인 한 줄
  const actionsHTML = `<div class="home-actions">
    <button class="btn soft sq" type="button" data-act="open-benefits">${iconSvg('gift', 18)} 혜택</button>
    <button class="btn ghost sq" type="button" data-act="go-calendar-today">${iconSvg('calendar', 18)} 달력 보기</button>
  </div>`;
  const footHTML = `<div class="card tight home-foot"><div class="meta-line">
    ${robotLine}
    ${missing > 0 ? `<button type="button" data-act="open-missing" style="flex:none">미확인 항목 ${missing}개 ›</button>` : '<span>미확인 항목 없음</span>'}
  </div></div>`;

  return `<div class="stack home-stack">
    ${dateTitle}
    ${banner}
    ${moneyBlock}
    ${badgeHTML}
    ${listHTML}
    ${lifeCard}
    ${cover}
    ${actionsHTML}
    ${footHTML}
  </div>`;
}

export const actions = {
  'go-assets': (ds, el, e, ctx) => ctx.switchTab('assets'),
  'go-calendar-today': (ds, el, e, ctx) => {
    // v1.2.12: '달력 보기' — 오늘이 보이도록 달을 맞추고 달력 탭으로 이동
    const st = storeState();
    st.settings.calendar_month = monthOf(todayKST()); st.settings.selected_date = todayKST();
    window.__rakhome.store.save('go-calendar-today');
    ctx.switchTab('calendar');
  },
  'go-care-cycle': (ds, el, e, ctx) => { const st = storeState(); st.settings.care_filter = 'cycle'; window.__rakhome.store.save('care-filter'); ctx.switchTab('care'); },
  'cycle-home-toggle': () => { const st = storeState(); st.settings.show_cycle_home = !(st.settings.show_cycle_home !== false); window.__rakhome.store.save('cycle-home'); },
  'open-upcoming': (ds) => openUpcomingSheet(storeState(), { toast }, ds.type || 'all'),
  'upcoming-care-toggle': (ds) => {
    if (upcomingCareToggle) upcomingCareToggle(ds.careKey, ds.ref || null);
    else completeCare(ds.careKey, ds.ref || null);
  },
  'upcoming-done-toggle': (ds) => {
    if (upcomingDoneToggle) upcomingDoneToggle(ds.upId, ds.upType, ds.ref || null, ds.upDate || null);
  },
  'open-missing': () => openMissingSheet(storeState(), { toast }),
  'add-robot-routine': (ds, el, e, ctx) => Extra.openRoutineSheet(storeState(), ctx),
  'open-widgets': (ds, el, e, ctx) => Extra.openWidgetsSheet(ctx),
};

// 순환 의존을 피하기 위한 지연 접근
import { store as _store } from './store.js';
function storeState() { return _store.state; }
