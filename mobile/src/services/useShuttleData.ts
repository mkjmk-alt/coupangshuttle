import { useEffect, useMemo, useRef, useState } from 'react';
import type { CenterCard, SavedRoute, Selection, ShuttleIndex } from '../types';
import type { DataRepository } from './dataRepository.mjs';
import { resolveSavedRoutes, resolveSelection } from './routeView.mjs';

type IndexResult = {
  attempt: number;
  index: ShuttleIndex | null;
  source: 'network' | 'cache' | 'error';
  cacheWriteFailed?: boolean;
};
type Timetable = {
  source: 'network' | 'cache';
  data: CenterCard;
  savedAt?: string;
  cacheWriteFailed?: boolean;
} | { source: 'error'; data?: never; savedAt?: never; cacheWriteFailed?: never };
type Batch = Record<string, Timetable>;
const EMPTY_SELECTION = { centerCode: '', shift: '', route: '' };
const NO_RESULTS: Batch = {};

export function hasRoute(card: CenterCard | undefined, { shift, route }: Selection, requireStops = false) {
  const shifts = card?.shifts;
  if (!shifts) return false;
  if (shift && !Object.hasOwn(shifts, shift)) return false;
  return (shift ? [shifts[shift]] : Object.values(shifts)).some(routes => {
    if (!route) return !requireStops || Object.values(routes).some(stops => stops.length > 0);
    return Object.hasOwn(routes, route) && (!requireStops || routes[route].length > 0);
  });
}

function savedTime(time?: string) {
  if (!time || !Number.isFinite(Date.parse(time))) return '';
  return new Date(time).toLocaleString('ko-KR', {
    month: 'long', day: 'numeric', hour: '2-digit', minute: '2-digit',
  });
}

export function useShuttleData(repository: DataRepository, selection: Selection | null,
  compareItems: SavedRoute[], compareMode: boolean, notify: (message: string) => void) {
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<IndexResult | null>(null);
  const index = result?.index ?? null;
  const resolved = selection && resolveSelection(index, selection);
  const selected = resolved && index && Object.hasOwn(index.centers, resolved.centerCode)
    ? resolved : EMPTY_SELECTION;
  const compareList = useMemo(() => resolveSavedRoutes(index, compareItems), [index, compareItems]);
  const comparing = compareMode && compareList.length >= 2;
  const comparison = comparing ? compareList : null;
  const centerCode = selected.centerCode;
  const indexLoading = result?.attempt !== attempt;
  const lastAnnounced = useRef(0);

  useEffect(() => {
    const controller = new AbortController();
    repository.loadIndex(controller.signal).then(response => {
      if (controller.signal.aborted) return;
      setResult({ attempt, index: response.data, source: response.source as IndexResult['source'],
        cacheWriteFailed: response.cacheWriteFailed });
    }).catch(() => {
      if (!controller.signal.aborted) setResult(previous => ({
        attempt, index: previous?.index ?? null, source: 'error',
      }));
    });
    return () => controller.abort();
  }, [attempt, repository]);

  // A new index response (even with the same version) starts a new batch.
  // Publishing once prevents the old comparison from mixing with a partial refresh.
  const request = useMemo(() => {
    if (!result) return null;
    const targets = comparison?.map(item => item.centerCode) ?? (centerCode ? [centerCode] : []);
    const codes = targets.filter(code => result.index && Object.hasOwn(result.index.centers, code));
    return { result, codes };
  }, [result, comparison, centerCode]);
  const [batch, setBatch] = useState<{ request: typeof request; centers: Batch } | null>(null);
  const current = batch?.request === request ? batch.centers : null;
  const centers = current ?? NO_RESULTS;
  const centerLoading = !!request?.codes.length && !current;
  const center = centers[centerCode]?.data ?? null;

  useEffect(() => {
    if (!request || indexLoading) return;
    const controller = new AbortController();
    const { result, codes } = request;
    const { signal } = controller;
    repository.loadCenters(codes, result.index?.version ?? '', signal).then((loaded: Batch) => {
      if (signal.aborted) return;
      setBatch({ request, centers: loaded });
    }).catch(() => {
      if (signal.aborted) return;
      setBatch({ request, centers: Object.fromEntries(codes.map(code => [code, { source: 'error' }])) });
    });
    return () => controller.abort();
  }, [request, repository, indexLoading]);

  const failed = Object.keys(centers).filter(code => centers[code].source === 'error');
  const targets = comparison ?? (resolved?.centerCode ? [resolved] : []);
  const missing = index && current ? targets.filter(item =>
    !failed.includes(item.centerCode) && (!hasRoute(index?.centers[item.centerCode], item)
      || !hasRoute(centers[item.centerCode]?.data, item, true))) : [];
  const needsReselection = !!missing.length && !failed.length;
  const error = !index && result?.source === 'error' && !indexLoading
    ? '셔틀 자료를 불러오지 못했습니다. 인터넷 연결을 확인해 주세요.'
    : failed.length ? failed.join(', ') + ' 센터 정보를 불러오지 못했습니다.'
    : needsReselection ? missing.map(item => [item.centerCode, item.route].filter(Boolean).join(' ')).join(', ')
      + ' 정보가 변경되었습니다. 다시 선택해 주세요.'
    : '';
  const saved = Object.entries(centers).filter(([, item]) => item.source === 'cache')
    .map(([code, item]) => [code, savedTime(item.savedAt)].filter(Boolean).join(' '));
  const indexOffline = result && result.source !== 'network';
  const offlineNote = saved.length ? '저장 자료 사용 중 · ' + saved.join(' / ')
    : indexOffline && index ? '저장된 센터 목록을 사용 중입니다.' : '';
  const writeFailed = result?.cacheWriteFailed || Object.values(centers).some(item => item.cacheWriteFailed);
  useEffect(() => {
    if (!result || indexLoading || !current || lastAnnounced.current >= result.attempt) return;
    lastAnnounced.current = result.attempt;
    if (result.source === 'error' || error) notify('일부 자료를 확인하지 못했습니다.');
    else if (offlineNote) notify('저장 자료가 포함되어 있습니다.');
    else if (writeFailed) notify('자료를 받았지만 기기에 저장하지 못했습니다.');
    else notify(Object.keys(current).length ? '최신 자료를 확인했습니다.' : '센터 목록을 확인했습니다.');
  }, [current, error, indexLoading, notify, offlineNote, result, writeFailed]);

  const retryOnConnect = !!offlineNote || (!!error && !needsReselection);
  useEffect(() => {
    if (!retryOnConnect) return;
    const retry = () => setAttempt(value => value + 1);
    window.addEventListener('online', retry);
    return () => window.removeEventListener('online', retry);
  }, [retryOnConnect]);

  return {
    index, selected, center, centers, compareList, comparing, error, needsReselection, centerLoading, indexLoading,
    refreshing: indexLoading || centerLoading, offlineNote, writeFailed,
    synced: savedTime(centers[centerCode]?.savedAt),
    reload: () => setAttempt(value => value + 1),
  };
}
