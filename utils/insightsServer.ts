import { getRequestContext } from '@cloudflare/next-on-pages';
import {
  activeSponsor,
  addDays,
  approvals,
  kstDay,
  periodSummary,
  products,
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

export function parseEvent(body: Record<string, unknown>) {
  const { kind, key = '' } = body;
  if (
    typeof kind === 'string' &&
    typeof key === 'string' &&
    Object.keys(body).every((k) => k === 'kind' || k === 'key')
  ) {
    switch (kind) {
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
        if (key === '') return { kind, key };
        break;
      case 'impression':
      case 'click':
        if (Object.hasOwn(products, key)) return { kind, key };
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
    ]);
    initialized = true;
  }
  return db;
}

export async function countEvent(event: ReturnType<typeof parseEvent>) {
  const db = await database();
  const day = kstDay();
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
  await db
    .prepare(
      'INSERT INTO shuttle_daily(day,kind,dimension,count) VALUES(?,?,?,1) ON CONFLICT(day,kind,dimension) DO UPDATE SET count=count+1',
    )
    .bind(day, event.kind, event.key)
    .run();
}

type DocumentRow = { id: string; revision: number; value: string; updated: string };

async function readSettings(db: Database) {
  const {
    results: [row],
  } = await db.prepare("SELECT * FROM shuttle_reports WHERE id='settings'").all<DocumentRow>();
  const stored = row ? JSON.parse(row.value) : null;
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
  const [config, counts, entries] = await Promise.all([
    readSettings(db),
    db
      .prepare('SELECT day,kind,dimension AS key,count FROM shuttle_daily WHERE day BETWEEN ? AND ? ORDER BY day')
      .bind(previousFrom, to)
      .all<MetricRow>(),
    db
      .prepare('SELECT * FROM shuttle_reports WHERE id BETWEEN ? AND ? ORDER BY id DESC')
      .bind(previousFrom, to)
      .all<DocumentRow>(),
  ]);
  const income = entries.results.map((row) => ({ ...parseIncome(JSON.parse(row.value)), revision: row.revision }));
  return {
    ...config,
    from,
    to,
    rows: counts.results.filter((row) => row.day >= from),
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
