// Some return-only feeds repeat midnight or list stop order as 00:01, 00:02...
// Require the entire sequence. A single midnight departure can be legitimate.
/**
 * @param {string} shift
 * @param {{ Time?: unknown, route?: unknown, 'Route Name'?: unknown }[]} stops
 * @param {string} [route]
 * @returns {'all-midnight' | 'minute-sequence' | null}
 */
export function returnTimeIssue(shift, stops, route = '') {
  if (stops.length < 2) return null;
  const name = route || stops[0].route || stops[0]['Route Name'] || '';
  const returnOnly = /퇴근\s*(?:편도|만\s*운행)/;
  if (!returnOnly.test(shift) && !returnOnly.test(String(name))) return null;
  const start = stops[0].Time;
  if (start !== '00:00' && start !== '00:01') return null;
  if (stops.every(stop => stop.Time === '00:00')) return 'all-midnight';
  if (stops.length < 4) return null;
  const first = Number(start.slice(3));
  return stops.every(({ Time }, i) => Time === '00:' + String(i + first).padStart(2, '0'))
    ? 'minute-sequence' : null;
}

// Keep the original times in details, and never mutate the editor or offline feed.
/**
 * @template {{ Time: string, Remarks?: string, Info?: string }} T
 * @param {string} shift
 * @param {T[]} stops
 * @param {string} [route]
 * @returns {(T & { timeNeedsCheck?: boolean })[]}
 */
export function passengerStops(shift, stops, route = '') {
  const issue = returnTimeIssue(shift, stops, route);
  if (!issue) return stops;
  const reason = issue === 'all-midnight' ? '모든 정류장에 같은 시각 표기' : '1분 간격 표기';
  return stops.map(stop => {
    const note = stop.Remarks || stop.Info || '';
    const original = `원문 시각 ${stop.Time} (${reason})`;
    const reminder = note.includes('시각') && note.includes('센터 공지')
      ? '' : '퇴근 시각은 센터 공지를 확인해 주세요.';
    return {
      ...stop,
      Time: '',
      timeNeedsCheck: true,
      Remarks: [note, reminder, original].filter(Boolean).join(' '),
    };
  });
}
