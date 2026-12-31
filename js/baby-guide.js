// 락홈 v1.2.33 — 「기록 › 육아 › 육아 가이드」 단계별 핵심 체크 데이터 (내장 · 오프라인 · 순수 함수)
//  · 임신 준비기 → 임신 초기(1~12주) → 임신 중기(13~27주) → 임신 후기(28~40주) → 신생아(0~1개월) → 영아(2~12개월)
//  · 질병관리청 국가건강정보포털 · 질병관리청 예방접종도우미(표준접종시기) · 국민건강보험(영유아 건강검진) · 임신육아종합포털 아이사랑 등
//    공식 안내만 근거로 정리한 참고 자료(2026-12-31 확인). 의학적 진단·처방이 아니며 응급 상황은 119 / 의료진에게 연락한다.
export const BABY_GUIDE_UPDATED = '2026-12-31';
export const BABY_GUIDE_DISCLAIMER = '이 가이드는 질병관리청·보건복지부·국민건강보험 등 공식 안내를 요약한 참고 자료이며, 의학적 진단이나 처방이 아닙니다. 응급 상황에는 119 또는 의료진에게 연락하세요.';

export const BABY_GUIDE_SOURCES = {
  prep: { name: '질병관리청 국가건강정보포털 · 정상임신관리(임신 전 관리)', url: 'https://health.kdca.go.kr/healthinfo/biz/health/gnrlzHealthInfo/gnrlzHealthInfo/gnrlzHealthInfoView.do?cntnts_sn=7018' },
  preg: { name: '질병관리청 국가건강정보포털 · 정상임신관리(임신의 진단과 관리)', url: 'https://health.kdca.go.kr/healthinfo/biz/health/gnrlzHealthInfo/gnrlzHealthInfo/gnrlzHealthInfoView.do?cntnts_sn=7019' },
  vaccPreg: { name: '질병관리청 국가건강정보포털 · 임신 중 예방접종', url: 'https://health.kdca.go.kr/healthinfo/biz/health/gnrlzHealthInfo/gnrlzHealthInfo/gnrlzHealthInfoView.do?cntnts_sn=6953' },
  vaccPertussis: { name: '질병관리청 국가건강정보포털 · 백일해', url: 'https://health.kdca.go.kr/healthinfo/biz/health/gnrlzHealthInfo/gnrlzHealthInfo/gnrlzHealthInfoView.do?cntnts_sn=6676' },
  sids: { name: '질병관리청 국가건강정보포털 · 영아돌연사증후군', url: 'https://health.kdca.go.kr/healthinfo/biz/health/gnrlzHealthInfo/gnrlzHealthInfo/gnrlzHealthInfoView.do?cntnts_sn=5467' },
  fever: { name: '질병관리청 국가건강정보포털 · 소아 발열 대처법', url: 'https://health.kdca.go.kr/healthinfo/biz/health/gnrlzHealthInfo/gnrlzHealthInfo/gnrlzHealthInfoView.do?cntnts_sn=6951' },
  nutrition: { name: '질병관리청 국가건강정보포털 · 식이영양(영유아)', url: 'https://health.kdca.go.kr/healthinfo/biz/health/gnrlzHealthInfo/gnrlzHealthInfo/gnrlzHealthInfoView.do?cntnts_sn=5212' },
  preterm: { name: '질병관리청 국가건강정보포털 · 조산', url: 'https://health.kdca.go.kr/healthinfo/biz/health/gnrlzHealthInfo/gnrlzHealthInfo/gnrlzHealthInfoView.do?cntnts_sn=6583' },
  miscarriage: { name: '질병관리청 국가건강정보포털 · 자연유산', url: 'https://health.kdca.go.kr/healthinfo/biz/health/gnrlzHealthInfo/gnrlzHealthInfo/gnrlzHealthInfoView.do?cntnts_sn=6686' },
  nip: { name: '질병관리청 예방접종도우미 · 표준 예방접종 일정표', url: 'https://cert.kdca.go.kr/irhp/infm/goVcntInfo.do?menuCd=115&menuLv=1' },
  nipStd: { name: '질병관리청 · 국가예방접종 대상 및 표준접종시기(고시 별표1)', url: 'https://www.kdca.go.kr/bbs/kdca/51/304477/download.do' },
  nhis: { name: '국민건강보험 · 영유아 검진일자 조회', url: 'https://www.nhis.or.kr/nhis/healthin/retrieveInfntExmdDtInq.do' },
  feed: { name: '임신육아종합포털 아이사랑 · 모유수유 방법', url: 'https://www.childcare.go.kr/?menuno=422' },
  prenatal: { name: '임신육아종합포털 아이사랑 · 임신 중기 산전검사와 예방접종', url: 'https://www.childcare.go.kr/?menuno=368' },
  birthReg: { name: '찾기 쉬운 생활법령 · 출생신고', url: 'https://www.easylaw.go.kr/CSP/csp1/lifeLawDetail/getLifeLawDetail.do?csmfldSeq=1830&itrfldNo=2&itritmNo=1&itrrlNo=1&lang=ko' },
  preeclampsia: { name: '질병관리청 국가건강정보포털 · 임신 중 혈압 관리(전자간증)', url: 'https://health.kdca.go.kr/healthinfo/biz/health/ntcnInfo/healthSourc/thtimtCntnts/thtimtCntntsView.do?thtimt_cntnts_sn=170' },
  postpartum: { name: '질병관리청 국가건강정보포털 · 건강한 산후 관리', url: 'https://health.kdca.go.kr/healthinfo/biz/health/gnrlzHealthInfo/gnrlzHealthInfo/gnrlzHealthInfoView.do?cntnts_sn=6954' },
  newbornScreen: { name: '질병관리청 국가건강정보포털 · 신생아 대사 이상 검사', url: 'https://health.kdca.go.kr/healthinfo/biz/health/gnrlzHealthInfo/gnrlzHealthInfo/gnrlzHealthInfoView.do?cntnts_sn=6249' },
  botulism: { name: '식품의약품안전처 · 1세 미만 영아 벌꿀 섭취 주의', url: 'https://www.mfds.go.kr/brd/m_227/view.do?seq=27318' },
  safety: { name: '임신육아종합포털 아이사랑 · 신생아 안전', url: 'https://www.childcare.go.kr/?menuno=421' },
  leave: { name: '찾기 쉬운 생활법령 · 육아휴직 신청', url: 'https://m.easylaw.go.kr/MOB/CsmInfoRetrieve.laf?ccfNo=2&cciNo=1&cnpClsNo=1&csmSeq=1380' },
};

// 카드 종류 배지 — 색은 CSS(.rec-bg-badge.is-*)가 담당
export const BABY_GUIDE_BADGE = { 병원: '병원', 검사: '검사', 예방접종: '예방접종', 영양: '영양', 수유: '수유', 수면: '수면', 응급: '응급', 준비: '준비', 안전: '안전', 발달: '발달', 제도: '제도', 생활: '생활' };

export const BABY_GUIDE_STAGES = [
  {
    id: 'prep', name: '임신 준비기', age_range: '임신 전', short: '준비기',
    summary: '임신을 계획한다면 늦어도 임신 1개월 전부터 챙길 것들이 있어요. 지금 적어 둔 메모는 육아일기에 그대로 남길 수 있어요.',
    cards: [
      { badge: '영양', title: '엽산 매일 400mcg', detail: '늦어도 임신 1개월 전부터 하루 400mcg의 엽산을 먹으면 태아의 신경관결손 위험을 낮춰요. 신경관결손 병력·가족력이 있으면 의료진과 상담해 고용량(4mg)을 써요. 비타민A는 하루 3,000mcg을 넘기지 않아요.', src: 'prep' },
      { badge: '검사', title: '풍진·수두·B형간염 면역 확인', detail: '임신 전에 혈액 검사로 풍진·수두·B형간염 면역 여부를 확인해요. 면역이 없으면 임신 전에 예방접종을 받아요.', src: 'prep' },
      { badge: '예방접종', title: '생백신(MMR·수두)은 임신 최소 1개월 전에', detail: '약독화 생백신은 임신 중에는 접종하지 않아요. 풍진 백신은 임신 최소 1개월 전에 맞아요. 독감 백신은 임신 주수와 관계없이 접종할 수 있어요.', src: 'vaccPreg' },
      { badge: '생활', title: '금연 · 금주 · 복용 약 점검', detail: '태아의 주요 장기는 임신 3~8주에 만들어져요. 술·담배를 끊고, 먹고 있는 약은 임의로 끊지 말고 의료진·약사와 상담해요.', src: 'prep' },
      { badge: '준비', title: '배란일 · 가임기 확인', detail: '락홈 달력의 가임기 띠(배란일 −5일 ~ +1일)는 락홈이 계산한 참고용 추정이에요. 임신 가능성이 있으면 방사선 검사·약물 투여 전에 의료진에게 임신 가능성을 알려요.', src: 'prep' },
      { badge: '준비', title: '준비 메모부터 남겨 보기', detail: '엽산 챙기기, 산전검사 예약, 검사 결과처럼 지금 적어 둘 것은 육아일기에 「준비·임신」 태그로 남겨요.', src: 'prep' },
    ],
  },
  {
    id: 'preg_early', name: '임신 초기', age_range: '1~12주', short: '임신 초기',
    summary: '임신을 확인하면 가능한 빨리 산전 관리를 시작해요. 초음파로 아기집 위치와 심박동을 확인하고 분만예정일을 정해요.',
    cards: [
      { badge: '병원', title: '첫 산전검사 — 초음파로 착상·심박동 확인', detail: '초음파로 자궁 안 착상과 태아 심박동을 확인하고, 임신 11~12주 이전에 태아 크기(머리~엉덩이)로 분만예정일을 계산해요. 혈액검사(혈색소·혈액형·풍진·B형간염·매독 등)와 소변검사도 함께 받아요.', src: 'preg' },
      { badge: '검사', title: '11~14주 목덜미투명대 · 선별검사', detail: '1차 정밀초음파(목덜미투명대), 통합선별 1차, NIPT(임신 10주 이후) 등은 11~14주, 쿼드검사는 15~20주에 해요. 선별검사는 확진이 아니니 결과는 의료진과 함께 확인해요.', src: 'prenatal' },
      { badge: '영양', title: '엽산 계속 · 임신부 권장 620mcg', detail: '임신부 엽산 권장섭취량은 하루 620mcg(식이엽산당량)이에요. 술·담배는 피하고, 약은 의료진·약사와 상담해요.', src: 'preg' },
      { badge: '예방접종', title: '독감 백신은 언제든 가능', detail: '불활성화 백신인 독감 백신은 임신 주수와 관계없이 접종할 수 있어요. 생백신(MMR·수두)은 임신 중 금기예요.', src: 'vaccPreg' },
      { badge: '응급', title: '출혈 · 심한 복통은 바로 산부인과', detail: '임신 20주 전 질 출혈은 흔하지만(임신 4~5건 중 1건), 출혈과 복통이 함께 있으면 예후가 좋지 않아요. 반드시 진료를 받아요.', src: 'miscarriage' },
    ],
  },
  {
    id: 'preg_mid', name: '임신 중기', age_range: '13~27주', short: '임신 중기',
    summary: '산전 진찰은 28주까지 4주마다예요. 주요 선별검사와 임신성 당뇨 검사가 이 시기에 있어요.',
    cards: [
      { badge: '검사', title: '15~20주 기형아 선별검사 · 20~24주 정밀초음파', detail: '쿼드검사(15~20주) 또는 통합선별검사 2차로 염색체 이상·신경관결손 위험을 선별해요. 20~24주에는 정밀초음파로 태아 구조를 확인해요.', src: 'prenatal' },
      { badge: '검사', title: '24~28주 임신성 당뇨 검사', detail: '모든 임신부가 검사해요. 50g 포도당을 마시고 1시간 뒤 혈당을 검사해 이상이 있으면 추가 검사로 확인해요. 조절이 필요하면 의료진과 혈당 관리를 해요.', src: 'prenatal' },
      { badge: '병원', title: '산전 진찰 — 28주까지 4주마다', detail: '합병증이 없는 경우 28주까지 4주마다, 36주까지 2주마다, 그 뒤에는 1주마다 진찰을 받아요.', src: 'preg' },
      { badge: '예방접종', title: '백일해(Tdap) 27~36주에 1회', detail: '임신 때마다 27~36주 사이에 접종해요. 태반을 통해 아기에게 항체가 전달돼요. 신생아를 돌보는 가족도 출산 최소 2주 전에 접종하면 좋아요.', src: 'vaccPertussis' },
      { badge: '발달', title: '태동을 느끼기 시작하면 평소와 비교해요', detail: '임신 20주경부터 태동을 느낄 수 있어요. 갑자기 태동이 줄거나 느껴지지 않으면 바로 병원에 가요.', src: 'preterm' },
    ],
  },
  {
    id: 'preg_late', name: '임신 후기', age_range: '28~40주', short: '임신 후기',
    summary: '36주까지는 2주마다, 37주 이후에는 매주 진찰을 받아요. 조기진통·양수·출혈 같은 응급 신호를 기억해 두세요.',
    cards: [
      { badge: '응급', title: '바로 병원에 가야 하는 신호', detail: '규칙적이고 점점 강해지는 배뭉침·진통, 물 같은 질 분비물(양수), 질 출혈, 태동 감소, 심한 복통은 즉시 산부인과로 가요. 37주 이전이면 조산일 수 있어요. 또 심한 두통, 시야가 흐려지는 시각장애, 오른쪽 윗배(상복부)의 심한 통증, 소변량 감소, 갑자기 부종·체중이 늘면 임신중독증(전자간증)을 의심해 정기검진을 기다리지 말고 바로 진료를 받아요.', src: 'preterm' },
      { badge: '응급', title: '임신중독증(전자간증) — 몸이 보내는 경고 신호', detail: '임신 20주 이후 고혈압과 단백뇨·장기 이상이 동반되는 질환이에요. 심한 두통, 시야가 흐려짐, 오른쪽 윗배의 심한 통증, 소변량 감소, 하루이틀 사이 갑자기 부종이 심해지거나 체중이 늘면 즉시 진료를 받아요. 심해지면 경련(자간증)이나 의식저하가 올 수 있어요.', src: 'preeclampsia' },
      { badge: '병원', title: '산전 진찰 — 36주까지 2주 · 이후 1주', detail: '합병증이 없는 경우의 일정이에요. 의료진이 산모·태아 상태에 따라 주기를 조정해요.', src: 'preg' },
      { badge: '예방접종', title: '백일해 27~36주를 놓쳤다면 분만 후 가능한 빨리', detail: '임신 중에 접종하지 못했다면 분만 후 가능한 빨리 Tdap을 맞아요.', src: 'vaccPreg' },
      { badge: '준비', title: '출산 가방 · 퇴원 준비', detail: '산모수첩·신분증, 아기 옷·속싸개·기저귀, 카시트(퇴원 시 필요)를 챙겨요. 출생신고는 출생 후 1개월 이내에 해요.', src: 'birthReg' },
      { badge: '제도', title: '출산휴가 · 육아휴직 · 출산 지원 확인', detail: '산후조리원 비용·산후도우미·출산지원금은 시설·지자체마다 달라요. 정부24·복지로·보건소에서 확인하고 출산휴가·육아휴직을 신청해요.', src: 'leave' },
      { badge: '수면', title: '아기 잠자리 미리 준비', detail: '단단하고 평평한 매트리스, 베개·범퍼·두꺼운 이불·인형 없는 침대를 준비해요. 부모와 같은 방에서 따로 침대에 재워요.', src: 'sids' },
    ],
  },
  {
    id: 'newborn', name: '신생아', age_range: '0~1개월', short: '신생아',
    summary: '피곤하고 배고픈 신호마다 먹이고 재우는 시기예요. 첫 예방접종과 영유아 건강검진 1차를 챙기고, 응급 신호를 기억해 두세요.',
    cards: [
      { badge: '수유', title: '모유는 하루 8~12회, 신호를 볼 때마다', detail: '배고픔 신호(입 오물거림·손 빨기·젖 찾기)를 보일 때 수유해요. 한쪽 젖을 10~15분 이상 먹이고 다른 쪽으로 넘어가요. 밤에도 4시간 이상 자면 깨워서 먹여요.', src: 'feed' },
      { badge: '수유', title: '기저귀로 충분히 먹었는지 확인', detail: '생후 1주가 지나면 소변 기저귀가 하루 6~8개(천) / 5~6개(일회용), 대변이 동전 크기로 3~4개 나와요. 잘 먹지 않거나 처지면 진료를 받아요.', src: 'feed' },
      { badge: '수면', title: '안전한 수면 — 등 대고 · 단단한 매트리스', detail: '낮잠을 잘 때도 등을 대고 눕혀요. 베개·쿠션·범퍼·인형·두꺼운 이불은 넣지 않고 수면조끼를 써요. 속싸개는 생후 2개월 이후 금지, 방 온도 22~24°C로 과열을 피해요.', src: 'sids' },
      { badge: '수면', title: '부모와 같은 방 · 따로 침대', detail: '적어도 6개월, 가능하면 1년까지 같은 방에서 재우되 아기 침대는 따로 써요. 같은 침대에서 재우면 영아돌연사 위험이 높아져요. 모유 수유와 등 대고 재우기는 위험을 낮춰요.', src: 'sids' },
      { badge: '예방접종', title: '출생 직후 B형간염 1차 · 결핵(BCG)', detail: '표준접종시기는 B형간염 생후 0·1·6개월 3회예요. 결핵(BCG 피내용)은 생후 1개월 이내에 1회 접종해요.', src: 'nipStd' },
      { badge: '검진', title: '영유아 건강검진 1차 — 생후 14~35일', detail: '신체계측(키·몸무게·머리둘레), 청각·시각 문진, 진찰, 건강교육(영양·수면·안전사고 예방)을 받아요. 검진표는 국민건강보험에서 발급해요.', src: 'nhis' },
      { badge: '응급', title: '생후 3개월 미만 38℃ 이상은 즉시 응급실', detail: '컨디션이 좋아 보여도 바로 응급실 진료를 받아요. 숨이 가쁘거나(분당 60회 이상) 끙끙거림, 입술·손톱이 푸름, 깨워도 반응이 약함, 눌러도 안 사라지는 발진, 5분 이상 경련도 즉시 119·응급실이에요.', src: 'fever' },
      { badge: '병원', title: '체온은 겨드랑이로 재요', detail: '생후 4주 미만 신생아는 겨드랑이(액와) 전자체온계로 재요. 고막체온계는 생후 6개월 미만에서는 측정 오차가 클 수 있어요. 겨드랑이 37.2℃ 이상이면 발열 기준이에요.', src: 'fever' },
      { badge: '검사', title: '선천성 대사이상 · 청각선별검사', detail: '모든 신생아가 받아요. 선천성 대사이상 검사는 생후 48시간 이후 7일 이내(수유 후) 발뒤꿈치 혈액으로, 청각선별검사는 생후 1개월 이내에 받아요. 결과는 분만병원·의료진에게 확인해요.', src: 'newbornScreen' },
      { badge: '응급', title: '산모 위험 신호 — 산후출혈 · 감염 · 우울감', detail: '출산 뒤 오로가 다시 붉어지며 생리량의 두 배 이상으로 많아지거나, 38℃ 이상 발열이 24시간 이상 이어지거나, 심한 하복부 통증·악취가 있으면 병원에 가요. 출혈이 갑자기 쏟아지거나 어지럽고 쓰러질 것 같으면 바로 119에 연락해요. 우울감이 2주 이상 지속되거나 자신·아기를 해칠 생각이 들면 바로 진료받아요.', src: 'postpartum' },
    ],
  },
  {
    id: 'infant', name: '영아', age_range: '2~12개월', short: '영아 2~12개월',
    summary: '예방접종과 영유아 건강검진이 이어지고, 생후 6개월쯤 이유식을 시작해요. 3차 검진에서는 발달선별검사도 해요.',
    cards: [
      { badge: '예방접종', title: '2 · 4 · 6개월 기본접종', detail: 'DTaP(디프테리아·파상풍·백일해), 폴리오, b형헤모필루스(Hib), 폐렴구균은 생후 2·4·6개월에 3회 기초접종을 해요(폴리오 3차는 6~18개월 사이). B형간염은 출생 시·1개월·6개월 3회로, 3차는 생후 6개월에 맞아요. 로타바이러스는 백신 종류에 따라 2·4·6개월 또는 2·4개월에 접종해요(생후 8개월 0일 이하).', src: 'nipStd' },
      { badge: '예방접종', title: '12~18개월 추가접종', detail: 'MMR 1차·수두 1차·폐렴구균 4차·Hib 추가접종, DTaP 4차(15~18개월)를 맞아요. A형간염은 12~23개월에 1차, 6~12개월 뒤 2차. 일본뇌염(불활성화)은 12~23개월에 1개월 간격으로 2회 접종해요.', src: 'nipStd' },
      { badge: '예방접종', title: '독감 — 생후 6개월부터 매년', detail: '생후 6개월~13세 어린이는 매년 접종해요. 첫 해(6개월~9세 미만)는 1개월 간격으로 2회 접종해요.', src: 'nipStd' },
      { badge: '검진', title: '영유아 건강검진 2차(4~6개월) · 3차(9~12개월)', detail: '2차는 4~6개월, 3차는 9~12개월에 받아요. 3차에는 발달선별검사와 구강 건강교육이 포함돼요. 국민건강보험에서 검진표를 발급해요.', src: 'nhis' },
      { badge: '수유', title: '생후 6개월까지는 모유(또는 조제유)만', detail: '물·주스 없이 모유만 먹여요. 생후 1~3개월 아기는 하루 약 700~900mL의 모유를 먹어요. 수유 횟수는 아기 신호에 맞춰요(4개월 이후 대개 하루 5~6회).', src: 'nutrition' },
      { badge: '수유', title: '이유식은 생후 약 6개월에 시작', detail: '고개를 가누고, 도움을 받아 앉을 수 있고, 음식에 관심을 보이며 삼킬 준비가 되면 시작해요. 하루 1회 한두 숟가락부터, 철분이 풍부한 재료(다진 고기 등)를 넣어요. 새 식품은 한 번에 하나씩 며칠 관찰하고, 알레르기 예방을 위해 특정 식품을 늦추지 않아요.', src: 'nutrition' },
      { badge: '영양', title: '생후 6개월 미만에는 물을 따로 먹이지 않아요', detail: '의료진의 별도 지시가 없으면 생후 6개월 미만 아기에게 물을 추가로 먹이지 않아요. 탈수가 걱정되면 의료진과 상담해요.', src: 'fever' },
      { badge: '수면', title: '돌 전까지 등 대고 · 침대 안 비우기', detail: '하루 총수면은 개인차가 커요(생후 2~3개월 13~14시간 전후). 돌이 되기 전까지 등을 대고 재우고, 침대 안에는 베개·인형·이불을 두지 않아요.', src: 'sids' },
      { badge: '응급', title: '발열 — 언제 진료할까', detail: '생후 3개월 미만 38℃ 이상은 즉시 응급실. 생후 3~6개월 39℃ 이상, 5일 이상 지속되는 발열, 처지고 잘 놀지 않음, 6시간 이상 소변 없음, 평소보다 빠른 호흡은 진료가 필요해요.', src: 'fever' },
      { badge: '안전', title: '사고 예방', detail: '침대·기저귀 갈이대 낙상, 작은 물건·음식 질식, 목욕 중 익사에 주의해요. 자동차에는 아기용 카시트를 뒤를 향하게 설치하고, 뜨거운 컵·음식은 손 닿지 않게 둬요.', src: 'safety' },
      { badge: '영양', title: '12개월 미만은 벌꿀을 먹이지 않아요', detail: '벌꿀에 보툴리누스균 포자가 있을 수 있어 1세 미만 아기에게는 먹이지 않아요. 포자는 열에 강해 일반 조리로는 사라지지 않아요.', src: 'botulism' },
    ],
  },
];

function dateMs(s) { return /^\d{4}-\d{2}-\d{2}$/.test(String(s || '')) ? Date.parse(s + 'T00:00:00Z') : NaN; }
function daysBetween(a, b) { const x = dateMs(a), y = dateMs(b); return (isNaN(x) || isNaN(y)) ? null : Math.round((y - x) / 86400000); }

// 아기 정보(출생일·예정일) → 가이드 단계 자동 선택 (순수 함수 · 테스트에서 직접 검증)
//  · 출생일이 있으면 생후 1개월 미만 = 신생아, 그 밖(2~12개월·그 이후) = 영아
//  · 출생일이 없고 예정일이 있으면 임신 주수(40주 − 남은 일수/7)로 초기·중기·후기 — 예정일이 지나도 출생일 전이면 후기 유지
//  · 둘 다 없고 profile.child_stage === 'pregnant' 면 임신 초기, 그 밖에는 임신 준비기
export function babyGuideStageFor({ baby, profile, today } = {}) {
  const t = today || new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);
  const b = baby || {};
  const p = profile || {};
  const birth = b.birth_date || null;
  if (birth) {
    const d = daysBetween(birth, t);
    if (d != null && d < 0) return 'newborn';
    if (d != null && d < 30) return 'newborn';
    return 'infant';
  }
  const due = b.due_date || p.expected_due_date || null;
  if (due) {
    const left = daysBetween(t, due); // 예정일까지 남은 일수
    if (left != null) {
      if (left < 0) return 'preg_late'; // 예정일이 지났어도 출생일을 넣기 전에는 임신 후기 유지(클로드 1차)
      const weeks = 40 - left / 7; // 임신 주수(대략)
      if (weeks < 13) return 'preg_early'; // 1~12주
      if (weeks < 28) return 'preg_mid'; // 13~27주
      return 'preg_late';
    }
  }
  if (p.child_stage === 'pregnant') return 'preg_early';
  return 'prep';
}

export function babyGuideStageOf(id) {
  return BABY_GUIDE_STAGES.find(s => s.id === id) || BABY_GUIDE_STAGES[0];
}
