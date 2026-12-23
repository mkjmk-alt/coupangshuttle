'use client';

import { useEffect, useState } from 'react';
import { publishedStatus, validRequestId, type DeploymentStatus } from '@/utils/editorDeployment';
import styles from './deployment.module.css';

type Ticket = DeploymentStatus & { id: string; label: string; error?: string };
const key = 'shuttle_editor_deployments';
const labels = {
  queued: '접수 완료', applying: '변경 적용 중', deploying: '배포 중', live: '반영 완료',
  conflict: '변경 충돌', failed: '처리 실패', delayed: '처리 지연', unknown: '확인 필요',
};
const waiting = (t: Ticket) => ['queued', 'applying', 'deploying', 'delayed'].includes(t.phase);

function recent(): Ticket[] {
  if (typeof window === 'undefined') return [];
  try {
    const items: Ticket[] = JSON.parse(sessionStorage.getItem(key) || '[]');
    return items.filter(t => validRequestId(t.id) && Object.hasOwn(labels, t.phase) && typeof t.label === 'string');
  } catch { return []; }
}

async function check(id: string, editorKey: string, retry: boolean, signal: AbortSignal): Promise<DeploymentStatus> {
  // The queue commit can finish building before the actual data commit. Check the published receipt first.
  const response = await fetch('/data/shuttle_meta.json', { cache: 'no-store', signal });
  if (response.ok) {
    const status = publishedStatus(await response.json(), id);
    if (status) return status;
  }
  const result = await fetch('/api/save-data', {
    method: 'POST', headers: { 'Content-Type': 'application/json', 'x-editor-key': editorKey },
    body: JSON.stringify({ type: retry ? 'retry' : 'deployment', id }), signal, cache: 'no-store',
  });
  if (result.status === 401) throw new Error('로그인 상태를 확인해 주세요.');
  const body = await result.json();
  if (!result.ok || !body.deployment) throw new Error(body.message || '처리 상태를 확인하지 못했습니다.');
  return body.deployment;
}

export function useDeployments(editorKey: string) {
  const [items, setItems] = useState<Ticket[]>(recent);
  const [busy, setBusy] = useState('');
  const [action, setAction] = useState<{id: string; retry: boolean} | null>(null);

  useEffect(() => {
    try {
      if (items.length) sessionStorage.setItem(key, JSON.stringify(items));
      else sessionStorage.removeItem(key);
    } catch { /* This tab can still track saves without persistent storage. */ }
  }, [items]);

  useEffect(() => {
    if (!editorKey) return;
    const pending = action ? items.filter(t => t.id === action.id) : items.filter(waiting);
    if (!pending.length) return;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    const poll = async () => {
      if (!action && document.hidden) {
        timer = setTimeout(poll, 12000);
        return;
      }
      const results = new Map<string, Ticket>();
      for (const item of pending) {
        if (controller.signal.aborted) return;
        setBusy(item.id);
        const request = new AbortController();
        const abort = () => request.abort();
        const timeout = setTimeout(abort, 20000);
        controller.signal.addEventListener('abort', abort, { once: true });
        try {
          const next = await check(item.id, editorKey, action?.retry ?? false, request.signal);
          results.set(item.id, { id: item.id, label: item.label, ...next });
        } catch (e) {
          const error = request.signal.aborted ? '응답 시간이 초과됐습니다. 다시 확인해 주세요.' :
            e instanceof Error && !(e instanceof TypeError || e instanceof SyntaxError)
              ? e.message : '연결을 확인한 뒤 상태를 다시 확인해 주세요.';
          results.set(item.id, { ...item, error });
        } finally {
          clearTimeout(timeout);
          controller.signal.removeEventListener('abort', abort);
        }
      }
      if (controller.signal.aborted) return;
      setItems(current => current.map(item => results.get(item.id) ?? item));
      setBusy('');
      setAction(null);
    };
    timer = setTimeout(poll, action ? 0 : 12000);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [editorKey, items, action]);

  function track(id: string, label: string) {
    const ticket: Ticket = { id, label, phase: 'queued', note: '저장 요청을 접수했습니다. 12초마다 자동 확인합니다.' };
    setItems(current => [ticket, ...current.filter(item => item.phase !== 'live' && item.id !== id)]);
  }
  function clear(id?: string) {
    setBusy('');
    setAction(null);
    setItems(current => id ? current.filter(t => t.id !== id) : []);
  }
  return { items, busy, track, clear, setAction, completed: items.filter(t => t.phase === 'live').map(t => t.id).join(',') };
}

export default function DeploymentPanel({ queue, unsaved }: {
  queue: ReturnType<typeof useDeployments>;
  unsaved: boolean;
}) {
  const { items, busy, clear, setAction } = queue;
  if (!items.length) return null;
  return (
    <section className={styles.deployments} aria-label="저장 및 배포 상태">
      {items.map(item => {
        const done = item.phase === 'live';
        const reload = done || item.phase === 'conflict';
        return (
          <article key={item.id} className={styles.card} data-phase={item.phase}>
            <div className={styles.heading}>
              <strong role="status">{labels[item.phase]}</strong>
              <span>{item.label}</span>
            </div>
            {waiting(item) && <ol aria-label="자동 배포 단계">
              <li data-active="true">접수</li>
              <li data-active={item.phase === 'applying' || item.phase === 'deploying'}>변경 적용</li>
              <li data-active={item.phase === 'deploying'}>배포 중</li>
              <li>반영 완료</li>
            </ol>}
            <p>{item.note}</p>
            {item.error && <p role="alert">상태 확인 오류 · {item.error}</p>}
            {reload && unsaved && <p>저장 대기 중인 편집 내용이 있어 새로고침을 보류합니다.</p>}
            <div className={styles.actions}>
              {!reload && <button type="button" disabled={!!busy} onClick={() => setAction({id: item.id, retry: false})}>
                {busy === item.id ? '확인 중…' : '상태 확인'}
              </button>}
              {item.retry && <button type="button" disabled={!!busy} onClick={() => {
                if (confirm(item.retry === 'deploy' ? '최신 자료를 다시 배포할까요? 노선 변경은 중복 적용되지 않습니다.' :
                  '접수된 변경 사항을 다시 처리할까요?')) setAction({id: item.id, retry: true});
              }}>{item.retry === 'deploy' ? '배포 재시도' : '처리 재시도'}</button>}
              {reload && <button type="button" disabled={unsaved || items.some(waiting)} onClick={() => {
                if (done || confirm('충돌한 수정 내용은 반영되지 않았습니다. 현재 편집기 내용을 최신 자료로 바꿀까요?')) window.location.reload();
              }}>최신 자료 불러오기</button>}
              {!waiting(item) && <button type="button" disabled={!!busy} onClick={() => clear(item.id)}>알림 닫기</button>}
              <small>요청 {item.id.slice(-8)}</small>
            </div>
          </article>
        );
      })}
    </section>
  );
}
