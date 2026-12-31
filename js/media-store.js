// 락홈 v1.2.26 — 기록장 사진 자산 저장소 (IndexedDB 'rakhome_media' + 선택적 Supabase Storage 업로드)
//  · 원본급 WebP(data URL)는 IndexedDB에 두고, 작은 썸네일(data URL)만 상태 문서에 넣어 목록·백업이 가볍게 동작한다.
//  · 상태 문서(culture_assets · entry.cover/shots)에는 "저장 성공 후에만" 자산 id를 기록한다(깨진 사진 참조 방지).
//    - IndexedDB put이 완료된 뒤 반환 → 그 다음에 entry에 참조를 쓴다.
//    - Supabase 동기화가 연결돼 있으면 버킷 'rakhome-media'의 shared/{assetId}.{ext} 로 업로드하고,
//      업로드가 성공한 경우에만 storage:'supabase' + path를 기록한다. 실패(버킷 없음·권한 없음·오프라인)하면
//      storage:'idb'로 남는다(앱은 그대로 동작, 필요 시 supabase/README·SQL로 버킷을 만들면 다음 저장부터 업로드).
//  · 삭제는 30일 유예(tombstone): culture_assets에 deleted_at·purge_after를 남기고 실제 blob은 만료 후 purgeExpiredAssets()가 지운다.

export const MEDIA_DB = 'rakhome_media';
export const MEDIA_STORE = 'assets';
export const MEDIA_BUCKET = 'rakhome-media';
export const MEDIA_RETENTION_DAYS = 30;

const mem = new Map(); // 자산 id → dataURL (이번 세션 캐시)
let dbPromise = null;

function openDb() {
  if (typeof indexedDB === 'undefined') return Promise.reject(new Error('no-indexeddb'));
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    let req;
    try { req = indexedDB.open(MEDIA_DB, 1); } catch (e) { reject(e); return; }
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(MEDIA_STORE)) db.createObjectStore(MEDIA_STORE, { keyPath: 'id' });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => { dbPromise = null; reject(req.error || new Error('idb-open')); };
    req.onblocked = () => { dbPromise = null; reject(new Error('idb-blocked')); };
  });
  return dbPromise;
}

function idbPut(rec) {
  return openDb().then(db => new Promise((resolve, reject) => {
    const t = db.transaction(MEDIA_STORE, 'readwrite');
    t.objectStore(MEDIA_STORE).put(rec);
    t.oncomplete = () => resolve(true);
    t.onerror = () => reject(t.error || new Error('idb-put'));
    t.onabort = () => reject(t.error || new Error('idb-abort'));
  }));
}

function idbGet(id) {
  return openDb().then(db => new Promise((resolve, reject) => {
    const t = db.transaction(MEDIA_STORE, 'readonly');
    const req = t.objectStore(MEDIA_STORE).get(id);
    req.onsuccess = () => resolve(req.result || null);
    req.onerror = () => reject(req.error || new Error('idb-get'));
  }));
}

function idbDelete(id) {
  return openDb().then(db => new Promise((resolve, reject) => {
    const t = db.transaction(MEDIA_STORE, 'readwrite');
    t.objectStore(MEDIA_STORE).delete(id);
    t.oncomplete = () => resolve(true);
    t.onerror = () => reject(t.error || new Error('idb-del'));
  }));
}

// 자산 저장(IndexedDB 성공 확인 후 반환) — 실패하면 예외를 던져 호출자가 참조를 쓰지 않는다.
export async function putAsset(id, dataUrl, meta = {}) {
  if (!id || !dataUrl) throw new Error('asset-empty');
  const rec = { id, dataUrl, mime: String(dataUrl).slice(5, String(dataUrl).indexOf(';')) || 'image/webp', w: meta.w || null, h: meta.h || null, kind: meta.kind || null, entry_id: meta.entry_id || null, created_at: new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 16) };
  await idbPut(rec);
  mem.set(id, dataUrl);
  return rec;
}

export async function getAsset(id) {
  if (!id) return null;
  if (mem.has(id)) return mem.get(id);
  try {
    const rec = await idbGet(id);
    if (rec && rec.dataUrl) { mem.set(id, rec.dataUrl); return rec.dataUrl; }
  } catch (e) { /* IndexedDB 불가(사생활 보호 모드 등) — 썸네일 폴백 */ }
  return null;
}

export async function hasAsset(id) {
  try { return !!(await idbGet(id)); } catch (e) { return false; }
}

export async function deleteAssetBlob(id) {
  mem.delete(id);
  try { await idbDelete(id); } catch (e) { /* 이미 없음 */ }
}

// Supabase Storage 업로드(선택) — 성공했을 때만 경로를 돌려준다. 연결 전·버킷 없음·권한 없음이면 null.
export async function tryUploadAsset(id, dataUrl) {
  try {
    const rk = (typeof window !== 'undefined') ? window.__rakhome : null;
    const eng = rk && rk.sync;
    const client = eng && eng.client;
    if (!client || !client.storage) return null;
    const comma = String(dataUrl).indexOf(',');
    if (comma < 0) return null;
    const mime = String(dataUrl).slice(5, String(dataUrl).indexOf(';')) || 'image/webp';
    const bin = atob(String(dataUrl).slice(comma + 1));
    const u8 = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
    const blob = new Blob([u8], { type: mime });
    const ext = mime === 'image/webp' ? 'webp' : mime === 'image/png' ? 'png' : 'jpg';
    const path = `shared/${id}.${ext}`;
    const res = await client.storage.from(MEDIA_BUCKET).upload(path, blob, { upsert: true, contentType: mime });
    if (!res || res.error || !res.data) return null;
    return path;
  } catch (e) { return null; }
}

// Supabase Storage 다운로드(다른 기기·재설치 캐시) — IndexedDB에 없고 path가 있을 때만. 성공하면 IndexedDB에 캐시하고 dataURL을 돌려준다.
export async function tryDownloadAsset(id, path, meta = {}) {
  try {
    if (!id || !path) return null;
    const rk = (typeof window !== 'undefined') ? window.__rakhome : null;
    const eng = rk && rk.sync;
    const client = eng && eng.client;
    if (!client || !client.storage) return null;
    const res = await client.storage.from(MEDIA_BUCKET).download(path);
    const data = res && res.data;
    if (!data) return null;
    let dataUrl = '';
    if (typeof data === 'string') {
      dataUrl = data.startsWith('data:') ? data : `data:image/webp;base64,${data}`;
    } else {
      dataUrl = await new Promise((resolve, reject) => {
        try { const fr = new FileReader(); fr.onload = () => resolve(String(fr.result || '')); fr.onerror = () => reject(fr.error || new Error('read')); fr.readAsDataURL(data); }
        catch (e) { reject(e); }
      });
    }
    if (!dataUrl || dataUrl.indexOf('data:') !== 0) return null;
    await putAsset(id, dataUrl, meta);
    return dataUrl;
  } catch (e) { return null; }
}

// v1.2.29: 공유 Storage 에 올라가 있던 사진을 내린다(공개→비공개 전환 시 공유 영역 원본 제거 · 실패하면 메타의 path 를 남겨 pullPrivate 에서 재시도).
//  · 성공하면 asset 메타의 storage 를 'idb' 로, path 를 null 로 바꿔준다.
export async function tryRemoveUploadedAsset(meta) {
  try {
    if (!meta || !meta.path) return false;
    const rk = (typeof window !== 'undefined') ? window.__rakhome : null;
    const eng = rk && rk.sync;
    const client = eng && eng.client;
    if (!client || !client.storage) return false;
    // v1.2.29 (클로드 2차 검수 반영): 이 기기에 원본 캐시가 없으면(새 기기 등) 먼저 내려받아 둔다 — 실패하면 서버 원본을 지우지 않는다
    let local = await getAsset(meta.id);
    if (!local) local = await tryDownloadAsset(meta.id, meta.path, { w: meta.w, h: meta.h, kind: meta.kind, entry_id: meta.entry_id });
    if (!local) return false;
    const res = await client.storage.from(MEDIA_BUCKET).remove([meta.path]);
    if (res && res.error) return false;
    meta.storage = 'idb'; meta.path = null;
    return true;
  } catch (e) { return false; }
}

// 상태 문서가 가리키는 자산을 읽는다: 메모리/IndexedDB → 없고 Supabase path가 있으면 내려받아 캐시(두 번째 기기·재설치).
export async function resolveAsset(state, id) {
  if (!id) return null;
  const local = await getAsset(id);
  if (local) return local;
  const meta = [...(((state && state.culture_assets) || [])), ...(((state && state.culture_private && state.culture_private.assets) || []))].find(a => a && a.id === id); // v1.2.28 나만 보기 자산 포함
  if (meta && meta.path) {
    const url = await tryDownloadAsset(id, meta.path, { w: meta.w, h: meta.h, kind: meta.kind, entry_id: meta.entry_id });
    if (url) return url;
  }
  return null;
}

// 자산 id가 현재 상태의 기록(표지·스크린샷·일기 사진)에서 참조되는지 — purge 전 확인(병합으로 참조가 되살아난 경우 보호).
export function isAssetReferenced(state, id) {
  if (!state || !id) return false;
  const pv = state.culture_private || {};
  for (const e of [...(state.culture_entries || []), ...(pv.entries || [])]) {
    if (e && e.cover && e.cover.asset === id) return true;
    for (const sh of (e && e.shots) || []) if (sh && sh.asset === id) return true;
  }
  for (const d of [...(state.culture_diary || []), ...(pv.diary || [])]) {
    for (const ph of (d && d.photos) || []) if (ph && ph.asset === id) return true;
  }
  return false;
}

// IndexedDB에만 남은 자산(storage:'idb')을 Storage로 다시 올린다 — 부팅·동기화 연결 시 호출. 성공한 것만 메타 갱신 후 저장.
let retrying = false;
export async function retryPendingUploads(state, saveFn) {
  if (retrying || !state) return 0;
  retrying = true;
  try {
    const rk = (typeof window !== 'undefined') ? window.__rakhome : null;
    const eng = rk && rk.sync;
    const client = eng && eng.client;
    if (!client || !client.storage) return 0;
    const list = (state.culture_assets || []).filter(a => a && a.storage === 'idb' && !a.path && !a.deleted_at);
    let n = 0;
    for (const a of list) {
      const url = await getAsset(a.id);
      if (!url) continue;
      const path = await tryUploadAsset(a.id, url);
      if (path) { a.storage = 'supabase'; a.path = path; n++; }
    }
    if (n) { try { if (typeof saveFn === 'function') saveFn(); else if (rk && rk.store) rk.store.save('media-retry'); } catch (e) {} }
    return n;
  } catch (e) { return 0; }
  finally { retrying = false; }
}

// 30일 유예 삭제 표식 — 상태 문서의 culture_assets에 deleted_at·purge_after만 남긴다(blob은 유지).
export function markAssetsDeleted(state, ids, nowMs = Date.now()) {
  const set = new Set((ids || []).filter(Boolean));
  if (!set.size || !state) return 0;
  const nowIso = new Date(nowMs + 9 * 3600e3).toISOString().slice(0, 16);
  const purgeIso = new Date(nowMs + MEDIA_RETENTION_DAYS * 86400e3).toISOString();
  let n = 0;
  const pvAssets = (state.culture_private && state.culture_private.assets) || [];
  for (const a of [...(state.culture_assets || []), ...pvAssets]) {
    if (a && set.has(a.id) && !a.deleted_at) { a.deleted_at = nowIso; a.purge_after = purgeIso; n++; }
  }
  return n;
}

// 만료된 자산 실제 삭제 — 앱 부팅 시 1회 호출. 30일 지난 tombstone의 blob과 메타를 지운다.
export async function purgeExpiredAssets(nowMs = Date.now()) {
  try {
    const st = (typeof window !== 'undefined' && window.__rakhome && window.__rakhome.store) ? window.__rakhome.store : null;
    if (!st) return 0;
    const list = st.state.culture_assets || [];
    // 참조가 되살아난 자산(다른 기기 병합 등)은 지우지 않는다 — 참조가 남아 있으면 tombstone만 유지
    const due = list.filter(a => a && a.deleted_at && a.purge_after && Date.parse(a.purge_after) <= nowMs && !isAssetReferenced(st.state, a.id));
    if (!due.length) return 0;
    const rk = (typeof window !== 'undefined') ? window.__rakhome : null;
    const client = rk && rk.sync && rk.sync.client;
    for (const a of due) {
      // Storage 사본도 함께 정리(가능할 때만 · 실패해도 로컬 정리는 계속)
      if (a.path && client && client.storage) {
        try { await client.storage.from(MEDIA_BUCKET).remove([a.path]); } catch (e) {}
      }
      await deleteAssetBlob(a.id);
    }
    const dueIds = new Set(due.map(a => a.id));
    st.state.culture_assets = list.filter(a => !dueIds.has(a.id));
    try { st.save('media-purge'); } catch (e) {}
    return due.length;
  } catch (e) { return 0; }
}
