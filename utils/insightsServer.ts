import { getRequestContext } from '@cloudflare/next-on-pages';
import { readCampaign } from '@/utils/campaigns';
import { SITE_HOST } from '@/utils/siteUrl';
import { isMapStatus, mapSite, mapWarnings } from '@/utils/mapHealth';
import { conversions, readTrafficKey } from '@/utils/insightsTraffic';
import { completedSessions, deviceGroup, hourlyKey, minuteWindow, type ActivityMinute, type LiveVisitReport } from '@/utils/visitAnalytics';
import {
  activeSponsor,
  addDays,
  approvals,
  kstDay,
  periodSummary,
  products,
  readOfferKey,
  summarize,
  surveyOptions,
  type Income,
  type MetricRow,
  type Offer,
  type ProductId,
  type Report,
  type Settings,
  type Sponsor,
} from '@/utils/insights';

interface Statement {
  bind(...args: (number | string)[]): Statement;
  run(): Promise<unknown>;
  all<T>(): Promise<{ results: T[] }>;
}
interface Database {
  prepare(sql: string): Statement;
  batch(statements: Statement[]): Promise<unknown>;
}
type Bindings = { INSIGHTS_DB?: Database; SKIP_DB?: Database };

function defaultOffer(id: ProductId, description: string, url: string): Offer {
  return { id, enabled: true, title: products[id], description, url };
}

const maxOffers = 70;
const defaults: Settings = {
  enabled: true,
  approval: 'missing',
  adsense: false,
  slot: '',
  sponsor: { enabled: false, center: '', name: '', detail: '', code: '', from: '', to: '' },
  survey: false,
  offers: [
    {
      id: 'snack',
      enabled: true,
      title: '간식·음료',
      description: '출출할 때 챙기는 간식과 음료',
      url: 'https://link.coupang.com/a/emtytil65c',
    },
    {
      id: 'battery',
      enabled: true,
      title: '삼성 25W 보조배터리',
      description: '10,000mAh · 베이지',
      url: 'https://link.coupang.com/a/jBMiugC9mK',
    },
    {
      id: 'socks',
      enabled: true,
      title: '네파 쿠션 양말',
      description: '남녀공용 중목 · 네이비 5켤레',
      url: 'https://link.coupang.com/a/jBMj1T1Zsq',
    },
    {
      id: 'winter',
      enabled: true,
      title: '마이핫 보온대',
      description: '주머니에 넣는 핫팩 · 160g 10개',
      url: 'https://link.coupang.com/a/jBMfxYQiFU',
    },
    {
      id: 'summer',
      enabled: true,
      title: '오투아이스 쿨링타올',
      description: '운동용 쿨타월 · 그레이 1개',
      url: 'https://link.coupang.com/a/jBMmFyOgZU',
    },
    {
      id: 'rest',
      enabled: true,
      title: '슬립핏 암막 수면안대',
      description: '셔틀에서 쉴 때 쓰는 4D 안대',
      url: 'https://link.coupang.com/a/jBMlz84SFU',
    },
    defaultOffer('granola', '마켓오네이처 · 192g', 'https://link.coupang.com/a/jB2PuoS0Pc'),
    defaultOffer('nuts', '하루견과 · 22g 20봉', 'https://link.coupang.com/a/jB2PMx956i'),
    defaultOffer('soy', '베지밀B · 190ml 24개', 'https://link.coupang.com/a/jB2P8bVXXg'),
    defaultOffer('jelly', '오리히로 · 120g 6개', 'https://link.coupang.com/a/jB2QrEJpRY'),
    defaultOffer('protein', '크런치 한입쏙 · 420g 34개입', 'https://link.coupang.com/a/jB2QH9ayom'),
    defaultOffer('rice', '구수한 누룽지 · 60g 6개', 'https://link.coupang.com/a/jB2Q4I586S'),
    defaultOffer('choco', '한입 초콜릿 · 500g', 'https://link.coupang.com/a/jB2RmmfrO0'),
    defaultOffer('gum', '알파 오리지날 리필 · 195g 2개', 'https://link.coupang.com/a/jB2RFoEvOS'),
    defaultOffer('water', '500ml 20개', 'https://link.coupang.com/a/jB3bqk5bVc'),
    defaultOffer('tea', '보리차 · 500ml 12개', 'https://link.coupang.com/a/jB2SLQauJ2'),
    defaultOffer('sports', '물에 타는 분말 · 65.6g 10개', 'https://link.coupang.com/a/jB2S4MpemG'),
    defaultOffer('bottle', '비스프리 · 500ml 4개', 'https://link.coupang.com/a/jB2TlTYX2i'),
    defaultOffer('tumbler', '듀얼플로우 · 블랙 630ml', 'https://link.coupang.com/a/jB2TF402yy'),
    defaultOffer('thermos', '트럼펫 · 클래식 네이비 500ml', 'https://link.coupang.com/a/jB2TZxFQuO'),
    defaultOffer('coffee', '마일드 로스트 · 30개입', 'https://link.coupang.com/a/jB2UgSOwVh'),
    defaultOffer('pillow', '멜로우 목베개와 휴대용 파우치', 'https://link.coupang.com/a/jB2UGvqOLA'),
    defaultOffer('plug', '끈 없는 1100 기본형 · 10쌍', 'https://link.coupang.com/a/jB2UYoPOgu'),
    defaultOffer('buds', '샤오미 블루투스 이어폰 · 핑크', 'https://link.coupang.com/a/jB2VgER9Ns'),
    defaultOffer('cable', 'USB-C to C 60W · 1m 2개', 'https://link.coupang.com/a/jB2Vy3JO20'),
    defaultOffer('pouch', '이어폰·케이블 정리용 · 블랙', 'https://link.coupang.com/a/jB2VQFweYu'),
    defaultOffer('card', '릴홀더형 사원증 케이스 · 블랙', 'https://link.coupang.com/a/jB2V8Un9bw'),
    defaultOffer('bag', '접어서 보관하는 보조 가방', 'https://link.coupang.com/a/jB2Wqsjs5s'),
    defaultOffer('umbrella', '양산 겸용 · 커버 포함', 'https://link.coupang.com/a/jB2WI2G5G8'),
    defaultOffer('insole', '블랙 · 2개', 'https://link.coupang.com/a/jB2W1KLDu8'),
    defaultOffer('lace', '원터치 잠금 신발끈', 'https://link.coupang.com/a/jB2Xkpmrng'),
    defaultOffer('shoesack', '신발을 따로 담는 여행용 파우치', 'https://link.coupang.com/a/jB2XCwLCxg'),
    defaultOffer('deodorizer', '리프레쉬 · 100ml 2개', 'https://link.coupang.com/a/jB2XWcXkqG'),
    defaultOffer('laundry', '방수·방습 주머니 10개', 'https://link.coupang.com/a/jB3bIGFCXQ'),
    defaultOffer('towel', '슬림형 · 핑크 2개', 'https://link.coupang.com/a/jB2ZjXHcEm'),
    defaultOffer('locker', '롱고리형 4단 · 실버 1개', 'https://link.coupang.com/a/jB2ZBwG7Ai'),
    defaultOffer('warmer', '겨울용 플리스 목토시', 'https://link.coupang.com/a/jB2ZURKyu4'),
    defaultOffer('glove', '미끄럼 방지 니트 장갑', 'https://link.coupang.com/a/jB20hyj7F6'),
    defaultOffer('earmuff', '추운 날 귀를 덮는 방한용 귀마개', 'https://link.coupang.com/a/jB20zsFKQ8'),
    defaultOffer('fan', '무선 핸디팬 T08 · 화이트', 'https://link.coupang.com/a/jB20Rv5RzE'),
    defaultOffer('sleeves', '자외선 차단 팔토시 · 블랙', 'https://link.coupang.com/a/jB209zkdr2'),
    defaultOffer('coolbag', '보온·보냉 가방 · 그레이', 'https://link.coupang.com/a/jB21rCSdga'),
    defaultOffer('wipe', '페퍼민트 · 10개입 10팩', 'https://link.coupang.com/a/jB21KrbVVA'),
    defaultOffer('tissue', '카카오프렌즈 포켓로션티슈 · 10매씩', 'https://link.coupang.com/a/jB211Nm6j6'),
    defaultOffer('cream', '인텐시브 · 30ml 5개', 'https://link.coupang.com/a/jB22i9Pbd6'),
    defaultOffer('lip', '무향 · 4g 3개', 'https://link.coupang.com/a/jB22CiOvwz'),
    defaultOffer('dental', '마이 포켓 칫솔과 치약 20g', 'https://link.coupang.com/a/jB22V2I2Uu'),
    defaultOffer('mouth', '오리지널 휴대용 가글 · 10ml 50개', 'https://link.coupang.com/a/jB23eq6Fzg'),
    defaultOffer('mirror', '휴대용 탁상 거울 중형 · 딥레드', 'https://link.coupang.com/a/jB23wNdb0m'),
    defaultOffer('comb', '쏙클린 헤어 브러시 · 브라운', 'https://link.coupang.com/a/jB23OEnKrA'),
    defaultOffer('twist', '미니 사이즈 · 1kg 약 150개입', 'https://link.coupang.com/a/jDBYBGnrwW'),
    defaultOffer('crunky', '171g 1개', 'https://link.coupang.com/a/jDB0rZkt3I'),
    defaultOffer('quail', '15g 20입', 'https://link.coupang.com/a/jDB0CZKdyu'),
    defaultOffer('yakgwa', '1kg 1개', 'https://link.coupang.com/a/jDB0MhVSNM'),
    defaultOffer('loacker', '믹스 1개', 'https://link.coupang.com/a/jDB0VSBwiW'),
    defaultOffer('ohyes', '192g 2개', 'https://link.coupang.com/a/jDB053ZfSm'),
    defaultOffer('melon', '500g 50개입', 'https://link.coupang.com/a/jDB1fwvGg0'),
    defaultOffer('donut', '18g 20개', 'https://link.coupang.com/a/jDB1tnR6YK'),
    defaultOffer('manju', '350g 1개', 'https://link.coupang.com/a/jDB1FpPWOi'),
    defaultOffer('castella', '1kg 1박스', 'https://link.coupang.com/a/jDB1PAHAZg'),
    defaultOffer('gummy', '구미 캔디 · 200g 1개', 'https://link.coupang.com/a/jDB12rLeeq'),
    defaultOffer('rings', '700g 1개', 'https://link.coupang.com/a/jDB2cIPHhY'),
    defaultOffer('hotbreak', '쫀득쿠키바 · 352g 31개입', 'https://link.coupang.com/a/jDB2mHI48y'),
    defaultOffer('waffle', '개별 포장 · 50개입', 'https://link.coupang.com/a/jDB2vDwtUq'),
    defaultOffer('sand', '두 가지 맛 · 50개입', 'https://link.coupang.com/a/jDB2EBXqwe'),
    defaultOffer('wafer', '168g 1개', 'https://link.coupang.com/a/jDB2PFjKuq'),
    defaultOffer('tofu', '60g 18개', 'https://link.coupang.com/a/jDB61wexae'),
    defaultOffer('k236', '베이지 · 기본 선택 265mm · KCs 17-AV4CR-0141', 'https://link.coupang.com/a/jDB45gP9NI'),
    defaultOffer('k214', '브라운 · 가죽제 · KCs 17-AV4CR-0140', 'https://link.coupang.com/a/jDB5mBErpA'),
    defaultOffer('k211', '네이비 · 벨크로 · KCs 17-AV4CR-0139', 'https://link.coupang.com/a/jDB5AZm8WG'),
    // Keep the unclassified legacy link private until the operator verifies it.
    {
      id: 'extra',
      enabled: false,
      title: '자유 품목',
      description: '근무 전에 필요한 물건을 챙겨 보세요',
      url: 'https://link.coupang.com/a/dSL5YVNH64',
    },
  ],
};

export function json(body: unknown, status = 200) {
  return Response.json(body, { status, headers: { 'Cache-Control': 'private, no-store' } });
}

export class InvalidInput extends Error {}

export function failure(error: unknown) {
  if (error instanceof InvalidInput) return json({ message: error.message }, 400);
  return json({ message: '통계 저장소에 연결할 수 없습니다. Cloudflare D1 연결을 확인하세요.' }, 503);
}

function record(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

export async function readBody(request: Request, limit: number) {
  const invalid = new InvalidInput('잘못된 요청입니다.');
  if (
    request.headers.get('content-type')?.split(';')[0].trim().toLowerCase() !== 'application/json' ||
    !request.body ||
    Number(request.headers.get('content-length')) > limit
  )
    throw invalid;
  const reader = request.body.getReader();
  const bytes = new Uint8Array(limit);
  let size = 0;
  for (;;) {
    const chunk = await reader.read();
    if (chunk.done) break;
    if (size + chunk.value.length > limit) {
      await reader.cancel();
      throw invalid;
    }
    bytes.set(chunk.value, size);
    size += chunk.value.length;
  }
  try {
    const value: unknown = JSON.parse(new TextDecoder().decode(bytes.subarray(0, size)));
    if (record(value)) return value;
  } catch {
    /* Invalid JSON is a client error. */
  }
  throw invalid;
}

function centerExists(code: string) {
  return Boolean(code && process.env.SHUTTLE_CENTER_CODES?.split(',').includes(code));
}

// A free-form value (even a plausible route label) must never become a dimension.
let routeNames: Record<string, Record<string, string[]>> | undefined;
function publicRoute(key: string) {
  try {
    const parts = JSON.parse(key);
    if (!Array.isArray(parts) || parts.length !== 3 || !parts.every(p => typeof p === 'string' && p)
      || JSON.stringify(parts) !== key) return false;
    const [center, shift, name] = parts;
    if (!centerExists(center)) return false;
    const catalog = routeNames ??= JSON.parse(process.env.SHUTTLE_ROUTE_NAMES || '{}') as Record<string, Record<string, string[]>>;
    const shifts = catalog[center];
    if (!shifts || !Object.hasOwn(catalog, center)) return false;
    return shift === 'all'
      ? Object.values(shifts).some(names => names.includes(name))
      : Object.hasOwn(shifts, shift) && shifts[shift].includes(name);
  } catch {
    return false;
  }
}

export function parseEvent(body: Record<string, unknown>) {
  const { kind, key = '' } = body;
  if (
    typeof kind === 'string' &&
    typeof key === 'string' &&
    Object.keys(body).every((k) => k === 'kind' || k === 'key')
  ) {
    switch (kind) {
      case 'routeRank':
        if (publicRoute(key)) return { kind, key };
        break;
      case 'campaign':
        if (readCampaign(key)) return { kind, key };
        break;
      case 'mapHealth':
        if (isMapStatus(key)) return { kind, key };
        break;
      case 'search':
        if (/^(center|route|boarding|stop):(hit|miss|started|retried|recovered|error)$/.test(key)) return { kind, key };
        break;
      case 'behavior':
        if ([...Object.keys(conversions), ...Object.values(conversions)].includes(key)) return { kind, key };
        break;
      case 'traffic':
        if (readTrafficKey(key)) return { kind, key };
        break;
      case 'view':
        if (['first', 'return', 'session', 'page'].includes(key)) return { kind, key };
        break;
      case 'survey':
        if (Object.hasOwn(surveyOptions, key)) return { kind, key };
        break;
      case 'coupon':
      case 'center':
        if (centerExists(key)) return { kind, key };
        break;
      case 'start':
      case 'compare':
      case 'catalogOpen':
        if (key === '') return { kind, key };
        break;
      case 'firstClick':
        if (readOfferKey(key)?.placement) return { kind, key };
        break;
      case 'impression':
      case 'click':
        if (readOfferKey(key)) return { kind, key };
        break;
      case 'ad':
        if (['requested', 'filled', 'unfilled', 'error'].includes(key)) return { kind, key };
        break;
    }
  }
  throw new InvalidInput('지원하지 않는 집계 항목입니다.');
}

function cleanText(value: unknown, limit: number) {
  if (typeof value !== 'string' || !value.trim() || value.length > limit || /[\u0000-\u001f]/.test(value)) {
    throw new InvalidInput('상품 이름과 설명의 길이를 확인해 주세요.');
  }
  return value.trim();
}

function parseSponsor(raw: unknown): Sponsor {
  const invalid = new InvalidInput('협찬 센터, 매장명, 혜택, 쿠폰 코드와 기간을 확인하세요.');
  if (
    !record(raw) ||
    typeof raw.enabled !== 'boolean' ||
    typeof raw.center !== 'string' ||
    typeof raw.from !== 'string' ||
    typeof raw.to !== 'string'
  )
    throw invalid;
  const { enabled, center, from, to } = raw;
  if (
    ((enabled || center) && !centerExists(center)) ||
    ((enabled || from) && !calendarDay(from)) ||
    ((enabled || to) && !calendarDay(to)) ||
    (from && to && from > to)
  )
    throw invalid;
  function field(value: unknown, max: number) {
    if (!enabled && value === '') return '';
    if (typeof value !== 'string' || !value.trim() || value.length > max || /[\u0000-\u001f]/.test(value))
      throw invalid;
    return value.trim();
  }
  const code = field(raw.code, 24);
  if (code && !/^[가-힣A-Za-z0-9 _-]+$/.test(code))
    throw new InvalidInput('쿠폰 코드에는 한글, 영문, 숫자, 공백, - 또는 _를 입력하세요.');
  return { enabled, center, from, to, code, name: field(raw.name, 32), detail: field(raw.detail, 100) };
}

function parseSettings(raw: unknown): Settings {
  if (
    !record(raw) ||
    typeof raw.enabled !== 'boolean' ||
    typeof raw.adsense !== 'boolean' ||
    typeof raw.approval !== 'string' ||
    !Object.hasOwn(approvals, raw.approval) ||
    typeof raw.slot !== 'string' ||
    !Array.isArray(raw.offers) ||
    raw.offers.length !== Object.keys(products).length
  ) {
    throw new InvalidInput('광고 설정을 확인해 주세요.');
  }
  if ((raw.slot && !/^\d{10}$/.test(raw.slot)) || (raw.adsense && (raw.approval !== 'ready' || !raw.slot))) {
    throw new InvalidInput('사이트 승인 후 광고 단위 ID 10자리를 입력해 주세요.');
  }
  const ids = new Set<string>();
  const offers = raw.offers.map((item): Offer => {
    if (
      !record(item) ||
      typeof item.id !== 'string' ||
      !Object.hasOwn(products, item.id) ||
      ids.has(item.id) ||
      typeof item.enabled !== 'boolean' ||
      typeof item.url !== 'string'
    ) {
      throw new InvalidInput('품목이 올바르지 않습니다.');
    }
    ids.add(item.id);
    const url = item.url.trim();
    if ((item.enabled || url) && !/^https:\/\/link\.coupang\.com\/a\/[a-zA-Z0-9_-]{1,120}$/.test(url)) {
      throw new InvalidInput('쿠팡 파트너스에서 만든 https://link.coupang.com/a/ 형식의 짧은 링크를 입력하세요.');
    }
    return {
      id: item.id as ProductId,
      enabled: item.enabled,
      url,
      title: cleanText(item.title, 24),
      description: cleanText(item.description, 56),
    };
  });
  if (raw.enabled && !offers.some((item) => item.enabled))
    throw new InvalidInput('한 품목 이상 켜거나 추천 영역을 꺼 주세요.');
  if (offers.filter((item) => item.enabled).length > maxOffers)
    throw new InvalidInput(`최대 ${maxOffers}개까지 표시할 수 있습니다. 다른 상품을 끄고 다시 저장하세요.`);
  if (typeof raw.survey !== 'boolean') throw new InvalidInput('설문 설정을 확인하세요.');
  return {
    enabled: raw.enabled,
    approval: raw.approval as Settings['approval'],
    adsense: raw.adsense,
    slot: raw.slot,
    offers,
    sponsor: parseSponsor(raw.sponsor),
    survey: raw.survey,
  };
}

function calendarDay(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    /^20\d\d-\d\d-\d\d$/.test(value) &&
    Number.isFinite(Date.parse(value)) &&
    addDays(value, 0) === value
  );
}

function validDay(value: unknown): value is string {
  return calendarDay(value) && value <= kstDay();
}

function parseIncome(raw: unknown): Income {
  if (!record(raw) || !validDay(raw.date)) throw new InvalidInput('오늘까지의 유효한 날짜를 선택해 주세요.');
  function amount(value: unknown) {
    if (value === null) return null;
    if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0 || value > 9999999999) {
      throw new InvalidInput('실적은 0 이상의 정수로 입력해 주세요.');
    }
    return value;
  }
  return {
    date: raw.date,
    orders: amount(raw.orders),
    clicks: amount(raw.clicks),
    partners: amount(raw.partners),
    adsense: amount(raw.adsense),
    sponsorship: amount(raw.sponsorship ?? null),
    redemptions: amount(raw.redemptions ?? null),
  };
}

// Reuse only the schema initialization flag. D1 bindings are request-scoped.
let initialized = false;
async function database() {
  const env = getRequestContext().env as Bindings;
  const db = env.INSIGHTS_DB ?? env.SKIP_DB;
  if (!db) throw new Error('D1 unavailable');
  if (!initialized) {
    await db.batch([
      db.prepare(
        'CREATE TABLE IF NOT EXISTS shuttle_daily (day TEXT NOT NULL, kind TEXT NOT NULL, dimension TEXT NOT NULL, count INTEGER NOT NULL, PRIMARY KEY(day,kind,dimension))',
      ),
      db.prepare(
        'CREATE TABLE IF NOT EXISTS shuttle_reports (id TEXT PRIMARY KEY, revision INTEGER NOT NULL, value TEXT NOT NULL, updated TEXT NOT NULL)',
      ),
      db.prepare(
        'CREATE TABLE IF NOT EXISTS shuttle_pulse (slot INTEGER PRIMARY KEY, minute INTEGER NOT NULL, sessions INTEGER NOT NULL, views INTEGER NOT NULL, routes INTEGER NOT NULL)',
      ),
    ]);
    initialized = true;
  }
  return db;
}

export async function countEvent(event: ReturnType<typeof parseEvent>, headers: Headers, host: string) {
  // Tabs open before the new consent notice only participate in the original daily counts.
  const expanded = headers.get('x-shuttle-stats') === 'usage';
  if (!expanded && ['behavior', 'search', 'routeRank', 'mapHealth', 'campaign'].includes(event.kind)) {
    throw new InvalidInput('확장 통계 동의가 필요합니다.');
  }
  const db = await database();
  const time = Date.now();
  const day = kstDay(time);
  if (event.kind === 'coupon' || event.kind === 'survey') {
    const { settings } = await readSettings(db);
    if (
      event.kind === 'survey'
        ? !settings.survey
        : !activeSponsor(settings.sponsor, day) || settings.sponsor.center !== event.key
    ) {
      throw new InvalidInput('현재 진행 중인 혜택이나 설문이 없습니다.');
    }
  }
  const increment = (kind: string, key: string) => db
    .prepare(
      'INSERT INTO shuttle_daily(day,kind,dimension,count) VALUES(?,?,?,1) ON CONFLICT(day,kind,dimension) DO UPDATE SET count=count+1',
    )
    .bind(day, kind, key);
  const dimension = event.kind === 'mapHealth' ? mapSite(host, SITE_HOST) + ':' + event.key : event.key;
  const writes = [increment(event.kind, dimension)];
  const view = expanded && event.kind === 'view';
  const session = view && event.key !== 'page';
  const traffic = expanded && event.kind === 'traffic' && readTrafficKey(event.key);
  const route = !!traffic && traffic.action === 'route';
  if (session) writes.push(increment('entryHour', hourlyKey(time, deviceGroup(headers))));
  if (route && traffic.first) writes.push(increment('behavior', 'viewed'));
  if (event.kind === 'behavior') {
    const original = Object.entries(conversions).find(([, converted]) => converted === event.key);
    if (original) writes.push(increment('behavior', original[0]));
  }
  if (view || route) {
    // Five rotating counters, never individual event timestamps. Late writes cannot roll a slot back.
    const minute = Math.floor(time / 60000);
    writes.push(db.prepare(`INSERT INTO shuttle_pulse(slot, minute, sessions, views, routes) VALUES(?,?,?,?,?)
      ON CONFLICT(slot) DO UPDATE SET minute=excluded.minute,
        sessions=excluded.sessions + CASE WHEN minute=excluded.minute THEN sessions ELSE 0 END,
        views=excluded.views + CASE WHEN minute=excluded.minute THEN views ELSE 0 END,
        routes=excluded.routes + CASE WHEN minute=excluded.minute THEN routes ELSE 0 END
      WHERE minute<=excluded.minute`).bind(minute % 5, minute, Number(session), Number(view), Number(route)));
  }
  if (writes.length === 1) await writes[0].run();
  else await db.batch(writes);
}

export async function getLiveVisits(): Promise<LiveVisitReport> {
  const db = await database();
  const asOf = Date.now();
  const minute = Math.floor(asOf / 60000);
  const today = kstDay(asOf);
  const lastWeek = addDays(today, -7);
  const [pulse, days, maps] = await Promise.all([
    db.prepare('SELECT minute, sessions, views, routes FROM shuttle_pulse WHERE minute BETWEEN ? AND ?')
      .bind(minute - 4, minute).all<ActivityMinute>(),
    db.prepare("SELECT day,kind,dimension AS key,count FROM shuttle_daily WHERE day IN (?,?) AND kind IN ('view','entryHour')")
      .bind(today, lastWeek).all<MetricRow>(),
    db.prepare("SELECT day,kind,dimension AS key,count FROM shuttle_daily WHERE day BETWEEN ? AND ? AND kind='mapHealth'")
      .bind(lastWeek, today).all<MetricRow>(),
  ]);
  const summary = (day: string) => {
    const rows = days.results.filter(row => row.day === day);
    const { sessions, views, visitors } = summarize(rows, []);
    return { day, sessions, views, visitors, completedHours: completedSessions(rows, sessions, asOf) };
  };
  return { asOf, mapWarnings: mapWarnings(maps.results, today), minutes: minuteWindow(pulse.results, asOf), today: summary(today), lastWeek: summary(lastWeek) };
}

type DocumentRow = { id: string; revision: number; value: string; updated: string };

async function readSettings(db: Database) {
  const {
    results: [row],
  } = await db.prepare("SELECT * FROM shuttle_reports WHERE id='settings'").all<DocumentRow>();
  const stored = row ? JSON.parse(row.value) : null;
  // Only expand complete earlier catalogs. Never replace saved entries or enable the spare.
  const previous: Offer[] = stored?.offers;
  if (Array.isArray(previous) && (previous.length === 7 || previous.length === 51)) {
    const ids = new Set(previous.map((o) => o.id));
    const original = defaults.offers.slice(0, previous.length - 1);
    if (ids.has('extra') && original.every((o) => ids.has(o.id))) {
      let room = maxOffers - previous.filter((o) => o.enabled).length;
      for (const item of defaults.offers) {
        if (ids.has(item.id)) continue;
        const enabled = item.enabled && room > 0;
        if (enabled) room -= 1;
        previous.push({ ...item, enabled });
      }
    }
  }
  // A center can disappear on a timetable refresh. Disable its coupon without losing other settings.
  if (stored?.sponsor?.center && !centerExists(stored.sponsor.center)) {
    stored.sponsor = { ...stored.sponsor, center: '', enabled: false };
  }
  return {
    settings: row ? parseSettings({ sponsor: defaults.sponsor, survey: false, ...stored }) : defaults,
    revision: row?.revision ?? 0,
    updated: row?.updated ?? null,
  };
}

export async function publicOffers() {
  let settings: Settings;
  try {
    settings = (await readSettings(await database())).settings;
  } catch {
    if (process.env.NODE_ENV === 'development') {
      // Next's standalone dev server has no D1 binding. Allow a local design preview only.
      return { offers: defaults.offers.filter((item) => item.enabled), slot: '' };
    }
    // Never re-enable an ad an operator may have disabled during a storage outage.
    return { offers: [], slot: '' };
  }
  return {
    offers: settings.enabled ? settings.offers.filter((o) => o.enabled) : [],
    ...(activeSponsor(settings.sponsor) ? { sponsor: settings.sponsor } : {}),
    ...(settings.survey ? { survey: true } : {}),
    slot: settings.adsense && settings.approval === 'ready' ? settings.slot : '',
  };
}

export async function getReport(url: URL): Promise<Report> {
  const to = url.searchParams.get('to') ?? kstDay();
  const days = Number(url.searchParams.get('days') ?? 14);
  if (!validDay(to) || !Number.isInteger(days) || days < 1 || days > 93) {
    throw new InvalidInput('조회 기간은 오늘까지 최대 93일입니다.');
  }
  const from = addDays(to, 1 - days);
  const previousFrom = addDays(from, -days);
  const db = await database();
  const [config, counts, entries, routes] = await Promise.all([
    readSettings(db),
    db
      .prepare(`SELECT day,kind,dimension AS key,count FROM shuttle_daily WHERE day BETWEEN ? AND ?
        AND kind!='routeRank' AND (day>=? OR kind NOT IN ('entryHour','search','behavior','mapHealth','campaign')) ORDER BY day`)
      .bind(previousFrom, to, from)
      .all<MetricRow>(),
    db
      .prepare('SELECT * FROM shuttle_reports WHERE id BETWEEN ? AND ? ORDER BY id DESC')
      .bind(previousFrom, to)
      .all<DocumentRow>(),
    // The rankings are period totals. Avoid returning thousands of daily rows per route.
    db.prepare(`SELECT ? AS day, 'routeRank' AS kind, dimension AS key, SUM(count) AS count
          FROM shuttle_daily WHERE day BETWEEN ? AND ? AND kind='routeRank' GROUP BY dimension`)
      .bind(from, from, to).all<MetricRow>(),
  ]);
  const income = entries.results.map((row) => ({ ...parseIncome(JSON.parse(row.value)), revision: row.revision }));
  return {
    ...config,
    from,
    to,
    rows: counts.results.filter((row) => row.day >= from).concat(routes.results),
    income: income.filter((item) => item.date >= from),
    previous: {
      from: previousFrom,
      to: addDays(from, -1),
      stats: periodSummary(
        counts.results.filter((row) => row.day < from),
        income.filter((item) => item.date < from),
      ),
    },
  };
}

export async function saveReport(body: Record<string, unknown>) {
  const { revision } = body;
  if (
    typeof revision !== 'number' ||
    !Number.isSafeInteger(revision) ||
    revision < 0 ||
    'settings' in body === 'income' in body
  )
    throw new InvalidInput('저장 요청이 올바르지 않습니다.');
  const value = 'settings' in body ? parseSettings(body.settings) : parseIncome(body.income);
  const id = 'date' in value ? value.date : 'settings';
  const db = await database();
  const updated = new Date().toISOString();
  const jsonValue = JSON.stringify(value);
  const statement =
    revision === 0
      ? db
          .prepare(
            'INSERT INTO shuttle_reports(id,revision,value,updated) VALUES(?,1,?,?) ON CONFLICT(id) DO NOTHING RETURNING revision',
          )
          .bind(id, jsonValue, updated)
      : db
          .prepare(
            'UPDATE shuttle_reports SET value=?,updated=?,revision=revision+1 WHERE id=? AND revision=? RETURNING revision',
          )
          .bind(jsonValue, updated, id, revision);
  const {
    results: [row],
  } = await statement.all<{ revision: number }>();
  if (!row) return json({ message: '다른 화면에서 먼저 저장했습니다. 입력값을 확인하고 새로고침해 주세요.' }, 409);
  return json({ revision: row.revision, updated, value });
}
