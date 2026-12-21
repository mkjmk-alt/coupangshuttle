import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const pages = ['/', '/stops', '/guide', '/faq', '/contact', '/operations', '/privacy', '/terms', '/centers', '/updates'];
const appOrigins = ['capacitor://localhost', 'https://localhost'];
const verificationTags = [
  ['google-site-verification', 'NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION'],
  ['naver-site-verification', 'NEXT_PUBLIC_NAVER_SITE_VERIFICATION'],
];

function ensure(ok, message) {
  if (!ok) throw new Error(message);
}

export function siteOrigin(input) {
  const error = '경로·쿼리·인증 정보가 없는 HTTPS 대표 주소를 지정하세요.';
  ensure(typeof input === 'string' && /^https:\/\/[^/\\?#@\s]+\/?$/i.test(input), error);
  const parsed = URL.parse(input);
  ensure(parsed?.hostname && !parsed.username && !parsed.password, error);
  return parsed.origin;
}

function diskPath(path) {
  if (path.startsWith('/data/') || path === '/ads.txt') return 'public' + path;
  const name = path === '/' ? '/index' : path;
  const suffix = path === '/robots.txt' || path === '/sitemap.xml' ? '.body' : '.html';
  return '.next/server/app' + name + suffix;
}

function checkRobots(body, origin) {
  const lines = body.split(/\r?\n/).map((line) => line.split('#')[0].trim());
  const fields = (name) => lines.filter((line) => line.toLowerCase().startsWith(name + ':'))
    .map((line) => line.slice(name.length + 1).trim());
  ensure(fields('user-agent').includes('*') && fields('allow').includes('/') &&
    !fields('disallow').some((path) => path === '/' || path === '/*'), 'robots.txt에서 공개 페이지 수집 허용을 확인하세요.');
  for (const [name, value] of [['host', origin], ['sitemap', origin + '/sitemap.xml']]) {
    const values = fields(name);
    ensure(values.length === 1 && values[0] === value, 'robots.txt의 ' + name + ' 값이 대표 주소와 다릅니다.');
  }
}

function checkSitemap(xml, origin, codes) {
  const entries = [...xml.matchAll(/<loc>\s*([^<]+?)\s*<\/loc>/gi)];
  ensure(/<urlset\b/i.test(xml) && /<\/urlset>/i.test(xml) && entries.length === (xml.match(/<url\b/gi) ?? []).length,
    'sitemap.xml의 URL 목록 형식이 올바르지 않습니다.');
  const paths = new Set();
  for (const [, value] of entries) {
    const url = URL.parse(value);
    ensure(url?.origin === origin && !url.username && !url.password && !url.search && !url.hash,
      'sitemap.xml에 대표 주소와 다른 URL이 있습니다.');
    ensure(!paths.has(url.pathname), 'sitemap.xml에 중복 주소가 있습니다.');
    paths.add(url.pathname);
  }
  for (const path of [...pages, ...codes.map((code) => '/centers/' + code)]) {
    ensure(paths.has(path), 'sitemap.xml에 ' + path + ' 주소가 빠졌습니다.');
  }
  ensure(paths.size === pages.length + codes.length, 'sitemap.xml에 공개 페이지와 센터 목록 이외의 경로가 있습니다.');
  return paths.size;
}

// Inspect the server-rendered head only. Client scripts also contain escaped copies of the metadata.
function checkHead(html, origin, path, publisher) {
  const head = html.match(/<head\b[^>]*>([\s\S]*?)<\/head>/i)?.[1]
    ?.replace(/<!--[\s\S]*?-->|<script\b[^>]*>[\s\S]*?<\/script>/gi, '');
  ensure(head, path + '의 HTML head가 비어 있습니다.');
  const tags = (head.match(/<(?:meta|link)\b[^>]*>/gi) ?? []).map((tag) =>
    Object.fromEntries([...tag.matchAll(/([\w-]+)\s*=\s*(["'])(.*?)\2/g)].map(([, key, , value]) => [key.toLowerCase(), value])));
  const canonical = tags.filter((tag) => tag.rel === 'canonical');
  ensure(canonical.length === 1 && URL.parse(canonical[0].href)?.href === origin + path, path + '의 canonical 주소를 확인하세요.');
  const meta = (name) => tags.filter((tag) => tag.name === name).map((tag) => tag.content ?? '');
  ensure(!meta('robots').some((value) => /\b(noindex|none)\b/i.test(value)), path + '에 noindex가 지정되어 있습니다.');
  const ads = meta('google-adsense-account');
  ensure(ads.length === 1 && /^ca-pub-\d{16}$/.test(ads[0]) && (!publisher || publisher === ads[0]),
    path + '의 Google 광고 게시자 메타 태그를 확인하세요.');
  return { meta, publisher: ads[0] };
}

function parseJson(body, path) {
  try {
    return JSON.parse(body);
  } catch {
    throw new Error(path + ' 응답이 JSON이 아닙니다.');
  }
}

export async function checkDomain({ url, built = false, root = process.cwd(), env = process.env, request = fetch }) {
  const origin = siteOrigin(url);
  const results = [origin + (built ? ' · 로컬 빌드 검사' : ' · 운영 응답 검사')];

  async function read(path, appOrigin) {
    if (built) {
      const file = diskPath(path);
      return readFile(resolve(root, file), 'utf8').catch(() => {
        throw new Error(file + ' 파일을 읽을 수 없습니다. npm run build 실행 여부를 확인하세요.');
      });
    }
    const response = await request(origin + path, {
      redirect: 'manual',
      credentials: 'omit',
      signal: AbortSignal.timeout(15000),
      headers: appOrigin ? { Origin: appOrigin } : {},
    }).catch(() => { throw new Error(path + ' 연결 실패. DNS와 HTTPS, 응답 시간을 확인하세요.'); });
    ensure(response.status === 200, path + ' 응답이 HTTP ' + response.status + '입니다. 대표 주소에서 200을 예상합니다.');
    const type = response.headers.get('content-type')?.split(';')[0].trim().toLowerCase();
    if (appOrigin) {
      ensure(type === 'application/json', path + '의 JSON 응답 형식을 확인하세요.');
      ensure(['*', appOrigin].includes(response.headers.get('access-control-allow-origin')),
        path + '에서 ' + appOrigin + '의 CORS 읽기 권한을 확인하세요.');
    } else if (path === '/robots.txt' || path === '/ads.txt') {
      ensure(type === 'text/plain', path + '의 text/plain 응답을 확인하세요.');
    } else if (path === '/sitemap.xml') {
      ensure(['application/xml', 'text/xml'].includes(type), path + '의 XML 응답을 확인하세요.');
    } else {
      ensure(type === 'text/html', path + '의 HTML 응답을 확인하세요.');
      ensure(!/\b(noindex|none)\b/i.test(response.headers.get('x-robots-tag') ?? ''), path + '의 X-Robots-Tag 헤더를 확인하세요.');
    }
    return response.text();
  }

  const { meta, publisher } = checkHead(await read('/'), origin, '/');
  for (const [name, variable] of verificationTags) {
    const expected = env[variable]?.trim();
    const values = meta(name);
    ensure(values.length <= 1 && values.every((value) => !!value.trim() && !/[<>\s]/.test(value)), name + ' 값 또는 중복 여부를 확인하세요.');
    ensure(!expected || values[0] === expected, name + ' 태그와 ' + variable + ' 설정이 일치하지 않습니다.');
    results.push(name + ' · ' + (expected ? '일치' : values.length ? '태그 있음, 대조값 미지정' : '미설정(선택)'));
  }

  const ads = await read('/ads.txt');
  const matches = ads.split(/\r?\n/).some((line) => {
    const [seller, account, relation] = line.split('#')[0].split(',').map((field) => field.trim());
    return seller === 'google.com' && account === publisher.slice(3) && relation === 'DIRECT';
  });
  ensure(matches, 'ads.txt의 Google DIRECT 게시자 ID가 광고 메타 태그와 다릅니다.');
  results.push('광고 게시자 메타 태그와 ads.txt 일치');
  checkRobots(await read('/robots.txt'), origin);
  results.push('robots.txt의 대표 주소, 사이트맵, 수집 허용 확인');

  async function data(path) {
    const body = await read(path, appOrigins[0]);
    if (!built) await read(path, appOrigins[1]);
    return parseJson(body, path);
  }
  const index = await data('/data/shuttle_index.json');
  const codes = Object.keys(index?.centers ?? {}).sort();
  ensure(codes.length && codes.every((code) => /^[A-Za-z0-9_-]+$/.test(code)),
    '센터 색인의 코드 목록을 확인하세요.');
  const log = await data('/data/shuttle_changelog.json');
  ensure(Array.isArray(log?.entries) && log.entries.every(item => typeof item?.id === 'string' &&
    !!item.id && typeof item.timestamp === 'string' && !!item.timestamp), '노선 변경 이력을 읽을 수 없습니다.');
  results.push('저장 노선 알림용 변경 이력 ' + log.entries.length + '회 확인');
  const boarding = await data('/data/boarding.json');
  ensure(typeof index.version === 'string' && index.version && index.version === boarding?.version,
    '센터 색인과 정류장 검색 자료의 버전이 다릅니다.');
  ensure(Array.isArray(boarding.routes) && boarding.routes.length && Array.isArray(boarding.stops) && boarding.stops.length,
    '정류장 검색 자료가 비어 있습니다.');
  // Check every local file. On the live site sample a center rather than downloading the full timetable.
  const sampled = built ? codes : codes.slice(0, 1);
  for (const code of sampled) {
    const center = await data('/data/centers/' + code + '.json');
    ensure(center?.code === code && center.shifts && typeof center.shifts === 'object', code + ' 센터 자료를 확인하세요.');
  }
  results.push('센터 색인과 정류장 검색 자료 버전 일치 · 센터 JSON ' + sampled.length + '개 확인');
  results.push(built ? 'CORS는 배포 후 운영 응답에서 별도 확인' : '네 종류의 공개 JSON에서 iOS·Android 앱 출처 CORS 확인');

  const count = checkSitemap(await read('/sitemap.xml'), origin, codes);
  results.push('사이트맵 URL ' + count + '개 모두 대표 주소와 일치');
  const routes = [...pages.slice(1), ...sampled.map((code) => '/centers/' + code)];
  for (const path of routes) checkHead(await read(path), origin, path, publisher);
  results.push('HTML ' + (routes.length + 1) + '개 canonical, 색인 허용, 게시자 메타 태그 확인');
  return results;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const built = args[0] === '--built';
  try {
    ensure(args.length === (built ? 2 : 1), '사용법  npm run check:domain -- [--built] https://대표주소');
    const results = await checkDomain({ url: args.at(-1), built });
    console.log(results.join('\n'));
  } catch (error) {
    console.error('도메인 점검 실패 · ' + error.message);
    process.exitCode = 1;
  }
}
