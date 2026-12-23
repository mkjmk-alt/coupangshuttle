'use client';

import Link from 'next/link';
import { useMemo, useState, type ReactNode } from 'react';
import type { CenterDirectoryItem } from '@/utils/centerDirectory';
import { getCenterHomepage, matchesCenterSearch } from '@/utils/centerDisplay';
import { useSearchOutcome } from './SiteInsights';

const regions = ['전체', '경기', '인천', '서울', '충청', '경상', '전라', '기타'];

function regionOf(address: string) {
  if (address.startsWith('경기')) return '경기';
  if (address.startsWith('인천')) return '인천';
  if (address.startsWith('서울')) return '서울';
  if (/^(충|대전|세종)/.test(address)) return '충청';
  if (/^(경|대구|부산|울산)/.test(address)) return '경상';
  if (/^(전|광주)/.test(address)) return '전라';
  return '기타';
}

export default function CenterDirectory({ items, children }: { items: CenterDirectoryItem[]; children: ReactNode }) {
  const [query, setQuery] = useState('');
  const [region, setRegion] = useState('전체');
  const visibleItems = useMemo(() => {
    return items.filter((item) =>
      (region === '전체' || region === regionOf(item.address)) &&
      matchesCenterSearch([item.code, item.name, item.region, item.address], query),
    );
  }, [items, query, region]);
  const confirmSearch = useSearchOutcome('center', query, visibleItems.length > 0, items.length > 0);

  return (
    <section className="center-directory-panel" aria-label="센터 목록">
      <div className="center-directory-tools">
        <label htmlFor="center-directory-search">
          <span>센터 검색</span>
          <input
            id="center-directory-search"
            className="premium-input"
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="센터명·코드·지역으로 검색"
          />
        </label>
        <p aria-live="polite">전체 {items.length}개 중 {visibleItems.length}개 표시</p>
      </div>

      <div role="group" aria-label="지역 선택" className="center-filters">
        {regions.map((name) => (
          <button type="button" key={name} aria-pressed={region === name} onClick={() => setRegion(name)}>{name}</button>
        ))}
      </div>
      {children}

      <div className="center-directory-list">
        {visibleItems.length > 0 ? (
          visibleItems.map((item) => (
            <article key={item.code} className="center-directory-item">
              <div>
                <p className="center-directory-code">
                  {item.name.toLowerCase() === item.code.toLowerCase() ? item.region : `${item.code} · ${item.region}`}
                </p>
                <h2><Link href={`/centers/${encodeURIComponent(item.code)}`}
                  onClick={() => confirmSearch({ center: item.code })}>{item.name}</Link></h2>
                <p className="center-directory-address">{item.address || '센터 주소가 등록되지 않았습니다.'}</p>
                <p className="center-directory-stats">
                  <span>근무조 <b>{item.shiftCount}</b></span>
                  <span>노선 <b>{item.routeCount}</b></span>
                  <span>정류장 <b>{item.stopCount}</b></span>
                </p>
              </div>
              <div className="center-directory-actions">
                <Link href={`/stops?center=${encodeURIComponent(item.code)}`}
                  onClick={() => confirmSearch({ center: item.code })}>정류장 조회</Link>
                <a
                  href={getCenterHomepage(item.code)}
                  onClick={() => confirmSearch()}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label={`${item.name} 센터 공식 홈페이지 (새 탭)`}
                >
                  센터 공식 홈페이지 <span aria-hidden="true">↗</span>
                </a>
              </div>
            </article>
          ))
        ) : (
          <div className="content-empty-state">
            <strong>검색 결과가 없습니다.</strong>
            <p>지역을 전체로 바꾸거나 검색어를 줄여 보세요.</p>
          </div>
        )}
      </div>
    </section>
  );
}
