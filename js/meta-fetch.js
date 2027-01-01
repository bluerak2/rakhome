// 락홈 v1.2.38 — 제목으로 표지·메타 불러오기 (어댑터: 설정 키 + 무료 공개 API)
//  · v1.2.38 「제목 칸 자동 표지 검색」: API 키가 없어도 바로 동작하는 무료 공개 API 를 붙였다.
//    - 애니메이션(anime): AniList GraphQL (무인증 · CORS 허용 · isAdult:false · 제작사 studios) → 표지·연도·장르·스튜디오
//    - 영화(movie): 위키백과 (한국어 검색 → 문서 표지, 없으면 영어 문서 표지) + 위키데이터(Wikidata) 보강(공개일·감독·장르)
//    - 드라마(drama): TVMaze (무인증 · CORS 허용) + 위키백과 보충
//    - 게임(game): 위키백과 + 위키데이터 + iTunes App Store(software) — 모바일 게임 보충
//    - 책(book): Open Library (무인증 · CORS 허용) → 부족하면 Google Books → 위키백과
//    - 공연(show): 위키백과 + 위키데이터
//  · 설정 키/Worker 가 있으면 그쪽을 먼저 쓴다(정확도 우선):
//    - 게임(Steam) · 공연(KOPIS): Cloudflare Worker(meta_worker_url) 경유만 — Worker 시크릿 KOPIS_KEY 를 쓴다
//    - 영화·드라마·애니메이션(TMDB): 본인 API 키 meta_tmdb_key(영화·드라마·애니메이션)로 직접 호출 — Worker 를 거치지 않는다
//    - 책(카카오): 본인 API 키(meta_kakao_key)로 직접 호출 — Worker 를 거치지 않는다
//    - meta_kopis_key 는 어댑터가 직접 호출하지 않는다(KOPIS 는 Worker 경유만).
//  · 외부 API 키는 코드·저장소에 넣지 않는다(무료 공개 API 만 사용). 실패(오프라인·CORS·한도)는 모두 조용히 무시한다.
//  · 표지 처리: TMDB(약관) · AniList(s4.anilist.co) · Google Books(books.google.com) · 위키백과(비자유 포스터 포함)는
//    복사 저장하지 않고 원격 URL(https)로만 표시한다(referrerpolicy no-referrer). Steam·카카오·KOPIS·TVMaze·Open Library·iTunes 표지만
//    fetchCoverDraft 로 640px WebP 사본을 시도하고(실패 시 원격 URL 유지) — TMDB 이외 출처만 사본을 만든다.
//  · 설정은 기기 로컬(settings.meta_* · DEVICE_LOCAL_SETTINGS) — 배우자 기기·동기화 문서로 나가지 않는다.
export const META_GUIDE = '추가 API 키 없이도 제목만 넣으면 표지·정보를 자동으로 찾아요. 키를 넣으면 더 정확해져요.';
export const META_SOURCE_LABEL = { anilist: 'AniList', itunes: 'iTunes', tvmaze: 'TVMaze', wiki: '위키백과', openlibrary: 'Open Library', gbooks: 'Google Books', steam: 'Steam', tmdb: 'TMDB', kakao_book: '카카오 책', kopis: 'KOPIS', local: '내 기록', manual: '직접 입력' };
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
// 호출자 signal 과 타임아웃을 함께 건다(AbortSignal.any 가 없는 구형 WebView 는 수동 결합).
function timeoutSignal(signal, ms) {
  let t = null;
  try { t = AbortSignal.timeout(ms); } catch (e) { t = null; }
  if (!signal) return t || undefined;
  if (!t) return signal;
  try {
    if (AbortSignal.any) return AbortSignal.any([signal, t]);
  } catch (e) { /* 아래 수동 결합 */ }
  try {
    const ac = new AbortController();
    const stop = () => { try { ac.abort(); } catch (e0) {} };
    if (signal.aborted) stop(); else signal.addEventListener('abort', stop, { once: true });
    if (t.aborted) stop(); else if (t.addEventListener) t.addEventListener('abort', stop, { once: true });
    return ac.signal;
  } catch (e) { return signal; }
}
async function jfetch(url, opts = {}) {
  const o = Object.assign({}, opts);
  const sig = timeoutSignal(o.signal, o.timeoutMs || 8000);
  delete o.timeoutMs;
  if (sig) o.signal = sig;
  const r = await fetch(url, o);
  if (!r || !r.ok) throw new Error('http ' + (r && r.status));
  return r.json();
}
const GENRE_KO = { Action: '액션', Adventure: '모험', Comedy: '코미디', Drama: '드라마', Fantasy: '판타지', Horror: '공포', Mystery: '미스터리', Romance: '로맨스', 'Sci-Fi': 'SF', 'Science Fiction': 'SF', 'Slice of Life': '일상', Sports: '스포츠', Supernatural: '초자연', Thriller: '스릴러', Animation: '애니메이션', Crime: '범죄', Documentary: '다큐', Family: '가족', Music: '음악', History: '역사', War: '전쟁', Western: '서부', Psychological: '심리', Game: '게임', Mecha: '메카', Military: '군사', School: '학교', Space: '우주', Vampire: '뱀파이어', Gourmet: '요리', 'Award Winning': '수상작', 'Mahou Shoujo': '마법소녀', 'Boys Love': 'BL', 'Girls Love': 'GL', Ecchi: '에치', Hentai: '성인', Kids: '키즈', News: '뉴스', Reality: '리얼리티', Travel: '여행', Food: '음식', Nature: '자연', 'Talk Show': '토크쇼', Legal: '법정', Medical: '의학', Espionage: '첩보', Anthology: '옴니버스' };
function koGenres(list, max = 3) {
  const src = Array.isArray(list) ? list : (list ? [list] : []);
  const out = [];
  for (const g of src) { const k = GENRE_KO[g] || (/^[가-힣]/.test(String(g)) ? String(g) : ''); if (k && !out.includes(k)) out.push(k); if (out.length >= max) break; }
  return out.join(', ');
}
function yearOf(v) { const m = String(v || '').match(/(19|20)\d{2}/); return m ? Number(m[0]) : null; }
function gbookCover(id) { return `https://books.google.com/books/content?id=${encodeURIComponent(id)}&printsec=frontcover&img=1&zoom=2&source=gbs_api`; }
function titleMatches(q, title) { const nq = normQ(q); const nt = normQ(title); return !!nq && !!nt && (nt.includes(nq) || nq.includes(nt)); }
function hasCover(c) { return !!(c && (c.cover_url || (c.cover && (c.cover.asset || c.cover.url || c.cover.thumb || c.cover.thumb_url)))); }

const adapters = {
  async steam(q, cfg) {
    if (!cfg.worker) return [];
    const d = await jfetch(`${cfg.worker}/search?kind=game&q=${encodeURIComponent(q)}`, { signal: cfg.signal });
    return (d.results || []).slice(0, 5).map(r => { const id = String(r.id || r.appid || ''); return { source: 'steam', source_id: id, title: r.title || r.name || q, year: r.year || null, creator: r.creator || '', genre: r.genre || '', cover_url: r.cover_url || null, content_key: r.content_key || (id ? `steam:${id}` : null) }; });
  },
  async tmdb(q, cfg, kind) {
    if (!cfg.tmdb) return [];
    const path = (kind === 'drama' || kind === 'anime') ? 'tv' : 'movie';
    const d = await jfetch(`https://api.themoviedb.org/3/search/${path}?query=${encodeURIComponent(q)}&language=ko-KR&page=1`, { headers: { Authorization: 'Bearer ' + cfg.tmdb, accept: 'application/json' }, signal: cfg.signal });
    return (d.results || []).slice(0, 5).map(r => {
      const dt = r.release_date || r.first_air_date || '';
      return { source: 'tmdb', source_id: String(r.id), tmdb_id: r.id, title: r.title || r.name || q, year: dt ? Number(String(dt).slice(0, 4)) : null, creator: '', genre: '', cover_url: tmdbImage(r.poster_path || r.backdrop_path), content_key: `tmdb:${path}:${r.id}` };
    });
  },
  async kakao(q, cfg) {
    if (!cfg.kakao) return [];
    const d = await jfetch(`https://dapi.kakao.com/v3/search/book?query=${encodeURIComponent(q)}&size=5`, { headers: { Authorization: 'KakaoAK ' + cfg.kakao }, signal: cfg.signal });
    return (d.documents || []).slice(0, 5).map((b, i) => {
      const isbn = String(b.isbn || '').split(' ').filter(Boolean).pop() || String(i);
      const title = String(b.title || q).replace(/<[^>]+>/g, '');
      return { source: 'kakao_book', source_id: isbn, title, year: b.datetime ? Number(String(b.datetime).slice(0, 4)) : null, creator: (b.authors || []).join(', '), publisher: b.publisher || '', genre: '', cover_url: b.thumbnail ? String(b.thumbnail).replace(/^http:/, 'https:') : null, content_key: 'kakao_book:' + isbn };
    });
  },
  async kopis(q, cfg) {
    if (!cfg.worker) return [];
    const d = await jfetch(`${cfg.worker}/search?kind=show&q=${encodeURIComponent(q)}`, { signal: cfg.signal });
    return (d.results || []).slice(0, 5).map(r => { const id = String(r.id || r.mt20id || ''); return { source: 'kopis', source_id: id, title: r.title || r.prfnm || q, year: r.year || null, creator: r.creator || r.fcltynm || '', genre: r.genre || r.genrenm || '', cover_url: r.cover_url || r.poster || null, content_key: r.content_key || (id ? `kopis:${id}` : null) }; });
  },

  // ── v1.2.38 무료 공개 API (키 없이 동작 · 모두 CORS 허용 확인) ──
  async anilist(q, cfg) {
    const query = 'query ($q: String) { Page(perPage: 10) { media(search: $q, type: ANIME, isAdult: false) { id title { romaji english native } coverImage { extraLarge large } startDate { year } genres episodes studios { nodes { name } } } } }';
    const d = await jfetch('https://graphql.anilist.co', { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' }, body: JSON.stringify({ query, variables: { q } }), signal: cfg.signal });
    const list = (((d || {}).data || {}).Page || {}).media || [];
    // 첫 시즌(가장 이른 연도)부터 보여 준다 — 후속 시즌이 첫 후보가 되지 않게
    const sorted = list.slice().sort((a, b) => ((a.startDate && a.startDate.year) || 9999) - ((b.startDate && b.startDate.year) || 9999));
    return sorted.map(m => {
      const t = m.title || {};
      const title = t.romaji || t.english || t.native || q;
      const alt = t.native || t.english || '';
      const cover = m.coverImage && (m.coverImage.extraLarge || m.coverImage.large);
      const studio = (((m.studios || {}).nodes || [])[0] || {}).name || '';
      return { source: 'anilist', source_id: String(m.id || ''), title, alt_title: alt && alt !== title ? alt : '', year: m.startDate && m.startDate.year ? m.startDate.year : null, creator: studio, genre: koGenres(m.genres), cover_url: cover || null, content_key: m.id ? 'anilist:' + m.id : null, remote: true };
    }).filter(c => c.cover_url);
  },
  async tvmaze(q, cfg) {
    const d = await jfetch(`https://api.tvmaze.com/search/shows?q=${encodeURIComponent(q)}`, { signal: cfg.signal });
    const list = Array.isArray(d) ? d : [];
    return list.slice(0, 6).map(x => {
      const s = (x && x.show) || {};
      const img = s.image || {};
      const net = (s.network && s.network.name) || (s.webChannel && s.webChannel.name) || '';
      return { source: 'tvmaze', source_id: String(s.id || ''), title: s.name || q, year: yearOf(s.premiered), creator: '', publisher: net, genre: koGenres(s.genres), cover_url: img.original || img.medium || null, content_key: s.id ? 'tvmaze:' + s.id : null };
    }).filter(c => c.cover_url && c.title);
  },
  async itunesGame(q, cfg) {
    const d = await jfetch(`https://itunes.apple.com/search?media=software&country=kr&limit=10&term=${encodeURIComponent(q)}`, { signal: cfg.signal });
    const nq = normQ(q);
    const list = Array.isArray(d && d.results) ? d.results : [];
    return list.filter(r => {
      const genres = [r.primaryGenreName, ...(r.genres || [])].map(String);
      if (!genres.some(g => /^Games?$/i.test(g) || g === '게임' || g === '게임 앱')) return false;
      const nt = normQ(r.trackName);
      return !!nt && !!nq && (nt.includes(nq) || nq.includes(nt));
    }).slice(0, 4).map(r => {
      const art = r.artworkUrl512 || String(r.artworkUrl100 || '').replace(/100x100bb\.(jpg|png)/, '600x600bb.$1') || null;
      return { source: 'itunes', source_id: String(r.trackId || ''), title: r.trackName || q, year: yearOf(r.releaseDate), creator: r.artistName || '', genre: '게임', cover_url: art, content_key: r.trackId ? 'itunes:' + r.trackId : null };
    }).filter(c => c.cover_url);
  },
  async openlibrary(q, cfg) {
    const d = await jfetch(`https://openlibrary.org/search.json?q=${encodeURIComponent(q)}&limit=8&fields=title,author_name,first_publish_year,cover_i,key`, { signal: cfg.signal });
    const docs = Array.isArray(d && d.docs) ? d.docs : [];
    return docs.filter(x => x && x.title && x.cover_i).slice(0, 6).map(x => {
      const key = String(x.key || '').replace(/^\/works\//, '');
      return { source: 'openlibrary', source_id: key, title: x.title, year: x.first_publish_year || null, creator: (x.author_name || []).slice(0, 2).join(', '), genre: '', cover_url: `https://covers.openlibrary.org/b/id/${x.cover_i}-L.jpg`, content_key: key ? 'openlibrary:' + key : null };
    });
  },
  async gbooks(q, cfg) {
    let out = [];
    // 1) Books API v1 — 무인증 쿼터가 막히면(429) 옛 GData 피드로 넘어간다
    try {
      const d = await jfetch(`https://www.googleapis.com/books/v1/volumes?q=${encodeURIComponent(q)}&maxResults=6&printType=books`, { signal: cfg.signal });
      const items = Array.isArray(d && d.items) ? d.items : [];
      out = items.map(it => {
        const vi = (it && it.volumeInfo) || {};
        const links = vi.imageLinks || {};
        const cover = links.thumbnail || links.smallThumbnail || links.medium || links.large || null;
        const id = String((it && it.id) || '');
        return { source: 'gbooks', source_id: id, title: vi.title || q, year: yearOf(vi.publishedDate), creator: (vi.authors || []).slice(0, 2).join(', '), genre: '', publisher: vi.publisher || '', cover_url: cover ? String(cover).replace(/^http:/, 'https://').replace(/&zoom=1/, '&zoom=2') : (id ? gbookCover(id) : null), content_key: id ? 'gbooks:' + id : null, remote: true };
      }).filter(c => c.cover_url && c.title && titleMatches(q, c.title));
    } catch (e) { out = []; }
    if (out.length) return out;
    // 2) GData 피드(books.google.com/books/feeds · CORS 허용 · 표지는 content?id= 주소로 만든다)
    try {
      const d = await jfetch(`https://books.google.com/books/feeds/volumes?q=${encodeURIComponent(q)}&max-results=6&alt=json`, { signal: cfg.signal });
      const entries = (((d || {}).feed || {}).entry) || [];
      out = entries.map(e => {
        const id = String((e && e.id && e.id.$t) || '').split('/').pop();
        const cr = e['dc$creator'];
        const author = Array.isArray(cr) ? cr.map(x => x && x.$t).filter(Boolean).slice(0, 2).join(', ') : '';
        const title = String((e && e.title && e.title.$t) || (cr && e['dc$title'] && e['dc$title'][0] && e['dc$title'][0].$t) || q).trim();
        return { source: 'gbooks', source_id: id, title, year: yearOf(e['dc$date'] && e['dc$date'].$t), creator: author, genre: '', publisher: '', cover_url: id ? gbookCover(id) : null, content_key: id ? 'gbooks:' + id : null, remote: true };
      }).filter(c => c.cover_url && c.title && titleMatches(q, c.title));
    } catch (e) { out = []; }
    return out;
  },
};

// ── 위키백과 표지 검색(무료 · 한국어 검색 → 문서 대표 이미지, 없으면 영어 문서 대표 이미지) + 위키데이터 보강 ──
const WIKI_RULES = {
  movie: { want: /(영화|film|애니메이션|anime)/i, avoid: /(소설|novel|사운드트랙|soundtrack|등장인물|characters|list of|목록|비디오 게임|video game|뮤지컬|musical|보드 게임|board game)/i, strict: true },
  drama: { want: /(드라마|TV|텔레비전|시리즈|series|program|텔레비|방송)/i, avoid: /(영화|film|소설|novel|비디오 게임|video game|사운드트랙|soundtrack)/i, strict: true },
  anime: { want: /(애니메이션|anime|TV series|만화|manga)/i, avoid: /(비디오 게임|video game|소설|novel|사운드트랙|soundtrack)/i, strict: false },
  game: { want: /(비디오 게임|video game|게임|game)/i, avoid: /(영화|film|소설|novel|뮤지컬|musical|보드 게임|board game|사운드트랙|soundtrack)/i, strict: false },
  show: { want: /(뮤지컬|musical|연극|play|공연)/i, avoid: /(영화|film|소설|novel|비디오 게임|video game|사운드트랙|soundtrack)/i, strict: true },
  book: { want: /(소설|novel|책|도서|book|만화)/i, avoid: /(영화|film|비디오 게임|video game|사운드트랙|soundtrack|뮤지컬|musical)/i, strict: false },
};
const WD_CREATOR_PIDS = { movie: ['P57'], drama: ['P57', 'P170'], anime: ['P57'], game: ['P178', 'P123'], book: ['P50'], show: ['P57', 'P86', 'P50'] };
function stripParen(t) { return String(t || '').replace(/\s*[(\[（][^)\]）]*[)\]）]\s*$/, '').trim(); }
function wikiPages(d) {
  const pages = (d && d.query && d.query.pages) || {};
  return Object.keys(pages).map(k => pages[k]).filter(Boolean).sort((a, b) => (a.index || 99) - (b.index || 99));
}
async function wikiApi(lang, params, signal) {
  const qs = Object.keys(params).map(k => `${k}=${encodeURIComponent(params[k])}`).join('&');
  return jfetch(`https://${lang}.wikipedia.org/w/api.php?${qs}`, { signal });
}
async function wikiEnThumbMap(titles, signal) {
  const map = {};
  if (!titles.length) return map;
  try {
    const d = await wikiApi('en', { action: 'query', titles: titles.slice(0, 8).join('|'), prop: 'pageimages|pageprops|description', piprop: 'thumbnail', pithumbsize: '800', pilicense: 'any', format: 'json', origin: '*' }, signal);
    const pages = (d && d.query && d.query.pages) || {};
    const norm = (d && d.query && d.query.normalized) || [];
    const back = {}; norm.forEach(n => { if (n && n.to && n.from) back[n.to] = n.from; });
    for (const pid of Object.keys(pages)) {
      const p = pages[pid]; if (!p) continue;
      const src = p.thumbnail && p.thumbnail.source ? String(p.thumbnail.source).split('?')[0] : '';
      const qid = (p.pageprops && p.pageprops.wikibase_item) || '';
      const desc = p.description || '';
      for (const key of [p.title, back[p.title]]) { if (!key) continue; const cur = map[key]; map[key] = { src: src || (cur && cur.src) || '', qid: qid || (cur && cur.qid) || '', desc: desc || (cur && cur.desc) || '' }; }
    }
  } catch (e) { /* 영어 표지 없음 — 한국어 문서 표지만 사용 */ }
  return map;
}
function scoreWikiPage(p, kind, lang, q) {
  const nq = normQ(q);
  const title = String(p.title || '');
  const en = p._en || '';
  const desc = `${p._desc || ''} ${p._descEn || ''}`.trim(); // v1.2.39: 위키백과 문서 설명(prop=description) — 제목에 '영화/film'이 없어도 종류를 판정
  const base = normQ(stripParen(title));
  const full = normQ(title);
  let rel = 0;
  if (base === nq) rel = 100; else if (full.startsWith(nq) || base.startsWith(nq)) rel = full.startsWith(nq) || base.length <= nq.length + 6 ? 70 : 55;
  if (!rel || !nq) return null;
  const rule = WIKI_RULES[kind] || WIKI_RULES.movie;
  const titleHay = `${title} ${en}`;
  const hay = desc ? `${titleHay} ${desc}` : titleHay;
  const wantsTitle = rule.want.test(titleHay);
  const wants = wantsTitle || rule.want.test(hay);
  // 영화·드라마·공연: 종류가 확인되는 문서만(예: 영화 탭에서 '서울' → 서울특별시 같은 문서 제외)
  if (rule.strict && !wants) return null;
  // v1.2.39(클로드 사후 검수): 제목 자체가 다른 종류를 분명히 말하면(예: 공연 탭의 '오페라의 유령 (2004년 영화)') 설명이 뮤지컬을 언급해도 제외
  if (rule.strict && !wantsTitle && rule.avoid.test(titleHay)) return null;
  let sc = rel;
  if (wants) sc += 40;
  if (rule.avoid.test(hay)) sc -= 70;
  if (p._cover) sc += 5;
  return sc;
}
function wikiCandidate(p, lang, kind, q) {
  const title = stripParen(p.title) || p.title;
  const ym = String(p.title).match(/[(\[（]\s*((?:19|20)\d{2})\s*(?:년|film|영화|드라마|시리즈|뮤지컬|게임|애니메이션)?/);
  const id = String(p.pageid || '');
  // 위키백과 표지(비자유 포스터 포함)는 로컬 사본으로 만들지 않고 원격 URL 로만 표시한다
  return { source: 'wiki', source_id: `${lang}:${id}`, title, year: ym ? Number(ym[1]) : null, creator: '', genre: '', cover_url: p._cover, content_key: id ? `wiki:${lang}:${id}` : null, remote: true, _qid: p._qid || '' };
}
// 위키데이터 보강 — 공개일(P577/P580)·감독/제작사/저자(종류별)·장르(P136) 라벨. 실패하면 조용히 건너뛴다.
function wdTimeYear(sn) { const m = String((sn && sn.time) || '').match(/(19|20)\d{2}/); return m ? Number(m[0]) : null; }
function wdClaimValues(ent, pid) {
  const cl = (ent && ent.claims && ent.claims[pid]) || [];
  const out = [];
  for (const c of cl) {
    const dv = c && c.mainsnak && c.mainsnak.datavalue && c.mainsnak.datavalue.value;
    if (!dv) continue;
    if (typeof dv === 'object' && dv.id) out.push(dv.id);
    else if (dv.time) out.push({ time: dv.time, rank: c.rank || 'normal' });
  }
  return out;
}
async function wikidataEnrich(cands, signal) {
  const qids = [...new Set(cands.map(c => c._qid).filter(Boolean))].slice(0, 4);
  if (!qids.length) return;
  let ents = {};
  try {
    const d = await jfetch(`https://www.wikidata.org/w/api.php?action=wbgetentities&ids=${encodeURIComponent(qids.join('|'))}&props=claims&format=json&origin=*`, { signal });
    ents = (d && d.entities) || {};
  } catch (e) { return; }
  const needLabels = new Set();
  const parsed = {};
  for (const c of cands) {
    const qid = c._qid; if (!qid || !ents[qid]) continue;
    const ent = ents[qid];
    let year = null;
    for (const pid of ['P577', 'P580']) {
      const vals = wdClaimValues(ent, pid).filter(v => v && typeof v === 'object' && v.time).sort((a, b) => (a.rank === 'preferred' ? -1 : 0) - (b.rank === 'preferred' ? -1 : 0));
      for (const v of vals) { const y = wdTimeYear(v); if (y) { year = y; break; } }
      if (year) break;
    }
    let creatorQid = '';
    for (const pid of (WD_CREATOR_PIDS[c.kind] || [])) {
      const ids = wdClaimValues(ent, pid).filter(v => typeof v === 'string');
      if (ids.length) { creatorQid = ids[0]; break; }
    }
    const genreQids = wdClaimValues(ent, 'P136').filter(v => typeof v === 'string').slice(0, 2);
    parsed[qid] = { year, creatorQid, genreQids };
    if (creatorQid) needLabels.add(creatorQid);
    genreQids.forEach(g => needLabels.add(g));
  }
  let labels = {};
  if (needLabels.size) {
    try {
      const d = await jfetch(`https://www.wikidata.org/w/api.php?action=wbgetentities&ids=${encodeURIComponent([...needLabels].slice(0, 20).join('|'))}&props=labels&languages=ko|en&format=json&origin=*`, { signal });
      const le = (d && d.entities) || {};
      for (const k of Object.keys(le)) { const lb = le[k] && le[k].labels; labels[k] = (lb && ((lb.ko && lb.ko.value) || (lb.en && lb.en.value))) || ''; }
    } catch (e) { labels = {}; }
  }
  for (const c of cands) {
    const p = parsed[c._qid]; if (!p) continue;
    if (!c.year && p.year) c.year = p.year;
    if (!c.creator && p.creatorQid && labels[p.creatorQid]) c.creator = labels[p.creatorQid];
    if (!c.genre && p.genreQids.length) { const g = p.genreQids.map(q => labels[q]).filter(Boolean).slice(0, 2).join(', '); if (g) c.genre = g; }
    delete c._qid;
  }
}
async function wikiSearch(kind, q, cfg) {
  const signal = cfg.signal;
  const cands = [];
  // 1) 한국어 위키 검색
  let koPages = [];
  try {
    const d = await wikiApi('ko', { action: 'query', generator: 'search', gsrsearch: q, gsrlimit: '8', prop: 'pageimages|langlinks|pageprops|description', lllang: 'en', piprop: 'thumbnail', pithumbsize: '800', pilicense: 'any', format: 'json', origin: '*' }, signal);
    koPages = wikiPages(d);
    koPages.forEach(p => {
      const ll = (p.langlinks || []).find(l => l && l.lang === 'en');
      p._en = ll ? (ll['*'] || ll.title || '') : '';
      p._cover = p.thumbnail && p.thumbnail.source ? String(p.thumbnail.source).split('?')[0] : '';
      p._qid = (p.pageprops && p.pageprops.wikibase_item) || '';
      p._desc = p.description || ''; // v1.2.39: 문서 설명 — 종류 판정 근거
    });
  } catch (e) { koPages = []; }
  // 2) 영어 위키 검색(한국어 검색이 비었거나 영어 제목으로만 있을 때)
  let enPages = [];
  if (!koPages.length) {
    try {
      const d = await wikiApi('en', { action: 'query', generator: 'search', gsrsearch: q, gsrlimit: '8', prop: 'pageimages|pageprops|description', piprop: 'thumbnail', pithumbsize: '800', pilicense: 'any', format: 'json', origin: '*' }, signal);
      enPages = wikiPages(d).map(p => ({ pageid: p.pageid, title: p.title, index: p.index, _en: '', _cover: p.thumbnail && p.thumbnail.source ? String(p.thumbnail.source).split('?')[0] : '', _qid: (p.pageprops && p.pageprops.wikibase_item) || '', _desc: p.description || '' }));
    } catch (e) { enPages = []; }
  }
  const pool = [...koPages.map(p => ({ p, lang: 'ko' })), ...enPages.map(p => ({ p, lang: 'en' }))];
  let scored = pool.map(({ p, lang }) => ({ p, lang, sc: scoreWikiPage(p, kind, lang, q) })).filter(x => x.sc != null && x.sc >= 45).sort((a, b) => b.sc - a.sc || (a.p.index || 99) - (b.p.index || 99));
  // 3) 한국어 문서에 표지가 없으면 영어 문서 표지(비자유 포함)·위키데이터 ID 를 한 번에 조회
  const need = scored.filter(x => x.lang === 'ko' && (!x.p._cover || !x.p._qid || !x.p._desc) && x.p._en).slice(0, 5);
  // v1.2.39(제미나이 검수): 한국어 문서에 설명이 없어 1차 종류 판정에서 떨어진 문서도 영어 문서 설명으로 한 번 더 판정한다
  const recheck = koPages.filter(p => !p._desc && p._en && !scored.some(x => x.p === p) && normQ(stripParen(String(p.title || ''))) === normQ(q)).slice(0, 3);
  const askEn = [...need.map(x => x.p._en), ...recheck.map(p => p._en)].filter((v, i, a) => v && a.indexOf(v) === i).slice(0, 8);
  if (askEn.length) {
    const map = await wikiEnThumbMap(askEn, signal);
    for (const x of need) { const hit = map[x.p._en]; if (!hit) continue; if (hit.src) { x.p._cover = hit.src; x.sc += 5; } if (hit.qid) x.p._qid = hit.qid; if (hit.desc && !x.p._desc) x.p._descEn = hit.desc; }
    for (const p of recheck) { const hit = map[p._en]; if (!hit || !hit.desc) continue; p._descEn = hit.desc; const sc2 = scoreWikiPage(p, kind, 'ko', q); if (sc2 != null && sc2 >= 45) { if (hit.src && !p._cover) p._cover = hit.src; if (hit.qid) p._qid = hit.qid; scored.push({ p, lang: 'ko', sc: sc2 }); } }
  }
  scored.sort((a, b) => b.sc - a.sc || (a.p.index || 99) - (b.p.index || 99));
  for (const x of scored) {
    if (!x.p._cover) continue;
    cands.push(wikiCandidate(x.p, x.lang, kind, q));
    if (cands.length >= 5) break;
  }
  if (cands.length) await wikidataEnrich(cands.map(c => Object.assign(c, { kind })), signal).catch(() => {});
  return cands.map(c => { delete c.kind; delete c._qid; return c; });
}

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
// 제목 → 후보 목록. 실패(키 없음·오프라인·CORS·한도)는 모두 조용히 무시한다.
//  · 설정 키/Worker 가 있으면 (표지가 있는) 결과를 먼저 쓰고, 없거나 표지가 없으면 무료 공개 API 로 보충한다.
//  · opts.signal 로 진행 중인 검색을 취소할 수 있다.
export async function searchMeta(kind, q, st, opts = {}) {
  const query = String(q || '').trim();
  const cfg = Object.assign(metaCfg(st), { signal: opts.signal });
  const configured = metaConfigured(st, kind);
  if (!query) return { results: [], configured };
  const entries = opts.entries || [];
  const out = localCandidates(entries, kind, query);
  const seen = new Set(out.map(c => c.content_key || (c.source + ':' + c.source_id)).filter(Boolean));
  // 제목 중복 기준은 제목+연도 — 같은 제목의 리메이크(예: 듄 1984·2021)는 둘 다 남긴다 · 표지 없는 내 기록 후보는 중복으로 치지 않는다
  const tkey = (c) => normQ(c.title) + '|' + (c.year || '');
  const seenT = new Set(out.filter(hasCover).map(tkey).filter(k => k !== '|'));
  const push = (list, dedupeTitle) => { let n = 0; for (const c of (list || [])) { const k = c.content_key || (c.source + ':' + c.source_id); if (!k || seen.has(k)) continue; const tk = tkey(c); if (dedupeTitle && normQ(c.title) && seenT.has(tk)) continue; seen.add(k); if (hasCover(c) && normQ(c.title)) seenT.add(tk); out.push(c); n++; } return n; }; // v1.2.39(클로드 사후 검수): 표지 있는 후보만 제목 중복 기준에 등록 — 포스터 없는 TMDB 결과가 위키 후보를 막지 않게
  const safe = async (fn) => { try { return await fn(); } catch (e) { return []; } };
  // 1) 설정 소스(정확도 우선) — 표지가 있는 결과만 '설정 결과 있음'으로 친다
  let paid = 0;
  const pushPaid = (list) => { const arr = list || []; const covered = arr.filter(hasCover).length; push(arr, false); if (covered) paid += covered; };
  if (kind === 'game') { if (cfg.worker) pushPaid(await safe(() => adapters.steam(query, cfg))); }
  else if (kind === 'movie' || kind === 'drama' || kind === 'anime') { if (cfg.tmdb) pushPaid(await safe(() => adapters.tmdb(query, cfg, kind))); }
  else if (kind === 'book') { if (cfg.kakao) pushPaid(await safe(() => adapters.kakao(query, cfg))); }
  else if (kind === 'show') { if (cfg.worker) pushPaid(await safe(() => adapters.kopis(query, cfg))); }
  // 2) 무료 공개 API (설정 결과에 표지가 없을 때만)
  if (!paid) {
    if (kind === 'anime') {
      let n = push(await safe(() => adapters.anilist(query, cfg)), true);
      if (!n) push(await safe(() => wikiSearch('anime', query, cfg)), true);
    } else if (kind === 'movie') {
      push(await safe(() => wikiSearch('movie', query, cfg)), true);
    } else if (kind === 'drama') {
      const [tv, wk] = await Promise.all([safe(() => adapters.tvmaze(query, cfg)), safe(() => wikiSearch('drama', query, cfg))]);
      push(tv.slice(0, 4), true); push(wk.slice(0, tv.length ? 4 : 5), true);
    } else if (kind === 'game') {
      const [wk, it] = await Promise.all([safe(() => wikiSearch('game', query, cfg)), safe(() => adapters.itunesGame(query, cfg))]);
      push(wk, true); push(it, true);
    } else if (kind === 'book') {
      let n = push(await safe(() => adapters.openlibrary(query, cfg)), true);
      if (n < 2) n += push(await safe(() => adapters.gbooks(query, cfg)), true);
      if (!n) push(await safe(() => wikiSearch('book', query, cfg)), true);
    } else if (kind === 'show') {
      push(await safe(() => wikiSearch('show', query, cfg)), true);
    } else {
      push(await safe(() => wikiSearch('movie', query, cfg)), true);
    }
  }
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
// 표지 후보 URL → 600px WebP 사본(Steam·카카오·KOPIS·TVMaze·Open Library·iTunes 등 TMDB 이외 출처용). TMDB 는 약관상 복사하지 않는다(records.js 가 원격 URL 로 붙임). 실패하면 null → 원격 URL·수동 업로드로 폴백.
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
