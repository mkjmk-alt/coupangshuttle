import type { Report } from '@/utils/insights';
import type { LiveVisitReport } from '@/utils/visitAnalytics';
import { mapHealth } from '@/utils/mapHealth';
import panel from './insights.module.css';
import styles from './visitAnalytics.module.css';

const num = (n: number) => n.toLocaleString('ko-KR');
const hostLabel = (host: string) => host === 'other' ? '기타 주소·미리보기' : host;
const percent = (ratio: number | null) => ratio === null ? '—' : (ratio * 100).toFixed(1) + '%';

export function MapAlerts({ data }: { data: LiveVisitReport }) {
  return data.mapWarnings?.map(site => <p key={site.host} className={panel.error} role="status">
    <strong>카카오 지도 확인 필요 · {hostLabel(site.host)}</strong><br />
    오늘 {num(site.loads)}회 중 {num(site.fallbacks)}회 대체 지도로 전환 ({percent(site.rate)})
    {site.priorRate !== null && ' · 직전 7일 ' + percent(site.priorRate)}.
    {site.missing ? ' 지도 키 설정을 확인하세요.' : ' 허용 도메인과 지도 연결 상태를 확인하세요.'}
  </p>);
}

export function MapReport({ report }: { report: Report }) {
  const sites = mapHealth(report.rows);
  return <section className={panel.card} aria-label="카카오 지도 상태">
    <div className={panel.between}>
      <h2>카카오 지도 상태</h2>
      <small>{report.from} ~ {report.to} · 첫 표시 기준</small>
    </div>
    {sites.length === 0 && <p className={panel.empty}>이 기간에 기록된 지도 표시 결과가 없습니다.</p>}
    {sites.map(site => <div className={styles.mapSite} key={site.host}>
      <div className={panel.between}>
        <strong>{hostLabel(site.host)}</strong>
        <span>대체 지도 전환 {percent(site.rate)} · {num(site.fallbacks)}/{num(site.loads)}회</span>
      </div>
      <div className={panel.facts}>
        <div><span>정상 표시</span><strong>{num(site.ready)}회</strong></div>
        <div><span>8초 초과</span><strong>{num(site.timeout)}회</strong></div>
        <div><span>초기 오류</span><strong>{num(site.error)}회</strong></div>
        <div><span>키 미설정</span><strong>{num(site.missing)}회</strong></div>
      </div>
      {site.runtime > 0 && <small>첫 표시 이후 오류로 전환한 {num(site.runtime)}회는 별도 집계합니다.</small>}
    </div>)}
    <small>통계에 동의한 방문에서 초기 표시 결과를 집계합니다. 키가 없거나 오류가 발생하면 OpenStreetMap으로 전환합니다.
      오늘 전환율이 급등하거나 키가 없으면 화면 상단에 경고가 표시됩니다.</small>
  </section>;
}
