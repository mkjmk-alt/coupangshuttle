// KST has a fixed UTC+9 offset. Use the same calendar even on overseas devices.
export const KST_OFFSET = 9 * 60;
export const DAY_MINUTES = 24 * 60;

export function koreaMinute(now) {
  return Math.floor(now / 60000) + KST_OFFSET;
}

export function departureMinute(stop) {
  const time = String(stop.Time ?? '').trim();
  const route = (stop.route || stop['Route Name'] || '') + ' ' + (stop.shift || stop.Shift || '');
  const note = String(stop.Remarks || stop.Info || '').trim();
  if (!/^(?:[01]?\d|2[0-3]):[0-5]\d$/.test(time) || stop.timeNeedsCheck || stop.sourceDeparture
    || /퇴근\s*(?:편도|만\s*운행|노선|-센터환승)|추가퇴근|운행\s*예정/.test(route)
    || /^(?:(?:도착|경유)\s*[:：]|쿠팡\s*[^()]*센터$)/.test(String(stop.Name || '').trim())
    || /운행 확인 필요|시각 확인 필요|운행\s*예정/.test(note)) return null;
  const [hour, minute] = time.split(':').map(Number);
  return hour * 60 + minute;
}

export function minutesUntil(stop, now, day) {
  const minutes = departureMinute(stop);
  if (minutes === null || now == null || day == null) return null;
  return day * DAY_MINUTES + minutes - now;
}

export function departureLabel(minutes) {
  if (minutes === null) return '';
  if (minutes < 0) return '예정 시각 지남';
  if (minutes === 0) return '지금 출발 예정';
  const hours = Math.floor(minutes / 60);
  const remainder = minutes % 60;
  return '출발까지 ' + [hours && hours + '시간', remainder && remainder + '분'].filter(Boolean).join(' ');
}
