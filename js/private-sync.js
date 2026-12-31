// 락홈 v1.2.28 — 「나만 보기」 비공개 기록의 본인 계정 동기화(선택)
//  · Supabase 테이블 culture_private(RLS: owner = auth.uid() · is_allowed_member())에 한 사람의 비공개 기록만 보관한다.
//  · 사용자가 SQL(work/rakhome/supabase/v1.2.29_private_visibility.sql)을 실행하기 전에는 테이블/함수가 없으므로
//    모든 호출이 조용히 null/0 을 돌려주고 앱은 기기 로컬(culture_private)만으로 그대로 동작한다(기존 shared 동작 무영향).
//  · 먼저 원자적 RPC rakhome_set_private(p_id, p_kind, p_doc, p_private) 를 시도하고, 없으면 테이블 upsert 로 폴백한다.
//  · v1.2.29 (클로드 검수 반영):
//    - 삭제는 행을 지우지 않고 deleted_at 만 남기는 tombstone — 다른 기기 pull 이 로컬 사본을 지우고, 삭제 전에 만든 옛 사본이 되살아나지 않는다.
//    - 삭제 요청이 실패(오프라인 등)하면 culture_private.pendingDeletes 에 쌓아 두고 다음 pull 에서 다시 보낸다.
//    - SQL 실행 전에 기기에만 있던 비공개 기록은 테이블이 생긴 뒤 pull 때 한 번 올려 준다.
//    - 공개→비공개로 옮긴 기록의 사진 메타에 공유 Storage path 가 남아 있으면 Storage 원본을 지우고 시도(성공 시 path 해제).
//    - pullPrivate 병합 경계: await 뒤 최신 상태 재획득(getter) · 배열/알 수 없는 kind 행 무시 · id·visibility 서버값 무시(항상 private) ·
//      같은 id 가 공개 목록에도 있으면 최신 updated_at 이 이기게 해 중복·되살아남을 막는다.
import { tryRemoveUploadedAsset } from './media-store.js';

export const PRIVATE_TABLE = 'culture_private';

function syncClient() {
  try { const rk = window.__rakhome; const eng = rk && rk.sync; return (eng && eng.client) || null; } catch (e) { return null; }
}
function bagOf(st) {
  if (!st.culture_private || typeof st.culture_private !== 'object') st.culture_private = { entries: [], diary: [], baby: [], assets: [] };
  const b = st.culture_private;
  if (!Array.isArray(b.entries)) b.entries = [];
  if (!Array.isArray(b.diary)) b.diary = [];
  if (!Array.isArray(b.baby)) b.baby = []; // v1.2.33: 「기록 › 육아 › 육아일기」 나만 보기
  if (!Array.isArray(b.assets)) b.assets = [];
  return b;
}
// v1.2.33: 육아일기도 1인 비공개 동기화 종류(kind 'baby')로 다룬다
function privKind(kind) { return kind === 'diary' ? 'diary' : kind === 'baby' ? 'baby' : 'entry'; }
function pendOf(st) {
  const b = bagOf(st);
  if (!Array.isArray(b.pendingDeletes)) b.pendingDeletes = [];
  return b.pendingDeletes;
}
// 'YYYY-MM-DD HH:mm'(KST, 타임존 없음) · ISO(UTC·오프셋) · 'YYYY-MM-DD' 를 모두 ms 로 — updated_at(로컬 표기)과 deleted_at(ISO) 비교용
export function privTimeMs(s) {
  if (!s) return 0;
  const v = String(s).trim();
  if (/^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}$/.test(v)) return Date.parse(v.replace(' ', 'T') + ':00+09:00') || 0;
  if (/^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}:\d{2}(\.\d+)?$/.test(v)) return Date.parse(v.replace(' ', 'T') + '+09:00') || 0;
  if (/^\d{4}-\d{2}-\d{2}$/.test(v)) return Date.parse(v + 'T00:00:00+09:00') || 0;
  const t = Date.parse(v);
  return isNaN(t) ? 0 : t;
}

// 한 항목의 공개↔비공개 전환/저장(또는 삭제 표식)을 서버에 반영(성공 여부는 참고값 — 실패해도 로컬은 이미 저장됨).
//  · makePrivate=true  → doc 를 culture_private 에 upsert(deleted_at 해제)
//  · makePrivate=false → 행을 지우지 않고 deleted_at=now() tombstone 으로 남긴다(다른 기기가 삭제를 알 수 있게)
export async function pushPrivateItem(kind, id, doc, makePrivate) {
  try {
    const c = syncClient(); if (!c || !id) return null;
    const k = privKind(kind);
    if (typeof c.rpc === 'function') {
      try {
        const r = await c.rpc('rakhome_set_private', { p_id: id, p_kind: k, p_doc: doc, p_private: !!makePrivate });
        if (r && !r.error) return true;
      } catch (e) {}
    }
    const tbl = c.from(PRIVATE_TABLE);
    if (makePrivate) {
      const u = await tbl.upsert({ id, kind: k, doc: doc || {}, updated_at: new Date().toISOString(), deleted_at: null });
      return !!(u && !u.error);
    }
    const nowIso = new Date().toISOString();
    const u = await tbl.upsert({ id, kind: k, doc: {}, updated_at: nowIso, deleted_at: nowIso });
    return !!(u && !u.error);
  } catch (e) { return null; }
}

// 비공개 기록 삭제 — 실패해도 pendingDeletes 에 남겨 다음 pull 에서 다시 보낸다(다른 기기에도 삭제가 이어지게).
export async function deletePrivateItem(st, kind, id) {
  if (!st || !id) return false;
  const k = privKind(kind);
  try {
    const pend = pendOf(st);
    if (!pend.some(x => x && x.id === id && x.kind === k)) pend.push({ id, kind: k, at: new Date().toISOString() });
    if (typeof st.save === 'function') st.save('private-del-queue');
  } catch (e) {}
  const ok = await pushPrivateItem(k, id, null, false);
  if (ok) {
    try {
      const pend = pendOf(st); const i = pend.findIndex(x => x && x.id === id && x.kind === k);
      if (i >= 0) { pend.splice(i, 1); if (typeof st.save === 'function') st.save('private-del'); }
    } catch (e) {}
  }
  return !!ok;
}

// 연결된 본인 계정의 비공개 기록을 내려받아 로컬 culture_private 에 합친다(최신 updated_at 우선). 테이블이 없으면 0.
//  · st 는 상태 객체 또는 상태를 돌려주는 getter(() => store().state) — await 동안 store.replace 로 상태가 바뀌어도 최신 객체에 병합한다.
//  · ① pendingDeletes 재전송 ② tombstone 반영(로컬 사본 제거) ③ 서버 행 병합 ④ 로컬에만 있던 비공개 기록 올리기 ⑤ 남은 공유 Storage 원본 정리
export async function pullPrivate(st, save) {
  try {
    const c = syncClient(); if (!c || !st) return 0;
    const r = await c.from(PRIVATE_TABLE).select('id,kind,doc,deleted_at,updated_at');
    if (!r || r.error || !Array.isArray(r.data)) return 0;
    let target = null;
    try { target = typeof st === 'function' ? st() : st; } catch (e) { target = null; }
    if (!target || typeof target !== 'object') return 0;
    const bag = bagOf(target);
    if (!Array.isArray(target.culture_entries)) target.culture_entries = [];
    if (!Array.isArray(target.culture_diary)) target.culture_diary = [];
    let changed = 0;
    // ① 실패했던 삭제 요청을 다시 보낸다
    const pend = pendOf(target);
    for (let i = pend.length - 1; i >= 0; i--) {
      const p = pend[i];
      if (!p || !p.id) { pend.splice(i, 1); changed++; continue; }
      const ok = await pushPrivateItem(p.kind, p.id, null, false);
      if (ok) { pend.splice(i, 1); changed++; }
    }
    const activeIds = new Set(); const tombMs = new Map();
    for (const row of r.data) {
      if (!row || !row.id) continue;
      const kind = row.kind === 'diary' ? 'diary' : row.kind === 'baby' ? 'baby' : (row.kind === 'entry' ? 'entry' : null);
      if (!kind) continue;
      if (kind === 'baby' && (!target.baby_journal || typeof target.baby_journal !== 'object')) target.baby_journal = { baby: { name: null, due_date: null, birth_date: null, memo: null }, diaries: [], growth: [], quick_logs: [], vaccines: [], guide_check: [] };
      if (kind === 'baby' && !Array.isArray(target.baby_journal.diaries)) target.baby_journal.diaries = [];
      const arr = kind === 'diary' ? bag.diary : kind === 'baby' ? bag.baby : bag.entries;
      const sharedArr = kind === 'diary' ? target.culture_diary : kind === 'baby' ? target.baby_journal.diaries : target.culture_entries;
      const delAt = privTimeMs(row.deleted_at);
      if (delAt) {
        // ② 서버 삭제 표식 — 그 사이 이 기기에서 더 새로 고치지 않았으면 로컬 비공개 사본·공개 사본에서 지운다
        tombMs.set(String(row.id), delAt);
        // v1.2.29 (클로드 2차 검수 반영): tombstone 은 비공개 사본만 지운다 — 공개 목록(sharedArr)은 건드리지 않는다
        //  (공개로 저장한 기록이 공개 목록에서 지워지는 일 방지 · 공개 저장은 tombstone 을 만들지 않는다)
        const i = arr.findIndex(x => x && x.id === row.id);
        if (i >= 0 && privTimeMs(arr[i].updated_at) <= delAt) { arr.splice(i, 1); changed++; }
        continue;
      }
      if (!row.doc || typeof row.doc !== 'object' || Array.isArray(row.doc)) continue;
      activeIds.add(String(row.id));
      // 서버 doc 안의 id·visibility 는 믿지 않는다 — 행의 id 로 고정하고 항상 private 로 병합한다(스프레드로 __proto__ 오염 방지)
      const doc = { ...row.doc, id: row.id, visibility: 'private' };
      const si = sharedArr.findIndex(x => x && x.id === row.id);
      if (si >= 0) {
        // 같은 id 가 공개 목록에도 있으면 최신 updated_at 이 이긴다 — 공개가 같거나 더 새로우면 비공개 사본을 만들지 않는다(중복·되살아남 방지)
        if (privTimeMs(sharedArr[si].updated_at) >= privTimeMs(doc.updated_at)) continue;
        sharedArr.splice(si, 1); changed++;
      }
      const i = arr.findIndex(x => x && x.id === row.id);
      if (i >= 0) {
        if (privTimeMs(doc.updated_at) > privTimeMs(arr[i].updated_at)) { arr[i] = doc; changed++; }
      } else { arr.push(doc); changed++; }
    }
    // ③ SQL 실행 전에 기기에만 있던 비공개 기록 중 서버에 없는 것 → 올린다(삭제 표식보다 더 새로 고친 것이면 되살림 허용)
    for (const kind of ['entry', 'diary', 'baby']) {
      const arr = kind === 'diary' ? bag.diary : kind === 'baby' ? bag.baby : bag.entries;
      let pushed = 0;
      for (const it of arr) {
        if (!it || !it.id || pushed >= 40) continue;
        const id = String(it.id);
        if (activeIds.has(id)) continue;
        if (tombMs.has(id) && privTimeMs(it.updated_at) <= tombMs.get(id)) continue;
        const ok = await pushPrivateItem(kind, it.id, it, true);
        if (ok) pushed++;
      }
    }
    // ④ 공개→비공개 전환으로 공유 문서에서 빠진 사진의 Storage 원본이 남아 있으면 지운다(성공 시 path 해제 → changed)
    for (const a of bag.assets) {
      if (a && a.path) {
        const ok = await tryRemoveUploadedAsset(a);
        if (ok) changed++;
      }
    }
    if (changed && typeof save === 'function') { try { save(); } catch (e) {} }
    return changed;
  } catch (e) { return 0; }
}
