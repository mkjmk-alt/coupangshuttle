// Older shared URLs can predate a status label or an expanded center list.
// Never replace an exact match, or choose between multiple new alternatives.
/**
 * @param {string[]} routes
 * @param {string | null} requested
 */
export function resolveRouteName(routes, requested) {
  if (!requested || routes.includes(requested)) return requested;
  const patterns = [
    /^(.+)_\(([A-Z]+)(\d+(?:,\d+)*) 단독운행\)$/,
    /^(\s*)([A-Z]+)(\d+(?:,\d+)*) 센터 환승버스_\(운행위치확인불가차량\)$/,
  ];
  const servicePattern = patterns.find(pattern => pattern.test(requested));
  const service = servicePattern?.exec(requested);
  const matches = routes.filter(route => {
    if (route === requested + '_(운행예정)' || requested === route + '_(운행예정)') return true;
    if (!service || !servicePattern) return false;
    const next = servicePattern.exec(route);
    return next && next[1] === service[1] && next[2] === service[2]
      && service[3].split(',').every(code => next[3].split(',').includes(code));
  });
  return matches.length === 1 ? matches[0] : requested;
}
