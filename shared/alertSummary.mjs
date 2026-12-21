import { changesForRoute } from './routeChanges.mjs';

// Notification cursors are separate from the full history the user can read.
export function unreadChanges(entries, item) {
  if (!item.alertAfter || !entries.length) return [];
  const start = entries.findIndex(e => e.id === item.alertAfter);
  const lastRead = entries.findIndex(e => e.id === item.seenId);
  const unread = lastRead < 0 ? entries : entries.slice(0, lastRead);
  const recent = start < 0
    ? unread.filter(e => item.alertSince && e.timestamp > item.alertSince)
    : unread.slice(0, start);
  return changesForRoute(recent, item.center ?? item.centerCode, item.shift, item.route, null).rows;
}

export function alertSummary(entries, saved, delivered = [], deviceOnly = false) {
  const ids = new Set();
  let routes = 0;
  let boarding = 0;
  let times = 0;
  for (const item of saved) {
    if (!item.alertAfter || (deviceOnly && !item.deviceAlert)) continue;
    const rows = unreadChanges(entries, item).filter(row => !delivered.includes(row.entryId));
    if (rows.length) routes++;
    for (const row of rows) {
      ids.add(row.entryId);
      if (row.boarding) boarding++;
      else times++;
    }
  }
  const text = [times && '시각 ' + times + '건', boarding && '승차 안내 ' + boarding + '건'].filter(Boolean).join(' · ');
  return { routes, ids: [...ids], text, count: times + boarding };
}

export function watchSettings(entry, deviceAlert = false) {
  return entry ? { alertAfter: entry.id, alertSince: entry.timestamp, deviceAlert }
    : { alertAfter: undefined, alertSince: undefined, deviceAlert: undefined };
}
