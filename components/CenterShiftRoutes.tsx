'use client';

import Link from 'next/link';
import { useId, useState } from 'react';
import { getCenterRouteUrl, normalizeCenterSearch } from '@/utils/centerDisplay';
import ShuttleIcon from './ShuttleIcon';
import { useSearchOutcome, useSiteInsights, useTrafficView } from './SiteInsights';

interface Timetable {
  route: string;
  sourceDeparture?: string;
  notice: string;
  hasMap: boolean;
  stops: { name: string; address: string; time: string; locationWarning?: string }[];
}

interface ShiftRoutes {
  shift: string;
  routes: Timetable[];
}

function StopName({ name }: { name: string }) {
  return name.split(/(맞은편|건너편|반대편|\d+번\s*출구)/g).map((part, index) =>
    index % 2 ? <em key={index}>{part}</em> : part,
  );
}

function RouteTimetable({ code, shift, timetable, single, open, onToggle, confirmSearch }: {
  code: string; shift: string; timetable: Timetable; single: boolean; open: boolean; onToggle: () => void;
  confirmSearch: ReturnType<typeof useSearchOutcome>;
}) {
  const { route, notice, hasMap, stops, sourceDeparture } = timetable;
  const panelId = useId();
  const { traffic, track, search } = useSiteInsights();
  const target = { center: code, shift, route };
  const returnTrip = /퇴근\s*(?:편도|만\s*운행|노선|-센터환승)/.test(`${shift} · ${route}`);
  const title = `${route}${route.endsWith('노선') ? '' : ' 노선'} 시간표`;

  return (
    <section className="center-timetable" aria-label={title}>
      <div className="center-timetable-title">
        <h2>
          {single ? title : (
            <button type="button" aria-expanded={open} aria-controls={panelId} onClick={() => {
              if (!open && stops.length) {
                confirmSearch(target);
                void track('routeRank', JSON.stringify([code, shift, route]));
                search({ kind: 'open', target });
              }
              onToggle();
            }}>
              {title} <ShuttleIcon name="down" />
            </button>
          )}
        </h2>
        {single && <span>{shift}</span>}
      </div>
      <div className="center-timetable-meta">
        <span>{returnTrip ? '퇴근 셔틀' : '운행 순서'} · 정류장 {stops.length}곳</span>
        <Link className="center-route-link" href={getCenterRouteUrl(code, shift, route)}
          onClick={() => { confirmSearch(target); traffic('stops'); }}
          prefetch={false} aria-label={`${shift} ${route} 정류장 상세 보기`}>정류장 상세 보기</Link>
      </div>
      <div id={panelId} hidden={!open}>
        {open && (
          <>
            {notice && <p role="note" className="center-route-notice">{notice}</p>}
            {stops.length ? (
              <ol className="center-timeline">
                {stops.map(({ time, name, address, locationWarning }, index) => (
                  <li key={index}>
                    {time ? <time dateTime={time}>{time}</time> : (
                      <span className="center-time-missing">{sourceDeparture ? '확인 필요' : '미확인'}</span>
                    )}
                    <div>
                      <b><StopName name={name} /></b>
                      <small>
                        {sourceDeparture && index === 0 && (
                          <><strong>센터 출발 원문 {sourceDeparture} · 공지 확인</strong><br /></>
                        )}
                        {address}
                      </small>
                      {locationWarning && (
                        <div className="center-location-warning" role="note">
                          {locationWarning}{' '}
                          <Link href={`/contact?${new URLSearchParams({
                            center: code, shift, route, order: String(index + 1), stop: name,
                          })}#report`} prefetch={false}>오류 제보</Link>
                        </div>
                      )}
                    </div>
                  </li>
                ))}
              </ol>
            ) : <p>등록된 정류장이 없습니다.</p>}
            {hasMap && (
              <Link className="center-map-link" prefetch={false}
                onClick={() => { confirmSearch(target); traffic('map'); }}
                href={`/?${new URLSearchParams({ center: code, shift, route })}#route-results`}>
                <ShuttleIcon name="map" />
                {returnTrip || notice ? '지도에서 정류장 보기' : '지도에서 탑승 위치 보기'}
              </Link>
            )}
            <p className="center-timetable-help">탑승 전 소속 센터의 최신 공지를 확인해 주세요.</p>
          </>
        )}
      </div>
    </section>
  );
}

export default function CenterShiftRoutes({ code, shifts }: { code: string; shifts: ShiftRoutes[] }) {
  useTrafficView('detail', code);
  const { traffic } = useSiteInsights();
  const [choice, setChoice] = useState(shifts[0]?.shift ?? '');
  const [query, setQuery] = useState('');
  const [expanded, setExpanded] = useState<string[] | null>(null);
  const selected = shifts.find(({ shift }) => shift === choice) ?? shifts[0];
  const filter = normalizeCenterSearch(query);
  const routes = selected?.routes.filter(({ route }) => normalizeCenterSearch(route).includes(filter)) ?? [];
  const confirmSearch = useSearchOutcome('route', query, routes.length > 0, Boolean(selected));

  if (!selected) return <p>등록된 근무조와 노선이 없습니다.</p>;

  const multiple = shifts.length > 1 || selected.routes.length > 1;
  // The most recently opened timetable is the destination of the footer link.
  const openRoutes = expanded ?? routes.slice(0, 1).map(item => item.route);
  const activeRoute = openRoutes.at(-1);

  function toggleRoute(route: string) {
    setExpanded(openRoutes.includes(route)
      ? openRoutes.filter(name => name !== route)
      : [...openRoutes, route]);
  }

  return (
    <section aria-label="근무조별 노선" className="center-shift-picker">
      {multiple && (
        <>
          <h2>근무조별 노선</h2>
          {shifts.length > 1 && (
            <div role="group" aria-label="근무조 선택" className="center-filters">
              {shifts.map(({ shift }) => (
                <button type="button" key={shift} aria-pressed={selected.shift === shift}
                  onClick={() => { setChoice(shift); setQuery(''); setExpanded(null); }}>{shift}</button>
              ))}
            </div>
          )}
          <div className="center-route-search">
            <input type="search" className="premium-input" aria-label="노선명 검색" placeholder="노선명 검색"
              value={query} onChange={(event) => { setQuery(event.target.value); setExpanded(null); }} />
            <Link href={getCenterRouteUrl(code, 'all', 'all')} onClick={() => traffic('stops')}>정류장명으로 찾기</Link>
          </div>
          <p className="center-route-count" aria-live="polite">{selected.shift} 노선 {routes.length}개</p>
        </>
      )}
      {routes.length > 0 ? routes.map(timetable => (
        <RouteTimetable key={timetable.route}
          code={code} shift={selected.shift} timetable={timetable}
          single={routes.length === 1} open={openRoutes.includes(timetable.route)}
          onToggle={() => toggleRoute(timetable.route)} confirmSearch={confirmSearch} />
      )) : <p>{filter ? '일치하는 노선이 없습니다.' : '이 근무조에는 등록된 노선이 없습니다.'}</p>}
      <div className="center-detail-actions">
        <Link href={getCenterRouteUrl(code, selected.shift, activeRoute ?? 'all')} prefetch={false}
          onClick={() => {
            confirmSearch(activeRoute ? { center: code, shift: selected.shift, route: activeRoute } : undefined);
            traffic('stops');
          }}>
          {activeRoute ?? `${selected.shift} 전체`} 정류장 조회
        </Link>
      </div>
    </section>
  );
}
