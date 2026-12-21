'use client';

import Link from 'next/link';
import { useMemo, useState, useSyncExternalStore } from 'react';
import type { PublicChangeEntry } from '@/utils/changelogSummary';
import { getCenterRouteUrl, matchesCenterSearch } from '@/utils/centerDisplay';
import { departureDifference, groupTimeChanges, matchesChangeRoute, readChangeFilters, type ChangedRoute } from '@/utils/timetableChanges';
import ShuttleIcon from './ShuttleIcon';

function subscribeToLocation(refresh: () => void) {
  window.addEventListener('popstate', refresh);
  window.addEventListener('shuttle:change-filter', refresh);
  return () => {
    window.removeEventListener('popstate', refresh);
    window.removeEventListener('shuttle:change-filter', refresh);
  };
}

function locationSearch() {
  return window.location.search;
}

type Detail = 'all' | 'times' | 'boarding';

function RouteChange({ group, center, detail }: { group: ChangedRoute; center: string; detail: Detail }) {
  const { fc, route, shift, stops, boarding, timestamp, previousTimestamp } = group;
  const rows = detail === 'boarding' ? boarding : detail === 'times' ? stops : [...boarding, ...stops];
  const [expanded, setExpanded] = useState(false);
  const [mainShift, qualifier] = shift.split('_(');
  const shiftNotice = qualifier?.replace(/\)$/, '').replace(/(출근|퇴근)시함께이용/, ' $1 시 함께 이용');
  return (
    <article className="updates-entry changes-route">
      <div className="updates-entry-heading">
        <h2>{route}{!route.endsWith('노선') && ' 노선'}</h2>
        <span>{mainShift}</span>
      </div>
      <p className="changes-info">{center}{shiftNotice && ' · ' + shiftNotice}</p>
      <p className="changes-date">{previousTimestamp && previousTimestamp + ' → '}{timestamp} 자료</p>
      <ul>
        {(expanded ? rows : rows.slice(0, 2)).map(row => 'order' in row ? (
          <li key={'boarding-' + row.order} className="changes-boarding">
            <h3>승차 안내 변경 · {row.time}</h3>
            <div><span>이전</span><s>{row.previous}</s></div>
            <div><span>변경 후</span><strong>{row.current}</strong></div>
          </li>
        ) : (
          <li key={'time-' + row.name}>
            <h3>{row.name}</h3>
            <div className="changes-times">
              <span className="sr-only">이전</span><s>{row.previous}</s>
              <span aria-hidden="true">→</span>
              <span className="sr-only">변경 후</span><strong>{row.current}</strong>
              <span className="changes-difference">{departureDifference(row.previous, row.current)}</span>
            </div>
          </li>
        ))}
      </ul>
      {rows.length > 2 && (
        <button type="button" className="changes-toggle" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
          {expanded ? '두 건만 보기' : '변경 ' + (rows.length - 2) + '건 더 보기'}
          <ShuttleIcon name="down" />
        </button>
      )}
      <Link href={getCenterRouteUrl(fc, shift, route)} prefetch={false} className="changes-link">
        이 노선 시간표 보기 <span aria-hidden="true">→</span>
      </Link>
    </article>
  );
}

function ChangeRow({ label, added, changed, removed }: {
  label: string;
  added: number | null;
  changed: number | null;
  removed: number | null;
}) {
  const total = added !== null && changed !== null && removed !== null ? added + changed + removed : null;
  return (
    <tr>
      <th scope="row">{label}</th>
      {[added, changed, removed, total].map((count, column) => (
        <td key={column}>{count === null ? '미집계' : count.toLocaleString('ko-KR')}</td>
      ))}
    </tr>
  );
}

export default function UpdateHistory({ entries, names }: {
  entries: PublicChangeEntry[];
  names: Record<string, string>;
}) {
  const search = useSyncExternalStore(subscribeToLocation, locationSearch, () => '');
  const filters = readChangeFilters(new URLSearchParams(search));
  const { center: query, shift, route } = filters;
  const [detail, setDetail] = useState<Detail>('all');
  const [count, setCount] = useState(4);
  function showCenter(value: string) {
    const url = new URL(window.location.href);
    if (value) url.searchParams.set('center', value);
    else url.searchParams.delete('center');
    url.searchParams.delete('shift');
    url.searchParams.delete('route');
    window.history.replaceState(null, '', url);
    window.dispatchEvent(new Event('shuttle:change-filter'));
    setCount(4);
    setDetail('all');
  }
  const groups = useMemo(() => groupTimeChanges(entries), [entries]);
  const exact = query.trim().toUpperCase();
  function matches(code: string) {
    if (Object.hasOwn(names, exact)) return code === exact;
    return matchesCenterSearch([code, names[code] ?? ''], query);
  }
  const filtered = groups.filter(group => matches(group.fc) && matchesChangeRoute(group, filters));
  const times = filtered.reduce((n, item) => n + item.stops.length, 0);
  const boarding = filtered.reduce((n, item) => n + item.boarding.length, 0);
  const matching = filtered.filter(group => detail === 'all' || (detail === 'times' ? group.stops.length : group.boarding.length));
  const visible = query.trim()
    ? entries.filter(({ affectedCenters }) => affectedCenters?.some(matches))
    : entries;

  return (
    <section className="updates-list" aria-label="데이터 변경 내역">
      <div className="center-directory-tools">
        <label htmlFor="updates-center-search">
          <span>내 센터 변경 이력 검색</span>
          <input id="updates-center-search" className="premium-input" type="search" placeholder="센터명 또는 코드로 검색"
            value={query} onChange={(event) => showCenter(event.target.value)} />
        </label>
        <p aria-live="polite">노선별 변경 기록 {matching.length}건</p>
      </div>
      {(shift || route) && <div className="changes-filter">
        <strong>{[shift, route].filter(Boolean).join(' · ')}</strong>
        <button type="button" onClick={() => showCenter(query)}>이 센터 전체 보기</button>
      </div>}
      {filtered.length > 0 && <div className="changes-categories" role="group" aria-label="변경 항목">
        {([['all', '전체'], ['times', '시각 변경 ' + times + '건'], ['boarding', '승차 안내 ' + boarding + '건']] as const).map(([value, label]) => (
          <button type="button" key={value} aria-pressed={detail === value}
            disabled={(value === 'times' && !times) || (value === 'boarding' && !boarding)}
            onClick={() => { setDetail(value); setCount(4); }}>{label}</button>
        ))}
      </div>}
      {matching.length > 0 ? (
        <>
          <div className="updates-entries changes-list">
            {matching.slice(0, count).map(group => (
              <RouteChange key={group.id + detail} group={group} center={names[group.fc] || group.fc} detail={detail} />
            ))}
          </div>
          {matching.length > count && <button className="changes-more" type="button" onClick={() => setCount(count + 4)}>
            변경 기록 더 보기 ({count}/{matching.length})
          </button>}
          <p className="changes-note">자료에 기록된 시각과 승차 안내를 비교했습니다. 실제 탑승 지점과 적용일은 센터 공지를 확인하세요.</p>
        </>
      ) : visible.length > 0 && (
        <p className="changes-note">{shift || route ? '선택한 노선에서' : '해당 자료에서'} 비교할 수 있는 시각 또는 승차 안내 변경 기록이 없습니다. 실제 운행은 센터 공지를 확인하세요.</p>
      )}
      {visible.some(entry => entry.timeChangesTruncated) &&
        <p className="changes-note">변경 건수가 많아 일부 정류장의 시각만 표시한 기록이 있습니다.</p>}
      {visible.some(entry => entry.boardingChangesTruncated) &&
        <p className="changes-note">변경 건수가 많아 일부 정류장의 승차 안내만 표시한 기록이 있습니다.</p>}
      {visible.length ? (
        <details className="changes-totals" open={!matching.length && !shift && !route}>
          <summary>{query.trim() ? '이 센터가 포함된 갱신의 전체 변경 건수' : '전체 변경 건수 보기'} ({visible.length}건)</summary>
          <div className="updates-entries">
            {visible.map((entry) => (
              <article className="updates-entry" key={entry.id}>
                <div className="updates-entry-heading">
                  <h2>{entry.timestamp}</h2>
                  <span>{entry.sourceLabel}</span>
                </div>
                <p className="updates-affected-count">
                  {entry.affectedCenters ? `영향을 받은 센터 ${entry.affectedCenters.length}개` : '영향을 받은 센터 수 미집계'}
                </p>
                <table className="change-counts">
                  <caption className="sr-only">{entry.timestamp} 항목별 변경 건수</caption>
                  <thead><tr><th scope="col">항목</th><th scope="col">추가</th><th scope="col">수정</th><th scope="col">삭제</th><th scope="col">합계</th></tr></thead>
                  <tbody>
                    <ChangeRow label="센터 정보" added={entry.centersAdded} changed={entry.centersChanged} removed={entry.centersRemoved} />
                    <ChangeRow label="노선" added={entry.routesAdded} changed={entry.routesChanged} removed={entry.routesRemoved} />
                    <ChangeRow label="정류장" added={entry.stopsAdded} changed={entry.stopsChanged} removed={entry.stopsRemoved} />
                  </tbody>
                </table>
                {!!entry.affectedCenters?.length && (
                  <details className="updates-codes">
                    <summary>영향 센터 코드 {entry.affectedCenters.length}개 보기</summary>
                    <p>{entry.affectedCenters.join(', ')}</p>
                  </details>
                )}
              </article>
            ))}
          </div>
        </details>
      ) : (
        <div className="content-empty-state">
          <strong>{entries.length ? '이 센터에 해당하는 변경 이력이 없습니다.' : '공개된 변경 이력이 없습니다.'}</strong>
          {entries.length > 0 && <p>다른 센터명이나 코드로 검색해 보세요.</p>}
        </div>
      )}
    </section>
  );
}
