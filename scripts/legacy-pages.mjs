// Installed by the retiring Pages project's build command after the new host passes checks.
import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export function legacyRedirect(request) {
  const url = new URL(request.url);
  if (url.hostname !== 'coupangshuttle.pages.dev' || !['GET', 'HEAD'].includes(request.method)) return;
  if (!/^\/(?:|stops|centers(?:\/[A-Za-z0-9_-]+)?|guide|privacy|contact|terms|operations|updates|faq|editor)\/?$/.test(url.pathname)) return;
  if (url.pathname === '/' && url.searchParams.get('transfer') === '1') return;
  url.host = 'shuttlemap.pages.dev';
  url.protocol = 'https:';
  return new Response(null, { status: 307, headers: { location: url.href, 'cache-control': 'no-store' } });
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const base = '.vercel/output/static/_worker.js/';
  const file = base + 'index.js';
  const worker = await readFile(file, 'utf8');
  if (worker.includes('legacyRedirect(')) throw Error('Legacy handler already installed');
  await writeFile(base + 'next-handler.js', worker);
  await writeFile(file, [
    "import handler from './next-handler.js';",
    legacyRedirect.toString(),
    'export default { fetch(request, env, ctx) { return legacyRedirect(request) ?? handler.fetch(request, env, ctx); } };',
  ].join('\n'));
}
