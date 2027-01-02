// 락홈 v1.2.36 — 월간 카테고리별 지출 다이어그램 시트
//  · 수신처: 달력 › 가계부 모드 요약 바(지출·예산) · 자산 › 이번 달 「카테고리별 지출 다이어그램」 버튼
//  · 구성: 입금 | 지출 토글 · 총 지출/한 달 예산 · 상단 누적 컬러 막대 · 카테고리별 %·금액 목록(누르면 세부 항목 펼침)
import { esc, fmtWon, addMonths, currentMonthKST, monthOf } from './util.js';
import { getTxSums, getLivingBudget } from './engine.js';
import { catById } from './engine.js';
import { openSheet } from './ui.js';

// 카테고리 대분류 색 — 합계가 큰 순서대로 이 순서의 색을 배정한다(라이트·다크 공통, 흰 글자/검은 글자 모두 대비 4.5 이상)
export const SPEND_COLORS = ['#137C74', '#1E8463', '#567C1F', '#8A7B13', '#9A6A12', '#B05A3F', '#8447A0', '#3A63B8', '#1E7B90', '#5A6A78', '#A24E77', '#6F6558'];

let sc = { month: currentMonthKST(), seg: 'expense', openSub: null };

// 월·구분별 카테고리 합계(대분류 → 소분류). 순수 함수 — 단위 테스트에서 직접 호출한다.
export function spendChartData(state, month, seg) {
  const sums = getTxSums(state, month);
  const map = new Map();
  let total = 0, count = 0;
  for (const t of sums.txs) {
    if (!t || t.kind !== seg) continue;
    const c = catById(state, t.category_id);
    const g = c ? c.group_name : '분류 미정';
    const sub = t.group_only ? g : (c ? c.sub_name : '분류 미정'); // v1.2.40: 분류만 고른 내역은 세부 항목에도 분류(그룹) 이름으로
    const icon = c && c.icon ? c.icon : '🏷️';
    if (!map.has(g)) map.set(g, { name: g, icon, sum: 0, subs: new Map() });
    const it = map.get(g);
    it.sum += t.amount; total += t.amount; count++;
    it.subs.set(sub, (it.subs.get(sub) || 0) + t.amount);
  }
  const rows = [...map.values()].sort((a, b) => b.sum - a.sum || a.name.localeCompare(b.name)).map((g, i) => ({
    name: g.name, icon: g.icon, sum: g.sum,
    pct: total > 0 ? (g.sum / total * 100) : 0,
    color: SPEND_COLORS[i % SPEND_COLORS.length],
    subs: [...g.subs.entries()].map(([name, sum]) => ({ name, sum, pct: total > 0 ? (sum / total * 100) : 0 })).sort((a, b) => b.sum - a.sum),
  }));
  return { total, count, rows, seg, month };
}

function pctText(p) { return p >= 10 ? String(Math.round(p)) : (Math.round(p * 10) / 10).toString(); }

function bodyHTML(state) {
  const { month, seg, openSub } = sc;
  const y = month.slice(0, 4), m = Number(month.slice(5, 7));
  const d = spendChartData(state, month, seg);
  const budget = getLivingBudget(state, month);
  const isExp = seg === 'expense';
  const rightLabel = isExp ? '한 달 예산' : '남은 예산';
  const rightVal = isExp ? fmtWon(budget) : (budget > 0 ? fmtWon(budget) : '—');
  let budgetLine = '';
  if (isExp && budget > 0) {
    const p = Math.round(d.total / budget * 100);
    budgetLine = p > 100 ? `예산의 ${p}% · ${esc(fmtWon(d.total - budget))} 초과` : `예산의 ${p}% · ${esc(fmtWon(budget - d.total))} 남음`;
  }
  const bar = d.total > 0
    ? `<div class="sc-bar" role="img" aria-label="${isExp ? '지출' : '입금'} 비중 막대">${d.rows.map(r => `<i style="width:${(r.sum / d.total * 100).toFixed(2)}%;background:${r.color}" title="${esc(r.name)} ${pctText(r.pct)}%"></i>`).join('')}</div>`
    : '';
  const rows = d.rows.map(r => {
    const open = openSub === r.name;
    const subHTML = open ? `<div class="sc-subs">${r.subs.map(s => `<div class="sc-sub"><span class="sc-sub-n">${esc(s.name)}</span><span class="sc-sub-p num">${esc(pctText(s.pct))}%</span><span class="sc-sub-a num">${esc(fmtWon(s.sum))}</span></div>`).join('')}</div>` : '';
    return `<div class="sc-rowwrap">
      <button type="button" class="sc-row" data-sc-row="${esc(r.name)}" aria-expanded="${open ? 'true' : 'false'}">
        <span class="sc-ico" style="background:${r.color}" aria-hidden="true">${esc(r.icon)}</span>
        <span class="sc-main"><span class="sc-name">${esc(r.name)}</span><span class="sc-pct num">${esc(pctText(r.pct))}%</span></span>
        <span class="sc-amt num">${esc(fmtWon(r.sum))}</span>
      </button>${subHTML}
    </div>`;
  }).join('');
  const empty = `<div class="sc-empty">${isExp ? '이 달에 기록한 지출이 없어요' : '이 달에 기록한 입금이 없어요'}</div>`;
  return `<div class="sc-body" data-sc-body>
    <div class="sc-monthrow">
      <button type="button" class="sc-nav" data-sc-month="-1" aria-label="이전 달">‹</button>
      <div class="sc-month" data-sc-month-label>${y}년 ${m}월</div>
      <button type="button" class="sc-nav" data-sc-month="1" aria-label="다음 달">›</button>
    </div>
    <div class="seg sc-seg" role="tablist" aria-label="입금·지출">
      <button type="button" class="${seg === 'income' ? 'active' : ''}" data-sc-seg="income" aria-pressed="${seg === 'income' ? 'true' : 'false'}">입금</button>
      <button type="button" class="${seg === 'expense' ? 'active' : ''}" data-sc-seg="expense" aria-pressed="${seg === 'expense' ? 'true' : 'false'}">지출</button>
    </div>
    <div class="sc-stats">
      <div class="sc-stat"><div class="sc-stat-l">${isExp ? '총 지출' : '총 입금'}</div><div class="sc-stat-v num" data-sc-total>${esc(fmtWon(d.total))}</div>${budgetLine ? `<div class="sc-stat-sub">${budgetLine}</div>` : ''}</div>
      <div class="sc-stat sc-stat-r"><div class="sc-stat-l">${rightLabel}</div><div class="sc-stat-v num sc-stat-budget">${esc(rightVal)}</div></div>
    </div>
    ${d.rows.length ? `${bar}
    <div class="sc-list" role="list">${rows}</div>
    <div class="sc-foot">${isExp ? '지출' : '입금'} ${d.count}건 · ${d.rows.length}개 분류 · 항목을 누르면 세부 내역을 볼 수 있어요</div>` : empty}
  </div>`;
}

export function openSpendChartSheet(opts = {}) {
  const store = window.__rakhome && window.__rakhome.store;
  if (!store) return;
  sc = { month: opts.month || store.state.settings.calendar_month || currentMonthKST(), seg: opts.seg === 'income' ? 'income' : 'expense', openSub: null };
  const backdrop = openSheet({
    title: '카테고리별 지출', id: 'spend-chart-sheet', wide: true, html: bodyHTML(store.state),
    onMount(sheet) {
      sheet.addEventListener('click', (e) => {
        const t = e.target;
        if (!t || !t.closest) return;
        const segBtn = t.closest('[data-sc-seg]');
        if (segBtn) { sc.seg = segBtn.dataset.scSeg === 'income' ? 'income' : 'expense'; sc.openSub = null; sheet.querySelector('.sheet-body').innerHTML = bodyHTML(store.state); return; }
        const mv = t.closest('[data-sc-month]');
        if (mv) { sc.month = addMonths(sc.month, Number(mv.dataset.scMonth) || 0); sc.openSub = null; sheet.querySelector('.sheet-body').innerHTML = bodyHTML(store.state); return; }
        const row = t.closest('[data-sc-row]');
        if (row) { const nm = row.dataset.scRow; sc.openSub = sc.openSub === nm ? null : nm; sheet.querySelector('.sheet-body').innerHTML = bodyHTML(store.state); return; }
      });
    },
  });
  return backdrop;
}
