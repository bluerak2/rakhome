// 락홈 v1.2.29 — 제목으로 표지·메타 불러오기 (어댑터: Steam · TMDB · 카카오 책 · KOPIS)
//  · 실제 검색 경로(v1.2.29 정합성 정리 · review/rakhome_v1228_meta_guide.md 와 동일):
//    - 게임(Steam) · 공연(KOPIS): Cloudflare Worker(meta_worker_url) 경유만 — Worker 시크릿 KOPIS_KEY 를 쓴다
//    - 영화·드라마(TMDB): 본인 API 키(meta_tmdb_key)로 직접 호출 — Worker 를 거치지 않는다
//    - 책(카카오): 본인 API 키(meta_kakao_key)로 직접 호출 — Worker 를 거치지 않는다
//    - meta_kopis_key 는 어댑터가 직접 호출하지 않는다(KOPIS 는 Worker 경유만).
//  · 아무것도 없으면 내 기록에서 같은 제목의 기존 메타만 로컬 후보로 돌려주고(오류 없음) 제목 직접 입력 + 표지 수동 업로드로 이어 쓴다.
//  · TMDB 6개월 캐시 제한 준수(v1.2.29 클로드 검수 반영): TMDB 포스터는 복사 저장하지 않고 원격 URL(https)로만 표시하고(referrerpolicy no-referrer) 메타에는 tmdb_id/source_id 만 남긴다. Steam·카카오·KOPIS 표지만 640px WebP 사본으로 저장.
//  · 설정은 기기 로컬(settings.meta_* · DEVICE_LOCAL_SETTINGS) — 배우자 기기·동기화 문서로 나가지 않는다.
export const META_GUIDE = '설정의 meta_worker_url(게임·공연) · meta_tmdb_key(영화·드라마·애니메이션) · meta_kakao_key(책) 를 넣으면 표지·연도·제작사·장르를 자동으로 채워요. 없어도 제목 입력 + 표지 사진 업로드로 그대로 기록할 수 있어요.';
export const META_SOURCE_LABEL = { steam: 'Steam', tmdb: 'TMDB', kakao_book: '카카오 책', kopis: 'KOPIS', local: '내 기록', manual: '직접 입력' };
export function metaCfg(st) {
  const s = (st && st.settings) || {};
  return { worker: String(s.meta_worker_url || '').trim().replace(/\/+$/, ''), tmdb: String(s.meta_tmdb_key || '').trim(), kakao: String(s.meta_kakao_key || '').trim(), kopis: String(s.meta_kopis_key || '').trim() };
}
// kind 를 주면 그 카테고리를 실제로 검색할 수 있는 설정이 있는지(어댑터 경로와 1:1) — 없으면 다른 설정이 있어도 false
export function metaConfigured(st, kind) {
  const c = metaCfg(st);
  if (kind === 'game' || kind === 'show') return !!c.worker;
  if (kind === 'movie' || kind === 'drama' || kind === 'anime') return !!c.tmdb; // v1.2.33: 애니메이션도 TMDB(TV) 검색
  if (kind === 'book') return !!c.kakao;
  return !!(c.worker || c.tmdb || c.kakao); // meta_kopis_key 단독은 검색 경로가 아니다
}
export function normQ(t) { return String(t || '').toLowerCase().replace(/[\s·・.\-_:'"!?()[\]{}]/g, ''); }
function tmdbImage(p) { return p ? 'https://image.tmdb.org/t/p/w342' + p : null; }
async function jfetch(url, opts) {
  const r = await fetch(url, opts);
  if (!r || !r.ok) throw new Error('http ' + (r && r.status));
  return r.json();
}
const adapters = {
  async steam(q, cfg) {
    if (!cfg.worker) return [];
    const d = await jfetch(`${cfg.worker}/search?kind=game&q=${encodeURIComponent(q)}`);
    return (d.results || []).slice(0, 5).map(r => { const id = String(r.id || r.appid || ''); return { source: 'steam', source_id: id, title: r.title || r.name || q, year: r.year || null, creator: r.creator || '', genre: r.genre || '', cover_url: r.cover_url || null, content_key: r.content_key || (id ? `steam:${id}` : null) }; });
  },
  async tmdb(q, cfg, kind) {
    if (!cfg.tmdb) return [];
    const path = (kind === 'drama' || kind === 'anime') ? 'tv' : 'movie';
    const d = await jfetch(`https://api.themoviedb.org/3/search/${path}?query=${encodeURIComponent(q)}&language=ko-KR&page=1`, { headers: { Authorization: 'Bearer ' + cfg.tmdb, accept: 'application/json' } });
    return (d.results || []).slice(0, 5).map(r => {
      const dt = r.release_date || r.first_air_date || '';
      return { source: 'tmdb', source_id: String(r.id), tmdb_id: r.id, title: r.title || r.name || q, year: dt ? Number(String(dt).slice(0, 4)) : null, creator: '', genre: '', cover_url: tmdbImage(r.poster_path || r.backdrop_path), content_key: `tmdb:${path}:${r.id}` };
    });
  },
  async kakao(q, cfg) {
    if (!cfg.kakao) return [];
    const d = await jfetch(`https://dapi.kakao.com/v3/search/book?query=${encodeURIComponent(q)}&size=5`, { headers: { Authorization: 'KakaoAK ' + cfg.kakao } });
    return (d.documents || []).slice(0, 5).map((b, i) => {
      const isbn = String(b.isbn || '').split(' ').filter(Boolean).pop() || String(i);
      const title = String(b.title || q).replace(/<[^>]+>/g, '');
      return { source: 'kakao_book', source_id: isbn, title, year: b.datetime ? Number(String(b.datetime).slice(0, 4)) : null, creator: (b.authors || []).join(', '), publisher: b.publisher || '', genre: '', cover_url: b.thumbnail ? String(b.thumbnail).replace(/^http:/, 'https:') : null, content_key: 'kakao_book:' + isbn };
    });
  },
  async kopis(q, cfg) {
    if (!cfg.worker) return [];
    const d = await jfetch(`${cfg.worker}/search?kind=show&q=${encodeURIComponent(q)}`);
    return (d.results || []).slice(0, 5).map(r => { const id = String(r.id || r.mt20id || ''); return { source: 'kopis', source_id: id, title: r.title || r.prfnm || q, year: r.year || null, creator: r.creator || r.fcltynm || '', genre: r.genre || r.genrenm || '', cover_url: r.cover_url || r.poster || null, content_key: r.content_key || (id ? `kopis:${id}` : null) }; });
  },
};
export function localCandidates(entries, kind, q) {
  const nq = normQ(q); if (!nq) return [];
  const seen = new Set(); const out = [];
  for (const e of (entries || [])) {
    if (!e || e.kind !== kind || !e.meta || !Object.keys(e.meta).length) continue;
    const n = normQ(e.title);
    if (!n || (!n.includes(nq) && !nq.includes(n))) continue;
    const key = e.content_key || ('id:' + e.id);
    if (seen.has(key)) continue; seen.add(key);
    out.push({ source: e.meta.source || 'local', source_id: e.meta.source_id || '', tmdb_id: e.meta.tmdb_id || null, title: e.title, year: e.meta.year || null, creator: e.meta.creator || '', genre: e.meta.genre || '', publisher: e.meta.publisher || '', cover_url: null, cover: e.cover || null, content_key: e.content_key || null, local: true });
  }
  return out.slice(0, 5);
}
// 제목 → 후보 목록. 실패(키 없음·오프라인·CORS)는 모두 조용히 무시하고 로컬 후보만 돌려준다.
export async function searchMeta(kind, q, st, opts = {}) {
  const query = String(q || '').trim();
  const cfg = metaCfg(st);
  const configured = metaConfigured(st, kind);
  if (!query) return { results: [], configured };
  const entries = opts.entries || [];
  const out = localCandidates(entries, kind, query);
  const seen = new Set(out.map(c => c.content_key || (c.source + ':' + c.source_id)));
  const push = (list) => { for (const c of (list || [])) { const k = c.content_key || (c.source + ':' + c.source_id); if (!k || seen.has(k)) continue; seen.add(k); out.push(c); } };
  const run = async (fn) => { try { push(await fn()); } catch (e) { /* 키 미설정·오프라인·CORS 실패 — 수동 입력으로 이어감 */ } };
  if (kind === 'game') await run(() => adapters.steam(query, cfg));
  else if (kind === 'movie' || kind === 'drama' || kind === 'anime') await run(() => adapters.tmdb(query, cfg, kind));
  else if (kind === 'book') await run(() => adapters.kakao(query, cfg));
  else if (kind === 'show') await run(() => adapters.kopis(query, cfg));
  return { results: out.slice(0, 6), configured };
}
export function candidateToMeta(c) {
  const m = {};
  if (c.year) m.year = Number(c.year) || c.year;
  if (c.creator) m.creator = c.creator;
  if (c.genre) m.genre = c.genre;
  if (c.publisher) m.publisher = c.publisher;
  m.source = c.source; if (c.source_id) m.source_id = String(c.source_id);
  if (c.tmdb_id) m.tmdb_id = c.tmdb_id;
  if (c.cover_url) m.cover_url = c.cover_url;
  return m;
}
// 표지 후보 URL → 600px WebP 사본(Steam·카카오·KOPIS 등 TMDB 이외 출처용). TMDB 는 약관상 복사하지 않는다(records.js 가 원격 URL 로 붙임). 실패하면 null → 수동 업로드로 폴백.
export async function fetchCoverDraft(url, processRecordPhoto) {
  try {
    const r = await fetch(url, { mode: 'cors' });
    if (!r || !r.ok) throw new Error('img fetch');
    const blob = await r.blob();
    if (!/^image\//.test(blob.type || '')) throw new Error('not image');
    const file = new File([blob], 'cover', { type: blob.type });
    return await processRecordPhoto(file, { maxDim: 640, quality: 0.78, thumbDim: 200, thumbQuality: 0.6 });
  } catch (e) { return null; }
}
