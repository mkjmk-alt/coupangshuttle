'use client';

import { createContext, useContext, useSyncExternalStore, type ReactNode } from 'react';
import { DAY_MINUTES, departureLabel, departureMinute, koreaMinute, minutesUntil } from './departureTime.mjs';
import './departure-clock.css';

type Stop = { Name: string; Time: string; timeNeedsCheck?: boolean; sourceDeparture?: unknown };
type Clock = { minute: number; day: number };
const Context = createContext<Clock | null>(null);

function subscribe(refresh: () => void) {
  let timer: number;
  function tick() {
    window.clearTimeout(timer);
    if (document.hidden) return;
    refresh();
    timer = window.setTimeout(tick, 60000 - Date.now() % 60000 + 25);
  }
  document.addEventListener('visibilitychange', tick);
  window.addEventListener('pageshow', tick);
  tick();
  return () => {
    document.removeEventListener('visibilitychange', tick);
    window.removeEventListener('pageshow', tick);
    window.clearTimeout(timer);
  };
}

// The selected day follows the passenger into the stop sheet and other timetables in this tab.
let selectedDay: number | null = null;
const choices = new Set<() => void>();
function subscribeChoice(refresh: () => void) {
  choices.add(refresh);
  return () => { choices.delete(refresh); };
}
function chooseDay(value: number) {
  selectedDay = value;
  choices.forEach(refresh => refresh());
}
const snapshot = () => koreaMinute(Date.now());
const serverSnapshot = () => null;

export function DepartureClock({ stops, children }: { stops: Stop[]; children: ReactNode }) {
  const minute = useSyncExternalStore(subscribe, snapshot, serverSnapshot);
  const choice = useSyncExternalStore(subscribeChoice, () => selectedDay, serverSnapshot);
  const today = minute === null ? 0 : Math.floor(minute / DAY_MINUTES);
  // A selection of tomorrow becomes today when midnight passes.
  const day = choice === today + 1 ? choice : today;
  const enabled = minute !== null && stops.some(stop => departureMinute(stop) !== null);
  return <Context.Provider value={enabled ? { minute, day } : null}>
    {enabled && <div className="departure-clock">
      <span>한국 시간 · 시간표 기준</span>
      <div role="group" aria-label="출발 예정일">
        {['오늘', '내일'].map((label, i) =>
          <button type="button" key={label} aria-pressed={day === today + i}
            onClick={() => chooseDay(today + i)}>{label}</button>)}
      </div>
    </div>}
    {children}
  </Context.Provider>;
}

export function DepartureRemaining({ stop }: { stop: Stop }) {
  const clock = useContext(Context);
  if (typeof stop.sourceDeparture === 'string' && stop.sourceDeparture) {
    return <span className="departure-remaining check">센터 출발 원문 {stop.sourceDeparture} · 공지 확인</span>;
  }
  if (!clock) return null;
  const value = minutesUntil(stop, clock.minute, clock.day);
  if (value === null) return null;
  return <span className={'departure-remaining ' + (value < 0 ? 'past' : value <= 10 ? 'soon' : '')}>
    {clock.day > Math.floor(clock.minute / DAY_MINUTES) ? '내일 ' : ''}{departureLabel(value)}
  </span>;
}
