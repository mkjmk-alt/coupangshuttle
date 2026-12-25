/** @typedef {{ latitude: number, longitude: number }} Point */
/** @typedef {{ Time?: unknown, route?: unknown, 'Route Name'?: unknown, Name?: unknown, Latitude?: unknown, Longitude?: unknown }} SourceStop */

/** @param {Point} a @param {Point} b */
export function distanceKm(a, b) {
  const rad = Math.PI / 180;
  const value = Math.sin((b.latitude - a.latitude) * rad / 2) ** 2
    + Math.cos(a.latitude * rad) * Math.cos(b.latitude * rad)
    * Math.sin((b.longitude - a.longitude) * rad / 2) ** 2;
  return 6371 * 2 * Math.atan2(Math.sqrt(value), Math.sqrt(1 - value));
}

/** @param {SourceStop} stop */
function point(stop) {
  const latitude = Number(stop.Latitude);
  const longitude = Number(stop.Longitude);
  return latitude >= 33 && latitude <= 39 && longitude >= 124 && longitude <= 132
    ? { latitude, longitude } : null;
}

/** @param {SourceStop} stop */
function minutes(stop) {
  const match = /^([01]?\d|2[0-3]):([0-5]\d)$/.exec(String(stop.Time ?? '').trim());
  return match ? Number(match[1]) * 60 + Number(match[2]) : null;
}

// Some return-only feeds repeat midnight or list stop order as 00:01, 00:02...
// Require the entire sequence. A single midnight departure can be legitimate.
/**
 * @param {string} shift
 * @param {SourceStop[]} stops
 * @param {string} [route]
 * @returns {'all-midnight' | 'minute-sequence' | 'distant-sequence' | null}
 */
export function returnTimeIssue(shift, stops, route = '') {
  if (stops.length < 2) return null;
  const name = route || stops[0].route || stops[0]['Route Name'] || '';
  const returnOnly = /퇴근\s*(?:편도|만\s*운행)/;
  if (!returnOnly.test(shift) && !returnOnly.test(String(name))) return null;
  const start = minutes(stops[0]);
  if (start === null) return null;
  if (!start && stops.every(stop => minutes(stop) === 0)) return 'all-midnight';
  if (stops.length < 4) return null;
  if (!stops.every((stop, index) => minutes(stop) === (start + index) % 1440)) return null;
  if (start <= 1 && start + stops.length <= 60) return 'minute-sequence';
  // On planned routes even a shorter one-minute leg can imply over 100 km/h.
  // Do not treat the first time on those routes as a confirmed departure.
  if (!String(stops[0].Name || '').includes('센터')) return null;
  const planned = /운행\s*예정/.test(shift) || /운행\s*예정/.test(String(name));
  let previous = point(stops[0]);
  for (let index = 1; index < stops.length; index++) {
    const current = point(stops[index]);
    if (previous && current) {
      const km = distanceKm(previous, current);
      if (planned && km * 60 > 100) return 'minute-sequence';
      if (km >= 20) return 'distant-sequence';
    }
    previous = current;
  }
  return null;
}

// Keep the original times in details, and never mutate the editor or offline feed.
/**
 * @template {{ Time: string, Remarks?: string, Info?: string }} T
 * @param {string} shift
 * @param {T[]} stops
 * @param {string} [route]
 * @returns {(T & { timeNeedsCheck?: boolean, sourceDeparture?: string })[]}
 */
export function passengerStops(shift, stops, route = '') {
  const issue = returnTimeIssue(shift, stops, route);
  if (!issue) return stops;
  const reason = issue === 'all-midnight' ? '모든 정류장에 같은 시각 표기' : '1분 간격 표기';
  return stops.map((stop, index) => {
    // These diagnostics were derived from placeholder times. Retain the map
    // caution and any independent boarding instructions in the passenger copy.
    const source = stop.Remarks || stop.Info || '';
    const boarding = source.replace(/(?:^|, )(?:현실 불가능한 속도 \(시속 \d+km\/h 예상\)|동일 시간대 위치 차이 \([\d.]+km\))(?=, |$)/g, '').replace(/^, /, '');
    const note = source !== boarding && !boarding.includes('참고 위치')
      ? [boarding, '참고 위치 · 하차 지점은 센터 공지를 확인해 주세요.'].filter(Boolean).join(' ')
      : boarding;
    const departure = issue === 'distant-sequence' && index === 0;
    const original = departure ? `센터 출발 원문 ${stop.Time}` : `원문 시각 ${stop.Time} (${reason})`;
    const reminder = note.includes('시각') && note.includes('센터 공지')
      ? '' : '퇴근 시각은 센터 공지를 확인해 주세요.';
    return {
      ...stop,
      Time: '',
      timeNeedsCheck: true,
      ...(departure && { sourceDeparture: stop.Time }),
      Remarks: [note, reminder, original].filter(Boolean).join(' '),
    };
  });
}

/** On a return run the source may call the first center an arrival. Only adjust the passenger label. */
export function passengerStopName(stop) {
  if (!stop.sourceDeparture) return stop.Name;
  return String(stop.Name || '').replace(/^도착\s*[:：]\s*/, '');
}

/** The departure reference has its own warning next to the time. Keep the raw details intact. */
export function passengerNote(stop) {
  const text = stop.Remarks || stop.Info || '';
  if (!stop.sourceDeparture) return text;
  const suffix = '센터 출발 원문 ' + stop.sourceDeparture;
  return text.endsWith(suffix) ? text.slice(0, -suffix.length).trim() : text;
}
