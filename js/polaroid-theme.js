// 락홈 v1.2.26 — 폴라로이드 인화지 질감 공통 스펙
//  화면(CSS: .po-*)과 저장 canvas(js/polaroid.js)가 같은 값을 쓰도록 한 곳에 모은다.
//  설계서 §12(따뜻한 아이보리 매트 그라데이션 + 종이 grain + 3겹 그림자 + 안쪽 inset + 마루부리 캡션).

export const POLAROID = Object.freeze({
  // 프레임 바탕: linear-gradient(162deg, #FDF9EF 0%, #F7F0E0 46%, #EDE3CD 100%)
  bg: ['#FDF9EF', '#F7F0E0', '#EDE3CD'],
  bgStops: [0, 0.46, 1],
  bgAngle: 162,
  // 종이 grain: feTurbulence fractalNoise baseFrequency 0.85 numOctaves 2 · rgb(92,76,51) · alpha 0.14 · multiply
  grainRGB: '92,76,51',
  grainAlpha: 0.14,
  grainFreq: 0.85,
  grainOctaves: 2,
  // 가장자리 1px 하이라이트
  edgeTop: 'rgba(255,255,255,.95)',
  edgeLeft: 'rgba(255,255,255,.55)',
  edgeBorder: 'rgba(130,108,70,.10)',
  // 바깥 그림자 3겹 (화면 CSS px · canvas는 1080px 기준 비례 확대)
  shadow: ['0 1px 1px rgba(70,52,22,.22)', '0 5px 10px rgba(50,36,12,.14)', '0 18px 30px rgba(50,36,12,.14)'],
  shadowLayers: [
    { a: 0.22, oy: 1, blur: 1, rgb: '70,52,22' },
    { a: 0.14, oy: 5, blur: 10, rgb: '50,36,12' },
    { a: 0.14, oy: 18, blur: 30, rgb: '50,36,12' },
  ],
  // 사진 안쪽 inset: inset 0 3px 7px rgba(20,12,0,.38), inset 0 0 0 1px rgba(0,0,0,.22), inset 0 -1px 3px rgba(0,0,0,.18)
  inset: 'inset 0 3px 7px rgba(20,12,0,.38), inset 0 0 0 1px rgba(0,0,0,.22), inset 0 -1px 3px rgba(0,0,0,.18)',
  // 372px 기준 설계값 → canvas 배율 = width / refWidth
  refWidth: 372,
  pad: 16,            // 좌·우·상 여백 16px (372 기준)
  bottomRatio: 0.26,  // 하단 여백 = 사진 높이의 약 26%
  titlePx: 22, datePx: 13, notePx: 14,
  // v1.2.33: 사진 밑 여백은 한 줄 손글씨 메모(교보손글씨 2020 박도연) — 날짜·시간 문구는 사진 안 주황 스탬프에만
  memoPx: 21,
  titleColor: '#39322A', dateColor: '#8A7C64', noteColor: '#5F5646', memoColor: '#3A3127',
  titleFont: '"MaruBuri", "Noto Sans KR", serif',
  bodyFont: '"Wanted Sans", "Apple SD Gothic Neo", "Noto Sans KR", sans-serif',
  handFont: '"KyoboHandwriting2020A", "MaruBuri", "Noto Sans KR", serif',
  // v1.2.33 종이 질감 — 섬유 결(가로·세로 미세 섬유)·빛바랜 가장자리 비네트·따뜻한 지면 입자
  fiberRGB: '110,88,52', fiberAlpha: 0.022, fiberCount: 24,
  vignetteRGB: '96,72,34', vignetteAlpha: 0.16,
  stampColor: '#FF9D4D',
  stampShadow: 'rgba(0,0,0,.5)',
  radius: 3, photoRadius: 1,
});

// 종이 grain 오버레이용 SVG data URI (CSS background-image · .po-grain)
export function polaroidGrainDataUri() {
  const [r, g, b] = POLAROID.grainRGB.split(',').map(Number);
  const svg = `<svg xmlns='http://www.w3.org/2000/svg' width='180' height='180'>` +
    `<filter id='n'><feTurbulence type='fractalNoise' baseFrequency='${POLAROID.grainFreq}' numOctaves='${POLAROID.grainOctaves}' stitchTiles='stitch'/>` +
    `<feColorMatrix type='matrix' values='0 0 0 0 ${(r / 255).toFixed(3)} 0 0 0 0 ${(g / 255).toFixed(3)} 0 0 0 0 ${(b / 255).toFixed(3)} 0 0 0 ${POLAROID.grainAlpha * 2} 0'/></filter>` +
    `<rect width='100%' height='100%' filter='url(#n)'/></svg>`;
  return `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
}

// 캡션용 날짜 줄: "2026. 12. 25. 금요일 · 18:50"
export function polaroidDateText(date, time) {
  const raw = String(date || '').trim();
  let out = '';
  const m = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(raw);
  if (m) {
    const y = Number(m[1]), mo = Number(m[2]), d = Number(m[3]);
    const dt = new Date(Date.UTC(y, mo - 1, d));
    const wd = ['일', '월', '화', '수', '목', '금', '토'][dt.getUTCDay()];
    out = `${y}. ${mo}. ${d}. ${wd}요일`;
  } else if (raw) out = raw;
  const t = String(time || '').trim();
  if (t) out = out ? `${out} · ${t}` : t;
  return out;
}

// 사진 안 주황 날짜 스탬프 텍스트: "2026.12.25 18:50" (기존 형식 보존)
export function polaroidStampText(date, time) {
  const d = String(date || '').trim().replace(/-/g, '.');
  return [d, String(time || '').trim()].filter(Boolean).join('  ');
}
