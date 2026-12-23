'use client';

import { useSyncExternalStore } from 'react';
import { DepartureClock, DepartureRemaining } from '../shared/DepartureClock';
import { StopDirections } from '../shared/StopDirections';
import { formatCenterName } from '../utils/centerDisplay';
import {
  makePin, parsePin, resolvePin, samePin, type BoardingStop, type Pin, type PinCenter,
} from '../utils/pinnedStop';
import ShuttleIcon from './ShuttleIcon';
import styles from './pinnedStop.module.css';

const KEY = 'shuttle.pinned-stop';
const CHANGED = 'shuttle:pinned-stop';

function subscribe(refresh: () => void) {
  window.addEventListener('storage', refresh);
  window.addEventListener(CHANGED, refresh);
  return () => {
    window.removeEventListener('storage', refresh);
    window.removeEventListener(CHANGED, refresh);
  };
}

function read() {
  try { return localStorage.getItem(KEY); } catch { return null; }
}

export function usePinnedStop() {
  return parsePin(useSyncExternalStore(subscribe, read, () => null));
}

function save(pin: Pin | null) {
  try {
    if (pin) localStorage.setItem(KEY, JSON.stringify(pin));
    else localStorage.removeItem(KEY);
    window.dispatchEvent(new Event(CHANGED));
  } catch {
    window.alert('탑승지 설정을 변경하지 못했습니다. 브라우저의 사이트 데이터 저장 설정을 확인해 주세요.');
  }
}

export function PinButton({ pin, stop, center }: { pin: Pin | null; stop: BoardingStop; center?: PinCenter }) {
  const choice = makePin(stop);
  // Check the unfiltered route too, even when search hides one of two identical stops.
  if (!choice || !resolvePin(choice, center)) return null;
  const selected = samePin(pin, choice);
  const label = selected ? '고정 해제' : '탑승지 고정';
  return <button type="button" className={styles.pin} aria-pressed={selected}
    aria-label={choice.name + ' ' + label}
    title={selected ? '홈에서 내 탑승지 지우기' : '이 브라우저의 홈 화면에 한 곳만 고정됩니다'}
    onClick={() => save(selected ? null : choice)}>
    <ShuttleIcon name={selected ? 'check' : 'pin'} />{label}
  </button>;
}

interface CardProps {
  pin: Pin;
  center?: PinCenter;
  loading: boolean;
  failed: boolean;
  retry: () => void;
  open: (stop: BoardingStop) => void;
  onDirections: () => void;
}

export function PinnedStopCard({ pin, center, loading, failed, retry, open, onDirections }: CardProps) {
  const stop = !loading && !failed ? resolvePin(pin, center) : null;
  const name = formatCenterName(center?.center?.name || pin.center, pin.center);
  return <section className={styles.card} aria-label="내 탑승지">
    <div className={styles.details}>
      <div className={styles.heading}>
        <h2><ShuttleIcon name="pin" />내 탑승지</h2>
        <button type="button" onClick={() => save(null)} aria-label="내 탑승지 고정 해제">고정 해제</button>
      </div>
      <p>{name} · {pin.shift} · {pin.route}</p>
      <h3>{pin.name}</h3>
      {pin.address && <p>{pin.address}</p>}
    </div>
    {stop ? <>
      <div className={styles.clock}>
        <DepartureClock stops={[stop]}>
          <div className={styles.time}>
            <strong>{stop.Time.trim().padStart(5, '0')}</strong>
            <DepartureRemaining stop={stop} />
          </div>
        </DepartureClock>
      </div>
      <div className={styles.actions}>
        <button type="button" className={styles.open} onClick={() => open(stop)}>노선 보기</button>
        <StopDirections stop={stop} onDirections={onDirections} />
      </div>
    </> : <div className={styles.message} role="status">
      {loading ? '탑승 시각 확인 중…' : failed ? <>
        최신 시간표를 불러오지 못했습니다.
        <button type="button" className="route-retry" onClick={retry}>다시 시도</button>
      </> : '현재 시간표에서 탑승지를 확인할 수 없습니다. 센터 공지를 확인하고 다시 고정해 주세요.'}
    </div>}
  </section>;
}
