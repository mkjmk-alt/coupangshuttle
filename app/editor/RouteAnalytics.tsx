'use client';

import { useMemo, useState } from 'react';
import { formatCenterName } from '@/utils/centerDisplay';
import type { Report } from '@/utils/insights';
import { rankRoutes, routeMetrics, routesCsv, shiftLabel } from '@/utils/routeAnalytics';
import type { ShuttleData } from './types';
import { collectIssues, indexIssues, issueKey, labels, type IssueRoute, type IssueRow } from './stopIssues';
import panel from './insights.module.css';
import styles from './routeAnalytics.module.css';

type Props = { report: Report; centers: ShuttleData | null; onReview: (route: IssueRoute) => void };
type Metrics = ReturnType<typeof routeMetrics>;
const number = (n: number) => n.toLocaleString('ko-KR');
const percent = (fraction: number | null) => fraction === null ? '—' : (fraction * 100).toFixed(1) + '%';
const pageSize = 8;

function IssueBadge({ rows, route, onReview }: {
  rows?: IssueRow[]; route: IssueRoute; onReview: Props['onReview'];
}) {
  if (!rows?.length) return null;
  const types = [...new Set(rows.flatMap(row => row.issues))].map(issue => labels[issue]);
  const caption = types.join(' · ') + ' / 정류장 ' + number(rows.length) + '건';
  return (
    <button type="button" className={styles.issue}
      aria-label={[route.center, shiftLabel(route.shift), route.name, caption, '빠른 수정'].join(' ')}
      onClick={() => onReview({ center: route.center, shift: route.shift, name: route.name })}>
      <span>{caption}</span>
      <span>빠른 수정 ›</span>
    </button>
  );
}

function RouteRanking({ report, centers, routes, onReview }: Props & { routes: Metrics['routes'] }) {
  const [center, setCenter] = useState('');
  const [shift, setShift] = useState('');
  const [query, setQuery] = useState('');
  const [onlyIssues, setOnlyIssues] = useState(false);
  const [page, setPage] = useState(0);
  const issues = useMemo(() => centers && indexIssues(collectIssues(centers)), [centers]);
  const centerName = (code: string) => formatCenterName(centers?.[code]?.center.name || code, code);
  const codes = [...new Set(routes.map(route => route.center))]
    .sort((a, b) => centerName(a).localeCompare(centerName(b), 'ko-KR', { numeric: true }));
  const shifts = [...new Set(routes.filter(r => !center || r.center === center).map(r => r.shift))]
    .sort((a, b) => shiftLabel(a).localeCompare(shiftLabel(b), 'ko-KR', { numeric: true }));
  const ranked = rankRoutes(onlyIssues && issues ? routes.filter(r => issues.has(issueKey(r))) : routes, center, shift, query);
  const total = ranked.reduce((sum, r) => sum + r.count, 0);
  const pages = Math.ceil(ranked.length / pageSize);
  const current = Math.min(page, Math.max(0, pages - 1));
  const first = current * pageSize;

  function download() {
    const csv = routesCsv(ranked, report.from, report.to, centerName);
    const link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    link.download = 'shuttle-routes-' + report.from + '-' + report.to + '.csv';
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  }

  return (
    <section className={panel.card}>
      <div className={panel.between}>
        <h2>인기 노선</h2>
        <button type="button" onClick={download} disabled={!ranked.length}>노선 순위 CSV 내려받기</button>
      </div>
      <p>직접 선택하거나 확정한 노선과 링크로 연 단일 노선의 조회 횟수입니다. 자동 미리보기와 비교 화면은 제외하고, 여러 근무조를 함께 본 경우는 ‘근무조 통합 조회’로 구분합니다.</p>
      {!routes.length ? (
        <p className={panel.empty}>선택한 기간에 노선별 조회 기록이 없습니다. 집계를 시작하기 전의 조회는 순위에 포함되지 않습니다.</p>
      ) : (
        <>
          <div className={panel.fields}>
            <label>
              물류센터
              <select value={center} onChange={event => {
                setCenter(event.target.value);
                setShift('');
                setPage(0);
              }}>
                <option value="">전체 센터</option>
                {codes.map(code => (
                  <option key={code} value={code}>{centerName(code)}{centerName(code) !== code && ' · ' + code}</option>
                ))}
              </select>
            </label>
            <label>
              근무조
              <select value={shift} onChange={event => { setShift(event.target.value); setPage(0); }}>
                <option value="">전체 근무조</option>
                {shifts.map(name => <option key={name} value={name}>{shiftLabel(name)}</option>)}
              </select>
            </label>
            <label>
              노선명
              <input type="search" placeholder="노선명 검색" value={query}
                onChange={event => { setQuery(event.target.value); setPage(0); }} />
            </label>
          </div>
          {issues ? (
            <div className={panel.between}>
              <label className={panel.toggle}>
                <input type="checkbox" checked={onlyIssues} onChange={event => {
                  setOnlyIssues(event.target.checked);
                  setPage(0);
                }} />
                오류 있는 노선만 보기
              </label>
              <small>오류는 현재 편집 중인 정류장 자료 기준입니다. 통합 조회는 모든 근무조의 같은 노선을 확인합니다.</small>
            </div>
          ) : <p className={panel.empty}>정류장 자료가 없어 현재 노선 오류를 점검할 수 없습니다.</p>}
          <div className={panel.between}>
            <strong role="status">노선 {number(ranked.length)}개 · 조회 {number(total)}회</strong>
            {(center || shift || query || onlyIssues) && (
              <button type="button" onClick={() => {
                setCenter('');
                setShift('');
                setQuery('');
                setOnlyIssues(false);
                setPage(0);
              }}>필터 초기화</button>
            )}
          </div>
          {!ranked.length && <p className={panel.empty}>조건에 맞는 노선이 없습니다. 필터나 노선명을 바꿔 보세요.</p>}
          {ranked.length > 0 && (
            <ol className={styles.ranks} aria-label="노선 조회 순위" start={first + 1}>
              {ranked.slice(first, first + pageSize).map(r => (
                <li key={issueKey(r)}>
                  <span className={styles.rank} data-leading={r.rank <= 3}>{number(r.rank)}위</span>
                  <div>
                    <strong>{r.name}</strong>
                    <small>{centerName(r.center)} · {shiftLabel(r.shift)}</small>
                  </div>
                  <div className={styles.amount}>
                    <strong>{number(r.count)}회</strong>
                    <small>{percent(r.count / total)}</small>
                  </div>
                  <div className={styles.bar} aria-hidden="true">
                    <span style={{ width: r.count / ranked[0].count * 100 + '%' }} />
                  </div>
                  <IssueBadge rows={issues?.get(issueKey(r))} route={r} onReview={onReview} />
                </li>
              ))}
            </ol>
          )}
          {pages > 1 && (
            <div className={styles.pager}>
              <button type="button" disabled={!current} onClick={() => setPage(current - 1)}>이전</button>
              <span aria-live="polite">{number(current + 1)} / {number(pages)}</span>
              <button type="button" disabled={current + 1 >= pages} onClick={() => setPage(current + 1)}>다음</button>
            </div>
          )}
          <small>순위와 조회 비중은 필터 결과를 기준으로 합니다. CSV에 모든 결과 페이지가 포함됩니다.</small>
        </>
      )}
    </section>
  );
}

function SearchOutcomes({ metrics: { searches, searchTotal } }: { metrics: Metrics }) {
  return (
    <section className={panel.card}>
      <h2>검색 결과가 없는 비율</h2>
      <div className={styles.summary}>
        <strong>{percent(searchTotal.rate)}</strong>
        <span>검색 {number(searchTotal.searches)}회 중 결과 없음 {number(searchTotal.misses)}회</span>
      </div>
      {searchTotal.searches === 0 ? <p className={panel.empty}>이 기간에는 검색 결과 기록이 없습니다.</p> : (
        <ul className={styles.metrics}>
          {searches.map(item => (
            <li key={item.type}>
              <div className={panel.between}>
                <b>{item.label}</b>
                <strong>{percent(item.rate)}</strong>
              </div>
              <small>{item.searches ? '검색 ' + number(item.searches) + '회 중 결과 없음 ' + number(item.misses) + '회' : '검색 기록 없음'}</small>
              <div className={styles.bar} aria-hidden="true">
                <span className={styles.miss} style={{ width: percent(item.rate ?? 0) }} />
              </div>
            </li>
          ))}
        </ul>
      )}
      <small>검색어는 저장하지 않습니다. 자료를 불러오지 못한 경우는 결과 없음에서 제외합니다.</small>
    </section>
  );
}

function RouteActions({ metrics: { actions, viewed } }: { metrics: Metrics }) {
  return (
    <section className={panel.card}>
      <h2>노선 조회 후 행동 전환율</h2>
      <div className={styles.summary}>
        <strong>{number(viewed)}건</strong>
        <span>노선을 조회한 탭 방문</span>
      </div>
      {!viewed && !actions.some(item => item.count || item.visits) ? <p className={panel.empty}>이 기간에는 노선 조회 후 행동 기록이 없습니다.</p> : (
        <ul className={styles.metrics}>
          {actions.map(item => (
            <li key={item.label}>
              <div className={panel.between}>
                <b>{item.label}</b>
                <strong>{percent(item.rate)}</strong>
              </div>
              <small>조회 후 실행한 방문 {number(item.visits)}건 · 총 실행 {number(item.count)}회</small>
              <div className={styles.bar} aria-hidden="true">
                <span style={{ width: percent(item.rate ?? 0) }} />
              </div>
            </li>
          ))}
        </ul>
      )}
      <small>노선 지도나 정류장 안내에서 결과를 본 뒤 같은 탭에서 해당 행동을 한 방문의 비율입니다. 한 방문에서 여러 번 실행해도 전환은 한 번만 셉니다. 총 실행에는 조회 전 행동과 반복도 포함됩니다. 조회 기록이 없거나 집계가 맞지 않으면 ‘—’로 표시합니다.</small>
    </section>
  );
}

function SearchRecovery({ metrics: { recovery, searches } }: { metrics: Metrics }) {
  return (
    <section className={panel.card}>
      <h2>검색 결과가 없을 때 다시 검색해 노선을 찾은 비율</h2>
      <div className={styles.summary}>
        <strong>{percent(recovery.rate)}</strong>
        <span>첫 실패 {number(recovery.started)}건 → 재검색 {number(recovery.retried)}건 → 노선 조회 {number(recovery.recovered)}건</span>
      </div>
      <p>첫 실패 후 같은 날 30분 이내에 다시 검색하고 결과를 선택해 노선을 연 비율입니다. 연속된 실패는 한 건으로 묶고 처음 검색한 유형으로 분류합니다.</p>
      <div className={panel.between}>
        <strong>자료 불러오기 실패 {number(recovery.errors)}건</strong>
        <small>검색 실패와 별도로 집계합니다.</small>
      </div>
      {!recovery.started && !recovery.errors && !recovery.retried && !recovery.recovered ? (
        <p className={panel.empty}>이 기간에는 재검색 분석 기록이 없습니다.</p>
      ) : (
        <ul className={styles.recovery}>
          {searches.map(({ type, label, recovery: item }) => (
            <li key={type}>
              <div className={panel.between}>
                <b>{label}</b>
                <strong>{percent(item.rate)}</strong>
              </div>
              <small>첫 실패 {number(item.started)}건 · 재검색 {number(item.retried)}건 · 노선 조회 {number(item.recovered)}건</small>
              <small>자료 불러오기 실패 {number(item.errors)}건</small>
            </li>
          ))}
        </ul>
      )}
      <small>첫 실패 수가 없거나 집계가 맞지 않으면 ‘—’로 표시합니다.</small>
    </section>
  );
}

export default function RouteAnalytics({ report, centers, onReview }: Props) {
  const metrics = useMemo(() => routeMetrics(report.rows), [report.rows]);
  return (
    <div className={panel.stack}>
      <RouteRanking key={report.from + report.to} report={report} centers={centers} routes={metrics.routes} onReview={onReview} />
      <div className={styles.pair}>
        <SearchOutcomes metrics={metrics} />
        <RouteActions metrics={metrics} />
      </div>
      <SearchRecovery metrics={metrics} />
    </div>
  );
}
