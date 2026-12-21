'use client';

import { useSyncExternalStore, type ReactNode } from 'react';
import { getDataFreshness } from '@/utils/dataSummary';

const subscribe = () => () => {};
const browserSnapshot = () => true;
const serverSnapshot = () => false;

function useDataFreshness(reviewedAt: string) {
  // Static HTML and the hydration render show only the known update date.
  const isBrowser = useSyncExternalStore(subscribe, browserSnapshot, serverSnapshot);
  return isBrowser ? getDataFreshness(reviewedAt) : null;
}

export function DataUpdatePill({ reviewedAt }: { reviewedAt: string }) {
  const status = useDataFreshness(reviewedAt)?.status;
  const formattedDate = reviewedAt ? reviewedAt.replace(/-/g, '.') : '업데이트 기록 없음';
  const updateLabel = status === 'stale' ? '재확인 필요' : status === 'current' ? '참고용' : '';

  return (
    <div className={`update-pill${status === 'stale' ? ' is-stale' : ''}`}>
      <span className="status-dot" aria-hidden="true" />
      <span>데이터 최종 업데이트 · {formattedDate}{updateLabel && ` · ${updateLabel}`}</span>
    </div>
  );
}

export function DataFreshnessLabel({ reviewedAt }: { reviewedAt: string }) {
  return useDataFreshness(reviewedAt)?.label ?? '탑승 전 최신 공식 공지를 확인해 주세요.';
}

export function CenterDataFreshness({ reviewedAt, warningCount, children }: {
  reviewedAt: string;
  warningCount: number;
  children: ReactNode;
}) {
  const freshness = useDataFreshness(reviewedAt);
  const date = reviewedAt.replace(/^\d{4}-(\d{2})-(\d{2}) /, '$1.$2 ');
  return (
    <details className="center-data-note center-quality">
      <summary>
        {date ? `${date} 기준` : '확인일 미상'}
        {freshness?.status === 'stale' && ' · 재확인 필요'}
        {warningCount > 0 && ` · 추가 확인 ${warningCount}건`}
      </summary>
      {reviewedAt && <p>데이터 업데이트 · {reviewedAt}</p>}
      <p>{freshness?.label ?? '탑승 전 최신 공식 공지를 확인해 주세요.'}</p>
      {children}
    </details>
  );
}
