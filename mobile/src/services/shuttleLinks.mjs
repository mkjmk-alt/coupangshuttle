export function buildWebUrl(baseUrl, { centerCode, shift, route }) {
  const url = new URL('/stops', baseUrl);
  url.search = new URLSearchParams({ center: centerCode, shift: shift || 'all', route: route || 'all' }).toString();
  return url.toString();
}
