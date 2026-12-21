// Entries are newest first. An opaque entry ID avoids depending on the
// passenger's clock or dropping two edits published in the same minute.
export function changesForRoute(entries, center, shift, route, seenId) {
  const index = seenId ? entries.findIndex(entry => entry.id === seenId) : -1;
  const rows = [];
  for (const entry of index < 0 ? entries : entries.slice(0, index)) {
    for (const kind of ['boardingChanges', 'timeChanges']) {
      if (!Array.isArray(entry[kind])) continue;
      for (const row of entry[kind]) {
        if (row?.fc !== center || (shift && row.shift !== shift) || row.route !== route ||
            typeof row.previous !== 'string' || typeof row.current !== 'string') continue;
        const boarding = kind === 'boardingChanges';
        const label = boarding ? row.time : row.name;
        if (typeof label !== 'string') continue;
        rows.push({ entryId: entry.id, boarding, label, previous: row.previous, current: row.current, timestamp: entry.timestamp });
      }
    }
  }
  return { known: index >= 0, rows };
}
