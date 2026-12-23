// Only run on full stop lists. In shuttle_index.json an empty array means
// "load this route from the center file", even for routes with many stops.
/**
 * @template T
 * @param {T} card
 * @returns {T}
 */
export function publicCenterCard(card) {
  if (!card?.shifts || typeof card.shifts !== 'object' || Array.isArray(card.shifts)) return card;
  const shifts = [];
  for (const [shift, routes] of Object.entries(card.shifts)) {
    const active = Object.entries(routes ?? {}).filter(([, stops]) => Array.isArray(stops) && stops.length);
    if (active.length) shifts.push([shift, Object.fromEntries(active)]);
  }
  return { ...card, shifts: Object.fromEntries(shifts) };
}

// An empty center would invalidate the mobile index. Leave the editor's
// original center, shift and route keys intact for recovery.
/**
 * @template T
 * @param {T} cards
 * @returns {T}
 */
export function publicShuttleData(cards) {
  const entries = [];
  for (const [code, card] of Object.entries(cards)) {
    const center = publicCenterCard(card);
    if (Object.keys(center?.shifts ?? {}).length) entries.push([code, center]);
  }
  return Object.fromEntries(entries);
}
