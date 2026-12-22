export function resolveShuttleUrls(dataBase = '', siteBase = '') {
  const data = dataBase.trim().replace(/\/+$/, '') || 'https://shuttlemap.pages.dev';
  const web = siteBase.trim().replace(/\/+$/, '') || data;
  return { data, web };
}

export function buildWebUrl(baseUrl, { centerCode, shift, route }) {
  const url = new URL('/stops', baseUrl);
  url.search = new URLSearchParams({ center: centerCode, shift: shift || 'all', route: route || 'all' }).toString();
  return url.toString();
}
