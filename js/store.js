// 로컬 저장소(기본 모드) — localStorage 단일 상태 + JSON 백업/초기 시드 불러오기
// Supabase 연결 시에는 동일한 state 형태를 그대로 동기화 어댑터(lib/supabase-adapter.js)로 넘긴다.
import { defaultCategories, CATEGORY_GROUP_RENAMES, simplifyCategories } from './categories.js';
import { APP_VERSION, todayKST, nowKST, currentMonthKST, uid } from './util.js';

export const STORAGE_KEY = 'rakhome_v1_state';
export const LAST_BACKUP_KEY = 'rakhome_v1_last_backup';
// v1.2.26 상태 스키마 가드 — 새 필드(culture_* · schema_version)를 모르는 구버전 앱/PWA가
// 이 문서를 덮어쓰지 못하도록 버전을 기록하고, 더 새로운 버전의 문서는 읽기 전용으로 보존한다.
export const STATE_SCHEMA_VERSION = 2;
export function stateSchemaVersion(st) { return Number(st && st.schema_version) || 1; }
export function isNewerSchema(st) { return stateSchemaVersion(st) > STATE_SCHEMA_VERSION; }

export function freshState() {
  return {
    schema: 'rakhome-state-v1',
    schema_version: STATE_SCHEMA_VERSION,
    version: APP_VERSION,
    meta: { created_at: nowKST(), updated_at: nowKST(), seed_loaded: false, seed_label: null },
    settings: {
      theme: 'light', accent: 'coral',
      living_budget: 1200000, buffer_target: 500000,
      housing_budget: null, medical_budget: null,
      payday_remind_day: 1, notify_time: '08:00',
      pin_hash: null,
      calendar_filter: 'event', care_filter: 'appliance', assets_segment: 'month', fridge_filter: 'all',
      cal_week_collapsed: false, // v1.2.20: 선택한 날이 있는 주 한 줄만 접어 보기
      week_start: 'sun', // 달력 시작 요일: 'sun' | 'mon'
      cal_theme: 'default', // v1.2.34: 달력 테마 5종 — v1.2.36부터 기기 로컬(localStorage) 전용 · 부부 동기화 제외
      calendar_month: currentMonthKST(), selected_date: todayKST(),
      supabase: { url: '', anon_key: '', connected: false },
      macro: null, // data/macro_ko.json 오버라이드(수동 수정)
      benefits_override: null, // 최신 benefits_ko.json 전체 오버라이드
      median_override_2p: null, // 2인 가구 기준 중위소득(100%) 수동 수정값
      show_cycle_layer: true,   // 캘린더 생리·주기 레이어 (부부 공유 기본 표시 ON · 화면 토글 가능)
      show_cycle_home: true,    // 홈 생리·주기 요약 기본 표시 ON
      stock_mask_accounts: false, // v1.2.1: 비공개 앱 화면에서 투자 계좌번호는 기본 전체 표시(false=전체, true=가림)
      meta_worker_url: '', meta_tmdb_key: '', meta_kakao_key: '', meta_kopis_key: '', // v1.2.28: 제목으로 표지·메타 찾기(기기 로컬 · 없으면 수동 업로드만)
      records_author: null, // v1.2.26: 기록장 작성자 기본값(이 기기에서 마지막에 고른 이름) — 첫 기록 때 반드시 고르게 하고, 고른 뒤 이 기기에 기억('me' | 'wife')
      records_self: null, // v1.2.29: 이 기기 사용자의 작성자 슬롯('me' | 'wife') — 새 기록을 처음 저장할 때 고정 · '나만 보기'는 이 이름으로 남긴 기록에만 허용
      drawer_pinned: ['records', 'benefits', 'notes'], // v1.2.26: 더보기 상단 '자주 쓰는 것' 3칸
      notify_prefs: { care: true, payment: true, schedule: true, evening: false }, // v1.2.1: 항목별 알림 기본값 (v1.2.16: 냉장고 알림 제거 · 기존 저장값은 보존·무시)
      onboarded: false,
    },
    profile: {
      display_name_me: null, display_name_wife: null,
      me_birth_date: null, wife_birth_date: null,
      child_stage: 'none', expected_due_date: null, children: [],
      work_status_me: 'normal', work_status_wife: 'normal',
      housing_type: 'own', housing_loan: null, housing_debt_amount: null, monthly_rent: null,
      housing_plan: null, housing_plan_date: null, transition_reserve_monthly: null,
      gecko_enclosure_type: 'paper',
      me_photo: null, wife_photo: null, cover_photo: null,
      family_note: null, region: null, region_detail: null, housing_memo: null,
      birth_reserve_target: null, birth_reserve_saved: null,
      household_size: 2,
      pantry: [],
      pets: [],
    },
    benefit_profile: {
      households: 2, region: '', income_gross: null, income_net: null,
      bracket_pct: null, nhis_type: null, nhis_premium: null,
    },
    checkup_profiles: {
      me: { birth_date: null, sex: 'male', work_type: null, health_tags: [], last_general_date: null, last_dental_date: null, last_checkup_date: null, checkup_records_note: null },
      wife: { birth_date: null, sex: 'female', work_type: null, health_tags: [], last_general_date: null, last_dental_date: null, last_checkup_date: null, checkup_records_note: null },
    },
    checkups: [],
    cycles: { periods: [], pills: [], ovulations: [], luteal: 14, intercourse: [] },
    leave_periods: [],
    incomes: {},
    recurring: [],
    banchan: { persons: 2, days: 7, heat: 'induction', current: null, history: [] }, // v1.2.16: 냉장고·반찬 기능 제거 — 기존 백업·동기화 호환용 자리(화면·집계 미사용)
    stock_snapshots: [],
    supplements: { me: [], wife: [] },
    media_diary: [], // v1.2.26: 기록장(culture_entries·culture_diary)으로 이전 — 기존 값은 1회 변환 후 보존(미사용)
    // v1.2.26 「기록장」 — 부부 공개 기록(문화) · 일기 · 사진 자산 메타(IndexedDB/Storage 참조)
    culture_entries: [],
    culture_diary: [],
    culture_assets: [],
    culture_private: { entries: [], diary: [], baby: [], assets: [] }, // v1.2.28 「나만 보기」 비공개 기록 — 기기 로컬(동기화 문서·배우자 기기에 내려가지 않음) · v1.2.33: 육아일기(baby) 추가
    culture_private_ids: { entries: {}, diary: {}, baby: {} }, // v1.2.29 「나만 보기」로 옮긴 ID 표시(id→1 맵) — 공유 문서에는 ID만 남겨 병합으로 되살아나지 않게 한다 · v1.2.33: 육아일기(baby)
    baby_journal: { baby: { name: null, due_date: null, birth_date: null, memo: null }, diaries: [], growth: [], quick_logs: [], vaccines: [], guide_check: [] },
    subscriptions: {},
    categories: defaultCategories(),
    category_favorites: [],
    transactions: [],
    events: [],
    fridge: [], // v1.2.16: 냉장고 탭·기능 제거 — 기존 데이터 보존용(화면·집계 미사용)
    consumables: [],
    consumable_logs: [],
    appliances: [],
    appliance_logs: [],
    robot_routines: [],
    home_care: [],
    home_care_logs: [],
    shopping: [],
    utility_bills: [],
    allocation_plans: [],
    notes: [],
    reminders: [],
    gifts: [],
    decisions: [],
    goals: [],
    memories: [],   // 캘린더 추억: { id, date, title, note, photo, taken_time, stamp, created_at }
    meal_notes: [], // v1.2.16: 식단·칼로리(냉장고) 제거 — 기존 데이터 보존용(미사용)
    notification_log: [],
  };
}

function isObj(v) { return v && typeof v === 'object' && !Array.isArray(v); }
function isBlank(v) {
  if (v == null) return true;
  if (typeof v === 'string') return v.trim() === '';
  if (Array.isArray(v)) return v.length === 0;
  return false;
}
function cloneJSON(v) { return JSON.parse(JSON.stringify(v)); }
// v1.2.29: 기록장 표지 채우기 — 같은 id 또는 같은 content_key 의 기존 기록에 cover 가 비어 있으면 새 JSON 의 cover 를 채워 넣는다.
//  · 이미 표지가 있는 기록은 건드리지 않고 · 새 기록을 중복 생성하지 않는다(582건 불러오기 후 표지만 쏙 입히기).
function recCoverBlank(c) {
  return !c || typeof c !== 'object' || !(c.asset || c.thumb || /^https:\/\//i.test(String(c.url || '')) || /^https:\/\//i.test(String(c.thumb_url || '')));
}
export function fillRecordCovers(cur, incoming) {
  const srcList = (incoming && incoming.culture_entries) || [];
  if (!cur || !Array.isArray(cur.culture_entries) || !srcList.length) return 0;
  const shared = cur.culture_entries;
  const priv = (cur.culture_private && Array.isArray(cur.culture_private.entries)) ? cur.culture_private.entries : [];
  const find = (fn) => shared.find(fn) || priv.find(fn) || null;
  let filled = 0;
  for (const s of srcList) {
    if (!s || recCoverBlank(s.cover) || !s.cover || typeof s.cover !== 'object') continue;
    let tgt = s.id ? find(x => x && x.id === s.id) : null;
    if (!tgt && s.content_key) tgt = find(x => x && x.content_key === s.content_key);
    if (tgt && recCoverBlank(tgt.cover)) { tgt.cover = cloneJSON(s.cover); filled++; }
  }
  return filled;
}
// '빈 칸만 채우기' — 현재 비어 있는 칸(없는 키·null·빈 문자열·빈 배열)에만 들어온 값을 채운다.
// 이미 값이 있는 항목은 덮어쓰지 않고, id가 있는 목록은 없는 항목만 뒤에 더한다.
// updated_at('YYYY-MM-DD HH:mm')을 1분만 뒤로 — 대량 가져오기 때 순서가 무너지지 않게 (클로드 2차 검수 반영)
function bumpStampMin(s) {
  const m = /^(\d{4})-(\d{2})-(\d{2}) (\d{2}):(\d{2})$/.exec(String(s || ''));
  if (!m) return nowKST();
  const t = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5] + 1));
  const p = n => String(n).padStart(2, '0');
  return `${t.getUTCFullYear()}-${p(t.getUTCMonth() + 1)}-${p(t.getUTCDate())} ${p(t.getUTCHours())}:${p(t.getUTCMinutes())}`;
}
function mergeMissing(dst, src) {
  if (!isObj(src) || !isObj(dst)) return dst;
  for (const k of Object.keys(src)) {
    const sv = src[k], dv = dst[k];
    if (isObj(sv)) {
      if (isObj(dv)) mergeMissing(dv, sv);
      else if (isBlank(dv)) dst[k] = cloneJSON(sv);
    } else if (Array.isArray(sv)) {
      if (!Array.isArray(dv) || dv.length === 0) {
        if (sv.length) dst[k] = cloneJSON(sv);
        else if (!Array.isArray(dv)) dst[k] = [];
      } else if (sv.length && sv[0] && typeof sv[0] === 'object' && sv[0].id != null) {
        const have = new Set(dv.map(x => x && x.id));
        for (const it of sv) {
          if (!it) continue;
          if (!have.has(it.id)) { dv.push(cloneJSON(it)); continue; }
          // v1.2.31: 이미 있는 기록(id)의 빈 meta.platform 만 안전하게 채운다 — 기존 값은 절대 덮어쓰지 않는다
          const cur = dv.find(x => x && x.id === it.id);
          if (cur && cur.kind && cur.kind === it.kind && isObj(it.meta) && !isBlank(it.meta.platform)) {
            if (!isObj(cur.meta)) cur.meta = {};
            if (isBlank(cur.meta.platform)) { cur.meta.platform = cloneJSON(it.meta.platform); cur.updated_at = bumpStampMin(cur.updated_at); } // 바뀐 기록은 updated_at +1분(정렬 순서 유지 · 다른 기기 동기화 반영)
          }
        }
      }
    } else if (isBlank(dv)) {
      dst[k] = sv;
    }
  }
  return dst;
}
// 현재 상태가 빈 템플릿(시드·기록 없음)인지 — 이 경우 '빈 칸만 채우기'는 들어온 값을 그대로 채운다
function isEmptyTemplate(st) {
  if (!st || !st.meta) return true;
  if (st.meta.seed_loaded) return false;
  for (const k of ['transactions', 'events', 'recurring', 'fridge', 'memories', 'shopping', 'consumables', 'home_care', 'incomes']) {
    const v = st[k];
    if (Array.isArray(v) && v.length) return false;
    if (isObj(v) && Object.keys(v).length) return false;
  }
  return true;
}

// 누락 키를 기본값으로 보완 (스키마 진화 대비)
// v1.2.26: 예전 media_diary(옛 미디어 다이어리) 항목을 기록장 스키마로 1회 변환한다.
//  · 현재 사용자 백업의 media_diary는 0건이지만, 혹시 값이 있으면 잃지 않고 culture_entries/culture_diary로 옮긴다.
export function migrateMediaDiary(state) {
  const legacy = Array.isArray(state.media_diary) ? state.media_diary : [];
  if (!legacy.length) { state.media_diary = []; return 0; }
  const kindMap = { '게임': 'game', '책': 'book', '드라마·시리즈': 'drama', '드라마': 'drama', '영화': 'movie', '콘텐츠': 'game', '공연': 'show', '공연·뮤지컬': 'show', '뮤지컬': 'show' };
  const statusMap = { '진행 중': 'doing', '완료': 'done', '잠시 멈춤': 'paused', '위시': 'wish' };
  let n = 0;
  for (const e of legacy) {
    if (!e || !e.title) continue;
    const owner = e.owner === 'wife' ? 'wife' : 'me';
    const created = e.created_at || nowKST(), updated = e.updated_at || created;
    if (e.kind === '일기') {
      state.culture_diary.push({ id: uid('cd'), title: e.title, date: e.start_date || String(created).slice(0, 10) || todayKST(), body: e.review || null, photos: [], author: owner, visibility: 'shared', created_at: created, updated_at: updated, legacy_id: e.id || null });
      n++; continue;
    }
    const kind = kindMap[e.kind] || 'game';
    const period = kind === 'game' || kind === 'drama' || kind === 'book';
    state.culture_entries.push({
      id: uid('cul'), kind, subtype: kind === 'show' ? '공연' : null, title: String(e.title), author: owner, visibility: 'shared',
      status: statusMap[e.status] || (e.end_date ? 'done' : 'doing'), rating: Number(e.rating) || 0, review: e.review || null,
      tags: Array.isArray(e.tags) ? e.tags : [], started_at: period ? (e.start_date || null) : null, finished_at: period ? (e.end_date || null) : null,
      watched_at: period ? null : (e.end_date || e.start_date || null), watched_time: null, venue: null,
      progress_note: e.progress_note || null, session_no: 1, content_key: null, meta: {}, cover: null, shots: [],
      created_at: created, updated_at: updated, legacy_id: e.id || null,
    });
    n++;
  }
  state.media_diary = [];
  return n;
}

export function normalizeState(raw) {
  const base = freshState();
  if (!isObj(raw)) return base;
  const out = { ...base, ...raw };
  const rawVer = Number(raw.schema_version) || 1;
  out.schema_version = Math.max(STATE_SCHEMA_VERSION, rawVer);
  out.meta = { ...base.meta, ...(raw.meta || {}) };
  if (rawVer > STATE_SCHEMA_VERSION) out.meta.schema_newer = true; else delete out.meta.schema_newer; // 더 새로운 스키마의 문서는 읽기 전용으로 보존
  out.settings = { ...base.settings, ...(raw.settings || {}) };
  out.settings.notify_prefs = { ...base.settings.notify_prefs, ...((raw.settings || {}).notify_prefs || {}) };
  // v1.2.15: 소모품 탭 제거 — 예전에 저장된 케어 탭 선택값('stock' 등)은 '가전'으로 안전하게 옮긴다
  if (!['appliance', 'fabric', 'clean', 'shopping', 'health', 'cycle'].includes(out.settings.care_filter)) out.settings.care_filter = 'appliance';
  if (!['default', 'wall', 'poster', 'monoha', 'gallery'].includes(out.settings.cal_theme)) out.settings.cal_theme = 'default'; // v1.2.34 달력 테마
  out.settings.supabase = { ...base.settings.supabase, ...((raw.settings || {}).supabase || {}) };
  out.profile = { ...base.profile, ...(raw.profile || {}) };
  out.benefit_profile = { ...base.benefit_profile, ...(raw.benefit_profile || {}) };
  out.checkup_profiles = { me: { ...base.checkup_profiles.me, ...((raw.checkup_profiles || {}).me || {}) }, wife: { ...base.checkup_profiles.wife, ...((raw.checkup_profiles || {}).wife || {}) } };
  out.cycles = { ...base.cycles, ...(raw.cycles || {}) };
  for (const k of ['periods', 'pills', 'ovulations', 'intercourse']) if (!Array.isArray(out.cycles[k])) out.cycles[k] = [];
  out.banchan = { ...base.banchan, ...(raw.banchan || {}) };
  if (!Array.isArray(out.banchan.history)) out.banchan.history = [];
  out.stock_snapshots = Array.isArray(raw.stock_snapshots) ? raw.stock_snapshots : [];
  out.supplements = { me: Array.isArray((raw.supplements || {}).me) ? raw.supplements.me : [], wife: Array.isArray((raw.supplements || {}).wife) ? raw.supplements.wife : [] };
  out.media_diary = Array.isArray(raw.media_diary) ? raw.media_diary : [];
  if (!Array.isArray(out.culture_entries)) out.culture_entries = [];
  if (!Array.isArray(out.culture_diary)) out.culture_diary = [];
  if (!Array.isArray(out.culture_assets)) out.culture_assets = [];
  if (!out.culture_private || typeof out.culture_private !== 'object') out.culture_private = { entries: [], diary: [], baby: [], assets: [] };
  if (!Array.isArray(out.culture_private.entries)) out.culture_private.entries = [];
  if (!Array.isArray(out.culture_private.diary)) out.culture_private.diary = [];
  if (!Array.isArray(out.culture_private.baby)) out.culture_private.baby = []; // v1.2.33: 「기록 › 육아 › 육아일기」 나만 보기
  if (!Array.isArray(out.culture_private.assets)) out.culture_private.assets = [];
  // v1.2.29: 비공개로 옮긴 ID 표시(id→1 맵) — 없으면 만들고, 표시된 ID 는 공유 목록에서 제외한다 · v1.2.33: 육아일기(baby)
  if (!isObj(out.culture_private_ids)) out.culture_private_ids = { entries: {}, diary: {}, baby: {} };
  if (!isObj(out.culture_private_ids.entries)) out.culture_private_ids.entries = {};
  if (!isObj(out.culture_private_ids.diary)) out.culture_private_ids.diary = {};
  if (!isObj(out.culture_private_ids.baby)) out.culture_private_ids.baby = {};
  out.culture_entries = out.culture_entries.filter(e => !(e && e.id != null && out.culture_private_ids.entries[e.id]));
  out.culture_diary = out.culture_diary.filter(d => !(d && d.id != null && out.culture_private_ids.diary[d.id]));
  try { migrateMediaDiary(out); } catch (e) { console.warn('[rakhome] media_diary migrate failed', e); }
  out.baby_journal = { ...base.baby_journal, ...(raw.baby_journal || {}) };
  out.baby_journal.baby = { ...base.baby_journal.baby, ...((raw.baby_journal || {}).baby || {}) };
  for (const k of ['diaries', 'growth', 'quick_logs', 'vaccines', 'guide_check']) if (!Array.isArray(out.baby_journal[k])) out.baby_journal[k] = [];
  // v1.2.33: 나만 보기로 옮긴 육아일기는 공유 목록(baby_journal.diaries — 기존 육아수첩 저장소)에서 제외한다
  out.baby_journal.diaries = out.baby_journal.diaries.filter(d => !(d && d.id != null && out.culture_private_ids.baby[d.id]));
  for (const k of ['incomes', 'subscriptions']) if (!isObj(out[k])) out[k] = {};
  for (const k of ['recurring', 'transactions', 'events', 'fridge', 'consumables', 'consumable_logs', 'appliances',
    'appliance_logs', 'robot_routines', 'home_care', 'home_care_logs', 'shopping', 'utility_bills',
    'allocation_plans', 'notes', 'reminders', 'gifts', 'decisions', 'goals', 'notification_log', 'category_favorites',
    'checkups', 'leave_periods', 'memories', 'meal_notes']) {
    if (!Array.isArray(out[k])) out[k] = base[k];
  }
  if (!Array.isArray(out.categories) || out.categories.length === 0) out.categories = defaultCategories();
  // v1.2.0: 저장된 큰 분류 이름을 짧은 라벨로 옮긴다(분류 id·내역은 그대로)
  for (const c of out.categories) {
    if (c && CATEGORY_GROUP_RENAMES[c.group_name]) c.group_name = CATEGORY_GROUP_RENAMES[c.group_name];
  }
  // v1.2.36: 길고 잘게 쪼개진 소분류를 짧은 분류로 무손실 자동 매핑(합쳐진 분류의 내역은 대표 분류로 이동 · 사용자 지정 분류는 보존)
  try {
    const sm = simplifyCategories(out);
    if (sm.renamed || sm.merged || sm.moved) out.meta.categories_simplified = 'v1.2.36';
  } catch (e) { console.warn('[rakhome] category simplify failed', e); }
  out.version = APP_VERSION;
  return out;
}

function loadLS() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    return JSON.parse(raw);
  } catch (e) {
    console.warn('[rakhome] localStorage load failed', e);
    return null;
  }
}
function saveLS(state) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    return true;
  } catch (e) {
    console.warn('[rakhome] localStorage save failed', e);
    return false;
  }
}
function notifySaveFailed() {
  try { window.dispatchEvent(new CustomEvent('rakhome-save-failed')); } catch (e) {}
}

export const store = {
  state: freshState(),
  listeners: new Set(),

  init() {
    const raw = loadLS();
    this.state = raw ? normalizeState(raw) : freshState();
    if (!raw) saveLS(this.state);
    return this.state;
  },

  subscribe(fn) { this.listeners.add(fn); return () => this.listeners.delete(fn); },
  emit(reason) { for (const fn of this.listeners) { try { fn(this.state, reason); } catch (e) { console.error(e); } } },

  save(reason = 'save') {
    // v1.2.26 스키마 가드: 더 새로운 버전의 스키마로 저장된 문서는 덮어쓰지 않는다(구버전 앱의 필드 유실 방지)
    if (isNewerSchema(this.state)) {
      try { window.dispatchEvent(new CustomEvent('rakhome-schema-newer')); } catch (e) {}
      return false;
    }
    this.state.meta.updated_at = nowKST();
    this.state.settings.calendar_month = this.state.settings.calendar_month || currentMonthKST();
    const ok = saveLS(this.state);
    if (!ok) notifySaveFailed();
    this.emit(reason);
    return ok;
  },
  set(fn, reason) { fn(this.state); this.save(reason); },
  replace(state, reason = 'replace') { this.state = normalizeState(state); this.save(reason); },
  reset() { this.state = freshState(); this.save('reset'); },

  // 백업 JSON 내보내기 — family_note·region_detail·benefit_profile 소득 등 민감 메모는 기본 제외
  exportPayload({ includeSensitive = false } = {}) {
    const clone = JSON.parse(JSON.stringify(this.state));
    if (!includeSensitive) {
      clone.profile.family_note = null;
      clone.profile.region_detail = null;
      clone.profile.housing_memo = null;
      clone.notes = clone.notes.filter(n => n.category !== 'clinic');
      clone.benefit_profile.income_gross = null;
      clone.benefit_profile.income_net = null;
      clone.benefit_profile.nhis_premium = null;
      clone.settings.supabase.anon_key = clone.settings.supabase.anon_key ? '***' : '';
    }
    return {
      schema: 'rakhome-backup-v1', schema_version: STATE_SCHEMA_VERSION, app: '락홈', version: APP_VERSION,
      exported_at: nowKST(), include_sensitive: !!includeSensitive, state: clone,
    };
  },

  // 백업(json) · 초기 시드(json) · 원시 state(json) 모두 허용
  importPayload(obj, { mode = 'merge' } = {}) {
    if (!isObj(obj)) throw new Error('JSON 형식이 올바르지 않아요');
    const src = isObj(obj.state) ? obj.state : (isObj(obj.data) ? obj.data : obj);
    if (!isObj(src)) throw new Error('JSON 형식이 올바르지 않아요');
    const incomingVer = Math.max(Number(obj.schema_version) || 1, Number(src.schema_version) || 1);
    if (incomingVer > STATE_SCHEMA_VERSION) throw new Error('이 백업은 더 새로운 버전의 락홈에서 만든 파일이에요 — 앱을 먼저 업데이트해 주세요');
    if (mode !== 'merge' && !isObj(src.settings) && !isObj(src.profile) && !Array.isArray(src.recurring)) throw new Error('락홈 데이터가 아니에요');
    const incoming = normalizeState(src);
    if (mode === 'merge') {
      // 빈 템플릿이면 그대로 채우고, 이미 쓰던 데이터가 있으면 빈 칸·없는 항목만 더한다(비파괴)
      if (isEmptyTemplate(this.state)) {
        this.state = incoming;
        this.state.meta.seed_loaded = true;
        this.state.meta.seed_label = obj.label || obj.kind || 'imported';
        this.save('import-merge');
        return { merged: false, filled: true, state: this.state };
      }
      const cur = this.state;
      const filledCovers = fillRecordCovers(cur, incoming); // v1.2.29: 기존 기록의 빈 표지 채우기(중복 생성 없음)
      // v1.2.29 (클로드 3차 검수 반영): 같은 작품(content_key)이어도 작성자·회차·날짜가 다르면 다른 기록(배우자 리뷰·재관람) — 셋 다 같을 때만 중복으로 본다
      if (Array.isArray(cur.culture_entries) && cur.culture_entries.length && Array.isArray(incoming.culture_entries)) {
        const sig = e => [e.content_key, e.author, Number(e.session_no) || 1, e.watched_at || e.started_at || ''].join('|');
        const all = [...cur.culture_entries, ...((cur.culture_private && cur.culture_private.entries) || [])];
        const haveId = new Set(all.map(e => e && e.id).filter(Boolean));
        const have = new Set(all.filter(e => e && e.content_key).map(sig));
        incoming.culture_entries = incoming.culture_entries.filter(e => !e || haveId.has(e.id) || !e.content_key || !have.has(sig(e)));
      }
      mergeMissing(cur, incoming);
      // v1.2.29: 불러온 백업이 비공개로 옮긴 ID 표시도 합친 뒤, 표시된 ID 는 공유 목록에서 제외한다(되살아남 방지)
      if (isObj(cur.culture_private_ids)) {
        const pe = isObj(cur.culture_private_ids.entries) ? cur.culture_private_ids.entries : {};
        const pd = isObj(cur.culture_private_ids.diary) ? cur.culture_private_ids.diary : {};
        const pb = isObj(cur.culture_private_ids.baby) ? cur.culture_private_ids.baby : {};
        if (Array.isArray(cur.culture_entries)) cur.culture_entries = cur.culture_entries.filter(e => !(e && e.id != null && pe[e.id]));
        if (Array.isArray(cur.culture_diary)) cur.culture_diary = cur.culture_diary.filter(d => !(d && d.id != null && pd[d.id]));
        if (cur.baby_journal && Array.isArray(cur.baby_journal.diaries)) cur.baby_journal.diaries = cur.baby_journal.diaries.filter(d => !(d && d.id != null && pb[d.id]));
      }
      cur.meta.seed_loaded = cur.meta.seed_loaded || incoming.meta.seed_loaded;
      if (obj.label && !cur.meta.seed_label) cur.meta.seed_label = obj.label;
      this.save('import-merge');
      return { merged: true, filledCovers, state: cur };
    }
    // 전체 바꾸기 — 덮어쓰기 직전 상태를 메모리와 localStorage에 한 번 따로 보관한다
    try {
      this.lastBackup = { saved_at: nowKST(), state: cloneJSON(this.state) };
      try { localStorage.setItem(LAST_BACKUP_KEY, JSON.stringify(this.lastBackup)); } catch (e) {}
    } catch (e) { this.lastBackup = null; }
    this.state = incoming;
    this.state.meta.seed_loaded = true;
    this.state.meta.seed_label = obj.label || obj.kind || 'imported';
    const ok = this.save('import');
    if (!ok) {
      // 저장 공간 부족으로 새 데이터를 저장하지 못하면 직전 상태로 되돌린다
      if (this.lastBackup && this.lastBackup.state) { this.state = this.lastBackup.state; this.emit('import-rollback'); }
      throw new Error('저장 공간이 부족해요. 오래된 사진이나 백업을 정리해 주세요.');
    }
    return { merged: false, state: this.state };
  },
};
