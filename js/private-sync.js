// 락홈 v1.2.28 — 「나만 보기」 비공개 기록의 본인 계정 동기화(선택)
//  · Supabase 테이블 culture_private(RLS: owner = auth.uid() · is_allowed_member())에 한 사람의 비공개 기록만 보관한다.
//  · 사용자가 SQL(work/rakhome/supabase/v1.2.28_private_visibility.sql)을 실행하기 전에는 테이블/함수가 없으므로
//    모든 호출이 조용히 null/0 을 돌려주고 앱은 기기 로컬(culture_private)만으로 그대로 동작한다(기존 shared 동작 무영향).
//  · 먼저 원자적 RPC rakhome_set_private(p_id, p_kind, p_doc, p_private) 를 시도하고, 없으면 테이블 upsert/delete 로 폴백한다.
export const PRIVATE_TABLE = 'culture_private';

function syncClient() {
  try { const rk = window.__rakhome; const eng = rk && rk.sync; return (eng && eng.client) || null; } catch (e) { return null; }
}
function bagOf(st) {
  if (!st.culture_private || typeof st.culture_private !== 'object') st.culture_private = { entries: [], diary: [], assets: [] };
  const b = st.culture_private;
  if (!Array.isArray(b.entries)) b.entries = [];
  if (!Array.isArray(b.diary)) b.diary = [];
  if (!Array.isArray(b.assets)) b.assets = [];
  return b;
}

// 한 항목의 공개↔비공개 전환/저장을 서버에 반영(성공 여부는 참고값 — 실패해도 로컬은 이미 저장됨).
export async function pushPrivateItem(kind, id, doc, makePrivate) {
  try {
    const c = syncClient(); if (!c || !id) return null;
    const k = kind === 'diary' ? 'diary' : 'entry';
    if (typeof c.rpc === 'function') {
      try {
        const r = await c.rpc('rakhome_set_private', { p_id: id, p_kind: k, p_doc: doc, p_private: !!makePrivate });
        if (r && !r.error) return true;
      } catch (e) {}
    }
    if (makePrivate) {
      const u = await c.from(PRIVATE_TABLE).upsert({ id, kind: k, doc, updated_at: new Date().toISOString() });
      return !!(u && !u.error);
    }
    const d = await c.from(PRIVATE_TABLE).delete().eq('id', id);
    return !!(d && !d.error);
  } catch (e) { return null; }
}

// 연결된 본인 계정의 비공개 기록을 내려받아 로컬 culture_private 에 합친다(최신 updated_at 우선). 테이블이 없으면 0.
export async function pullPrivate(st, save) {
  try {
    const c = syncClient(); if (!c || !st) return 0;
    const r = await c.from(PRIVATE_TABLE).select('id,kind,doc');
    if (!r || r.error || !Array.isArray(r.data)) return 0;
    const bag = bagOf(st);
    let changed = 0;
    for (const row of r.data) {
      if (!row || !row.id || !row.doc || typeof row.doc !== 'object') continue;
      const arr = row.kind === 'diary' ? bag.diary : bag.entries;
      const doc = Object.assign({}, row.doc, { id: row.id, visibility: 'private' });
      const i = arr.findIndex(x => x && x.id === row.id);
      if (i >= 0) {
        if (String(doc.updated_at || '') > String(arr[i].updated_at || '')) { arr[i] = doc; changed++; }
      } else { arr.push(doc); changed++; }
    }
    if (changed && typeof save === 'function') { try { save(); } catch (e) {} }
    return changed;
  } catch (e) { return 0; }
}
