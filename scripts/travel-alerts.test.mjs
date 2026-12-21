import test from 'node:test';
import assert from 'node:assert/strict';
import { departureLabel, departureMinute, DAY_MINUTES, koreaMinute, minutesUntil } from '../shared/departureTime.mjs';
import { watchSettings, alertSummary, unreadChanges } from '../shared/alertSummary.mjs';

test('today and tomorrow use Korean midnight and minute boundaries', () => {
  const now = koreaMinute(Date.parse('2026-12-18T14:59:59.999Z'));
  const today = Math.floor(now / DAY_MINUTES);
  assert.equal(now % DAY_MINUTES, 1439);
  const midnight = { Time: '00:00' };
  assert.equal(minutesUntil(midnight, now, today), -1439);
  assert.equal(minutesUntil(midnight, now, today + 1), 1);
  assert.equal(departureLabel(minutesUntil(midnight, now + 1, today + 1)), '지금 출발 예정');
  assert.equal(departureLabel(minutesUntil(midnight, now + 2, today + 1)), '예정 시각 지남');
  assert.equal(departureLabel(minutesUntil({ Time: '1:03' }, now, today + 1)), '출발까지 1시간 4분');
  assert.equal(departureLabel(60), '출발까지 1시간');
  assert.equal(departureLabel(9), '출발까지 9분');
});
test('suppress invalid, unchecked, planned, arrival, transfer and return-only rows', () => {
  for (const values of [
    {Time:''}, {Time:'24:00'}, {Time:'09:60'}, {Time:'8:1'}, {timeNeedsCheck:true},
    {sourceDeparture:'05:20'}, {Name:'쿠팡 INC11,15 센터'}, {Name:'도착 : 안성센터'}, {Name:'경유: 광장'},
    {shift:'퇴근편도'}, {route:'야간(퇴근만 운행)'}, {Shift:'추가퇴근'}, {'Route Name':'운행 예정'},
    {Remarks:'운행 확인 필요'}, {Info:'시각 확인 필요'},
  ]) assert.equal(departureMinute({Time:'07:48',...values}), null, JSON.stringify(values));
  assert.equal(departureMinute({Time:'07:48',Name:'군자역'}), 468);
  assert.equal(departureLabel(null), '');
  assert.equal(minutesUntil({Time:'07:48'}, null, null), null);
});

const row = { fc:'ANS4', shift:'주간조', route:'군자', name:'군자역', previous:'07:40', current:'07:41' };
const old = { id:'old', timestamp:'2026-12-20 12:00', timeChanges:[row] };
const start = { id:'start', timestamp:'2026-12-20 13:00', timeChanges:[row] };
const sameMinute = { id:'again', timestamp:start.timestamp, timeChanges:[row,{...row,shift:'야간조'},{...row,fc:'ANS8'},{...row,route:'노원'}] };
const latest = { id:'new', timestamp:'2026-12-21 07:00', boardingChanges:[{...row, time:'07:41',previous:'2번 출구',current:'3번 출구'}] };
const entries = [latest,sameMinute,start,old];
const saved = {center:'ANS4',shift:'주간조',route:'군자', ...watchSettings(start)};
test('enable only from now, acknowledge, disable and turn on again', () => {
  assert.equal(alertSummary([start,old],[saved]).count,0);
  assert.equal(alertSummary(entries,[{...saved,seenId:'old'}]).text, '시각 1건 · 승차 안내 1건');
  assert.equal(alertSummary(entries,[{...saved,seenId:'again'}]).count,1);
  assert.equal(alertSummary(entries,[{...saved,seenId:'new'}]).count,0);
  assert.equal(alertSummary(entries,[{...saved,...watchSettings()}]).count,0);
  assert.equal(alertSummary(entries,[{...saved,...watchSettings(latest)}]).count,0);
});
test('OS delivery deduplicates separately from in-app alerts and only on opt-in', () => {
  assert.equal(alertSummary(entries,[saved],[],true).count,0);
  const native = {centerCode:'ANS4',shift:'',route:'군자',...watchSettings(start,true)};
  const first = alertSummary(entries,[native],[],true);
  assert.deepEqual(first.ids,['new','again']);
  assert.equal(first.count,3);
  assert.equal(alertSummary(entries,[native],first.ids,true).count,0);
  assert.equal(alertSummary(entries,[native]).count,3);
  assert.equal(alertSummary(entries,[saved,{...saved,route:'노원'}]).routes,2);
});
test('trimmed log cursor does not replay changes before opting in', () => {
  const trimmed = [latest,old];
  assert.deepEqual(unreadChanges(trimmed,{...saved,seenId:'old'}).map(x=>x.entryId),['new']);
  assert.equal(unreadChanges(trimmed,{...saved,seenId:'new'}).length,0);
  assert.equal(unreadChanges(trimmed,{...saved,alertSince:''}).length,0);
});
