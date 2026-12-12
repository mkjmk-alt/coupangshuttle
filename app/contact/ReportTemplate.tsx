'use client';

import { useEffect, useState } from 'react';
import { loadInitialShuttleData, loadShuttleCenter } from '@/utils/shuttleDataLoader';
import type { GuideCenterCard, GuideShuttleData } from '@/utils/stopGuideData';
import styles from './contact.module.css';

function makeTemplate(center = '', shift = '', route = '', name = '', previous = '') {
  return [
    `센터명·코드: ${center}`.trimEnd(),
    `근무조: ${shift}`.trimEnd(),
    `노선명: ${route}`.trimEnd(),
    `정류장명: ${name}`.trimEnd(),
    `변경 전: ${previous}`.trimEnd(),
    '변경 후:',
    '확인 날짜:',
    '근거 자료(공식 공지·현장 안내 등):',
  ].join('\n');
}

async function loadReport(params: URLSearchParams, signal: AbortSignal) {
  const code = params.get('center') || '';
  const shift = params.get('shift') || '';
  const route = params.get('route') || '';
  const order = Number(params.get('order'));
  if (!code || !shift || !route || !Number.isInteger(order) || order < 1) return null;
  const { data, usesCenterFiles, version } = await loadInitialShuttleData<GuideShuttleData>();
  if (signal.aborted || !Object.hasOwn(data, code)) return null;
  const center = usesCenterFiles ? await loadShuttleCenter<GuideCenterCard>(code, version, signal) : data[code];
  const stops = center.shifts?.[shift]?.[route];
  const stop = Array.isArray(stops) ? stops[order - 1] : undefined;
  if (!stop || stop.Name !== params.get('stop')) return null;
  return makeTemplate(center.center?.name || code, shift, route, stop.Name, [stop.Time, stop.Address].filter(Boolean).join(' · '));
}

export default function ReportTemplate() {
  const [message, setMessage] = useState('');
  const [template, setTemplate] = useState(makeTemplate);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const controller = new AbortController();
    const { signal } = controller;
    loadReport(params, signal).catch(() => null).then((report) => {
      if (signal.aborted) return;
      if (report) setTemplate(report);
      else if (params.has('order')) setMessage('정류장 정보를 확인할 수 없습니다. 양식에 직접 적어 주세요.');
      setLoading(false);
    });
    return () => controller.abort();
  }, []);

  async function copyTemplate() {
    try {
      await navigator.clipboard.writeText(template);
      setMessage('양식을 복사했습니다.');
    } catch {
      setMessage('복사 권한을 확인하거나 위 양식을 직접 선택해 복사해 주세요.');
    }
  }

  return (
    <div className={styles.template}>
      <pre>{loading ? '양식을 준비하는 중입니다.' : template}</pre>
      <div>
        <button type="button" disabled={loading} onClick={copyTemplate}>제보 양식 복사</button>
        <span role="status">{message}</span>
      </div>
    </div>
  );
}
