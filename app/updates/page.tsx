import type { Metadata } from 'next';
import Link from 'next/link';
import UpdateHistory from '@/components/UpdateHistory';
import { getCenterSearchNames } from '@/utils/centerDirectory';
import './updates.css';
import { readPublicChangelog } from '@/utils/changelogSummary';

export const metadata: Metadata = {
  title: '데이터 변경 이력 | 물류센터 셔틀맵',
  description: '물류센터 셔틀 노선별로 시각이 몇 분 달라졌는지, 승차 안내 문구가 어떻게 바뀌었는지 확인하세요.',
  alternates: { canonical: '/updates' },
};

const CHANGELOG_PATH = `${process.cwd()}/public/data/shuttle_changelog.json`;

export default function UpdatesPage() {
  const entries = readPublicChangelog(CHANGELOG_PATH);

  return (
    <main className="policy-page content-page plain-content-page updates-page mx-auto max-w-5xl px-6 py-12 text-slate-800 md:py-20">
      <header>
        <h1>정류장별 변경 이력</h1>
        {entries.length > 0 && <p>최근 변경 <strong>{entries[0].timestamp}</strong></p>}
      </header>

      <UpdateHistory entries={entries} names={getCenterSearchNames()} />

      <details className="updates-about">
        <summary>변경 이력을 공개하는 이유와 집계 기준</summary>
        <p>각 센터의 셔틀 자료가 언제 어떻게 바뀌었는지 확인할 수 있도록 원본 비교 자료에서 최근 30건까지 요약합니다.</p>
        <p>같은 센터·근무조·노선에서 이름이 하나뿐이고 주소가 같은 정류장의 시각을 대조합니다. 이전 시각이 남아 있지 않거나 확인이 필요한 경우에는 비교에서 제외합니다.</p>
        <p>승차 안내는 같은 노선에서 주소·정류장 순번·시각이 같고 정류장 이름이 달라진 경우를 표시합니다. 띄어쓰기만 달라진 경우는 제외합니다. 표기 정정도 포함하므로 실제 승차 지점이 옮겨졌다는 뜻은 아닙니다.</p>
        <p>영향 센터는 센터 정보, 노선, 정류장 중 하나라도 바뀐 센터입니다. 표의 센터 정보는 센터 추가·삭제 또는 이름·주소 등 기본 정보가 수정된 경우를 집계합니다. 미집계는 해당 기록에 건수가 남아 있지 않다는 뜻입니다.</p>
        <p>탑승 전 센터의 최신 공식 공지를 확인해 주세요. 잘못된 정보는 <Link href="/contact">문의 및 데이터 제보</Link>로 알려 주세요.</p>
      </details>

      <div className="content-links">
        <Link href="/centers">센터별 정보 보기</Link>
        <Link href="/stops">정류장 안내로 이동</Link>
        <Link href="/operations">운영 및 데이터 정책</Link>
      </div>
    </main>
  );
}
