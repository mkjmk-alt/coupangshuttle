'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { passengerStopName } from './passengerStops.mjs';
import { directionTarget, directionsError, directionsOrigin, directionsUrl } from './directions.mjs';
import './directions.css';

type Point = { latitude: number; longitude: number };
type Provider = 'kakao' | 'naver' | 'google';
interface Props {
  stop: {
    Name: string;
    Address?: string;
    Latitude?: unknown;
    Longitude?: unknown;
    Remarks?: string;
    Info?: string;
    route?: string;
    'Route Name'?: string;
    fcCode?: string;
    'Center (EN)'?: string;
  };
  locate?: () => Promise<Point>;
  appName?: string;
  onDirections?: () => void;
}

const maps = [
  ['kakao', '카카오맵'],
  ['naver', '네이버 지도 앱'],
  ['google', 'Google 지도'],
] as const;

export function StopDirections(props: Props) {
  const [open, setOpen] = useState(false);
  const stop = { ...props.stop, Name: passengerStopName(props.stop) };
  return <>
    <button className="shuttle-directions" type="button" aria-haspopup="dialog"
      aria-label={stop.Name + ' 길찾기'} onClick={() => setOpen(true)}>
      <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor"
        strokeWidth="1.9" strokeLinejoin="round" strokeLinecap="round" aria-hidden="true">
        <path d="M10.6 3.4a2 2 0 0 1 2.8 0l7.2 7.2a2 2 0 0 1 0 2.8l-7.2 7.2a2 2 0 0 1-2.8 0l-7.2-7.2a2 2 0 0 1 0-2.8z" />
        <path d="M9 15v-4h7m-2.5-2.5L16 11l-2.5 2.5" />
      </svg>
      길찾기
    </button>
    {open && createPortal(<DirectionsDialog {...props} stop={stop}
      key={JSON.stringify([stop.Name, stop.Address, stop.Latitude, stop.Longitude, stop.Remarks, stop.Info])}
      close={() => setOpen(false)} />, document.body)}
  </>;
}

function DirectionsDialog({ stop, locate, appName, onDirections, close }: Props & { close: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const title = useId();
  const { point, name, address, query, centerUrl } = directionTarget(stop);
  const [origin, setOrigin] = useState<Point | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [triedNaver, setTriedNaver] = useState(false);

  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);

  async function selectOrigin() {
    if (busy) return;
    setError('');
    if (origin) {
      setOrigin(null);
      return;
    }
    setBusy(true);
    try {
      const current = await directionsOrigin(locate);
      if (ref.current?.open) setOrigin(current);
    } catch (reason) {
      if (ref.current?.open) setError(directionsError(reason));
    } finally {
      if (ref.current?.open) setBusy(false);
    }
  }

  function openMap(provider: Provider) {
    // Never expose the passenger's location in a page link or pass the route URL as a referrer.
    const url = directionsUrl(provider, stop, origin, appName || window.location.origin + '/');
    if (!url) return;
    setTriedNaver(provider === 'naver');
    const external = document.createElement('a');
    external.href = url;
    external.target = provider === 'naver' ? '_self' : '_blank';
    external.rel = 'noopener noreferrer';
    external.click();
    setOrigin(null);
    // A missing destination coordinate opens a search, not walking directions.
    if (point) onDirections?.();
  }

  return <dialog ref={ref} className="shuttle-directions-dialog" aria-labelledby={title}
    onCancel={event => { event.preventDefault(); event.stopPropagation(); close(); }}
    onClick={event => { if (event.target === ref.current) close(); }}>
    <div className="directions-body">
      <div className="directions-heading">
        <h2 id={title}>정류장 길찾기</h2>
        <button type="button" onClick={close}>닫기</button>
      </div>
      <div className="directions-destination">
        <strong>{name || '정류장'}</strong>
        {address && <p>{address}</p>}
      </div>
      {point ? <>
        <button type="button" className="directions-location" onClick={selectOrigin} disabled={busy}
          aria-pressed={Boolean(origin)}>
          {busy ? '현재 위치 확인 중…' : origin ? '현재 위치 사용 해제' : '현재 위치를 출발지로 사용'}
        </button>
        <p role="status" className={error ? 'directions-warning' : undefined}>
          {error && error + ' '}
          {origin ? '아래에서 지도를 선택하면 현재 위치와 도착지를 해당 지도에 전달합니다. 셔틀맵에는 위치를 저장하지 않습니다.'
            : '현재 위치를 사용하지 않아도 선택한 지도에서 출발지를 정할 수 있습니다.'}
        </p>
      </> : <p className="directions-warning" role="status">
        정확한 좌표를 확인할 수 없습니다. {query && (query === address ? '주소' : '정류장 이름') + '로 검색한 뒤 '}
        센터 공지에서 실제 탑승 지점을 확인해 주세요.
      </p>}
      {(point || query) && <div className="directions-choices">
        {maps.map(([provider, label]) => (!point && provider === 'naver') ? null : (
          <button type="button" key={provider} onClick={() => openMap(provider)} disabled={busy}>
            <strong>{label}</strong>
            <span>{!point ? '검색' : origin || provider !== 'kakao' ? '도보 길찾기' : '길찾기'} <span aria-hidden="true">↗</span></span>
          </button>
        ))}
      </div>}
      {!point && centerUrl && <a className="directions-center" href={centerUrl} target="_blank" rel="noopener noreferrer">
        센터 셔틀 안내 확인 <span aria-hidden="true">↗</span>
      </a>}
      {point && <p role="status" className={triedNaver ? 'directions-warning' : undefined}>
        {triedNaver ? '앱이 열리지 않나요? 카카오맵 또는 Google 지도를 선택해 보세요.' :
          '네이버 지도 앱이 없어도 카카오맵이나 Google 지도로 길을 찾을 수 있습니다.'}
      </p>}
    </div>
  </dialog>;
}
