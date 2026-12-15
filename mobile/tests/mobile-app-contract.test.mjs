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
