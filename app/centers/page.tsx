import type { Metadata } from 'next';
import Link from 'next/link';
import CenterDirectory from '@/components/CenterDirectory';
import { DataUpdatePill } from '@/components/DataFreshness';
import './centers.css';
import { getCenterDirectory, readDataMetadata } from '@/utils/centerDirectory';

export const metadata: Metadata = {
  title: '물류센터 목록 | 물류센터 셔틀맵',
  description: '물류센터별 셔틀 노선, 근무조와 정류장 수를 확인하고 정류장 안내로 이동하세요.',
  alternates: { canonical: '/centers' },
};

export default function CentersPage() {
  const centers = getCenterDirectory();
  const metadata = readDataMetadata();

  return (
    <main className="policy-page content-page plain-content-page centers-page mx-auto max-w-6xl px-6 py-12 text-slate-800 md:py-20">
      <header>
        <h1>물류센터별 셔틀 정보</h1>
        <p>센터별 근무조와 노선을 살펴보고 공식 홈페이지에서 공지를 확인하세요.</p>
      </header>

      <CenterDirectory items={centers}>
        <div className="center-freshness">
          <DataUpdatePill reviewedAt={metadata.lastUpdated ?? ''} sourceStartedAt={metadata.sourceStartedAt} />
        </div>
        <details className="center-data-note">
          <summary>센터 목록 집계 기준</summary>
          <p>공개된 센터별 셔틀 자료에서 근무조, 노선과 정류장을 집계했습니다. 정류장 수는 노선별 정차 횟수를 합산한 값입니다.</p>
          <p>탑승 전 소속 센터의 최신 공식 공지를 확인해 주세요.</p>
        </details>
      </CenterDirectory>

      <div className="content-links">
        <Link href="/stops">정류장 안내로 이동</Link>
        <Link href="/updates">데이터 변경 이력</Link>
        <Link href="/operations">운영 및 데이터 정책</Link>
      </div>
    </main>
  );
}
