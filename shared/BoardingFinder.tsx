'use client';

import { useEffect, useId, useMemo, useRef, useState, type ComponentType, type Ref } from 'react';
import { findBoardings, prepareBoardingSearch } from './boardingSearch.mjs';
import './boarding.css';

interface Boarding {
  center: string;
  shift: string;
  route: string;
  time: string;
  name: string;
  address: string;
  rank: number;
}

export interface BoardingSearchState {
  query: string;
  matched: boolean;
  ready: boolean;
  failed: boolean;
  confirm: Ref<(result: Pick<Boarding, 'center' | 'shift' | 'route'>) => void>;
}

interface Props {
  version: string;
  base?: string;
  centers: Record<string, { center?: { name?: string }; shifts?: Record<string, object> }>;
  onSelect: (selection: Boarding) => void;
  SearchObserver?: ComponentType<BoardingSearchState>;
}

const pageSize = 12;
export function BoardingFinder({ version, base = '', centers, onSelect, SearchObserver }: Props) {
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const confirmSearch = useRef<((result: Pick<Boarding, 'center' | 'shift' | 'route'>) => void) | null>(null);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [limit, setLimit] = useState(pageSize);
  const [onlyExact, setOnlyExact] = useState(false);
  const [shift, setShift] = useState('');
  const [loaded, setLoaded] = useState<{ url: string; rows: ReturnType<typeof prepareBoardingSearch> | null }>();
  const url = base.replace(/\/$/, '') + '/data/boarding.json?v=' + encodeURIComponent(version);
  const eligible = query.replace(/\s/g, '').length >= 2;
  const active = loaded?.url === url ? loaded : undefined;

  useEffect(() => {
    if (!open || active || !eligible) return;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 15000);
    let disposed = false;
    fetch(url, { signal: controller.signal, cache: 'no-cache' })
      .then(response => {
        if (!response.ok) throw new Error('Search unavailable');
        return response.json();
      })
      .then(data => {
        if (!disposed) setLoaded({ url, rows: prepareBoardingSearch(data, version) });
      })
      .catch(() => { if (!disposed) setLoaded({ url, rows: null }); })
      .finally(() => clearTimeout(timeout));
    return () => {
      disposed = true;
      clearTimeout(timeout);
      controller.abort();
    };
  }, [url, open, eligible, active, version]);

  const matches = useMemo<Boarding[]>(() => active?.rows && eligible
    ? findBoardings(active.rows, query).filter((row: Boarding) => {
        const routes = centers[row.center]?.shifts?.[row.shift];
        return routes && Object.hasOwn(routes, row.route);
      }) : [], [active, centers, query, eligible]);
  const exact = matches.filter(row => !row.rank);
  const scope = onlyExact ? exact : matches;
  const shifts = Array.from(new Set(scope.map(row => row.shift)));
  const results = shift ? scope.filter(row => row.shift === shift) : scope;
  const count = new Set(results.map(row => row.center)).size;

  return (
    <section className="boarding-finder" aria-label="정류장으로 센터 찾기">
      {SearchObserver && <SearchObserver query={query} matched={matches.length > 0}
        ready={open && eligible && !!active?.rows} failed={active?.rows === null} confirm={confirmSearch} />}
      <button className="boarding-toggle" type="button" aria-expanded={open} aria-controls={id}
        onClick={() => {
          setOpen(!open);
          if (!open) requestAnimationFrame(() => input.current?.focus());
        }}>
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
          <path d="M20 10c0 5-8 12-8 12S4 15 4 10a8 8 0 1 1 16 0Z"/><circle cx="12" cy="10" r="2.6"/>
        </svg>
        정류장으로 센터 찾기 <span aria-hidden="true">{open ? '−' : '＋'}</span>
      </button>
      <div id={id} hidden={!open} className="boarding-panel">
        <input ref={input} type="search" aria-label="전체 센터의 정류장명 또는 주소" placeholder="예) 소사역 1번 출구, 신림동"
          value={query} maxLength={80} onChange={event => {
            setQuery(event.target.value);
            setLimit(pageSize);
            setOnlyExact(false);
            setShift('');
          }} />
        {!eligible ? <p>타려는 정류장이나 주소를 두 글자 이상 입력하세요.</p>
          : !active ? <p role="status">전체 센터의 승차 정보를 불러오고 있어요.</p>
          : !active.rows ? <p role="alert">검색 자료를 불러오지 못했습니다. 네트워크와 자료 갱신 상태를 확인해 주세요.
              <button className="boarding-more" type="button" onClick={() => {
                setLoaded(undefined);
              }}>다시 시도</button></p>
          : !matches.length ? <p role="status">일치하는 승차 정류장이 없습니다. 역 이름이나 동 이름으로 검색해 보세요.</p>
          : <>
            <div className="boarding-filters">
              <strong role="status">센터 {count}곳 · 승차 정보 {results.length}건</strong>
              <select aria-label="검색 결과 근무조" value={shift} onChange={event => {
                setShift(event.target.value);
                setLimit(pageSize);
              }}>
                <option value="">모든 근무조</option>
                {shifts.map(value => <option key={value} value={value}>{value}</option>)}
              </select>
            </div>
            {!!exact.length && exact.length < matches.length && <label>
              <input type="checkbox" checked={onlyExact} onChange={event => {
                setOnlyExact(event.target.checked);
                setLimit(pageSize);
                setShift('');
              }} />정류장명이 정확히 일치하는 곳만
            </label>}
            <p>출근편 기준입니다. 같은 이름이라도 탑승 방향과 주소가 다를 수 있으니 센터 공지를 확인하세요.</p>
            <ul>
              {results.slice(0, limit).map((row, i) => (
                <li key={i}>
                  <button type="button" onClick={() => {
                    confirmSearch.current?.({ center: row.center, shift: row.shift, route: row.route });
                    setOpen(false);
                    onSelect(row);
                  }}>
                    <b>{row.time || '미확인'}</b>
                    <span>
                      <strong>{centers[row.center]?.center?.name || row.center}</strong>
                      <span>{row.shift} · {row.route}</span>
                      <span>{row.name}</span>
                      {!!row.address && <small>{row.address}</small>}
                    </span>
                    <span aria-hidden="true">›</span>
                  </button>
                </li>
              ))}
            </ul>
            {results.length > limit && <button className="boarding-more" type="button"
              onClick={() => setLimit(limit + pageSize)}>결과 더 보기 ({limit}/{results.length})</button>}
          </>}
      </div>
    </section>
  );
}
