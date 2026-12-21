// One origin for public metadata, search crawlers and operator guidance.
const configured = process.env.NEXT_PUBLIC_SITE_URL?.trim() || 'https://coupangshuttle.pages.dev';
const site = new URL(configured);
if (site.protocol !== 'https:' || site.pathname !== '/' || site.search || site.hash || site.username || site.password) {
  throw new Error('NEXT_PUBLIC_SITE_URL에는 경로가 없는 HTTPS 사이트 주소를 입력하세요.');
}
export const SITE_URL = site.origin;
export const SITE_HOST = site.host;
