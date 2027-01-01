// 락홈 v1.2.27 — 「기록장」 에디토리얼 문화 달력 + 폴더블 책 펼침 읽기 뷰
//  · v1.2.26: 문화|일기 세그먼트 · 카테고리 5종 · 상태 4칩 · 작성자 필터 · content_key 작품 1+리뷰 N · 10초 기록 · 사진 자산(IndexedDB/Storage) · 30일 유예 · schema_version 2 가드
//  · v1.2.27: 기록장 안 「목록 | 달력」 토글 — 격자선 없는 에디토리얼 문화 달력(기간 리본 게임·책·드라마 · 하루 포스터 영화·공연·뮤지컬 · 마루부리 월 제목 · 작성자 필터 연동 · 월 요약 · 선택한 날 카드)
//  · v1.2.27: 넓은 화면(≥700px · 갤럭시 폴드 내부 디스플레이)에서 리뷰·일기 상세를 종이책 2쪽 스프레드로 — 왼쪽 표지·작품 메타·스크린샷 / 오른쪽 아이보리 종이 + 제목 마루부리 + 본문 오뮤 다예쁨체 + 책등 그림자 + 쪽 번호
//  · v1.2.29: 새 일기는 🔒 나만 보기(private)가 기본 공개 범위(2026-12-31 사용자 지시 · 기존 일기는 저장된 공개 범위 유지 · 문화 리뷰 기본은 부부 공개 그대로) · 나만 보기 사진 메타(culture_private.assets) 저장 실패 롤백 보완
//  · v1.2.32: 「선호 태그」 한국어 정비 — 조사 제거·활용형/일반어/숫자/제목 조각 제외, 태그·장르 우선 가중(2.5점) · 후기 반복 낱말 0.5점 · buildWordCloud(list, limit)
//  · v1.2.31: 「목록 | 달력 | 분석」 3탭 — 분석(별점 분포 · 플랫폼/연도·재관람 분포 · 선호 태그 워드클라우드 · 취향 기반 추천 5개) · 목록 정렬(최근 수정/기록/입력순 · 별점 · 제목 · 장르) · 목록 상태 필터 제거 · 게임·책·드라마 시작일~종료일 연한 색 연결 바(종료일 없으면 시작일 '시작' 표시)
import {
  esc, uid, todayKST, nowKST, textOrNull, memberName, dateInputHTML, timeInputHTML, currentMonthKST,
  isLikelyImageFile, processRecordPhoto, photoErrorMessage, photoErrorShort, fmtKoDate, fmtKoDateNB,
} from './util.js';
import { openSheet, closeSheet, toast, confirmSheet, resetSheetHistory } from './ui.js';
import { putAsset, getAsset, resolveAsset, deleteAssetBlob, tryUploadAsset, tryRemoveUploadedAsset, markAssetsDeleted } from './media-store.js';
import { openLightbox } from './lightbox.js';
import { searchMeta, candidateToMeta, fetchCoverDraft, META_SOURCE_LABEL, META_GUIDE } from './meta-fetch.js';
import { REC_CATALOG } from './recommend-catalog.js';
import { BABY_GUIDE_STAGES, BABY_GUIDE_SOURCES, BABY_GUIDE_DISCLAIMER, BABY_GUIDE_UPDATED, BABY_GUIDE_BADGE, babyGuideStageFor, babyGuideStageOf } from './baby-guide.js';

export const REC_KINDS = [['game', '게임'], ['movie', '영화'], ['drama', '드라마'], ['anime', '애니메이션'], ['book', '책'], ['show', '공연']]; // v1.2.33: 애니메이션 정식 카테고리 · v1.2.34: 카테고리 칩 라벨 '공연·뮤지컬' → '공연' (뮤지컬은 공연 종류 subtype 으로 유지)
export const REC_KIND_LABEL = { game: '게임', movie: '영화', drama: '드라마', anime: '애니메이션', book: '책', show: '공연' };
export const REC_STATUS = [['done', '완료'], ['doing', '하는 중'], ['paused', '보류'], ['wish', '위시']];
export const REC_STATUS_LABEL = { done: '완료', doing: '하는 중', paused: '보류', wish: '위시' };
export const REC_STATUS_TONE = { done: 'ok', doing: 'accent', paused: 'muted', wish: 'muted' };
export const REC_TAGS = ['액션/RPG', '힐링', '스릴러/추리', '로맨스', 'SF/판타지', '드라마/일상', '다큐/교양', '자기계발', '코미디'];
// v1.2.33 (사용자 지적): 영화·드라마·책·공연 추천 카드·태그에 게임 용어 'RPG'가 섞여 어색하지 않게 — 문맥에 맞게 '액션/RPG' → '액션'으로 보여 준다(게임의 '#액션/RPG'는 그대로 · 취향 매칭용 별칭 '액션'→'액션/RPG'는 유지)
export function recTagLabel(kind, tag) {
  const s = String(tag == null ? '' : tag).trim();
  if (kind === 'game') return s;
  if (s === '액션/RPG' || s === 'RPG') return '액션';
  return s;
}
// 기록장 편집창 태그 칩 — 카테고리에 맞는 라벨(영화 등은 '액션')
export function recTagChoices(kind) { return REC_TAGS.map(t => recTagLabel(kind, t)); }
// 같은 카테고리의 태그 목록을 정리(중복 제거 · 비게임은 '액션/RPG' → '액션')
export function recTagListForKind(kind, tags) { return [...new Set((Array.isArray(tags) ? tags : []).map(t => recTagLabel(kind, t)).filter(Boolean))]; }
export const REC_SHOT_MAX = 6;
// v1.2.36 — 일기·육아일기 사진 장수별(1~6장) 콜라주 레이아웃.
//  · 장수마다 3~4가지(균등 그리드 · 비대칭 매거진 · 상하/좌우 분할 · v1.2.37 엇갈림/brick) · 아이콘 썸네일 칩(rects: 0~100 정사각 좌표)으로 고른다.
//  · 저장 키는 일기 항목의 shots_layout(선택한 레이아웃 id). 값이 없거나 장수가 바뀌면 그 장수의 기본(auto=첫 번째) 레이아웃으로 보여 준다.
export const SHOT_LAYOUTS = {
  1: [
    { id: 'one', label: '한 장', rects: [[0, 10, 100, 80]] },
  ],
  2: [
    { id: 'side', label: '나란히', rects: [[0, 10, 47, 80], [53, 10, 47, 80]] },
    { id: 'stack', label: '위아래', rects: [[0, 4, 100, 43], [0, 53, 100, 43]] },
    { id: 'feature2', label: '비대칭', rects: [[0, 4, 62, 92], [67, 4, 33, 42]] },
  ],
  3: [
    { id: 'bigleft3', label: '좌 크게', rects: [[0, 4, 60, 92], [64, 4, 36, 43], [64, 53, 36, 43]] },
    { id: 'trio', label: '세로 3장', rects: [[0, 10, 30, 80], [35, 10, 30, 80], [70, 10, 30, 80]] },
    { id: 'bigtop3', label: '위 크게', rects: [[0, 4, 100, 46], [0, 54, 47, 42], [53, 54, 47, 42]] },
    { id: 'stagger3', label: '엇갈림', rects: [[0, 4, 47, 36], [53, 4, 47, 92], [0, 45, 47, 51]] },
  ],
  4: [
    { id: 'grid4', label: '2×2', rects: [[0, 4, 47, 43], [53, 4, 47, 43], [0, 53, 47, 43], [53, 53, 47, 43]] },
    { id: 'feature4', label: '좌 크게', rects: [[0, 4, 52, 92], [57, 4, 43, 27], [57, 36.5, 43, 27], [57, 69, 43, 27]] },
    { id: 'bigtop4', label: '위 크게', rects: [[0, 4, 100, 40], [0, 50, 30, 46], [35, 50, 30, 46], [70, 50, 30, 46]] },
    { id: 'brick4', label: '엇갈림', rects: [[0, 4, 47, 36], [53, 4, 47, 51], [0, 45, 47, 51], [53, 60, 47, 36]] },
  ],
  5: [
    { id: 'mosaic5', label: '매거진', rects: [[0, 4, 47, 92], [53, 4, 22, 43], [78, 4, 22, 43], [53, 53, 22, 43], [78, 53, 22, 43]] },
    { id: 'five23', label: '2 + 3', rects: [[0, 4, 47, 43], [53, 4, 47, 43], [0, 53, 30, 43], [35, 53, 30, 43], [70, 53, 30, 43]] },
    { id: 'bigtop5', label: '위 크게', rects: [[0, 4, 100, 38], [0, 48, 22, 48], [26, 48, 22, 48], [52, 48, 22, 48], [78, 48, 22, 48]] },
    { id: 'stagger5', label: '엇갈림', rects: [[0, 4, 47, 52], [53, 4, 47, 29], [0, 60, 47, 36], [53, 37, 47, 36], [53, 77, 47, 19]] },
  ],
  6: [
    { id: 'grid6', label: '3 × 2', rects: [[0, 4, 30, 43], [35, 4, 30, 43], [70, 4, 30, 43], [0, 53, 30, 43], [35, 53, 30, 43], [70, 53, 30, 43]] },
    { id: 'grid6v', label: '2 × 3', rects: [[0, 4, 47, 27], [53, 4, 47, 27], [0, 36.5, 47, 27], [53, 36.5, 47, 27], [0, 69, 47, 27], [53, 69, 47, 27]] },
    { id: 'feature6', label: '매거진', rects: [[0, 4, 46, 92], [52, 4, 48, 27], [52, 36.5, 23, 27], [77, 36.5, 23, 27], [52, 69, 23, 27], [77, 69, 23, 27]] },
    { id: 'brick6', label: '엇갈림', rects: [[0, 4, 47, 27], [53, 4, 47, 19], [0, 35, 47, 23], [53, 27, 47, 38], [0, 63, 47, 33], [53, 69, 47, 27]] },
  ],
};
export function shotLayoutList(n) { return SHOT_LAYOUTS[n] || []; }
// 고른 id 가 그 장수의 레이아웃이면 그대로, 아니면(null·auto·다른 장수값) 기본(auto=첫 번째) 레이아웃을 돌려준다.
export function resolveShotLayout(n, id) {
  const list = SHOT_LAYOUTS[n] || [];
  if (!list.length) return null;
  const hit = list.find(l => l.id === id);
  return hit || list[0];
}
// v1.2.36 — 일기·육아일기 사진 업로드 화질 기준: 소용량(≤1.5MB · 2560px 이하)은 재압축 없이 원본 보존, 고용량(>6MB)은 긴 변 2048px·품질 0.90, 그 밖은 긴 변 2560px·품질 0.92
export const DIARY_PHOTO_SMALL_BYTES = 1.5 * 1024 * 1024;
export function diaryPhotoOpts(file) {
  const sz = Number(file && file.size) || 0;
  const huge = sz > 6 * 1024 * 1024;
  return { maxDim: huge ? 2048 : 2560, quality: huge ? 0.90 : 0.92, thumbDim: 240, thumbQuality: 0.62, preserveSmallBytes: DIARY_PHOTO_SMALL_BYTES };
}
export function shotsLayoutHTML(n, selectedId, opts = {}) {
  const list = SHOT_LAYOUTS[n] || [];
  if (!list.length) return '';
  const cur = resolveShotLayout(n, selectedId);
  const chips = list.map(l => `<button type="button" class="dl-chip${cur && cur.id === l.id ? ' active' : ''}" data-rec-dlayout="${esc(l.id)}" aria-pressed="${cur && cur.id === l.id ? 'true' : 'false'}" aria-label="${esc(l.label)} 레이아웃"><svg class="dl-ico" viewBox="0 0 100 100" aria-hidden="true">${l.rects.map(r => `<rect x="${r[0]}" y="${r[1]}" width="${r[2]}" height="${r[3]}" rx="6"/>`).join('')}</svg><span class="dl-lbl">${esc(l.label)}</span></button>`).join('');
  return `<div class="dl-wrap" role="group" aria-label="사진 레이아웃">${opts.hint === false ? '' : '<div class="dl-title">사진 레이아웃</div>'}<div class="dl-chips">${chips}</div></div>`;
}
export const REC_KIND_TONE = { game: '#8A6A2E', book: '#56705A', drama: '#7A3B45', anime: '#2E5F8A', movie: '#8A4B3A', show: '#6A4C8A' }; // v1.2.27 문화 달력 리본 기본색 — v1.2.31부터 리본은 카테고리별 연한 파스텔(색은 styles.css `.rec-cal-rib.rec-k-*`)
export const REC_CAL_WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토'];
// v1.2.31 — 목록 정렬 기준(localStorage 저장 · 기기 로컬) · 분석 추천
//  · 별점 정렬은 미평가 항목을 항상 맨 뒤로 · 장르 가나다순은 장르/태그 없는 항목을 맨 뒤로(같은 장르 안은 제목 가나다순)
export const REC_SORTS = [
  ['updated', '최근 수정순', '고친 순서'],
  ['date', '본 날짜순', '본 날·끝낸 날 최신순'],
  ['created', '최근 추가순', '처음 적은(추가한) 순서'],
  ['rating_desc', '별점 높은순', '높은 별점부터 · 미평가 맨 뒤'],
  ['rating_asc', '별점 낮은순', '낮은 별점부터 · 미평가 맨 뒤'],
  ['title', '제목 가나다순', '제목 가나다순'],
  ['genre', '장르 가나다순', '장르·태그 가나다순 · 없으면 맨 뒤'],
];
export const REC_SORT_KEY = 'rakhome_rec_sort_v1';
export const REC_REC_MIN_RATED = 3;
export const REC_TARGET_COUNT = 5;
const PERIOD_KINDS = new Set(['game', 'drama', 'anime', 'book']); // 기간형(시작~종료) · 나머지(영화·공연)는 본 날짜 하나 · v1.2.33: 애니메이션은 드라마처럼 시리즈 기간형

function store() { return window.__rakhome.store; }
function fmtRating(r) { return Number(r).toFixed(1); }
// v1.2.36 전역 날짜 표기 통일 — 기록장의 날짜도 `2026. 12. 31.(목)` (저장 ISO 는 그대로)
function dotDate(s) { return /^\d{4}-\d{2}-\d{2}/.test(String(s || '')) ? fmtKoDateNB(String(s).slice(0, 10)) : ''; }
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
  if (e.kind === 'show') return e.subtype || '공연';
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
  if (!st) return { entries: [], diary: [], baby: [], assets: [] };
  if (!st.culture_private || typeof st.culture_private !== 'object') st.culture_private = { entries: [], diary: [], baby: [], assets: [] };
  const b = st.culture_private;
  if (!Array.isArray(b.entries)) b.entries = [];
  if (!Array.isArray(b.diary)) b.diary = [];
  if (!Array.isArray(b.baby)) b.baby = []; // v1.2.33: 「기록 › 육아 › 육아일기」 나만 보기(기기 로컬 · 동기화 문서에 넣지 않음)
  if (!Array.isArray(b.assets)) b.assets = [];
  return b;
}
export function readEntries(st) { return [...((st && st.culture_entries) || []), ...privBag(st).entries]; }
export function readDiary(st) { return [...((st && st.culture_diary) || []), ...privBag(st).diary]; }
// ── v1.2.33 「기록 › 육아」 — 육아일기 (기존 더보기 › 육아수첩의 state.baby_journal.diaries 와 같은 저장소를 쓴다 · 기존 기록 그대로 읽기) ──
export const BABY_DIARY_TAGS = ['준비·임신', '수유', '수면', '기저귀', '체온', '병원·검진', '성장', '메모'];
const BABY_DIARY_TAG_FIX = { '준비/임신': '준비·임신', '준비': '준비·임신', '임신': '준비·임신', '병원/검진': '병원·검진', '병원': '병원·검진', '검진': '병원·검진' };
export function babySharedList(st) {
  if (!st) return [];
  if (!st.baby_journal || typeof st.baby_journal !== 'object') st.baby_journal = {};
  const b = st.baby_journal;
  if (!b.baby || typeof b.baby !== 'object') b.baby = { name: null, due_date: null, birth_date: null, memo: null };
  for (const k of ['diaries', 'growth', 'quick_logs', 'vaccines', 'guide_check']) if (!Array.isArray(b[k])) b[k] = [];
  return b.diaries;
}
// 구버전 육아수첩 일기({ title, date, tags, content, photo }) 와 새 육아일기({ body, photos, tags, author, visibility }) 를 같은 모양으로 읽는다
export function babyNormDiary(d) {
  if (!d || typeof d !== 'object') return null;
  const photos = Array.isArray(d.photos) ? d.photos.filter(x => x && (x.thumb || x.asset)) : (d.photo ? [{ thumb: d.photo, legacy: true }] : []);
  const body = d.body != null ? String(d.body) : (d.content != null ? String(d.content) : '');
  const tags = (Array.isArray(d.tags) ? d.tags : []).map(t => BABY_DIARY_TAG_FIX[String(t || '').trim()] || String(t || '').trim()).filter(Boolean);
  return {
    id: d.id || null, title: d.title || '', date: d.date || '', body, tags,
    author: d.author === 'wife' ? 'wife' : 'me', visibility: d.visibility === 'private' ? 'private' : 'shared',
    photos, created_at: d.created_at || null, updated_at: d.updated_at || d.created_at || null,
  };
}
export function readBabyDiary(st) {
  if (!st) return [];
  const shared = babySharedList(st).map(babyNormDiary).filter(Boolean);
  const priv = privBag(st).baby.map(babyNormDiary).filter(Boolean);
  return [...shared, ...priv];
}
export function recVisOf(e) { return e && e.visibility === 'private' ? 'private' : 'shared'; }
// v1.2.31 (클로드 [높음] 반영): 카테고리 양식으로 적은 추가 정보(플랫폼·극장/OTT·시즌/회차·구절·좌석·캐스트)를 상세·책 펼침·PDF 에서도 보여 준다
export function recMetaExtra(e) {
  const m = (e && e.meta) || {};
  const out = [];
  const val = v => Array.isArray(v) ? v.filter(Boolean).join(' · ') : String(v == null ? '' : v).trim();
  if (!e) return out;
  if (e.kind === 'game' && val(m.platform)) out.push(['플랫폼', val(m.platform).replace(/^(ios|아이폰|아이패드|iphone|ipad)$/i, '모바일')]); // 기존 iOS 값 표시는 모바일로
  if (e.kind === 'movie' && val(m.place)) out.push(['극장/OTT', val(m.place)]);
  if ((e.kind === 'drama' || e.kind === 'anime') && val(m.place)) out.push(['OTT/채널', val(m.place)]);
  if ((e.kind === 'drama' || e.kind === 'anime') && val(m.season)) out.push(['시즌/회차', val(m.season)]);
  if (e.kind === 'book' && val(m.quote)) out.push(['구절', val(m.quote)]);
  if (e.kind === 'show' && val(m.seat)) out.push(['좌석', val(m.seat)]);
  if (e.kind === 'show' && val(m.cast)) out.push(['캐스트', val(m.cast)]);
  return out;
}
// v1.2.29 (클로드 검수 반영) ── 「나만 보기」로 옮긴 ID 표시(id→1 맵) — 공유 문서에 ID만 남겨 상대 기기 병합으로 되살아나지 않게 한다
export function privIds(st, kind) {
  if (!st) return {};
  if (!st.culture_private_ids || typeof st.culture_private_ids !== 'object') st.culture_private_ids = { entries: {}, diary: {} };
  const m = st.culture_private_ids;
  if (!m.entries || typeof m.entries !== 'object' || Array.isArray(m.entries)) m.entries = {};
  if (!m.diary || typeof m.diary !== 'object' || Array.isArray(m.diary)) m.diary = {};
  if (!m.baby || typeof m.baby !== 'object' || Array.isArray(m.baby)) m.baby = {}; // v1.2.33: 육아일기 나만 보기 ID 표시
  return kind === 'diary' ? m.diary : kind === 'baby' ? m.baby : m.entries;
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
// 항목이 달력에서 차지하는 날짜 범위 — 기간형은 started_at~finished_at, 하루형은 watched_at. 상태 wish는 달력에 그리지 않는다
//  v1.2.31: 기간형(게임·책·드라마)은 종료일이 비어 있으면 오늘까지 늘리지 않고 시작일 하루만 `startOnly`(‘시작’)로 표시한다
export function recEntrySpan(e, today) {
  if (!e || e.status === 'wish') return null;
  if (PERIOD_KINDS.has(e.kind)) {
    const s0 = calDateOf(e.started_at) || calDateOf(e.finished_at);
    const f0 = calDateOf(e.finished_at);
    let s = s0, f = f0 || s0;
    if (!s || !f) return null;
    if (f < s) { const t = s; s = f; f = t; }
    return { start: s, end: f, day: false, startOnly: !f0 };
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
        if (sp.end > cur.sp.end) { cur.sp.end = sp.end; cur.startOnly = false; }
        if (!cur.authors.includes(au)) cur.authors.push(au);
        cur.priv = cur.priv && e.visibility === 'private';
      } else {
        cur = { e, key, title: e.title || '', tone: ribbonColor(e), authors: [au], priv: e.visibility === 'private', date: sp.start, sp: { start: sp.start, end: sp.end }, startOnly: !!sp.startOnly };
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
      segs.push({ e: it.e, key: it.key, title: it.title, tone: it.tone, authors: it.authors, priv: it.priv, col0: calDayNum(lo) - wStartNum2, col1: calDayNum(hi) - wStartNum2, clipL: it.sp.start < wStart, clipR: it.sp.end > wEnd, day: false, startOnly: !!it.startOnly && s === f });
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

// ── v1.2.31 목록 정렬 (순수 함수 — 테스트에서 직접 검증) ───────────────────────
export function recSortId() {
  try { const v = localStorage.getItem(REC_SORT_KEY); return REC_SORTS.some(s => s[0] === v) ? v : 'updated'; } catch (e) { return 'updated'; }
}
export function setRecSort(v) {
  if (!REC_SORTS.some(s => s[0] === v)) return false;
  ui.sort = v;
  try { localStorage.setItem(REC_SORT_KEY, v); } catch (e) {}
  return true;
}
export function recSortLabel(v) { const s = REC_SORTS.find(x => x[0] === v); return s ? s[1] : REC_SORTS[0][1]; }
function splitRecTokens(v) {
  if (Array.isArray(v)) return v.flatMap(splitRecTokens);
  return String(v == null ? '' : v).split(/[,\/·|;]+/).map(s => s.trim()).filter(Boolean);
}
// 작품(그릅)의 별점 — 평가한 리뷰(0.5 이상)의 평생, 평가가 없으면 null(정렬 시 항상 맨 뒤)
export function recGroupRating(g) {
  const rated = (g.entries || []).filter(e => Number(e.rating) >= 0.5);
  if (!rated.length) return null;
  return rated.reduce((a, e) => a + Number(e.rating), 0) / rated.length;
}
// 작품(그릅)의 대표 장르 — meta.genres → meta.genre → tags → meta.tags 순서의 첫 값(없으면 '')
export function recGroupGenre(g) {
  const ordered = [g.latest, ...(g.entries || [])].filter(Boolean);
  for (const e of ordered) {
    const m = e.meta || {};
    const fromMeta = [...splitRecTokens(m.genres), ...splitRecTokens(m.genre)];
    if (fromMeta.length) return fromMeta[0];
    if (Array.isArray(e.tags) && e.tags.length) return String(e.tags[0]);
    const mt = splitRecTokens(m.tags);
    if (mt.length) return mt[0];
  }
  return '';
}
// 작품의 가장 늦은 기록 날짜 — 기간형은 종료일(없으면 시작일), 하루형은 본 날짜
export function recGroupSortDate(g) {
  let m = '';
  for (const e of (g.entries || [])) {
    const d = PERIOD_KINDS.has(e.kind) ? (calDateOf(e.finished_at) || calDateOf(e.started_at)) : calDateOf(e.watched_at);
    if (d && d > m) m = d;
  }
  return m;
}
function recGroupCreated(g) {
  let m = '';
  for (const e of (g.entries || [])) {
    const c = String(e.created_at || '');
    if (c > m) m = c;
  }
  return m;
}
export function sortRecGroups(groups, sortId) {
  const id = REC_SORTS.some(s => s[0] === sortId) ? sortId : 'updated';
  const arr = (groups || []).slice();
  const cmpTitle = (a, b) => String((a.latest && a.latest.title) || '').localeCompare(String((b.latest && b.latest.title) || ''), 'ko');
  const byUpdated = (a, b) => String(b.updated || '').localeCompare(String(a.updated || '')) || cmpTitle(a, b);
  if (id === 'updated') return arr.sort(byUpdated);
  if (id === 'date') return arr.sort((a, b) => { const da = recGroupSortDate(a), db = recGroupSortDate(b); if (da && db && da !== db) return db.localeCompare(da); if (da && !db) return -1; if (!da && db) return 1; return byUpdated(a, b); });
  if (id === 'created') return arr.sort((a, b) => { const ca = recGroupCreated(a), cb = recGroupCreated(b); if (ca && cb && ca !== cb) return cb.localeCompare(ca); if (ca && !cb) return -1; if (!ca && cb) return 1; return byUpdated(a, b); });
  if (id === 'rating_desc' || id === 'rating_asc') return arr.sort((a, b) => {
    const ra = recGroupRating(a), rb = recGroupRating(b);
    if (ra == null && rb == null) return byUpdated(a, b);
    if (ra == null) return 1;   // 미평가는 항상 맨 뒤
    if (rb == null) return -1;
    if (ra !== rb) return id === 'rating_desc' ? rb - ra : ra - rb;
    return byUpdated(a, b);
  });
  if (id === 'title') return arr.sort((a, b) => cmpTitle(a, b) || byUpdated(a, b));
  if (id === 'genre') return arr.sort((a, b) => {
    const ga = recGroupGenre(a), gb = recGroupGenre(b);
    if (!ga && !gb) return cmpTitle(a, b) || byUpdated(a, b);
    if (!ga) return 1;          // 장르·태그 없음은 맨 뒤
    if (!gb) return -1;
    return ga.localeCompare(gb, 'ko') || cmpTitle(a, b) || byUpdated(a, b);
  });
  return arr.sort(byUpdated);
}
function sortButtonHTML() {
  const cur = recSortLabel(ui.sort);
  return `<button type="button" class="rec-sort-btn" data-rec-sort-open aria-haspopup="dialog" aria-label="정렬 기준 — 지금 ${esc(cur)}"><span class="rec-sort-k">정렬</span><span class="rec-sort-cur">${esc(cur)}</span><span aria-hidden="true">▾</span></button>`;
}

// ── v1.2.31 기록장 「분석」 — 별점 분포 · 플랫폼/연도·재관람 분포 · 선호 태그 워드클라우드 · 취향 기반 추천 ──
export const REC_PLATFORM_META = [
  ['PC', 'PC', '#2F5D7C'], ['Switch', 'Switch', '#E0625A'], ['PS', 'PS', '#4F7CF7'],
  ['NDS', 'NDS', '#7C6BD6'], ['3DS', '3DS', '#B05AD6'], ['GBA', 'GBA', '#D97706'], ['GBC', 'GBC', '#0E8A8A'], ['Wii', 'Wii', '#8FB3D9'],
  ['Xbox', 'Xbox', '#22A06B'], ['Android', 'Android', '#10B981'], ['Mobile', '모바일', '#8B5CF6'], ['unknown', '미지정', '#9CA3AF'],
];
// v1.2.32: 선호 태그 문법 정비 — 품사가 태그가 아닌 단어('시간'·'게임'·'내용' 등)는 렉시콘·정지어에서 뺀다
const REC_WORD_LEXICON = ['SF', '판타지', '로맨스', '스릴러', '추리', '액션', 'RPG', '힐링', '드라마', '코미디', '공포', '미스터리', '어드벤처', '모험', '오픈월드', '전략', '시뮬레이션', '퍼즐', '음악', '우주', '가족', '성장', '우정', '역사', '전쟁', '문학', '철학', '심리', '과학', '경제', '자기계발', '에세이', '만화', '애니메이션', '수사', '생존', '농장', '인디', '로그라이크', '플랫포머', 'FPS', 'MMORPG', '턴제', '스토리', '사이버펑크', '포스트아포칼립스', '신화', '마법', '청춘', '다큐', '교양', '생산성', '인간관계', '사랑', '이별', '복수', '재난', '서부', '느와르', '히어로', '레이싱', '파티', '수집', '도전', '경영', '투자', '건강', '요리', '여행', '다크 판타지', '메트로배니아', '덱빌딩', 'RTS', 'MOBA', '배틀로얄', '샌드박스'];
const REC_WORD_LEXICON_SET = new Set(REC_WORD_LEXICON.map(w => w.toLowerCase()));
const REC_WORD_STOP = new Set(['그리고', '하지만', '그래서', '정말', '너무', '진짜', '아주', '조금', '많이', '다시', '그냥', '이런', '저런', '그런', '때문', '있는', '없는', '있어요', '없어요', '했다', '한다', '하는', '되는', '되고', '같은', '같아요', '같다', '보다', '부터', '까지', '에서', '으로', '에게', '한테', '그때', '이때', '저때', '그게', '이게', '저게', '우리', '내가', '제가', '뭔가', '누가', '무슨', '어떤', '어느', '매우', '완전', '약간', '거의', '아직', '벌써', '이미', '다른', '모든', '어떻게', '그것', '이것', '저것', '인데', '하고', '해서', '하면', '하여', '되어', '했어요', '였어요', '이에요', '예요', '습니다', '입니다', '보는', '봤다', '봤어요', '좀', '잘', '더', '안', '못', '왜', '뭐', '너', '나', '이거', '그거', '저거', '한번', '때', '것', '수', '거', '등', '및', '후', '전', '중', '내', '외',
  // v1.2.32: 일반어·후기 상투어 — 태그가 아니라 문장 성분인 단어
  '게임', '영화', '시간', '내용', '느낌', '부분', '생각', '사람', '이야기', '정도', '처음', '마지막', '계속', '작품', '플레이', '리뷰', '추천', '사이', '오랜만', '보고', '이상', '이하', '하나', '같이', '여기', '거기', '저기', '서로', '바로', '것도']);
// v1.2.32: 조사가 붙어도 원형을 지킬 명사(고양이·종이·바다·가게 …) — 조사 제거·활용형 판정에서 제외
const REC_WORD_KEEP = new Set(['고양이', '강아지', '종이', '어린이', '호랑이', '달팽이', '지렁이', '곰팡이', '바다', '캐나다', '판다', '가게', '행운', '무한', '유한', '기한', '닌텐도', '레트로', '마이크로', '스테레오', '제로', '트리오', '듀오', '젤다', '사이다']);
// v1.2.32: 명사 뒤 조사 — 긴 것부터 지운다. '하며·하고·해서' 같은 활용 어미는 조사가 아니라 활용형 판정에서 거른다
const REC_WORD_TAIL_MULTI = ['으로부터', '에서부터', '에게서', '한테서', '으로써', '으로서', '처럼', '까지', '부터', '마다', '밖에', '조차', '마저', '커녕', '대로', '만큼', '같이', '이랑', '이나', '든지', '으로', '에서', '에게', '한테'];
const REC_WORD_TAIL_SHORT3 = ['쯤', '뿐', '랑']; // 두 글자 명사 끝에 붙으면 낱말 일부일 수 있어(사랑) 세 글자 이상만 지운다
const REC_WORD_PAST_RE = /(?:았|었|였|했|졌|렸|켰|봤|갔|왔|났|줬|췄|쳤|냈|맸|셨|웠)(?:다|어|어요|네요|군요|습니다|죠|지|고|는데|지만|으면|다가|어서|음|기|네|게|면|서|요)?$/;
const REC_WORD_POLITE_RE = /(?:아요|어요|여요|해요|돼요|예요|이에요|네요|군요|까요|나요|잖아요|거든요|더라고요|는데요|지만요|습니다|입니다|합니다|됩니다|아닙니다|없습니다|있습니다|죠|잖아|구나|는군|는걸|을걸)$/;
const REC_WORD_STEMS = ['재미있', '멋있', '불편하', '행복하', '지루하', '심심하', '복잡하', '단순하', '어울리', '느껴지', '기다리', '시작되', '이어지', '보이', '들리', '느끼', '새롭', '다르', '아쉽', '재밌', '어렵', '쉽', '나쁘', '좋', '같', '있', '없', '많', '적', '크', '작', '싶', '멋지', '예쁘', '귀엽', '힘들', '편하', '즐겁', '기쁘', '슬프', '무섭', '바쁘', '아프', '높', '낮', '길', '짧', '빠르', '느리', '늘', '들', '주', '오', '가', '보', '먹', '알', '모르', '배우', '만들', '쓰', '읽', '살', '찾', '끝나', '나오', '지나', '흐르', '남', '하', '되', '않'];
const REC_WORD_SUFFIXES = ['을게', '으려', '습니다', '습니까', '었던', '는데', '지만', '어서', '다가', '어요', '네요', '군요', '려고', '도록', '니까', '는지', '더라', '잖아', '거든', '고서', '자마자', '거나', '든지', '길래', '기에', '기로', '기엔', '어도', '어야', '지요', '나요', '게요', '으로', '다', '고', '며', '게', '지', '는', '면', '서', '요', '네', '죠', '러', '기', '겠', '었', '았', '였', '어', '은', '을', 'ㄴ', 'ㄹ', '려'];
const REC_WORD_STEM_RE = new RegExp(`(?:${REC_WORD_STEMS.join('|')})(?:${REC_WORD_SUFFIXES.join('|')})$`);
function recHasBatchim(ch) { const c = String(ch || '').codePointAt(0) || 0; return c >= 0xAC00 && c <= 0xD7A3 && (c - 0xAC00) % 28 !== 0; }
function recStripOneParticle(t) {
  if (t.length < 2 || REC_WORD_KEEP.has(t.toLowerCase()) || REC_WORD_LEXICON_SET.has(t.toLowerCase())) return null; // 렉시콘·보호 명사(히어로 등)는 조사를 떼지 않는다
  for (const p of REC_WORD_TAIL_MULTI) if (t.length > p.length && t.endsWith(p)) { const stem = t.slice(0, -p.length); return stem.length >= 2 ? stem : ''; }
  for (const p of REC_WORD_TAIL_SHORT3) if (t.length >= 3 && t.endsWith(p)) { const stem = t.slice(0, -p.length); return stem.length >= 2 ? stem : ''; }
  const ch = t[t.length - 1], hb = recHasBatchim(t[t.length - 2]), stem = t.slice(0, -1), ok = stem.length >= 2 ? stem : '';
  if (ch === '을' || ch === '이' || ch === '은' || ch === '과') { if (hb) return ok; }
  else if (ch === '를' || ch === '가' || ch === '는' || ch === '와') { if (!hb) return ok; }
  else if (ch === '도') { if (t.length >= 3) return ok; } // 두 글자 명사(지도·포도·태도) 보호 · 닌텐도 등은 KEEP · '것도'는 정지어
  else if (ch === '만') { if (t.length >= 3) return ok; }
  else if (ch === '들' || ch === '에' || ch === '의') return ok;
  else if (ch === '로') { if (t.length >= 3) return ok; } // 두 글자 명사(서로·바로) 보호 · 히어로(렉시콘)·레트로(KEEP) 등은 원형 유지
  else if (ch === '야') { if (!hb) return ok; }
  return null;
}
// v1.2.32: 활용형(동사·형용사) 판정 — '없었다·들었다·느껴졌다·아쉽다·않는·하는·많은' 같은 활용형은 태그로 쓰지 않는다
function recIsPredicateWord(t) {
  if (REC_WORD_KEEP.has(t.toLowerCase())) return false;
  if (t.length >= 2 && t.endsWith('다')) return true; // 아쉽다·좋다·같다·많다·싶다 … (바다·캐나다·판다는 KEEP)
  if (REC_WORD_PAST_RE.test(t)) return true;
  if (REC_WORD_POLITE_RE.test(t)) return true;
  if (REC_WORD_STEM_RE.test(t)) return true;
  return false;
}
// v1.2.32: 후기 본문 낱말 하나를 태그로 정리 — 숫자·조사·활용형·일반어를 걷어 낸 뒤 깨끗한 명사만 남긴다(비면 ''). 테스트에서 직접 검증한다
export function recCleanWordToken(raw) {
  let w = String(raw == null ? '' : raw).replace(/^#+/, '').trim();
  if (!w) return '';
  if (/\d/.test(w)) return ''; // '5편을'·'3D'처럼 숫자가 섞인 조각은 태그로 쓰지 않는다
  if (w.length < 2 || w.length > 16) return '';
  if (REC_WORD_STOP.has(w.toLowerCase())) return '';
  let s = w;
  for (let i = 0; i < 2; i++) {
    const st = recStripOneParticle(s);
    if (st == null) break;
    if (!st) return ''; // '것도'·'점이'·'끝을'처럼 조사를 떼면 한 글자만 남는 말은 버린다
    s = st;
    if (REC_WORD_STOP.has(s.toLowerCase())) return ''; // '오랜만에'→'오랜만'→'오랜'처럼 조사를 떼다 일반어가 되면 버린다
  }
  if (s.length < 2 || REC_WORD_STOP.has(s.toLowerCase())) return '';
  if (recIsPredicateWord(s)) return '';
  return s;
}
// v1.2.32: 구조화 태그·장르 필드 정리 — '드라마/일상' 같은 복합 태그는 그대로 두고, 낱말 태그는 recCleanWordToken 으로 다듬는다
function recCleanFieldToken(raw) {
  const t = String(raw == null ? '' : raw).replace(/^#+/, '').trim();
  if (!t) return '';
  if (t.includes('/')) return REC_WORD_STOP.has(t.toLowerCase()) ? '' : t;
  return recCleanWordToken(t);
}
function recWordTitleKey(s) { return String(s || '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ''); }
function recDetectPlatform(s) {
  const t = String(s || '').toLowerCase().trim();
  if (!t) return null;
  // v1.2.31: 휴대기·구기종 인식 — 3DS/GBA/GBC/NDS/Wii 를 Switch 보다 먼저(‘닌텐도 3DS’가 Switch 로 새지 않게)
  if (/3ds/.test(t)) return '3DS';
  if (/gba|게임보이\s?어드밴스|game\s?boy\s?advance/.test(t)) return 'GBA';
  if (/gbc|게임보이\s?컬러|game\s?boy\s?color/.test(t)) return 'GBC';
  if (/\bnds\b|\bdsi\b|닌텐도\s?ds|닌텐도ds/.test(t)) return 'NDS';
  if (/\bwii\b/.test(t)) return 'Wii';
  if (/playstation|플레이스테이션|플스|\bps[2-5p]?\b|\bpsn\b/.test(t)) return 'PS';
  if (/switch|스위치|닌텐도/.test(t)) return 'Switch';
  if (/xbox|엑스박스/.test(t)) return 'Xbox';
  // v1.2.31 사용자 확인(15:02): 이 사용자의 기록에 iOS 게임은 없다 — 아이폰/iOS 라벨은 모두 '모바일'로 묶는다(iOS 버킷 없음 · 이미 가져온 iOS 값도 모바일로 보임)
  if (/\bios\b|아이폰|아이패드|iphone|ipad|앱\s?스토어|모바일|mobile/.test(t)) return 'Mobile';
  if (/android|안드로이드|갤럭시|구글\s?플레이/.test(t)) return 'Android';
  if (/\bpc\b|스팀|steam|윈도우|windows/.test(t)) return 'PC';
  return null;
}
// 게임 기록의 플랫폼 추정 — 명시 필드(meta.platform(s)·device · 미니맵 platform_label) → Steam 출처 → 태그·장르 → 진행 메모·후기 순서로 보고, 아무 단서도 없으면 'unknown'(미지정)
export function recPlatformOf(e) {
  const m = (e && e.meta) || {};
  const ex = [];
  for (const v of [m.platform, m.platforms, m.platform_name, m.device, m.minimap && m.minimap.platform_label]) { if (Array.isArray(v)) v.forEach(x => ex.push(String(x))); else if (v != null) ex.push(String(v)); }
  for (const s of ex) { const p = recDetectPlatform(s); if (p) return p; }
  if (m.source === 'steam') return 'PC';
  const fields = [...(Array.isArray(e.tags) ? e.tags : []), ...splitRecTokens(m.genres), ...splitRecTokens(m.genre), ...splitRecTokens(m.tags)];
  for (const s of fields) { const p = recDetectPlatform(s); if (p) return p; }
  // v1.2.31 (클로드·ChatGPT 검수 반영): 후기·진행 메모 문장에서 플랫폼을 추정하지 않는다 — "PS5로 다시 하고 싶다"·"스위치를 눌러" 같은 문장 오분류 방지
  return 'unknown';
}
export function buildPlatformDist(list) {
  const counts = {};
  for (const e of (list || [])) { const p = recPlatformOf(e); counts[p] = (counts[p] || 0) + 1; }
  const total = (list || []).length;
  if (!total) return null;
  const items = REC_PLATFORM_META.filter(([k]) => counts[k]).map(([key, label, color]) => ({ key, label, color, count: counts[key], pct: Math.round(counts[key] / total * 1000) / 10 }))
    .sort((a, b) => b.count - a.count);
  return { total, items };
}
const REC_YEAR_BUCKETS = ['~1980년대', '1990년대', '2000년대', '2010년대', '2020년대'];
function recYearBucket(y) {
  const n = Number(y);
  if (!Number.isFinite(n) || n < 1880 || n > 2100) return null;
  if (n < 1990) return '~1980년대';
  if (n < 2000) return '1990년대';
  if (n < 2010) return '2000년대';
  if (n < 2020) return '2010년대';
  return '2020년대';
}
export function buildYearDist(list) {
  const counts = {}; let total = 0;
  for (const e of (list || [])) { const b = recYearBucket(e.meta && e.meta.year); if (!b) continue; counts[b] = (counts[b] || 0) + 1; total++; }
  if (!total) return null;
  const items = REC_YEAR_BUCKETS.filter(b => counts[b]).map(b => ({ label: b, count: counts[b], pct: Math.round(counts[b] / total * 1000) / 10 }));
  return { total, items };
}
function recFinishCount(e) { return Math.max(1, parseInt(e.session_no, 10) || 1); }
export function buildRewatchDist(list) {
  const total = (list || []).length; if (!total) return null;
  const rewatch = (list || []).filter(e => recFinishCount(e) >= 2).length;
  return { total, first: total - rewatch, rewatch, pct: Math.round(rewatch / total * 1000) / 10 };
}
function recWorkPlatform(g) { return g.entries.find(e => recPlatformOf(e) !== 'unknown') || g.latest || g.entries[0]; }
function recWorkYear(g) { const e = g.entries.find(x => x.meta && x.meta.year) || g.latest || g.entries[0]; return e && e.meta ? e.meta.year : null; }
// 선호 장르·태그·후기 키워드 — v1.2.32: 필드(태그·장르) 2.5점 > 렉시콘 키워드 1점 > 반복 본문 낱말 0.5점 · 별점 가중치(0.2~1) · 빈도 순 · 기본 상위 20개(글자 크기 12~30px · 투명도 1)
//  · 구조화된 태그·장르가 항상 본문 낱말보다 위에 오고, 본문은 recCleanWordToken 을 통과한 명사만 남긴다
//  · 작품 제목에 들어 있는 낱말은 취향 태그가 아니라 그 작품의 이름이므로 그 기록의 본문에서는 세지 않는다
export function buildWordCloud(list, limit = 20) {
  const maxN = Math.max(1, Math.min(100, parseInt(limit, 10) || 20));
  const map = new Map();
  const add = (word, w, kind) => {
    const clean = String(word || '').replace(/^#+/, '').trim();
    if (!clean || clean.length < 1 || clean.length > 16) return;
    const key = clean.toLowerCase();
    if (REC_WORD_STOP.has(key)) return;
    if (!map.has(key)) map.set(key, { word: clean, count: 0, weight: 0, field: 0, body: 0 });
    const it = map.get(key); it.count += 1; it.weight += w; if (kind === 'field') it.field += w; else it.body += w;
  };
  for (const e of (list || [])) {
    const r = Number(e.rating) || 0;
    const rf = r >= 0.5 ? Math.max(0.2, Math.min(1, r / 5)) : 0.5;
    const m = e.meta || {};
    const fieldToks = [...(Array.isArray(e.tags) ? e.tags : []), ...splitRecTokens(m.genres), ...splitRecTokens(m.genre), ...splitRecTokens(m.tags)];
    for (const t of fieldToks) { const c = recCleanFieldToken(t); if (c) add(c, 2.5 * rf, 'field'); }
    const text = [e.review, e.kind === 'game' ? '' : e.progress_note].filter(Boolean).join(' '); // 게임 progress_note(플레이타임)는 키워드 분석에서 제외
    if (text) {
      const low = text.toLowerCase().replace(/\d+\s*시간/g, ' '); // '2시간 30분' 소요 시간은 키워드 제외
      for (const lw of REC_WORD_LEXICON) {
        const ll = lw.toLowerCase();
        if (low.includes(ll)) {
          let n = 0, i = 0; while ((i = low.indexOf(ll, i)) !== -1) { n++; i += ll.length; }
          for (let k = 0; k < Math.min(n, 3); k++) add(lw, 1 * rf, 'body');
        }
      }
      const titleKey = recWordTitleKey(e.title);
      const cnt = new Map();
      for (const rawTok of text.split(/[^\p{L}\p{N}]+/u)) {
        if (rawTok.length < 2 || rawTok.length > 12 || /^\d+$/.test(rawTok)) continue;
        if (REC_WORD_LEXICON_SET.has(rawTok.toLowerCase())) continue; // 렉시콘에서 이미 센 낱말
        const c = recCleanWordToken(rawTok);
        if (!c) continue;
        const ck = c.toLowerCase();
        if (REC_WORD_LEXICON_SET.has(ck)) continue; // '스토리를'→'스토리'처럼 렉시콘 낱말과 같아지면 두 번 세지 않는다
        if (titleKey && titleKey.includes(recWordTitleKey(c))) continue; // 작품 제목 조각은 태그가 아니다
        const cur = cnt.get(ck); if (cur) cur.n += 1; else cnt.set(ck, { disp: c, n: 1 });
      }
      for (const [k, v] of cnt) if (v.n >= 2) add(v.disp, 0.5 * rf * (v.n - 1), 'body');
    }
  }
  let words = [...map.values()].filter(w => w.weight > 0).sort((a, b) => b.weight - a.weight || b.count - a.count || a.word.localeCompare(b.word, 'ko')).slice(0, maxN);
  const maxW = words.length ? words[0].weight : 1;
  return words.map(w => {
    const ratio = Math.sqrt(Math.max(0, w.weight) / maxW);
    return { word: w.word, count: w.count, weight: Math.round(w.weight * 100) / 100, size: Math.round(12 + 18 * ratio), opacity: 1 }; // v1.2.31 UX: 정보성 텍스트는 투명도 1 고정
  });
}
export function buildCultureAnalysis(entries, opts = {}) {
  const kind = opts.kind || 'all';
  const author = opts.author || 'all';
  // v1.2.31 (클로드 [높음] 반영): 위시(담아 둔 목록)는 분석 수치에서 제외 — 추천의 중복 제외에는 그대로 포함된다
  const list = (entries || []).filter(e => e && e.status !== 'wish' && (kind === 'all' || e.kind === kind) && (author === 'all' || e.author === author));
  // 별점 분포 — 0.5~5.0 · 10단계
  const BUCKETS = [0.5, 1, 1.5, 2, 2.5, 3, 3.5, 4, 4.5, 5];
  const counts = BUCKETS.map(() => 0);
  let ratedCount = 0, sum = 0;
  for (const e of list) {
    const r = Number(e.rating) || 0;
    if (r < 0.5) continue;
    const idx = Math.min(9, Math.max(0, Math.round(r * 2) - 1));
    counts[idx] += 1; ratedCount += 1; sum += BUCKETS[idx];
  }
  const avg = ratedCount ? Math.round((sum / ratedCount) * 10) / 10 : null;
  const maxCount = Math.max(...counts);
  let topIdx = -1;
  if (ratedCount) { for (let i = counts.length - 1; i >= 0; i--) if (counts[i] === maxCount) { topIdx = i; break; } }
  const buckets = BUCKETS.map((rating, i) => ({ rating, count: counts[i], pct: ratedCount ? Math.round(counts[i] / ratedCount * 1000) / 10 : 0, top: i === topIdx }));
  const rating = {
    count: ratedCount, avg, maxCount, top: topIdx >= 0 ? BUCKETS[topIdx] : null, topCount: topIdx >= 0 ? counts[topIdx] : 0, buckets,
    tone: avg == null ? '' : avg >= 4 ? '후하게 주는 편이에요' : avg <= 2.5 ? '깐깐하게 주는 편이에요' : '고르게 주는 편이에요',
  };
  // v1.2.31 분포는 작품(그릅) 기준 — 부부가 같은 작품을 두 번 기록해도 1편으로 센다
  const groups = groupEntries(list);
  const works = groups.length;
  const gameGroups = groups.filter(g => g.latest && g.latest.kind === 'game');
  const nonGameGroups = groups.filter(g => g.latest && g.latest.kind !== 'game');
  const platform = gameGroups.length ? buildPlatformDist(gameGroups.map(recWorkPlatform)) : null;
  let years = null;
  if (kind !== 'game' && nonGameGroups.length) {
    const reps = nonGameGroups.map(recWorkYear).map(y => ({ meta: { year: y } })).filter(e => e.meta.year != null);
    years = buildYearDist(reps);
  }
  let rewatch = null;
  if (kind !== 'game' && nonGameGroups.length) {
    const total = nonGameGroups.length;
    const re = nonGameGroups.filter(g => g.entries.some(e => recFinishCount(e) >= 2)).length;
    rewatch = { total, first: total - re, rewatch: re, pct: Math.round(re / total * 1000) / 10 };
  }
  return { kind, author, total: list.length, works, rating, platform, years, rewatch, words: buildWordCloud(list) };
}
// 후기 키워드 → 카탈로그 태그 별칭 (v1.2.31 클로드 [높음] 반영: '스릴러·추리'로 적은 후기가 '스릴러/추리' 태그와 이어지게)
const REC_KEYWORD_ALIAS = { '스릴러': '스릴러/추리', '추리': '스릴러/추리', 'SF': 'SF/판타지', '판타지': 'SF/판타지', '액션': '액션/RPG', 'RPG': '액션/RPG', '드라마': '드라마/일상', '다큐': '다큐/교양', '교양': '다큐/교양' };
function recCanonToken(t) { const s = String(t == null ? '' : t).trim(); return REC_KEYWORD_ALIAS[s] || REC_KEYWORD_ALIAS[s.toUpperCase()] || s; }
// 내 기록에서 취향 태그·키워드 추출 — 태그 · meta.genres/genre/tags · 후기 속 키워드 렉시콘(별칭은 카탈로그 태그로 정규화 · 게임 플레이타임 메모는 제외)
//  v1.2.32: 필드 태그도 조사·일반어('게임을'·'게임')를 걷어 내고 깨끗한 태그만 남긴다(추천 키워드 매칭의 정확도 유지·향상)
export function recTokensOf(e) {
  const m = (e && e.meta) || {};
  const out = [];
  for (const raw of [...(Array.isArray(e.tags) ? e.tags : []), ...splitRecTokens(m.genres), ...splitRecTokens(m.genre), ...splitRecTokens(m.tags)]) {
    const s = String(raw == null ? '' : raw).trim();
    if (!s) continue;
    const alias = REC_KEYWORD_ALIAS[s] || REC_KEYWORD_ALIAS[s.toUpperCase()];
    if (alias) { out.push(alias); continue; } // '스릴러'→'스릴러/추리' 같은 별칭은 그대로 카탈로그 태그로
    const cleaned = recCleanFieldToken(s);
    if (cleaned) out.push(recCanonToken(cleaned));
  }
  const text = [e.review, e && e.kind === 'game' ? '' : e.progress_note].filter(Boolean).join(' ').toLowerCase().replace(/\d+\s*시간/g, ' '); // '2시간 30분' 같은 소요 시간은 키워드에서 제외
  if (text) for (const lw of REC_WORD_LEXICON) if (text.includes(lw.toLowerCase())) out.push(recCanonToken(lw));
  return out;
}
// 추천 이유 태그 정돈 — 'SF/판타지'와 'SF'처럼 한쪽이 다른 쪽에 포함되는 중복 태그는 긴 쪽만 남긴다
export function recDedupeTags(tags) {
  const arr = [...new Set((tags || []).map(t => String(t || '').trim()).filter(Boolean))];
  const norm = s => s.toLowerCase().replace(/\s+/g, '');
  const seen = new Set();
  return arr.filter(t => {
    const n = norm(t);
    if (seen.has(n)) return false;
    seen.add(n);
    return !arr.some(o => { const m = norm(o); return m !== n && m.includes(n); });
  });
}
const REC_CORE_GENRES = new Set(REC_TAGS);
const REC_DIVERSITY_RECENT = 5;      // 직전에 플레이한 최근 3~5개 게임의 장르·플랫폼을 참고
const REC_DIV_PLATFORM_BONUS = 2.0;  // 다른 플랫폼 우선(가중 — 클로드 검수 반영: ‘다양성 + 취향’ 균형)
const REC_DIV_GENRE_BONUS = 1.5;     // 다른 장르 우선
function recFieldTokens(e) {
  const m = (e && e.meta) || {};
  const out = [];
  for (const v of [e && e.tags, m.genres, m.genre, m.tags]) {
    if (Array.isArray(v)) for (const x of v) out.push(String(x || '').trim());
    else if (v != null) out.push(...splitRecTokens(v));
  }
  return out.filter(Boolean);
}
export function recPlatformFamilies(platforms) {
  const out = new Set();
  for (const p of (Array.isArray(platforms) ? platforms : [platforms])) { const d = recDetectPlatform(p); if (d) out.add(d); }
  return [...out];
}
function recGenreTagsOfTags(tags) {
  const all = (tags || []).map(t => String(t || '').trim()).filter(Boolean);
  const core = all.filter(t => REC_CORE_GENRES.has(t));
  return core.length ? [...new Set(core)] : all.slice(0, 1);
}
// 최근 플레이한 게임(작품 기준 · 최대 5개 · 최신 활동순)의 플랫폼·장르 — 다음 추천에서 '다른 플랫폼 + 다른 장르'를 우선하기 위한 기준
export function recRecentGames(entries, limit = REC_DIVERSITY_RECENT) {
  const games = (entries || []).filter(e => e && e.kind === 'game');
  const groups = groupEntries(games).map(g => ({ g, d: recGroupSortDate(g) || '' }))
    .sort((a, b) => String(b.d).localeCompare(String(a.d)) || String(b.g.updated || '').localeCompare(String(a.g.updated || '')))
    .slice(0, Math.max(0, limit));
  const platforms = new Set(), genres = new Set();
  for (const { g } of groups) {
    const rep = recWorkPlatform(g);
    const p = rep ? recPlatformOf(rep) : 'unknown'; if (p !== 'unknown') platforms.add(p);
    for (const e of g.entries) { for (const t of recFieldTokens(e)) if (REC_CORE_GENRES.has(t)) genres.add(t); }
    const latest = g.latest || g.entries[0];
    const cat = latest ? (REC_CATALOG.game || []).find(c => recNormTitle(c.t) === recNormTitle(latest.title) || (Array.isArray(c.aka) && c.aka.some(a => recNormTitle(a) === recNormTitle(latest.title)))) : null;
    if (cat) for (const t of (cat.tags || [])) if (REC_CORE_GENRES.has(t)) genres.add(t);
  }
  return { count: groups.length, platforms: [...platforms], genres: [...genres], titles: groups.map(x => (x.g.latest || x.g.entries[0] || {}).title || '') };
}
// v1.2.32: 게임 시리즈 이름 — 같은 시리즈(젤다의 전설·포켓몬스터·메탈기어 …)가 추천 5개 안에 두 번 나오지 않게 한다 · 카탈로그 series 를 쓰고, 없으면 제목의 앞부분(콜론 앞)·끝 숫자/판 표기를 뗀 기본명으로 묶는다
export function recGameSeries(c) {
  if (!c) return '';
  if (c.series) return String(c.series).trim().toLowerCase();
  let t = String(c.t || '').trim().split(':')[0];
  t = t.replace(/(?:\s*(?:[0-9]+|[IVX]+|디럭스|리마스터|리메이크|에디션|컬렉션|HD|DX))+$/gi, '').trim();
  return t.toLowerCase();
}
// 분위기 기반 추천 5개 — 해당 카테고리 평점 3건 이상이면 열림 · 이미 기록한 작품(제목 정규화 · content_key · 원제 aka) 자동 제외
//  · 게임: 최근 플레이한 3~5개 게임의 장르·플랫폼을 피해 '다른 플랫폼 + 다른 장르'를 우선순위로 고르고, 5개 안에서도 장르·플랫폼 다양성과 시리즈 중복 0(같은 시리즈 최대 1개)을 지킨다
//  · v1.2.32: 구기종 게임은 공식 리메이크·리마스터 최신판으로 카탈로그에 올라가 있고, 원작 제목(aka)으로 이미 기록했어도 한 것으로 친다
//  · opts.fresh: 주간 신작(data/new_releases.json) 후보 — 취향 태그가 맞을 때만 합류(강제 포함 없음)
export function buildRecommendations(entries, kind, opts = {}) {
  const catalog = REC_CATALOG[kind] || [];
  const fresh = (Array.isArray(opts.fresh) ? opts.fresh : []).filter(x => x && x.t);
  const pool = [...catalog.map(c => ({ ...c, fresh: false })), ...fresh.map(c => ({ ...c, fresh: true }))];
  const author = opts.author || 'all';
  const mine = (entries || []).filter(e => e && e.kind === kind);
  const mineAuthor = mine.filter(e => author === 'all' || e.author === author);
  const rated = mineAuthor.filter(e => Number(e.rating) >= 0.5);
  const base = { kind, isOpen: false, need: REC_REC_MIN_RATED, ratedCount: rated.length, totalRecorded: mine.length, items: [], message: '', supported: pool.length > 0 };
  if (!catalog.length) { base.message = '이 카테고리의 추천 목록은 아직 준비 중이에요'; return base; }
  if (rated.length < REC_REC_MIN_RATED) { base.message = `평점 ${REC_REC_MIN_RATED}건 이상 쌓이면 맞춤 추천 5개가 열려요`; return base; }
  // 취향 키워드 가중치 — 별점 3.0 이상 기록만(3.0→0.5 … 5.0→2.5)
  const taste = new Map();
  const addTaste = (tok, w) => { const k = String(tok || '').trim().toLowerCase(); if (k) taste.set(k, (taste.get(k) || 0) + w); };
  for (const e of rated) {
    const r = Number(e.rating) || 0;
    if (r < 3) continue;
    const w = r - 2.5;
    for (const tok of recTokensOf(e)) addTaste(tok, w);
  }
  // 이미 기록한 작품 제외 (작성자 무관 · 제목 정규화 + content_key + 리메이크 이전 원제 aka)
  const recordedTitles = new Set(mine.map(e => recNormTitle(e.title)).filter(Boolean));
  const recordedKeys = new Set(mine.map(e => String(e.content_key || '')).filter(Boolean));
  const recordedKeyBases = new Set([...recordedKeys].map(k => k.replace(/:\d{4}$/, '')));
  const scored = [];
  for (const c of pool) {
    const nt = recNormTitle(c.t);
    if (!nt || recordedTitles.has(nt)) continue;
    // v1.2.32: 리메이크·리마스터로 올린 항목은 원작 제목(aka)이나 그 content_key 로 기록을 남겼어도 이미 해본 것으로 본다
    if (Array.isArray(c.aka) && c.aka.some(a => { const an = recNormTitle(a); return an && (recordedTitles.has(an) || recordedKeyBases.has('manual:' + kind + ':' + an)); })) continue;
    const ck = recManualKey(kind, c.t, c.y);
    if (ck && recordedKeys.has(ck)) continue;
    let score = 0; const matched = [];
    for (const tag of (c.tags || [])) {
      const w = taste.get(String(tag).toLowerCase()) || 0;
      if (w > 0) { score += w; matched.push({ tag, w }); }
    }
    if (c.fresh && !(score > 0)) continue; // 신작은 취향 태그가 맞을 때만 후보로 합류(강제 포함 없음)
    matched.sort((a, b) => b.w - a.w);
    const tags = Array.isArray(c.tags) ? c.tags : [];
    const platforms = Array.isArray(c.platforms) ? c.platforms : [];
    scored.push({
      t: c.t, y: c.y || null, by: c.by || '', tags, platforms, score, fresh: !!c.fresh,
      matched: recDedupeTags(matched.map(x => x.tag)), content_key: ck,
      coreGenres: recGenreTagsOfTags(tags), platFams: recPlatformFamilies(platforms),
      seriesKey: kind === 'game' ? recGameSeries(c) : '',
    });
  }
  base.isOpen = true;
  if (kind === 'game') {
    const recent = recRecentGames(mine, REC_DIVERSITY_RECENT);
    const hasRecent = recent.platforms.length > 0 || recent.genres.length > 0;
    const usedP = new Set(recent.platforms), usedG = new Set(recent.genres);
    const remaining = scored.slice();
    const picks = [];
    const pickedSeries = new Set();
    while (picks.length < REC_TARGET_COUNT && remaining.length) {
      // v1.2.32: 같은 시리즈는 추천 5개 안에서 최대 1개 — 남은 후보가 이미 고른 시리즈뿐이면 그때만 허용한다
      let idxs = remaining.map((c, i) => i).filter(i => { const sk = remaining[i].seriesKey; return !sk || !pickedSeries.has(sk); });
      if (!idxs.length) idxs = remaining.map((c, i) => i);
      const meta = idxs.map(i => {
        const c = remaining[i];
        // '다른 플랫폼' = 가진 플랫폼이 모두 최근(또는 이미 고른) 플랫폼 밖 — PC·PS5 동시 발매작이 PC만으로 '다른 플랫폼'이 되지 않게
        const platDiff = !!(hasRecent && c.platFams.length > 0 && c.platFams.every(p => !usedP.has(p)));
        const genreDiff = !!(hasRecent && c.coreGenres.length > 0 && c.coreGenres.some(g => !usedG.has(g)));
        return { platDiff, genreDiff, tier: (platDiff ? 1 : 0) + (genreDiff ? 1 : 0), adj: c.score + (platDiff ? REC_DIV_PLATFORM_BONUS : 0) + (genreDiff ? REC_DIV_GENRE_BONUS : 0) };
      });
      // 클로드 2차 검수 [높음] 반영: '다양성 3 + 취향 2' — 앞 3자리는 tier(다른 플랫폼+다른 장르 개수) 우선(같으면 취향 점수), 뒤 2자리는 취향 점수만
      //  → 취향 점수가 기록 수만큼 커져도(예: 액션 200개 1200점) 앞 3자리의 다양성은 유지된다
      const diverseSlot = picks.length < 3;
      let bj = 0;
      for (let j = 1; j < idxs.length; j++) {
        const m = meta[j], b = meta[bj], c = remaining[idxs[j]], p = remaining[idxs[bj]];
        const tieOk = m.adj > b.adj + 1e-9 || (Math.abs(m.adj - b.adj) <= 1e-9 && ((c.y || 0) > (p.y || 0) || ((c.y || 0) === (p.y || 0) && String(c.t).localeCompare(String(p.t), 'ko') < 0)));
        const better = (diverseSlot && m.tier !== b.tier) ? m.tier > b.tier : tieOk;
        if (better) bj = j;
      }
      const bi = idxs[bj];
      const c = remaining.splice(bi, 1)[0];
      c.platFams.forEach(p => usedP.add(p));
      c.coreGenres.forEach(g => usedG.add(g));
      if (c.seriesKey) pickedSeries.add(c.seriesKey);
      picks.push({ ...c, platDiff: meta[bj].platDiff, genreDiff: meta[bj].genreDiff });
    }
    base.recent = { count: recent.count, platforms: recent.platforms, genres: recent.genres };
    base.items = picks.map(c => {
      const reasons = [];
      if (c.platDiff) reasons.push('다른 플랫폼');
      if (c.genreDiff) reasons.push('다른 장르');
      for (const tg of c.matched) { if (reasons.length >= 3) break; reasons.push(tg); }
      if (!reasons.length) reasons.push('명작 큐레이션');
      return { title: c.t, year: c.y, creator: c.by, tags: c.tags, platforms: c.platforms, score: Math.round(c.score * 100) / 100, reasons: recDedupeTags(reasons).slice(0, 3), content_key: c.content_key, fresh: c.fresh };
    });
    return base;
  }
  scored.sort((a, b) => b.score - a.score || (b.y || 0) - (a.y || 0) || String(a.t).localeCompare(String(b.t), 'ko'));
  base.items = scored.slice(0, REC_TARGET_COUNT).map(c => ({
    title: c.t, year: c.y, creator: c.by, tags: c.tags, score: Math.round(c.score * 100) / 100,
    reasons: c.matched.length ? c.matched.slice(0, 2) : ['명작 큐레이션'], content_key: c.content_key, fresh: c.fresh,
  }));
  return base;
}

// ── v1.2.31 주간 신작(data/new_releases.json) — 비동기 조회 · 실패해도 앱은 그대로 ──
export const REC_NEW_RELEASE_KINDS = ['movie', 'game', 'book'];
let newReleases = null; let newReleasesLoading = null; let newReleasesFailed = false;
function sanitizeReleaseList(arr) {
  const out = [];
  for (const it of (Array.isArray(arr) ? arr : []).slice(0, 30)) {
    if (!it || typeof it !== 'object') continue;
    const t = String(it.t || it.title || '').trim().slice(0, 120); if (!t) continue;
    const strList = (v, n, len) => (Array.isArray(v) ? v : []).map(x => String(x || '').trim().slice(0, len)).filter(Boolean).slice(0, n);
    const y = Number(it.y); const year = Number.isFinite(y) && y >= 1880 && y <= 2100 ? Math.round(y) : null;
    const dRaw = String(it.date || '').trim().slice(0, 10);
    let date = '';
    if (/^\d{4}-\d{2}-\d{2}$/.test(dRaw)) { const dt = new Date(dRaw + 'T00:00:00Z'); if (!Number.isNaN(dt.getTime()) && dt.toISOString().slice(0, 10) === dRaw) date = dRaw; } // v1.2.31: 실제 달력 날짜만 통과
    out.push({ t, y: year, by: String(it.by || '').trim().slice(0, 80), date, tags: strList(it.tags, 8, 24), platforms: strList(it.platforms, 6, 16), note: String(it.note || '').trim().slice(0, 140), badge: String(it.badge || '').trim().slice(0, 40) });
  }
  return out;
}
export function parseNewReleases(json) {
  if (!json || typeof json !== 'object' || json.schema !== 'rakhome-new-releases-v1') return null; // v1.2.31: 스키마 확인
  const items = (json.items && typeof json.items === 'object') ? json.items : null;
  if (!items) return null;
  const out = {};
  for (const k of REC_NEW_RELEASE_KINDS) out[k] = sanitizeReleaseList(items[k]);
  if (!out.movie.length && !out.game.length && !out.book.length) return null;
  return { updated_at: String(json.updated_at || '').slice(0, 10), week_label: String(json.week_label || '').slice(0, 40), items: out };
}
export function getNewReleases() { return newReleases; }
export function setNewReleases(v) { newReleases = v ? parseNewReleases(v) : null; newReleasesFailed = false; return newReleases; }
export function resetNewReleasesCache() { newReleases = null; newReleasesFailed = false; newReleasesLoading = null; }
export function loadNewReleases() {
  if (newReleases || newReleasesFailed) return Promise.resolve(newReleases);
  if (newReleasesLoading) return newReleasesLoading;
  newReleasesLoading = fetch('./data/new_releases.json', { cache: 'no-cache' })
    .then(r => (r && r.ok ? r.json() : null))
    .then(j => { const p = parseNewReleases(j); if (p) { newReleases = p; newReleasesFailed = false; } else { newReleasesFailed = true; } return newReleases; })
    .catch(() => { newReleasesFailed = true; return null; })
    .finally(() => { newReleasesLoading = null; });
  return newReleasesLoading;
}

// ── 화면 상태 ───────────────────────────────
//  v1.2.30: 「기록」 탭(전체 화면)이 기본 진입 — 같은 기록장 UI 를 탭 뿌리([data-rec-root])에 그린다.
//  openRecordsSheet(ctx) 는 ctx.switchTab('records') 로 탭을 열고, switchTab 이 없는 환경(레거시)에서만 시트로 연다.
const ui = { seg: 'culture', kind: 'all', author: 'all', status: 'all', mode: 'list', view: 'list', detailKey: null, diaryId: null, babyView: 'diary', babyStage: null, babyDiaryId: null, calMonth: null, calDay: null, q: '', sort: recSortId(), _focusSearch: false };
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
  ui.babyView = 'diary'; ui.babyStage = null; ui.babyDiaryId = null;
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
// v1.2.33: 기능 찾기 등에서 「기록 › 육아」(육아일기 | 육아 가이드)로 바로 들어간다
export function openRecordsBaby(ctx, view = 'diary') {
  ui.seg = 'baby'; ui.babyView = view === 'guide' ? 'guide' : 'diary'; ui.mode = 'list'; ui.detailKey = null; ui.diaryId = null; ui.babyDiaryId = null; ui.q = '';
  keepUiOnEnter = true; // 탭 진입 초기화(resetRecordsUi)를 건너뛰고 육아 화면을 유지한다
  if (ctx && typeof ctx.switchTab === 'function') ctx.switchTab('records');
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
  if (pc) { body.innerHTML = pcHTML(st); restoreSearchFocus(root); afterDetailPaint(root); return; }
  if (ui.mode === 'detail' && ui.detailKey) { body.innerHTML = detailHTML(st); afterDetailPaint(root); return; }
  if (ui.mode === 'diary' && ui.diaryId) { body.innerHTML = diaryDetailHTML(st); afterDetailPaint(root); return; }
  if (ui.mode === 'babyDiary' && ui.babyDiaryId) { body.innerHTML = babyDiaryDetailHTML(st); afterDetailPaint(root); return; }
  if (ui.seg === 'baby') { body.innerHTML = babyHTML(st); restoreSearchFocus(root); return; }
  if (ui.seg === 'diary') { body.innerHTML = diaryListHTML(st); restoreSearchFocus(root); return; }
  if (ui.view === 'calendar') { body.innerHTML = calendarHTML(st); restoreSearchFocus(root); return; }
  if (ui.view === 'analysis') { body.innerHTML = analysisHTML(st); restoreSearchFocus(root); return; }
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
  // v1.2.37: 상세 화면의 표지·스크린샷·일기/육아일기 사진은 썸네일(240px)을 먼저 그리고, IndexedDB/Storage 의 원본 자산을 찾으면 교체한다.
  //  (예전에는 히어로 표지만 교체해서 일기 사진이 240px 썸네일로 흐릿하게 보였다)
  const st = store().state;
  root.querySelectorAll('img[data-asset]').forEach(img => {
    const aid = img.dataset.asset;
    if (!aid) return;
    resolveAsset(st, aid).then(full => { if (full && img.isConnected) img.src = full; }).catch(() => {});
  });
}

// ── 공통 조각 ───────────────────────────────
function segHTML() {
  // v1.2.33: 「육아」 세그먼트 추가 — 문화 | 일기 | 육아 (육아 안에서 육아일기 | 육아 가이드)
  const tab = (k, l) => `<button type="button" role="tab" aria-selected="${ui.seg === k ? 'true' : 'false'}" class="${ui.seg === k ? 'active' : ''}" data-rec-seg="${k}">${l}</button>`;
  return `<div class="seg rec-seg" role="tablist" aria-label="문화·일기·육아">${tab('culture', '문화')}${tab('diary', '일기')}${tab('baby', '육아')}</div>`;
}
function authorSegHTML(st) {
  return `<div class="seg rec-authors" role="group" aria-label="작성자 필터">${[['all', '전체'], ['me', authorName(st, 'me')], ['wife', authorName(st, 'wife')]].map(([k, l]) =>
    `<button type="button" class="${ui.author === k ? 'active' : ''}" aria-pressed="${ui.author === k ? 'true' : 'false'}" data-rec-author="${k}">${k === 'all' ? '전체' : `<i class="rec-audot ${k}" aria-hidden="true"></i>${esc(l)}`}</button>`).join('')}</div>`;
}

function viewSegHTML() {
  const v = ui.view === 'calendar' ? 'calendar' : ui.view === 'analysis' ? 'analysis' : 'list';
  return `<div class="seg rec-viewseg" role="group" aria-label="보기 방식">
    <button type="button" class="${v === 'list' ? 'active' : ''}" aria-pressed="${v === 'list' ? 'true' : 'false'}" data-rec-view="list">목록</button>
    <button type="button" class="${v === 'calendar' ? 'active' : ''}" aria-pressed="${v === 'calendar' ? 'true' : 'false'}" data-rec-view="calendar">달력</button>
    <button type="button" class="${v === 'analysis' ? 'active' : ''}" aria-pressed="${v === 'analysis' ? 'true' : 'false'}" data-rec-view="analysis">분석</button>
  </div>`;
}

function searchBoxHTML() {
  return `<div class="rec-searchbox"><input class="input rec-search" id="rec-search" type="search" value="${esc(ui.q)}" placeholder="제목·후기 검색" aria-label="기록 검색" autocomplete="off" enterkeyhint="search"><button type="button" class="rec-search-clear" data-rec-qclear aria-label="검색어 지우기"${ui.q ? '' : ' hidden'}>✕</button></div>`;
}
function kindChipsHTML() {
  return `<div class="chip-row chip-scroll rec-kinds" role="group" aria-label="카테고리">
      ${[['all', '전체'], ...REC_KINDS].map(([k, l]) => `<button type="button" class="chip${ui.kind === k ? ' active' : ''}" aria-pressed="${ui.kind === k ? 'true' : 'false'}" data-rec-kind="${k}">${esc(l)}</button>`).join('')}
    </div>`;
}
// v1.2.31: 목록 상단의 상태 필터 칩(전체·완료·하는 중·보류·위시) 줄은 사용자 지시로 제거 — status 데이터·편집창 상태 칩은 그대로
// v1.2.39(사용자 요청 · 클로드 협의): 목록에서 "하는 중인 것들만" 1탭으로 보는 토글 하나 — 작성자 줄 오른쪽 빈 공간에 둔다 · 5상태 칩 줄은 되살리지 않는다
//  · 카운트 = 지금 카테고리·작성자·검색 조건에서 '하는 중'만 켰을 때 보일 카드 수 · 목록 보기에서만 노출(withStatus)
function filterControlsHTML(st, withStatus) {
  return `${kindChipsHTML()}
    <div class="rec-filter-row">${authorSegHTML(st)}${withStatus ? doingToggleHTML(st) : ''}</div>`;
}
// '하는 중' 필터에서 보일 작품 묶음의 키 — 작성자로 먼저 거른 기록(검색어 적용 전)의 작품별 최신 회차가 하는 중인 것
//  (전체 작성자면 두 사람 중 누가 마지막으로 손댔든 최신 회차가 하는 중이면 카드 전체를 보여 준다 · 작성자를 고르면 그 사람 상태만으로 판정)
function recDoingKeys(st) {
  const base = readEntries(st).filter(e => (ui.kind === 'all' || e.kind === ui.kind) && (ui.author === 'all' || e.author === ui.author));
  const keys = new Set();
  // v1.2.39(클로드 검수): 작성자별 최신 회차 기준 — 한 사람이 하는 중이면 다른 사람이 나중에 완료를 남겨도 '하는 중'으로 본다(카드 배지와 일치)
  const rank = e => [Number(e.session_no) || 1, String(e.updated_at || e.created_at || '')];
  const newer = (a, b) => { const x = rank(a), y = rank(b); return x[0] !== y[0] ? x[0] > y[0] : x[1] > y[1]; };
  for (const g of groupEntries(base)) {
    const last = {};
    for (const e of g.entries) { const a = e.author === 'wife' ? 'wife' : 'me'; if (!last[a] || newer(e, last[a])) last[a] = e; }
    if (Object.values(last).some(e => e.status === 'doing')) keys.add(g.key);
  }
  return keys;
}
function recDoingCount(st) {
  const q = recQNorm(ui.q);
  const keys = recDoingKeys(st); if (!keys.size) return 0;
  const base = readEntries(st).filter(e => (ui.kind === 'all' || e.kind === ui.kind) && (ui.author === 'all' || e.author === ui.author) && entryMatchesQ(e, q));
  let n = 0; for (const g of groupEntries(base)) if (keys.has(g.key)) n++;
  return n;
}
function doingToggleHTML(st) {
  const n = recDoingCount(st);
  const on = ui.status === 'doing';
  return `<button type="button" class="rec-doing-toggle${on ? ' active' : ''}" data-rec-doing-toggle="1" aria-pressed="${on ? 'true' : 'false'}" aria-label="하는 중인 기록만 보기 · ${n}편"><span class="rec-doing-ico" aria-hidden="true"></span>하는 중 <span class="rec-doing-n">${n}</span></button>`;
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
  let groups = groupEntries(entries.filter(e => (ui.kind === 'all' || e.kind === ui.kind) && (ui.author === 'all' || e.author === ui.author) && entryMatchesQ(e, q)));
  if (ui.status === 'doing') { const keys = recDoingKeys(st); groups = groups.filter(g => keys.has(g.key)); } // v1.2.39: 카드 전체 표시(엔트리 필터 아님)
  groups = sortRecGroups(groups, ui.sort);
  const emptyText = ui.status === 'doing' ? (q ? '하는 중인 기록에는 검색 결과가 없어요' : '하는 중인 기록이 없어요') : (q ? '검색 결과가 없어요' : '기록이 없어요 — [+ 기록]으로 게임·영화·드라마·애니메이션·책·공연을 남겨 보세요');
  return `<div class="rec-list">${groups.map(g => cardHTML(g, st)).join('') || `<div class="empty">${emptyText}</div>`}</div>
    <div class="tiny muted rec-foot">같은 작품은 한 카드로 묶여요 · 카드를 누르면 리뷰를 자세히 볼 수 있어요</div>`;
}
function listHTML(st) {
  return `<div class="rec-wrap">
    <div class="rec-top">${segHTML()}${viewSegHTML()}</div>
    <div class="rec-topline"><div class="rec-stats tiny muted">${esc(listStatsText(st))}</div>${sortButtonHTML()}</div>
    ${activeIsTab ? searchBoxHTML() : ''}
    ${filterControlsHTML(st, true)}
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
  // v1.2.31 UX: 완료 배지는 숨기고 하는 중·보류·위시만 남긴다
  // v1.2.39: 두 사람 상태가 다르면 누가 그 상태인지 적는다(예: 하는 중 · 하늘) — '하는 중만 보기'에서 누가 보는 중인지 알 수 있게
  const stSet = [...new Set(g.entries.map(e => e.status))];
  const stMix = stSet.length > 1;
  const statuses = stSet.filter(s => s !== 'done').map(s => {
    const who = stMix ? [...new Set(g.entries.filter(e => e.status === s).map(e => authorName(st, e.author)))].join('·') : '';
    return `<span class="badge tone-${REC_STATUS_TONE[s] || 'muted'}">${esc(REC_STATUS_LABEL[s] || s)}${who ? ' · ' + esc(who) : ''}</span>`;
  }).join('');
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


// ── v1.2.33 「기록 › 육아」 — 육아일기(기존 육아수첩 저장소) + 육아 가이드 ───────────────
//  · 상단 세그먼트 문화 | 일기 | 육아 → 육아 안에서 육아일기 | 육아 가이드 전환
//  · 육아일기: 작성자·날짜·제목(선택)·본문·사진 최대 6장·태그 칩 · 새 기록 기본 부부 공개(나만 보기 토글)
//  · 기존 더보기 › 육아수첩(baby.js)의 state.baby_journal.diaries·baby 정보를 그대로 읽고 쓴다(데이터 보존 · UI 일원화)
function babySubSegHTML() {
  const v = ui.babyView === 'guide' ? 'guide' : 'diary';
  return `<div class="seg rec-babyseg" role="tablist" aria-label="육아일기·육아 가이드">
    <button type="button" role="tab" aria-selected="${v === 'diary' ? 'true' : 'false'}" class="${v === 'diary' ? 'active' : ''}" data-rec-babyview="diary">육아일기</button>
    <button type="button" role="tab" aria-selected="${v === 'guide' ? 'true' : 'false'}" class="${v === 'guide' ? 'active' : ''}" data-rec-babyview="guide">육아 가이드</button>
  </div>`;
}
function babyInfoBits(st) {
  babySharedList(st);
  const b = (st.baby_journal && st.baby_journal.baby) || {};
  const bits = [];
  if (b.name) bits.push(b.name);
  if (b.birth_date) bits.push('출생 ' + dotDate(b.birth_date));
  else if (b.due_date) bits.push('출생예정 ' + dotDate(b.due_date));
  else if (st.profile && st.profile.expected_due_date) bits.push('출산예정 ' + dotDate(st.profile.expected_due_date));
  return { baby: b, bits };
}
function babyInfoLine(st) {
  const info = babyInfoBits(st);
  return `<div class="rec-babyinfo"><span class="tiny muted grow">👶 ${info.bits.length ? esc(info.bits.join(' · ')) : '아기 정보 미입력 — 임신 준비기 메모로도 써요'}</span><button type="button" class="btn ghost sq rec-babyinfo-btn" data-rec-babyinfo>아기 정보</button></div>`;
}
function babyListBodyHTML(st) {
  const all = readBabyDiary(st);
  const q = recQNorm(ui.q);
  const list = all.filter(d => (ui.author === 'all' || d.author === ui.author) && (!q || recQNorm([d.title, d.body, d.date, ...(d.tags || [])].join(' ')).includes(q)))
    .sort((a, b) => String(b.date || b.updated_at || '').localeCompare(String(a.date || a.updated_at || '')));
  const cards = list.map(d => {
    const p0 = (d.photos || []).find(p => p && p.thumb);
    const excerpt = d.body ? (d.body.length > 70 ? d.body.slice(0, 70) + '…' : d.body) : '';
    const dpriv = d.visibility === 'private';
    const tags = (d.tags || []).slice(0, 4).map(t => `<span class="badge tone-muted">#${esc(t)}</span>`).join('');
    return `<button type="button" class="card rec-card rec-diary-card rec-baby-card${dpriv ? ' rec-card-priv' : ''}" data-rec-bdiary="${esc(d.id)}">
      <span class="rec-cover ${p0 ? '' : 'rec-cover-empty rec-k-baby'}">${p0 ? `<img src="${esc(p0.thumb)}" alt="">` : '<span class="rec-cover-txt">육아</span>'}</span>
      <span class="rec-main">
        <span class="rec-head"><span class="rec-title">${esc(d.title || '제목 없는 육아일기')}</span></span>
        <span class="rec-meta">${esc(dotDate(d.date) || '날짜 미입력')}</span>
        <span class="rec-badges"><span class="badge tone-${d.author === 'wife' ? 'wife' : 'me'}">${esc(authorName(st, d.author))}</span>${dpriv ? '<span class="badge tone-muted">🔒 나만 보기</span>' : '<span class="badge tone-shared">부부 공개</span>'}${(d.photos || []).length ? `<span class="badge tone-muted">사진 ${d.photos.length}</span>` : ''}${tags}</span>
        ${excerpt ? `<span class="rec-excerpt">${esc(excerpt)}</span>` : ''}
      </span>
    </button>`;
  }).join('');
  const empty = q ? '검색 결과가 없어요' : `<div class="empty rec-baby-empty"><b>아직 육아일기가 없어요 — 임신 준비기 메모부터 남겨 보세요</b><br>엽산, 산전검사 예약만 적어 둬도 충분해요.<br>「＋ 기록」을 누르면 바로 쓸 수 있어요.</div>`;
  return `<div class="rec-list">${cards || empty}</div>
    <div class="tiny muted rec-foot">사진 최대 ${REC_SHOT_MAX}장 · 공개 범위는 일기마다 골라요</div>`;
}
function babyGuideHTML(st) {
  const st0 = st || store().state;
  const info = babyInfoBits(st0);
  const autoId = babyGuideStageFor({ baby: info.baby, profile: st0.profile || {}, today: todayKST() });
  const stageId = (ui.babyStage && BABY_GUIDE_STAGES.some(x => x.id === ui.babyStage)) ? ui.babyStage : autoId;
  const stage = babyGuideStageOf(stageId);
  const hasBabyInfo = !!(info.baby && (info.baby.birth_date || info.baby.due_date)) || !!(st0.profile && (st0.profile.expected_due_date || st0.profile.child_stage === 'pregnant'));
  const isAuto = stageId === autoId;
  const chips = BABY_GUIDE_STAGES.map(sg => `<button type="button" class="chip rec-bg-chip${sg.id === stage.id ? ' active' : ''}" aria-pressed="${sg.id === stage.id ? 'true' : 'false'}" data-rec-babystage="${esc(sg.id)}">${esc(sg.short)}</button>`).join('');
  const cards = stage.cards.map((c, i) => `<article class="card tight rec-bg-card${c.badge === '응급' ? ' rec-bg-urgent' : ''}" data-rec-bg-card="${i}">
      <div class="rec-bg-chead"><span class="rec-bg-badge" data-bg-badge="${esc(c.badge)}">${esc(c.badge)}</span><span class="bold small grow">${esc(c.title)}</span></div>
      <div class="small rec-bg-detail">${esc(c.detail)}</div>
      ${c.src && BABY_GUIDE_SOURCES[c.src] ? `<div class="tiny muted rec-bg-src">출처 · ${esc(BABY_GUIDE_SOURCES[c.src].name)}</div>` : ''}
    </article>`).join('');
  const srcKeys = [...new Set(stage.cards.map(c => c.src).filter(k => k && BABY_GUIDE_SOURCES[k]))];
  const srcList = srcKeys.map(k => `<div class="tiny rec-bg-link">· <a href="${esc(BABY_GUIDE_SOURCES[k].url)}" target="_blank" rel="noopener noreferrer">${esc(BABY_GUIDE_SOURCES[k].name)}</a></div>`).join('');
  return `<div class="rec-bg" data-rec-bg-stage="${esc(stage.id)}">
    <div class="chip-row chip-scroll rec-bg-stages" role="group" aria-label="육아 단계">${chips}</div>
    <div class="card soft tight rec-bg-head">
      <div class="rec-bg-name"><span class="bold">${esc(stage.name)}</span><span class="tiny muted">${esc(stage.age_range)}</span>${isAuto && hasBabyInfo ? '<span class="badge tone-accent">지금 단계</span>' : ''}</div>
      <div class="small mt4 rec-bg-summary">${esc(stage.summary)}</div>
    </div>
    <div class="rec-bg-cards">${cards}</div>
    <div class="card danger-soft tight small rec-bg-note"><b>⚠ ${esc(BABY_GUIDE_DISCLAIMER)}</b></div>
    <div class="card tight rec-bg-sources"><div class="small bold">공식 확인 링크</div>${srcList}<div class="tiny muted mt4">기준일 ${esc(BABY_GUIDE_UPDATED)} · 일정·수치는 아이 상태·병원 지침에 따라 달라질 수 있어요. 예방접종 기록은 질병관리청 예방접종도우미에서 확인해요.</div></div>
  </div>`;
}
function babyHTML(st) {
  const bv = ui.babyView === 'guide' ? 'guide' : 'diary';
  const count = bv === 'guide' ? `가이드 ${BABY_GUIDE_STAGES.length}단계` : `${readBabyDiary(st).length}편`;
  return `<div class="rec-wrap rec-baby">
    <div class="rec-top">${segHTML()}<div class="rec-stats tiny muted">${count}</div></div>
    ${activeIsTab && bv === 'diary' ? searchBoxHTML() : ''}
    <div class="rec-baby-sub">${babySubSegHTML()}${babyInfoLine(st)}</div>
    ${bv === 'guide' ? `<div data-rec-baby-guide>${babyGuideHTML(st)}</div>` : `<div class="rec-filter-row">${authorSegHTML(st)}</div><div data-rec-results>${babyListBodyHTML(st)}</div>`}
  </div>`;
}
function babyDiaryDetailHTML(st) {
  const d = readBabyDiary(st).find(x => x.id === ui.babyDiaryId);
  if (!d) return '<div class="empty">육아일기를 찾을 수 없어요</div>';
  if (isWideBook()) return bookBabyDiaryHTML(d, st);
  const photos = d.photos || [];
  const headLine = [d.title || '제목 없는 육아일기', authorName(st, d.author), dotDate(d.date) || '날짜 미입력'].join(' · ');
  return `<div class="rec-wrap rec-detail rec-read">
    <div class="rec-detail-bar rec-read-bar">
      <button type="button" class="btn ghost sq rec-back" data-rec-bback>‹ 목록</button>
      <span class="tiny muted grow rec-crumb">기록장 › 육아 › 육아일기</span>
      <button type="button" class="btn ghost sq rec-del-btn" data-rec-ddetail-del="${esc(d.id)}" data-rec-baby="1" aria-label="육아일기 삭제" title="삭제">🗑</button>
      <button type="button" class="btn soft sq" data-rec-bedit="${esc(d.id)}">수정</button>
    </div>
    <article class="rec-paper rec-paper-diary rec-paper-baby" aria-label="육아일기 읽기">
      <header class="rec-paper-head"><span class="rec-paper-run">${esc(headLine)}</span></header>
      <div class="rec-diary-head">
        <h1 class="rec-diary-title rec-paper-title">${esc(d.title || '제목 없는 육아일기')}</h1>
        <div class="tiny muted mt4 rec-paper-byline">${esc(dotDate(d.date) || '날짜 미입력')} · ${esc(authorName(st, d.author))}${d.visibility === 'private' ? ' · 🔒 나만 보기' : ''}</div>
        ${(d.tags || []).length ? `<div class="row wrap mt6 rec-baby-tags" style="gap:4px">${d.tags.map(t => `<span class="badge tone-muted">#${esc(t)}</span>`).join('')}</div>` : ''}
      </div>
      ${photos.length ? `<div class="rec-shots rec-diary-photos rec-paper-photos rec-collage" data-shots-layout="${esc((resolveShotLayout(photos.length, d.shots_layout) || {}).id || '')}">${photos.map((p, i) => `<button type="button" class="rec-shot" data-rec-bshot="${i}" aria-label="육아일기 사진 ${i + 1} 크게 보기"><img src="${esc(p.thumb || '')}" alt=""${p.asset ? ` data-asset="${esc(p.asset)}"` : ''}><span class="rec-shot-ico" aria-hidden="true">⤢</span></button>`).join('')}</div>` : ''}
      ${d.body ? `<div class="rec-review-text rec-paper-body">${esc(d.body).replace(/\n/g, '<br>')}</div>` : '<div class="rec-paper-body rec-paper-empty">본문이 없어요</div>'}
      <div class="rec-book-pageno rec-paper-pageno" aria-hidden="true">— 1 —</div>
    </article>
    <div class="tiny muted rec-foot">사진을 누르면 크게 볼 수 있어요</div>
  </div>`;
}
function bookBabyDiaryHTML(d, st) {
  const photos = d.photos || [];
  return `<div class="rec-wrap rec-detail rec-detail-book">
    <div class="rec-detail-bar rec-book-bar">
      <button type="button" class="btn ghost sq rec-back" data-rec-bback>‹ 목록</button>
      <span class="tiny muted grow rec-crumb">기록장 › 육아 › 육아일기</span>
      <button type="button" class="btn ghost sq rec-del-btn" data-rec-ddetail-del="${esc(d.id)}" data-rec-baby="1" aria-label="육아일기 삭제" title="삭제">🗑</button>
      <button type="button" class="btn soft sq" data-rec-bedit="${esc(d.id)}">수정</button>
      <button type="button" class="btn primary sq rec-add-top" data-rec-add="1" aria-label="새 기록">+ 기록</button>
    </div>
    <div class="rec-book rec-book-diary" data-rec-book>
      <section class="rec-book-page rec-book-left rec-book-left-photos" aria-label="사진">
        ${photos.length ? `<div class="rec-book-photos${photos.length === 1 ? ' one' : ''} rec-collage" data-shots-layout="${esc((resolveShotLayout(photos.length, d.shots_layout) || {}).id || '')}">${photos.map((p, i) => `<button type="button" class="rec-shot rec-book-photo" data-rec-bshot="${i}" aria-label="육아일기 사진 ${i + 1} 크게 보기"><img src="${esc(p.thumb || '')}" alt=""${p.asset ? ` data-asset="${esc(p.asset)}"` : ''}><span class="rec-shot-ico" aria-hidden="true">⤢</span></button>`).join('')}</div>` : `<div class="rec-book-nophoto">사진 없이 남긴 육아일기예요</div>`}
      </section>
      <section class="rec-book-page rec-book-right" aria-label="육아일기 본문">
        <div class="rec-book-running">육아일기</div>
        <div class="rec-book-scroll">
        <h1 class="rec-book-title">${esc(d.title || '제목 없는 육아일기')}</h1>
        <div class="rec-book-byline"><span class="badge tone-${d.author === 'wife' ? 'wife' : 'me'}">${esc(authorName(st, d.author))}</span><span class="tiny muted">${esc(dotDate(d.date) || '날짜 미입력')}</span>${d.visibility === 'private' ? '<span class="badge tone-muted">🔒 나만 보기</span>' : ''}</div>
        ${(d.tags || []).length ? `<div class="row wrap mt6" style="gap:4px">${d.tags.map(t => `<span class="badge tone-muted">#${esc(t)}</span>`).join('')}</div>` : ''}
        ${d.body ? `<div class="rec-book-body">${esc(d.body).replace(/\n/g, '<br>')}</div>` : '<div class="rec-book-body rec-book-empty">본문이 없어요</div>'}
        <div class="rec-book-pageno" aria-hidden="true">— 1 —</div>
        </div>
      </section>
    </div>
    <div class="tiny muted rec-foot">사진을 누르면 크게 볼 수 있어요 · 책 펼침 뷰는 펼친 화면(700px 이상)에서만 보여요</div>
  </div>`;
}
// 아기 기본 정보 시트 — 기존 육아수첩(state.baby_journal.baby)과 같은 값을 고친다(태명·출생예정일·출생일)
export function openBabyInfoSheet() {
  const st0 = store().state;
  babySharedList(st0);
  const b = st0.baby_journal.baby || {};
  const html = `<div class="stack rec-babyinfo-sheet">
    <div class="form-grid">
      <div class="field"><label for="rec-byname">태명 · 이름 <span class="tiny muted">(선택)</span></label><input class="input" id="rec-byname" value="${esc(b.name || '')}" placeholder="예: 콩이" maxlength="30" autocomplete="off"></div>
      <div class="field"><label for="rec-bydue">출생예정일 <span class="tiny muted">(선택)</span></label>${dateInputHTML('rec-bydue', b.due_date || '', { label: '출생예정일' })}</div>
      <div class="field"><label for="rec-bybirth">출생일 <span class="tiny muted">(태어난 뒤)</span></label>${dateInputHTML('rec-bybirth', b.birth_date || '', { label: '출생일' })}</div>
    </div>
    <div class="tiny muted">출생일이나 예정일을 넣으면 육아 가이드가 지금 단계를 자동으로 골라 줘요. 비워 두면 가이드에서 단계를 직접 고를 수 있어요.</div>
    <button type="button" class="btn primary sq" data-rec-babysave>아기 정보 저장</button>
    <button type="button" class="btn ghost sq" data-rec-open-babyjournal>육아수첩 열기 (성장·예방접종·빠른 기록)</button>
    <div class="tiny muted">예전 육아수첩에 남긴 성장 기록·예방접종 체크·수유·수면 빠른 기록은 여기서 그대로 볼 수 있어요.</div>
  </div>`;
  openSheet({
    title: '아기 정보', html, wide: true, nested: true, id: 'rec-babyinfo-sheet',
    onMount(sheet) {
      sheet.addEventListener('click', (e) => {
        if (e.target.closest('[data-rec-open-babyjournal]')) { closeSheet(); import('./baby.js').then(m => m.openBabyJournalSheet()); return; }
        if (!e.target.closest('[data-rec-babysave]')) return;
        const st = store();
        babySharedList(st.state);
        const val = (id) => { const el = sheet.querySelector('#' + id); return el ? String(el.value || '').trim() : ''; };
        const due = val('rec-bydue') || null, birth = val('rec-bybirth') || null;
        if (due && birth && birth < due) { toast('출생일이 출생예정일보다 빨라요 — 날짜를 확인해 주세요'); return; }
        st.state.baby_journal.baby.name = val('rec-byname') || null;
        st.state.baby_journal.baby.due_date = due;
        st.state.baby_journal.baby.birth_date = birth;
        st.save('baby-info');
        ui.babyStage = null; // 아기 정보가 바뀌면 가이드 단계도 자동 선택으로 되돌린다
        toast('아기 정보를 저장했어요');
        closeSheet();
        repaint();
      });
    },
  });
}

// ── v1.2.30 PC 넓은 화면(≥1024px) 3단 — 좌측 사이드바 · 목록 · 책 펼침/상세 ──
//  v1.2.31: 분석 보기는 사이드바 + 넓은 분석 영역(2열)으로 보여 준다
function pcHTML(st) {
  // v1.2.33: 육아 — PC 넓은 화면에서도 육아일기(3단) · 육아 가이드(사이드 + 넓은 본문)를 그대로 보여 준다
  const babySub = ui.seg === 'baby' ? babySubSegHTML() : '';
  const sideBase = `<aside class="rec-pc-side" aria-label="기록장 메뉴">
      <div class="rec-pc-sidebox">${segHTML()}${ui.seg === 'culture' ? viewSegHTML() : ''}${babySub}</div>
      ${searchBoxHTML()}
      ${ui.seg === 'culture' ? filterControlsHTML(st, ui.view === 'list') : (ui.seg === 'baby' ? (ui.babyView === 'guide' ? '' : `<div class="rec-filter-row">${authorSegHTML(st)}</div>`) : `<div class="rec-filter-row">${authorSegHTML(st)}</div>`)}
      <div class="tiny muted rec-pc-tip">Ctrl+K 검색 · Alt+N 새 기록</div>
    </aside>`;
  if (ui.seg === 'culture' && ui.view === 'analysis') {
    return `<div class="rec-pc rec-pc-analysis">
    ${sideBase}
    <section class="rec-pc-analysis-main" aria-label="기록 분석">${analysisHTML(st, true)}</section>
  </div>`;
  }
  if (ui.seg === 'baby' && ui.babyView === 'guide') {
    return `<div class="rec-pc rec-pc-analysis">
    ${sideBase}
    <section class="rec-pc-analysis-main rec-pc-baby-guide" aria-label="육아 가이드">${babyGuideHTML(st)}</section>
  </div>`;
  }
  let right = '';
  if (ui.mode === 'detail' && ui.detailKey) {
    const g = findGroup(st, ui.detailKey);
    right = g ? bookDetailHTML(g, st) : '<div class="empty">기록을 찾을 수 없어요</div>';
  } else if (ui.mode === 'diary' && ui.diaryId) {
    const d = readDiary(st).find(x => x.id === ui.diaryId);
    right = d ? bookDiaryHTML(d, st) : '<div class="empty">일기를 찾을 수 없어요</div>';
  } else if (ui.mode === 'babyDiary' && ui.babyDiaryId) {
    const d = readBabyDiary(st).find(x => x.id === ui.babyDiaryId);
    right = d ? bookBabyDiaryHTML(d, st) : '<div class="empty">육아일기를 찾을 수 없어요</div>';
  } else {
    right = `<div class="rec-pc-empty"><div class="bold">기록을 골라 주세요</div><div class="tiny muted mt4">가운데 목록에서 작품을 누르면 여기에 펼쳐 보여요.<br>Ctrl+K 검색 · Alt+N 새 기록</div></div>`;
  }
  let mid;
  if (ui.seg === 'baby') mid = `<div class="rec-wrap rec-pc-listwrap"><div class="rec-babyinfo rec-pc-babyinfo">${babyInfoLine(st)}</div><div data-rec-results>${babyListBodyHTML(st)}</div></div>`;
  else if (ui.seg === 'diary') mid = `<div class="rec-wrap rec-pc-listwrap"><div class="rec-stats tiny muted">${readDiary(st).length}편</div><div data-rec-results>${diaryBodyHTML(st)}</div></div>`;
  else if (ui.view === 'calendar') mid = calendarHTML(st, true);
  else mid = `<div class="rec-wrap rec-pc-listwrap"><div class="rec-topline"><div class="rec-stats tiny muted">${esc(listStatsText(st))}</div>${sortButtonHTML()}</div><div data-rec-results>${listBodyHTML(st)}</div></div>`;
  return `<div class="rec-pc">
    ${sideBase}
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
// v1.2.31 문화 달력 기간 바 — 카테고리별 연한 파스텔(색은 CSS .rec-cal-rib.rec-k-*). 종료일 없는 기록은 시작일 하루만 ‘시작’ 칩
function calRibbonHTML(r, st) {
  const priv = !!r.priv;
  const authors = Array.isArray(r.authors) && r.authors.length ? r.authors : ['me'];
  const left = (r.col0 / 7) * 100, width = ((r.col1 - r.col0 + 1) / 7) * 100;
  const kind = (r.e && r.e.kind) || 'game';
  const startOnly = !!r.startOnly;
  const cls = `rec-cal-rib rec-k-${kind}${priv ? ' priv' : ''}${r.clipL ? ' clip-l' : ''}${r.clipR ? ' clip-r' : ''}${startOnly ? ' start-only' : ''}${r.e && r.e.status === 'doing' ? ' doing' : ''}`;
  const style = `left:calc(${left.toFixed(4)}% + 2px);width:calc(${width.toFixed(4)}% - 4px);top:${r.lane * 22}px;`;
  const dots = authors.map(a => `<i class="rec-cal-dot ${a === 'wife' ? 'wife' : 'me'}" aria-hidden="true"></i>`).join('');
  const label = startOnly ? '시작' : (r.title || '제목 없음');
  const aria = startOnly ? `${r.title || '기록'} · 시작 (종료일 미입력)` : (r.title || '기록');
  return `<button type="button" class="${cls}" style="${style}" data-rec-open="${esc(r.key)}" data-rec-cal-rib="${esc(r.key)}"${startOnly ? ' data-start-only="1"' : ''} aria-label="${esc(aria)}" title="${esc(aria)}"><span class="rec-cal-dots">${dots}</span><span class="rec-cal-ribt">${priv ? '🔒 ' : ''}${esc(label)}</span></button>`;
}
function calDayCellHTML(d, sel) {
  const p0 = d.posters[0] || null;
  const thumb = p0 && p0.cover ? recCoverThumb(p0.cover) : '';
  const pAuthors = p0 && p0.authors ? [...p0.authors] : [];
  const cls = `rec-cal-day${d.inMonth ? '' : ' out'}${d.isToday ? ' today' : ''}${sel === d.date ? ' sel' : ''}${p0 ? ' has-poster' : ''}`;
  return `<button type="button" class="${cls}" data-rec-cal-day="${d.date}"${d.inMonth ? '' : ' disabled aria-hidden="true"'} aria-label="${fmtKoDateNB(d.date)}${d.posters.length ? ` · ${d.posters.length}편` : ''}"${sel === d.date ? ' aria-pressed="true"' : ''}>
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
    <div class="rec-cal-legend tiny muted"><span><i class="rec-cal-lg-bar" aria-hidden="true">기간</i>게임·책·드라마·애니(연한 색)</span><span><i class="rec-cal-lg-start" aria-hidden="true">시작</i>종료일 미입력</span><span><i class="rec-cal-lg-poster" aria-hidden="true"></i>하루(영화·공연·뮤지컬)</span><span>🔒 나만 보기</span></div>
    <div class="card rec-cal-summary">
      <div class="row between"><span class="small bold">${cal.monthNum}월 ${s.done}편 완료${s.avg != null ? ` · 평균 ★ ${s.avg.toFixed(1)}` : ''}</span><span class="tiny muted">이번 달 요약</span></div>
      ${badges ? `<div class="rec-cal-badges">${badges}</div>` : ''}
    </div>
    ${sel ? `<div class="rec-cal-daylist"><div class="tiny muted rec-cal-daylbl">${esc(dotDate(sel))}</div>${dayCards || '<div class="empty">이 날의 기록이 없어요</div>'}<button type="button" class="btn ghost block rec-cal-addstart" data-rec-cal-add-start="${esc(sel)}">＋ ${esc(dotDate(sel))}에 시작한 게임·책·드라마 기록</button></div>` : ''}
    <div class="tiny muted rec-foot">기간 바는 게임·책·드라마·애니메이션 — 시작일~종료일을 연한 색으로 이어요 · 종료일이 없으면 시작일 하루만 ‘시작’ · 하루 포스터는 영화·공연·뮤지컬</div>
  </div>`;
}

// ── v1.2.31 「분석」 화면 — 라이트/다크 대비 · 외부 라이브러리 없이 순수 SVG/HTML/CSS ──
function analysisFilterHTML(st) {
  return `<div class="rec-an-filters">${kindChipsHTML()}<div class="rec-filter-row">${authorSegHTML(st)}</div></div>`;
}
function donorStrokeDash(items, total) {
  let acc = 0;
  return items.map(it => {
    const pct = Math.max(0.01, it.count / total * 100);
    const c = `<circle cx="21" cy="21" r="15.9155" fill="none" stroke="${it.color}" stroke-width="7" stroke-dasharray="${pct.toFixed(2)} ${(100 - pct).toFixed(2)}" stroke-dashoffset="${(25 - acc).toFixed(2)}"></circle>`;
    acc += pct; return c;
  }).join('');
}
function donutSVG(items, total, cap, label) {
  return `<svg class="rec-donut" viewBox="0 0 42 42" role="img" aria-label="${esc(label)}"><circle cx="21" cy="21" r="15.9155" fill="none" stroke="var(--s2)" stroke-width="7"></circle>${donorStrokeDash(items, total)}<text x="21" y="21.6" text-anchor="middle" class="rec-donut-num">${total}</text><text x="21" y="25.4" text-anchor="middle" class="rec-donut-cap">${esc(cap)}</text></svg>`;
}
function distLegendHTML(items) {
  return `<ul class="rec-dist-legend">${items.map(it => `<li><i class="rec-dist-dot" style="background:${it.color}" aria-hidden="true"></i><span class="rec-dist-lbl">${esc(it.label)}</span><span class="rec-dist-val">${it.count} <small>(${it.pct}%)</small></span></li>`).join('')}</ul>`;
}
function distCardsHTML(an) {
  const cards = [];
  if (an.platform) {
    cards.push(`<section class="card rec-an-card rec-an-platform" aria-label="플랫폼 분포">
      <div class="rec-an-chead"><h2 class="rec-an-title">플랫폼 분포</h2><span class="tiny muted">게임 ${an.platform.total}편 · 태그·메타에서 추정</span></div>
      <div class="rec-dist-grid"><div class="rec-dist-chart">${donutSVG(an.platform.items, an.platform.total, '게임', `게임 플랫폼 분포 — ${an.platform.items.map(x => `${x.label} ${x.count}편`).join(', ')}`)}</div>${distLegendHTML(an.platform.items)}</div>
    </section>`);
  }
  if (an.years) {
    cards.push(`<section class="card rec-an-card rec-an-years" aria-label="연도 분포">
      <div class="rec-an-chead"><h2 class="rec-an-title">연도 분포</h2><span class="tiny muted">${an.kind === 'all' ? '영화·드라마·애니·책·공연 ' : ''}연도가 있는 기록 ${an.years.total}편</span></div>
      <div class="rec-year-bars">${an.years.items.map(y => `<div class="rec-year-row"><span class="rec-year-lbl">${esc(y.label)}</span><span class="rec-year-track"><span class="rec-year-bar" style="width:${Math.max(4, y.pct)}%"></span></span><span class="rec-year-val">${y.count}편</span></div>`).join('')}</div>
    </section>`);
  }
  if (an.rewatch) {
    const r = an.rewatch;
    const items = [{ label: '1회', count: r.first, color: '#94A3B8' }, { label: '2회 이상', count: r.rewatch, color: '#D97706' }].filter(x => x.count > 0);
    cards.push(`<section class="card rec-an-card rec-an-rewatch" aria-label="재관람·재독 분포">
      <div class="rec-an-chead"><h2 class="rec-an-title">재관람 · 재독 분포</h2><span class="tiny muted">회차 2 이상 기록 ${r.rewatch}편 (${r.pct}%)</span></div>
      <div class="rec-dist-grid"><div class="rec-dist-chart">${donutSVG(items, r.total, '기록', `재관람·재독 분포 — 1회 ${r.first}편, 2회 이상 ${r.rewatch}편`)}</div>${distLegendHTML(items.map(x => ({ ...x, pct: Math.round(x.count / r.total * 1000) / 10 })))}</div>
    </section>`);
  }
  return cards.length ? `<div class="rec-an-distgrid">${cards.join('')}</div>` : '';
}
function recItemHTML(it, kind) {
  const key = `${kind}:${recNormTitle(it.title)}`;
  const plat = kind === 'game' && Array.isArray(it.platforms) && it.platforms.length ? `<span class="rec-rec-plats tiny muted">${esc(it.platforms.join(' · '))}</span>` : '';
  return `<div class="rec-rec-item" data-rec-rec-item="${esc(key)}"${it.fresh ? ' data-rec-fresh="1"' : ''}>
    <div class="rec-rec-main">
      <div class="rec-rec-name"><span class="rec-rec-t">${esc(it.title)}</span><span class="rec-rec-y tiny muted">${esc([it.year, it.creator].filter(Boolean).join(' · '))}</span>${plat}</div>
      <div class="rec-rec-reason">${it.reasons.map(t => `<span class="badge tone-accent${String(t).startsWith('다른 ') ? ' rec-reason-diff' : ''}">#${esc(recTagLabel(kind, t))}</span>`).join('')}</div>
    </div>
    <button type="button" class="btn soft rec-rec-wish" data-rec-wish-add data-rec-wish-kind="${esc(kind)}" data-rec-wish-title="${esc(it.title)}" data-rec-wish-year="${it.year || ''}" data-rec-wish-by="${esc(it.creator || '')}" data-rec-wish-tags="${esc(recTagListForKind(kind, it.tags).join('|'))}" data-rec-wish-platforms="${esc((it.platforms || []).join('|'))}">＋ 위시에 담기</button>
  </div>`;
}
function recsHTML(recs) {
  const head = `<div class="rec-an-recs-head"><h2 class="rec-an-title">취향 기반 추천</h2><span class="tiny muted">내 기록의 태그·키워드와 맞춘 큐레이션 · 이미 기록한 작품은 빼요</span></div>`;
  if (!recs.length) return `<section class="rec-an-recs" aria-label="취향 기반 추천">${head}<div class="card rec-an-card"><div class="empty">드라마·애니메이션·공연·뮤지컬은 추천 목록이 아직 없어요 — 게임·영화·책을 고르면 맞춤 추천 5개가 보여요</div></div></section>`;
  return `<section class="rec-an-recs" aria-label="취향 기반 추천">${head}${recs.map(r => `<div class="card rec-an-card rec-rec-block" data-rec-rec-kind="${esc(r.kind)}">
    <div class="rec-an-chead"><h3 class="rec-rec-title">${esc(REC_KIND_LABEL[r.kind])} 추천 ${REC_TARGET_COUNT}</h3><span class="tiny muted">평점 ${r.ratedCount}건 기준</span></div>
    ${r.isOpen ? `<div class="rec-rec-list">${r.items.map(it => recItemHTML(it, r.kind)).join('')}</div>`
      : `<div class="rec-rec-lock"><div class="rec-rec-lockmsg">${esc(r.message)} <span class="tiny muted">(지금 ${r.ratedCount}건)</span></div><div class="rec-rec-lockbar" aria-hidden="true"><span style="width:${Math.min(100, Math.round(r.ratedCount / r.need * 100))}%"></span></div></div>`}
  </div>`).join('')}</section>`;
}
function analysisKindText(kind) { return kind === 'all' ? '전체' : (REC_KIND_LABEL[kind] || kind); }
function newReleaseItemHTML(it, kind, isRecorded) {
  const metaBits = [it.date ? fmtKoDate(it.date, false) : '', it.y ? String(it.y) : '', it.by].filter(Boolean).join(' · ');
  const tags = recDedupeTags(recTagListForKind(kind, it.tags || [])).slice(0, 4);
  const has = typeof isRecorded === 'function' ? isRecorded(it) : !!isRecorded;
  const btn = has ? '<button type="button" class="btn soft rec-rec-wish is-added" disabled>✓ 기록장에 있음</button>'
    : `<button type="button" class="btn soft rec-rec-wish" data-rec-wish-add data-rec-wish-kind="${esc(kind)}" data-rec-wish-title="${esc(it.t)}" data-rec-wish-year="${it.y || ''}" data-rec-wish-by="${esc(it.by || '')}" data-rec-wish-tags="${esc(recTagListForKind(kind, it.tags).join('|'))}" data-rec-wish-platforms="${esc((it.platforms || []).join('|'))}">＋ 위시에 담기</button>`;
  return `<div class="rec-rec-item rec-new-item" data-rec-new-item="${esc(kind + ':' + it.t)}">
    <div class="rec-rec-main">
      <div class="rec-rec-name"><span class="rec-rec-t">${esc(it.t)}</span>${it.badge ? `<span class="badge tone-ok rec-new-badge">${esc(it.badge)}</span>` : ''}<span class="rec-rec-y tiny muted">${esc(metaBits)}</span></div>
      ${it.note ? `<div class="rec-new-note tiny muted">${esc(it.note)}</div>` : ''}
      ${tags.length ? `<div class="rec-rec-reason">${tags.map(t => `<span class="badge tone-muted">#${esc(t)}</span>`).join('')}</div>` : ''}
    </div>
    ${btn}
  </div>`;
}
function newReleasesHTML(st) {
  const kinds = ui.kind === 'all' ? REC_NEW_RELEASE_KINDS : (REC_NEW_RELEASE_KINDS.includes(ui.kind) ? [ui.kind] : []);
  if (!kinds.length) return '';
  const nr = newReleases;
  const head = `<div class="rec-an-recs-head"><h2 class="rec-an-title">이번 주 신작</h2><span class="tiny muted">${nr && nr.updated_at ? esc(fmtKoDate(String(nr.updated_at).slice(0, 10), false)) + ' 기준 · ' : ''}영화 · 게임 · 책 — 새로 나온 작품</span></div>`;
  if (!nr) return `<section class="rec-an-new" data-rec-new-releases aria-label="이번 주 신작">${head}<div class="card rec-an-card"><div class="empty">${newReleasesFailed ? '신작 소식을 불러오지 못했어요' : '이번 주 신작을 불러오는 중…'}</div></div></section>`;
  const all = readEntries(st);
  const blocks = kinds.filter(k => nr.items[k] && nr.items[k].length).map(k => {
    const recorded = new Set(all.filter(e => e.kind === k).map(e => recNormTitle(e.title)).filter(Boolean));
    const recKeys = new Set(all.filter(e => e.kind === k).map(e => String(e.content_key || '')).filter(Boolean));
    const hit = it => recorded.has(recNormTitle(it.t)) || recKeys.has(recManualKey(k, it.t, it.y) || '');
    return `<div class="card rec-an-card rec-new-block" data-rec-new-kind="${esc(k)}">
    <div class="rec-an-chead"><h3 class="rec-rec-title">${esc(REC_KIND_LABEL[k])} 신작</h3><span class="tiny muted">${nr.items[k].length}편</span></div>
    <div class="rec-rec-list">${nr.items[k].map(it => newReleaseItemHTML(it, k, hit)).join('')}</div>
  </div>`;
  });
  return `<section class="rec-an-new" data-rec-new-releases aria-label="이번 주 신작">${head}${blocks.join('') || '<div class="card rec-an-card"><div class="empty">이번 주 신작 소식이 아직 없어요</div></div>'}</section>`;
}
function analysisHTML(st, pcMode) {
  const entries = readEntries(st);
  const an = buildCultureAnalysis(entries, { kind: ui.kind, author: ui.author });
  const recKinds = ui.kind === 'all' ? ['movie', 'book', 'game'] : (REC_CATALOG[ui.kind] ? [ui.kind] : []);
  const freshOf = k => (newReleases && newReleases.items && newReleases.items[k]) ? newReleases.items[k] : [];
  const recs = recKinds.map(k => buildRecommendations(entries, k, { author: ui.author, fresh: freshOf(k) }));
  if (!newReleases && !newReleasesFailed && !newReleasesLoading && typeof fetch === 'function') {
    loadNewReleases().then(() => { if (ui.seg === 'culture' && ui.view === 'analysis' && activeRoot && activeRoot.isConnected) repaint(); });
  }
  const rating = an.rating;
  const ratingHTML = rating.count
    ? `<div class="rec-star-chart" role="img" aria-label="별점 분포 — 평균 ${rating.avg.toFixed(1)}점 · ${rating.count}개 · 가장 많은 별점 ${rating.top.toFixed(1)}점">${rating.buckets.map(b => `<div class="rec-star-col${b.top ? ' top' : ''}${b.count ? '' : ' zero'}" title="${b.rating.toFixed(1)}점 · ${b.count}개"><span class="rec-star-cnt">${b.count || ''}</span><span class="rec-star-track"><span class="rec-star-bar" style="height:${b.count ? Math.max(4, Math.round(b.count / Math.max(1, rating.maxCount) * 100)) : 0}%"></span></span><span class="rec-star-x">${b.rating.toFixed(1)}</span></div>`).join('')}</div>
      <div class="rec-an-stats">
        <div class="rec-an-stat"><b>${rating.avg.toFixed(1)}</b><span>별점 평균</span></div>
        <div class="rec-an-stat"><b>${rating.count}</b><span>별점 개수</span></div>
        <div class="rec-an-stat"><b>${rating.top.toFixed(1)}</b><span>많이 준 별점</span></div>
      </div>`
    : `<div class="empty">아직 별점이 없어요 — 별점(0.5 단위) 남기면 분포 보여요</div>`;
  const wordsHTML = an.words.length
    ? `<div class="rec-cloud">${an.words.map((w, i) => `<span class="rec-cloud-w c${i % 4}" style="font-size:${w.size}px;opacity:${w.opacity}" title="${esc(w.word)} · ${w.count}회">${esc(w.word)}</span>`).join('')}</div>`
    : `<div class="empty">태그·장르·후기가 쌓이면 선호 키워드가 보여요</div>`;
  return `<div class="rec-wrap rec-analysis" data-rec-analysis>
    ${pcMode ? '' : `<div class="rec-top">${segHTML()}${viewSegHTML()}</div>${analysisFilterHTML(st)}`}
    <div class="rec-an-summary tiny muted">${esc(analysisKindText(ui.kind))} · 작품 ${an.works}편 · 리뷰 ${an.total}개 기준${ui.author !== 'all' ? ` · ${esc(authorName(st, ui.author))}만` : ''}</div>
    <section class="card rec-an-card rec-an-rating" aria-label="별점 분포">
      <div class="rec-an-chead"><h2 class="rec-an-title">별점 분포</h2>${rating.count ? `<span class="tiny muted">${esc(rating.tone)}</span>` : ''}</div>
      ${ratingHTML}
    </section>
    ${distCardsHTML(an)}
    <section class="card rec-an-card rec-an-words" aria-label="선호 태그">
      <div class="rec-an-chead"><h2 class="rec-an-title">${esc(analysisKindText(ui.kind))} 선호 태그</h2><span class="tiny muted">태그·장르·후기 키워드 · 별점 가중</span></div>
      ${wordsHTML}
    </section>
    ${recsHTML(recs)}
    ${newReleasesHTML(st)}
    <div class="tiny muted rec-foot">추천은 내 기록의 태그·키워드로 고른 오프라인 큐레이션이에요 · 위시에 담으면 목록에 추가돼요 · 이번 주 신작은 data/new_releases.json 에서 읽어요</div>
  </div>`;
}

function reviewCardHTML(e, st) {
  const bits = [REC_STATUS_LABEL[e.status] || e.status];
  const dt = recEntryDateText(e); if (dt) bits.push(dt);
  if (e.venue) bits.push(e.venue);
  if (e.progress_note) bits.push(e.progress_note);
  for (const [k, v] of recMetaExtra(e)) bits.push(`${k} ${v}`);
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
    ${shots.length ? `<div class="rec-shots mt8">${shots.map((s, i) => `<button type="button" class="rec-shot" data-rec-shot="${esc(e.id)}:${i}" aria-label="${esc(e.title || '')} 스크린샷 ${i + 1} 크게 보기"><img src="${esc(s.thumb || '')}" alt=""${s.asset ? ` data-asset="${esc(s.asset)}"` : ''}><span class="rec-shot-ico" aria-hidden="true">⤢</span></button>`).join('')}</div>` : ''}
    ${(e.tags || []).length ? `<div class="row wrap mt8" style="gap:4px">${e.tags.map(t => `<span class="badge tone-muted">#${esc(recTagLabel(e.kind, t))}</span>`).join('')}</div>` : ''}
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
  for (const [k, v] of recMetaExtra(latest)) metaBits.push(`${k} ${v}`);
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
      <button type="button" class="btn ghost sq rec-del-btn" data-rec-ddetail-del="${esc(d.id)}" data-rec-baby="0" aria-label="일기 삭제" title="삭제">🗑</button>
      <button type="button" class="btn soft sq" data-rec-dedit="${esc(d.id)}">수정</button>
    </div>
    <article class="rec-paper rec-paper-diary" aria-label="일기 읽기">
      <header class="rec-paper-head"><span class="rec-paper-run">${esc(headLine)}</span></header>
      <div class="rec-diary-head">
        <h1 class="rec-diary-title rec-paper-title">${esc(d.title || '제목 없는 일기')}</h1>
        <div class="tiny muted mt4 rec-paper-byline">${esc(dotDate(d.date) || '날짜 미입력')} · ${esc(authorName(st, d.author))}</div>
      </div>
      ${photos.length ? `<div class="rec-shots rec-diary-photos rec-paper-photos rec-collage" data-shots-layout="${esc((resolveShotLayout(photos.length, d.shots_layout) || {}).id || '')}">${photos.map((p, i) => `<button type="button" class="rec-shot" data-rec-dshot="${i}" aria-label="일기 사진 ${i + 1} 크게 보기"><img src="${esc(p.thumb || '')}" alt=""${p.asset ? ` data-asset="${esc(p.asset)}"` : ''}><span class="rec-shot-ico" aria-hidden="true">⤢</span></button>`).join('')}</div>` : ''}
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
  for (const [k, v] of recMetaExtra(latest)) infoBits.push(`${k} ${v}`);
  const metaBits = [recKindShort(latest), ...infoBits];
  const stats = bookStatsText(g);
  const otherAuthor = g.authors.has('me') ? (g.authors.has('wife') ? null : 'wife') : 'me';
  const badgeTxt = `${g.authors.size >= 2 ? '둘 다 봄 · ' : ''}리뷰 ${g.entries.length}`;
  const shotBtns = [];
  for (const e of g.entries) (e.shots || []).forEach((s, i) => shotBtns.push(`<button type="button" class="rec-shot rec-book-shot" data-rec-shot="${esc(e.id)}:${i}" aria-label="${esc(e.title || '')} 스크린샷 ${i + 1} 크게 보기"><img src="${esc(s.thumb || '')}" alt=""${s.asset ? ` data-asset="${esc(s.asset)}"` : ''}><span class="rec-shot-ico" aria-hidden="true">⤢</span></button>`));
  const reviews = g.entries.map(e => {
    const bits = [REC_STATUS_LABEL[e.status] || e.status];
    const dt = recEntryDateText(e); if (dt) bits.push(dt);
    if (e.venue) bits.push(e.venue);
    if (e.progress_note) bits.push(e.progress_note);
    for (const [k, v] of recMetaExtra(e)) bits.push(`${k} ${v}`);
    if (Number(e.session_no) > 1) bits.push(`${Number(e.session_no)}회차`);
    return `<article class="rec-book-review" data-rec-review="${esc(e.id)}">
      <div class="rec-book-review-head"><span class="badge tone-${e.author === 'wife' ? 'wife' : 'me'}">${esc(authorName(st, e.author))}</span>${e.visibility === 'private' ? '<span class="badge tone-muted">🔒 나만 보기</span>' : ''}${e.rating >= 0.5 ? `<span class="rec-rating">★ ${fmtRating(e.rating)}</span>` : ''}<span class="tiny muted rec-book-review-meta">${esc(bits.join(' · '))}</span></div>
      ${e.review ? `<div class="rec-book-body">${esc(e.review).replace(/\n/g, '<br>')}</div>` : '<div class="rec-book-body rec-book-empty">아직 후기가 없어요</div>'}
      ${(e.tags || []).length ? `<div class="rec-book-tags">${e.tags.map(t => `<span class="badge tone-muted">#${esc(recTagLabel(e.kind, t))}</span>`).join('')}</div>` : ''}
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
      <button type="button" class="btn primary sq rec-add-top" data-rec-add="1" aria-label="새 기록">+ 기록</button>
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
        <div class="rec-book-scroll">
        <h1 class="rec-book-title">${esc(latest.title || '제목 없음')}</h1>
        ${reviews}
        <div class="rec-book-pageno" aria-hidden="true">— ${g.entries.length > 1 ? '1–' + g.entries.length : '1'} —</div>
        </div>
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
      <button type="button" class="btn ghost sq rec-del-btn" data-rec-ddetail-del="${esc(d.id)}" data-rec-baby="0" aria-label="일기 삭제" title="삭제">🗑</button>
      <button type="button" class="btn soft sq" data-rec-dedit="${esc(d.id)}">수정</button>
      <button type="button" class="btn primary sq rec-add-top" data-rec-add="1" aria-label="새 기록">+ 기록</button>
    </div>
    <div class="rec-book rec-book-diary" data-rec-book>
      <section class="rec-book-page rec-book-left rec-book-left-photos" aria-label="사진">
        ${photos.length ? `<div class="rec-book-photos${photos.length === 1 ? ' one' : ''} rec-collage" data-shots-layout="${esc((resolveShotLayout(photos.length, d.shots_layout) || {}).id || '')}">${photos.map((p, i) => `<button type="button" class="rec-shot rec-book-photo" data-rec-dshot="${i}" aria-label="일기 사진 ${i + 1} 크게 보기"><img src="${esc(p.thumb || '')}" alt=""${p.asset ? ` data-asset="${esc(p.asset)}"` : ''}><span class="rec-shot-ico" aria-hidden="true">⤢</span></button>`).join('')}</div>` : `<div class="rec-book-nophoto">사진 없이 남긴 글이에요</div>`}
      </section>
      <section class="rec-book-page rec-book-right" aria-label="일기 본문">
        <div class="rec-book-running">일기</div>
        <div class="rec-book-scroll">
        <h1 class="rec-book-title">${esc(d.title || '제목 없는 일기')}</h1>
        <div class="rec-book-byline"><span class="badge tone-${d.author === 'wife' ? 'wife' : 'me'}">${esc(authorName(st, d.author))}</span><span class="tiny muted">${esc(dotDate(d.date) || '날짜 미입력')}</span></div>
        ${d.body ? `<div class="rec-book-body">${esc(d.body).replace(/\n/g, '<br>')}</div>` : '<div class="rec-book-body rec-book-empty">본문이 없어요</div>'}
        <div class="rec-book-pageno" aria-hidden="true">— 1 —</div>
        </div>
      </section>
    </div>
    <div class="tiny muted rec-foot">사진을 누르면 크게 볼 수 있어요 · 책 펼침 뷰는 펼친 화면(700px 이상)에서만 보여요</div>
  </div>`;
}

// ── 목록·상세 이벤트 ───────────────────────────────
function onRecordsClick(e) {
  const t = e.target;
  if (!t || !t.closest) return;
  const add = t.closest('[data-rec-add]'); if (add) { if (ui.seg === 'diary') openDiaryEditor(); else if (ui.seg === 'baby') openBabyDiaryEditor(); else openRecordEditor({}); return; }
  const qclr = t.closest('[data-rec-qclear]'); if (qclr) { ui.q = ''; ui._focusSearch = true; repaint(); return; }
  const pdf = t.closest('[data-rec-pdf]'); if (pdf) { startPrintForEntry(pdf.dataset.recPdf); return; }
  const dpdf = t.closest('[data-rec-dpdf]'); if (dpdf) { startPrintForDiary(dpdf.dataset.recDpdf); return; }
  const seg = t.closest('[data-rec-seg]'); if (seg) { ui.seg = seg.dataset.recSeg === 'diary' ? 'diary' : seg.dataset.recSeg === 'baby' ? 'baby' : 'culture'; ui.mode = 'list'; repaint(); return; }
  const bv = t.closest('[data-rec-babyview]'); if (bv) { ui.babyView = bv.dataset.recBabyview === 'guide' ? 'guide' : 'diary'; ui.mode = 'list'; ui.diaryId = null; ui.babyDiaryId = null; repaint(); return; }
  const bst = t.closest('[data-rec-babystage]'); if (bst) { ui.babyStage = bst.dataset.recBabystage; repaint(); requestAnimationFrame(() => { const r = (typeof activeRoot !== 'undefined' && activeRoot) || document; r.querySelectorAll('.rec-bg-stages').forEach(c => { const a = c.querySelector('.chip.active'); if (a) c.scrollLeft = Math.max(0, a.offsetLeft - (c.clientWidth - a.offsetWidth) / 2); }); }); return; }
  if (t.closest('[data-rec-babyinfo]')) { openBabyInfoSheet(); return; }
  const bcard = t.closest('[data-rec-bdiary]'); if (bcard) { ui.mode = 'babyDiary'; ui.babyDiaryId = bcard.dataset.recBdiary; repaint(); return; }
  const bback = t.closest('[data-rec-bback]'); if (bback) { ui.mode = 'list'; repaint(); return; }
  const bedit = t.closest('[data-rec-bedit]'); if (bedit) { const d = readBabyDiary(store().state).find(x => x.id === bedit.dataset.recBedit); if (d) openBabyDiaryEditor(d); return; }
  const bshot = t.closest('[data-rec-bshot]'); if (bshot) { const d = readBabyDiary(store().state).find(x => x.id === ui.babyDiaryId); if (d) openDiaryPhotos(d, Number(bshot.dataset.recBshot)); return; }
  const vw = t.closest('[data-rec-view]'); if (vw) { ui.view = vw.dataset.recView === 'calendar' ? 'calendar' : vw.dataset.recView === 'analysis' ? 'analysis' : 'list'; repaint(); return; }
  if (t.closest('[data-rec-sort-open]')) { openSortSheet(); return; }
  const wishBtn = t.closest('[data-rec-wish-add]'); if (wishBtn) { addWishFromRec(wishBtn); return; }
  const calStart = t.closest('[data-rec-cal-add-start]'); if (calStart) { openRecordEditor({ kind: PERIOD_KINDS.has(ui.kind) ? ui.kind : 'game', startedAt: calStart.dataset.recCalAddStart }); return; }
  const cp = t.closest('[data-rec-cal-prev]'); if (cp) { ui.calMonth = calShiftMonth(ui.calMonth, -1); ui.calDay = null; repaint(); return; }
  const cn = t.closest('[data-rec-cal-next]'); if (cn) { ui.calMonth = calShiftMonth(ui.calMonth, 1); ui.calDay = null; repaint(); return; }
  const cday = t.closest('[data-rec-cal-day]'); if (cday && !cday.disabled) { ui.calDay = cday.dataset.recCalDay; repaint(); return; }
  const kind = t.closest('[data-rec-kind]'); if (kind) { ui.kind = kind.dataset.recKind; repaint(); return; }
  const au = t.closest('[data-rec-author]'); if (au) { ui.author = au.dataset.recAuthor; repaint(); return; }
  const doT = t.closest('[data-rec-doing-toggle]'); if (doT) { ui.status = ui.status === 'doing' ? 'all' : 'doing'; repaint(); return; } // v1.2.39: 하는 중만 보기 토글
  const open = t.closest('[data-rec-open]'); if (open) { ui.mode = 'detail'; ui.detailKey = open.dataset.recOpen; repaint(); return; }
  const back = t.closest('[data-rec-back]'); if (back) { ui.mode = 'list'; repaint(); return; }
  const dcard = t.closest('[data-rec-diary]'); if (dcard) { ui.mode = 'diary'; ui.diaryId = dcard.dataset.recDiary; repaint(); return; }
  const dback = t.closest('[data-rec-dback]'); if (dback) { ui.mode = 'list'; repaint(); return; }
  const ddetailDel = t.closest('[data-rec-ddetail-del]');
  if (ddetailDel) {
    const isBaby = ddetailDel.dataset.recBaby === '1';
    const id = ddetailDel.dataset.recDdetailDel;
    const d = (isBaby ? readBabyDiary(store().state) : readDiary(store().state)).find(x => x.id === id);
    if (!d) return;
    confirmSheet({
      title: isBaby ? '육아일기 삭제' : '일기 삭제', lines: [`<b>${esc(d.title || '')}</b> ${isBaby ? '육아일기' : '일기'}를 삭제할까요?`, '사진은 30일 동안 보관한 뒤 정리돼요.'], confirmText: '삭제', tone: 'danger',
      onConfirm: () => {
        const st = store();
        const sl = isBaby ? babySharedList(st.state) : (st.state.culture_diary || (st.state.culture_diary = []));
        const pl = isBaby ? privBag(st.state).baby : privBag(st.state).diary;
        for (let i = sl.length - 1; i >= 0; i--) if (sl[i] && sl[i].id === id) sl.splice(i, 1);
        for (let i = pl.length - 1; i >= 0; i--) if (pl[i] && pl[i].id === id) pl.splice(i, 1);
        markAssetsDeleted(st.state, (d.photos || []).map(p => p.asset).filter(Boolean));
        st.save(isBaby ? 'baby-diary-del' : 'diary-del');
        if (d.visibility === 'private') { try { import('./private-sync.js').then(m => isBaby ? m.deletePrivateItem(st, 'baby', id) : m.deletePrivateItem(st, 'diary', id)).catch(() => {}); } catch (e) {} }
        ui.mode = 'list'; ui.diaryId = null; ui.babyDiaryId = null; ui.seg = isBaby ? 'baby' : 'diary'; if (isBaby) ui.babyView = 'diary';
        repaint();
      },
    });
    return;
  }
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
// v1.2.31 정렬 시트 — 바텀시트에 7가지 기준 + 설명·체크 · 선택은 localStorage 저장 후 목록을 바로 다시 그린다
function openSortSheet() {
  const cur = ui.sort;
  const html = `<div class="rec-sort-sheet" role="listbox" aria-label="정렬 기준">
    ${REC_SORTS.map(([id, label, desc]) => `<button type="button" role="option" class="rec-sort-opt${id === cur ? ' active' : ''}" aria-selected="${id === cur ? 'true' : 'false'}" data-rec-sort-pick="${id}"><span class="rec-sort-opt-main"><span class="rec-sort-opt-l">${esc(label)}</span><span class="rec-sort-opt-d tiny muted">${esc(desc)}</span></span><span class="rec-sort-chk" aria-hidden="true">${id === cur ? '✓' : ''}</span></button>`).join('')}
    <div class="tiny muted rec-sort-foot">선택한 정렬은 이 기기에만 저장돼요 (목록·검색 결과에 적용 · 달력과 분석은 그대로).</div>
  </div>`;
  openSheet({ title: '정렬', html, id: 'rec-sort-sheet', onMount(sheet) {
    sheet.addEventListener('click', (e) => {
      const b = e.target.closest ? e.target.closest('[data-rec-sort-pick]') : null;
      if (!b) return;
      setRecSort(b.dataset.recSortPick);
      closeSheet();
      repaint();
    });
  } });
}
// v1.2.31 추천 [위시에 담기] — 상태 '위시' 기록을 목록·기록장에 추가(캘린더에는 안 그림 · status 값은 그대로 보존)
function addWishFromRec(btn) {
  const kind = btn.dataset.recWishKind;
  const title = btn.dataset.recWishTitle || '';
  if (!title || !REC_KIND_LABEL[kind]) return;
  const st = store();
  const entries = readEntries(st.state);
  if (entries.some(e => e.kind === kind && recNormTitle(e.title) === recNormTitle(title))) { toast('이미 기록장에 있어요'); btn.disabled = true; return; }
  const author = (ui.author === 'me' || ui.author === 'wife') ? ui.author : (recSelfAuthor(st.state) || (st.state.settings.records_author === 'wife' ? 'wife' : 'me'));
  const year = Number(btn.dataset.recWishYear) || null;
  const by = btn.dataset.recWishBy || '';
  const now = nowKST();
  const meta = {}; if (year) meta.year = year; if (by) meta.creator = by;
  const tags = recTagListForKind(kind, String(btn.dataset.recWishTags || '').split('|').map(x => x.trim()).filter(Boolean)).slice(0, 8);
  const plats = String(btn.dataset.recWishPlatforms || '').split('|').map(x => x.trim()).filter(Boolean).slice(0, 4);
  if (kind === 'game' && plats.length) meta.rec_platforms = plats; // v1.2.31: 위시에는 추천 정보용 플랫폼을 따로 보관(meta.platforms 는 사용자가 고른 값 전용 — 도넛 오염 방지)
  const entry = {
    id: uid('cul'), kind, subtype: null, title, author, visibility: 'shared', status: 'wish', rating: 0, review: null, tags,
    started_at: null, finished_at: null, watched_at: null, watched_time: null, venue: null, progress_note: null, session_no: 1,
    content_key: recManualKey(kind, title, year), meta, cover: null, shots: [], created_at: now, updated_at: now,
  };
  const list = st.state.culture_entries || (st.state.culture_entries = []);
  list.push(entry);
  const ok = st.save('rec-wish');
  if (ok === false) { list.pop(); toast('저장 공간이 부족해요'); return; }
  btn.disabled = true; btn.classList.add('is-added'); btn.textContent = '✓ 위시에 담김';
  toast(`위시에 담았어요 — ${title}`);
}
// v1.2.30 (제미나이 [높음] 반영): 검색 입력은 입력창 DOM 을 유지한 채 결과 컨테이너([data-rec-results])만 바꾼다.
//  · 매 글자 전체 재렌더(paint)는 한글 IME 조합을 끊고 모바일 키보드를 닫을 수 있어 하지 않는다
//  · 조합 중(input.isComposing)에는 결과 갱신을 미루고 compositionend 에서 한 번 갱신한다
function updateSearchResults() {
  if (!activeRoot || !activeRoot.isConnected) return;
  const st = store().state;
  const boxes = [...activeRoot.querySelectorAll('[data-rec-results]')];
  if (boxes.length) {
    const html = ui.seg === 'diary' ? diaryBodyHTML(st) : ui.seg === 'baby' ? (ui.babyView === 'guide' ? null : babyListBodyHTML(st)) : (ui.view === 'calendar' ? null : listBodyHTML(st));
    if (html != null) boxes.forEach(b => { b.innerHTML = html; });
  }
  activeRoot.querySelectorAll('[data-rec-qclear]').forEach(b => { b.hidden = !ui.q; });
  // v1.2.39: 검색어가 바뀌면 '하는 중 N' 토글의 개수·라벨도 함께 갱신(결과 영역만 다시 그리므로)
  const dn = activeRoot.querySelector('[data-rec-doing-toggle] .rec-doing-n');
  if (dn) { const n = recDoingCount(st); dn.textContent = String(n); const tg = dn.closest('[data-rec-doing-toggle]'); if (tg) tg.setAttribute('aria-label', `하는 중인 기록만 보기 · ${n}편`); }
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
  // 클로드 2차 검수 [높음] 반영: PDF 상단 메타에는 추가 정보를 넣지 않는다(latest가 비공개 기록이면 나만 보기 구절·좌석이 찍힐 수 있음) — 리뷰별 줄(list 기준)에만 표시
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
    for (const [k, v] of recMetaExtra(e)) bits.push(`${k} ${v}`);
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
// v1.2.31 카테고리별 양식 — 카테고리를 고르면 그 카테고리에 맞는 보조 입력·후기 안내·원톡 양식이 자동으로 바뀐다
//  · 새 값은 모두 기존 meta 하위 필드(platform·place·creator·season·quote·seat·cast)나 기존 필드(progress_note·venue·watched_*)에만 저장해 스키마를 해치지 않는다
export const REC_KIND_FORMS = {
  game: { label: '게임', reviewPlaceholder: '전투·스토리·몰입감·아쉬운 점', templates: [['한 줄 평', '한 줄 평: '], ['좋았던 점', '좋았던 점: '], ['아쉬운 점', '아쉬운 점: ']] },
  movie: { label: '영화', reviewPlaceholder: '인상 깊은 장면·연출·OST·한줄평', templates: [['인상 깊은 장면', '인상 깊은 장면: '], ['연출·OST', '연출·OST: '], ['한 줄 평', '한 줄 평: ']] },
  drama: { label: '드라마', reviewPlaceholder: '캐릭터·전개·결말', templates: [['캐릭터', '캐릭터: '], ['전개', '전개: '], ['결말', '결말: ']] },
  anime: { label: '애니메이션', reviewPlaceholder: '작화·스토리·캐릭터·OST', templates: [['작화·연출', '작화·연출: '], ['스토리', '스토리: '], ['한 줄 평', '한 줄 평: ']] },
  book: { label: '책', reviewPlaceholder: '핵심 내용·기억에 남는 문장·생각', templates: [['핵심 내용', '핵심 내용: '], ['기억에 남는 문장', '기억에 남는 문장: '], ['생각', '생각: ']] },
  show: { label: '공연', reviewPlaceholder: '가장 좋았던 넘버·연기·무대 연출', templates: [['좋았던 넘버', '좋았던 넘버: '], ['연기', '연기: '], ['무대 연출', '무대 연출: ']] },
};
export const REC_PLATFORM_CHIPS = ['PC', 'Switch', 'PS', '모바일', '기타'];
// v1.2.31 (클로드 검수 반영): 칩은 하나 고르기 — 정확히 같은 값일 때만 켜진다(NDS 기록이 '기타'로 보이거나 iOS가 '모바일'로 보이지 않게)
export function recPlatformChipOn(cur, chip) {
  const norm = x => /^(ios|아이폰|아이패드|iphone|ipad)$/i.test(String(x || '').trim()) ? '모바일' : String(x || '').trim(); // 기존 iOS 값은 '모바일' 칩으로 보여 준다(사용자 확인 15:02)
  const v = norm(cur);
  return !!v && v === String(chip || '').trim();
}
// 기존 값이 기본 칩에 없으면(NDS · PS5 …) 그 값 자체를 칩으로 하나 더 보여 준다
export function recPlatformChipsFor(cur) {
  const v = String(cur || '').trim();
  return v && !REC_PLATFORM_CHIPS.includes(v) && !recPlatformChipOn(v, '모바일') ? [...REC_PLATFORM_CHIPS, v] : REC_PLATFORM_CHIPS.slice();
}
function kindFormHTML(kind, d) {
  const meta = d.meta || {};
  const datePair = `<div class="form-grid">
      <div class="field"><label for="rec-start">시작일 <span class="tiny muted">(선택)</span></label>${dateInputHTML('rec-start', d.started_at || '', { label: '시작일' })}</div>
      <div class="field"><label for="rec-end">종료일 <span class="tiny muted">(나중에 지정해도 돼요)</span></label>${dateInputHTML('rec-end', d.finished_at || '', { label: '종료일' })}</div>
    </div>`;
  const watchedPair = `<div class="form-grid">
      <div class="field"><label for="rec-watched">관람일 <span class="tiny muted">(선택)</span></label>${dateInputHTML('rec-watched', d.watched_at || '', { label: '관람일' })}</div>
      <div class="field"><label for="rec-time">시간 <span class="tiny muted">(선택)</span></label>${timeInputHTML('rec-time', d.watched_time || '', { label: '시간', allowEmpty: true, placeholder: '선택' })}</div>
    </div>`;
  if (kind === 'game') {
    return `<div class="field rec-kf-full"><div class="rec-field-lbl">플랫폼 <span class="tiny muted">(선택 · 하나 고르기)</span></div><div class="chip-row rec-kf-plats" role="group" aria-label="플랫폼">${recPlatformChipsFor(meta.platform).map(p => { const on = recPlatformChipOn(meta.platform, p); return `<button type="button" class="chip${on ? ' active' : ''}" aria-pressed="${on ? 'true' : 'false'}" data-rec-kf-platform="${esc(p)}">${esc(p)}</button>`; }).join('')}</div></div>
      ${datePair}
      <div class="field rec-kf-full"><label for="rec-progress">플레이타임 <span class="tiny muted">(선택)</span></label><input class="input" id="rec-progress" value="${esc(d.progress_note || '')}" placeholder="예: 82시간" maxlength="40"></div>`;
  }
  if (kind === 'movie') {
    return `${watchedPair}
      <div class="form-grid">
        <div class="field"><label for="rec-place">극장 / OTT <span class="tiny muted">(선택)</span></label><input class="input" id="rec-place" value="${esc(meta.place || '')}" placeholder="예: 롯데시네마 / 넷플릭스" maxlength="40"></div>
        <div class="field"><label for="rec-creator">감독 <span class="tiny muted">(선택)</span></label><input class="input" id="rec-creator" value="${esc(meta.creator || '')}" placeholder="예: 크리스토퍼 놀란" maxlength="40"></div>
      </div>`;
  }
  if (kind === 'drama' || kind === 'anime') {
    return `${datePair}
      <div class="form-grid">
        <div class="field"><label for="rec-place">OTT / 채널 <span class="tiny muted">(선택)</span></label><input class="input" id="rec-place" value="${esc(meta.place || '')}" placeholder="${kind === 'anime' ? '예: 넷플릭스 / TOKYO MX' : '예: 넷플릭스 / tvN'}" maxlength="40"></div>
        <div class="field"><label for="rec-season">시즌 / 회차 <span class="tiny muted">(선택)</span></label><input class="input" id="rec-season" value="${esc(meta.season || '')}" placeholder="예: 시즌 2 · 16화" maxlength="40"></div>
      </div>`;
  }
  if (kind === 'book') {
    return `${datePair}
      <div class="field"><label for="rec-creator">저자 <span class="tiny muted">(선택)</span></label><input class="input" id="rec-creator" value="${esc(meta.creator || '')}" placeholder="예: 한강" maxlength="40"></div>
      <div class="field"><label for="rec-quote">인상 깊은 구절 <span class="tiny muted">(선택)</span></label><textarea class="input" id="rec-quote" rows="2" maxlength="200" placeholder="기억하고 싶은 문장을 적어 두세요">${esc(meta.quote || '')}</textarea></div>`;
  }
  // show (공연·뮤지컬)
  return `${watchedPair}
      <div class="form-grid">
        <div class="field"><label for="rec-venue">공연장 <span class="tiny muted">(선택)</span></label><input class="input" id="rec-venue" value="${esc(d.venue || '')}" placeholder="예: 예술의전당" maxlength="60"></div>
        <div class="field"><label for="rec-seat">좌석 <span class="tiny muted">(선택)</span></label><input class="input" id="rec-seat" value="${esc(meta.seat || '')}" placeholder="예: 1층 3열 12번" maxlength="40"></div>
      </div>
      <div class="field"><label for="rec-cast">캐스트 <span class="tiny muted">(선택)</span></label><input class="input" id="rec-cast" value="${esc(meta.cast || '')}" placeholder="예: 홍길동, 김배우" maxlength="80"></div>`;
}
function extraFieldsHTML(kind, d) {
  if (kind === 'game') return ''; // 플레이타임은 위 고정 양식에 있다
  return `<div class="field"><label for="rec-progress">진행 메모 <span class="tiny muted">(선택)</span></label><input class="input" id="rec-progress" value="${esc(d.progress_note || '')}" placeholder="${esc(progressPlaceholder(kind))}" maxlength="40"></div>`;
}
function reviewTplHTML(kind) {
  const forms = REC_KIND_FORMS[kind] || REC_KIND_FORMS.game;
  return `<div class="rec-tpl-row"><span class="rec-tpl-label tiny muted">양식 넣기</span>${forms.templates.map(([l, t]) => `<button type="button" class="chip rec-tpl-chip" data-rec-tpl="${esc(t)}">${esc(l)}</button>`).join('')}</div>`;
}
const REC_DATE_HINT = '<div class="tiny muted rec-date-hint">시작일~종료일은 문화 달력의 연한 색 연결 바로 이어져요 — 종료일은 나중에 지정해도 돼요.</div>';
function progressPlaceholder(kind) {
  return kind === 'game' ? '예: 82시간' : kind === 'book' ? '예: 120쪽 · 완독' : kind === 'drama' ? '예: 16화' : kind === 'anime' ? '예: 24화 · 시즌 2' : kind === 'movie' ? '예: 2시간 30분' : '예: 1막 2열';
}

export function openRecordEditor(opts = {}) {
  const st0 = store().state;
  const existing = opts.id ? readEntries(st0).find(x => x.id === opts.id) : null;
  const src = opts.prefillFrom || null;
  const today = todayKST();
  let draft = existing ? JSON.parse(JSON.stringify(existing)) : {
    id: null,
    kind: opts.kind || (src && src.kind) || (ui.kind !== 'all' ? ui.kind : 'game'),
    subtype: (src && src.subtype) || '공연',
    title: (src && src.title) || '',
    author: opts.author || (((st0.settings.records_self || st0.settings.records_author) === 'wife') ? 'wife' : (((st0.settings.records_self || st0.settings.records_author) === 'me') ? 'me' : null)),
    status: 'done', rating: 0, review: '', tags: [], started_at: opts.startedAt || (src && src.started_at) || today, finished_at: (src && src.finished_at) || null,
    watched_at: opts.startedAt || (src && src.watched_at) || today, watched_time: (src && src.watched_time) || null, venue: (src && src.venue) || null, progress_note: null, session_no: 1,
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
          box.innerHTML = `<div class="tiny muted rec-meta-guide">찾은 표지가 없어요 · 직접 넣을 수 있어요</div>`;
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
        // 자동 선택·자동값이 있으면 먼저 되돌리고 제목 칸 후보 줄도 정리한다(수동 선택과 섞임 방지)
        if (tsSelectedKey) resetTitleSelection();
        clearTitleSuggest();
        const pick = ++coverOpSeq;
        if (c.title) { draft.title = c.title; const ti = q('#rec-title'); if (ti) ti.value = draft.title; }
        // v1.2.39(클로드 사후 검수): 수동 선택도 되돌림 기준을 기록 — 새 기록은 고른 후보의 키를 쓰고(다른 후보를 고르거나 제목을 바꾸면 되돌림), 기존 기록은 원래 키를 유지한다
        if (tsBaseKey == null && draft.content_key) tsBaseKey = draft.content_key;
        if (c.content_key && !tsBaseKey) { draft.content_key = c.content_key; tsAppliedKey = c.content_key; }
        draft.meta = Object.assign({}, draft.meta || {}, candidateToMeta(c));
        const ci0 = q('#rec-creator'); if (ci0 && draft.meta.creator) ci0.value = draft.meta.creator;
        renderMetaChips();
        const box = q('#rec-meta-res'); if (box) box.innerHTML = `<div class="tiny muted rec-meta-guide">선택: ${esc(c.title || '')}${c.cover_url ? ' · 표지를 받아오는 중…' : c.local ? ' · 내 기록의 표지·정보를 채웠어요' : ' · 표지는 ‘표지 사진’으로 올려 주세요'}</div>`;
        // v1.2.29: 로컬 후보의 표지는 로컬 자산(thumb)이든 원격 URL(url/thumb_url)이든 그대로 붙인다
        if (c.content_key) { tsSelectedKey = c.content_key; syncTitleSelected(); }
        if (c.local && c.cover && recCoverOf(c.cover)) { coverDraft = null; coverPreviewSrc = recCoverFull(c.cover) || recCoverThumb(c.cover) || ''; draft.cover = JSON.parse(JSON.stringify(c.cover)); renderCoverBox(); }
        if (c.cover_url && (c.source === 'tmdb' || c.remote)) {
          // v1.2.29 (클로드 검수 반영): TMDB 약관(6개월 캐시 제한) 준수 — 포스터를 복사 저장하지 않고 원격 URL 로만 표시한다 · v1.2.38 원격 전용 출처(AniList·Google Books)도 같은 방식
          const ru = recHttpsUrl(c.cover_url);
          if (ru) { coverDraft = null; draft.cover = { url: ru, source: c.source || null, ref: c.source_id || null }; coverPreviewSrc = ru; renderCoverBox(); toast('표지·정보를 채웠어요'); }
          else toast('표지를 받지 못했어요 — ‘표지 사진’으로 직접 올려 주세요');
        } else if (c.cover_url) {
          coverBusyN++;
          try {
            const out = await fetchCoverDraft(c.cover_url, processRecordPhoto);
            if (pick !== coverOpSeq) return; // 그사이 다른 표지를 골랐다 — 늦게 끝난 결과는 버린다
            if (out) { coverDraft = out; coverPreviewSrc = out.full; draft.cover = null; renderCoverBox(); toast('표지·정보를 채웠어요'); }
            else {
              const ru = recHttpsUrl(c.cover_url);
              if (ru) { coverDraft = null; draft.cover = { url: ru, source: c.source || null, ref: c.source_id || null }; coverPreviewSrc = ru; renderCoverBox(); toast('표지·정보를 채웠어요'); }
              else toast('표지를 받지 못했어요 — ‘표지 사진’으로 직접 올려 주세요');
            }
          } finally { coverBusyN = Math.max(0, coverBusyN - 1); }
        } else if (!(c.local && c.cover && recCoverOf(c.cover))) toast(c.local ? '표지·정보를 채웠어요' : '정보를 채웠어요 — 표지는 직접 올려 주세요');
      };
      const paintAll = () => {
        sheetEl.querySelector('.sheet-body').innerHTML = editorHTML();
        paintRating(); renderCoverBox(); renderShotsBox(); renderMetaChips();
        if (tsResults.length || tsNote) renderTitleSuggest();
      };
      // v1.2.30: 핵심 입력(제목·상태·별점·후기)을 먼저 — 나머지(날짜·회차·태그·표지·스크린샷·표지 정보 찾기)는 접어 둔다
      const editorHTML = () => `<div class="rec-edit stack">
        <div class="chip-row chip-scroll rec-ekinds" role="group" aria-label="카테고리">${REC_KINDS.map(([k, l]) => `<button type="button" class="chip${draft.kind === k ? ' active' : ''}" aria-pressed="${draft.kind === k ? 'true' : 'false'}" data-rec-ekind="${k}">${esc(l)}</button>`).join('')}</div>
        <div class="chip-row rec-esub" role="group" aria-label="공연 종류" ${draft.kind === 'show' ? '' : 'hidden'}>${['공연', '뮤지컬'].map(s => `<button type="button" class="chip${draft.subtype === s ? ' active' : ''}" aria-pressed="${draft.subtype === s ? 'true' : 'false'}" data-rec-esubopt="${s}">${s}</button>`).join('')}</div>
        <div class="field rec-title-field"><label for="rec-title">제목</label><input class="input" id="rec-title" value="${esc(draft.title || '')}" placeholder="예: 엘든 링 · 인터스텔라" maxlength="80" autocomplete="off"><div id="rec-title-suggest" class="rec-ts"></div></div>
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
        <div class="field"><label for="rec-review">후기 <span class="tiny muted">(선택 · 한 줄이어도 좋아요)</span></label><textarea class="input" id="rec-review" rows="4" placeholder="${esc((REC_KIND_FORMS[draft.kind] || REC_KIND_FORMS.game).reviewPlaceholder)}">${esc(draft.review || '')}</textarea><div id="rec-review-tpls">${reviewTplHTML(draft.kind)}</div></div>
        <div id="rec-kind-form" class="rec-kind-form">${kindFormHTML(draft.kind, draft)}${REC_DATE_HINT}</div>
        <details class="rec-edit-more" data-rec-more>
          <summary class="rec-edit-more-sum">나머지 입력 — 회차 · 진행 메모 · 태그 · 표지 · 스크린샷</summary>
          <div class="rec-edit-morebody stack">
            <div id="rec-extra-box">${extraFieldsHTML(draft.kind, draft)}</div>
            <div class="form-grid">
              <div class="field"><label for="rec-session">회차 <span class="tiny muted">(재관람이면 2 이상)</span></label><input class="input" id="rec-session" type="number" inputmode="numeric" min="1" max="99" value="${Math.max(1, Number(draft.session_no) || 1)}"></div>
            </div>
            <div class="field rec-meta-field">
              <div class="rec-field-lbl">표지·정보 찾기 <span class="tiny muted">(선택 · 직접 검색 · 제목만 넣어도 위에 자동으로 떠요)</span></div>
              <div class="row" style="gap:6px"><input class="input" id="rec-meta-q" placeholder="작품 제목으로 찾기" autocomplete="off"><button type="button" class="btn soft sq" data-rec-meta-search>찾기</button></div>
              <div class="tiny muted rec-meta-hint">${esc(META_GUIDE)}</div>
              <div id="rec-meta-res" class="rec-meta-res"></div>
              <div id="rec-meta-chips" class="rec-meta-chips"></div>
            </div>
            <div class="field"><label>태그 <span class="tiny muted">(선택)</span></label><div class="chip-row rec-etags" role="group" aria-label="태그">${recTagChoices(draft.kind).map(t => { const on = draft.tags.includes(t) || (t === '액션' && draft.tags.includes('액션/RPG')); return `<button type="button" class="chip${on ? ' active' : ''}" aria-pressed="${on ? 'true' : 'false'}" data-rec-etag="${esc(t)}">${esc(t)}</button>`; }).join('')}</div></div>
            <div class="field rec-cover-field">
              <div class="rec-field-lbl">표지 <span class="tiny muted">(선택 · 상세 상단에 크게 보여요 · 제목을 넣으면 후보가 위에 떠요)</span></div>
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
      // ── v1.2.38 제목 칸 자동 표지 검색 ──
      //   제목 입력 → 디바운스(2글자 이상 500ms · 1글자 1200ms) → 무료 공개 API(키 없이) + 설정 키 소스로 후보 검색
      //   · IME 조합 중에도 디바운스로 검색하고 조합이 끝나면 다시 시작(조합 상태에 갇히지 않음)
      //   · 새 검색은 진행 중 요청을 AbortController 로 취소 · 늦게 온 응답은 seq 로 무시
      //   · 후보 카드를 누르면 표지·빈 메타 칸만 채우고 ✓ 표시 · 다시 고르면 이전 자동값은 되돌림 · 제목이 바뀌면 선택 해제
      //   · 🔒 나만 보기 기록은 제목을 외부로 보내지 않는다(자동 검색 끔 · 수동 ‘표지·정보 찾기’만)
      let tsTimer = 0;
      let tsAbort = null;
      let tsSeq = 0;
      let tsResults = [];
      let tsSelectedKey = null;
      let tsAppliedKey = null;   // 자동 선택이 바꾼 content_key(제목이 바뀌면 되돌림)
      let tsBaseKey = null;      // 자동 선택 전 content_key(기존 기록의 키는 유지)
      let tsBaseMeta = null;     // 자동 선택 전 source·source_id·tmdb_id·cover_url
      let tsAutoFilled = null;   // 자동으로 채운 meta 값(재선택 때 사용자가 안 고친 값만 제거)
      let tsCoverBackup = null;  // 자동 선택 전 표지 상태(제목이 바뀌면 되돌림)
      let tsKey = '';
      let tsPending = false;
      let tsComposing = false;  // IME 조합 중 — 조합 중간 글자로 외부 요청이 나가지 않게 디바운스를 더 기다린다(조합이 안 끝나도 900ms 뒤엔 검색)
      let tsNote = '';
      let coverOpSeq = 0;        // 표지 비동기 작업 순번 — 늦게 끝난 이전 선택/업로드가 새 표지를 덮지 않게
      let coverBusyN = 0;        // 진행 중인 표지 사본·업로드 작업 수(버려진 작업이 끝나도 정확히 감소)
      const tsBox = () => q('#rec-title-suggest');
      const tsCandKey = (c) => c.content_key || ((c.source || '') + ':' + (c.source_id || ''));
      const tsHasCover = (c) => !!((c.cover && recCoverOf(c.cover)) || recHttpsUrl(c.cover_url));
      const tsSourceLabel = (c) => c.local ? META_SOURCE_LABEL.local : (META_SOURCE_LABEL[c.source] || c.source || '');
      const tsAriaLabel = (c, on) => `${on ? '선택됨 · ' : '표지 적용 · '}${c.title || ''}${c.year ? ' ' + c.year : ''}${c.source ? ' · ' + tsSourceLabel(c) : ''}`;
      const tsStopReq = () => { try { if (tsAbort) tsAbort.abort(); } catch (e) {} tsAbort = null; };
      const cancelTitleSuggest = () => { clearTimeout(tsTimer); tsTimer = 0; tsPending = false; tsSeq++; tsStopReq(); };
      const tsEmptyBox = (text, note) => {
        tsNote = note || '';
        const b = tsBox(); if (!b) return;
        b.dataset.state = 'empty';
        b.innerHTML = `<div class="tiny muted rec-ts-guide" role="status" aria-live="polite">${esc(text)}</div>`;
      };
      const clearTitleSuggest = () => { cancelTitleSuggest(); tsKey = ''; tsResults = []; tsSelectedKey = null; tsNote = ''; const b = tsBox(); if (b) { b.innerHTML = ''; b.dataset.state = ''; } };
      const tsGuide = (text, state) => {
        const b = tsBox(); if (!b) return;
        if (state === 'loading') { tsNote = ''; b.dataset.state = 'loading'; b.innerHTML = `<div class="tiny muted rec-ts-guide" role="status" aria-live="polite">표지 찾는 중…</div>`; return; }
        tsEmptyBox(text, 'empty');
      };
      const tsPrivateGuide = () => {
        if (tsSelectedKey) resetTitleSelection(); // 비공개로 바꾸면 자동으로 채운 선택도 되돌린다
        cancelTitleSuggest(); tsKey = ''; tsResults = []; tsSelectedKey = null;
        tsEmptyBox('🔒 나만 보기 기록은 제목을 외부로 보내지 않아요 · ‘표지·정보 찾기’로만 찾아요', 'private');
      };
      const syncTitleSelected = () => {
        const b = tsBox(); if (!b) return;
        const cards = [...b.querySelectorAll('.rec-ts-card')];
        cards.forEach((el, i) => {
          const idx = Number(el.dataset.recTsPick); // DOM 순서가 아니라 렌더 때 붙인 후보 인덱스로 찾는다
          const c = tsResults[Number.isFinite(idx) ? idx : i]; if (!c) return;
          const on = !!tsSelectedKey && tsSelectedKey === tsCandKey(c);
          el.classList.toggle('on', on);
          el.setAttribute('aria-pressed', on ? 'true' : 'false');
          el.setAttribute('aria-label', tsAriaLabel(c, on));
          const th = el.querySelector('.rec-ts-thumb'); let ck = el.querySelector('.rec-ts-check');
          if (on && !ck && th) { ck = document.createElement('span'); ck.className = 'rec-ts-check'; ck.setAttribute('aria-hidden', 'true'); ck.textContent = '✓'; th.appendChild(ck); }
          if (!on && ck) ck.remove();
        });
      };
      const renderTitleSuggest = () => {
        const b = tsBox(); if (!b) return;
        if (!tsResults.length) {
          if (tsNote === 'loading') { tsGuide('표지 찾는 중…', 'loading'); return; }
          if (tsNote === 'private') { tsPrivateGuide(); return; }
          if (tsNote === 'none' || tsNote === 'empty') { tsEmptyBox('찾은 표지가 없어요 · 직접 넣을 수 있어요', 'empty'); return; }
          b.innerHTML = ''; b.dataset.state = ''; return;
        }
        b.dataset.state = 'results';
        const cards = tsResults.map((c, i) => {
          const on = !!tsSelectedKey && tsSelectedKey === tsCandKey(c);
          const src = (c.cover && recCoverOf(c.cover)) ? recCoverThumb(c.cover) : recHttpsUrl(c.cover_url);
          const bits = [c.year, c.creator || c.genre, tsSourceLabel(c)].filter(Boolean).join(' · ');
          return `<button type="button" class="rec-ts-card${on ? ' on' : ''}" data-rec-ts-pick="${i}" aria-pressed="${on ? 'true' : 'false'}" aria-label="${esc(tsAriaLabel(c, on))}"><span class="rec-ts-thumb"><img src="${esc(src)}" alt="" referrerpolicy="no-referrer" decoding="async" loading="lazy" data-rec-img>${on ? '<span class="rec-ts-check" aria-hidden="true">✓</span>' : ''}</span><span class="rec-ts-t">${esc(c.title || '')}</span><span class="rec-ts-m tiny muted">${esc(bits)}</span></button>`;
        }).join('');
        b.innerHTML = `<div class="rec-ts-head tiny muted"><span>표지 후보</span><span class="rec-ts-hint">눌러서 바로 채우기</span></div><div class="rec-ts-row" role="group" aria-label="표지 후보">${cards}</div><span class="rec-sr" role="status" aria-live="polite">표지 후보 ${tsResults.length}개</span>`;
      };
      const runTitleSuggest = async (title, key) => {
        if (draft.visibility === 'private') { tsPrivateGuide(); return; } // 요청 직전에도 한 번 더 확인(비공개 경합 방지)
        const seq = ++tsSeq;
        tsStopReq();
        const ac = (typeof AbortController !== 'undefined') ? new AbortController() : null;
        tsAbort = ac;
        tsKey = key; tsPending = false;
        tsResults = [];
        tsGuide('표지 찾는 중…', 'loading');
        try {
          const out = await searchMeta(draft.kind, title, st0, { entries: readEntries(st0), signal: ac ? ac.signal : undefined });
          if (seq !== tsSeq) return;
          tsAbort = null;
          if (draft.visibility === 'private') { tsPrivateGuide(); return; } // 기다리는 사이 🔒 로 바뀌었으면 결과를 버리고 비공개 안내만
          tsResults = (out.results || []).filter(tsHasCover).slice(0, 6);
          if (tsSelectedKey && !tsResults.some(c => tsCandKey(c) === tsSelectedKey)) { /* 선택 유지(같은 작품이 후보에 없을 수 있음) */ }
          if (!tsResults.length) { tsKey = ''; tsGuide('찾은 표지가 없어요 · 직접 넣을 수 있어요', 'empty'); return; } // 실패·없음은 키를 비워 blur/재입력 때 다시 시도
          tsNote = '';
          renderTitleSuggest();
        } catch (e) {
          if (seq === tsSeq) { tsKey = ''; tsGuide('찾은 표지가 없어요 · 직접 넣을 수 있어요', 'empty'); }
        }
      };
      const scheduleTitleSuggest = () => {
        clearTimeout(tsTimer); tsTimer = 0;
        if (draft.visibility === 'private') { if (String(draft.title || '').trim()) tsPrivateGuide(); else clearTitleSuggest(); return; }
        const title = String(draft.title || '').trim();
        if (!title) { clearTitleSuggest(); return; }
        const key = `${draft.kind}|${title}`;
        if (key === tsKey) return; // 같은 제목·카테고리로 이미 검색함(진행 중 포함)
        tsPending = true;
        const delay = tsComposing ? 900 : (title.length >= 2 ? 500 : 1200); // 조합 중이면 900ms: 빠른 한글 입력은 조합이 끝난 뒤에만 검색 · 조합이 안 끝나는 기기에서도 900ms 뒤 검색
        tsTimer = setTimeout(() => {
          tsTimer = 0;
          if (!sheetEl.isConnected) { cancelTitleSuggest(); return; }
          if (draft.visibility === 'private') { tsPrivateGuide(); return; }
          const t2 = String(draft.title || '').trim();
          if (!t2) { clearTitleSuggest(); return; }
          const k2 = `${draft.kind}|${t2}`;
          if (k2 === tsKey) { tsPending = false; return; }
          runTitleSuggest(t2, k2);
        }, delay);
      };
      const flushTitleSuggest = () => {
        if (draft.visibility === 'private') { if (String(draft.title || '').trim()) tsPrivateGuide(); else clearTitleSuggest(); return; }
        const title = String(draft.title || '').trim();
        if (!title) { clearTitleSuggest(); return; }
        const key = `${draft.kind}|${title}`;
        clearTimeout(tsTimer); tsTimer = 0; tsPending = false;
        if (key === tsKey) return;
        if (!sheetEl.isConnected) { cancelTitleSuggest(); return; }
        runTitleSuggest(title, key);
      };
      // 제목이 바뀌면 자동 선택·자동으로 채운 값·표지를 선택 전 상태로 되돌린다(작품이 섞이지 않게)
      const resetTitleSelection = () => {
        if (!tsSelectedKey) return;
        const m = draft.meta || {};
        if (tsAutoFilled) for (const k of Object.keys(tsAutoFilled)) { if (m[k] === tsAutoFilled[k]) delete m[k]; }
        if (tsBaseMeta) for (const k of ['source', 'source_id', 'tmdb_id', 'cover_url']) { if (tsBaseMeta[k] == null) delete m[k]; else m[k] = tsBaseMeta[k]; }
        if (tsAppliedKey && draft.content_key === tsAppliedKey) draft.content_key = tsBaseKey;
        if (tsCoverBackup) { coverDraft = tsCoverBackup.coverDraft; coverPreviewSrc = tsCoverBackup.preview; draft.cover = tsCoverBackup.cover; }
        tsSelectedKey = null; tsAppliedKey = null; tsBaseKey = null; tsBaseMeta = null; tsAutoFilled = null; tsCoverBackup = null;
        coverOpSeq++;
        const ci = q('#rec-creator'); if (ci) ci.value = (draft.meta && draft.meta.creator) || '';
        renderMetaChips(); renderCoverBox(); syncTitleSelected();
      };
      const applyTitleCandidate = async (i) => {
        const c = tsResults[i]; if (!c) return;
        collect();
        const pick = ++coverOpSeq;
        const m = draft.meta || (draft.meta = {});
        const prevAuto = tsAutoFilled || {};
        if (!tsSelectedKey) {
          // 첫 선택 — 되돌릴 기준 상태 저장
          tsCoverBackup = { coverDraft, preview: coverPreviewSrc, cover: draft.cover ? JSON.parse(JSON.stringify(draft.cover)) : null };
          tsBaseKey = draft.content_key || null;
          tsBaseMeta = { source: m.source, source_id: m.source_id, tmdb_id: m.tmdb_id, cover_url: m.cover_url };
        } else {
          // 다른 카드로 바꿈 — 이전 자동값 중 사용자가 고치지 않은 것만 제거
          for (const k of Object.keys(prevAuto)) { if (m[k] === prevAuto[k]) delete m[k]; }
          if (tsAppliedKey && draft.content_key === tsAppliedKey) draft.content_key = tsBaseKey;
        }
        const ci = q('#rec-creator');
        if (ci && prevAuto.creator && ci.value === prevAuto.creator) ci.value = '';
        tsSelectedKey = tsCandKey(c);
        // 기존 기록의 content_key 는 유지(배우자 리뷰와 묶음 유지) · 새 기록만 후보 키를 넣는다
        if (c.content_key && !tsBaseKey) { draft.content_key = c.content_key; tsAppliedKey = c.content_key; } else tsAppliedKey = null;
        const add = candidateToMeta(c);
        // 비어 있는 메타 칸만 채우고, 자동으로 채운 값은 따로 기억한다
        tsAutoFilled = {};
        for (const k of ['year', 'creator', 'genre', 'publisher']) { if ((m[k] == null || m[k] === '') && add[k]) { m[k] = add[k]; tsAutoFilled[k] = add[k]; } }
        m.source = add.source;
        if (add.source_id) m.source_id = add.source_id; else delete m.source_id;
        if (add.tmdb_id) m.tmdb_id = add.tmdb_id; else delete m.tmdb_id;
        if (add.cover_url) m.cover_url = add.cover_url; else delete m.cover_url;
        if (tsAutoFilled.creator && ci && !ci.value) ci.value = tsAutoFilled.creator;
        renderMetaChips();
        syncTitleSelected();
        const infoFilled = !!(m.year || m.creator || m.genre); // 표지 외에 연도·제작사·장르도 채웠는지
        const toastDone = () => toast(infoFilled ? '표지·정보를 채웠어요' : '표지를 채웠어요');
        // 표지: 로컬 후보는 그대로 · TMDB·원격 전용(remote) 출처는 원격 URL · 나머지는 640px WebP 사본(실패 시 원격 URL)
        if (c.local && c.cover && recCoverOf(c.cover)) { coverDraft = null; coverPreviewSrc = recCoverFull(c.cover) || recCoverThumb(c.cover) || ''; draft.cover = JSON.parse(JSON.stringify(c.cover)); renderCoverBox(); toastDone(); return; }
        if (c.cover_url && (c.source === 'tmdb' || c.remote)) {
          const ru = recHttpsUrl(c.cover_url);
          if (ru) { coverDraft = null; draft.cover = { url: ru, source: c.source || null, ref: c.source_id || null }; coverPreviewSrc = ru; renderCoverBox(); toastDone(); }
          else toast('표지를 받지 못했어요 — ‘표지 사진’으로 직접 올려 주세요');
          return;
        }
        if (c.cover_url) {
          coverBusyN++;
          try {
            const out = await fetchCoverDraft(c.cover_url, processRecordPhoto);
            if (pick !== coverOpSeq) return; // 그사이 다른 카드를 골랐거나 표지를 바꿨다 — 늦게 끝난 결과는 버린다
            if (out) { coverDraft = out; coverPreviewSrc = out.full; draft.cover = null; }
            else { const ru = recHttpsUrl(c.cover_url); if (ru) { coverDraft = null; draft.cover = { url: ru, source: c.source || null, ref: c.source_id || null }; coverPreviewSrc = ru; } }
            renderCoverBox(); toastDone();
          } finally { coverBusyN = Math.max(0, coverBusyN - 1); }
          return;
        }
        toast('정보를 채웠어요');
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
        // v1.2.31 카테고리별 양식 — 새 값은 모두 기존 meta 하위 필드로만 저장한다
        const setMeta = (key, sel) => { const v = val(sel); if (v == null) return; draft.meta = draft.meta || {}; const s = String(v).trim(); if (s) draft.meta[key] = s; else delete draft.meta[key]; };
        setMeta('place', '#rec-place');
        setMeta('creator', '#rec-creator');
        setMeta('season', '#rec-season');
        setMeta('quote', '#rec-quote');
        setMeta('seat', '#rec-seat');
        setMeta('cast', '#rec-cast');
      };

      paintAll();
      // 기존 표지 원본급이 IndexedDB에 있으면 미리보기를 크게 갱신
      if (draft.cover && draft.cover.asset && !coverDraft) {
        resolveAsset(st0, draft.cover.asset).then(full => { if (full && !coverDraft) { coverPreviewSrc = full; renderCoverBox(); } }).catch(() => {});
      }

      sheetEl.addEventListener('input', (e) => {
        if (e.target && e.target.id === 'rec-rating') { draft.rating = Number(e.target.value) || 0; paintRating(); return; }
        collect();
        if (e.target && e.target.id === 'rec-title') { if (tsSelectedKey) resetTitleSelection(); scheduleTitleSuggest(); }
      });
      // v1.2.38: IME 조합 중에는 900ms 만큼 더 기다렸다가 검색(중간 글자 외부 전송 최소화) · 조합이 끝나면 그 시점부터 500ms 디바운스 재시작 · 포커스가 빠지면 대기 중 자동 검색을 바로 시작
      sheetEl.addEventListener('compositionstart', (e) => { if (e.target && e.target.id === 'rec-title') tsComposing = true; });
      sheetEl.addEventListener('compositionend', (e) => { if (e.target && e.target.id === 'rec-title') { tsComposing = false; collect(); if (tsSelectedKey) resetTitleSelection(); scheduleTitleSuggest(); } });
      sheetEl.addEventListener('focusout', (e) => {
        if (e.target && e.target.id === 'rec-title') flushTitleSuggest();
      });
      // v1.2.29: 미리보기·제안 이미지 로드 실패 시 깨진 아이콘 대신 안내
      sheetEl.addEventListener('error', (e) => {
        const im = e.target;
        if (!im || im.tagName !== 'IMG' || !im.hasAttribute || !im.hasAttribute('data-rec-img')) return;
        if (im.closest && im.closest('.rec-ts-card')) { const card = im.closest('.rec-ts-card'); card.classList.add('noimg'); im.style.display = 'none'; return; }
        const pv = im.closest ? im.closest('.rec-cover-prev') : null;
        if (pv) { im.style.display = 'none'; if (!pv.querySelector('.rec-cover-fail')) { const d = document.createElement('div'); d.className = 'tiny muted rec-cover-fail'; d.textContent = '미리보기를 불러오지 못했어요 — 다른 표지를 골라 주세요'; pv.insertBefore(d, pv.firstChild); } }
      }, true);
      sheetEl.addEventListener('click', async (e) => {
        const t = e.target;
        if (!t || !t.closest) return;
        if (t.closest('[data-rec-cancel]')) { cancelTitleSuggest(); tsComposing = false; closeSheet(); return; }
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
            // v1.2.31: 카테고리별 양식·날짜·후기 안내·원톡 양식 버튼이 카테고리에 맞게 통째로 바뀐다(기존에 고른 값은 draft 에 남아 유지)
            const kf = q('#rec-kind-form'); if (kf) kf.innerHTML = kindFormHTML(k, draft) + REC_DATE_HINT;
            const ex = q('#rec-extra-box'); if (ex) ex.innerHTML = extraFieldsHTML(k, draft);
            const rv = q('#rec-review'); if (rv) rv.placeholder = (REC_KIND_FORMS[k] || REC_KIND_FORMS.game).reviewPlaceholder;
            const tplBox = q('#rec-review-tpls'); if (tplBox) tplBox.innerHTML = reviewTplHTML(k);
            if (tsSelectedKey) resetTitleSelection();
            scheduleTitleSuggest();
          }
          return;
        }
        const kfp = t.closest('[data-rec-kf-platform]');
        if (kfp) {
          collect();
          draft.meta = draft.meta || {};
          const p = kfp.dataset.recKfPlatform;
          if (draft.meta.platform === p) delete draft.meta.platform; else draft.meta.platform = p;
          sheetEl.querySelectorAll('[data-rec-kf-platform]').forEach(b => { const on = recPlatformChipOn(draft.meta.platform, b.dataset.recKfPlatform); b.classList.toggle('active', on); b.setAttribute('aria-pressed', on ? 'true' : 'false'); });
          return;
        }
        const tplBtn = t.closest('[data-rec-tpl]');
        if (tplBtn) {
          collect();
          const add = tplBtn.dataset.recTpl || '';
          const ta = q('#rec-review');
          const cur = ta ? ta.value : (draft.review || '');
          if (add && !cur.includes(add)) {
            const sep = cur && !cur.endsWith('\n') ? '\n' : '';
            const next = cur + sep + add;
            draft.review = next;
            if (ta) { ta.value = next; ta.focus(); try { ta.setSelectionRange(next.length, next.length); } catch (e0) {} }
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
          const vOn = draft.tags.includes(v) || (v === '액션' && draft.tags.includes('액션/RPG'));
          draft.tags = vOn ? draft.tags.filter(x => x !== v && !(v === '액션' && x === '액션/RPG')) : [...draft.tags.filter(x => !(v === '액션' && x === '액션/RPG')), v];
          tg.classList.toggle('active', !vOn); tg.setAttribute('aria-pressed', !vOn ? 'true' : 'false');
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
          if (want === 'private') { if (String(draft.title || '').trim()) tsPrivateGuide(); else { if (tsSelectedKey) resetTitleSelection(); clearTitleSuggest(); } }
          else if (String(draft.title || '').trim()) scheduleTitleSuggest();
          return;
        }
        if (t.closest('[data-rec-meta-search]')) { runMetaSearch(); return; }
        const mp = t.closest('[data-rec-meta-pick]'); if (mp) { applyMetaCandidate(Number(mp.dataset.recMetaPick)); return; }
        if (t.closest('[data-rec-cover-pick]')) { const inp = q('#rec-cover-file'); if (inp) inp.click(); return; }
        if (t.closest('[data-rec-cover-remove]')) { coverOpSeq++; coverDraft = null; coverPreviewSrc = ''; draft.cover = null; tsCoverBackup = null; renderCoverBox(); return; } // v1.2.39: 표지를 지우면 되돌림 백업도 지운다
        const tsp = t.closest('[data-rec-ts-pick]'); if (tsp) { applyTitleCandidate(Number(tsp.dataset.recTsPick)); return; }
        if (t.closest('[data-rec-shots-pick]')) { const inp = q('#rec-shots-file'); if (inp) inp.click(); return; }
        const sdel = t.closest('[data-rec-shot-del]');
        if (sdel) { shotsDraft.splice(Number(sdel.dataset.recShotDel), 1); renderShotsBox(); return; }
        if (t.closest('[data-rec-save]')) { if (photoBusy || coverBusyN > 0) { toast('사진을 불러오는 중이에요'); return; } collect(); await save(); return; }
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
          const pickFile = ++coverOpSeq;
          coverBusyN++;
          try {
            const out = await processRecordPhoto(f, { maxDim: 640, quality: 0.78, thumbDim: 200, thumbQuality: 0.6 });
            if (pickFile === coverOpSeq) { coverDraft = out; coverPreviewSrc = out.full; draft.cover = null; tsCoverBackup = null; setPhotoErr(''); renderCoverBox(); } // v1.2.39(클로드 사후 검수): 직접 올린 표지는 되돌림 백업을 지워 제목을 바꿔도 사라지지 않게
          } catch (err) {
            setPhotoErr(photoErrorMessage(err)); toast('사진을 불러오지 못했어요 · ' + photoErrorShort(err));
          } finally { coverBusyN = Math.max(0, coverBusyN - 1); try { inp.value = ''; } catch (e0) {} }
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
        cancelTitleSuggest(); // 검증을 통과한 뒤에만 자동 검색을 정리한다(검증 실패로 시트가 남았을 때 '표지 찾는 중…' 고착 방지)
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
            review: textOrNull(draft.review), tags: Array.isArray(draft.tags) ? recTagListForKind(draft.kind, draft.tags) : [],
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
// v1.2.33: opts.baby=true 이면 「기록 › 육아 › 육아일기」 편집 — 같은 편집 시트를 쓰되 저장소는 state.baby_journal.diaries(기존 육아수첩과 같은 저장소),
//  새 육아일기 기본 공개는 '부부 공유', 태그 칩(준비·임신/수유/수면/…)을 함께 고른다.
export function openBabyDiaryEditor(diary) { return openDiaryEditor(diary || null, { baby: true }); }
export function openDiaryEditor(diary, opts = {}) {
  const isBaby = !!opts.baby;
  const st0 = store().state;
  const existing = diary || null;
  const today = todayKST();
  const shareListOf = (st) => isBaby ? babySharedList(st) : (st.culture_diary || (st.culture_diary = []));
  const privListOf = (st) => isBaby ? privBag(st).baby : privBag(st).diary;
  const idMapOf = (st) => privIds(st, isBaby ? 'baby' : 'diary');
  const readAll = (st) => isBaby ? readBabyDiary(st) : readDiary(st);
  const defaultVis = isBaby ? 'shared' : 'private';
  let draft = existing ? JSON.parse(JSON.stringify(existing)) : {
    id: null, title: '', date: today, body: '', author: (((st0.settings.records_self || st0.settings.records_author) === 'wife') ? 'wife' : (((st0.settings.records_self || st0.settings.records_author) === 'me') ? 'me' : null)), photos: [], tags: [], visibility: defaultVis,
  };
  if (!Array.isArray(draft.photos)) draft.photos = [];
  if (!Array.isArray(draft.tags)) draft.tags = [];
  // v1.2.29: 새 일기는 🔒 나만 보기(private)가 기본(2026-12-31 사용자 지시) · 기존 일기를 수정할 때는 저장된 원래 공개 범위를 그대로 유지한다
  // v1.2.33: 육아일기는 부부 공유(shared)가 기본
  if (existing) { if (draft.visibility !== 'private') draft.visibility = 'shared'; }
  else if (draft.visibility !== 'shared') draft.visibility = defaultVis;
  let photosDraft = draft.photos.map(p => ({ asset: p.asset || null, thumb: p.thumb || '', w: p.w || null, h: p.h || null }));
  let shotsLayout = draft.shots_layout || null; // v1.2.36: 장수별 콜라주 레이아웃 선택 키(없으면 기본 auto)
  let photoBusy = false;

  openSheet({
    title: isBaby ? (existing ? '육아일기 수정' : '육아일기 추가') : (existing ? '일기 수정' : '일기 추가'), html: '', wide: true, nested: true, id: isBaby ? 'rec-baby-edit-sheet' : 'rec-diary-edit-sheet',
    foot: `<button type="button" class="btn ghost auto" data-rec-dcancel>취소</button>${existing ? '<button type="button" class="btn danger auto" data-rec-ddel>삭제</button>' : ''}<button type="button" class="btn primary" data-rec-dsave>저장</button>`,
    onMount(sheetEl) {
      const q = (sel) => sheetEl.querySelector(sel);
      const bodyHTML = () => `<div class="rec-edit stack">
        <div class="field"><label for="rec-dtitle">제목 <span class="tiny muted">(선택)</span></label><input class="input" id="rec-dtitle" value="${esc(draft.title || '')}" placeholder="${isBaby ? '예: 첫 초음파 사진 · 오늘의 메모' : '예: 12월 25일의 기록'}" maxlength="80" autocomplete="off"></div>
        ${isBaby ? `<div class="field"><label>태그 <span class="tiny muted">(선택 · 여러 개)</span></label><div class="chip-row rec-btags" role="group" aria-label="육아일기 태그">${BABY_DIARY_TAGS.map(t => `<button type="button" class="chip${draft.tags.includes(t) ? ' active' : ''}" aria-pressed="${draft.tags.includes(t) ? 'true' : 'false'}" data-rec-dtag="${esc(t)}">${esc(t)}</button>`).join('')}</div></div>` : ''}
        <div class="form-grid">
          <div class="field"><label for="rec-ddate">날짜</label>${dateInputHTML('rec-ddate', draft.date || today, { label: '날짜' })}</div>
        </div>
        <div class="field"><label for="rec-dbody">본문</label><textarea class="input" id="rec-dbody" rows="7" placeholder="${isBaby ? '오늘의 육아 이야기·메모 (임신 준비기 메모도 좋아요)' : '오늘 있었던 일·생각을 자유롭게'}">${esc(draft.body || '')}</textarea></div>
        <div class="field">
          <div class="rec-field-lbl">사진 <span class="tiny muted">(선택 · 최대 ${REC_SHOT_MAX}장 · HEIC 자동 변환)</span></div>
          <div id="rec-dshots-box"></div>
          <div id="rec-dlayout-box"></div>
          <input type="file" id="rec-dphotos-file" accept="image/*" multiple class="hidden">
          <div id="rec-dphoto-err" class="mem-photo-err" role="alert" hidden></div>
          <div class="tiny muted mt4">고화질로 저장해요. 예전에 올린 사진은 화질이 낮아요 — 다시 넣으면 원본에 가까운 화질로 바뀌어요.</div>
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
        const dlBox = q('#rec-dlayout-box');
        if (dlBox) dlBox.innerHTML = photosDraft.length ? shotsLayoutHTML(photosDraft.length, shotsLayout) : '';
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
        const dtg = t.closest('[data-rec-dtag]');
        if (dtg) { const v = dtg.dataset.recDtag; draft.tags = draft.tags.includes(v) ? draft.tags.filter(x => x !== v) : [...draft.tags, v]; dtg.classList.toggle('active', draft.tags.includes(v)); dtg.setAttribute('aria-pressed', draft.tags.includes(v) ? 'true' : 'false'); return; }
        const dl = t.closest('[data-rec-dlayout]'); if (dl) { shotsLayout = dl.dataset.recDlayout; renderShots(); return; }
        if (t.closest('[data-rec-dphotos-pick]')) { const inp = q('#rec-dphotos-file'); if (inp) inp.click(); return; }
        const sd = t.closest('[data-rec-dshot-del]'); if (sd) { photosDraft.splice(Number(sd.dataset.recDshotDel), 1); renderShots(); return; }
        if (t.closest('[data-rec-dsave]')) { if (photoBusy) { toast('사진을 불러오는 중이에요'); return; } collect(); await save(); return; }
        if (t.closest('[data-rec-ddel]')) {
          confirmSheet({
            title: isBaby ? '육아일기 삭제' : '일기 삭제', lines: [`<b>${esc(draft.title || '')}</b> ${isBaby ? '육아일기' : '일기'}를 삭제할까요?`, '사진은 30일 동안 보관한 뒤 정리돼요.'], confirmText: '삭제', tone: 'danger',
            onConfirm: () => {
              const st = store();
              const ex = readAll(st.state).find(x => x.id === draft.id);
              if (ex) {
                const sl = shareListOf(st.state), pl = privListOf(st.state);
                for (let i = sl.length - 1; i >= 0; i--) if (sl[i] && sl[i].id === draft.id) sl.splice(i, 1);
                for (let i = pl.length - 1; i >= 0; i--) if (pl[i] && pl[i].id === draft.id) pl.splice(i, 1);
                markAssetsDeleted(st.state, (ex.photos || []).map(p => p.asset).filter(Boolean));
                st.save(isBaby ? 'baby-diary-del' : 'diary-del');
                // v1.2.29: 비공개였던 일기면 서버 culture_private 에 삭제 표식(tombstone)을 남긴다 — 실패하면 대기열에 남겨 다음 pull 에서 재전송
                if (ex.visibility === 'private') { try { import('./private-sync.js').then(m => isBaby ? m.deletePrivateItem(st, 'baby', ex.id) : m.deletePrivateItem(st, 'diary', ex.id)).catch(() => {}); } catch (e) {} }
              }
              ui.mode = 'list'; ui.diaryId = null; ui.babyDiaryId = null; ui.seg = isBaby ? 'baby' : 'diary'; if (isBaby) ui.babyView = 'diary';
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
            const out = await processRecordPhoto(f, diaryPhotoOpts(f));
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
          const sp = shareListOf(st.state); const pv = privListOf(st.state);
          for (let i = sp.length - 1; i >= 0; i--) if (sp[i] && sp[i].id === entryId) sp.splice(i, 1);
          for (let i = pv.length - 1; i >= 0; i--) if (pv[i] && pv[i].id === entryId) pv.splice(i, 1);
          if (hadEntry && prevEntry) (prevEntry.visibility === 'private' ? pv : sp).push(prevEntry);
          // v1.2.29: 비공개 ID 표시·옮긴 사진 메타도 저장 전 상태로 되돌린다
          if (hadEntry && prevEntry) { const _m = idMapOf(st.state); if (prevEntry.visibility === 'private') _m[entryId] = 1; else delete _m[entryId]; moveEntryAssets(st.state, entryId, prevEntry.visibility === 'private'); }
          else { delete idMapOf(st.state)[entryId]; }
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
              await putAsset(id, s.full, { w: s.w, h: s.h, kind: isBaby ? 'baby' : 'diary', entry_id: entryId });
              newAssetIds.push(id);
              const meta = { id, entry_id: entryId, kind: isBaby ? 'baby' : 'diary', w: s.w, h: s.h, storage: 'idb', path: null, created_at: now, deleted_at: null, purge_after: null };
              addedAssets.push(meta); uploadJobs.push({ id, url: s.full });
              photosRef.push({ asset: id, thumb: s.thumb, w: s.w, h: s.h });
            } else if (s.asset) photosRef.push({ asset: s.asset, thumb: s.thumb, w: s.w || null, h: s.h || null });
            else if (s.thumb) photosRef.push({ thumb: s.thumb, w: s.w || null, h: s.h || null, ...(s.legacy ? { legacy: true } : {}) }); // v1.2.33(클로드 1차): 옛 육아수첩의 thumb-only 사진 보존
          }
          if (addedAssets.length) { if (draft.visibility === 'private') { privBag(st.state).assets.push(...addedAssets); uploadJobs.length = 0; } else st.state.culture_assets.push(...addedAssets); }
          const entry = {
            id: entryId, title, date: textOrNull(draft.date), body: textOrNull(draft.body), photos: photosRef,
            author: draft.author === 'wife' ? 'wife' : 'me', visibility: draft.visibility === 'private' ? 'private' : 'shared',
            shots_layout: (resolveShotLayout(photosRef.length, shotsLayout) || {}).id || null,
            created_at: existing && existing.created_at ? existing.created_at : now, updated_at: now,
          };
          if (isBaby) {
            // v1.2.33: 육아일기 — 태그·작성자·공개 범위 + 구버전 육아수첩 호환 필드(content·photo)도 함께 남긴다
            entry.tags = (Array.isArray(draft.tags) ? draft.tags : []).filter(Boolean).slice(0, 8);
            entry.content = entry.body || null;
            entry.photo = photosRef.length ? photosRef[0].thumb : null;
            entry.baby_kind = 'care';
          }
          const sharedList = shareListOf(st.state);
          const privList = privListOf(st.state);
          const cur = existing ? readAll(st.state).find(x => x.id === existing.id) : null;
          prevEntry = cur ? JSON.parse(JSON.stringify(cur)) : null; hadEntry = !!cur;
          if (entry.visibility === 'private') { for (let i = sharedList.length - 1; i >= 0; i--) if (sharedList[i] && sharedList[i].id === entryId) sharedList.splice(i, 1); }
          else { for (let i = privList.length - 1; i >= 0; i--) if (privList[i] && privList[i].id === entryId) privList.splice(i, 1); }
          // v1.2.29 (클로드 검수 반영): 「나만 보기」로 옮긴 ID 표시를 공유 문서에 남기고(병합 되살아남 방지), 이 일기의 사진 메타도 공유↔비공개 영역으로 함께 옮긴다
          { const _m = idMapOf(st.state); if (entry.visibility === 'private') _m[entryId] = 1; else delete _m[entryId]; }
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
          if (isBaby) { ui.seg = 'baby'; ui.babyView = 'diary'; ui.mode = 'babyDiary'; ui.babyDiaryId = entryId; }
          else { ui.seg = 'diary'; ui.mode = 'diary'; ui.diaryId = entryId; }
          closeSheet();
          showSavedDetailOnTab();
          toast(isBaby ? (existing ? '육아일기를 수정했어요' : '육아일기를 저장했어요') : (existing ? '일기를 수정했어요' : '일기를 저장했어요'));
          // v1.2.29 (클로드 2차 검수 반영): 비공개이거나 직전에 비공개였을 때만 서버 비공개 행을 갱신/삭제 표식한다
          if (entry.visibility === 'private' || (prevEntry && prevEntry.visibility === 'private')) {
            try { import('./private-sync.js').then(m => m.pushPrivateItem(isBaby ? 'baby' : 'diary', entryId, entry, entry.visibility === 'private')).catch(() => {}); } catch (e) {}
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
