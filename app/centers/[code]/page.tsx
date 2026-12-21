import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { CenterDataFreshness } from '@/components/DataFreshness';
import CenterShiftRoutes from '@/components/CenterShiftRoutes';
import '../centers.css';
import { getStopCoordinates, hasAddress, parseTime, summarizeCenter } from '@/utils/dataSummary';
import { compareNames, compareShifts, getLocationWarning, getTimetableNotice } from '@/utils/stopGuideData';
import { passengerStops, passengerStopName } from '@/shared/passengerStops.mjs';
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
    description: `${name}의 근무조별 셔틀 시간표에서 정류장 이름, 운행 시각과 주소를 확인하세요.`,
    alternates: { canonical: `/centers/${encodeURIComponent(code)}` },
  };
}

export default async function CenterDetailPage({ params }: CenterDetailPageProps) {
  const { code: encodedCode } = await params;
  const code = decodeURIComponent(encodedCode);
  const center = readCenter(code);
  if (!center) notFound();

  const { lastUpdated = '', sourceStartedAt = '' } = readDataMetadata();
  const summary = summarizeCenter(center, sourceStartedAt);
  const name = formatCenterName(summary.name, code);
  const address = formatCenterAddress(summary.address);
  // Keep warnings alongside the affected stops. The map and guide load photos and coordinates.
  const text = (value: unknown) => typeof value === 'string' ? value.trim().replace(/\s+/g, ' ') : '';
  const shifts = center.shifts ?? {};
  const timetables = Object.keys(shifts).sort(compareShifts).map(shift => ({
    shift,
    routes: Object.keys(shifts[shift]).sort(compareNames).map(route => {
      const rows = shifts[shift][route];
      const stops = passengerStops(shift, rows.map(row => ({
        route,
        Name: text(row.Name),
        Latitude: row.Latitude,
        Longitude: row.Longitude,
        Address: text(row.Address),
        Time: text(row.Time),
        Remarks: text(row.Remarks) || text(row.Info),
      })), route);
      return {
        route,
        ...(stops[0]?.sourceDeparture && { sourceDeparture: stops[0].sourceDeparture }),
        notice: getTimetableNotice(stops),
        hasMap: rows.some(row => getStopCoordinates(row.Latitude, row.Longitude)),
        stops: stops.map(stop => {
          const locationWarning = getLocationWarning(stop);
          return {
            name: passengerStopName(stop) || '정류장명 미확인',
            address: hasAddress(stop.Address) ? stop.Address : '주소 미확인',
            time: parseTime(stop.Time) === null ? '' : stop.Time.padStart(5, '0'),
            ...(locationWarning && { locationWarning }),
          };
        }),
      };
    }),
  }));

  return (
    <main className="policy-page content-page plain-content-page center-detail-page mx-auto max-w-5xl px-6 py-12 text-slate-800 md:py-20">
      <header>
        <p className="text-xs font-bold text-indigo-600">
          {name.toLowerCase() === code.toLowerCase() ? '센터 정보' : `센터 정보 · ${code}`}
        </p>
        <h1>{name}</h1>
        <p>{address || '센터 주소가 등록되지 않았습니다.'}</p>
        <div className="center-detail-meta">
          <a href={getCenterHomepage(code)} target="_blank" rel="noopener noreferrer">
            센터 공식 홈페이지 <span aria-hidden="true">↗</span><span className="sr-only"> (새 탭)</span>
          </a>
          <CenterDataFreshness reviewedAt={lastUpdated} sourceStartedAt={sourceStartedAt} warningCount={summary.warningCount}>
            <p>근무조 {summary.shiftCount}개 · 노선 {summary.routeCount}개 · 정류장 {summary.stopCount}개</p>
            {summary.warningCount > 0 && (
              <p>주소·시각·지도 위치 등 자동 검사에서 확인이 필요한 항목입니다. 현장 안내와 다르면 <Link href="/contact">오류를 제보해 주세요</Link>.</p>
            )}
          </CenterDataFreshness>
        </div>
      </header>

      <CenterShiftRoutes key={code} code={code} shifts={timetables} />

      <div className="content-links">
        <Link href="/centers">센터 목록으로 돌아가기</Link>
        <Link href={`/updates?center=${encodeURIComponent(code)}`}>이 센터 변경 이력</Link>
        <Link href="/operations">운영 및 데이터 정책</Link>
      </div>
    </main>
  );
}
