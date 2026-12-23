import { editorBackend } from '@/utils/siteMigration';
import { secretsMatch } from '@/utils/editorKey';
import { failure, getLiveVisits, getReport, json, readBody, saveReport } from '@/utils/insightsServer';

export const runtime = 'edge';
export const dynamic = 'force-dynamic';

function authenticate(request: Request) {
  const key = process.env.EDITOR_KEY;
  if (!key) return json({ message: '서버 편집키가 설정되지 않았습니다.' }, 503);
  if (!secretsMatch(request.headers.get('x-editor-key') ?? '', key)) {
    return json({ message: '관리자 인증이 만료되었습니다. 다시 로그인해 주세요.' }, 401);
  }
}

export async function GET(request: Request) {
  const upstream = await editorBackend(request, '/api/editor/insights');
  if (upstream) return upstream;
  const denied = authenticate(request);
  if (denied) return denied;
  try {
    const url = new URL(request.url);
    return json(url.searchParams.get('live') === '1' ? await getLiveVisits() : await getReport(url));
  } catch (error) {
    return failure(error);
  }
}

export async function PUT(request: Request) {
  const upstream = await editorBackend(request, '/api/editor/insights');
  if (upstream) return upstream;
  const denied = authenticate(request);
  if (denied) return denied;
  try {
    // Allow all 70 products and the spare slot at their maximum UTF-8 field lengths.
    return await saveReport(await readBody(request, 49152));
  } catch (error) {
    return failure(error);
  }
}
