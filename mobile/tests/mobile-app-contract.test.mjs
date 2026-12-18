import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const appSource = (await Promise.all(['App', 'Timetable', 'ShuttleMap', 'RoutePicker'].map(name =>
  readFile(new URL(`../src/${name}.tsx`, import.meta.url), 'utf8')
))).join('\n');

test('mobile app exposes the four planned tabs and route comparison', () => {
  for (const label of ['지도', '정류장', '내 셔틀', '더보기']) {
    assert.match(appSource, new RegExp(label));
  }
  assert.match(appSource, /비교함에 추가/);
  assert.match(appSource, /선택한 노선 비교/);
});

test('mobile app includes offline, nearby, share and stop utility actions', () => {
  assert.match(appSource, /저장 자료/);
  assert.match(appSource, /내 주변 정류장/);
  assert.match(appSource, /주소 복사/);
  assert.match(appSource, /지도 열기/);
  assert.match(appSource, /공유/);
});

test('the fixed map fits routes automatically without a manual reset control', async () => {
  const map = await readFile(new URL('../src/ShuttleMap.tsx', import.meta.url), 'utf8');
  assert.doesNotMatch(map, /전체 보기|>탑승지<|지도 크게 보기|scrollIntoView|onReset|fitRef/);
  assert.match(map, /fitGroup\(points, 15\)/);
  assert.match(map, /map\.setBounds\(bounds,/);
});

test('the timetable expands independently of the map', () => {
  assert.match(appSource, /aria-controls="map-timetable" aria-expanded=/);
  assert.match(appSource, /id="map-timetable" inert=/);
});

test('all tabs share the same bottom bar and only CSS applies iOS safe areas', async () => {
  const [config, css] = await Promise.all(['capacitor.config.ts', 'src/styles.css'].map(path =>
    readFile(new URL(`../${path}`, import.meta.url), 'utf8')
  ));
  assert.match(config, /contentInset:\s*['"]never['"]/);
  assert.match(css, /\.bottom-nav\s*\{[^}]*height:\s*var\(--bar\)/);
  assert.doesNotMatch(css, /\.map-mode\s+\.bottom-nav|\.map-mode\s*\{[^}]*--bar:/);
});
