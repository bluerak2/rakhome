// 락홈 v1.2.27 — 「기록장」 에디토리얼 문화 달력 + 폴더블 책 펼침 읽기 뷰
//  · v1.2.26: 문화|일기 세그먼트 · 카테고리 5종 · 상태 4칩 · 작성자 필터 · content_key 작품 1+리뷰 N · 10초 기록 · 사진 자산(IndexedDB/Storage) · 30일 유예 · schema_version 2 가드
//  · v1.2.27: 기록장 안 「목록 | 달력」 토글 — 격자선 없는 에디토리얼 문화 달력(기간 리본 게임·책·드라마 · 하루 포스터 영화·공연·뮤지컬 · 마루부리 월 제목 · 작성자 필터 연동 · 월 요약 · 선택한 날 카드)
//  · v1.2.27: 넓은 화면(≥700px · 갤럭시 폴드 내부 디스플레이)에서 리뷰·일기 상세를 종이책 2쪽 스프레드로 — 왼쪽 표지·작품 메타·스크린샷 / 오른쪽 아이보리 종이 + 제목 마루부리 + 본문 오뮤 다예쁨체 + 책등 그림자 + 쪽 번호
//  · v1.2.29: 새 일기는 🔒 나만 보기(private)가 기본 공개 범위(2026-12-31 사용자 지시 · 기존 일기는 저장된 공개 범위 유지 · 문화 리뷰 기본은 부부 공개 그대로) · 나만 보기 사진 메타(culture_private.assets) 저장 실패 롤백 보완
import {
  esc, uid, todayKST, nowKST, textOrNull, memberName, dateInputHTML, timeInputHTML, currentMonthKST,
  isLikelyImageFile, processRecordPhoto, photoErrorMessage, photoErrorShort,
} from './util.js';
import { openSheet, closeSheet, toast, confirmSheet, resetSheetHistory } from './ui.js';
import { putAsset, getAsset, resolveAsset, deleteAssetBlob, tryUploadAsset, tryRemoveUploadedAsset, markAssetsDeleted } from './media-store.js';
import { openLightbox } from './lightbox.js';
import { searchMeta, candidateToMeta, fetchCoverDraft, META_SOURCE_LABEL } from './meta-fetch.js';

export const REC_KINDS = [['game', '게임'], ['movie', '영화'], ['drama', '드라마'], ['book', '책'], ['show', '공연·뮤지컬']];
export const REC_KIND_LABEL = { game: '게임', movie: '영화', drama: '드라마', book: '책', show: '공연·뮤지컬' };
export const REC_STATUS = [['done', '완료'], ['doing', '하는 중'], ['paused', '보류'], ['wish', '위시']];
export const REC_STATUS_LABEL = { done: '완료', doing: '하는 중', paused: '보류', wish: '위시' };
export const REC_STATUS_TONE = { done: 'ok', doing: 'accent', paused: 'muted', wish: 'muted' };
export const REC_TAGS = ['액션/RPG', '힐링', '스릴러/추리', '로맨스', 'SF/판타지', '드라마/일상', '다큐/교양', '자기계발', '코미디'];
export const REC_SHOT_MAX = 6;
export const REC_KIND_TONE = { game: '#8A6A2E', book: '#56705A', drama: '#7A3B45', movie: '#8A4B3A', show: '#6A4C8A' }; // v1.2.27 문화 달력 리본 기본색(포스터 대표색 meta.tone 이 있으면 그걸 우선)
export const REC_CAL_WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토'];
const PERIOD_KINDS = new Set(['game', 'drama', 'book']); // 기간형(시작~종료) · 나머지(영화·공연)는 본 날짜 하나

function store() { return window.__rakhome.store; }
function fmtRating(r) { return Number(r).toFixed(1); }
function dotDate(s) { return /^\d{4}-\d{2}-\d{2}/.test(String(s || '')) ? String(s).slice(0, 10).replace(/-/g, '.') : ''; }
export function recNormTitle(t) { return String(t || '').toLowerCase().replace(/[\s·・.\-_:'"!?()[\]{}]/g, ''); }
export function recManualKey(kind, title, year) {
  const n = recNormTitle(title);
  return n ? `manual:${kind}:${n}${year ? ':' + year : ''}` : null;
}
// ── v1.2.29 원격 표지 URL(cover.url · cover.thumb_url) ───────────────
//  · 외부 이미지 URL 은 https:// 만 허용(그 외 스킴·따옴표·공백·꺾쇠 제외) · 렌더링 img 에 referrerpolicy="no-referrer" · 실패 시 카테고리 색 박스 fallback
//  · 로컬 업로드 표지 { asset, thumb } 가 있으면 그걸 우선한다(원격은 url/thumb_url 만 있는 항목용)
export function recHttpsUrl(u) {
  const s = typeof u === 'string' ? u.trim() : '';
  return /^https:\/\/[^\s"'<>]+$/i.test(s) ? s : '';
}
export function recCoverOf(cover) {
  return !!(cover && typeof cover === 'object' && (cover.asset || cover.thumb || recHttpsUrl(cover.url) || recHttpsUrl(cover.thumb_url)));
}
// 목록 카드·달력 포스터용 작은 표지 (원격 thumb_url → url → 로컬 thumb)
export function recCoverThumb(cover) {
  if (!cover || typeof cover !== 'object') return '';
  if (cover.thumb) return cover.thumb;
  const t = recHttpsUrl(cover.thumb_url);
  if (t) return t;
  return recHttpsUrl(cover.url);
}
// 상세 히어로·책 표지·라이트박스용 큰 표지 (원격 url → 로컬 thumb)
export function recCoverFull(cover) {
  if (!cover || typeof cover !== 'object') return '';
  const u = recHttpsUrl(cover.url);
  if (u) return u;
  return cover.thumb || '';
}
// 원격 표지 img 공통 속성 — 지연 로드 + 리퍼러 차단
export function recImgAttrs(extra = '') {
  return `loading="lazy" decoding="async" referrerpolicy="no-referrer" data-rec-img${extra ? ' ' + extra : ''}`;
}
function recKindShort(e) {
  if (!e) return '';
  if (e.kind === 'show') return e.subtype || '공연·뮤지컬';
  return REC_KIND_LABEL[e.kind] || '기록';
}
export function recEntryDateText(e) {
  if (!e) return '';
  if (PERIOD_KINDS.has(e.kind)) {
    const a = dotDate(e.started_at), b = dotDate(e.finished_at);
    if (a && b) return `${a} ~ ${b}`;
    if (a) return `${a} ~`;
    if (b) return `~ ${b}`;
    return '';
  }
  const d = dotDate(e.watched_at);
  return d ? [d, e.watched_time].filter(Boolean).join(' ') : '';
}
function authorName(st, author) { return memberName(st.profile, author === 'wife' ? 'wife' : 'me'); }
// v1.2.28: 「나만 보기」 비공개 기록은 동기화 문서(culture_entries/culture_diary)에 넣지 않고 기기 로컬 culture_private 에 둔다
export function privBag(st) {
  if (!st) return { entries: [], diary: [], assets: [] };
  if (!st.culture_private || typeof st.culture_private !== 'object') st.culture_private = { entries: [], diary: [], assets: [] };
  const b = st.culture_private;
  if (!Array.isArray(b.entries)) b.entries = [];
  if (!Array.isArray(b.diary)) b.diary = [];
  if (!Array.isArray(b.assets)) b.assets = [];
  return b;
}
export function readEntries(st) { return [...((st && st.culture_entries) || []), ...privBag(st).entries]; }
export function readDiary(st) { return [...((st && st.culture_diary) || []), ...privBag(st).diary]; }
export function recVisOf(e) { return e && e.visibility === 'private' ? 'private' : 'shared'; }
// v1.2.29 (클로드 검수 반영) ── 「나만 보기」로 옮긴 ID 표시(id→1 맵) — 공유 문서에 ID만 남겨 상대 기기 병합으로 되살아나지 않게 한다
export function privIds(st, kind) {
  if (!st) return {};
  if (!st.culture_private_ids || typeof st.culture_private_ids !== 'object') st.culture_private_ids = { entries: {}, diary: {} };
  const m = st.culture_private_ids;
  if (!m.entries || typeof m.entries !== 'object' || Array.isArray(m.entries)) m.entries = {};
  if (!m.diary || typeof m.diary !== 'object' || Array.isArray(m.diary)) m.diary = {};
  return kind === 'diary' ? m.diary : m.entries;
}
// v1.2.29 ── 이 기기 사용자의 작성자 슬롯('me' | 'wife'). 설정 › 기록장 이 기기 사용자에서 직접 고른 값만 쓴다(자동 추정 없음 · 고르기 전에는 나만 보기 불가)
export function recSelfAuthor(st) {
  const v = st && st.settings && st.settings.records_self;
  return (v === 'me' || v === 'wife') ? v : null;
}
// 「나만 보기」 허용: 이 기기 사용자 이름으로 남긴 기록만. 기존에 이미 비공개였던 기록(같은 작성자)은 그대로 유지 허용
export function recCanPrivate(st, author, existing) {
  const self = recSelfAuthor(st);
  if (self && author === self) return true;
  if (existing && existing.visibility === 'private' && existing.author === author) return true;
  return false;
}
function moveEntryAssets(st, entryId, toPrivate) {
  // 공개↔비공개 전환 시 그 기록의 사진 메타(culture_assets ↔ culture_private.assets)를 함께 옮긴다(v1.2.29)
  const shA = st.culture_assets || (st.culture_assets = []);
  const pvA = privBag(st).assets;
  const src = toPrivate ? shA : pvA, dst = toPrivate ? pvA : shA;
  const moved = [];
  for (let i = src.length - 1; i >= 0; i--) if (src[i] && src[i].entry_id === entryId) moved.push(src.splice(i, 1)[0]);
  for (const a of moved) dst.push(a);
  return moved;
}
function authorRank(e) { return e.author === 'wife' ? 1 : 0; }

// ── v1.2.27 문화 달력 계산(순수 함수 — 테스트에서 직접 검증) ───────────────
function calDateOf(s) { return /^\d{4}-\d{2}-\d{2}/.test(String(s || '')) ? String(s).slice(0, 10) : null; }
function calDayNum(ds) { return Math.round(Date.parse(ds + 'T00:00:00Z') / 86400000); }
// 항목이 달력에서 차지하는 날짜 범위 — 기간형은 started_at~finished_at(진행 중이면 오늘까지), 하루형은 watched_at. 상태 wish는 달력에 그리지 않는다
export function recEntrySpan(e, today) {
  if (!e || e.status === 'wish') return null;
  if (PERIOD_KINDS.has(e.kind)) {
    let s = calDateOf(e.started_at) || calDateOf(e.finished_at);
    let f = calDateOf(e.finished_at) || calDateOf(e.started_at);
    if (!s || !f) return null;
    if (!calDateOf(e.finished_at) && (e.status === 'doing' || e.status === 'paused')) f = (today && today > s) ? today : s;
    if (f < s) { const t = s; s = f; f = t; }
    return { start: s, end: f, day: false };
  }
  const w = calDateOf(e.watched_at);
  return w ? { start: w, end: w, day: true } : null;
}
// 한 달치 주(週) 목록 · 리본(최대 2줄 · 넘치면 overflow +N) · 하루 포스터 · 월 요약
export function buildCultureCalendar(entries, month, opts = {}) {
  const today = opts.today || todayKST();
  const author = opts.author || 'all';
  const mm0 = /^(\d{4})-(\d{2})$/.exec(String(month || ''));
  const yy = mm0 ? Number(mm0[1]) : Number(today.slice(0, 4));
  const mm = mm0 ? Number(mm0[2]) : Number(today.slice(5, 7));
  const monthStart = `${yy}-${String(mm).padStart(2, '0')}-01`;
  const lastDayN = new Date(Date.UTC(yy, mm, 0)).getUTCDate();
  const monthEnd = `${yy}-${String(mm).padStart(2, '0')}-${String(lastDayN).padStart(2, '0')}`;
  const startWeekday = new Date(Date.UTC(yy, mm - 1, 1)).getUTCDay();
  const weeksCount = Math.ceil((startWeekday + lastDayN) / 7);
  const list = (entries || []).filter(e => e && (author === 'all' || e.author === author));
  const keyOf = (e) => e.content_key ? 'ck:' + e.content_key : 'id:' + e.id;
  // 같은 작품(content_key)의 기간 리본은 "겹치거나 하루 차이로 이어질 때만" 합친다 — 부부가 같은 게임을 기록해도 리본 1줄 + 작성자 점 2개.
  //  (클로드 v1.2.27 확인 반영: 3월·12월처럼 사이가 빈 재관람 기록을 min~max로 합치면 그 사이 달 전체에 리본이 생기므로 구간별로 나눈다)
  const timedMap = new Map();
  const posterMap = new Map(); // date → Map(key → { key, title, kind, cover, authors:Set, entries:[] })
  for (const e of list) {
    const sp = recEntrySpan(e, today);
    if (!sp) continue;
    const k = keyOf(e);
    if (sp.day) {
      if (sp.start >= monthStart && sp.start <= monthEnd) {
        if (!posterMap.has(sp.start)) posterMap.set(sp.start, new Map());
        const dm = posterMap.get(sp.start);
        if (!dm.has(k)) dm.set(k, { key: k, title: e.title || '', kind: e.kind || 'movie', cover: e.cover || null, authors: new Set(), entries: [] });
        const it = dm.get(k); it.entries.push(e); it.authors.add(e.author === 'wife' ? 'wife' : 'me');
        if (!it.cover && e.cover) it.cover = e.cover;
      }
    } else {
      if (!timedMap.has(k)) timedMap.set(k, []);
      timedMap.get(k).push({ e, sp });
    }
  }
  const timed = [];
  for (const [key, items] of timedMap) {
    items.sort((a, b) => a.sp.start.localeCompare(b.sp.start));
    let cur = null;
    for (const { e, sp } of items) {
      const au = e.author === 'wife' ? 'wife' : 'me';
      if (cur && calDayNum(sp.start) <= calDayNum(cur.sp.end) + 1) {
        if (sp.end > cur.sp.end) cur.sp.end = sp.end;
        if (!cur.authors.includes(au)) cur.authors.push(au);
        cur.priv = cur.priv && e.visibility === 'private';
      } else {
        cur = { e, key, title: e.title || '', tone: ribbonColor(e), authors: [au], priv: e.visibility === 'private', date: sp.start, sp: { start: sp.start, end: sp.end } };
        timed.push(cur);
      }
    }
  }
  const weeks = [];
  const monthDaySet = new Set();
  for (let w = 0; w < weeksCount; w++) {
    const wStartNum = calDayNum(monthStart) - startWeekday + w * 7;
    const days = [];
    for (let c = 0; c < 7; c++) {
      const n = wStartNum + c;
      const ds = new Date(n * 86400000).toISOString().slice(0, 10);
      const inMonth = ds >= monthStart && ds <= monthEnd;
      const posters = inMonth && posterMap.has(ds) ? [...posterMap.get(ds).values()] : [];
      days.push({ date: ds, n: Number(ds.slice(8, 10)), inMonth, isToday: ds === today, posters });
    }
    const wStart = days[0].date, wEnd = days[6].date;
    const wStartNum2 = calDayNum(wStart);
    const segs = [];
    for (const it of timed) {
      if (it.sp.end < monthStart || it.sp.start > monthEnd) continue; // 이 달과 겹치지 않는 항목(다른 달)은 그리지 않는다
      const s = it.sp.start < monthStart ? monthStart : it.sp.start;
      const f = it.sp.end > monthEnd ? monthEnd : it.sp.end;
      if (f < wStart || s > wEnd) continue;
      const lo = s > wStart ? s : wStart, hi = f < wEnd ? f : wEnd;
      segs.push({ e: it.e, key: it.key, title: it.title, tone: it.tone, authors: it.authors, priv: it.priv, col0: calDayNum(lo) - wStartNum2, col1: calDayNum(hi) - wStartNum2, clipL: it.sp.start < wStart, clipR: it.sp.end > wEnd, day: false });
    }
    // 하루형(영화·공연·뮤지컬)은 포스터로, 기간형은 리본으로 — 같은 작품은 이미 하나로 합쳐졌다
    segs.sort((a, b) => (b.col1 - b.col0) - (a.col1 - a.col0) || a.col0 - b.col0 || String(a.title || '').localeCompare(String(b.title || '')));
    const occupied = [new Set(), new Set()];
    const ribbons = [];
    let overflow = 0;
    for (const sg of segs) {
      let lane = -1;
      for (let l = 0; l < 2; l++) {
        let free = true;
        for (let c = sg.col0; c <= sg.col1; c++) if (occupied[l].has(c)) { free = false; break; }
        if (free) { lane = l; break; }
      }
      if (lane < 0) { overflow++; continue; }
      for (let c = sg.col0; c <= sg.col1; c++) occupied[lane].add(c);
      ribbons.push({ ...sg, lane });
      for (let c = sg.col0; c <= sg.col1; c++) monthDaySet.add(calDayNum(wStart) + c);
    }
    const laneCount = occupied.filter(s => s.size).length;
    weeks.push({ days, ribbons, lanes: Math.min(2, laneCount), overflow });
  }
  // 월 요약 — 그 달에 걸친 항목(기간형은 달과 겹치면, 하루형은 그 달 안에 본 것)
  const monthEntries = list.filter(e => { const sp = recEntrySpan(e, today); if (!sp) return false; return sp.start <= monthEnd && sp.end >= monthStart; });
  const rated = monthEntries.filter(e => Number(e.rating) >= 0.5);
  const avg = rated.length ? Number((rated.reduce((a, e) => a + Number(e.rating), 0) / rated.length).toFixed(1)) : null;
  // "편"은 리뷰 수가 아니라 작품 수(목록처럼 content_key로 묶은 groupEntries 기준) · 완료는 리뷰 중 하나라도 done인 작품
  const groups = groupEntries(monthEntries);
  const together = groups.filter(g => g.authors.size >= 2).length;
  const stats = {
    total: groups.length,                                   // 작품 수
    reviews: monthEntries.length,                          // 리뷰 수(참고)
    done: groups.filter(g => g.entries.some(e => e.status === 'done')).length,
    doing: groups.filter(g => g.entries.some(e => e.status === 'doing')).length,
    avg,
    me: groups.filter(g => g.authors.has('me')).length,
    wife: groups.filter(g => g.authors.has('wife')).length,
    together,
    priv: groups.filter(g => g.entries.some(e => e.visibility === 'private')).length,
  };
  return { month: `${yy}-${String(mm).padStart(2, '0')}`, year: yy, monthNum: mm, monthStart, monthEnd, weeks, stats, today, monthEntries };
}
export function calShiftMonth(month, delta) {
  const [y, m] = String(month || currentMonthKST()).split('-').map(Number);
  const d = new Date(Date.UTC(y, m - 1 + delta, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}
// 넓은 화면(폴드 펼침 ≥700px)에서만 책 펼침 읽기 뷰
export function isWideBook() {
  try { return !!(window.matchMedia && window.matchMedia('(min-width: 700px)').matches); } catch (e) { return false; }
}

// content_key(없으면 자기 id) 기준으로 작품 1 + 리뷰 N 묶음
export function groupEntries(entries) {
  const map = new Map();
  for (const e of (entries || [])) {
    if (!e) continue;
    const k = e.content_key ? 'ck:' + e.content_key : 'id:' + e.id;
    if (!map.has(k)) map.set(k, { key: k, entries: [] });
    map.get(k).entries.push(e);
  }
  const out = [...map.values()];
  for (const g of out) {
    g.entries.sort((a, b) => authorRank(a) - authorRank(b) || String(b.updated_at || b.created_at || '').localeCompare(String(a.updated_at || a.created_at || '')));
    g.latest = g.entries.slice().sort((a, b) => String(b.updated_at || b.created_at || '').localeCompare(String(a.updated_at || a.created_at || '')))[0];
    g.authors = new Set(g.entries.map(e => e.author === 'wife' ? 'wife' : 'me'));
    g.updated = g.entries.reduce((m, e) => { const u = String(e.updated_at || e.created_at || ''); return u > m ? u : m; }, '');
  }
  return out.sort((a, b) => b.updated.localeCompare(a.updated));
}
function findGroup(st, key) {
  const entries = readEntries(st);
  if (!key) return null;
  if (key.startsWith('ck:')) {
    const ck = key.slice(3);
    const list = entries.filter(e => e.content_key === ck);
    return list.length ? groupEntries(list)[0] : null;
  }
  if (key.startsWith('id:')) {
    const e = entries.find(x => x.id === key.slice(3));
    if (!e) return null;
    return e.content_key ? groupEntries(entries.filter(x => x.content_key === e.content_key))[0] : groupEntries([e])[0];
  }
  return null;
}

// ── 화면 상태 ───────────────────────────────
//  v1.2.30: 「기록」 탭(전체 화면)이 기본 진입 — 같은 기록장 UI 를 탭 뿌리([data-rec-root])에 그린다.
//  openRecordsSheet(ctx) 는 ctx.switchTab('records') 로 탭을 열고, switchTab 이 없는 환경(레거시)에서만 시트로 연다.
const ui = { seg: 'culture', kind: 'all', author: 'all', status: 'all', mode: 'list', view: 'list', detailKey: null, diaryId: null, calMonth: null, calDay: null, q: '', _focusSearch: false };
let activeRoot = null;      // 지금 기록장 UI 가 그려진 뿌리(탭 루트 또는 시트)
let activeIsTab = false;
let activeCtx = null;
let mqWide = null;
let mqWideHandler = null;
let mqPc = null;
let mqPcHandler = null;
let recordsShortcutInstalled = false;

function ensureUiDefaults() {
  if (!ui.calMonth) ui.calMonth = currentMonthKST();
  if (!ui.calDay) ui.calDay = todayKST();
  if (typeof ui.q !== 'string') ui.q = '';
}
export function resetRecordsUi() {
  ui.mode = 'list'; ui.seg = 'culture'; ui.kind = 'all'; ui.author = 'all'; ui.status = 'all'; ui.detailKey = null; ui.diaryId = null;
  ui.view = 'list'; ui.calMonth = currentMonthKST(); ui.calDay = todayKST(); ui.q = ''; ui._focusSearch = false;
}
// 데스크톱(≥1024px) 3단 레이아웃 — 좌측 사이드바 · 목록 · 책 펼침/상세
export function isPcWide() {
  try { return !!(window.matchMedia && window.matchMedia('(min-width: 1024px)').matches); } catch (e) { return false; }
}
function recBodyEl(root) { return root ? (root.querySelector('.sheet-body') || root) : null; }
function repaint() { try { if (activeRoot && activeRoot.isConnected) paint(activeRoot); } catch (e) { console.error('[rakhome] records repaint', e); } }

// ── 검색(제목·후기·태그·메타) ───────────────────
function recQNorm(v) { return String(v || '').toLowerCase().replace(/\s+/g, ' ').trim(); }
function entryMatchesQ(e, q) {
  if (!q) return true;
  const m = e.meta || {};
  const hay = [e.title, e.review, e.progress_note, e.venue, m.creator, m.genre, m.year, ...(e.tags || [])].filter(Boolean).join(' ');
  return recQNorm(hay).includes(q);
}
function diaryMatchesQ(d, q) {
  if (!q) return true;
  return recQNorm([d.title, d.body, d.date].filter(Boolean).join(' ')).includes(q);
}

// ── 이벤트 연결(탭 루트·시트 공용) ─────────────
function bindRecordsRoot(root) {
  root.addEventListener('click', onRecordsClick);
  root.addEventListener('change', onRecordsChange);
  root.addEventListener('input', onRecordsInput);
  // v1.2.29: 원격 표지(img)가 실패하면 깨진 이미지 아이콘 대신 카테고리 색 박스로 fallback
  root.addEventListener('error', onRecordsImgError, true);
  root.addEventListener('compositionend', (e) => { if (e.target && e.target.id === 'rec-search') { ui.q = e.target.value || ''; updateSearchResults(); } });
}
function ensureMediaListeners() {
  try {
    if (!mqWide && window.matchMedia) {
      // v1.2.27: 폴드 접기↔펼치기(≥700px 경계) · v1.2.30: ≥1024px PC 3단 — 경계가 바뀌면 다시 그린다
      mqWide = window.matchMedia('(min-width: 700px)');
      mqWideHandler = () => repaint();
      if (mqWide.addEventListener) mqWide.addEventListener('change', mqWideHandler);
      else if (mqWide.addListener) mqWide.addListener(mqWideHandler);
      mqPc = window.matchMedia('(min-width: 1024px)');
      mqPcHandler = () => repaint();
      if (mqPc.addEventListener) mqPc.addEventListener('change', mqPcHandler);
      else if (mqPc.addListener) mqPc.addListener(mqPcHandler);
    }
  } catch (e) {}
}

// ── 「기록」 탭 모듈 계약(app.js) ──
//  render(state, ctx) : #view 안에 들어갈 껍데기(헤더 + 본문 자리) — app.js 가 innerHTML 로 넣는다
//  afterRender(view, ctx) : DOM 이 붙은 뒤 paint() 로 내용을 그리고 이벤트를 연결한다
//  onEnter(ctx) : 탭에 처음 들어올 때 한 번 — 내 🔒 나만 보기 기록 pull
export function render(state, ctx) {
  activeCtx = ctx || activeCtx;
  ensureUiDefaults();
  return `<div class="rec-tab-root" id="records-sheet" data-rec-root>
    <div class="rec-tab-head">
      <h1 class="sheet-title rec-tab-title">기록장</h1>
      <button type="button" class="btn primary sq rec-add-top" data-rec-add="1" aria-label="새 기록">+ 기록</button>
    </div>
    <div class="sheet-body rec-tab-body" data-rec-body></div>
  </div>`;
}
export function afterRender(view, ctx) {
  activeCtx = ctx || activeCtx;
  const root = view && view.querySelector ? view.querySelector('[data-rec-root]') : null;
  if (!root) return;
  activeRoot = root; activeIsTab = true;
  ensureMediaListeners();
  bindRecordsRoot(root);
  paint(root);
}
let keepUiOnEnter = false; // 방금 저장해서 상세로 들어가는 경우 — 탭 진입 초기화를 건너뛴다
export function onEnter(ctx) {
  activeCtx = ctx || activeCtx;
  if (keepUiOnEnter) keepUiOnEnter = false;
  else resetRecordsUi();      // 탭에 새로 들어오면 기록장 첫 화면(문화 목록)으로 — 예전 「기록장」 시트를 새로 열던 동작과 같다
  repaint();
  pullPrivateRecords();
}
// 저장 후 상세로: 기록 탭에 있으면 바로 repaint, 다른 탭이면 기록 탭으로 옮기며 방금 저장한 상세를 유지한다
function showSavedDetailOnTab() {
  const onRecTab = !!(window.__rakhome && window.__rakhome.tab === 'records');
  if (activeIsTab && onRecTab) { repaint(); return; }
  if (activeCtx && typeof activeCtx.switchTab === 'function') { keepUiOnEnter = true; activeCtx.switchTab('records'); repaint(); return; }
  repaint();
}
export function resetTransient() { resetRecordsUi(); } // 기록 탭을 떠나거나 같은 탭을 다시 누르면 첫 화면으로
function pullPrivateRecords() {
  // v1.2.28: 연결된 본인 계정의 '나만 보기' 비공개 기록을 조용히 내려받는다(테이블 없으면 0 · 무영향)
  // v1.2.29: await 동안 동기화 적용(store.replace)으로 상태 객체가 바뀌어도 최신 상태에 병합하도록 getter 를 넘긴다
  import('./private-sync.js').then(m => m.pullPrivate(() => store().state, () => { try { store().save('private-pull'); repaint(); } catch (e) {} })).catch(() => {});
}

export function openRecordsSheet(ctx, opts = {}) {
  activeCtx = ctx || null;
  if (!opts.keepView) resetRecordsUi();
  ensureUiDefaults();
  // v1.2.30: 기록장은 시트가 아니라 전체 화면 「기록」 탭이다
  if (ctx && typeof ctx.switchTab === 'function') { ctx.switchTab('records'); return null; }
  // 폴백(switchTab 이 없는 환경): 예전처럼 시트로 연다
  resetSheetHistory();
  return openSheet({
    title: '기록장', html: '', wide: true, id: 'records-sheet',
    onMount(sheet) {
      activeRoot = sheet; activeIsTab = false;
      const head = sheet.querySelector('.sheet-head');
      if (head && !head.querySelector('[data-rec-add]')) {
        const b = document.createElement('button');
        b.type = 'button'; b.className = 'btn primary sq rec-add-top'; b.dataset.recAdd = '1'; b.textContent = '+ 기록';
        head.appendChild(b);
      }
      ensureMediaListeners();
      bindRecordsRoot(sheet);
      pullPrivateRecords();
      paint(sheet);
    },
  });
}

function reopenAfterDelete() {
  if (activeIsTab && activeRoot && activeRoot.isConnected) { paint(activeRoot); return; }
  resetSheetHistory();
  if (activeCtx && typeof activeCtx.switchTab === 'function') { activeCtx.switchTab('records'); return; }
  openRecordsSheet(activeCtx, { keepView: true });
}

// v1.2.29: 표지·포스터 img 로드 실패 → 컨테이너에 fallback 클래스(rec-cover-empty · rec-img-fail)
function onRecordsImgError(ev) {
  const img = ev.target;
  if (!img || img.tagName !== 'IMG' || !img.hasAttribute || !img.hasAttribute('data-rec-img')) return;
  const box = img.closest ? img.closest('[data-rec-fb]') : null;
  if (!box) return;
  if (box.classList.contains('rec-hero') || box.classList.contains('rec-book-cover')) box.classList.add('rec-img-fail');
  else box.classList.add('rec-cover-empty');
}

function paint(root) {
  if (!root || !root.isConnected) return;
  const body = recBodyEl(root);
  if (!body) return;
  const st = store().state;
  ensureUiDefaults();
  const pc = activeIsTab && isPcWide();
  body.classList.toggle('rec-pc-on', pc);
  if (pc) { body.innerHTML = pcHTML(st); restoreSearchFocus(root); return; }
  if (ui.mode === 'detail' && ui.detailKey) { body.innerHTML = detailHTML(st); afterDetailPaint(root); return; }
  if (ui.mode === 'diary' && ui.diaryId) { body.innerHTML = diaryDetailHTML(st); return; }
  if (ui.seg === 'diary') { body.innerHTML = diaryListHTML(st); restoreSearchFocus(root); return; }
  if (ui.view === 'calendar') { body.innerHTML = calendarHTML(st); restoreSearchFocus(root); return; }
  body.innerHTML = listHTML(st);
  restoreSearchFocus(root);
}
// 검색 입력 중에는 다시 그린 뒤에도 포커스·커서를 검색창 끝에 둔다
function restoreSearchFocus(root) {
  if (!ui._focusSearch) return;
  ui._focusSearch = false;
  try {
    const inp = root.querySelector('#rec-search');
    if (inp) { inp.focus(); const n = inp.value.length; if (inp.setSelectionRange) inp.setSelectionRange(n, n); }
  } catch (e) {}
}

function afterDetailPaint(root) {
  const img = root.querySelector('[data-rec-hero-img]');
  const aid = img && img.dataset.asset;
  if (img && aid) {
    resolveAsset(store().state, aid).then(full => { if (full && img.isConnected) img.src = full; }).catch(() => {});
  }
}

// ── 공통 조각 ───────────────────────────────
function segHTML() {
  return `<div class="seg rec-seg" role="tablist" aria-label="문화/일기">
    <button type="button" role="tab" aria-selected="${ui.seg === 'culture' ? 'true' : 'false'}" class="${ui.seg === 'culture' ? 'active' : ''}" data-rec-seg="culture">문화</button>
    <button type="button" role="tab" aria-selected="${ui.seg === 'diary' ? 'true' : 'false'}" class="${ui.seg === 'diary' ? 'active' : ''}" data-rec-seg="diary">일기</button>
  </div>`;
}
function authorSegHTML(st) {
  return `<div class="seg rec-authors" role="group" aria-label="작성자 필터">${[['all', '전체'], ['me', authorName(st, 'me')], ['wife', authorName(st, 'wife')]].map(([k, l]) =>
    `<button type="button" class="${ui.author === k ? 'active' : ''}" aria-pressed="${ui.author === k ? 'true' : 'false'}" data-rec-author="${k}">${k === 'all' ? '전체' : `<i class="rec-audot ${k}" aria-hidden="true"></i>${esc(l)}`}</button>`).join('')}</div>`;
}

function viewSegHTML() {
  return `<div class="seg rec-viewseg" role="group" aria-label="보기 방식">
    <button type="button" class="${ui.view !== 'calendar' ? 'active' : ''}" aria-pressed="${ui.view !== 'calendar' ? 'true' : 'false'}" data-rec-view="list">목록</button>
    <button type="button" class="${ui.view === 'calendar' ? 'active' : ''}" aria-pressed="${ui.view === 'calendar' ? 'true' : 'false'}" data-rec-view="calendar">달력</button>
  </div>`;
}

function searchBoxHTML() {
  return `<div class="rec-searchbox"><input class="input rec-search" id="rec-search" type="search" value="${esc(ui.q)}" placeholder="제목·후기 검색 (Ctrl+K)" aria-label="기록 검색" autocomplete="off" enterkeyhint="search"><button type="button" class="rec-search-clear" data-rec-qclear aria-label="검색어 지우기"${ui.q ? '' : ' hidden'}>✕</button></div>`;
}
function filterControlsHTML(st) {
  return `<div class="chip-row chip-scroll rec-kinds" role="group" aria-label="카테고리">
      ${[['all', '전체'], ...REC_KINDS].map(([k, l]) => `<button type="button" class="chip${ui.kind === k ? ' active' : ''}" aria-pressed="${ui.kind === k ? 'true' : 'false'}" data-rec-kind="${k}">${esc(l)}</button>`).join('')}
    </div>
    <div class="rec-filter-row">${authorSegHTML(st)}</div>
    <div class="chip-row chip-scroll rec-status" role="group" aria-label="상태 필터">
      ${[['all', '전체'], ...REC_STATUS].map(([k, l]) => `<button type="button" class="chip${ui.status === k ? ' active' : ''}" aria-pressed="${ui.status === k ? 'true' : 'false'}" data-rec-status="${k}">${esc(l)}</button>`).join('')}
    </div>`;
}
function listStatsText(st) {
  const entries = readEntries(st);
  const allGroups = groupEntries(entries);
  const rated = entries.filter(e => e.rating >= 0.5);
  const avg = rated.length ? (rated.reduce((a, e) => a + e.rating, 0) / rated.length).toFixed(1) : null;
  const together = allGroups.filter(g => g.authors.size >= 2).length;
  return [`${allGroups.length}편`, together ? `함께 본 작품 ${together}` : '', avg ? `평균 ★ ${avg}` : ''].filter(Boolean).join(' · ');
}
function listBodyHTML(st) {
  const entries = readEntries(st);
  const q = recQNorm(ui.q);
  const groups = groupEntries(entries.filter(e => (ui.kind === 'all' || e.kind === ui.kind) && (ui.author === 'all' || e.author === ui.author) && (ui.status === 'all' || e.status === ui.status) && entryMatchesQ(e, q)));
  return `<div class="rec-list">${groups.map(g => cardHTML(g, st)).join('') || `<div class="empty">${q ? '검색 결과가 없어요' : '기록이 없어요 — [+ 기록]으로 게임·영화·드라마·책·공연을 남겨 보세요'}</div>`}</div>
    <div class="tiny muted rec-foot">같은 작품은 한 카드로 묶여요 · 카드를 누르면 리뷰를 자세히 볼 수 있어요</div>`;
}
function listHTML(st) {
  return `<div class="rec-wrap">
    <div class="rec-top">${segHTML()}${viewSegHTML()}</div>
    <div class="rec-stats tiny muted">${esc(listStatsText(st))}</div>
    ${activeIsTab ? searchBoxHTML() : ''}
    ${filterControlsHTML(st)}
    <div data-rec-results>${listBodyHTML(st)}</div>
  </div>`;
}

function cardHTML(g, st) {
  const latest = g.latest;
  const cover = g.entries.map(e => e.cover).find(c => recCoverOf(c)) || null;
  const coverSrc = cover ? recCoverThumb(cover) : '';
  const metaBits = [recKindShort(latest)];
  if (latest.meta && latest.meta.year) metaBits.push(String(latest.meta.year));
  if (latest.meta && latest.meta.creator) metaBits.push(latest.meta.creator);
  const dt = recEntryDateText(latest); if (dt) metaBits.push(dt);
  if (latest.progress_note) metaBits.push(latest.progress_note);
  const authorBadges = g.entries.map(e => `<span class="badge tone-${e.author === 'wife' ? 'wife' : 'me'}">${esc(authorName(st, e.author))}${e.rating >= 0.5 ? ' ' + fmtRating(e.rating) : ''}</span>`).join('');
  const statuses = [...new Set(g.entries.map(e => e.status))].map(s => `<span class="badge tone-${REC_STATUS_TONE[s] || 'muted'}">${esc(REC_STATUS_LABEL[s] || s)}</span>`).join('');
  const excerpt = g.entries.map(e => e.review).filter(Boolean).sort((a, b) => b.length - a.length)[0] || '';
  const allPriv = g.entries.every(e => e.visibility === 'private');
  const visBadge = allPriv ? '<span class="badge tone-muted">🔒 나만 보기</span>' : '<span class="badge tone-shared">부부 공개</span>';
  return `<button type="button" class="card rec-card${allPriv ? ' rec-card-priv' : ''}" data-rec-open="${esc(g.key)}">
    <span class="rec-cover rec-k-${esc(latest.kind || 'game')}${coverSrc ? '' : ' rec-cover-empty'}" data-rec-fb><span class="rec-cover-txt">${esc(recKindShort(latest))}</span>${coverSrc ? `<img src="${esc(coverSrc)}" alt="" ${recImgAttrs()}>` : ''}</span>
    <span class="rec-main">
      <span class="rec-head"><span class="rec-title">${esc(latest.title || '제목 없음')}</span>${latest.rating >= 0.5 ? `<span class="rec-rating">★ ${fmtRating(latest.rating)}</span>` : ''}</span>
      <span class="rec-meta">${esc(metaBits.join(' · '))}</span>
      <span class="rec-badges">${authorBadges}${statuses}${g.authors.size >= 2 ? '<span class="badge tone-accent">둘 다 봄</span>' : ''}${visBadge}</span>
      ${excerpt ? `<span class="rec-excerpt">“${esc(excerpt.length > 64 ? excerpt.slice(0, 64) + '…' : excerpt)}”</span>` : ''}
    </span>
  </button>`;
}

function diaryBodyHTML(st) {
  const all = readDiary(st);
  const q = recQNorm(ui.q);
  const list = all.filter(d => (ui.author === 'all' || d.author === ui.author) && diaryMatchesQ(d, q)).sort((a, b) => String(b.date || b.updated_at || '').localeCompare(String(a.date || a.updated_at || '')));
  return `<div class="rec-list">${list.map(d => {
      const p0 = (d.photos || []).find(p => p && p.thumb);
      const excerpt = d.body ? (d.body.length > 70 ? d.body.slice(0, 70) + '…' : d.body) : '';
      const dpriv = d.visibility === 'private';
      return `<button type="button" class="card rec-card rec-diary-card${dpriv ? ' rec-card-priv' : ''}" data-rec-diary="${esc(d.id)}">
        <span class="rec-cover ${p0 ? '' : 'rec-cover-empty rec-k-diary'}">${p0 ? `<img src="${esc(p0.thumb)}" alt="">` : '<span class="rec-cover-txt">일기</span>'}</span>
        <span class="rec-main">
          <span class="rec-head"><span class="rec-title">${esc(d.title || '제목 없는 일기')}</span></span>
          <span class="rec-meta">${esc(dotDate(d.date) || '날짜 미입력')}</span>
          <span class="rec-badges"><span class="badge tone-${d.author === 'wife' ? 'wife' : 'me'}">${esc(authorName(st, d.author))}</span>${dpriv ? '<span class="badge tone-muted">🔒 나만 보기</span>' : '<span class="badge tone-shared">부부 공개</span>'}${(d.photos || []).length ? `<span class="badge tone-muted">사진 ${d.photos.length}</span>` : ''}</span>
          ${excerpt ? `<span class="rec-excerpt">${esc(excerpt)}</span>` : ''}
        </span>
      </button>`;
    }).join('') || `<div class="empty">${q ? '검색 결과가 없어요' : '일기가 없어요 — [+ 기록]으로 오늘의 일기를 남겨 보세요'}</div>`}</div>
    <div class="tiny muted rec-foot">일기는 제목·날짜·본문·사진만 담아요(별점·상태·표지 없음)</div>`;
}
function diaryListHTML(st) {
  const all = readDiary(st);
  return `<div class="rec-wrap">
    <div class="rec-top">${segHTML()}<div class="rec-stats tiny muted">${all.length}편</div></div>
    ${activeIsTab ? searchBoxHTML() : ''}
    <div class="rec-filter-row">${authorSegHTML(st)}</div>
    <div data-rec-results>${diaryBodyHTML(st)}</div>
  </div>`;
}

// ── v1.2.30 PC 넓은 화면(≥1024px) 3단 — 좌측 사이드바 · 목록 · 책 펼침/상세 ──
function pcHTML(st) {
  let right = '';
  if (ui.mode === 'detail' && ui.detailKey) {
    const g = findGroup(st, ui.detailKey);
    right = g ? bookDetailHTML(g, st) : '<div class="empty">기록을 찾을 수 없어요</div>';
  } else if (ui.mode === 'diary' && ui.diaryId) {
    const d = readDiary(st).find(x => x.id === ui.diaryId);
    right = d ? bookDiaryHTML(d, st) : '<div class="empty">일기를 찾을 수 없어요</div>';
  } else {
    right = `<div class="rec-pc-empty"><div class="bold">기록을 골라 주세요</div><div class="tiny muted mt4">가운데 목록에서 작품을 누르면 여기에 펼쳐 보여요.<br>Ctrl+K 검색 · Alt+N 새 기록</div></div>`;
  }
  let mid;
  if (ui.seg === 'diary') mid = `<div class="rec-wrap rec-pc-listwrap"><div class="rec-stats tiny muted">${readDiary(st).length}편</div><div data-rec-results>${diaryBodyHTML(st)}</div></div>`;
  else if (ui.view === 'calendar') mid = calendarHTML(st, true);
  else mid = `<div class="rec-wrap rec-pc-listwrap"><div class="rec-stats tiny muted">${esc(listStatsText(st))}</div><div data-rec-results>${listBodyHTML(st)}</div></div>`;
  return `<div class="rec-pc">
    <aside class="rec-pc-side" aria-label="기록장 메뉴">
      <div class="rec-pc-sidebox">${segHTML()}${viewSegHTML()}</div>
      ${searchBoxHTML()}
      ${ui.seg === 'culture' ? filterControlsHTML(st) : `<div class="rec-filter-row">${authorSegHTML(st)}</div>`}
      <div class="tiny muted rec-pc-tip">Ctrl+K 검색 · Alt+N 새 기록</div>
    </aside>
    <section class="rec-pc-mid" aria-label="기록 목록">${mid}</section>
    <section class="rec-pc-right" aria-label="선택한 기록">${right}</section>
  </div>`;
}

// ── v1.2.27 에디토리얼 문화 달력 ───────────────
function calAuthorTabsHTML(st) {
  return `<div class="rec-cal-authors" role="group" aria-label="작성자 필터">${[['all', '전체'], ['me', authorName(st, 'me')], ['wife', authorName(st, 'wife')]].map(([k, l]) =>
    `<button type="button" class="rec-cal-atab${ui.author === k ? ' active' : ''}" aria-pressed="${ui.author === k ? 'true' : 'false'}" data-rec-author="${k}">${k === 'all' ? '전체' : `<i class="rec-audot ${k}" aria-hidden="true"></i>${esc(l)}`}</button>`).join('')}</div>`;
}
function ribbonColor(e) {
  const t = e && e.meta && typeof e.meta.tone === 'string' ? e.meta.tone : '';
  return /^#[0-9a-fA-F]{6}$/.test(t) ? t : (REC_KIND_TONE[e && e.kind] || '#6A6A6A');
}
function calRibbonHTML(r, st) {
  const priv = !!r.priv;
  const authors = Array.isArray(r.authors) && r.authors.length ? r.authors : ['me'];
  const left = (r.col0 / 7) * 100, width = ((r.col1 - r.col0 + 1) / 7) * 100;
  const cls = `rec-cal-rib${priv ? ' priv' : ''}${r.clipL ? ' clip-l' : ''}${r.clipR ? ' clip-r' : ''}${r.e && r.e.status === 'doing' ? ' doing' : ''}`;
  const style = `left:calc(${left.toFixed(4)}% + 2px);width:calc(${width.toFixed(4)}% - 4px);top:${r.lane * 22}px;${priv ? '' : `background:${r.tone || ribbonColor(r.e)}`}`;
  const dots = authors.map(a => `<i class="rec-cal-dot ${a === 'wife' ? 'wife' : 'me'}" aria-hidden="true"></i>`).join('');
  return `<button type="button" class="${cls}" style="${style}" data-rec-open="${esc(r.key)}" data-rec-cal-rib="${esc(r.key)}" aria-label="${esc(r.title || '기록')}"><span class="rec-cal-dots">${dots}</span><span class="rec-cal-ribt">${priv ? '🔒 ' : ''}${esc(r.title || '제목 없음')}</span></button>`;
}
function calDayCellHTML(d, sel) {
  const p0 = d.posters[0] || null;
  const thumb = p0 && p0.cover ? recCoverThumb(p0.cover) : '';
  const pAuthors = p0 && p0.authors ? [...p0.authors] : [];
  const cls = `rec-cal-day${d.inMonth ? '' : ' out'}${d.isToday ? ' today' : ''}${sel === d.date ? ' sel' : ''}${p0 ? ' has-poster' : ''}`;
  return `<button type="button" class="${cls}" data-rec-cal-day="${d.date}"${d.inMonth ? '' : ' disabled aria-hidden="true"'} aria-label="${d.date}${d.posters.length ? ` · ${d.posters.length}편` : ''}"${sel === d.date ? ' aria-pressed="true"' : ''}>
    <span class="rec-cal-num">${d.n}</span>
    ${p0 ? `<span class="rec-cal-poster${thumb ? '' : ' rec-cover-empty'}" data-rec-fb><span class="rec-cal-poster-ph rec-k-${esc(p0.kind || 'movie')}">${esc(recKindShort(p0))}</span>${thumb ? `<img src="${esc(thumb)}" alt="" ${recImgAttrs()}>` : ''}${d.posters.length > 1 ? `<span class="rec-cal-pn">+${d.posters.length - 1}</span>` : ''}${pAuthors.map(a => `<i class="rec-cal-pdot ${a === 'wife' ? 'wife' : 'me'}" aria-hidden="true"></i>`).join('')}</span>` : ''}
  </button>`;
}
// 선택한 날에 걸린 항목(기간 리본이 그날을 덮거나, 하루형이 그날인 것)
function calDayEntries(st, date) {
  const out = [];
  for (const e of readEntries(st)) {
    if (ui.author !== 'all' && e.author !== ui.author) continue;
    const sp = recEntrySpan(e, todayKST());
    if (!sp) continue;
    if (date >= sp.start && date <= sp.end) out.push(e);
  }
  return out;
}
function calendarHTML(st, pcMode) {
  const cal = buildCultureCalendar(readEntries(st), ui.calMonth, { author: ui.author, today: todayKST() });
  const sel = ui.calDay && cal.weeks.some(w => w.days.some(d => d.inMonth && d.date === ui.calDay)) ? ui.calDay : null;
  const dayGroups = sel ? groupEntries(calDayEntries(st, sel)) : [];
  const weekHTML = cal.weeks.map(w => `
    <div class="rec-cal-week" data-rec-cal-week="${w.days[0].date}">
      <div class="rec-cal-days">${w.days.map(d => calDayCellHTML(d, sel)).join('')}</div>
      ${(w.ribbons.length || w.overflow) ? `<div class="rec-cal-ribrows" style="height:${Math.max(1, w.lanes) * 22}px">${w.ribbons.map(r => calRibbonHTML(r, st)).join('')}${w.overflow ? `<span class="rec-cal-ovf" aria-label="더 있음 ${w.overflow}">+${w.overflow}</span>` : ''}</div>` : ''}
    </div>`).join('');
  const s = cal.stats;
  const badges = [
    s.me ? `<span class="badge tone-me">${esc(authorName(st, 'me'))} ${s.me}</span>` : '',
    s.wife ? `<span class="badge tone-wife">${esc(authorName(st, 'wife'))} ${s.wife}</span>` : '',
    s.together ? `<span class="badge tone-ok">함께 본 작품 ${s.together}</span>` : '',
    s.priv ? `<span class="badge tone-muted">🔒 나만 보기 ${s.priv}</span>` : '',
  ].filter(Boolean).join('');
  const dayCards = dayGroups.map(g => {
    const e = g.latest;
    const dc = g.entries.map(x => x.cover).find(c => recCoverOf(c)) || null;
    const thumb = dc ? recCoverThumb(dc) : '';
    const dt = recEntryDateText(e);
    const priv = g.entries.some(x => x.visibility === 'private');
    const aBadges = g.entries.map(x => `<span class="badge tone-${x.author === 'wife' ? 'wife' : 'me'}">${esc(authorName(st, x.author))}${x.rating >= 0.5 ? ' ' + fmtRating(x.rating) : ''}</span>`).join('');
    return `<button type="button" class="card rec-cal-daycard" data-rec-open="${esc(g.key)}" data-rec-cal-open="${esc(e.id)}">
      <span class="rec-cal-dayposter rec-k-${esc(e.kind || 'movie')}${thumb ? '' : ' rec-cover-empty'}" data-rec-fb><span class="rec-cover-txt">${esc(recKindShort(e))}</span>${thumb ? `<img src="${esc(thumb)}" alt="" ${recImgAttrs()}>` : ''}</span>
      <span class="rec-main">
        <span class="rec-head"><span class="rec-title">${esc(e.title || '제목 없음')}</span>${e.rating >= 0.5 ? `<span class="rec-rating">★ ${fmtRating(e.rating)}</span>` : ''}</span>
        <span class="rec-meta">${esc([recKindShort(e), dt].filter(Boolean).join(' · '))}</span>
        <span class="rec-badges">${aBadges}${g.authors.size >= 2 ? '<span class="badge tone-accent">둘 다 봄</span>' : ''}<span class="badge tone-${priv ? 'muted' : 'shared'}">${priv ? '🔒 나만 보기' : '부부 공개'}</span></span>
      </span>
    </button>`;
  }).join('');
  return `<div class="rec-wrap rec-cal-wrap">
    ${pcMode ? '' : `<div class="rec-top">${segHTML()}${viewSegHTML()}</div>`}
    <div class="rec-cal-head">
      <div class="rec-cal-title"><span class="rec-cal-year">${cal.year}</span><span class="rec-cal-month">${cal.monthNum}월</span></div>
      <div class="rec-cal-nav"><button type="button" class="rec-cal-arrow" data-rec-cal-prev aria-label="이전 달">‹</button><button type="button" class="rec-cal-arrow" data-rec-cal-next aria-label="다음 달">›</button></div>
    </div>
    <div class="rec-cal-filterrow">${calAuthorTabsHTML(st)}<span class="rec-cal-count tiny muted">이번 달 ${s.total}편</span></div>
    <div class="rec-cal-weekdays" aria-hidden="true">${REC_CAL_WEEKDAYS.map((w, i) => `<span class="rec-cal-wd${i === 0 ? ' sun' : i === 6 ? ' sat' : ''}">${w}</span>`).join('')}</div>
    <div class="rec-cal-weeks" role="grid" aria-label="${cal.year}년 ${cal.monthNum}월 문화 달력">${weekHTML}</div>
    <div class="rec-cal-legend tiny muted"><span><i class="rec-cal-lg-bar" aria-hidden="true">기간</i>게임·책·드라마</span><span><i class="rec-cal-lg-poster" aria-hidden="true"></i>하루(영화·공연·뮤지컬)</span><span>🔒 나만 보기</span></div>
    <div class="card rec-cal-summary">
      <div class="row between"><span class="small bold">${cal.monthNum}월 ${s.done}편 완료${s.avg != null ? ` · 평균 ★ ${s.avg.toFixed(1)}` : ''}</span><span class="tiny muted">이번 달 요약</span></div>
      ${badges ? `<div class="rec-cal-badges">${badges}</div>` : ''}
    </div>
    ${sel ? `<div class="rec-cal-daylist"><div class="tiny muted rec-cal-daylbl">${esc(dotDate(sel))} (${REC_CAL_WEEKDAYS[new Date(sel + 'T00:00:00Z').getUTCDay()]})</div>${dayCards || '<div class="empty">이 날의 기록이 없어요</div>'}</div>` : ''}
    <div class="tiny muted rec-foot">기간 리본은 게임·책·드라마 · 하루 포스터는 영화·공연·뮤지컬 · 위시는 목록에만 보여요</div>
  </div>`;
}

function reviewCardHTML(e, st) {
  const bits = [REC_STATUS_LABEL[e.status] || e.status];
  const dt = recEntryDateText(e); if (dt) bits.push(dt);
  if (e.venue) bits.push(e.venue);
  if (e.progress_note) bits.push(e.progress_note);
  if (Number(e.session_no) > 1) bits.push(`${Number(e.session_no)}회차`);
  const an = authorName(st, e.author);
  const shots = e.shots || [];
  return `<div class="card rec-review" data-rec-review="${esc(e.id)}">
    <div class="rec-rv-head">
      <span class="row wrap" style="gap:6px"><span class="badge tone-${e.author === 'wife' ? 'wife' : 'me'}">${esc(an)}</span>${e.visibility === 'private' ? '<span class="badge tone-muted">🔒 나만 보기</span>' : '<span class="badge tone-shared">부부 공개</span>'}</span>
      <span class="row" style="gap:8px">${e.rating >= 0.5 ? `<span class="rec-rating">★ ${fmtRating(e.rating)}</span>` : ''}<button type="button" class="link-btn rec-edit-link" data-rec-edit="${esc(e.id)}">수정</button></span>
    </div>
    <div class="tiny muted mt4">${esc(bits.join(' · '))}</div>
    ${e.review ? `<div class="rec-review-text mt8">${esc(e.review).replace(/\n/g, '<br>')}</div>` : ''}
    ${shots.length ? `<div class="rec-shots mt8">${shots.map((s, i) => `<button type="button" class="rec-shot" data-rec-shot="${esc(e.id)}:${i}" aria-label="${esc(e.title || '')} 스크린샷 ${i + 1} 크게 보기"><img src="${esc(s.thumb || '')}" alt=""><span class="rec-shot-ico" aria-hidden="true">⤢</span></button>`).join('')}</div>` : ''}
    ${(e.tags || []).length ? `<div class="row wrap mt8" style="gap:4px">${e.tags.map(t => `<span class="badge tone-muted">#${esc(t)}</span>`).join('')}</div>` : ''}
  </div>`;
}

function recAuthorsText(g, st) {
  return [...g.authors].map(a => authorName(st, a)).join(' · ');
}
function detailHTML(st) {
  const g = findGroup(st, ui.detailKey);
  if (!g) return '<div class="empty">기록을 찾을 수 없어요</div>';
  if (isWideBook()) return bookDetailHTML(g, st);
  // v1.2.30: 접은 화면(<700px) — 1쪽짜리 책 읽기 뷰(아이보리 종이 · 머리말 · 제목 마루부리 · 본문 손글씨 18px · 세로 스크롤)
  const latest = g.latest;
  const cover = g.entries.map(e => e.cover).find(c => recCoverOf(c)) || null;
  const heroThumb = cover ? recCoverFull(cover) : '';
  const metaBits = [recKindShort(latest)];
  if (latest.meta && latest.meta.year) metaBits.push(String(latest.meta.year));
  if (latest.meta && latest.meta.creator) metaBits.push(latest.meta.creator);
  const stats = [];
  const rated = g.entries.filter(e => e.rating >= 0.5);
  if (rated.length) stats.push(`평균 ★ ${(rated.reduce((a, e) => a + e.rating, 0) / rated.length).toFixed(1)}`);
  const doneN = g.entries.filter(e => e.status === 'done').length; if (doneN) stats.push(`완료 ${doneN}명`);
  const shotsN = g.entries.reduce((a, e) => a + ((e.shots || []).length), 0); if (shotsN) stats.push(`스크린샷 ${shotsN}장`);
  if (g.authors.size >= 2) stats.push('둘 다 봤어요');
  const otherAuthor = g.authors.has('me') ? (g.authors.has('wife') ? null : 'wife') : 'me';
  const latestDate = recEntryDateText(latest) || g.entries.map(e => recEntryDateText(e)).find(Boolean) || '';
  const headLine = [latest.title || '제목 없음', recAuthorsText(g, st), latestDate].filter(Boolean).join(' · ');
  const badgeTxt = `${g.authors.size >= 2 ? '둘 다 봄 · ' : ''}리뷰 ${g.entries.length}`;
  const reviews = g.entries.map(e => reviewCardHTML(e, st)).join('<div class="rec-book-sep rec-paper-sep" aria-hidden="true">◦ ◦ ◦</div>');
  return `<div class="rec-wrap rec-detail rec-read">
    <div class="rec-detail-bar rec-read-bar">
      <button type="button" class="btn ghost sq rec-back" data-rec-back>‹ 목록</button>
      <span class="tiny muted grow rec-crumb">기록장 › ${esc(REC_KIND_LABEL[latest.kind] || '기록')}</span>
      <button type="button" class="btn ghost sq rec-pdf-btn" data-rec-pdf="${esc(latest.id)}" aria-label="PDF로 내보내기" title="PDF로 내보내기">PDF</button>
      <button type="button" class="btn soft sq" data-rec-edit="${esc(latest.id)}">수정</button>
    </div>
    <article class="rec-paper" aria-label="${esc(latest.title || '기록')} 읽기">
      <header class="rec-paper-head"><span class="rec-paper-run">${esc(headLine)}</span></header>
      <div class="rec-hero ${heroThumb ? 'rec-paper-cover' : 'rec-hero-low rec-hero-empty rec-k-' + esc(latest.kind || 'game')} rec-paper-hero" data-rec-fb data-rec-hero="${esc(latest.id)}" role="button" tabindex="0" aria-label="${esc(latest.title || '기록')} 표지 크게 보기">
        ${heroThumb ? `<img data-rec-hero-img data-asset="${esc(cover.asset || '')}" src="${esc(heroThumb)}" alt="${esc(latest.title || '')} 표지" decoding="async" referrerpolicy="no-referrer" data-rec-img>` : ''}
        <span class="rec-hero-badge">${badgeTxt}</span>
        <div class="rec-hero-overlay">
          <div class="rec-hero-title">${esc(latest.title || '제목 없음')}</div>
          <div class="rec-hero-meta">${esc(metaBits.join(' · '))}</div>
        </div>
      </div>
      ${stats.length ? `<div class="rec-dstats tiny muted">${esc(stats.join(' · '))}</div>` : ''}
      <div class="rec-reviews">${reviews}</div>
      ${otherAuthor ? `<button type="button" class="btn ghost block rec-prefill" data-rec-prefill="${esc(latest.id)}" data-rec-author-next="${otherAuthor}">＋ ${esc(authorName(st, otherAuthor))} 이름으로 이 작품 기록 추가</button>` : ''}
      <div class="rec-book-pageno rec-paper-pageno" aria-hidden="true">— ${g.entries.length > 1 ? '1–' + g.entries.length : '1'} —</div>
    </article>
    <div class="tiny muted rec-foot">스크린샷·표지를 누르면 크게 볼 수 있어요 · 공개 범위는 기록마다 고를 수 있어요(부부 공개 · 🔒 나만 보기)</div>
  </div>`;
}

function diaryDetailHTML(st) {
  const d = readDiary(st).find(x => x.id === ui.diaryId);
  if (!d) return '<div class="empty">일기를 찾을 수 없어요</div>';
  if (isWideBook()) return bookDiaryHTML(d, st);
  // v1.2.30: 접은 화면 일기 — 같은 1쪽 책 읽기 뷰(두꺼운 표지 대신 머리말과 종이)
  const photos = d.photos || [];
  const headLine = [d.title || '제목 없는 일기', authorName(st, d.author), dotDate(d.date) || '날짜 미입력'].join(' · ');
  return `<div class="rec-wrap rec-detail rec-read">
    <div class="rec-detail-bar rec-read-bar">
      <button type="button" class="btn ghost sq rec-back" data-rec-dback>‹ 목록</button>
      <span class="tiny muted grow rec-crumb">기록장 › 일기</span>
      <button type="button" class="btn ghost sq rec-pdf-btn" data-rec-dpdf="${esc(d.id)}" aria-label="PDF로 내보내기" title="PDF로 내보내기">PDF</button>
      <button type="button" class="btn soft sq" data-rec-dedit="${esc(d.id)}">수정</button>
    </div>
    <article class="rec-paper rec-paper-diary" aria-label="일기 읽기">
      <header class="rec-paper-head"><span class="rec-paper-run">${esc(headLine)}</span></header>
      <div class="rec-diary-head">
        <h1 class="rec-diary-title rec-paper-title">${esc(d.title || '제목 없는 일기')}</h1>
        <div class="tiny muted mt4 rec-paper-byline">${esc(dotDate(d.date) || '날짜 미입력')} · ${esc(authorName(st, d.author))}</div>
      </div>
      ${photos.length ? `<div class="rec-shots rec-diary-photos rec-paper-photos">${photos.map((p, i) => `<button type="button" class="rec-shot" data-rec-dshot="${i}" aria-label="일기 사진 ${i + 1} 크게 보기"><img src="${esc(p.thumb || '')}" alt=""><span class="rec-shot-ico" aria-hidden="true">⤢</span></button>`).join('')}</div>` : ''}
      ${d.body ? `<div class="rec-review-text rec-paper-body">${esc(d.body).replace(/\n/g, '<br>')}</div>` : '<div class="rec-paper-body rec-paper-empty">본문이 없어요</div>'}
      <div class="rec-book-pageno rec-paper-pageno" aria-hidden="true">— 1 —</div>
    </article>
    <div class="tiny muted rec-foot">사진을 누르면 크게 볼 수 있어요</div>
  </div>`;
}

// ── v1.2.27 책 펼침 읽기 뷰(폴드 내부 디스플레이 ≥700px) ───────────────
function bookStatsText(g) {
  const stats = [];
  const rated = g.entries.filter(e => e.rating >= 0.5);
  if (rated.length) stats.push(`평균 ★ ${(rated.reduce((a, e) => a + e.rating, 0) / rated.length).toFixed(1)}`);
  const doneN = g.entries.filter(e => e.status === 'done').length; if (doneN) stats.push(`완료 ${doneN}명`);
  const shotsN = g.entries.reduce((a, e) => a + ((e.shots || []).length), 0); if (shotsN) stats.push(`스크린샷 ${shotsN}장`);
  if (g.authors.size >= 2) stats.push('둘 다 봤어요');
  return stats;
}
function bookDetailHTML(g, st) {
  // v1.2.30: 펼친 화면 — 좌4:우6 · 표지 위 제목 오버레이 제거(머리말과 큰 제목만) · 표지 없는 작품은 낮은 머리말
  const latest = g.latest;
  const cover = g.entries.map(e => e.cover).find(c => recCoverOf(c)) || null;
  const heroThumb = cover ? recCoverFull(cover) : '';
  const infoBits = [];
  if (latest.meta && latest.meta.year) infoBits.push(String(latest.meta.year));
  if (latest.meta && latest.meta.creator) infoBits.push(latest.meta.creator);
  if (latest.meta && latest.meta.genre) infoBits.push(latest.meta.genre);
  const metaBits = [recKindShort(latest), ...infoBits];
  const stats = bookStatsText(g);
  const otherAuthor = g.authors.has('me') ? (g.authors.has('wife') ? null : 'wife') : 'me';
  const badgeTxt = `${g.authors.size >= 2 ? '둘 다 봄 · ' : ''}리뷰 ${g.entries.length}`;
  const shotBtns = [];
  for (const e of g.entries) (e.shots || []).forEach((s, i) => shotBtns.push(`<button type="button" class="rec-shot rec-book-shot" data-rec-shot="${esc(e.id)}:${i}" aria-label="${esc(e.title || '')} 스크린샷 ${i + 1} 크게 보기"><img src="${esc(s.thumb || '')}" alt=""><span class="rec-shot-ico" aria-hidden="true">⤢</span></button>`));
  const reviews = g.entries.map(e => {
    const bits = [REC_STATUS_LABEL[e.status] || e.status];
    const dt = recEntryDateText(e); if (dt) bits.push(dt);
    if (e.venue) bits.push(e.venue);
    if (e.progress_note) bits.push(e.progress_note);
    if (Number(e.session_no) > 1) bits.push(`${Number(e.session_no)}회차`);
    return `<article class="rec-book-review" data-rec-review="${esc(e.id)}">
      <div class="rec-book-review-head"><span class="badge tone-${e.author === 'wife' ? 'wife' : 'me'}">${esc(authorName(st, e.author))}</span>${e.visibility === 'private' ? '<span class="badge tone-muted">🔒 나만 보기</span>' : ''}${e.rating >= 0.5 ? `<span class="rec-rating">★ ${fmtRating(e.rating)}</span>` : ''}<span class="tiny muted rec-book-review-meta">${esc(bits.join(' · '))}</span></div>
      ${e.review ? `<div class="rec-book-body">${esc(e.review).replace(/\n/g, '<br>')}</div>` : '<div class="rec-book-body rec-book-empty">아직 후기가 없어요</div>'}
      ${(e.tags || []).length ? `<div class="rec-book-tags">${e.tags.map(t => `<span class="badge tone-muted">#${esc(t)}</span>`).join('')}</div>` : ''}
    </article>`;
  }).join('<div class="rec-book-sep" aria-hidden="true">◦ ◦ ◦</div>');
  const infoBlock = `<div class="rec-book-info">
          <div class="rec-book-kicker">${esc(recKindShort(latest))}</div>
          <div class="rec-book-metaline">${esc(infoBits.join(' · ') || '정보 없음')}</div>
          ${stats.length ? `<div class="tiny muted mt4">${esc(stats.join(' · '))}</div>` : ''}
        </div>`;
  return `<div class="rec-wrap rec-detail rec-detail-book">
    <div class="rec-detail-bar rec-book-bar">
      <button type="button" class="btn ghost sq rec-back" data-rec-back>‹ 목록</button>
      <span class="tiny muted grow rec-crumb">기록장 › ${esc(REC_KIND_LABEL[latest.kind] || '기록')}</span>
      <button type="button" class="btn ghost sq rec-pdf-btn" data-rec-pdf="${esc(latest.id)}" aria-label="PDF로 내보내기" title="PDF로 내보내기">PDF</button>
      <button type="button" class="btn soft sq" data-rec-edit="${esc(latest.id)}">수정</button>
    </div>
    <div class="rec-book" data-rec-book>
      <section class="rec-book-page rec-book-left" aria-label="표지와 작품 정보">
        ${heroThumb
          ? `<div class="rec-book-cover" data-rec-fb data-rec-hero="${esc(latest.id)}" role="button" tabindex="0" aria-label="${esc(latest.title || '기록')} 표지 크게 보기">
          <img data-rec-hero-img data-asset="${esc(cover.asset || '')}" src="${esc(heroThumb)}" alt="${esc(latest.title || '')} 표지" decoding="async" referrerpolicy="no-referrer" data-rec-img>
          <span class="rec-hero-badge">${badgeTxt}</span>
        </div>`
          : `<div class="rec-book-lowhead rec-hero-empty rec-k-${esc(latest.kind || 'game')}" data-rec-fb data-rec-hero="${esc(latest.id)}" role="button" tabindex="0" aria-label="${esc(latest.title || '기록')} 표지 크게 보기">
          <div class="rec-book-lowhead-tx">
            <div class="rec-book-kicker">${esc(recKindShort(latest))}</div>
            <div class="rec-book-metaline">${esc(infoBits.join(' · ') || '정보 없음')}</div>
          </div>
          <span class="rec-hero-badge rec-book-badge">${badgeTxt}</span>
        </div>`}
        ${heroThumb ? infoBlock : (stats.length ? `<div class="tiny muted rec-book-stats">${esc(stats.join(' · '))}</div>` : '')}
        ${shotBtns.length ? `<div class="rec-book-shots" aria-label="스크린샷">${shotBtns.join('')}</div>` : ''}
      </section>
      <section class="rec-book-page rec-book-right" aria-label="리뷰">
        <div class="rec-book-running">${esc(latest.title || '')}${g.authors.size ? ` · ${esc(recAuthorsText(g, st))}` : ''}</div>
        <h1 class="rec-book-title">${esc(latest.title || '제목 없음')}</h1>
        ${reviews}
        <div class="rec-book-pageno" aria-hidden="true">— ${g.entries.length > 1 ? '1–' + g.entries.length : '1'} —</div>
      </section>
    </div>
    ${otherAuthor ? `<button type="button" class="btn ghost block rec-prefill" data-rec-prefill="${esc(latest.id)}" data-rec-author-next="${otherAuthor}">＋ ${esc(authorName(st, otherAuthor))} 이름으로 이 작품 기록 추가</button>` : ''}
    <div class="tiny muted rec-foot">표지·스크린샷을 누르면 크게 볼 수 있어요 · 책 펼침 뷰는 펼친 화면(700px 이상)에서만 보여요</div>
  </div>`;
}
function bookDiaryHTML(d, st) {
  const photos = d.photos || [];
  return `<div class="rec-wrap rec-detail rec-detail-book">
    <div class="rec-detail-bar rec-book-bar">
      <button type="button" class="btn ghost sq rec-back" data-rec-dback>‹ 목록</button>
      <span class="tiny muted grow rec-crumb">기록장 › 일기</span>
      <button type="button" class="btn ghost sq rec-pdf-btn" data-rec-dpdf="${esc(d.id)}" aria-label="PDF로 내보내기" title="PDF로 내보내기">PDF</button>
      <button type="button" class="btn soft sq" data-rec-dedit="${esc(d.id)}">수정</button>
    </div>
    <div class="rec-book rec-book-diary" data-rec-book>
      <section class="rec-book-page rec-book-left rec-book-left-photos" aria-label="사진">
        ${photos.length ? `<div class="rec-book-photos${photos.length === 1 ? ' one' : ''}">${photos.map((p, i) => `<button type="button" class="rec-shot rec-book-photo" data-rec-dshot="${i}" aria-label="일기 사진 ${i + 1} 크게 보기"><img src="${esc(p.thumb || '')}" alt=""><span class="rec-shot-ico" aria-hidden="true">⤢</span></button>`).join('')}</div>` : `<div class="rec-book-nophoto">사진 없이 남긴 글이에요</div>`}
      </section>
      <section class="rec-book-page rec-book-right" aria-label="일기 본문">
        <div class="rec-book-running">일기</div>
        <h1 class="rec-book-title">${esc(d.title || '제목 없는 일기')}</h1>
        <div class="rec-book-byline"><span class="badge tone-${d.author === 'wife' ? 'wife' : 'me'}">${esc(authorName(st, d.author))}</span><span class="tiny muted">${esc(dotDate(d.date) || '날짜 미입력')}</span></div>
        ${d.body ? `<div class="rec-book-body">${esc(d.body).replace(/\n/g, '<br>')}</div>` : '<div class="rec-book-body rec-book-empty">본문이 없어요</div>'}
        <div class="rec-book-pageno" aria-hidden="true">— 1 —</div>
      </section>
    </div>
    <div class="tiny muted rec-foot">사진을 누르면 크게 볼 수 있어요 · 책 펼침 뷰는 펼친 화면(700px 이상)에서만 보여요</div>
  </div>`;
}

// ── 목록·상세 이벤트 ───────────────────────────────
function onRecordsClick(e) {
  const t = e.target;
  if (!t || !t.closest) return;
  const add = t.closest('[data-rec-add]'); if (add) { if (ui.seg === 'diary') openDiaryEditor(); else openRecordEditor({}); return; }
  const qclr = t.closest('[data-rec-qclear]'); if (qclr) { ui.q = ''; ui._focusSearch = true; repaint(); return; }
  const pdf = t.closest('[data-rec-pdf]'); if (pdf) { startPrintForEntry(pdf.dataset.recPdf); return; }
  const dpdf = t.closest('[data-rec-dpdf]'); if (dpdf) { startPrintForDiary(dpdf.dataset.recDpdf); return; }
  const seg = t.closest('[data-rec-seg]'); if (seg) { ui.seg = seg.dataset.recSeg === 'diary' ? 'diary' : 'culture'; ui.mode = 'list'; repaint(); return; }
  const vw = t.closest('[data-rec-view]'); if (vw) { ui.view = vw.dataset.recView === 'calendar' ? 'calendar' : 'list'; repaint(); return; }
  const cp = t.closest('[data-rec-cal-prev]'); if (cp) { ui.calMonth = calShiftMonth(ui.calMonth, -1); ui.calDay = null; repaint(); return; }
  const cn = t.closest('[data-rec-cal-next]'); if (cn) { ui.calMonth = calShiftMonth(ui.calMonth, 1); ui.calDay = null; repaint(); return; }
  const cday = t.closest('[data-rec-cal-day]'); if (cday && !cday.disabled) { ui.calDay = cday.dataset.recCalDay; repaint(); return; }
  const kind = t.closest('[data-rec-kind]'); if (kind) { ui.kind = kind.dataset.recKind; repaint(); return; }
  const au = t.closest('[data-rec-author]'); if (au) { ui.author = au.dataset.recAuthor; repaint(); return; }
  const stf = t.closest('[data-rec-status]'); if (stf) { ui.status = stf.dataset.recStatus; repaint(); return; }
  const open = t.closest('[data-rec-open]'); if (open) { ui.mode = 'detail'; ui.detailKey = open.dataset.recOpen; repaint(); return; }
  const back = t.closest('[data-rec-back]'); if (back) { ui.mode = 'list'; repaint(); return; }
  const dcard = t.closest('[data-rec-diary]'); if (dcard) { ui.mode = 'diary'; ui.diaryId = dcard.dataset.recDiary; repaint(); return; }
  const dback = t.closest('[data-rec-dback]'); if (dback) { ui.mode = 'list'; repaint(); return; }
  const edit = t.closest('[data-rec-edit]'); if (edit) { openRecordEditor({ id: edit.dataset.recEdit }); return; }
  const dedit = t.closest('[data-rec-dedit]'); if (dedit) { const d = readDiary(store().state).find(x => x.id === dedit.dataset.recDedit); if (d) openDiaryEditor(d); return; }
  const prefill = t.closest('[data-rec-prefill]');
  if (prefill) {
    const src = readEntries(store().state).find(x => x.id === prefill.dataset.recPrefill);
    if (src) openRecordEditor({ prefillFrom: src, author: prefill.dataset.recAuthorNext });
    return;
  }
  const shot = t.closest('[data-rec-shot]');
  if (shot) {
    const [eid, idx] = String(shot.dataset.recShot).split(':');
    const entry = readEntries(store().state).find(x => x.id === eid);
    if (entry) openEntryPhotos(entry, Number(idx));
    return;
  }
  const hero = t.closest('[data-rec-hero]');
  if (hero) {
    const entry = readEntries(store().state).find(x => x.id === hero.dataset.recHero);
    if (entry) openEntryPhotos(entry, -1);
    return;
  }
  const dshot = t.closest('[data-rec-dshot]');
  if (dshot) {
    const d = readDiary(store().state).find(x => x.id === ui.diaryId);
    if (d) openDiaryPhotos(d, Number(dshot.dataset.recDshot));
  }
}
function onRecordsChange() {}
// v1.2.30 (제미나이 [높음] 반영): 검색 입력은 입력창 DOM 을 유지한 채 결과 컨테이너([data-rec-results])만 바꾼다.
//  · 매 글자 전체 재렌더(paint)는 한글 IME 조합을 끊고 모바일 키보드를 닫을 수 있어 하지 않는다
//  · 조합 중(input.isComposing)에는 결과 갱신을 미루고 compositionend 에서 한 번 갱신한다
function updateSearchResults() {
  if (!activeRoot || !activeRoot.isConnected) return;
  const st = store().state;
  const boxes = [...activeRoot.querySelectorAll('[data-rec-results]')];
  if (boxes.length) {
    const html = ui.seg === 'diary' ? diaryBodyHTML(st) : (ui.view === 'calendar' ? null : listBodyHTML(st));
    if (html != null) boxes.forEach(b => { b.innerHTML = html; });
  }
  activeRoot.querySelectorAll('[data-rec-qclear]').forEach(b => { b.hidden = !ui.q; });
}
function onRecordsInput(e) {
  const t = e && e.target;
  if (!t || t.id !== 'rec-search') return;
  if (e.isComposing) return;
  ui.q = t.value || '';
  updateSearchResults();
}

// ── v1.2.30 PDF 내보내기 — A4 1단 인쇄 전용 화면(한 편 기준) · 글꼴·사진 로드 후 인쇄 · 비공개 기본 제외 ──
const PRINT_ROOT_ID = 'rec-print-root';
function printLines(text) { return esc(text || '').replace(/\n/g, '<br>'); }
async function resolvePrintSrc(st, assetId, fallback) {
  if (assetId) { try { const full = await resolveAsset(st, assetId); if (full) return full; } catch (e) {} }
  return fallback || '';
}
async function printShotsHTML(st, shots) {
  const out = [];
  for (const s of (shots || [])) {
    const src = await resolvePrintSrc(st, s.asset, s.thumb || '');
    if (src) out.push(`<img src="${esc(src)}" alt="">`);
  }
  return out.length ? `<div class="rec-print-shots">${out.join('')}</div>` : '';
}
async function buildPrintGroupHTML(st, g, includePrivate) {
  const latest = g.latest;
  const list = g.entries.filter(e => includePrivate || e.visibility !== 'private');
  const cover = list.map(e => e.cover).find(c => recCoverOf(c)) || null;
  const coverSrc = cover ? await resolvePrintSrc(st, cover.asset, recCoverFull(cover)) : '';
  const metaBits = [recKindShort(latest)];
  if (latest.meta && latest.meta.year) metaBits.push(String(latest.meta.year));
  if (latest.meta && latest.meta.creator) metaBits.push(latest.meta.creator);
  if (latest.meta && latest.meta.genre) metaBits.push(latest.meta.genre);
  // 제미나이 [낮음] 반영: 통계도 실제로 담기는 리뷰(list) 기준으로 계산 — 부분 비공개 제외 시 상단 메타와 푸터 수 일치
  metaBits.push(...bookStatsText({ entries: list, authors: new Set(list.map(e => e.author === 'wife' ? 'wife' : 'me')) }));
  const parts = [];
  for (const e of list) {
    const bits = [authorName(st, e.author)];
    if (e.rating >= 0.5) bits.push(`★ ${fmtRating(e.rating)}`);
    bits.push(REC_STATUS_LABEL[e.status] || e.status);
    const dt = recEntryDateText(e); if (dt) bits.push(dt);
    if (e.venue) bits.push(e.venue);
    if (e.progress_note) bits.push(e.progress_note);
    const shots = await printShotsHTML(st, e.shots);
    parts.push(`<article class="rec-print-review">`
      + `<div class="rec-print-byline">${esc(bits.join(' · '))}</div>`
      + (e.review ? `<div class="rec-print-body">${printLines(e.review)}</div>` : '')
      + shots + `</article>`);
  }
  const today = dotDate(todayKST());
  return `<section class="rec-print-doc" data-print-kind="group">
    <header class="rec-print-head">락홈 기록장 · ${esc(REC_KIND_LABEL[latest.kind] || '기록')} · ${esc(today)}</header>
    <h1 class="rec-print-title">${esc(latest.title || '제목 없음')}</h1>
    <div class="rec-print-meta">${esc(metaBits.join(' · '))}</div>
    ${coverSrc ? `<img class="rec-print-cover" src="${esc(coverSrc)}" alt="표지">` : ''}
    ${parts.join('<div class="rec-print-sep" aria-hidden="true">◦ ◦ ◦</div>')}
    <footer class="rec-print-foot">락홈 기록장 · ${esc(today)} · 리뷰 ${list.length}편${includePrivate ? '' : ' · 🔒 나만 보기 제외'}</footer>
  </section>`;
}
async function buildPrintDiaryHTML(st, d) {
  const photos = [];
  for (const p of (d.photos || [])) {
    const src = await resolvePrintSrc(st, p.asset, p.thumb || '');
    if (src) photos.push(`<img src="${esc(src)}" alt="">`);
  }
  const today = dotDate(todayKST());
  return `<section class="rec-print-doc" data-print-kind="diary">
    <header class="rec-print-head">락홈 기록장 · 일기 · ${esc(today)}</header>
    <h1 class="rec-print-title">${esc(d.title || '제목 없는 일기')}</h1>
    <div class="rec-print-meta">${esc([authorName(st, d.author), dotDate(d.date) || '날짜 미입력'].join(' · '))}</div>
    ${d.body ? `<div class="rec-print-body">${printLines(d.body)}</div>` : ''}
    ${photos.length ? `<div class="rec-print-shots">${photos.join('')}</div>` : ''}
    <footer class="rec-print-foot">락홈 기록장 · ${esc(today)}</footer>
  </section>`;
}
function mountPrintRoot(html) {
  let root = document.getElementById(PRINT_ROOT_ID);
  if (!root) { root = document.createElement('div'); root.id = PRINT_ROOT_ID; root.setAttribute('aria-hidden', 'true'); document.body.appendChild(root); }
  root.innerHTML = html;
  return root;
}
async function waitPrintReady(root) {
  try { if (document.fonts && document.fonts.ready) await document.fonts.ready; } catch (e) {}
  const imgs = [...root.querySelectorAll('img')];
  await Promise.all(imgs.map(im => new Promise(res => {
    if (!im.getAttribute('src')) return res();
    if (im.complete && im.naturalWidth) return res();
    let done = false; const fin = () => { if (done) return; done = true; res(); };
    im.addEventListener('load', fin, { once: true });
    im.addEventListener('error', fin, { once: true });
    setTimeout(fin, 2500);
  })));
}
// Android 앱은 WebView window.print() 대신 네이티브 PrintManager(window.RakHomePrint.print) 로 'PDF로 저장'을 연다
export function invokePrint(title) {
  try { if (window.RakHomePrint && typeof window.RakHomePrint.print === 'function') { window.RakHomePrint.print(title || '락홈 기록장'); return 'native'; } } catch (e) {}
  const isNativeApp = !!(window.RakHomeSave || window.RakHomeWidget || window.RakHomePhoto || window.RakHomeNotify);
  if (isNativeApp) return 'need-native';
  try { window.print(); return 'web'; } catch (e) { return 'fail'; }
}
async function firePrint(html, title) {
  const root = mountPrintRoot(html);
  await waitPrintReady(root);
  await new Promise(r => setTimeout(r, 40));
  const how = invokePrint(title);
  if (how === 'need-native') {
    root.innerHTML = '';
    toast('Android 앱에서는 PDF 저장을 바로 열 수 없어요 — PC 브라우저에서 인쇄 → PDF로 저장을 이용해 주세요');
    return how;
  }
  if (how === 'fail') { root.innerHTML = ''; toast('인쇄 화면을 열지 못했어요'); return how; }
  try { window.addEventListener('afterprint', () => { try { root.innerHTML = ''; } catch (e) {} }, { once: true }); } catch (e) {}
  // 제미나이 [낮음] 반영: Android 네이티브 인쇄는 afterprint 가 오지 않으므로 — 인쇄 창이 충분히 닫힌 뒤(180초) 숨은 인쇄 DOM 을 정리한다(그 전엔 다음 인쇄가 덮어씀)
  if (how === 'native') {
    try { const mine = root.firstElementChild; setTimeout(() => { try { if (root.firstElementChild === mine) root.innerHTML = ''; } catch (e) {} }, 180000); } catch (e) {}
  }
  return how;
}
async function startPrintForEntry(entryId) {
  const st = store().state;
  const e = readEntries(st).find(x => x.id === entryId);
  if (!e) return;
  const g = findGroup(st, e.content_key ? 'ck:' + e.content_key : 'id:' + e.id) || groupEntries([e])[0];
  const shared = g.entries.filter(x => x.visibility !== 'private');
  const priv = g.entries.filter(x => x.visibility === 'private');
  const title = g.latest.title || '락홈 기록장';
  if (!shared.length && priv.length) {
    confirmSheet({
      title: 'PDF로 내보내기',
      lines: ['이 작품의 리뷰는 모두 <b>🔒 나만 보기</b>예요.', '나만 보기 기록은 기본으로 빼요 — 이 기기에서만 PDF로 만들까요?'],
      confirmText: '나만 보기 포함',
      onConfirm: async () => { const html = await buildPrintGroupHTML(store().state, g, true); firePrint(html, title); },
    });
    return;
  }
  if (priv.length) toast(`🔒 나만 보기 리뷰 ${priv.length}개는 빼고 PDF로 내보내요`);
  const html = await buildPrintGroupHTML(st, g, false);
  firePrint(html, title);
}
async function startPrintForDiary(diaryId) {
  const st = store().state;
  const d = readDiary(st).find(x => x.id === diaryId);
  if (!d) return;
  const title = d.title || '락홈 기록장';
  if (d.visibility === 'private') {
    confirmSheet({
      title: 'PDF로 내보내기',
      lines: ['🔒 <b>나만 보기</b> 일기예요.', '이 기기에서만 PDF로 만들까요?'],
      confirmText: 'PDF로 내보내기',
      onConfirm: async () => { const html = await buildPrintDiaryHTML(store().state, d); firePrint(html, title); },
    });
    return;
  }
  const html = await buildPrintDiaryHTML(st, d);
  firePrint(html, title);
}

// ── v1.2.30 단축키 — Ctrl+K 검색 · Alt+N(또는 기록 탭에서 N) 새 기록 ──
function openQuickNewRecord() {
  if (document.querySelector('.sheet-backdrop, .lock-screen')) return false;
  const onRecords = (window.__rakhome && window.__rakhome.tab === 'records') || document.documentElement.dataset.tab === 'records';
  if (!onRecords && activeCtx && typeof activeCtx.switchTab === 'function') { activeCtx.switchTab('records'); }
  if (ui.seg === 'diary' && onRecords) openDiaryEditor(); else openRecordEditor({});
  return true;
}
export function installRecordsShortcuts(ctx) {
  if (recordsShortcutInstalled) return;
  recordsShortcutInstalled = true;
  activeCtx = ctx || activeCtx;
  document.addEventListener('keydown', (e) => {
    if (!e || e.isComposing) return;
    const key = String(e.key || '').toLowerCase();
    if ((e.ctrlKey || e.metaKey) && !e.altKey && key === 'k') {
      // 제미나이 [낮음] 반영: 잠금 화면·모달 시트(편집 등)가 열려 있으면 가로채지 않는다
      if (document.querySelector('.sheet-backdrop, .lock-screen')) return;
      e.preventDefault();
      const onRecords = (window.__rakhome && window.__rakhome.tab === 'records');
      if (!onRecords && ctx && typeof ctx.switchTab === 'function') { try { ctx.switchTab('records'); } catch (err) {} }
      setTimeout(() => { try { const inp = document.getElementById('rec-search'); if (inp) { inp.focus(); if (inp.select) inp.select(); } } catch (err) {} }, 90);
      return;
    }
    if (e.altKey && !e.ctrlKey && !e.metaKey && key === 'n') { e.preventDefault(); openQuickNewRecord(); return; }
    if (!e.ctrlKey && !e.metaKey && !e.altKey && key === 'n') {
      if (document.querySelector('.sheet-backdrop, .lock-screen')) return;
      const tabNow = (window.__rakhome && window.__rakhome.tab) || document.documentElement.dataset.tab || '';
      if (tabNow !== 'records') return;
      const a = document.activeElement;
      if (a && (a.tagName === 'INPUT' || a.tagName === 'TEXTAREA' || a.tagName === 'SELECT' || a.isContentEditable)) return;
      e.preventDefault(); openQuickNewRecord();
    }
  });
}

async function openEntryPhotos(entry, shotIdx) {
  const refs = [];
  if (entry.cover && recCoverOf(entry.cover)) refs.push({ ...entry.cover, kind: 'cover' });
  for (const s of (entry.shots || [])) refs.push({ ...s, kind: 'shot' });
  if (!refs.length) { toast('볼 사진이 없어요'); return; }
  const hasCover = !!(entry.cover && recCoverOf(entry.cover));
  const start = shotIdx >= 0 ? Math.min(refs.length - 1, shotIdx + (hasCover ? 1 : 0)) : 0;
  const st = store().state;
  const heading = `${entry.title || '기록'} · ${authorName(st, entry.author)}`;
  const items = [];
  for (const r of refs) {
    let full = null;
    if (r.asset) { try { full = await resolveAsset(st, r.asset); } catch (e) {} }
    items.push({ kind: 'photo', src: full || recCoverFull(r) || r.thumb || '', title: entry.title || '', heading, alt: `${entry.title || ''} ${r.kind === 'cover' ? '표지' : '스크린샷'}` });
  }
  openLightbox({ kind: 'photo', heading, badge: '기록장', items, index: start });
}
async function openDiaryPhotos(diary, startIdx) {
  const refs = diary.photos || [];
  if (!refs.length) { toast('볼 사진이 없어요'); return; }
  const items = [];
  const stD = store().state;
  for (const r of refs) {
    let full = null;
    if (r.asset) { try { full = await resolveAsset(stD, r.asset); } catch (e) {} }
    items.push({ kind: 'photo', src: full || r.thumb || '', title: diary.title || '', heading: diary.title || '일기', alt: `${diary.title || '일기'} ${dotDate(diary.date) || ''}` });
  }
  openLightbox({ kind: 'photo', heading: diary.title || '일기', badge: '일기', items, index: Math.max(0, Math.min(refs.length - 1, startIdx || 0)) });
}

// ── 기록 편집 시트(문화) ───────────────────────────────
function dateFieldsHTML(kind, d) {
  if (PERIOD_KINDS.has(kind)) {
    return `<div class="form-grid">
      <div class="field"><label for="rec-start">시작일 <span class="tiny muted">(선택)</span></label>${dateInputHTML('rec-start', d.started_at || '', { label: '시작일' })}</div>
      <div class="field"><label for="rec-end">종료일 <span class="tiny muted">(선택)</span></label>${dateInputHTML('rec-end', d.finished_at || '', { label: '종료일' })}</div>
    </div>`;
  }
  return `<div class="form-grid">
    <div class="field"><label for="rec-watched">${kind === 'movie' ? '본 날짜' : '관람 날짜'} <span class="tiny muted">(선택)</span></label>${dateInputHTML('rec-watched', d.watched_at || '', { label: '본 날짜' })}</div>
    <div class="field"><label for="rec-time">시간 <span class="tiny muted">(선택)</span></label>${timeInputHTML('rec-time', d.watched_time || '', { label: '시간', allowEmpty: true, placeholder: '선택' })}</div>
    ${kind === 'show' ? `<div class="field full"><label for="rec-venue">공연장·극장 <span class="tiny muted">(선택)</span></label><input class="input" id="rec-venue" value="${esc(d.venue || '')}" placeholder="예: 예술의전당" maxlength="60"></div>` : ''}
  </div>`;
}
function progressPlaceholder(kind) {
  return kind === 'game' ? '예: 82시간' : kind === 'book' ? '예: 120쪽 · 완독' : kind === 'drama' ? '예: 16화' : kind === 'movie' ? '예: 2시간 30분' : '예: 1막 2열';
}

export function openRecordEditor(opts = {}) {
  const st0 = store().state;
  const existing = opts.id ? readEntries(st0).find(x => x.id === opts.id) : null;
  const src = opts.prefillFrom || null;
  const today = todayKST();
  let draft = existing ? JSON.parse(JSON.stringify(existing)) : {
    id: null,
    kind: (src && src.kind) || (ui.kind !== 'all' ? ui.kind : 'game'),
    subtype: (src && src.subtype) || '공연',
    title: (src && src.title) || '',
    author: opts.author || (((st0.settings.records_self || st0.settings.records_author) === 'wife') ? 'wife' : (((st0.settings.records_self || st0.settings.records_author) === 'me') ? 'me' : null)),
    status: 'done', rating: 0, review: '', tags: [], started_at: (src && src.started_at) || today, finished_at: (src && src.finished_at) || null,
    watched_at: (src && src.watched_at) || today, watched_time: (src && src.watched_time) || null, venue: (src && src.venue) || null, progress_note: null, session_no: 1,
    content_key: (src && src.content_key) || null, meta: (src && src.meta) ? JSON.parse(JSON.stringify(src.meta)) : {},
    cover: (src && src.cover) ? JSON.parse(JSON.stringify(src.cover)) : null, shots: [],
  };
  if (!Array.isArray(draft.tags)) draft.tags = [];
  if (!Array.isArray(draft.shots)) draft.shots = [];
  if (draft.kind === 'show' && !draft.subtype) draft.subtype = '공연';
  if (draft.kind !== 'show') draft.subtype = null;
  if (draft.visibility !== 'private') draft.visibility = 'shared'; // v1.2.28 나만 보기

  let coverDraft = null;            // 새로 고른 표지 { full, thumb, w, h }
  let coverPreviewSrc = draft.cover ? (draft.cover.thumb || recHttpsUrl(draft.cover.url)) : ''; // v1.2.29 로컬 표지 또는 원격 표지 URL
  let shotsDraft = draft.shots.map(s => ({ asset: s.asset || null, thumb: s.thumb || '', w: s.w || null, h: s.h || null })); // 새 항목은 pending:true + full
  let photoBusy = false;

  const sheet = openSheet({
    title: existing ? '기록 수정' : '기록 추가', html: '', wide: true, nested: true, id: 'rec-edit-sheet',
    foot: `<button type="button" class="btn ghost auto" data-rec-cancel>취소</button>${existing ? '<button type="button" class="btn danger auto" data-rec-del>삭제</button>' : ''}<button type="button" class="btn primary" data-rec-save>저장</button>`,
    onMount(sheetEl) {
      const q = (sel) => sheetEl.querySelector(sel);
      let metaResults = [];
      const renderMetaChips = () => {
        const box = q('#rec-meta-chips'); if (!box) return;
        const m = draft.meta || {};
        const bits = []; if (m.year) bits.push(String(m.year)); if (m.creator) bits.push(m.creator); if (m.genre) bits.push(m.genre); if (m.source) bits.push(META_SOURCE_LABEL[m.source] || m.source);
        box.innerHTML = bits.length ? bits.map(b => `<span class="badge tone-muted">${esc(b)}</span>`).join('') : '';
      };
      const renderMetaResults = (res, configured) => {
        const box = q('#rec-meta-res'); if (!box) return;
        if (!res.length) {
          box.innerHTML = `<div class="tiny muted rec-meta-guide">${configured ? '찾은 후보가 없어요 — 제목을 직접 입력하고 ‘표지 사진’으로 올려 주세요.' : '검색 서버(Worker)나 API 키가 아직 없어요 — 제목을 직접 입력하고 ‘표지 사진’으로 올려 주세요. (게임·공연 meta_worker_url · 영화·드라마 meta_tmdb_key · 책 meta_kakao_key)'}</div>`;
          return;
        }
        box.innerHTML = res.map((c, i) => `<button type="button" class="card rec-meta-cand" data-rec-meta-pick="${i}"><span class="rec-meta-cand-t">${esc(c.title || '')}</span><span class="rec-meta-cand-m tiny muted">${esc([c.year, c.creator || c.genre, META_SOURCE_LABEL[c.source] || c.source].filter(Boolean).join(' · '))}</span></button>`).join('');
      };
      const runMetaSearch = async () => {
        collect();
        const qi = q('#rec-meta-q'); const query = String((qi && qi.value) || draft.title || '').trim();
        if (!query) { toast('제목을 먼저 입력해 주세요'); return; }
        const out = await searchMeta(draft.kind, query, st0, { entries: readEntries(st0) });
        metaResults = out.results; renderMetaResults(out.results, out.configured);
      };
      const applyMetaCandidate = async (i) => {
        const c = metaResults[i]; if (!c) return;
        collect();
        if (c.title) { draft.title = c.title; const ti = q('#rec-title'); if (ti) ti.value = draft.title; }
        if (c.content_key) draft.content_key = c.content_key;
        draft.meta = Object.assign({}, draft.meta || {}, candidateToMeta(c));
        renderMetaChips();
        const box = q('#rec-meta-res'); if (box) box.innerHTML = `<div class="tiny muted rec-meta-guide">선택: ${esc(c.title || '')}${c.cover_url ? ' · 표지를 받아오는 중…' : c.local ? ' · 내 기록의 표지·정보를 채웠어요' : ' · 표지는 ‘표지 사진’으로 올려 주세요'}</div>`;
        // v1.2.29: 로컬 후보의 표지는 로컬 자산(thumb)이든 원격 URL(url/thumb_url)이든 그대로 붙인다
        if (c.local && c.cover && recCoverOf(c.cover)) { coverDraft = null; coverPreviewSrc = recCoverFull(c.cover) || c.cover.thumb || ''; draft.cover = JSON.parse(JSON.stringify(c.cover)); renderCoverBox(); hideCoverSuggest(); }
        if (c.cover_url && c.source === 'tmdb') {
          // v1.2.29 (클로드 검수 반영): TMDB 약관(6개월 캐시 제한) 준수 — 포스터를 복사 저장하지 않고 원격 URL 로만 표시한다
          const ru = recHttpsUrl(c.cover_url);
          if (ru) { coverDraft = null; draft.cover = { url: ru, source: 'tmdb', ref: c.source_id || null }; coverPreviewSrc = ru; renderCoverBox(); hideCoverSuggest(); toast('표지·정보를 채웠어요'); }
          else toast('표지를 받지 못했어요 — ‘표지 사진’으로 직접 올려 주세요');
        } else if (c.cover_url) {
          photoBusy = true;
          try {
            const out = await fetchCoverDraft(c.cover_url, processRecordPhoto);
            if (out) { coverDraft = out; coverPreviewSrc = out.full; draft.cover = null; renderCoverBox(); hideCoverSuggest(); toast('표지·정보를 채웠어요'); }
            else {
              const ru = recHttpsUrl(c.cover_url);
              if (ru) { coverDraft = null; draft.cover = { url: ru, source: c.source || null, ref: c.source_id || null }; coverPreviewSrc = ru; renderCoverBox(); hideCoverSuggest(); toast('표지·정보를 채웠어요'); }
              else toast('표지를 받지 못했어요 — ‘표지 사진’으로 직접 올려 주세요');
            }
          } finally { photoBusy = false; }
        } else if (!(c.local && c.cover && recCoverOf(c.cover))) toast(c.local ? '표지·정보를 채웠어요' : '정보를 채웠어요 — 표지는 직접 올려 주세요');
      };
      const paintAll = () => {
        sheetEl.querySelector('.sheet-body').innerHTML = editorHTML();
        paintRating(); renderCoverBox(); renderShotsBox(); renderMetaChips();
      };
      // v1.2.30: 핵심 입력(제목·상태·별점·후기)을 먼저 — 나머지(날짜·회차·태그·표지·스크린샷·표지 정보 찾기)는 접어 둔다
      const editorHTML = () => `<div class="rec-edit stack">
        <div class="chip-row chip-scroll rec-ekinds" role="group" aria-label="카테고리">${REC_KINDS.map(([k, l]) => `<button type="button" class="chip${draft.kind === k ? ' active' : ''}" aria-pressed="${draft.kind === k ? 'true' : 'false'}" data-rec-ekind="${k}">${esc(l)}</button>`).join('')}</div>
        <div class="chip-row rec-esub" role="group" aria-label="공연 종류" ${draft.kind === 'show' ? '' : 'hidden'}>${['공연', '뮤지컬'].map(s => `<button type="button" class="chip${draft.subtype === s ? ' active' : ''}" aria-pressed="${draft.subtype === s ? 'true' : 'false'}" data-rec-esubopt="${s}">${s}</button>`).join('')}</div>
        <div class="field"><label for="rec-title">제목</label><input class="input" id="rec-title" value="${esc(draft.title || '')}" placeholder="예: 엘든 링 · 인터스텔라" maxlength="80" autocomplete="off"></div>
        <div>
          <div class="rec-field-lbl">상태</div>
          <div class="chip-row rec-estats" role="group" aria-label="상태">${REC_STATUS.map(([k, l]) => `<button type="button" class="chip${draft.status === k ? ' active' : ''}" aria-pressed="${draft.status === k ? 'true' : 'false'}" data-rec-estat="${k}">${esc(l)}</button>`).join('')}</div>
        </div>
        <div class="card tight rec-rating-card">
          <div class="row between"><span class="small bold">별점 <span class="tiny muted">(선택 · 0.5 단위)</span></span><span class="small bold num" id="rec-rating-val"></span></div>
          <div class="rating-wrap mt4">
            <div class="rating-stars" id="rec-stars" aria-hidden="true">${[1, 2, 3, 4, 5].map(i => `<span class="star"><i class="star-bg">★</i><i class="star-fg" style="width:${Math.max(0, Math.min(1, Number(draft.rating || 0) - (i - 1))) * 100}%">★</i></span>`).join('')}</div>
            <input type="range" class="rating-range" id="rec-rating" min="0" max="5" step="0.5" value="${Number(draft.rating) || 0}" aria-label="별점 (0.5 단위)">
            <div class="row between"><span class="tiny muted">0.5 단위</span><button type="button" class="link-btn" data-rec-rating-clear>지우기</button></div>
          </div>
        </div>
        <div class="field"><label for="rec-review">후기 <span class="tiny muted">(선택 · 한 줄이어도 좋아요)</span></label><textarea class="input" id="rec-review" rows="4" placeholder="좋았던 점·기억하고 싶은 장면">${esc(draft.review || '')}</textarea></div>
        <details class="rec-edit-more" data-rec-more>
          <summary class="rec-edit-more-sum">나머지 입력 — 날짜 · 회차 · 태그 · 표지 · 스크린샷</summary>
          <div class="rec-edit-morebody stack">
            <div id="rec-date-box">${dateFieldsHTML(draft.kind, draft)}</div>
            <div class="form-grid">
              <div class="field"><label for="rec-session">회차 <span class="tiny muted">(재관람이면 2 이상)</span></label><input class="input" id="rec-session" type="number" inputmode="numeric" min="1" max="99" value="${Math.max(1, Number(draft.session_no) || 1)}"></div>
              <div class="field"><label for="rec-progress">진행 메모 <span class="tiny muted">(선택)</span></label><input class="input" id="rec-progress" value="${esc(draft.progress_note || '')}" placeholder="${esc(progressPlaceholder(draft.kind))}" maxlength="40"></div>
            </div>
            <div class="field rec-meta-field">
              <div class="rec-field-lbl">표지·정보 찾기 <span class="tiny muted">(선택 · 제목으로 표지·연도·제작사·장르)</span></div>
              <div class="row" style="gap:6px"><input class="input" id="rec-meta-q" placeholder="작품 제목으로 찾기" autocomplete="off"><button type="button" class="btn soft sq" data-rec-meta-search>찾기</button></div>
              <div id="rec-meta-res" class="rec-meta-res"></div>
              <div id="rec-meta-chips" class="rec-meta-chips"></div>
            </div>
            <div class="field"><label>태그 <span class="tiny muted">(선택)</span></label><div class="chip-row rec-etags" role="group" aria-label="태그">${REC_TAGS.map(t => `<button type="button" class="chip${draft.tags.includes(t) ? ' active' : ''}" aria-pressed="${draft.tags.includes(t) ? 'true' : 'false'}" data-rec-etag="${esc(t)}">${esc(t)}</button>`).join('')}</div></div>
            <div class="field rec-cover-field">
              <div class="rec-field-lbl">표지 <span class="tiny muted">(선택 · 상세 상단에 크게 보여요 · 제목을 넣으면 표지를 찾아 드려요)</span></div>
              <div id="rec-cover-suggest" class="rec-cover-suggest" aria-live="polite"></div>
              <div id="rec-cover-box"></div>
              <input type="file" id="rec-cover-file" accept="image/*" class="hidden">
            </div>
            <div class="field rec-shots-field">
              <div class="rec-field-lbl">스크린샷 <span class="tiny muted">(선택 · 최대 ${REC_SHOT_MAX}장 · HEIC 자동 변환)</span></div>
              <div id="rec-shots-box"></div>
              <input type="file" id="rec-shots-file" accept="image/*" multiple class="hidden">
              <div id="rec-photo-err" class="mem-photo-err" role="alert" hidden></div>
            </div>
          </div>
        </details>
        <div class="card tight rec-author-box">
          <div class="row between wrap" style="gap:6px">
            <span class="small bold">작성자</span>
            <div class="seg rec-author-edit" role="group" aria-label="작성자">${[['me', 'me'], ['wife', 'wife']].map(([k]) => `<button type="button" class="${draft.author === k ? 'active' : ''}" aria-pressed="${draft.author === k ? 'true' : 'false'}" data-rec-eauthor="${k}"><i class="rec-audot ${k}" aria-hidden="true"></i>${esc(authorName(st0, k))}</button>`).join('')}</div>
          </div>
          <div class="tiny muted mt4">이 기기에서 고른 이름으로 저장돼요</div>
        </div>
        <div class="card tight rec-vis-box">
          ${recSelfAuthor(store().state) ? '' : `<div class="row between wrap" style="gap:6px;margin-bottom:6px"><span class="small bold">이 기기를 쓰는 사람</span><div class="seg rec-self-edit" role="group" aria-label="이 기기를 쓰는 사람">${[['me', 'me'], ['wife', 'wife']].map(([k]) => `<button type="button" class="${draft.author === k ? 'active' : ''}" aria-pressed="${draft.author === k ? 'true' : 'false'}" data-rec-eself="${k}">${esc(authorName(store().state, k))}</button>`).join('')}</div></div>`}
          <div class="row between wrap" style="gap:6px">
            <span class="small bold">공개 범위</span>
            <div class="seg rec-vis-edit" role="group" aria-label="공개 범위">${[['shared', '부부 공개'], ['private', '🔒 나만 보기']].map(([k, l]) => `<button type="button" class="${draft.visibility === k ? 'active' : ''}" aria-pressed="${draft.visibility === k ? 'true' : 'false'}" data-rec-evis="${k}">${l}</button>`).join('')}</div>
          </div>
          <div class="tiny muted mt4">🔒 나만 보기는 이 기기 사용자 이름으로 남긴 기록만 — 배우자 기기로는 내려가지 않아요(내 계정 동기화 시 내 기기끼리만 · 사진 원본은 이 기기에만 있고 백업 파일에는 빠져요)</div>
        </div>
      </div>`;

      const paintRating = () => {
        const r = Number(draft.rating) || 0;
        const val = q('#rec-rating-val');
        if (val) val.textContent = r > 0 ? `★ ${r.toFixed(1)}` : '미입력';
        sheetEl.querySelectorAll('#rec-stars .star-fg').forEach((el, i) => { el.style.width = `${Math.max(0, Math.min(1, r - i)) * 100}%`; });
        const rng = q('#rec-rating'); if (rng && Number(rng.value) !== r) rng.value = String(r);
      };
      const renderCoverBox = () => {
        const box = q('#rec-cover-box'); if (!box) return;
        const srcUrl = coverDraft ? coverDraft.full : coverPreviewSrc;
        box.innerHTML = srcUrl
          ? `<div class="rec-cover-prev"><img src="${esc(srcUrl)}" alt="표지 미리보기" decoding="async" referrerpolicy="no-referrer" data-rec-img><div class="row" style="gap:6px"><button type="button" class="btn ghost sq" data-rec-cover-pick>표지 변경</button><button type="button" class="btn danger sq" data-rec-cover-remove>제거</button></div></div>`
          : `<button type="button" class="btn ghost block rec-pickbtn" data-rec-cover-pick>＋ 표지 사진 선택</button>`;
      };
      // ── v1.2.29 제목 입력 → 표지 자동 제안(디바운스 700ms · blur) ──
      //   cover 가 비어 있을 때만 · API 키/Worker 가 없어도 searchMeta 가 조용히 빈 결과(오류 0) · 1순위 표지 후보를 원탭으로 적용
      let coverSuggestTimer = 0;
      let coverSuggestSeq = 0;
      let coverSuggestCand = null;
      let coverSuggestFor = '';
      const hasCoverNow = () => !!(coverDraft || coverPreviewSrc || (draft.cover && recCoverOf(draft.cover)));
      const hideCoverSuggest = () => {
        coverSuggestSeq++;
        coverSuggestCand = null;
        coverSuggestFor = '';
        const sb = q('#rec-cover-suggest'); if (sb) sb.innerHTML = '';
      };
      const renderCoverSuggest = (c, key) => {
        const sb = q('#rec-cover-suggest'); if (!sb) return;
        const src = c ? (c.cover && recCoverOf(c.cover) ? recCoverThumb(c.cover) : recHttpsUrl(c.cover_url)) : '';
        if (!c || !src || hasCoverNow()) { sb.innerHTML = ''; coverSuggestFor = ''; return; }
        coverSuggestFor = key || '';
        sb.innerHTML = `<button type="button" class="rec-suggest" data-rec-cover-suggest-apply aria-label="표지 제안 적용 — ${esc(c.title || '')}"><img src="${esc(src)}" alt="" referrerpolicy="no-referrer" decoding="async" data-rec-img><span class="rec-suggest-tx"><span class="small bold">표지 제안 · ${esc(c.title || '')}</span><span class="tiny muted">${esc([c.year, c.creator || c.genre, META_SOURCE_LABEL[c.source] || c.source].filter(Boolean).join(' · '))}</span><span class="tiny rec-suggest-cta">눌러서 이 표지 붙이기</span></span></button>`;
      };
      const runAutoCover = async () => {
        collect();
        if (hasCoverNow() || photoBusy) { hideCoverSuggest(); return; }
        const title = String(draft.title || '').trim();
        if (title.length < 2) { hideCoverSuggest(); return; }
        const key = `${draft.kind}|${title}`;
        // 같은 제목으로 이미 제안을 보여 주고 있으면 다시 그리지 않는다(blur 직후 탭이 취소되지 않게)
        if (coverSuggestFor === key && q('#rec-cover-suggest .rec-suggest')) return;
        const seq = ++coverSuggestSeq;
        try {
          const out = await searchMeta(draft.kind, title, st0, { entries: readEntries(st0) });
          if (seq !== coverSuggestSeq || hasCoverNow()) return;
          const cand = (out.results || []).find(c => (c.cover && recCoverOf(c.cover)) || recHttpsUrl(c.cover_url)) || null;
          coverSuggestCand = cand;
          renderCoverSuggest(cand, key);
        } catch (e) { /* 설정 없음 · 오프라인 · CORS — 조용히 무시 */ }
      };
      const scheduleAutoCover = () => {
        clearTimeout(coverSuggestTimer);
        coverSuggestTimer = setTimeout(() => { if (!hasCoverNow()) runAutoCover(); }, 700);
      };
      const applyCoverSuggest = async () => {
        const c = coverSuggestCand; if (!c) return;
        if (c.cover && recCoverOf(c.cover)) {
          coverDraft = null;
          coverPreviewSrc = recCoverFull(c.cover) || recCoverThumb(c.cover);
          draft.cover = JSON.parse(JSON.stringify(c.cover));
          renderCoverBox(); hideCoverSuggest(); toast('표지를 붙였어요');
          return;
        }
        const url = recHttpsUrl(c.cover_url);
        if (!url) return;
        // v1.2.29 (클로드 검수 반영): TMDB 포스터는 약관상 복사 저장하지 않고 원격 URL 로만 붙인다(다른 출처는 기존처럼 640px WebP 사본)
        if (c.source === 'tmdb') { coverDraft = null; draft.cover = { url, source: 'tmdb', ref: c.source_id || null }; coverPreviewSrc = url; renderCoverBox(); hideCoverSuggest(); toast('표지를 붙였어요'); return; }
        photoBusy = true;
        try {
          const out = await fetchCoverDraft(url, processRecordPhoto);
          if (out) { coverDraft = out; coverPreviewSrc = out.full; draft.cover = null; }
          else { coverDraft = null; draft.cover = { url, source: c.source || null, ref: c.source_id || null }; coverPreviewSrc = url; }
          renderCoverBox(); hideCoverSuggest(); toast('표지를 붙였어요');
        } finally { photoBusy = false; }
      };
      const renderShotsBox = () => {
        const box = q('#rec-shots-box'); if (!box) return;
        const tiles = shotsDraft.map((s, i) => `<span class="rec-shot-edit"><img src="${esc(s.thumb || '')}" alt="스크린샷 ${i + 1}"><span class="rec-shot-n">${i + 1}</span><button type="button" class="rec-shot-del" data-rec-shot-del="${i}" aria-label="스크린샷 ${i + 1} 빼기">✕</button></span>`).join('');
        const add = shotsDraft.length < REC_SHOT_MAX ? `<button type="button" class="rec-shot-add" data-rec-shots-pick aria-label="스크린샷 추가"><span aria-hidden="true">＋</span><span class="tiny">추가</span></button>` : '';
        box.innerHTML = `<div class="rec-shots-edit">${tiles}${add}</div><div class="tiny muted mt4">${shotsDraft.length}/${REC_SHOT_MAX}장</div>`;
      };
      const setPhotoErr = (msg) => { const el = q('#rec-photo-err'); if (!el) return; if (msg) { el.textContent = msg; el.hidden = false; } else { el.textContent = ''; el.hidden = true; } };
      const collect = () => {
        const val = (sel) => { const el = q(sel); return el ? el.value : null; };
        const t = val('#rec-title'); if (t != null) draft.title = t;
        const rv = val('#rec-review'); if (rv != null) draft.review = rv;
        const se = val('#rec-session'); if (se != null) draft.session_no = se;
        const pg = val('#rec-progress'); if (pg != null) draft.progress_note = pg;
        const sd = val('#rec-start'); if (sd != null) draft.started_at = sd;
        const ed = val('#rec-end'); if (ed != null) draft.finished_at = ed;
        const wd = val('#rec-watched'); if (wd != null) draft.watched_at = wd;
        const tm = val('#rec-time'); if (tm != null) draft.watched_time = tm;
        const vn = val('#rec-venue'); if (vn != null) draft.venue = vn;
      };

      paintAll();
      // 기존 표지 원본급이 IndexedDB에 있으면 미리보기를 크게 갱신
      if (draft.cover && draft.cover.asset && !coverDraft) {
        resolveAsset(st0, draft.cover.asset).then(full => { if (full && !coverDraft) { coverPreviewSrc = full; renderCoverBox(); } }).catch(() => {});
      }

      sheetEl.addEventListener('input', (e) => {
        if (e.target && e.target.id === 'rec-rating') { draft.rating = Number(e.target.value) || 0; paintRating(); return; }
        collect();
        if (e.target && e.target.id === 'rec-title') { if (coverSuggestFor) hideCoverSuggest(); scheduleAutoCover(); }
      });
      // v1.2.29: 제목 입력칸에서 포커스가 빠지면(blur) 표지가 비어 있을 때 바로 표지 후보를 찾는다
      sheetEl.addEventListener('focusout', (e) => {
        if (e.target && e.target.id === 'rec-title') { clearTimeout(coverSuggestTimer); if (!hasCoverNow() && !q('#rec-cover-suggest .rec-suggest')) runAutoCover(); }
      });
      // v1.2.29: 미리보기·제안 이미지 로드 실패 시 깨진 아이콘 대신 안내
      sheetEl.addEventListener('error', (e) => {
        const im = e.target;
        if (!im || im.tagName !== 'IMG' || !im.hasAttribute || !im.hasAttribute('data-rec-img')) return;
        if (im.closest && im.closest('.rec-suggest')) { hideCoverSuggest(); return; }
        const pv = im.closest ? im.closest('.rec-cover-prev') : null;
        if (pv) { im.style.display = 'none'; if (!pv.querySelector('.rec-cover-fail')) { const d = document.createElement('div'); d.className = 'tiny muted rec-cover-fail'; d.textContent = '미리보기를 불러오지 못했어요 — 다른 표지를 골라 주세요'; pv.insertBefore(d, pv.firstChild); } }
      }, true);
      sheetEl.addEventListener('click', async (e) => {
        const t = e.target;
        if (!t || !t.closest) return;
        if (t.closest('[data-rec-cancel]')) { closeSheet(); return; }
        const ek = t.closest('[data-rec-ekind]');
        if (ek) {
          collect();
          const k = ek.dataset.recEkind;
          if (draft.kind !== k) {
            draft.kind = k;
            if (k === 'show' && !draft.subtype) draft.subtype = '공연';
            if (k !== 'show') draft.subtype = null;
            sheetEl.querySelectorAll('[data-rec-ekind]').forEach(b => { const on = b.dataset.recEkind === k; b.classList.toggle('active', on); b.setAttribute('aria-pressed', on ? 'true' : 'false'); });
            const sub = q('.rec-esub'); if (sub) sub.hidden = k !== 'show';
            const db = q('#rec-date-box'); if (db) db.innerHTML = dateFieldsHTML(k, draft);
            const pg = q('#rec-progress'); if (pg) pg.placeholder = progressPlaceholder(k);
            scheduleAutoCover();
          }
          return;
        }
        const sub = t.closest('[data-rec-esubopt]');
        if (sub) {
          draft.subtype = sub.dataset.recEsubopt;
          sheetEl.querySelectorAll('[data-rec-esubopt]').forEach(b => { const on = b.dataset.recEsubopt === draft.subtype; b.classList.toggle('active', on); b.setAttribute('aria-pressed', on ? 'true' : 'false'); });
          return;
        }
        const stc = t.closest('[data-rec-estat]');
        if (stc) {
          draft.status = stc.dataset.recEstat;
          sheetEl.querySelectorAll('[data-rec-estat]').forEach(b => { const on = b.dataset.recEstat === draft.status; b.classList.toggle('active', on); b.setAttribute('aria-pressed', on ? 'true' : 'false'); });
          return;
        }
        const tg = t.closest('[data-rec-etag]');
        if (tg) {
          const v = tg.dataset.recEtag;
          draft.tags = draft.tags.includes(v) ? draft.tags.filter(x => x !== v) : [...draft.tags, v];
          tg.classList.toggle('active', draft.tags.includes(v)); tg.setAttribute('aria-pressed', draft.tags.includes(v) ? 'true' : 'false');
          return;
        }
        if (t.closest('[data-rec-rating-clear]')) { draft.rating = 0; paintRating(); return; }
        const esf = t.closest('[data-rec-eself]');
        if (esf) {
          // v1.2.29 (클로드 3차 검수 반영): 편집창 안에서 '이 기기를 쓰는 사람'을 직접 고르게 한다(입력 중 내용 유지 · 공개 범위 안 바꿈)
          collect();
          const v = esf.dataset.recEself === 'wife' ? 'wife' : 'me';
          const stt = store(); stt.state.settings.records_self = v;
          if (!existing) draft.author = v;
          try { stt.save('records-self'); } catch (e) {}
          paintAll();
          toast(`이 기기를 쓰는 사람: ${authorName(stt.state, v)}`);
          return;
        }
        const ea = t.closest('[data-rec-eauthor]');
        if (ea) {
          draft.author = ea.dataset.recEauthor === 'wife' ? 'wife' : 'me';
          sheetEl.querySelectorAll('[data-rec-eauthor]').forEach(b => { const on = b.dataset.recEauthor === draft.author; b.classList.toggle('active', on); b.setAttribute('aria-pressed', on ? 'true' : 'false'); });
          // v1.2.29: 내 이름이 아닌 작성자로는 「나만 보기」를 유지할 수 없다 — 부부 공개로 되돌린다
          if (draft.visibility === 'private' && !recCanPrivate(store().state, draft.author, existing)) {
            draft.visibility = 'shared';
            sheetEl.querySelectorAll('[data-rec-evis]').forEach(b => { const on = b.dataset.recEvis === 'shared'; b.classList.toggle('active', on); b.setAttribute('aria-pressed', on ? 'true' : 'false'); });
            toast('다른 사람 이름으로는 나만 보기를 고를 수 없어요 — 부부 공개로 바꿨어요');
          }
          return;
        }
        const evi = t.closest('[data-rec-evis]');
        if (evi) {
          const want = evi.dataset.recEvis === 'private' ? 'private' : 'shared';
          if (want === 'private' && !recCanPrivate(store().state, draft.author, existing)) { toast("이 기기를 쓰는 사람을 먼저 골라 주세요 — 이 기기 이름으로 남긴 기록만 나만 보기로 할 수 있어요"); return; }
          draft.visibility = want;
          sheetEl.querySelectorAll('[data-rec-evis]').forEach(b => { const on = b.dataset.recEvis === draft.visibility; b.classList.toggle('active', on); b.setAttribute('aria-pressed', on ? 'true' : 'false'); });
          return;
        }
        if (t.closest('[data-rec-meta-search]')) { runMetaSearch(); return; }
        const mp = t.closest('[data-rec-meta-pick]'); if (mp) { applyMetaCandidate(Number(mp.dataset.recMetaPick)); return; }
        if (t.closest('[data-rec-cover-pick]')) { const inp = q('#rec-cover-file'); if (inp) inp.click(); return; }
        if (t.closest('[data-rec-cover-remove]')) { coverDraft = null; coverPreviewSrc = ''; draft.cover = null; renderCoverBox(); return; }
        if (t.closest('[data-rec-cover-suggest-apply]')) { applyCoverSuggest(); return; }
        if (t.closest('[data-rec-shots-pick]')) { const inp = q('#rec-shots-file'); if (inp) inp.click(); return; }
        const sdel = t.closest('[data-rec-shot-del]');
        if (sdel) { shotsDraft.splice(Number(sdel.dataset.recShotDel), 1); renderShotsBox(); return; }
        if (t.closest('[data-rec-save]')) { if (photoBusy) { toast('사진을 불러오는 중이에요'); return; } collect(); await save(); return; }
        if (t.closest('[data-rec-del]')) {
          confirmSheet({
            title: '기록 삭제', lines: [`<b>${esc(draft.title || '')}</b> 기록을 삭제할까요?`, '사진은 30일 동안 보관한 뒤 정리돼요.'], confirmText: '삭제', tone: 'danger',
            onConfirm: () => {
              const st = store();
              const ex = readEntries(st.state).find(x => x.id === draft.id);
              if (ex) {
                st.state.culture_entries = (st.state.culture_entries || []).filter(x => x.id !== draft.id);
                privBag(st.state).entries = privBag(st.state).entries.filter(x => x.id !== draft.id);
                markAssetsDeleted(st.state, [ex.cover && ex.cover.asset, ...((ex.shots || []).map(s => s.asset))].filter(Boolean));
                st.save('records-del');
                // v1.2.29: 비공개였던 기록이면 서버 culture_private 에 삭제 표식(tombstone)을 남긴다 — 실패하면 대기열에 남겨 다음 pull 에서 재전송
                if (ex.visibility === 'private') { try { import('./private-sync.js').then(m => m.deletePrivateItem(st, 'entry', ex.id)).catch(() => {}); } catch (e) {} }
              }
              ui.mode = 'list'; ui.detailKey = null;
              setTimeout(() => { reopenAfterDelete(); }, 40);
            },
          });
        }
      });
      sheetEl.addEventListener('change', async (e) => {
        const inp = e.target;
        if (!inp || !inp.id) return;
        if (inp.id === 'rec-cover-file') {
          const f = inp.files && inp.files[0];
          if (!f) { try { inp.value = ''; } catch (e0) {} return; }
          if (!isLikelyImageFile(f)) { const m = '사진 파일만 추가할 수 있어요'; setPhotoErr(m); toast(m); try { inp.value = ''; } catch (e0) {} return; }
          photoBusy = true;
          try {
            const out = await processRecordPhoto(f, { maxDim: 640, quality: 0.78, thumbDim: 200, thumbQuality: 0.6 });
            coverDraft = out; coverPreviewSrc = out.full; setPhotoErr(''); renderCoverBox(); hideCoverSuggest();
          } catch (err) {
            setPhotoErr(photoErrorMessage(err)); toast('사진을 불러오지 못했어요 · ' + photoErrorShort(err));
          } finally { photoBusy = false; try { inp.value = ''; } catch (e0) {} }
          return;
        }
        if (inp.id === 'rec-shots-file') {
          const files = [...(inp.files || [])];
          if (!files.length) { try { inp.value = ''; } catch (e0) {} return; }
          photoBusy = true;
          const room = Math.max(0, REC_SHOT_MAX - shotsDraft.length);
          const take = files.slice(0, room);
          if (files.length > room) toast(`스크린샷은 최대 ${REC_SHOT_MAX}장까지 담을 수 있어요`);
          for (const f of take) {
            if (!isLikelyImageFile(f)) { const m = '사진 파일만 추가할 수 있어요'; setPhotoErr(m); continue; }
            try {
              const out = await processRecordPhoto(f, { maxDim: 1280, quality: 0.74, thumbDim: 240, thumbQuality: 0.62 });
              shotsDraft.push({ asset: null, thumb: out.thumb, full: out.full, w: out.w, h: out.h, pending: true });
              setPhotoErr('');
            } catch (err) {
              setPhotoErr(photoErrorMessage(err)); toast('사진을 불러오지 못했어요 · ' + photoErrorShort(err));
            }
          }
          photoBusy = false;
          try { inp.value = ''; } catch (e0) {}
          renderShotsBox();
        }
      });

      // ── 저장 ──
      //  v1.2.26(검수 반영): ① 저장 중 잠금(saving) — 느린 망에서 두 번 눌러도 1건만
      //   ② IndexedDB put + 상태 저장(확정) 뒤에만 Storage 업로드(비동기) — 업로드 대기 중 상대 동기화를 덮지 않는다
      //   ③ 실패 시 롤백은 "이번에 바꾼 기록(entryId)·추가한 자산·되살린 tombstone"만 되돌린다(전체 배열 복원 금지)
      let saving = false;
      function rollbackSave(st, entryId, prevEntry, hadEntry, entryApplied, addedAssets, removedIds, newAssetIds) {
        if (entryApplied) {
          const sp = st.state.culture_entries || []; const pv = privBag(st.state).entries;
          for (let i = sp.length - 1; i >= 0; i--) if (sp[i] && sp[i].id === entryId) sp.splice(i, 1);
          for (let i = pv.length - 1; i >= 0; i--) if (pv[i] && pv[i].id === entryId) pv.splice(i, 1);
          if (hadEntry && prevEntry) (prevEntry.visibility === 'private' ? pv : sp).push(prevEntry);
          // v1.2.29: 비공개 ID 표시·옮긴 사진 메타도 저장 전 상태로 되돌린다
          if (hadEntry && prevEntry) { const _m = privIds(st.state, 'entries'); if (prevEntry.visibility === 'private') _m[entryId] = 1; else delete _m[entryId]; moveEntryAssets(st.state, entryId, prevEntry.visibility === 'private'); }
          else { delete privIds(st.state, 'entries')[entryId]; }
        }
        const addIds = new Set(addedAssets.map(a => a.id));
        st.state.culture_assets = (st.state.culture_assets || []).filter(a => !addIds.has(a.id));
        // v1.2.29: 나만 보기 기록의 사진 메타(culture_private.assets)도 이번 저장에서 추가한 것만 되돌린다
        const pvAssets = privBag(st.state).assets;
        for (let i = pvAssets.length - 1; i >= 0; i--) if (pvAssets[i] && addIds.has(pvAssets[i].id)) pvAssets.splice(i, 1);
        for (const id of removedIds) { const a = [...(st.state.culture_assets || []), ...privBag(st.state).assets].find(x => x && x.id === id); if (a) { a.deleted_at = null; a.purge_after = null; } }
        try { st.emit('revert'); } catch (e) {}
        for (const id of newAssetIds) { try { deleteAssetBlob(id); } catch (e) {} }
      }
      async function save() {
        if (saving) return;
        const title = String(draft.title || '').trim();
        if (!title) { toast('제목을 입력해 주세요'); return; }
        if (draft.author !== 'me' && draft.author !== 'wife') { toast('누구 기록인지 먼저 선택해 주세요'); return; }
        const st = store();
        const now = nowKST();
        const entryId = draft.id || uid('cul');
        let prevEntry = null; let hadEntry = false; let entryApplied = false;
        const newAssetIds = []; const addedAssets = []; const uploadJobs = []; const removedIds = [];
        saving = true;
        const saveBtn = sheetEl ? sheetEl.querySelector('[data-rec-save]') : null;
        if (saveBtn) { saveBtn.disabled = true; saveBtn.classList.add('is-saving'); }
        // v1.2.29 (클로드 2차 검수 반영): 이 기기 사용자(records_self)는 설정에서 직접 고른 값만 쓴다 — 「나만 보기」는 그 이름으로 남긴 기록만 허용
        if (draft.visibility === 'private' && !recCanPrivate(st.state, draft.author === 'wife' ? 'wife' : 'me', existing)) {
          toast("이 기기를 쓰는 사람을 먼저 골라 주세요 — 이 기기 이름으로 남긴 기록만 나만 보기로 저장할 수 있어요");
          saving = false; if (saveBtn) { saveBtn.disabled = false; saveBtn.classList.remove('is-saving'); }
          return;
        }
        try {
          let coverRef = null;
          if (coverDraft) {
            const id = uid('ast');
            await putAsset(id, coverDraft.full, { w: coverDraft.w, h: coverDraft.h, kind: 'cover', entry_id: entryId });
            newAssetIds.push(id);
            const meta = { id, entry_id: entryId, kind: 'cover', w: coverDraft.w, h: coverDraft.h, storage: 'idb', path: null, created_at: now, deleted_at: null, purge_after: null };
            addedAssets.push(meta); uploadJobs.push({ id, url: coverDraft.full });
            coverRef = { asset: id, thumb: coverDraft.thumb, w: coverDraft.w, h: coverDraft.h };
          } else if (draft.cover && draft.cover.asset) {
            coverRef = { ...draft.cover };
          } else if (draft.cover && recHttpsUrl(draft.cover.url)) {
            // v1.2.29: 원격 표지(https URL)는 그대로 보존한다 — 로컬 자산으로 다시 올리지 않는다
            const cu = recHttpsUrl(draft.cover.url);
            const ct = recHttpsUrl(draft.cover.thumb_url);
            coverRef = { url: cu, ...(ct ? { thumb_url: ct } : {}), source: draft.cover.source || null, ref: draft.cover.ref || null };
          }
          const shotsRef = [];
          for (const s of shotsDraft) {
            if (s.pending && s.full) {
              const id = uid('ast');
              await putAsset(id, s.full, { w: s.w, h: s.h, kind: 'shot', entry_id: entryId });
              newAssetIds.push(id);
              const meta = { id, entry_id: entryId, kind: 'shot', w: s.w, h: s.h, storage: 'idb', path: null, created_at: now, deleted_at: null, purge_after: null };
              addedAssets.push(meta); uploadJobs.push({ id, url: s.full });
              shotsRef.push({ asset: id, thumb: s.thumb, w: s.w, h: s.h });
            } else if (s.asset) shotsRef.push({ asset: s.asset, thumb: s.thumb, w: s.w || null, h: s.h || null });
          }
          // v1.2.26(검수 반영): 모든 await(putAsset)가 끝난 뒤 자산 메타를 기록과 함께 한 번에 넣는다(그 사이 동기화가 배열을 교체해 메타가 빠지는 틈 제거)
          // v1.2.28: 나만 보기 기록의 사진 메타는 로컬 culture_private.assets 에만 두고 공유 Storage 업로드도 하지 않는다
          if (addedAssets.length) { if (draft.visibility === 'private') { privBag(st.state).assets.push(...addedAssets); uploadJobs.length = 0; } else st.state.culture_assets.push(...addedAssets); }
          const kind = draft.kind;
          const period = PERIOD_KINDS.has(kind);
          const year = draft.meta && draft.meta.year ? String(draft.meta.year) : null;
          const content_key = draft.content_key || recManualKey(kind, title, year);
          const entry = {
            id: entryId, kind, subtype: kind === 'show' ? (draft.subtype || '공연') : null,
            title, author: draft.author === 'wife' ? 'wife' : 'me', visibility: draft.visibility === 'private' ? 'private' : 'shared',
            status: REC_STATUS_LABEL[draft.status] ? draft.status : 'done', rating: Math.max(0, Math.min(5, Number(draft.rating) || 0)),
            review: textOrNull(draft.review), tags: Array.isArray(draft.tags) ? draft.tags : [],
            started_at: period ? textOrNull(draft.started_at) : null, finished_at: period ? textOrNull(draft.finished_at) : null,
            watched_at: period ? null : textOrNull(draft.watched_at), watched_time: period ? null : textOrNull(draft.watched_time),
            venue: (!period && kind === 'show') ? textOrNull(draft.venue) : null,
            progress_note: textOrNull(draft.progress_note), session_no: Math.max(1, Math.min(99, parseInt(draft.session_no, 10) || 1)),
            content_key, meta: draft.meta && typeof draft.meta === 'object' ? draft.meta : {},
            cover: coverRef, shots: shotsRef,
            created_at: existing && existing.created_at ? existing.created_at : now, updated_at: now,
          };
          // 저장 직전(모든 await 뒤)에 이 기록의 이전 값만 스냅샷 — 롤백 범위를 이 기록으로 한정
          const sharedList = st.state.culture_entries || [];
          const privList = privBag(st.state).entries;
          const cur = existing ? readEntries(st.state).find(x => x.id === existing.id) : null;
          prevEntry = cur ? JSON.parse(JSON.stringify(cur)) : null; hadEntry = !!cur;
          // v1.2.28 공개↔비공개 전환: 반대 목록에서 같은 id 제거 후 대상 목록에 저장
          if (entry.visibility === 'private') { for (let i = sharedList.length - 1; i >= 0; i--) if (sharedList[i] && sharedList[i].id === entryId) sharedList.splice(i, 1); }
          else { for (let i = privList.length - 1; i >= 0; i--) if (privList[i] && privList[i].id === entryId) privList.splice(i, 1); }
          // v1.2.29 (클로드 검수 반영): 「나만 보기」로 옮긴 ID 표시를 공유 문서에 남기고(병합 되살아남 방지), 이 기록의 사진 메타도 공유↔비공개 영역으로 함께 옮긴다
          { const _m = privIds(st.state, 'entries'); if (entry.visibility === 'private') _m[entryId] = 1; else delete _m[entryId]; }
          const movedAssets = moveEntryAssets(st.state, entryId, entry.visibility === 'private');
          // 비공개→공개: 기기에만 있던 사진을 공유 Storage 로 올리도록 예약 · 공개→비공개: 남은 공유 Storage 원본은 저장 뒤 제거
          if (entry.visibility === 'shared') for (const a of movedAssets) { if (a && !a.path) uploadJobs.push({ id: a.id, url: null }); }
          const curList = entry.visibility === 'private' ? privList : sharedList;
          if (existing) {
            const i = curList.findIndex(x => x.id === existing.id);
            if (i >= 0) curList[i] = entry; else curList.push(entry);
          } else curList.push(entry);
          entryApplied = true;
          // 예전 표지·스크린샷 중 빠진 사진은 30일 유예 삭제(tombstone)
          const kept = new Set([coverRef && coverRef.asset, ...shotsRef.map(s => s.asset)].filter(Boolean));
          const removed = [];
          for (const old of (existing ? [existing] : [])) {
            if (old.cover && old.cover.asset && !kept.has(old.cover.asset)) removed.push(old.cover.asset);
            for (const s of (old.shots || [])) if (s.asset && !kept.has(s.asset)) removed.push(s.asset);
          }
          markAssetsDeleted(st.state, removed); removedIds.push(...removed);
          st.state.settings.records_author = entry.author;
          const ok = st.save('records-save');
          if (ok === false) {
            rollbackSave(st, entryId, prevEntry, hadEntry, entryApplied, addedAssets, removedIds, newAssetIds);
            toast('저장 공간이 부족해요. 오래된 사진이나 백업을 정리해 주세요.');
            return;
          }
          ui.seg = 'culture'; ui.mode = 'detail'; ui.detailKey = content_key ? 'ck:' + content_key : 'id:' + entryId;
          closeSheet(); // 편집 시트만 닫고 기록장 상세로 돌아간다
          showSavedDetailOnTab();
          toast(existing ? '기록을 수정했어요' : '기록을 저장했어요');
          // v1.2.29 (클로드 2차 검수 반영): 비공개이거나 직전에 비공개였을 때만 서버 비공개 행을 갱신/삭제 표식한다 — 공개 저장은 비공개 테이블을 건드리지 않는다
          if (entry.visibility === 'private' || (prevEntry && prevEntry.visibility === 'private')) {
            try { import('./private-sync.js').then(m => m.pushPrivateItem('entry', entryId, entry, entry.visibility === 'private')).catch(() => {}); } catch (e) {}
          }
          // v1.2.29: 공개→비공개로 옮긴 사진의 공유 Storage 원본 제거(실패하면 path 유지 — pullPrivate 에서 재시도)
          if (entry.visibility === 'private') for (const a of movedAssets) { if (a && a.path) { tryRemoveUploadedAsset(a).then(ok => { if (ok) { try { st.save('media-unshare'); } catch (e) {} } }).catch(() => {}); } }
          // 저장 확정 뒤 백그라운드 업로드 — 성공했을 때만 storage:'supabase'+path를 기록(실패 시 idb 유지)
          for (const job of uploadJobs) {
            const send = (url) => { if (!url) return; tryUploadAsset(job.id, url).then(path => {
              if (!path) return;
              const a = (st.state.culture_assets || []).find(x => x.id === job.id);
              if (!a || a.deleted_at || a.path) return;
              a.storage = 'supabase'; a.path = path;
              try { st.save('media-upload'); } catch (e) {}
            }).catch(() => {}); };
            if (job.url) send(job.url); else getAsset(job.id).then(u => send(u)).catch(() => {});
          }
        } catch (err) {
          console.error('[rakhome] record save failed', err);
          rollbackSave(st, entryId, prevEntry, hadEntry, entryApplied, addedAssets, removedIds, newAssetIds);
          toast('사진을 저장하지 못했어요' + (err && err.code ? ' · ' + photoErrorShort(err) : ''));
        } finally {
          saving = false;
          if (saveBtn) { saveBtn.disabled = false; saveBtn.classList.remove('is-saving'); }
        }
      }
    },
  });
  return sheet;
}

// ── 일기 편집 시트 ───────────────────────────────
export function openDiaryEditor(diary) {
  const st0 = store().state;
  const existing = diary || null;
  const today = todayKST();
  let draft = existing ? JSON.parse(JSON.stringify(existing)) : {
    id: null, title: '', date: today, body: '', author: (((st0.settings.records_self || st0.settings.records_author) === 'wife') ? 'wife' : (((st0.settings.records_self || st0.settings.records_author) === 'me') ? 'me' : null)), photos: [], visibility: 'private',
  };
  if (!Array.isArray(draft.photos)) draft.photos = [];
  // v1.2.29: 새 일기는 🔒 나만 보기(private)가 기본(2026-12-31 사용자 지시) · 기존 일기를 수정할 때는 저장된 원래 공개 범위를 그대로 유지한다
  if (existing) { if (draft.visibility !== 'private') draft.visibility = 'shared'; }
  else if (draft.visibility !== 'shared') draft.visibility = 'private';
  let photosDraft = draft.photos.map(p => ({ asset: p.asset || null, thumb: p.thumb || '', w: p.w || null, h: p.h || null }));
  let photoBusy = false;

  openSheet({
    title: existing ? '일기 수정' : '일기 추가', html: '', wide: true, nested: true, id: 'rec-diary-edit-sheet',
    foot: `<button type="button" class="btn ghost auto" data-rec-dcancel>취소</button>${existing ? '<button type="button" class="btn danger auto" data-rec-ddel>삭제</button>' : ''}<button type="button" class="btn primary" data-rec-dsave>저장</button>`,
    onMount(sheetEl) {
      const q = (sel) => sheetEl.querySelector(sel);
      const bodyHTML = () => `<div class="rec-edit stack">
        <div class="field"><label for="rec-dtitle">제목</label><input class="input" id="rec-dtitle" value="${esc(draft.title || '')}" placeholder="예: 12월 25일의 기록" maxlength="80" autocomplete="off"></div>
        <div class="form-grid">
          <div class="field"><label for="rec-ddate">날짜</label>${dateInputHTML('rec-ddate', draft.date || today, { label: '날짜' })}</div>
        </div>
        <div class="field"><label for="rec-dbody">본문</label><textarea class="input" id="rec-dbody" rows="7" placeholder="오늘 있었던 일·생각을 자유롭게">${esc(draft.body || '')}</textarea></div>
        <div class="field">
          <div class="rec-field-lbl">사진 <span class="tiny muted">(선택 · 최대 ${REC_SHOT_MAX}장 · HEIC 자동 변환)</span></div>
          <div id="rec-dshots-box"></div>
          <input type="file" id="rec-dphotos-file" accept="image/*" multiple class="hidden">
          <div id="rec-dphoto-err" class="mem-photo-err" role="alert" hidden></div>
        </div>
        <div class="card tight rec-author-box">
          <div class="row between wrap" style="gap:6px">
            <span class="small bold">작성자</span>
            <div class="seg rec-author-edit" role="group" aria-label="작성자">${['me', 'wife'].map(k => `<button type="button" class="${draft.author === k ? 'active' : ''}" aria-pressed="${draft.author === k ? 'true' : 'false'}" data-rec-deauthor="${k}"><i class="rec-audot ${k}" aria-hidden="true"></i>${esc(authorName(st0, k))}</button>`).join('')}</div>
          </div>
          <div class="tiny muted mt4">이 기기에서 고른 이름으로 저장돼요</div>
        </div>
        <div class="card tight rec-vis-box">
          ${recSelfAuthor(store().state) ? '' : `<div class="row between wrap" style="gap:6px;margin-bottom:6px"><span class="small bold">이 기기를 쓰는 사람</span><div class="seg rec-self-edit" role="group" aria-label="이 기기를 쓰는 사람">${[['me', 'me'], ['wife', 'wife']].map(([k]) => `<button type="button" class="${draft.author === k ? 'active' : ''}" aria-pressed="${draft.author === k ? 'true' : 'false'}" data-rec-self="${k}">${esc(authorName(store().state, k))}</button>`).join('')}</div></div>`}
          <div class="row between wrap" style="gap:6px">
            <span class="small bold">공개 범위</span>
            <div class="seg rec-vis-edit" role="group" aria-label="공개 범위">${[['shared', '부부 공개'], ['private', '🔒 나만 보기']].map(([k, l]) => `<button type="button" class="${draft.visibility === k ? 'active' : ''}" aria-pressed="${draft.visibility === k ? 'true' : 'false'}" data-rec-devis="${k}">${l}</button>`).join('')}</div>
          </div>
          <div class="tiny muted mt4">🔒 나만 보기는 이 기기 사용자 이름으로 남긴 기록만 — 배우자 기기로는 내려가지 않아요(내 계정 동기화 시 내 기기끼리만 · 사진 원본은 이 기기에만 있고 백업 파일에는 빠져요)</div>
        </div>
      </div>`;
      const renderShots = () => {
        const box = q('#rec-dshots-box'); if (!box) return;
        const tiles = photosDraft.map((s, i) => `<span class="rec-shot-edit"><img src="${esc(s.thumb || '')}" alt="사진 ${i + 1}"><span class="rec-shot-n">${i + 1}</span><button type="button" class="rec-shot-del" data-rec-dshot-del="${i}" aria-label="사진 ${i + 1} 빼기">✕</button></span>`).join('');
        const add = photosDraft.length < REC_SHOT_MAX ? `<button type="button" class="rec-shot-add" data-rec-dphotos-pick aria-label="사진 추가"><span aria-hidden="true">＋</span><span class="tiny">추가</span></button>` : '';
        box.innerHTML = `<div class="rec-shots-edit">${tiles}${add}</div><div class="tiny muted mt4">${photosDraft.length}/${REC_SHOT_MAX}장</div>`;
      };
      const setErr = (msg) => { const el = q('#rec-dphoto-err'); if (!el) return; if (msg) { el.textContent = msg; el.hidden = false; } else { el.textContent = ''; el.hidden = true; } };
      const collect = () => {
        const val = (sel) => { const el = q(sel); return el ? el.value : null; };
        const t = val('#rec-dtitle'); if (t != null) draft.title = t;
        const d = val('#rec-ddate'); if (d != null) draft.date = d;
        const b = val('#rec-dbody'); if (b != null) draft.body = b;
      };
      sheetEl.querySelector('.sheet-body').innerHTML = bodyHTML();
      renderShots();
      sheetEl.addEventListener('input', () => { collect(); });
      sheetEl.addEventListener('click', async (e) => {
        const t = e.target; if (!t || !t.closest) return;
        if (t.closest('[data-rec-dcancel]')) { closeSheet(); return; }
        const sf = t.closest('[data-rec-self]');
        if (sf) {
          // v1.2.29 (클로드 3차 검수 반영): 새 일기 편집창 안에서 '이 기기를 쓰는 사람'을 직접 고르게 한다(쓴 글 유지 · 나만 보기 기본 유지)
          collect();
          const v = sf.dataset.recSelf === 'wife' ? 'wife' : 'me';
          const stt = store(); stt.state.settings.records_self = v;
          if (!existing) draft.author = v;
          try { stt.save('records-self'); } catch (e) {}
          sheetEl.querySelector('.sheet-body').innerHTML = bodyHTML();
          renderShots();
          toast(`이 기기를 쓰는 사람: ${authorName(stt.state, v)}`);
          return;
        }
        const dvi = t.closest('[data-rec-devis]');
        if (dvi) {
          const want = dvi.dataset.recDevis === 'private' ? 'private' : 'shared';
          if (want === 'private' && !recCanPrivate(store().state, draft.author, existing)) { toast("이 기기를 쓰는 사람을 먼저 골라 주세요 — 이 기기 이름으로 남긴 기록만 나만 보기로 할 수 있어요"); return; }
          draft.visibility = want; sheetEl.querySelectorAll('[data-rec-devis]').forEach(b => { const on = b.dataset.recDevis === draft.visibility; b.classList.toggle('active', on); b.setAttribute('aria-pressed', on ? 'true' : 'false'); }); return;
        }
        const ea = t.closest('[data-rec-deauthor]');
        if (ea) {
          draft.author = ea.dataset.recDeauthor === 'wife' ? 'wife' : 'me';
          sheetEl.querySelectorAll('[data-rec-deauthor]').forEach(b => { const on = b.dataset.recDeauthor === draft.author; b.classList.toggle('active', on); b.setAttribute('aria-pressed', on ? 'true' : 'false'); });
          if (draft.visibility === 'private' && !recCanPrivate(store().state, draft.author, existing)) {
            draft.visibility = 'shared';
            sheetEl.querySelectorAll('[data-rec-devis]').forEach(b => { const on = b.dataset.recDevis === 'shared'; b.classList.toggle('active', on); b.setAttribute('aria-pressed', on ? 'true' : 'false'); });
            toast('다른 사람 이름으로는 나만 보기를 고를 수 없어요 — 부부 공개로 바꿨어요');
          }
          return;
        }
        if (t.closest('[data-rec-dphotos-pick]')) { const inp = q('#rec-dphotos-file'); if (inp) inp.click(); return; }
        const sd = t.closest('[data-rec-dshot-del]'); if (sd) { photosDraft.splice(Number(sd.dataset.recDshotDel), 1); renderShots(); return; }
        if (t.closest('[data-rec-dsave]')) { if (photoBusy) { toast('사진을 불러오는 중이에요'); return; } collect(); await save(); return; }
        if (t.closest('[data-rec-ddel]')) {
          confirmSheet({
            title: '일기 삭제', lines: [`<b>${esc(draft.title || '')}</b> 일기를 삭제할까요?`, '사진은 30일 동안 보관한 뒤 정리돼요.'], confirmText: '삭제', tone: 'danger',
            onConfirm: () => {
              const st = store();
              const ex = readDiary(st.state).find(x => x.id === draft.id);
              if (ex) {
                st.state.culture_diary = (st.state.culture_diary || []).filter(x => x.id !== draft.id);
                privBag(st.state).diary = privBag(st.state).diary.filter(x => x.id !== draft.id);
                markAssetsDeleted(st.state, (ex.photos || []).map(p => p.asset).filter(Boolean));
                st.save('diary-del');
                // v1.2.29: 비공개였던 일기면 서버 culture_private 에 삭제 표식(tombstone)을 남긴다 — 실패하면 대기열에 남겨 다음 pull 에서 재전송
                if (ex.visibility === 'private') { try { import('./private-sync.js').then(m => m.deletePrivateItem(st, 'diary', ex.id)).catch(() => {}); } catch (e) {} }
              }
              ui.mode = 'list'; ui.diaryId = null; ui.seg = 'diary';
              setTimeout(() => { reopenAfterDelete(); }, 40);
            },
          });
        }
      });
      sheetEl.addEventListener('change', async (e) => {
        const inp = e.target;
        if (!inp || inp.id !== 'rec-dphotos-file') return;
        const files = [...(inp.files || [])];
        if (!files.length) { try { inp.value = ''; } catch (e0) {} return; }
        photoBusy = true;
        const room = Math.max(0, REC_SHOT_MAX - photosDraft.length);
        const take = files.slice(0, room);
        if (files.length > room) toast(`사진은 최대 ${REC_SHOT_MAX}장까지 담을 수 있어요`);
        for (const f of take) {
          if (!isLikelyImageFile(f)) { setErr('사진 파일만 추가할 수 있어요'); continue; }
          try {
            const out = await processRecordPhoto(f, { maxDim: 1280, quality: 0.74, thumbDim: 240, thumbQuality: 0.62 });
            photosDraft.push({ asset: null, thumb: out.thumb, full: out.full, w: out.w, h: out.h, pending: true });
            setErr('');
          } catch (err) { setErr(photoErrorMessage(err)); toast('사진을 불러오지 못했어요 · ' + photoErrorShort(err)); }
        }
        photoBusy = false; try { inp.value = ''; } catch (e0) {}
        renderShots();
      });

      let saving = false;
      function rollbackDiarySave(st, entryId, prevEntry, hadEntry, entryApplied, addedAssets, removedIds, newAssetIds) {
        if (entryApplied) {
          const sp = st.state.culture_diary || []; const pv = privBag(st.state).diary;
          for (let i = sp.length - 1; i >= 0; i--) if (sp[i] && sp[i].id === entryId) sp.splice(i, 1);
          for (let i = pv.length - 1; i >= 0; i--) if (pv[i] && pv[i].id === entryId) pv.splice(i, 1);
          if (hadEntry && prevEntry) (prevEntry.visibility === 'private' ? pv : sp).push(prevEntry);
          // v1.2.29: 비공개 ID 표시·옮긴 사진 메타도 저장 전 상태로 되돌린다
          if (hadEntry && prevEntry) { const _m = privIds(st.state, 'diary'); if (prevEntry.visibility === 'private') _m[entryId] = 1; else delete _m[entryId]; moveEntryAssets(st.state, entryId, prevEntry.visibility === 'private'); }
          else { delete privIds(st.state, 'diary')[entryId]; }
        }
        const addIds = new Set(addedAssets.map(a => a.id));
        st.state.culture_assets = (st.state.culture_assets || []).filter(a => !addIds.has(a.id));
        // v1.2.29: 나만 보기 일기의 사진 메타(culture_private.assets)도 이번 저장에서 추가한 것만 되돌린다
        const pvAssets = privBag(st.state).assets;
        for (let i = pvAssets.length - 1; i >= 0; i--) if (pvAssets[i] && addIds.has(pvAssets[i].id)) pvAssets.splice(i, 1);
        for (const id of removedIds) { const a = [...(st.state.culture_assets || []), ...privBag(st.state).assets].find(x => x && x.id === id); if (a) { a.deleted_at = null; a.purge_after = null; } }
        try { st.emit('revert'); } catch (e) {}
        for (const id of newAssetIds) { try { deleteAssetBlob(id); } catch (e) {} }
      }
      async function save() {
        if (saving) return;
        const title = String(draft.title || '').trim() || '제목 없는 일기';
        if (draft.author !== 'me' && draft.author !== 'wife') { toast('누구 기록인지 먼저 선택해 주세요'); return; }
        const st = store();
        const now = nowKST();
        const entryId = draft.id || uid('cd');
        let prevEntry = null; let hadEntry = false; let entryApplied = false;
        const newAssetIds = []; const addedAssets = []; const uploadJobs = []; const removedIds = [];
        saving = true;
        const saveBtn = sheetEl ? sheetEl.querySelector('[data-rec-dsave]') : null;
        if (saveBtn) { saveBtn.disabled = true; saveBtn.classList.add('is-saving'); }
        // v1.2.29 (클로드 2차 검수 반영): 이 기기 사용자(records_self)는 설정에서 직접 고른 값만 쓴다 — 「나만 보기」는 그 이름으로 남긴 기록만 허용
        if (draft.visibility === 'private' && !recCanPrivate(st.state, draft.author === 'wife' ? 'wife' : 'me', existing)) {
          toast("이 기기를 쓰는 사람을 먼저 골라 주세요 — 이 기기 이름으로 남긴 기록만 나만 보기로 저장할 수 있어요");
          saving = false; if (saveBtn) { saveBtn.disabled = false; saveBtn.classList.remove('is-saving'); }
          return;
        }
        try {
          const photosRef = [];
          for (const s of photosDraft) {
            if (s.pending && s.full) {
              const id = uid('ast');
              await putAsset(id, s.full, { w: s.w, h: s.h, kind: 'diary', entry_id: entryId });
              newAssetIds.push(id);
              const meta = { id, entry_id: entryId, kind: 'diary', w: s.w, h: s.h, storage: 'idb', path: null, created_at: now, deleted_at: null, purge_after: null };
              addedAssets.push(meta); uploadJobs.push({ id, url: s.full });
              photosRef.push({ asset: id, thumb: s.thumb, w: s.w, h: s.h });
            } else if (s.asset) photosRef.push({ asset: s.asset, thumb: s.thumb, w: s.w || null, h: s.h || null });
          }
          if (addedAssets.length) { if (draft.visibility === 'private') { privBag(st.state).assets.push(...addedAssets); uploadJobs.length = 0; } else st.state.culture_assets.push(...addedAssets); }
          const entry = {
            id: entryId, title, date: textOrNull(draft.date), body: textOrNull(draft.body), photos: photosRef,
            author: draft.author === 'wife' ? 'wife' : 'me', visibility: draft.visibility === 'private' ? 'private' : 'shared',
            created_at: existing && existing.created_at ? existing.created_at : now, updated_at: now,
          };
          const sharedList = st.state.culture_diary || [];
          const privList = privBag(st.state).diary;
          const cur = existing ? readDiary(st.state).find(x => x.id === existing.id) : null;
          prevEntry = cur ? JSON.parse(JSON.stringify(cur)) : null; hadEntry = !!cur;
          if (entry.visibility === 'private') { for (let i = sharedList.length - 1; i >= 0; i--) if (sharedList[i] && sharedList[i].id === entryId) sharedList.splice(i, 1); }
          else { for (let i = privList.length - 1; i >= 0; i--) if (privList[i] && privList[i].id === entryId) privList.splice(i, 1); }
          // v1.2.29 (클로드 검수 반영): 「나만 보기」로 옮긴 ID 표시를 공유 문서에 남기고(병합 되살아남 방지), 이 일기의 사진 메타도 공유↔비공개 영역으로 함께 옮긴다
          { const _m = privIds(st.state, 'diary'); if (entry.visibility === 'private') _m[entryId] = 1; else delete _m[entryId]; }
          const movedAssets = moveEntryAssets(st.state, entryId, entry.visibility === 'private');
          // 비공개→공개: 기기에만 있던 사진을 공유 Storage 로 올리도록 예약 · 공개→비공개: 남은 공유 Storage 원본은 저장 뒤 제거
          if (entry.visibility === 'shared') for (const a of movedAssets) { if (a && !a.path) uploadJobs.push({ id: a.id, url: null }); }
          const curList = entry.visibility === 'private' ? privList : sharedList;
          if (existing) { const i = curList.findIndex(x => x.id === existing.id); if (i >= 0) curList[i] = entry; else curList.push(entry); }
          else curList.push(entry);
          entryApplied = true;
          const kept = new Set(photosRef.map(p => p.asset).filter(Boolean));
          const removed = existing ? (existing.photos || []).map(p => p.asset).filter(a => a && !kept.has(a)) : [];
          markAssetsDeleted(st.state, removed); removedIds.push(...removed);
          st.state.settings.records_author = entry.author;
          const ok = st.save('diary-save');
          if (ok === false) {
            rollbackDiarySave(st, entryId, prevEntry, hadEntry, entryApplied, addedAssets, removedIds, newAssetIds);
            toast('저장 공간이 부족해요. 오래된 사진이나 백업을 정리해 주세요.');
            return;
          }
          ui.seg = 'diary'; ui.mode = 'diary'; ui.diaryId = entryId;
          closeSheet();
          showSavedDetailOnTab();
          toast(existing ? '일기를 수정했어요' : '일기를 저장했어요');
          // v1.2.29 (클로드 2차 검수 반영): 비공개이거나 직전에 비공개였을 때만 서버 비공개 행을 갱신/삭제 표식한다
          if (entry.visibility === 'private' || (prevEntry && prevEntry.visibility === 'private')) {
            try { import('./private-sync.js').then(m => m.pushPrivateItem('diary', entryId, entry, entry.visibility === 'private')).catch(() => {}); } catch (e) {}
          }
          // v1.2.29: 공개→비공개로 옮긴 사진의 공유 Storage 원본 제거(실패하면 path 유지 — pullPrivate 에서 재시도)
          if (entry.visibility === 'private') for (const a of movedAssets) { if (a && a.path) { tryRemoveUploadedAsset(a).then(ok => { if (ok) { try { st.save('media-unshare'); } catch (e) {} } }).catch(() => {}); } }
          for (const job of uploadJobs) {
            const send = (url) => { if (!url) return; tryUploadAsset(job.id, url).then(path => {
              if (!path) return;
              const a = (st.state.culture_assets || []).find(x => x.id === job.id);
              if (!a || a.deleted_at || a.path) return;
              a.storage = 'supabase'; a.path = path;
              try { st.save('media-upload'); } catch (e) {}
            }).catch(() => {}); };
            if (job.url) send(job.url); else getAsset(job.id).then(u => send(u)).catch(() => {});
          }
        } catch (err) {
          console.error('[rakhome] diary save failed', err);
          rollbackDiarySave(st, entryId, prevEntry, hadEntry, entryApplied, addedAssets, removedIds, newAssetIds);
          toast('사진을 저장하지 못했어요' + (err && err.code ? ' · ' + photoErrorShort(err) : ''));
        } finally {
          saving = false;
          if (saveBtn) { saveBtn.disabled = false; saveBtn.classList.remove('is-saving'); }
        }
      }
    },
  });
}
