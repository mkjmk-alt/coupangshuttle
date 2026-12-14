'use client';

import Link from 'next/link';
import { useState } from 'react';
import { getCenterRouteUrl, normalizeCenterSearch } from '@/utils/centerDisplay';

interface ShiftRoutes {
  shift: string;
  routes: { route: string; stopCount: number }[];
}

export default function CenterShiftRoutes({ code, shifts }: { code: string; shifts: ShiftRoutes[] }) {
  const [choice, setChoice] = useState(shifts[0]?.shift ?? '');
  const [query, setQuery] = useState('');
  const selected = shifts.find(({ shift }) => shift === choice) ?? shifts[0];

  if (!selected) return <p>등록된 근무조와 노선이 없습니다.</p>;

  const routes = selected.routes.filter(({ route }) => normalizeCenterSearch(route).includes(normalizeCenterSearch(query)));

  return (
    <section aria-label="근무조별 노선" className="center-shift-item center-shift-picker">
      <h2>근무조별 노선</h2>
      <div role="group" aria-label="근무조 선택" className="center-filters">
        {shifts.map(({ shift }) => (
          <button type="button" key={shift} aria-pressed={selected.shift === shift}
            onClick={() => { setChoice(shift); setQuery(''); }}>{shift}</button>
        ))}
      </div>
      <div className="center-route-search">
        <input type="search" className="premium-input" aria-label="노선명 검색" placeholder="노선명 검색"
          value={query} onChange={(event) => setQuery(event.target.value)} />
        <Link href={getCenterRouteUrl(code, 'all', 'all')}>정류장명으로 찾기</Link>
      </div>
      <h2 aria-live="polite">{selected.shift} 노선 <span>{routes.length}개</span></h2>
      {routes.length > 0 ? (
        <ul>
          {routes.map(({ route, stopCount }) => (
            <li key={route}>
              <Link className="center-route-link" href={getCenterRouteUrl(code, selected.shift, route)} prefetch={false}>
                <span>{route}</span><strong>{stopCount}개 정류장</strong>
              </Link>
            </li>
          ))}
        </ul>
      ) : <p>{query ? '일치하는 노선이 없습니다.' : '이 근무조에는 등록된 노선이 없습니다.'}</p>}
    </section>
  );
}
