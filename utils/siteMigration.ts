// Keep previews and the retiring domain out of the affiliate channel.
export function partnerHostAllowed(url: string, approvedHost: string | undefined, mode: string) {
  const site = new URL(url);
  if (site.hostname === 'coupangshuttle.pages.dev' || site.hostname.endsWith('.coupangshuttle.pages.dev')) return false;
  if (mode === 'development' && ['localhost', '127.0.0.1'].includes(site.hostname)) return true;
  return !!approvedHost && site.protocol === 'https:' && site.host === approvedHost.trim().toLowerCase();
}

type EditorPath = '/api/save-data' | '/api/skipped-errors' | '/api/editor/insights';

// The original Pages project retains its encrypted editor credentials during migration.
// Never forward cookies, arbitrary paths, or authentication through a redirect.
export async function editorBackend(request: Request, path: EditorPath) {
  const backend = process.env.SHUTTLE_EDITOR_BACKEND;
  if (!backend || process.env.EDITOR_KEY) return null;
  const unavailable = () => Response.json({ success: false, message: '관리자 서버에 연결하지 못했습니다.' }, { status: 503 });
  const url = new URL(request.url);
  if (backend !== 'https://coupangshuttle.pages.dev' || url.origin !== 'https://shuttlemap.pages.dev' ||
      url.pathname !== path) return unavailable();
  const key = request.headers.get('x-editor-key');
  if (!key) return Response.json({ success: false, message: '관리자 인증이 필요합니다.' }, { status: 401 });
  const target = new URL(path, backend);
  if (request.method === 'GET') target.search = url.search;
  try {
    const response = await fetch(target, {
      method: request.method,
      headers: { 'x-editor-key': key, 'Content-Type': 'application/json', Accept: 'application/json' },
      body: request.method === 'GET' ? undefined : await request.arrayBuffer(),
      redirect: 'manual',
      cache: 'no-store',
    });
    if (response.status >= 300 && response.status < 400 ||
        !response.headers.get('content-type')?.includes('application/json')) return unavailable();
    return new Response(response.body, {
      status: response.status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
    });
  } catch { return unavailable(); }
}
