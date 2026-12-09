'use client';

import { useState } from 'react';
import type { PublicChangeEntry } from '@/utils/changelogSummary';
import { matchesCenterSearch } from '@/utils/centerDisplay';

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
  const [query, setQuery] = useState('');
  const visible = query.trim()
    ? entries.filter(({ affectedCenters }) => affectedCenters?.some((code) => matchesCenterSearch([code, names[code] ?? ''], query)))
    : entries;

  return (
    <section className="updates-list" aria-label="데이터 변경 내역">
      <div className="center-directory-tools">
        <label htmlFor="updates-center-search">
          <span>내 센터 변경 이력 검색</span>
          <input id="updates-center-search" className="premium-input" type="search" placeholder="센터명 또는 코드로 검색"
            value={query} onChange={(event) => setQuery(event.target.value)} />
        </label>
        <p aria-live="polite">전체 {entries.length}건 중 {visible.length}건 표시</p>
      </div>
      {visible.length ? (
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
      ) : (
        <div className="content-empty-state">
          <strong>{entries.length ? '이 센터에 해당하는 변경 이력이 없습니다.' : '공개된 변경 이력이 없습니다.'}</strong>
          {entries.length > 0 && <p>다른 센터명이나 코드로 검색해 보세요.</p>}
        </div>
      )}
    </section>
  );
}
