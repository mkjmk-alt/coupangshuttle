'use client';

import { useSyncExternalStore } from 'react';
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

export function CenterDataFreshness({ reviewedAt }: { reviewedAt: string }) {
  const freshness = useDataFreshness(reviewedAt);
  const warningClass = freshness?.status === 'stale' ? ' content-callout-warning' : '';

  return (
    <section className={`content-callout${warningClass}`}>
      <h2>데이터 확인 기준</h2>
      <p>
        이 센터 정보는 <strong>{reviewedAt || '확인되지 않은 날짜'}</strong> 기준으로
        정리되었습니다.{freshness && ` ${freshness.label}`}
      </p>
      <p>실제 운행 여부와 변경 사항은 소속 센터의 최신 공식 공지를 최종 기준으로 확인해 주세요.</p>
    </section>
  );
}
