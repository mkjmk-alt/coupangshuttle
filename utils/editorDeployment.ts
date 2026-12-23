// Server-side only. A successful build of the queue commit does not mean the edit is live.
export type DeploymentPhase = 'queued' | 'applying' | 'deploying' | 'live' | 'conflict' | 'failed' | 'delayed' | 'unknown';
export type DeploymentStatus = { phase: DeploymentPhase; note: string; retry?: 'apply' | 'deploy' };

const repo = 'https://api.github.com/repos/mkjmk-alt/coupangshuttle';
const publicMeta = 'https://shuttlemap.pages.dev/data/shuttle_meta.json';
const marker = '.editor-redeploy.json';
const maxWait = 10 * 60 * 1000;

export function encodeBase64(value: string): string {
  const bytes = new TextEncoder().encode(value);
  const parts: string[] = [];
  const chunkSize = 32_768;
  for (let index = 0; index < bytes.length; index += chunkSize) {
    parts.push(
      String.fromCharCode(...bytes.subarray(index, index + chunkSize)),
    );
  }
  return btoa(parts.join(''));
}

function decodeBase64(value: string) {
  return new TextDecoder().decode(Uint8Array.from(atob(value.replace(/\s/g, '')), byte => byte.charCodeAt(0)));
}

export function validRequestId(id: unknown): id is string {
  return typeof id === 'string' && /^\d{4}-\d\d-\d\dT\d\d-\d\d-\d\d-\d{3}Z-[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(id);
}

type Receipt = { id: string; status: 'applied' | 'unchanged' | 'conflict' };
type Meta = { editorReceipts?: Receipt[] };
type FileInfo = { sha: string; content: string };
type Commit = { sha: string; commit: { committer: { date: string } } };
type Result = { status: string; conclusion: string | null; name?: string };

export function publishedStatus(meta: Meta, id: string): DeploymentStatus | null {
  const receipt = meta.editorReceipts?.find(item => item.id === id);
  if (receipt?.status === 'conflict') return conflict;
  if (receipt?.status === 'applied') return { phase: 'live', note: '운영 지도에 반영됐습니다.' };
  if (receipt?.status === 'unchanged') return { phase: 'live', note: '운영 자료와 같아서 추가 변경이 없습니다.' };
  return null;
}
const conflict: DeploymentStatus = {
  phase: 'conflict', note: '다른 수정이 먼저 반영되어 이 요청은 적용하지 않았습니다. 최신 자료와 비교한 뒤 다시 수정해 주세요.',
};

function progress(stage: 'apply' | 'deploy', result: Result | undefined, date: string): DeploymentStatus {
  const applying = stage === 'apply';
  const label = applying ? '노선 변경 적용' : 'Cloudflare Pages 배포';
  if (result?.status === 'completed' && result.conclusion && result.conclusion !== 'success') {
    const reason = result.conclusion === 'cancelled' ? '취소됐습니다' :
      result.conclusion === 'timed_out' ? '시간을 초과했습니다' : '실패했습니다';
    return { phase: 'failed', note: label + ' 단계에서 ' + reason + '.', retry: stage };
  }
  if (Date.now() - Date.parse(date) > maxWait) {
    return { phase: 'delayed', note: label + ' 확인이 10분 넘게 지연되고 있습니다. 상태를 다시 확인해 주세요.',
      retry: result && result.status !== 'completed' ? undefined : stage };
  }
  if (!applying) return { phase: 'deploying', note: '노선 변경을 적용했습니다. 운영 사이트 반영을 기다리고 있습니다.' };
  return result?.status === 'in_progress' ?
    { phase: 'applying', note: '수정한 노선을 기존 자료와 대조하고 있습니다.' } :
    { phase: 'queued', note: '저장 요청이 접수됐습니다. 자동 처리를 기다리고 있습니다.' };
}

export async function deploymentStatus(
  id: string, retry: boolean, headers: Record<string, string>,
): Promise<DeploymentStatus> {
  if (!validRequestId(id)) throw new Error('잘못된 저장 요청 번호입니다.');
  const path = 'manual_queue/' + id + '.json';
  async function read<T>(url: string, optional = false): Promise<T | null> {
    const response = await fetch(repo + url, { headers, cache: 'no-store', redirect: 'error' });
    // A contents-only token can still monitor the actual queue and deployment.
    if (response.status === 404 && (optional || url.startsWith('/contents/'))) return null;
    if (response.status === 403 && optional) return null;
    if (!response.ok) throw new Error('저장 상태를 확인하지 못했습니다 (HTTP ' + response.status + ').');
    return response.json();
  }
  async function file(filePath: string) {
    return read<FileInfo>('/contents/' + filePath + '?ref=main');
  }
  async function latest(query = '') {
    const rows = await read<Commit[]>('/commits?sha=main&per_page=1' + query);
    return rows?.[0];
  }
  async function write(filePath: string, sha: string | undefined, content: string) {
    const response = await fetch(repo + '/contents/' + filePath, {
      method: 'PUT', headers, redirect: 'error',
      body: JSON.stringify({ sha, content, branch: 'main', message: 'Retry shuttle editor ' + (filePath === marker ? 'deployment' : 'queue') }),
    });
    if (!response.ok) throw new Error(response.status === 409 || response.status === 422 ?
      '다른 처리가 먼저 진행됐습니다. 상태를 다시 확인해 주세요.' : '재시도 요청 실패 (HTTP ' + response.status + ').');
  }

  // Before any retry, check the real site independently. Never use a user-supplied origin.
  if (retry) {
    const live = await fetch(publicMeta, { cache: 'no-store', redirect: 'error' });
    if (!live.ok) throw new Error('운영 상태를 확인할 수 없어 재시도를 보류했습니다.');
    const published = publishedStatus(await live.json(), id);
    if (published) return published;
  }
  async function readReceipt() {
    const tracked = await file('public/data/shuttle_meta.json');
    if (!tracked?.content) throw new Error('저장 처리 기록을 읽지 못했습니다.');
    const metadata: Meta = JSON.parse(decodeBase64(tracked.content));
    return metadata.editorReceipts?.find(item => item.id === id);
  }
  let receipt = await readReceipt();
  const queued = receipt ? null : await file(path);
  // The apply commit may have landed between the two reads, consuming the queue file.
  if (!receipt && !queued) receipt = await readReceipt();
  if (receipt?.status === 'conflict') return conflict;
  if (receipt?.status === 'applied' || receipt?.status === 'unchanged') {
    // Every later main build includes this receipt. Check the newest build, not the queue push.
    const head = await latest();
    if (!head) throw new Error('최신 배포 기록이 없습니다.');
    const checks = await read<{ check_runs: Result[] }>('/commits/' + head.sha + '/check-runs', true);
    const result = checks?.check_runs.find(check => check.name === 'Cloudflare Pages: shuttlemap');
    const status = progress('deploy', result, head.commit.committer.date);
    if (!retry || status.retry !== 'deploy') return status;
    const previous = await file(marker);
    if ((await latest())?.sha !== head.sha) throw new Error('다른 배포가 시작됐습니다. 상태를 다시 확인해 주세요.');
    // Trigger Pages from current main without submitting any route data a second time.
    await write(marker, previous?.sha, btoa(JSON.stringify({ id, at: new Date().toISOString() }) + '\n'));
    return { phase: 'deploying', note: '최신 자료로 배포를 다시 요청했습니다.' };
  }
  if (!queued) return { phase: 'unknown', note: '최근 처리 기록에서 이 요청을 찾지 못했습니다. 변경 이력을 확인해 주세요.' };
  const commit = await latest('&path=' + encodeURIComponent(path));
  if (!commit) return { phase: 'queued', note: '자동 처리를 기다리고 있습니다.' };
  const runs = await read<{ workflow_runs: Result[] }>(
    '/actions/workflows/apply-manual-editor-save.yml/runs?head_sha=' + commit.sha + '&per_page=1', true,
  );
  const status = progress('apply', runs?.workflow_runs[0], commit.commit.committer.date);
  if (!retry || status.retry !== 'apply') return status;
  // Only an existing, unprocessed file may be retriggered. GitHub checks the original blob SHA.
  if (!queued.sha || !queued.content) throw new Error('접수된 변경 내역을 찾지 못했습니다.');
  const json = decodeBase64(queued.content).trimEnd();
  if (!json.endsWith('}')) throw new Error('접수된 변경 내역의 형식을 확인해 주세요.');
  const payload = JSON.parse(json);
  if (!Array.isArray(payload.changes)) throw new Error('요청에 변경 내역이 없습니다.');
  payload.retryAt = new Date().toISOString();
  await write(path, queued.sha, encodeBase64(JSON.stringify(payload) + '\n'));
  return { phase: 'queued', note: '접수한 내용을 다시 처리하도록 요청했습니다.' };
}
