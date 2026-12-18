// Some return-only feeds list the order as 00:00, 00:01, ... even for a
// shift labelled 05:00. Only flag a complete sequence. Never edit the feed,
// the offline cache or the timetable that the editor uses for corrections.
/**
 * @template {{ Time: string, Remarks?: string, Info?: string }} T
 * @param {string} shift
 * @param {T[]} stops
 * @returns {(T & { timeNeedsCheck?: boolean })[]}
 */
export function passengerStops(shift, stops) {
  if (stops.length < 4 || !/퇴근\s*(?:편도|만\s*운행)/.test(shift)) return stops;
  if (!/^00:0[01]$/.test(stops[0].Time)) return stops;
  const first = Number(stops[0].Time.slice(3));
  if (!stops.every(({ Time }, i) => Time === '00:' + String(i + first).padStart(2, '0'))) return stops;
  return stops.map(stop => {
    const note = stop.Remarks || stop.Info || '';
    const original = `원문 시각 ${stop.Time} (1분 간격 표기)`;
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
