'use client';

import Link from 'next/link';
import { useState } from 'react';
import { getCenterRouteUrl } from '@/utils/centerDisplay';

interface ShiftRoutes {
  shift: string;
  routes: { route: string; stopCount: number }[];
}

export default function CenterShiftRoutes({ code, shifts }: { code: string; shifts: ShiftRoutes[] }) {
  const [choice, setChoice] = useState(shifts[0]?.shift ?? '');
  const selected = shifts.find(({ shift }) => shift === choice) ?? shifts[0];

  if (!selected) return <p>등록된 근무조와 노선이 없습니다.</p>;

  return (
    <section aria-label="근무조별 노선" className="center-shift-item center-shift-picker">
      <label htmlFor="center-shift">근무조 선택</label>
      <select id="center-shift" className="premium-input" value={selected.shift} onChange={(event) => setChoice(event.target.value)}>
        {shifts.map(({ shift }) => <option key={shift} value={shift}>{shift}</option>)}
      </select>
      <h2 aria-live="polite">{selected.shift} 노선 <span>{selected.routes.length}개</span></h2>
      {selected.routes.length > 0 ? (
        <ul>
          {selected.routes.map(({ route, stopCount }) => (
            <li key={route}>
              <Link className="center-route-link" href={getCenterRouteUrl(code, selected.shift, route)} prefetch={false}>
                <span>{route}</span><strong>{stopCount}개 정류장</strong>
              </Link>
            </li>
          ))}
        </ul>
      ) : <p>이 근무조에는 등록된 노선이 없습니다.</p>}
    </section>
  );
}
