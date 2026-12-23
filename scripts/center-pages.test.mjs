import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { passengerStops } from '../shared/passengerStops.mjs';
import { publicShuttleData } from '../shared/publicRoutes.mjs';

const root = process.cwd();

function read(relativePath) {
  return fs.readFileSync(path.join(root, relativePath), 'utf8');
}

function exists(relativePath) {
  return fs.existsSync(path.join(root, relativePath));
}

assert.ok(exists('utils/centerDirectory.ts'), '센터 디렉터리 유틸리티가 있어야 합니다.');
assert.ok(exists('app/centers/page.tsx'), '센터 디렉터리 페이지가 있어야 합니다.');
assert.ok(exists('app/centers/[code]/page.tsx'), '센터 상세 페이지가 있어야 합니다.');
assert.ok(exists('app/centers/not-found.tsx'), '센터 404 페이지가 있어야 합니다.');

const directory = read('utils/centerDirectory.ts');
assert.match(directory, /getCenterCodes/);
assert.match(directory, /readCenter/);
assert.match(directory, /getCenterDirectory/);

const directoryPage = read('app/centers/page.tsx');
assert.ok(directoryPage.includes('CenterDirectory'));

const directoryComponent = read('components/CenterDirectory.tsx');
assert.match(directoryComponent, /센터 검색/);
assert.match(directoryComponent, /센터명·코드·지역으로 검색/);
assert.ok(directoryComponent.includes('/centers/'));
assert.ok(directoryComponent.includes('/stops?center='));

const detailPage = read('app/centers/[code]/page.tsx');
assert.match(detailPage, /generateStaticParams/);
assert.match(detailPage, /generateMetadata/);
assert.match(detailPage, /notFound/);
assert.match(detailPage, /summarizeCenter/);
assert.doesNotMatch(detailPage, /\/stops\?center=/);
assert.match(detailPage, /sort\(compareShifts\)/);
assert.match(detailPage, /sort\(compareNames\)/);
assert.match(detailPage, /getLocationWarning\(stop\)/);
assert.doesNotMatch(detailPage, /GuideAd/);
assert.match(detailPage, /passengerStops\(shift/);
assert.match(detailPage, /getTimetableNotice\(stops\)/);

const routes = read('components/CenterShiftRoutes.tsx');
assert.match(routes, /정류장 상세 보기/);
assert.match(routes, /노선명 검색/);
assert.match(routes, /#route-results/);
assert.match(routes, /미확인/);
assert.match(routes, /센터 출발 원문/);
assert.match(routes, /확인 필요/);
assert.match(detailPage, /sourceStartedAt/);
assert.match(routes, /center-location-warning/);
assert.match(routes, /#report/);
assert.match(routes, /getCenterRouteUrl\(code, selected.shift, activeRoute \?\? 'all'\)/);

// Run after next build with npm run test:center-pages -- --built.
// Only inspect main, never serialized React props or script content.
if (process.argv.includes('--built')) {
  const { parseTime, getStopCoordinates } = await import('../utils/dataSummary.ts');
  const { resolveStopGuideFilters, getLocationWarning } = await import('../utils/stopGuideData.ts');
  const centers = publicShuttleData(JSON.parse(read('public/data/shuttle_data.json')));
  const index = JSON.parse(read('public/data/shuttle_index.json')).centers;
  assert.deepEqual(Object.keys(index), Object.keys(centers));
  for (const [code, center] of Object.entries(centers)) {
    const compactShifts = Object.fromEntries(Object.entries(center.shifts).map(([shift, routes]) =>
      [shift, Object.fromEntries(Object.keys(routes).map(route => [route, []]))]));
    assert.deepEqual(index[code].shifts, compactShifts, `${code} 공개 노선 목록 불일치`);
    assert.deepEqual(JSON.parse(read(`public/data/centers/${code}.json`)).shifts, center.shifts);
    const html = read(`.next/server/app/centers/${code}.html`);
    const main = html.match(/<main\b[^>]*>([\s\S]*?)<\/main>/)?.[1] || '';
    assert.ok(main, `${code} 센터 본문 누락`);
    const { activeShift: shift, activeRoute: route } = resolveStopGuideFilters(center, '', '');
    const rows = center.shifts?.[shift]?.[route];
    if (!rows) continue;
    const stops = passengerStops(shift, rows, route);
    const missing = stops[0]?.sourceDeparture ? '확인 필요' : '미확인';
    const expectedTimes = stops.map(({ Time }) =>
      parseTime(Time) === null ? missing : Time.trim().padStart(5, '0'));
    const actualTimes = [...main.matchAll(/<(?:time dateTime="[^"]+"|span class="center-time-missing")>([^<]+)</gi)]
      .map(match => match[1]);
    assert.deepEqual(actualTimes, expectedTimes, `${code} 첫 노선의 시각 또는 순서 불일치`);
    const query = new URLSearchParams({ center: code, shift, route }).toString().replaceAll('&', '&amp;');
    assert.ok(main.includes(`href="/stops?${query}"`), `${code} 정류장 상세 링크 누락`);
    const footer = main.match(/<div class="center-detail-actions">([\s\S]*?)<\/div>/)?.[1] || '';
    assert.ok(footer.includes(`href="/stops?${query}"`), `${code} 하단 정류장 조회의 근무조 또는 노선 불일치`);
    assert.equal((main.match(/class="center-location-warning"/g) ?? []).length,
      stops.filter(getLocationWarning).length, `${code} 하차 위치 경고 표시 오류`);
    const mappable = rows.some(row => getStopCoordinates(row.Latitude, row.Longitude));
    assert.equal(main.includes(`href="/?${query}#route-results"`), mappable, `${code} 지도 링크 오류`);
  }
  console.log(`Checked ${Object.keys(centers).length} statically rendered center pages.`);
}

const stopGuide = read('components/StopGuide.tsx');
assert.match(stopGuide, /URLSearchParams/);
assert.match(stopGuide, /center/);

console.log('Center page checks passed.');
