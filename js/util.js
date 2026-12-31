// 공통 유틸 — 날짜(KST 기준), 금액 포맷, DOM/파일 도우미
import { iconSvg } from './icons.js';
export const APP_VERSION = '1.2.37';

// v1.2.34 달력 테마 5종 — 기본(깔끔 모던) · 옛날 벽걸이(한자 요일) · 에디토리얼 포스터(JAN./DEC.) · 모노하 레트로(2도 인쇄) · 미니멀 갤러리
export const CAL_THEME_IDS = ['default', 'wall', 'poster', 'monoha', 'gallery'];
export const CAL_THEME_META = [
  { id: 'default', name: '기본', desc: '깔끔한 모던 — 흰 바탕 · 선 없는 그리드 · Pretendard' },
  { id: 'wall', name: '옛날 벽걸이', desc: '동네 인쇄소 벽걸이 — 순백 종이 · 큰 붉은 달 숫자 · 日~土 한자 요일 · 고딕 볼드 숫자 · 음력·24절기' },
  { id: 'poster', name: '에디토리얼', desc: '매거진 에디토리얼 — 아이보리 종이 · Playfair Display 이탤릭체 월 제목 · 딥 버건디 · 가로 헤어라인' },
  { id: 'monoha', name: '모노하', desc: '2도 리소그래프 — 아이보리 종이 · 코발트 프레임 · 코랄 스탬프 · Space Mono' },
  { id: 'gallery', name: '갤러리', desc: '아트북 도록 — 쿨 화이트 · 격자선 없는 부양 그리드 · 얇은 Inter · 세이지 1색' },
];
export function normalizeCalTheme(v) { return CAL_THEME_IDS.includes(v) ? v : 'default'; }

// ── v1.2.34 옛날 벽걸이 달력 — 연도 간지(丙午年) · 24절기 · 음력(Intl 중국력) ──
const GANJI_STEMS = ['甲', '乙', '丙', '丁', '戊', '己', '庚', '辛', '壬', '癸'];
const GANJI_BRANCHES = ['子', '丑', '寅', '卯', '辰', '巳', '午', '未', '申', '酉', '戌', '亥'];
export function ganjiYear(y) {
  const n = ((Number(y) - 4) % 60 + 60) % 60;
  return GANJI_STEMS[n % 10] + GANJI_BRANCHES[n % 12];
}
// 한국천문연구원 달력자료(2026·2027년, KST) 24절기 날짜 — 벽걸이 테마에서만 표시
// 2026: https://astro.kasi.re.kr/life/post/calendarData?search_year=2026 · 2027: ?search_year=2027
export const SOLAR_TERMS = {
  '2026-01-05': '소한', '2026-01-20': '대한', '2026-02-04': '입춘', '2026-02-19': '우수', '2026-03-05': '경칩', '2026-03-20': '춘분',
  '2026-04-05': '청명', '2026-04-20': '곡우', '2026-05-05': '입하', '2026-05-21': '소만', '2026-06-06': '망종', '2026-06-21': '하지',
  '2026-07-07': '소서', '2026-07-23': '대서', '2026-08-07': '입추', '2026-08-23': '처서', '2026-09-07': '백로', '2026-09-23': '추분',
  '2026-10-08': '한로', '2026-10-23': '상강', '2026-11-07': '입동', '2026-11-22': '소설', '2026-12-07': '대설', '2026-12-22': '동지',
  '2027-01-05': '소한', '2027-01-20': '대한', '2027-02-04': '입춘', '2027-02-19': '우수', '2027-03-06': '경칩', '2027-03-21': '춘분',
  '2027-04-05': '청명', '2027-04-20': '곡우', '2027-05-06': '입하', '2027-05-21': '소만', '2027-06-06': '망종', '2027-06-21': '하지',
  '2027-07-07': '소서', '2027-07-23': '대서', '2027-08-08': '입추', '2027-08-23': '처서', '2027-09-08': '백로', '2027-09-23': '추분',
  '2027-10-08': '한로', '2027-10-24': '상강', '2027-11-08': '입동', '2027-11-22': '소설', '2027-12-07': '대설', '2027-12-22': '동지',
};
export function solarTerm(dateStr) { return SOLAR_TERMS[dateStr] || ''; }
// 한국천문연구원 달력자료(2026·2027년) 음력 월 시작일(양력) — Intl 중국력은 2026-10-10 을 음력 9.1 로 보지만
//  한국 음력(KASI)은 2026-10-11 이 음력 9.1 이다(합삭 시각·기준 시간대 차이). 표 범위 안에서는 KASI 값을 쓴다.
export const KASI_LUNAR_MONTHS = [
  ['2025-12-20', 11], ['2026-01-19', 12], ['2026-02-17', 1], ['2026-03-19', 2], ['2026-04-17', 3], ['2026-05-17', 4],
  ['2026-06-15', 5], ['2026-07-14', 6], ['2026-08-13', 7], ['2026-09-11', 8], ['2026-10-11', 9], ['2026-11-09', 10],
  ['2026-12-09', 11], ['2027-01-08', 12], ['2027-02-07', 1], ['2027-03-08', 2], ['2027-04-07', 3], ['2027-05-06', 4],
  ['2027-06-05', 5], ['2027-07-04', 6], ['2027-08-02', 7], ['2027-09-01', 8], ['2027-09-30', 9], ['2027-10-29', 10],
  ['2027-11-28', 11], ['2027-12-28', 12],
];
export function kasiLunar(dateStr) {
  const a = KASI_LUNAR_MONTHS[0][0], z = KASI_LUNAR_MONTHS[KASI_LUNAR_MONTHS.length - 1][0];
  if (dateStr < a || dateStr > z) return null;
  let hit = null;
  for (const [d0, m] of KASI_LUNAR_MONTHS) { if (d0 <= dateStr) hit = [d0, m]; else break; }
  if (!hit) return null;
  const d = diffDays(hit[0], dateStr) + 1;
  return { m: hit[1], d, leap: false };
}
let lunarFmt;
let lunarOk = true;
const lunarCache = new Map();
export function lunarDate(dateStr) {
  if (!dateStr) return null;
  if (lunarCache.has(dateStr)) return lunarCache.get(dateStr);
  let out = null;
  try {
    const k = kasiLunar(dateStr); // v1.2.34: 2026~2027 한국천문연구원 음력 우선(Intl 중국력 1일 차이 보정)
    if (k) {
      const text = k.d === 1 ? '초하루' : k.d === 15 ? '보름' : `${k.m}.${k.d}`;
      out = { m: k.m, d: k.d, leap: false, text, full: `음력 ${k.m}월 ${k.d}일` };
    } else if (lunarOk) {
      if (lunarFmt === undefined) {
        try { lunarFmt = new Intl.DateTimeFormat('ko-KR-u-ca-chinese', { month: 'numeric', day: 'numeric', timeZone: 'Asia/Seoul' }); } catch (e) { lunarFmt = null; lunarOk = false; }
      }
      if (lunarFmt) {
        const [yy, mm, dd] = String(dateStr).split('-').map(Number);
        const dt = new Date(Date.UTC(yy, mm - 1, dd, 3)); // KST 정오 기준 — 시간대 영향 없음
        let rawM = '', day = '';
        lunarFmt.formatToParts(dt).forEach((p) => { if (p.type === 'month') rawM = p.value; else if (p.type === 'day') day = p.value; });
        const leap = /윤/.test(rawM);
        const m = parseInt(rawM.replace(/[^0-9]/g, ''), 10);
        const d = parseInt(day, 10);
        if (m >= 1 && d >= 1) {
          const p = leap ? `윤${m}` : String(m);
          const text = d === 1 ? (leap ? `윤${m}.1` : '초하루') : d === 15 ? (leap ? `윤${m}.15` : '보름') : `${p}.${d}`;
          out = { m, d, leap, text, full: `음력 ${leap ? '윤' : ''}${m}월 ${d}일` };
        }
      }
    }
  } catch (e) { out = null; }
  lunarCache.set(dateStr, out);
  return out;
}

// ── 대칭 호칭 — 고정 '본인/아내' 없이 설정한 표시 이름을 모든 화면에서 사용 ──
export const DEFAULT_MEMBER_NAMES = { me: 'A', wife: 'B', shared: '공동' };
export function memberName(profile, member) {
  if (member === 'me') return ((profile && profile.display_name_me) || '').trim() || DEFAULT_MEMBER_NAMES.me;
  if (member === 'wife') return ((profile && profile.display_name_wife) || '').trim() || DEFAULT_MEMBER_NAMES.wife;
  return DEFAULT_MEMBER_NAMES.shared;
}
export function memberInitial(profile, member) {
  const n = memberName(profile, member);
  return n.slice(0, 1).toUpperCase();
}
export function ownerName(state, owner) { return memberName(state && state.profile, owner); }
export const KST_OFFSET_MS = 9 * 3600 * 1000;

export function todayKST() {
  return new Date(Date.now() + KST_OFFSET_MS).toISOString().slice(0, 10);
}
export function nowKST() {
  return new Date(Date.now() + KST_OFFSET_MS).toISOString().replace('T', ' ').slice(0, 16);
}
export function monthOf(dateStr) { return (dateStr || '').slice(0, 7); }
export function currentMonthKST() { return todayKST().slice(0, 7); }

export function parseDate(s) {
  if (!s) return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(s));
  if (!m) return null;
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  return isNaN(d.getTime()) ? null : d;
}
export function fmtDateUTC(d) { return d.toISOString().slice(0, 10); }
export function addDays(dateStr, n) {
  const d = parseDate(dateStr);
  if (!d) return null;
  d.setUTCDate(d.getUTCDate() + n);
  return fmtDateUTC(d);
}
export function diffDays(fromStr, toStr) {
  const a = parseDate(fromStr), b = parseDate(toStr);
  if (!a || !b) return null;
  return Math.round((b - a) / 86400000);
}
// v1.2.8 — 연속(다일) 일정: 종료일(endDate)까지 며칠짜리인지 · 그 날짜가 기간 안에 있는지
export function eventEndDate(ev) {
  if (!ev || !ev.date) return null;
  return (ev.endDate && ev.endDate > ev.date) ? ev.endDate : ev.date;
}
export function eventSpanDays(ev) {
  if (!ev || !ev.date) return 1;
  const d = diffDays(ev.date, eventEndDate(ev));
  return d != null && d >= 0 ? d + 1 : 1;
}
export function eventCovers(ev, date) {
  if (!ev || !ev.date || !date) return false;
  return date >= ev.date && date <= eventEndDate(ev);
}
export function daysInMonth(y, m) { return new Date(Date.UTC(y, m, 0)).getUTCDate(); }
export function addMonths(month, delta) {
  const [y, m] = month.split('-').map(Number);
  const d = new Date(Date.UTC(y, m - 1 + delta, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}
export function monthRange(month) {
  const [y, m] = month.split('-').map(Number);
  const last = daysInMonth(y, m);
  return { start: `${month}-01`, end: `${month}-${String(last).padStart(2, '0')}`, days: last };
}
export function weekdayKR(dateStr) {
  const d = parseDate(dateStr);
  return d ? ['일', '월', '화', '수', '목', '금', '토'][d.getUTCDay()] : '';
}
// v1.2.36 전역 날짜 표기 통일 — 공문서 정석 `YYYY. M. D.(요일)` (예: 2026. 12. 31.(목)) · 내부 저장 ISO(YYYY-MM-DD)는 그대로 둔다
export function fmtKoDate(dateStr, withWeekday = true) {
  const d = parseDate(dateStr);
  if (!d) return '';
  const s = `${d.getUTCFullYear()}. ${d.getUTCMonth() + 1}. ${d.getUTCDate()}.`;
  return withWeekday ? `${s}(${['일', '월', '화', '수', '목', '금', '토'][d.getUTCDay()]})` : s;
}
// 줄바꿈이 일어나면 안 되는 평문 문자열 안에 넣을 때 — 날짜 안의 공백을 줄바꿈 없는 공백(NBSP)으로 바꾼다
export function fmtKoDateNB(dateStr, withWeekday = true) {
  return fmtKoDate(dateStr, withWeekday).replace(/ /g, '\u00A0');
}
export function fmtKoRange(a, b, withWeekday = true) {
  if (!a && !b) return '';
  if (!b) return fmtKoDate(a, withWeekday);
  if (!a) return fmtKoDate(b, withWeekday);
  return `${fmtKoDate(a, withWeekday)} ~ ${fmtKoDate(b, withWeekday)}`;
}
export function fmtKoMonth(monthStr) {
  const m = /^(\d{4})-(\d{1,2})/.exec(String(monthStr || ''));
  return m ? `${+m[1]}년 ${+m[2]}월` : String(monthStr || '');
}
export function prettyDate(dateStr, withWeekday = true) {
  return fmtKoDate(dateStr, withWeekday) || '미입력';
}
// HTML 조각 — 날짜가 중간에서 줄바꿈되지 않도록 nowrap span 으로 감싼다
export function koDateSpan(dateStr, withWeekday = true, cls = '') {
  const t = fmtKoDate(dateStr, withWeekday);
  return t ? `<span class="nw${cls ? ' ' + cls : ''}">${esc(t)}</span>` : '';
}
export function ageFromBirth(birth, today) {
  const b = parseDate(birth), t = parseDate(today || todayKST());
  if (!b || !t) return null;
  let age = t.getUTCFullYear() - b.getUTCFullYear();
  const md = (t.getUTCMonth() - b.getUTCMonth()) || (t.getUTCDate() - b.getUTCDate());
  if (md < 0) age--;
  return age;
}
export function monthsUntil(fromStr, toStr) {
  const a = parseDate(fromStr), b = parseDate(toStr);
  if (!a || !b) return null;
  return (b.getUTCFullYear() - a.getUTCFullYear()) * 12 + (b.getUTCMonth() - a.getUTCMonth());
}

export function esc(v) {
  return String(v == null ? '' : v)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}
export function uid(prefix = 'id') {
  return `${prefix}_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
}

export function fmtWon(n) {
  if (n == null || isNaN(Number(n))) return '미확인';
  return `${Math.round(Number(n)).toLocaleString('ko-KR')}원`;
}
export function fmtWonPlain(n) {
  if (n == null || isNaN(Number(n))) return '미확인';
  return Math.round(Number(n)).toLocaleString('ko-KR');
}
export function fmtMan(n) {
  if (n == null || isNaN(Number(n))) return '미확인';
  const v = Math.round(Number(n) / 1000) / 10; // 만 단위, 소수 1자리
  const s = Number.isInteger(v) ? String(v) : v.toFixed(1);
  return `${s}만`;
}
export function fmtSignedMan(n) {
  if (n == null || isNaN(Number(n))) return '확인 필요';
  const sign = n > 0 ? '+' : n < 0 ? '−' : '';
  return `${sign}${fmtMan(Math.abs(n))}`;
}
// 배분표 우측 "잔액" 표시 — 양수 잉여는 +, 부족(음수)은 − 부호를 그대로 보존한다.
export function balanceLabel(n) {
  if (n == null || isNaN(Number(n))) return '잔액 확인 필요';
  const v = Math.round(Number(n));
  return `잔액 ${fmtSignedMan(v)}`;
}
export function fmtCellAmount(n, narrow = false) { // 달력 칸용: v1.2.20 — 6자리까지 원문 그대로, 7자리(또는 320px 좁은 폭)부터 만 단위 축약
  if (n == null || isNaN(Number(n))) return '';
  const abs = Math.abs(n);
  const sign = n < 0 ? '-' : '+';
  const limit = narrow ? 100000 : 1000000;
  if (abs >= limit) {
    const v = Math.round(abs / 1000) / 10;
    return `${sign}${Number.isInteger(v) ? v : v.toFixed(1)}만`;
  }
  return `${sign}${Math.round(abs).toLocaleString('ko-KR')}`;
}
export function fmtPct(n, digits = 0) {
  if (n == null || isNaN(Number(n))) return '—';
  return `${Number(n).toFixed(digits)}%`;
}
export function fmtQty(n, unit) {
  if (n == null || isNaN(Number(n))) return unit ? `미입력` : '미입력';
  const v = Math.round(Number(n) * 10) / 10;
  return `${v}${unit ? ' ' + unit : ''}`;
}

export function ddayInfo(dateStr, today) {
  if (!dateStr) return null;
  const t = today || todayKST();
  const d = diffDays(t, dateStr);
  if (d == null) return null;
  let label, tone;
  if (d === 0) { label = 'D-day'; tone = 'danger'; }
  else if (d > 0 && d <= 7) { label = `D-${d}`; tone = d <= 3 ? 'danger' : 'warn'; }
  else if (d > 7) { label = `D-${d}`; tone = 'muted'; }
  else if (d === -1) { label = '어제 지남'; tone = 'danger'; }
  else { label = `${Math.abs(d)}일 지남`; tone = 'danger'; }
  return { days: d, label, tone };
}
export function ddayChip(dateStr, today) {
  const info = ddayInfo(dateStr, today);
  if (!info) return `<span class="chip-unknown">미확인</span>`;
  return `<span class="dday tone-${info.tone}">${esc(info.label)}</span>`;
}
export function badge(text, tone = 'muted', extra = '') {
  return `<span class="badge tone-${tone} ${extra}">${esc(text)}</span>`;
}

export async function sha256Hex(text) {
  const buf = new TextEncoder().encode(text);
  const hash = await crypto.subtle.digest('SHA-256', buf);
  return Array.from(new Uint8Array(hash)).map(b => b.toString(16).padStart(2, '0')).join('');
}

// Android APK WebView는 <a download>로 파일을 저장하지 못한다. 네이티브 저장 다리가 있으면
// (window.RakHomeSave.saveBase64 → MediaStore Downloads/RakHome 또는 공유 시트) 그쪽으로 보내고 결과를 돌려준다.
export function saveBase64Native(filename, mime, base64) {
  if (typeof window === 'undefined' || !window.RakHomeSave || typeof window.RakHomeSave.saveBase64 !== 'function') return null;
  try { return String(window.RakHomeSave.saveBase64(filename, mime, base64) || ''); } catch (e) { return 'err:' + (e && e.message ? e.message : e); }
}
export function nativeSaveMessage(result, filename) {
  if (!result) return null;
  if (result.indexOf('err:') === 0) return '파일로 저장하지 못했어요';
  if (result === 'share') return '공유 창을 열었어요 — 저장할 곳을 골라 주세요';
  return `${result}에 저장했어요`;
}
export function textToBase64(text) {
  const bytes = new TextEncoder().encode(String(text == null ? '' : text));
  let bin = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
  return btoa(bin);
}
export function downloadText(filename, text, mime = 'application/json') {
  // Android APK: 네이티브 저장 다리 우선
  const nativeRes = saveBase64Native(filename, mime, textToBase64(text));
  if (nativeRes !== null) return { ok: nativeRes.indexOf('err:') !== 0, android: true, result: nativeRes, filename, message: nativeSaveMessage(nativeRes, filename) };
  const blob = new Blob([text], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = filename;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
  return { ok: true, android: false, filename, message: null };
}

export function readFileText(file) {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result || ''));
    r.onerror = () => reject(r.error);
    r.readAsText(file);
  });
}
export function readFileDataURL(file) {
  return new Promise((resolve, reject) => {
    try {
      const r = new FileReader();
      r.onload = () => resolve(String(r.result || ''));
      r.onerror = () => reject(r.error || new Error('파일을 읽지 못했어요'));
      r.onabort = () => reject(r.error || new Error('파일 읽기가 취소됐어요'));
      r.readAsDataURL(file);
    } catch (e) { reject(e); }
  });
}

// ── 사진 처리(Android WebView 대응) ───────────────────────────────
// v1.2.22 — 락핏 v1.0.28~31 실기기 검증 파이프라인 이식:
// ① 25MB 선검사 → ② 원본 바이트 읽기(arrayBuffer → 실패 시 FileReader·단계별 12초 제한) →
// ③ 앞 32바이트 magic byte 판별(JPEG/PNG/WebP/GIF/BMP/AVIF/HEIC·HEIF) →
// ④ HEIC 여부는 확장자·MIME·magic byte로 판단하되 디코드는 먼저 시도(내용이 JPEG인 .heic 등) →
// ⑤ 디코드 다중 폴백: createImageBitmap(메모리 Blob) → blob: URL Image → 1.5MB 이하만 data: URL Image →
// ⑥ 캔버스 리사이즈(정사각 크롭/비율 유지) → ⑦ 실패 시 실제 형식·용량·실패 단계를 담은 정확한 진단.
// v1.2.23 — 내용이 실제 HEIC/HEIF이고 Android APK 네이티브 디코더(window.RakHomePhoto)가 있으면
//  먼저 네이티브로 변환한다(ImageDecoder API 28+ / BitmapFactory 폴백 · 배경 스레드 · 장변 1600px JPEG).
//  결과 JPEG는 Blob → createImageBitmap/blob URL로 디코드해 기존 640px 캔버스 리사이즈로 이어진다.
//  웹(아이폰 Safari·데스크톱)은 이 다리가 없어 기존 경로 그대로(브라우저가 HEIC를 읽으면 성공, 아니면 안내).
// Android content:// 파일은 blob: URL·큰 data: URL을 img.src에 넣으면 WebView가 읽지 못하는 경우가 있어,
// 원본 바이트를 한 번 읽어 새 메모리 Blob으로 다시 감싼 뒤 디코드한다(원본 File은 파이프라인이 끝난 뒤에만 비운다).
const PHOTO_MAX_BYTES = 25 * 1024 * 1024;
const PHOTO_DATAURL_MAX = 1.5 * 1024 * 1024; // data: URL Image 폴백은 작은 파일만(URL 길이·OOM 방지)
const PHOTO_STEP_TIMEOUT = 12000;            // 단계별 제한(ms)
const PHOTO_MAX_PIXELS = 60 * 1000 * 1000;   // 6000만 화소 초과 해상도는 메모리 보호를 위해 거절
export const PHOTO_NATIVE_MAXDIM = 1600;      // v1.2.23: 네이티브 HEIC 변환 장변 상한(px) — 16:9도 640 정사각 크롭에 충분한 해상도
export const PHOTO_NATIVE_MAX_BYTES = 15 * 1024 * 1024; // 네이티브로 넘기는 HEIC 원본 최대 15MB(base64 약 20MB)
const PHOTO_NATIVE_TIMEOUT = 20000;          // 네이티브 변환 대기(ms) — 초과 시 실패 처리 후 JS 폴백 시도
let photoNativeSeq = 0;
const photoNativePending = new Map();
// 네이티브(Java) 결과 콜백 — window.onRakHomePhotoResult(id, jsonString)
if (typeof window !== 'undefined' && !window.__rakhomePhotoHook) {
  window.__rakhomePhotoHook = true;
  window.onRakHomePhotoResult = function (id, json) {
    const p = photoNativePending.get(id);
    if (!p) return;
    photoNativePending.delete(id);
    clearTimeout(p.timer);
    try {
      const res = typeof json === 'string' ? JSON.parse(json) : json;
      if (res && res.ok) p.resolve(res);
      else p.reject(photoError('native', res && res.code ? String(res.code) : 'failed'));
    } catch (e) { p.reject(photoError('native', 'bad_result')); }
  };
}
function photoError(code, diag) { const e = new Error(code); e.code = code; if (diag) e.diag = diag; return e; }
export function photoNativeSupported() {
  try {
    return !!(typeof window !== 'undefined' && window.RakHomePhoto
      && typeof window.RakHomePhoto.isSupported === 'function' && window.RakHomePhoto.isSupported()
      && typeof window.RakHomePhoto.decodeBase64 === 'function'
      && typeof window.onRakHomePhotoResult === 'function');
  } catch (e) { return false; }
}
function photoNativeDecode(u8, maxDim) {
  return new Promise((resolve, reject) => {
    if (!photoNativeSupported()) { reject(photoError('native', 'unavailable')); return; }
    const id = 'h' + (++photoNativeSeq) + '_' + Date.now().toString(36);
    let b64;
    try { b64 = photoBytesToB64(u8); } catch (e) { reject(photoError('native', 'base64')); return; }
    const timer = setTimeout(() => {
      if (photoNativePending.has(id)) { photoNativePending.delete(id); reject(photoError('native', 'timeout')); }
    }, PHOTO_NATIVE_TIMEOUT);
    photoNativePending.set(id, { resolve, reject, timer });
    try { window.RakHomePhoto.decodeBase64(b64, maxDim || PHOTO_NATIVE_MAXDIM, id); }
    catch (e) { photoNativePending.delete(id); clearTimeout(timer); reject(photoError('native', 'call')); }
  });
}
function photoWithTimeout(promise, ms) {
  return new Promise((resolve, reject) => {
    let done = false;
    const tm = setTimeout(() => { if (!done) { done = true; reject(new Error('timeout')); } }, ms || PHOTO_STEP_TIMEOUT);
    Promise.resolve(promise).then(v => { if (!done) { done = true; clearTimeout(tm); resolve(v); } }, e => { if (!done) { done = true; clearTimeout(tm); reject(e); } });
  });
}
function photoKindLabel(kind, mime) {
  const m = String(mime || '').toLowerCase();
  if (kind === 'jpeg' || m === 'image/jpeg' || m === 'image/jpg') return 'JPEG';
  if (kind === 'png' || m === 'image/png') return 'PNG';
  if (kind === 'webp' || m === 'image/webp') return 'WebP';
  if (kind === 'gif' || m === 'image/gif') return 'GIF';
  if (kind === 'bmp' || m === 'image/bmp') return 'BMP';
  if (kind === 'avif' || m === 'image/avif') return 'AVIF';
  if (kind === 'heic' || /^image\/(heic|heif)/.test(m)) return 'HEIC';
  if (kind === 'empty') return '빈 파일';
  return m || '알 수 없는 형식';
}
function photoMimeLabel(type) {
  const t = String(type || '').toLowerCase();
  if (!t || t === 'application/octet-stream') return '';
  if (/^image\/(heic|heif)/.test(t)) return 'HEIC';
  return photoKindLabel('', t);
}
export function photoFileInfo(file) {
  const type = String((file && file.type) || '').toLowerCase();
  const name = String((file && file.name) || '').toLowerCase();
  const bytes = Math.max(0, Number((file && file.size) || 0));
  const kb = Math.round(bytes / 1024);
  const sizeTxt = bytes < 1024 ? '1KB 미만' : (kb >= 1024 ? ((Math.round(kb / 102.4) / 10) + 'MB') : (kb + 'KB'));
  const heic = /\.(heic|heif)$/.test(name) || /^image\/(heic|heif)/.test(type);
  return { type, name, bytes, sizeTxt, heic, typeTxt: heic ? 'HEIC' : (photoMimeLabel(type) || '사진') };
}
// 앞 32바이트 magic byte로 실제 형식 판별(확장자·MIME이 비었거나 틀려도 내용이 기준)
export function photoSniffBytes(u8) {
  if (!u8 || !u8.length) return { kind: 'empty', mime: '' };
  const b = i => (i < u8.length ? u8[i] : -1);
  if (b(0) === 0xFF && b(1) === 0xD8 && b(2) === 0xFF) return { kind: 'jpeg', mime: 'image/jpeg' };
  if (b(0) === 0x89 && b(1) === 0x50 && b(2) === 0x4E && b(3) === 0x47) return { kind: 'png', mime: 'image/png' };
  if (b(0) === 0x47 && b(1) === 0x49 && b(2) === 0x46) return { kind: 'gif', mime: 'image/gif' };
  if (b(0) === 0x42 && b(1) === 0x4D) return { kind: 'bmp', mime: 'image/bmp' };
  if (b(0) === 0x52 && b(1) === 0x49 && b(2) === 0x46 && b(3) === 0x46 && b(8) === 0x57 && b(9) === 0x45 && b(10) === 0x42 && b(11) === 0x50) return { kind: 'webp', mime: 'image/webp' };
  if (b(4) === 0x66 && b(5) === 0x74 && b(6) === 0x79 && b(7) === 0x70) { // ....ftyp
    let brand = '';
    for (let i = 8; i < 12 && i < u8.length; i++) brand += String.fromCharCode(u8[i]);
    if (brand === 'avif' || brand === 'avis') return { kind: 'avif', mime: 'image/avif' };
    if (brand === 'heic' || brand === 'heix' || brand === 'hevc' || brand === 'hevx' || brand === 'heim' || brand === 'heis' || brand === 'mif1' || brand === 'msf1') return { kind: 'heic', mime: 'image/heic' };
  }
  return { kind: 'unknown', mime: '' };
}
function photoDiagText(d) {
  const head = `${d.typeTxt || '사진'}${d.sizeTxt ? ' ' + d.sizeTxt : ''}`;
  const stageMap = { size: '25MB 초과', pixels: '해상도 초과(6000만 화소)', read: '읽기 실패', empty: '빈 파일', type: '이미지 형식 아님', decode: '디코드 실패', heic: 'HEIC 디코드 불가', native: 'HEIC 변환 실패', encode: '인코딩 실패' };
  const st = stageMap[d.stage] || '처리 실패';
  const tried = (d.steps || []).filter(s => s === 'native' || s === 'bitmap' || s === 'blob' || s === 'data' || s === 'data-skip');
  const label = s => (s === 'native' ? ('native' + (d.native ? ':' + d.native : '')) : (s === 'data-skip' ? 'data 생략' : s));
  const tries = tried.length ? ` (${tried.map(label).join('·')})` : '';
  return `${head} · ${st}${tries}`;
}
// 짧은 토스트용 — 예: "JPEG 4.2MB · 디코드 실패"
export function photoErrorShort(err) {
  const d = err && err.diag;
  if (!d) { const m = photoErrorMessage(err); return m.split(' — ')[0]; }
  return `${d.typeTxt || '사진'}${d.sizeTxt ? ' ' + d.sizeTxt : ''} · ${{ size: '용량 초과', pixels: '해상도 초과', read: '읽기 실패', empty: '빈 파일', type: '이미지 형식 아님', decode: '디코드 실패', heic: 'HEIC 변환 필요', native: 'HEIC 변환 실패', encode: '인코딩 실패' }[d.stage] || '처리 실패'}`;
}
export function photoErrorMessage(err) {
  const code = err && err.code;
  const diag = (err && err.diag) ? ` [진단: ${photoDiagText(err.diag)}]` : '';
  if (code === 'too_large') return '사진 용량이 너무 커요 — 다른 사진이나 JPG로 줄여서 다시 시도해 주세요' + diag;
  if (code === 'heic') {
    // v1.2.23: Android 네이티브 변환까지 실패한 경우와, 네이티브가 없는 웹(안내만)을 구분한다
    if (err.diag && err.diag.stage === 'native') {
      if (err.diag.native === 'too_large') return 'HEIC 사진이 너무 커서 변환하지 못했어요 — 용량을 줄이거나 JPG로 바꿔 주세요' + diag;
      return 'HEIC 사진을 변환하지 못했어요 — 다시 시도하거나 JPG로 바꿔 주세요' + diag;
    }
    return 'HEIC 사진은 여기서 바로 열 수 없어요 — JPG로 바꿔 다시 골라 주세요' + diag;
  }
  if (code === 'empty') return '사진 파일이 비어 있어요 — 기기에 내려받은 뒤 다시 골라 주세요' + diag;
  if (code === 'read') return '사진을 읽지 못했어요 — 다른 사진으로 다시 시도해 주세요' + diag;
  if (code === 'encode_failed') return '사진을 저장할 수 있게 변환하지 못했어요 — 다른 사진으로 시도해 주세요' + diag;
  if (code === 'unsupported') return '이 사진 형식은 열 수 없어요 — JPG 사진으로 다시 골라 주세요' + diag;
  return '사진을 처리하지 못했어요 — JPG 사진으로 다시 골라 주세요' + diag;
}
export function isLikelyImageFile(file) {
  if (!file) return false;
  const t = String(file.type || '').toLowerCase();
  if (t.indexOf('image/') === 0) return true;
  const n = String(file.name || '').toLowerCase();
  if (/\.(jpe?g|png|webp|gif|bmp|avif|heic|heif)$/.test(n)) return true;
  return t === '' || t === 'application/octet-stream'; // Android 사진 고르개는 type이 빈 문자열·octet-stream일 때가 있어 일단 시도한다
}
function photoBytesToB64(u8) {
  let bin = '';
  const CH = 0x8000;
  for (let i = 0; i < u8.length; i += CH) bin += String.fromCharCode.apply(null, u8.subarray(i, Math.min(u8.length, i + CH)));
  return btoa(bin);
}
// 읽기 실패와 디코드 실패를 분리 — arrayBuffer() 우선, 없거나 실패하면 FileReader.readAsDataURL → 바이트
async function photoReadBytes(file) {
  if (file && typeof file.arrayBuffer === 'function') {
    try {
      const ab = await photoWithTimeout(file.arrayBuffer(), PHOTO_STEP_TIMEOUT);
      if (ab && ab.byteLength) return { buf: new Uint8Array(ab), via: 'arrayBuffer' };
    } catch (e) {}
  }
  const dataUrl = await photoWithTimeout(new Promise((resolve, reject) => {
    try {
      const rd = new FileReader();
      rd.onload = () => resolve(String(rd.result || ''));
      rd.onerror = () => reject(rd.error || new Error('read-error'));
      rd.onabort = () => reject(rd.error || new Error('read-abort'));
      rd.readAsDataURL(file);
    } catch (e) { reject(e); }
  }), PHOTO_STEP_TIMEOUT);
  const i = dataUrl.indexOf(',');
  if (i < 0) throw new Error('read-error');
  const bin = atob(dataUrl.slice(i + 1));
  const u8 = new Uint8Array(bin.length);
  for (let k = 0; k < bin.length; k++) u8[k] = bin.charCodeAt(k);
  return { buf: u8, via: 'filereader' };
}
function photoImageLoad(url) {
  return photoWithTimeout(new Promise((resolve, reject) => {
    const im = new Image();
    im.onload = () => resolve(im);
    im.onerror = () => reject(new Error('image-error'));
    im.src = url;
  }), PHOTO_STEP_TIMEOUT);
}
// 다중 폴백: ① createImageBitmap(메모리 Blob · EXIF 회전 반영) → ② blob: URL Image → ③ 1.5MB 이하만 data: URL Image
async function photoDecodeBytes(u8, mime) {
  const steps = [];
  const type = mime || 'image/jpeg';
  const blob = new Blob([u8], { type });
  if (typeof createImageBitmap === 'function') {
    try {
      const bmp = await photoWithTimeout(createImageBitmap(blob, { imageOrientation: 'from-image' }), PHOTO_STEP_TIMEOUT);
      const w = Number(bmp && (bmp.width || 0)) || 0, h = Number(bmp && (bmp.height || 0)) || 0;
      if (w && h) return { src: bmp, w, h, step: 'bitmap', steps, release: () => { try { if (bmp && bmp.close) bmp.close(); } catch (e) {} } };
      try { if (bmp && bmp.close) bmp.close(); } catch (e0) {}
      steps.push('bitmap');
    } catch (e) { steps.push('bitmap'); }
  } else steps.push('bitmap');
  let blobUrl = '';
  try {
    blobUrl = URL.createObjectURL(blob);
    const im = await photoImageLoad(blobUrl);
    const w = Number(im.naturalWidth || im.width) || 0, h = Number(im.naturalHeight || im.height) || 0;
    if (w && h) return { src: im, w, h, step: 'blob', steps, release: () => { try { URL.revokeObjectURL(blobUrl); } catch (e) {} } };
    steps.push('blob');
  } catch (e2) { steps.push('blob'); }
  if (blobUrl) { try { URL.revokeObjectURL(blobUrl); } catch (e3) {} }
  if (u8.length <= PHOTO_DATAURL_MAX) {
    try {
      const im2 = await photoImageLoad(`data:${type};base64,${photoBytesToB64(u8)}`);
      const w2 = Number(im2.naturalWidth || im2.width) || 0, h2 = Number(im2.naturalHeight || im2.height) || 0;
      if (w2 && h2) return { src: im2, w: w2, h: h2, step: 'data', steps, release: () => {} };
      steps.push('data');
    } catch (e4) { steps.push('data'); }
  } else steps.push('data-skip');
  const err = new Error('decode');
  err.steps = steps;
  throw err;
}
// v1.2.23: 네이티브가 돌려준 JPEG data URL → 바이트 → 메모리 Blob → createImageBitmap / blob URL Image로 디코드
async function photoDecodeNativeResult(dataUrl) {
  const m = /^data:image\/jpeg;base64,([A-Za-z0-9+/=\s]+)$/.exec(String(dataUrl || ''));
  if (!m) throw new Error('bad-dataurl');
  const bin = atob(m[1].replace(/\s+/g, ''));
  const u8 = new Uint8Array(bin.length);
  for (let k = 0; k < bin.length; k++) u8[k] = bin.charCodeAt(k);
  if (!u8.length) throw new Error('empty-native');
  return await photoDecodeBytes(u8, 'image/jpeg');
}
async function decodePhotoFile(file) {
  const info = file ? photoFileInfo(file) : { type: '', name: '', bytes: 0, sizeTxt: '', heic: false, typeTxt: '사진' };
  if (!file) throw photoError('unsupported', { typeTxt: '사진', sizeTxt: '', stage: 'type', steps: ['type'] });
  if (info.bytes > PHOTO_MAX_BYTES) throw photoError('too_large', { typeTxt: info.typeTxt, sizeTxt: info.sizeTxt, stage: 'size', steps: ['size'] });
  let rd = null;
  try { rd = await photoReadBytes(file); }
  catch (e) { throw photoError('read', { typeTxt: info.typeTxt, sizeTxt: info.sizeTxt, stage: 'read', steps: ['read'] }); }
  const u8 = rd && rd.buf;
  if (!u8 || !u8.length) throw photoError('empty', { typeTxt: info.typeTxt, sizeTxt: info.sizeTxt, stage: 'empty', steps: ['empty'] });
  const kind = photoSniffBytes(u8.subarray(0, Math.min(32, u8.length)));
  const isHeic = info.heic || kind.kind === 'heic';
  const typeTxt = photoKindLabel(kind.kind === 'unknown' ? '' : kind.kind, isHeic ? 'image/heic' : (kind.mime || info.type));
  const diag = { typeTxt, sizeTxt: info.sizeTxt };
  if (kind.kind === 'unknown' && !isHeic && !/^image\//.test(info.type)) throw photoError('unsupported', { ...diag, stage: 'type', steps: ['type'] });
  // v1.2.23: 내용이 실제 HEIC/HEIF이고 Android 네이티브 디코더가 있으면 먼저 네이티브로 변환한다.
  let nativeCode = '';
  if (kind.kind === 'heic' && photoNativeSupported()) {
    if (u8.length > PHOTO_NATIVE_MAX_BYTES) {
      nativeCode = 'too_large';
    } else {
      let nat = null;
      try { nat = await photoNativeDecode(u8, PHOTO_NATIVE_MAXDIM); }
      catch (e) { nativeCode = (e && e.code === 'native' && e.diag) ? String(e.diag) : 'failed'; }
      if (nat) {
        try {
          const nd = (typeof nat.dataUrl === 'string') ? await photoDecodeNativeResult(nat.dataUrl) : null;
          if (nd && nd.w && nd.h) {
            return { src: nd.src, w: nd.w, h: nd.h, step: 'native', steps: ['native'], release: nd.release, kind: 'heic', typeTxt: 'HEIC', sizeTxt: info.sizeTxt, isHeic: true, native: true };
          }
        } catch (e2) {}
        if (!nativeCode) nativeCode = 'bad_image';
      }
    }
  }
  // HEIC라도 먼저 디코드를 시도한다(내용이 JPEG인 .heic · HEIC를 읽는 브라우저 · 네이티브 실패 시 폴백). 실패했을 때만 HEIC 안내.
  let dec = null, steps = [];
  try { dec = await photoDecodeBytes(u8, kind.mime || (isHeic ? 'image/heic' : (info.type || 'image/jpeg'))); steps = dec.steps || []; }
  catch (e) { steps = (e && e.steps) ? e.steps : ['decode']; }
  if (dec) {
    if (dec.w * dec.h > PHOTO_MAX_PIXELS) { try { dec.release(); } catch (e1) {} throw photoError('too_large', { typeTxt, sizeTxt: `${dec.w}×${dec.h}`, stage: 'pixels', steps: ['pixels'] }); }
    return { ...dec, kind: kind.kind, typeTxt, sizeTxt: info.sizeTxt, isHeic };
  }
  if (isHeic) {
    if (nativeCode) throw photoError('heic', { ...diag, stage: 'native', steps: ['native', ...steps, 'heic'], native: nativeCode });
    throw photoError('heic', { ...diag, stage: 'heic', steps: [...steps, 'heic'] });
  }
  throw photoError('unsupported', { ...diag, stage: 'decode', steps });
}
function canvasDataUrl(canvas, quality) {
  // WebP를 지원하지 않는 환경은 toDataURL('image/webp')가 조용히 PNG를 돌려준다.
  // 받은 데이터의 MIME이 요청한 형식과 같은지 확인해야 JPEG(용량 작음)로 제대로 넘어간다.
  const tries = [['image/webp', quality], ['image/jpeg', quality], ['image/png', null]];
  for (const [mime, q] of tries) {
    try {
      const url = q != null ? canvas.toDataURL(mime, q) : canvas.toDataURL(mime);
      if (url && url.startsWith('data:' + mime) && url.length > 200) return url;
    } catch (e) {}
  }
  throw photoError('encode_failed');
}
function photoEncodeError(e, dec) {
  if (e && e.code === 'encode_failed' && !e.diag && dec) e.diag = { typeTxt: dec.typeTxt, sizeTxt: dec.sizeTxt, stage: 'encode', steps: ['encode'] };
  return e;
}

// 프로필 사진: 정사각 중앙 크롭 → size px → WebP q80 (Canvas 재인코딩으로 EXIF 자동 제거)
export async function processImageSquare(file, size = 512, quality = 0.8) {
  const dec = await decodePhotoFile(file);
  try {
    const { w, h } = dec;
    const side = Math.min(w, h);
    const out = Math.max(16, Math.round(Number(size) || 512));
    const canvas = document.createElement('canvas');
    canvas.width = out; canvas.height = out;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw photoError('encode_failed', { typeTxt: dec.typeTxt, sizeTxt: dec.sizeTxt, stage: 'encode', steps: ['encode'] });
    ctx.drawImage(dec.src, (w - side) / 2, (h - side) / 2, side, side, 0, 0, out, out);
    try { return canvasDataUrl(canvas, quality); } catch (e) { throw photoEncodeError(e, dec); }
  } finally { try { dec.release(); } catch (e2) {} }
}

// v1.2.26: 기록장 사진 — 비율 유지 리사이즈(장변 maxDim, 기본 1280px · 표지는 640px) WebP + 작은 썸네일(thumbDim)을 한 번의 디코드로 함께 만든다.
//  HEIC/HEIF는 기존 decodePhotoFile(네이티브 RakHomePhoto 다리 포함)을 그대로 재사용한다.
//  반환: { full: dataURL, thumb: dataURL, w, h }
export async function processRecordPhoto(file, opts = {}) {
  const maxDim = Math.max(64, Math.round(Number(opts.maxDim) || 1280));
  const quality = opts.quality != null ? Number(opts.quality) : 0.78;
  const thumbDim = Math.max(48, Math.round(Number(opts.thumbDim) || 240));
  const thumbQuality = opts.thumbQuality != null ? Number(opts.thumbQuality) : 0.62;
  // v1.2.36: preserveSmallBytes > 0 이면 — 작은 JPEG/PNG/WebP(용량 ≤ 기준 · 긴 변 ≤ maxDim)는 재압축하지 않고 원본 바이트를 그대로 보존한다(일기 사진 원본 화질).
  const keepBytes = opts.preserveSmallBytes != null ? Number(opts.preserveSmallBytes) || 0 : 0;
  const dec = await decodePhotoFile(file);
  try {
    const { w: iw, h: ih } = dec;
    const ratio = Math.min(1, maxDim / Math.max(iw, ih));
    const w = Math.max(1, Math.round(iw * ratio));
    const h = Math.max(1, Math.round(ih * ratio));
    const canvas = document.createElement('canvas');
    canvas.width = w; canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw photoError('encode_failed', { typeTxt: dec.typeTxt, sizeTxt: dec.sizeTxt, stage: 'encode', steps: ['encode'] });
    ctx.drawImage(dec.src, 0, 0, w, h);
    let full, keptOriginal = false;
    const origMime = dec.kind === 'jpeg' ? 'image/jpeg' : dec.kind === 'png' ? 'image/png' : dec.kind === 'webp' ? 'image/webp' : '';
    if (keepBytes > 0 && origMime && dec.kind !== 'heic' && Number(file && file.size) > 0 && Number(file.size) <= keepBytes && Math.max(iw, ih) <= maxDim) {
      try {
        const rd = await photoReadBytes(file);
        if (rd && rd.buf && rd.buf.length && rd.buf.length <= keepBytes) {
          full = `data:${origMime};base64,${photoBytesToB64(rd.buf)}`;
          keptOriginal = true;
        }
      } catch (e0) { keptOriginal = false; }
    }
    if (!keptOriginal) { try { full = canvasDataUrl(canvas, quality); } catch (e) { throw photoEncodeError(e, dec); } }
    const tr = Math.min(1, thumbDim / Math.max(w, h));
    const tw = Math.max(1, Math.round(w * tr));
    const th = Math.max(1, Math.round(h * tr));
    let thumb = full;
    try {
      const tc = document.createElement('canvas'); tc.width = tw; tc.height = th;
      tc.getContext('2d').drawImage(canvas, 0, 0, tw, th);
      thumb = canvasDataUrl(tc, thumbQuality);
    } catch (e2) {
      // 원본을 그대로 쓴 큰 사진은 썸네일이 없으면 목록이 무거워지므로 썸네일을 full 로 두지 않고 캔버스 재시도
      thumb = canvasDataUrl(canvas, quality);
    }
    return { full, thumb, w, h, keptOriginal };
  } finally { try { dec.release(); } catch (e3) {} }
}

// 히어로(커버) 사진: 비율 유지 → 최대 720px → WebP q82 (로컬 저장 전용 · 외부 업로드 없음)
export async function processImageCover(file, maxW = 720, maxH = 720, quality = 0.82) {
  const dec = await decodePhotoFile(file);
  try {
    const { w: iw, h: ih } = dec;
    const ratio = Math.min(1, maxW / iw, maxH / ih);
    const w = Math.max(1, Math.round(iw * ratio));
    const h = Math.max(1, Math.round(ih * ratio));
    const canvas = document.createElement('canvas');
    canvas.width = w; canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw photoError('encode_failed', { typeTxt: dec.typeTxt, sizeTxt: dec.sizeTxt, stage: 'encode', steps: ['encode'] });
    ctx.drawImage(dec.src, 0, 0, w, h);
    try { return canvasDataUrl(canvas, quality); } catch (e) { throw photoEncodeError(e, dec); }
  } finally { try { dec.release(); } catch (e2) {} }
}

export function clamp(n, min, max) { return Math.max(min, Math.min(max, n)); }

// ── v1.2.16: 숨긴 가전 4종(코웨이 정수기·KULAB 찜기·더롤 휴지통·삼성 큐커) ──────────────
// 사용자가 "정수기·찜기·휴지통·큐커는 그냥 없애줘"라고 정해 화면·집계·알림·달력·검색·OCR·위젯에서 뺀다.
// 기존 데이터(appliances·appliance_logs·fridge·banchan·meal_notes)는 백업·2인 동기화 호환을 위해 삭제하지 않고 보존한다.
export const HIDDEN_APPLIANCE_IDS = Object.freeze(['ap-coway', 'ap-steamer', 'ap-troll', 'ap-cooker']);
// 숨긴 가전을 예전 버전에서 '모델 교체'했다면 새 id(replaced_by_id)로 이어진 체인까지 함께 숨긴다
export function hiddenApplianceIds(state) {
  const set = new Set(HIDDEN_APPLIANCE_IDS);
  const list = (state && state.appliances) || [];
  let grew = true;
  while (grew) {
    grew = false;
    for (const a of list) {
      if (a && set.has(a.id) && a.replaced_by_id && !set.has(a.replaced_by_id)) { set.add(a.replaced_by_id); grew = true; }
    }
  }
  return set;
}
export function isHiddenApplianceId(id, state = null) {
  return state ? hiddenApplianceIds(state).has(id) : HIDDEN_APPLIANCE_IDS.includes(id);
}
export function isHiddenAppliance(ap, state = null) { return !!ap && isHiddenApplianceId(ap.id, state); }
export function visibleAppliances(state) {
  const hidden = hiddenApplianceIds(state);
  return ((state && state.appliances) || []).filter(ap => ap && !hidden.has(ap.id));
}
export function numOrNull(v) {
  if (v === '' || v == null) return null;
  const n = Number(String(v).replace(/[^0-9.\-]/g, ''));
  return isNaN(n) ? null : n;
}

// ── 쉬운 날짜·금액 입력 ───────────────────────────────────────────
// 휴대폰 기본 날짜 고르개는 먼 날(생년월일 등)을 고르기 어려워서, 숫자만 쳐도 YYYY-MM-DD로
// 자동 포맷되는 입력칸(+작은 📅 달력 버튼)을 모든 날짜 칸에 쓴다. 저장 형식은 기존 ISO 그대로.
export function fmtDateDigits(raw, mode = 'date') {
  const digits = String(raw == null ? '' : raw).replace(/\D/g, '');
  if (mode === 'month') {
    const d = digits.slice(0, 6);
    return d.length <= 4 ? d : `${d.slice(0, 4)}-${d.slice(4)}`;
  }
  const d = digits.slice(0, 8);
  if (d.length <= 4) return d;
  if (d.length <= 6) return `${d.slice(0, 4)}-${d.slice(4)}`;
  return `${d.slice(0, 4)}-${d.slice(4, 6)}-${d.slice(6)}`;
}
export function isValidDateStr(s, mode = 'date') {
  if (!s) return false;
  if (mode === 'month') {
    const mm = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(s);
    if (!mm) return false;
    const y = +mm[1];
    return y >= 1900 && y <= 2100;
  }
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (!m) return false;
  const y = +m[1], mo = +m[2], d = +m[3];
  if (y < 1900 || y > 2100 || mo < 1 || mo > 12 || d < 1) return false;
  return d <= new Date(Date.UTC(y, mo, 0)).getUTCDate();
}
export function fmtMoneyDigits(raw) {
  const s = String(raw == null ? '' : raw).trim();
  const neg = s.startsWith('-');
  const digits = s.replace(/[^\d]/g, '');
  if (!digits) return neg ? '-' : '';
  return (neg ? '-' : '') + digits.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}
// v1.2.10 — 대한민국 공휴일 맵(앱 달력·일요일 빨간 날짜·4×4 월간 달력 위젯 공용). 키 YYYY-MM-DD → 이름
// v1.2.36 전수 검증(우주항공청 2026·2027 월력요항 · 「관공서의 공휴일에 관한 규정」 2026-04-30 개정 대통령령 제36290호):
//  · 2026-05-01부터 노동절(5/1) · 2026-05-11부터 제헌절(7/17, 국경일)이 관공서 공휴일로 새로 포함 · 2026-06-03 전국동시지방선거일(공휴일법 제2조10호)
//  · 대체공휴일: 국경일(삼일절·제헌절·광복절·개천절·한글날)·부처님오신날·노동절·어린이날·기독탄신일이 주말과 겹치면 다음 첫 평일, 설·추석 연휴가 일요일과 겹치면 다음 첫 평일 (1/1 신정·현충일·선거일은 대체 없음)
export const HOLIDAYS = {
  // 2026년 (22일 · 대체 4)
  '2026-01-01': '신정',
  '2026-02-16': '설 연휴', '2026-02-17': '설날', '2026-02-18': '설 연휴',
  '2026-03-01': '삼일절', '2026-03-02': '대체공휴일',
  '2026-05-01': '노동절', '2026-05-05': '어린이날', '2026-05-24': '부처님오신날', '2026-05-25': '대체공휴일',
  '2026-06-03': '지방선거일', '2026-06-06': '현충일',
  '2026-07-17': '제헌절',
  '2026-08-15': '광복절', '2026-08-17': '대체공휴일',
  '2026-09-24': '추석 연휴', '2026-09-25': '추석', '2026-09-26': '추석 연휴',
  '2026-10-03': '개천절', '2026-10-05': '대체공휴일', '2026-10-09': '한글날',
  '2026-12-25': '기독탄신일',
  // 2027년 (24일 · 대체 7)
  '2027-01-01': '신정',
  '2027-02-06': '설 연휴', '2027-02-07': '설날', '2027-02-08': '설 연휴', '2027-02-09': '대체공휴일',
  '2027-03-01': '삼일절',
  '2027-05-01': '노동절', '2027-05-03': '대체공휴일', '2027-05-05': '어린이날', '2027-05-13': '부처님오신날',
  '2027-06-06': '현충일',
  '2027-07-17': '제헌절', '2027-07-19': '대체공휴일',
  '2027-08-15': '광복절', '2027-08-16': '대체공휴일',
  '2027-09-14': '추석 연휴', '2027-09-15': '추석', '2027-09-16': '추석 연휴',
  '2027-10-03': '개천절', '2027-10-04': '대체공휴일', '2027-10-09': '한글날', '2027-10-11': '대체공휴일',
  '2027-12-25': '기독탄신일', '2027-12-27': '대체공휴일',
};

export function dateInputHTML(id, value = '', opts = {}) {
  const mode = opts.mode === 'month' ? 'month' : 'date';
  const v = value == null ? '' : String(value);
  const label = esc(opts.label || (mode === 'month' ? '연월' : '날짜'));
  const ph = mode === 'month' ? 'YYYY-MM' : 'YYYY-MM-DD';
  const max = mode === 'month' ? 7 : 10;
  const extra = opts.extra ? ' ' + opts.extra : '';
  return `<div class="date-input" data-date-wrap="${esc(id)}">
    <div class="date-row">
      <input class="input date-text${opts.cls ? ' ' + opts.cls : ''}" id="${esc(id)}" data-date-input="${mode}" value="${esc(v)}" inputmode="numeric" maxlength="${max}" placeholder="${ph}" autocomplete="off" aria-label="${label}" aria-describedby="${esc(id)}-warn"${extra}>
      <span class="date-pick" aria-hidden="true">📅</span>
      <input type="${mode}" class="date-native" data-date-native="${esc(id)}" value="${esc(v)}" tabindex="-1" aria-label="${label} 달력에서 고르기">
    </div>
    <span class="date-warn" id="${esc(id)}-warn">${mode === 'month' ? 'YYYY-MM 형식으로 입력해 주세요' : '날짜를 확인해 주세요 (예: 1990-01-31)'}</span>
  </div>`;
}

// v1.2.10 — 커스텀 시간 입력 필드(24시간제 HH:MM). 기본 <input type="time"> OS 팝업 대체.
//  · readonly 텍스트칸(키보드 안 뜸) + 오른쪽 44px 세로 구분선 + 인라인 SVG 시계. 누르면 pickers.js 가 #rk-time-picker 시트를 연다.
//  · placeholder: 기본 '--:--', 일정처럼 비우면 종일인 필드는 '종일'. 비울 수 있는 필드는 data-time-empty="1".
export const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
export function isValidTimeStr(v) { return TIME_RE.test(String(v == null ? '' : v).trim()); }
export function timeInputHTML(id, value = '', opts = {}) {
  const v = isValidTimeStr(value) ? String(value).trim() : '';
  const label = esc(opts.label || '시간');
  const ph = esc(opts.placeholder || '--:--');
  return `<div class="time-input" data-time-wrap="${esc(id)}">
    <div class="date-row">
      <input class="input time-text" id="${esc(id)}" type="text" readonly inputmode="none" data-time-input${opts.allowEmpty ? ' data-time-empty="1"' : ''} value="${esc(v)}" placeholder="${ph}" autocomplete="off" aria-label="${label}" role="button" aria-haspopup="dialog">
      <span class="date-pick time-pick" aria-hidden="true">${iconSvg('clock', 20)}</span>
    </div>
  </div>`;
}

function _dateMode(inp) { return (inp && inp.dataset && inp.dataset.dateInput) === 'month' ? 'month' : 'date'; }
function _dateFull(mode) { return mode === 'month' ? 7 : 10; }
function _setDateState(inp) {
  const mode = _dateMode(inp);
  const v = inp.value || '';
  const full = _dateFull(mode);
  const valid = isValidDateStr(v, mode);
  const bad = !!v && (v.length === full ? !valid : inp.dataset.touched === '1');
  inp.classList.toggle('invalid', bad);
  if (bad) inp.setAttribute('aria-invalid', 'true'); else inp.removeAttribute('aria-invalid');
  const wrap = inp.closest ? inp.closest('.date-input') : null;
  if (wrap) wrap.classList.toggle('bad', bad);
  return { v, full, valid, bad };
}

function _caretAfterDigits(s, n) {
  if (n <= 0) return 0;
  let c = 0;
  for (let i = 0; i < s.length; i++) {
    if (/\d/.test(s[i])) c++;
    if (c === n) return i + 1;
  }
  return s.length;
}
if (typeof document !== 'undefined') {
  // 하이픈 바로 뒤에서 백스페이스를 누르면 숫자 하나까지 지운다(포맷이 하이픈을 다시 붙여 멈추는 문제 방지)
  document.addEventListener('keydown', (e) => {
    const t = e.target;
    if (!t || !t.matches || !t.matches('[data-date-input]')) return;
    if (e.key !== 'Backspace' || e.isComposing) return;
    const pos = t.selectionStart;
    if (pos == null || pos !== t.selectionEnd || pos <= 0 || t.value.charAt(pos - 1) !== '-') return;
    e.preventDefault();
    const beforeDigits = t.value.slice(0, Math.max(0, pos - 2)).replace(/\D/g, '').length;
    const next = fmtDateDigits(t.value.slice(0, pos - 2) + t.value.slice(pos), _dateMode(t));
    t.value = next;
    try { const np = _caretAfterDigits(next, beforeDigits); t.setSelectionRange(np, np); } catch (_) {}
    t.dispatchEvent(new Event('input', { bubbles: true }));
  }, true);
  // 날짜: 숫자 입력을 YYYY-MM-DD / YYYY-MM로 즉시 포맷 (캡처 단계라 다른 입력 핸들러보다 먼저 값이 정리된다)
  document.addEventListener('input', (e) => {
    const t = e.target;
    if (!t || !t.matches) return;
    if (t.matches('[data-date-input]')) {
      const mode = _dateMode(t);
      const raw = t.value;
      const pos = (typeof t.selectionStart === 'number') ? t.selectionStart : raw.length;
      const digitsBefore = raw.slice(0, pos).replace(/\D/g, '').length;
      const fmt = fmtDateDigits(raw, mode);
      if (fmt !== raw) {
        t.value = fmt;
        try { const np = _caretAfterDigits(fmt, digitsBefore); t.setSelectionRange(np, np); } catch (_) {}
      }
      const st = _setDateState(t);
      const wrap = t.closest('.date-input');
      const nat = wrap && wrap.querySelector('.date-native');
      if (nat) {
        nat.value = st.valid ? st.v : '';
        nat.dataset.lastVal = st.valid ? st.v : '';
      }
      if (st.valid) {
        if (t.dataset.lastGood !== st.v) {
          t.dataset.lastGood = st.v;
          // 달력 선택과 같은 '날짜 확정' 알림 (예: 폴라로이드 미리보기 등)
          t.dispatchEvent(new Event('change', { bubbles: true }));
        }
      } else if (!st.v) {
        t.dataset.lastGood = '';
      }
      return;
    }
    if (t.matches('.date-native')) {
      const id = t.dataset.dateNative;
      const text = id ? document.getElementById(id) : null;
      if (!text) return;
      const v = t.value || '';
      if (t.dataset.lastVal === v) return;
      t.dataset.lastVal = v;
      text.value = v;
      text.dataset.touched = '1';
      text.dataset.lastGood = isValidDateStr(v, _dateMode(text)) ? v : '';
      _setDateState(text);
      text.dispatchEvent(new Event('change', { bubbles: true }));
      text.dispatchEvent(new Event('input', { bubbles: true }));
      return;
    }
    if (t.matches('[data-money]')) {
      const fmt = fmtMoneyDigits(t.value);
      if (fmt !== t.value) t.value = fmt;
      return;
    }
  }, true);
  // 6자리 생년월일(950302 같은 주민번호 앞자리 습관)은 연도를 붙여 1995-03-02로 완성해 준다. 8자리는 그대로 둔다.
  function _expandSixDigitDate(t) {
    const mode = _dateMode(t);
    if (mode !== 'date') return false;
    const digits = String(t.value || '').replace(/\D/g, '');
    if (digits.length !== 6) return false;
    const yy = Number(digits.slice(0, 2));
    const curYY = Number(todayKST().slice(2, 4));
    const year = yy <= curYY ? 2000 + yy : 1900 + yy;
    const cand = `${year}-${digits.slice(2, 4)}-${digits.slice(4, 6)}`;
    if (!isValidDateStr(cand, 'date')) return false;
    t.value = cand;
    t.dataset.touched = '1';
    t.dataset.lastGood = cand;
    const wrap = t.closest('.date-input');
    const nat = wrap && wrap.querySelector('.date-native');
    if (nat) { nat.value = cand; nat.dataset.lastVal = cand; }
    return true;
  }
  document.addEventListener('focusout', (e) => {
    const t = e.target;
    if (t && t.matches && t.matches('[data-date-input]')) {
      const expanded = _expandSixDigitDate(t);
      t.dataset.touched = '1';
      _setDateState(t);
      if (expanded) {
        t.dispatchEvent(new Event('change', { bubbles: true }));
        t.dispatchEvent(new Event('input', { bubbles: true }));
      }
    }
  }, true);
  // 저장 버튼을 누를 때 비어 있지 않은 날짜 칸이 잘못됐으면 저장을 막고 빨간 표시로 알린다.
  document.addEventListener('click', (e) => {
    const t = e.target;
    const btn = t && t.closest ? t.closest('button') : null;
    if (!btn) return;
    const isSave = btn.matches('[data-save],[data-sl-add],[data-set-save-profile],[data-set-save-budget],[data-bd-save],[data-bj-info-save],[data-bj-growth-save],[data-bj-quick-save],[data-md-save],[data-act="meal-save"],[data-save-nhis],[data-save-pay]') || (!!btn.closest('.sheet-foot') && btn.classList.contains('primary'));
    if (!isSave) return;
    const scope = btn.closest('.sheet') || document.getElementById('view') || document.querySelector('.sheet') || document;
    const inputs = [...scope.querySelectorAll('[data-date-input]')].filter(i => (i.value || '').trim());
    if (!inputs.length) return;
    const bad = [];
    for (const inp of inputs) {
      _expandSixDigitDate(inp);
      const mode = _dateMode(inp);
      const v = inp.value.trim();
      if (v.length !== _dateFull(mode) || !isValidDateStr(v, mode)) {
        inp.dataset.touched = '1';
        _setDateState(inp);
        bad.push(inp);
      }
    }
    if (bad.length) {
      e.preventDefault();
      e.stopImmediatePropagation();
      e.stopPropagation();
      try { window.dispatchEvent(new CustomEvent('rakhome-date-invalid')); } catch (_) {}
      try { bad[0].focus(); } catch (_) {}
    }
  }, true);
}
export function textOrNull(v) {
  const s = String(v == null ? '' : v).trim();
  return s === '' ? null : s;
}

// ── 손가락으로 순서 바꾸기(드래그 정렬) ───────────────────────────────────
// 락핏 루틴 카드처럼: 핸들(⠿)을 누른 채 손가락을 따라 카드가 뜨고(살짝 확대+그림자),
// 자리 표시자 사이를 넘기면 그 자리로 들어간다. 핸들에만 touch-action:none을 줘서
// 목록 나머지 부분은 평소처럼 스크롤된다. 순서는 저장 후 해당 목록만 다시 그린다.
const _dragHandlers = {};
export function enableDragSort(name, handler) {
  if (name && typeof handler === 'function') _dragHandlers[name] = handler;
}
// 전체 배열에서 orderedIds에 있는 항목들만 그 순서로 다시 꽂는다(필터된 목록의 순서 변경용).
export function reorderSubset(list, orderedIds) {
  const arr = Array.isArray(list) ? list : [];
  const key = (v) => String(v == null ? '' : v);
  const ids = new Set((orderedIds || []).filter(Boolean).map(key));
  if (!ids.size) return arr.slice();
  const byId = new Map();
  arr.forEach(x => { if (x && ids.has(key(x.id))) byId.set(key(x.id), x); });
  const seq = (orderedIds || []).map(id => byId.get(key(id))).filter(Boolean);
  let k = 0;
  return arr.map(x => (x && ids.has(key(x.id))) ? seq[k++] : x);
}
if (typeof document !== 'undefined' && typeof window !== 'undefined') {
  let _ds = null;
  const _dsItems = (c) => [...c.children].filter(el => el.matches && el.matches('[data-drag-item]'));
  const _dsReposition = (st) => {
    const centerY = st.rect.top + st.dy + st.rect.height / 2;
    const others = [...st.container.children].filter(c => c !== st.ph && c.matches && c.matches('[data-drag-item]'));
    let idx = others.length;
    for (let i = 0; i < others.length; i++) {
      const b = others[i].getBoundingClientRect();
      if (centerY < b.top + b.height / 2) { idx = i; break; }
    }
    if (idx < others.length) {
      if (st.ph.nextElementSibling !== others[idx]) st.container.insertBefore(st.ph, others[idx]);
    } else if (others.length) {
      const last = others[others.length - 1];
      if (st.ph.previousElementSibling !== last) st.container.insertBefore(st.ph, last.nextSibling);
    }
  };
  const _dsMove = (ev) => {
    const st = _ds; if (!st) return;
    if (st.pid != null && ev.pointerId != null && ev.pointerId !== st.pid) return;
    if (ev.cancelable) ev.preventDefault();
    st.dy = ev.clientY - st.startY;
    if (!st.moved && (Math.abs(st.dy) >= 5 || Math.abs(ev.clientX - st.startX) >= 5)) st.moved = true;
    st.item.style.transform = `translate3d(0, ${st.dy}px, 0) scale(1.03)`;
    _dsReposition(st);
  };
  const _dsScroll = () => {
    const st = _ds; if (!st) return;
    const edge = 60, maxS = 18;
    const y = st.startY + st.dy;
    const scroller = st.container.closest ? st.container.closest('.sheet-body') : null;
    const scRect = scroller ? scroller.getBoundingClientRect() : null;
    // 자동 스크롤은 화면에 보이는 목록 가장자리 기준 — 위 고정 헤더와 아래 탭바 뒤에 걸리지 않게 한다
    const topbar = document.getElementById('topbar');
    const bottomnav = document.querySelector('.bottomnav');
    const top = scRect ? scRect.top : (topbar ? Math.max(0, topbar.getBoundingClientRect().bottom) : 0);
    const bottom = scRect ? scRect.bottom : (bottomnav ? Math.min(window.innerHeight, bottomnav.getBoundingClientRect().top) : window.innerHeight);
    let v = 0;
    if (y < top + edge) v = -Math.min(maxS, Math.max(1, Math.round((top + edge - y) / 2.5)));
    else if (y > bottom - edge) v = Math.min(maxS, Math.max(1, Math.round((y - (bottom - edge)) / 2.5)));
    if (v) {
      if (scroller) scroller.scrollTop += v; else window.scrollBy(0, v);
      _dsReposition(st);
    }
    st.raf = requestAnimationFrame(_dsScroll);
  };
  const _dsEnd = () => {
    const st = _ds; if (!st) return;
    _ds = null;
    try { if (st.raf) cancelAnimationFrame(st.raf); } catch (_) {}
    window.removeEventListener('pointermove', _dsMove);
    window.removeEventListener('pointerup', _dsEnd);
    window.removeEventListener('pointercancel', _dsEnd);
    try {
      st.item.classList.remove('drag-lifted');
      st.item.style.position = ''; st.item.style.left = ''; st.item.style.top = '';
      st.item.style.width = ''; st.item.style.height = ''; st.item.style.margin = '';
      st.item.style.zIndex = ''; st.item.style.pointerEvents = ''; st.item.style.transform = '';
      if (!st.ph.parentNode) throw new Error('placeholder detached');
      st.container.insertBefore(st.item, st.ph);
      st.ph.remove();
    } catch (_) {
      // 드래그 중 다시 그리기로 자리 표시자가 사라진 경우: 화면에 뜬 카드가 남지 않게 정리한다.
      try { if (st.ph && st.ph.parentNode) st.ph.remove(); } catch (_) {}
      try { if (st.item && st.item.parentNode === document.body) st.item.remove(); } catch (_) {}
      return;
    }
    try {
      const items = _dsItems(st.container);
      const toIdx = items.indexOf(st.item);
      if (st.moved && toIdx >= 0 && toIdx !== st.fromIdx) {
        const ids = items.map(c => c.dataset.id).filter(Boolean);
        const h = _dragHandlers[st.sort];
        if (h) h(ids, { from: st.fromIdx, to: toIdx });
      }
    } catch (_) {}
  };
  document.addEventListener('pointerdown', (ev) => {
    const t = ev.target;
    const handle = t && t.closest ? t.closest('[data-drag-handle]') : null;
    if (!handle || _ds) return;
    const container = handle.closest('[data-drag-sort]');
    const item = handle.closest('[data-drag-item]');
    if (!container || !item || !container.contains(item)) return;
    if (typeof ev.button === 'number' && ev.button !== 0) return;
    if (ev.isPrimary === false) return;
    const items = _dsItems(container);
    const fromIdx = items.indexOf(item);
    if (fromIdx < 0 || items.length < 2) return;
    if (ev.cancelable) ev.preventDefault();
    if (ev.stopPropagation) ev.stopPropagation();
    const rect = item.getBoundingClientRect();
    const ph = document.createElement('div');
    ph.className = 'drag-placeholder';
    ph.style.height = rect.height + 'px';
    container.insertBefore(ph, item);
    document.body.appendChild(item);
    item.classList.add('drag-lifted');
    item.style.position = 'fixed'; item.style.left = rect.left + 'px'; item.style.top = rect.top + 'px';
    item.style.width = rect.width + 'px'; item.style.height = rect.height + 'px';
    item.style.margin = '0'; item.style.zIndex = '999'; item.style.pointerEvents = 'none';
    item.style.transform = 'translate3d(0, 0, 0) scale(1.03)';
    try { if (handle.setPointerCapture && ev.pointerId != null) handle.setPointerCapture(ev.pointerId); } catch (_) {}
    _ds = { container, item, ph, handle, fromIdx, id: item.dataset.id, rect, startY: ev.clientY, startX: ev.clientX, dy: 0, pid: ev.pointerId, raf: 0, moved: false, sort: container.dataset.dragSort };
    window.addEventListener('pointermove', _dsMove, { passive: false });
    window.addEventListener('pointerup', _dsEnd);
    window.addEventListener('pointercancel', _dsEnd);
    _dsScroll();
  }, true);
}
