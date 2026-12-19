// ④ 냉장고 · 식자재 — 냉장/냉동/실온 · 소비기한 D-day 정렬 · 다 먹음/폐기 원탭 + 장보기 연동
import { esc, fmtWon, fmtQty, todayKST, prettyDate, ddayInfo, ddayChip, uid, textOrNull, numOrNull, fridgeEffectiveExpiry, openedShelfDaysFor } from './util.js';
import { openSheet, closeSheet, toast } from './ui.js';
import { openBanchanPlanner } from './banchan.js';

const LOC_LABEL = { fridge: '냉장', freezer: '냉동', room: '실온' };
const LOC_ICON = { fridge: '🧊', freezer: '❄️', room: '📦' };

function store() { return window.__rakhome.store; }
function rerender() { window.__rakhome.store.emit('rerender'); }

export function openFridgeSheet(state, ctx, itemId = null, prefill = null) {
  const it = itemId ? state.fridge.find(f => f.id === itemId) : null;
  const html = `<div class="form-stack">
    <div class="field"><label for="fr-name">품목명</label><input class="input" id="fr-name" value="${esc(it ? it.name : (prefill && prefill.name || ''))}" placeholder="예: 우유"></div>
    <div class="form-grid">
      <div class="field"><label for="fr-loc">보관 위치</label><select class="input" id="fr-loc">${Object.entries(LOC_LABEL).map(([v, l]) => `<option value="${v}"${(it ? it.location : (prefill && prefill.location) || 'fridge') === v ? ' selected' : ''}>${l}</option>`).join('')}</select></div>
      <div class="field"><label for="fr-qty">수량/메모(선택)</label><input class="input" id="fr-qty" value="${esc(it ? (it.quantity || '') : (prefill && prefill.quantity || ''))}" placeholder="예: 2개"></div>
      <div class="field full"><label for="fr-exp">소비기한(선택)</label><input class="input" id="fr-exp" type="date" value="${esc(it ? (it.expires_on || '') : (prefill && prefill.expires_on || ''))}"><span class="hint">모르면 비워 두세요 — 나중에 입력해도 돼요.</span></div>
      <div class="field full"><label for="fr-memo">메모</label><input class="input" id="fr-memo" value="${esc(it && it.memo ? it.memo : '')}" placeholder="비워도 돼요"></div>
      <div class="field"><label for="fr-opened">개봉일 (미개봉이면 비움)</label><input class="input" id="fr-opened" type="date" value="${esc(it && it.opened_at ? it.opened_at : '')}"></div>
      <div class="field"><label for="fr-shelf">개봉 후 권장 일수</label><input class="input" id="fr-shelf" inputmode="numeric" value="${it && it.opened_shelf_days != null ? it.opened_shelf_days : ''}" placeholder="예: 우유 3 · 요거트 5 · 소스 비움(원래 기한)"></div>
    </div>
    <div class="tiny muted">개봉 후 일수는 일반 권장 기준(멸균·일반우유 3일 · 요거트 5일 · 통조림 2일)이며 제품 표시가 우선이에요. 비우면 제품명 기준 기본값을 적용해요.</div>
    ${it && it.needs_check ? '<div class="check-need">확인 필요 — 사진 인식값을 확인해 주세요</div>' : ''}
  </div>`;
  const foot = `${it ? '<button class="btn danger auto" type="button" data-del>삭제</button>' : ''}<button class="btn ghost auto" type="button" data-cancel>취소</button><button class="btn primary" type="button" data-save>저장</button>`;
  let mounted = false;
  openSheet({
    title: it ? '식자재 편집' : '식자재 추가', html, foot, dirty: () => mounted,
    onMount(sheet) {
      const q = s => sheet.querySelector(s);
      sheet.addEventListener('input', () => { mounted = true; });
      q('[data-cancel]').addEventListener('click', () => { mounted = false; closeSheet(true); });
      q('[data-save]').addEventListener('click', () => {
        const name = textOrNull(q('#fr-name').value);
        if (!name) { toast('품목명을 입력해 주세요'); return; }
        const payload = { name, location: q('#fr-loc').value, quantity: textOrNull(q('#fr-qty').value), expires_on: textOrNull(q('#fr-exp').value), memo: textOrNull(q('#fr-memo').value), opened_at: textOrNull(q('#fr-opened').value), opened_shelf_days: numOrNull(q('#fr-shelf').value) };
        mounted = false;
        const st = store();
        if (it) Object.assign(it, payload);
        else st.state.fridge.push({ id: uid('fr'), status: 'active', added_on: todayKST(), photo_path: null, needs_check: !!(prefill && prefill.needs_check), ...payload });
        st.save('fridge');
        closeSheet(true);
        toast(it ? '수정했어요' : `${name} 추가했어요`);
      });
      const del = q('[data-del]');
      if (del) del.addEventListener('click', () => {
        mounted = false; closeSheet(true);
        const st = store();
        st.state.fridge = st.state.fridge.filter(f => f.id !== it.id);
        st.save('fridge-del'); toast('삭제했어요');
      });
      mounted = true;
    },
  });
}

export function render(state) {
  const today = todayKST();
  const filter = state.settings.fridge_filter || 'all';
  const active = state.fridge.filter(f => f.status === 'active');
  const list = active.filter(f => filter === 'all' || f.location === filter)
    .sort((a, b) => {
      const ea = fridgeEffectiveExpiry(a), eb = fridgeEffectiveExpiry(b);
      if (!ea && !eb) return (a.name || '').localeCompare(b.name || '');
      if (!ea) return 1;
      if (!eb) return -1;
      return ea.localeCompare(eb);
    });
  const effOf = f => fridgeEffectiveExpiry(f);
  const soon = active.filter(f => { const e = effOf(f); return e && ddayInfo(e, today) && ddayInfo(e, today).days <= 3; }).length;
  const past = active.filter(f => { const e = effOf(f); return e && ddayInfo(e, today) && ddayInfo(e, today).days < 0; }).length;
  const segBtn = (k, l) => `<button type="button" class="${filter === k ? 'active' : ''}" data-act="fridge-filter" data-filter="${k}">${l}</button>`;

  const rows = list.map(f => {
    const eff = effOf(f);
    const info = eff ? ddayInfo(eff, today) : null;
    const opened = !!f.opened_at;
    const shelfDays = f.opened_shelf_days != null ? f.opened_shelf_days : openedShelfDaysFor(f.name);
    const shortened = opened && eff && f.expires_on && eff < f.expires_on;
    return `<div class="card fridge-row">
      <div class="item-head">
        <div class="grow">
          <div class="item-title">${LOC_ICON[f.location] || ''} ${esc(f.name)} ${f.needs_check ? '<span class="check-need">확인 필요</span>' : ''}</div>
          <div class="item-sub">${esc(LOC_LABEL[f.location] || '냉장')}${f.quantity ? ' · ' + esc(f.quantity) : ''}${f.memo ? ' · ' + esc(f.memo) : ''}</div>
          <div class="item-line">${eff ? `${opened ? '개봉 후 소비기한 ' : '소비기한 '}${esc(prettyDate(eff))} ${info ? `<span class="dday tone-${info.tone}">${esc(info.label)}</span>` : ''}` : '<span class="chip-unknown">소비기한 미입력</span>'}
            ${shortened ? `<span class="tiny muted" style="text-decoration:line-through">원래 ${esc(f.expires_on)}</span>` : ''}
            ${opened ? `<span class="badge tone-accent">개봉 ${esc(f.opened_at)}${shelfDays ? ` · ${shelfDays}일 기준` : ' · 원래 기한 유지'}</span>` : ''}</div>
        </div>
        <button type="button" class="btn icon ghost" data-act="edit-fridge" data-id="${esc(f.id)}" aria-label="편집">✏️</button>
      </div>
      <div class="row mt4" style="gap:6px">
        ${opened ? `<button type="button" class="btn ghost sq grow" data-act="fridge-unopen" data-id="${esc(f.id)}">개봉 취소</button>` : `<button type="button" class="btn soft sq grow" data-act="fridge-open" data-id="${esc(f.id)}">개봉 체크${openedShelfDaysFor(f.name) ? ` (${openedShelfDaysFor(f.name)}일 기준)` : ''}</button>`}
      </div>
      <div class="item-actions">
        <button type="button" class="btn ok" data-act="fridge-eat" data-id="${esc(f.id)}">다 먹음</button>
        <button type="button" class="btn danger" data-act="fridge-discard" data-id="${esc(f.id)}">폐기</button>
      </div>
    </div>`;
  }).join('');

  return `<div class="stack">
    <div class="page-head"><h2 class="page-title">냉장고 · 식자재</h2><div class="page-sub">임박 ${soon} · 지남 ${past}</div></div>
    <div class="seg" role="tablist">${segBtn('fridge', '냉장')}${segBtn('freezer', '냉동')}${segBtn('room', '실온')}${segBtn('all', '전체')}</div>
    <div class="row between"><span class="small muted">소비기한 오름차순 · 지난 것은 맨 위</span><button class="btn primary sq" type="button" data-act="add-fridge">+ 식자재 추가</button></div>
    <div class="card tight"><div class="row between wrap" style="gap:6px"><div><div class="bold small">🍱 주간 반찬 플래너</div><div class="tiny muted">초보자용 60종 한식 반찬 · 4종 자동 추천 · 인원/일수 환산 · 장보기·냉장고 연동</div></div><button class="btn soft sq" type="button" data-act="open-banchan">플래너 열기</button></div></div>
    ${rows ? `<div class="grid2">${rows}</div>` : `<div class="empty">${filter === 'all' ? '냉장고가 비어 있어요 — + 식자재 추가 또는 📷 사진으로 추가' : LOC_LABEL[filter] + ' 칸이 비어 있어요'}</div>`}
  </div>`;
}

function addShoppingFor(state, name, sourceId) {
  const exist = state.shopping.find(s => !s.checked && s.name === name);
  if (exist) return false;
  state.shopping.push({ id: uid('sh'), name, qty: null, source_consumable_id: null, source_fridge_id: sourceId || null, store_hint: null, checked: false, auto: true, added_at: todayKST() });
  return true;
}

export const actions = {
  'fridge-filter': (ds) => { store().state.settings.fridge_filter = ds.filter; store().save('fridge-filter'); },
  'add-fridge': (ds, el, e, ctx) => openFridgeSheet(store().state, ctx, null),
  'edit-fridge': (ds, el, e, ctx) => openFridgeSheet(store().state, ctx, ds.id),
  'fridge-eat': (ds) => {
    const st = store(); const it = st.state.fridge.find(f => f.id === ds.id); if (!it) return;
    it.status = 'eaten'; it.done_at = todayKST(); st.save('fridge-eat');
    toast(`${it.name} 다 먹음 처리했어요`, { action: '장보기 추가', onAction: () => { const s2 = store(); s2.state.shopping.push({ id: uid('sh'), name: it.name, qty: null, source_consumable_id: null, source_fridge_id: it.id, store_hint: null, checked: false, auto: true, added_at: todayKST() }); s2.save('shop'); toast('장보기에 추가했어요'); } });
  },
  'fridge-discard': (ds) => {
    const st = store(); const it = st.state.fridge.find(f => f.id === ds.id); if (!it) return;
    it.status = 'discarded'; it.done_at = todayKST();
    const added = addShoppingFor(st.state, it.name, it.id);
    st.save('fridge-discard');
    toast(`${it.name} 폐기${added ? ' · 장보기에 추가' : ''}`, { action: '되돌리기', onAction: () => { const s2 = store(); const it2 = s2.state.fridge.find(f => f.id === ds.id); if (it2) { it2.status = 'active'; } s2.state.shopping = s2.state.shopping.filter(s => s.source_fridge_id !== it.id); s2.save('undo'); } });
  },
  'fridge-undo': (ds) => { const st = store(); const it = st.state.fridge.find(f => f.id === ds.id); if (it) { it.status = 'active'; it.done_at = null; st.save('undo'); } },
  'fridge-open': (ds) => {
    const st = store(); const f = st.state.fridge.find(x => x.id === ds.id); if (!f) return;
    const t = todayKST(); const days = openedShelfDaysFor(f.name);
    f.opened_at = t; if (f.opened_shelf_days == null && days != null) f.opened_shelf_days = days;
    st.save('fridge-open');
    const eff = fridgeEffectiveExpiry(f);
    toast(days || f.opened_shelf_days ? `${f.name} 개봉 — 소비기한 ${eff}${f.expires_on && eff < f.expires_on ? ' (원래 ' + f.expires_on + ')' : ''}` : `${f.name} 개봉 — 원래 소비기한 유지(편집에서 개봉 후 일수 설정 가능)`);
  },
  'fridge-unopen': (ds) => {
    const st = store(); const f = st.state.fridge.find(x => x.id === ds.id); if (!f) return;
    f.opened_at = null; st.save('fridge-unopen');
    toast(`${f.name} 개봉 취소 — 원래 소비기한 ${f.expires_on || '미입력'}으로 복원`);
  },
  'fridge-open-scan': (ds, el, e, ctx) => import('./scan.js').then(m => m.openScanModal('food', ctx)),
  'open-banchan': (ds, el, e, ctx) => { import('./banchan.js').then(m => m.openBanchanPlanner(store().state, ctx)); },
};
