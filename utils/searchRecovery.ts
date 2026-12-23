export type SearchType = 'center' | 'route' | 'boarding' | 'stop';
export type SearchTarget = { center: string; shift?: string; route?: string };
export type SearchAction =
  | { kind: 'hit' | 'miss' | 'error'; type: SearchType }
  | { kind: 'select'; type: SearchType; target: SearchTarget }
  | { kind: 'open'; target: Required<SearchTarget> };

export type SearchRecovery = {
  origin: SearchType;
  start: number;
  day: string;
  retried: boolean;
  hit?: SearchType;
  target?: SearchTarget;
};

// Only the provider's in-memory ref holds an unfinished sequence. Never put
// typed text, addresses or selection identifiers in storage or event keys.
export function advanceSearch(
  previous: SearchRecovery | null, action: SearchAction, now: number, day: string,
) {
  let pending = previous && previous.day === day && now >= previous.start && now - previous.start < 30 * 60000
    ? previous : null;
  const keys: string[] = [];
  if (action.kind === 'open') {
    const target = pending?.target;
    const opened = action.target;
    if (pending && target) {
      if (opened.center === target.center && (!target.route || target.route === opened.route)
        && (!target.shift || target.shift === opened.shift)) {
        keys.push(pending.origin + ':recovered');
        pending = null;
      } else {
        // Opening another timetable invalidates the selection, even if they come back later.
        pending = { ...pending, target: undefined };
      }
    }
  } else if (action.kind === 'select') {
    if (pending?.hit === action.type) {
      const { center, shift, route } = action.target;
      pending = { ...pending, target: { center, shift, route } };
    }
  } else {
    keys.push(action.type + ':' + action.kind);
    if (action.kind !== 'error') {
      if (pending) {
        if (!pending.retried) keys.push(pending.origin + ':retried');
        pending = { ...pending, retried: true, hit: action.kind === 'hit' ? action.type : undefined, target: undefined };
      } else if (action.kind === 'miss') {
        keys.push(action.type + ':started');
        pending = { origin: action.type, start: now, day, retried: false };
      }
    }
  }
  return { pending, keys };
}
