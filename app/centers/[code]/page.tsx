import type { Metadata } from 'next';
import Link from 'next/link';
import GuideAd from '@/components/GuideAd';
import { notFound } from 'next/navigation';
import { CenterDataFreshness } from '@/components/DataFreshness';
import CenterShiftRoutes from '@/components/CenterShiftRoutes';
import '../centers.css';
import { summarizeCenter } from '@/utils/dataSummary';
import { getCenterCodes, readCenter, readDataMetadata } from '@/utils/centerDirectory';
import { formatCenterAddress, formatCenterName, getCenterHomepage } from '@/utils/centerDisplay';

interface CenterDetailPageProps {
  params: Promise<{ code: string }>;
}

export function generateStaticParams() {
  return getCenterCodes().map((code) => ({ code }));
}

export async function generateMetadata({ params }: CenterDetailPageProps): Promise<Metadata> {
  const { code } = await params;
  const center = readCenter(decodeURIComponent(code));
  if (!center) return { title: '센터를 찾을 수 없음 | 물류센터 셔틀맵' };

  const name = typeof center.center?.name === 'string' ? formatCenterName(center.center.name, code) : code;
  return {
    title: `${name} 셔틀 노선·정류장 | 물류센터 셔틀맵`,
    description: `${name}의 근무조별 셔틀 노선 수와 정류장 정보를 확인하고 정류장 안내로 이동하세요.`,
    alternates: { canonical: `/centers/${encodeURIComponent(code)}` },
  };
}

export default async function CenterDetailPage({ params }: CenterDetailPageProps) {
  const { code: encodedCode } = await params;
  const code = decodeURIComponent(encodedCode);
  const center = readCenter(code);
  if (!center) notFound();

  const { lastUpdated = '' } = readDataMetadata();
  const summary = summarizeCenter(center, lastUpdated);
  const name = formatCenterName(summary.name, code);
  const address = formatCenterAddress(summary.address);
  const routeSummaries = Object.entries(center.shifts ?? {}).map(([shift, routes]) => ({
    shift,
    routes: Object.entries(routes).map(([route, stops]) => ({ route, stopCount: stops.length })),
  }));

  return (
    <main className="policy-page content-page plain-content-page center-detail-page mx-auto max-w-5xl px-6 py-12 text-slate-800 md:py-20">
      <header>
        <p className="mb-3 text-xs font-bold text-indigo-600">
          {name.toLowerCase() === code.toLowerCase() ? '센터 정보' : `센터 정보 · ${code}`}
        </p>
        <h1>{name}</h1>
        <p>{address || '센터 주소가 등록되지 않았습니다.'}</p>
        <div className="center-directory-actions center-detail-hero-actions">
          <a href={getCenterHomepage(code)} target="_blank" rel="noopener noreferrer">
            센터 공식 홈페이지 <span aria-hidden="true">↗</span><span className="sr-only"> (새 탭)</span>
          </a>
        </div>
        <CenterDataFreshness reviewedAt={lastUpdated} warningCount={summary.warningCount}>
          <p>근무조 {summary.shiftCount}개 · 노선 {summary.routeCount}개 · 정류장 {summary.stopCount}개</p>
          {summary.warningCount > 0 && (
            <p>주소·시각·지도 위치 등 자동 검사에서 확인이 필요한 항목입니다. 현장 안내와 다르면 <Link href="/contact">오류를 제보해 주세요</Link>.</p>
          )}
        </CenterDataFreshness>
      </header>

      <CenterShiftRoutes code={code} shifts={routeSummaries} />
      <div className="center-detail-actions">
        <Link href={`/stops?center=${encodeURIComponent(code)}`}>{name} 정류장 조회</Link>
      </div>

      <div className="content-links">
        <Link href="/centers">센터 목록으로 돌아가기</Link>
        <Link href="/updates">데이터 변경 이력</Link>
        <Link href="/operations">운영 및 데이터 정책</Link>
      </div>
      <GuideAd />
    </main>
  );
}
