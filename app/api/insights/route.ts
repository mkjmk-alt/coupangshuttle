import { partnerHostAllowed } from '@/utils/siteMigration';
import { countEvent, failure, json, parseEvent, publicOffers, readBody } from '@/utils/insightsServer';

export const runtime = 'edge';
export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const data = await publicOffers();
  const enabled = partnerHostAllowed(request.url, process.env.PARTNERS_SITE_HOST, process.env.NODE_ENV);
  return json(enabled ? data : { ...data, offers: [] });
}

export async function POST(request: Request) {
  const origin = request.headers.get('origin');
  const site = request.headers.get('sec-fetch-site');
  const url = new URL(request.url);
  // Next normalizes the loopback URL to localhost but the browser uses the actual host.
  const localOrigin = url.hostname === 'localhost' && origin === url.protocol + '//' + request.headers.get('host');
  if ((!localOrigin && origin !== url.origin) || (site && site !== 'same-origin')) {
    return json({ message: '같은 사이트의 요청만 허용합니다.' }, 403);
  }
  try {
    await countEvent(parseEvent(await readBody(request, 384)), request.headers, url.hostname);
    return new Response(null, { status: 204 });
  } catch (error) {
    return failure(error);
  }
}
