import { passengerNote, passengerStopName } from '../../shared/passengerStops.mjs';
import { DepartureClock, DepartureRemaining } from '../../shared/DepartureClock';
import { useRef, useState, type CSSProperties, type ReactNode } from 'react';
import type { DisplayStop } from './types';
import { formatDistance } from './services/nearbyStops';
import { displayName, matches, stopNotice, timetableSwipe } from './services/routeView.mjs';
import { getCurrentLocation, openDirections } from './services/device';
import { StopDirections } from '../../shared/StopDirections';
import { stopPhotoUrl } from './services/stopPhoto.mjs';
import { shuttleCoordinates } from './services/mapProvider.mjs';
import { Sheet } from './RoutePicker';
import { Icon } from './Icon';
import StopPhotoViewer from './StopPhotoViewer';

export function filterStops(stops: DisplayStop[], query: string) {
  if (!query.trim()) return stops;
  return stops.filter(stop => matches(query, stop.Name, stop.Address, stop.Remarks, stop.Info,
    stop.Shift, stop['Route Name'], stop.compare?.centerName, stop.Time));
}

function label(stop: DisplayStop) {
  const center = stop.compare && displayName(stop.compare.centerName, stop.compare.centerCode);
  return [center, stop.Shift, stop['Route Name']].filter(Boolean).join(' · ');
}

export function Timetable({ stops, onPick, showRoute = false, limit = 40 }: {
  stops: DisplayStop[]; onPick: (items: DisplayStop[]) => void; showRoute?: boolean; limit?: number;
}) {
  const [count, setCount] = useState(limit);
  return <>
    <DepartureClock stops={stops}>
      <ol className={showRoute ? 'stop-list' : 'stop-list timeline'}>
        {stops.slice(0, count).map((stop, index) => (
          <li key={`${index}-${stop.Name}-${stop.Time}`} style={{ '--route-color': stop.color } as CSSProperties}>
            <button onClick={() => onPick([stop])}>
              <span className={stop.color ? "number colored" : "number"}>{stop.Order ?? index + 1}</span>
              <span className="stop-name">
                <strong>{passengerStopName(stop)}</strong>
                <DepartureRemaining stop={stop} />
                {showRoute && <small className="tag">{label(stop)}</small>}
                <small>{stop.Address || '주소 미등록'}</small>
                {(stopNotice(stop) || !shuttleCoordinates(stop.Latitude, stop.Longitude)) &&
                  <small className="warning">{stopNotice(stop) || '위치 확인 필요'}</small>}
                {typeof stop.distanceMeters === 'number' && <small className="distance">{formatDistance(stop.distanceMeters)}</small>}
              </span>
              <time>{stop.Time || '미확인'}</time>
              <Icon name="right" />
            </button>
          </li>
        ))}
      </ol>
    </DepartureClock>
    {stops.length > count && <button className="load-more" onClick={() => setCount(count + limit)}>
      정류장 더 보기 · {count} / {stops.length}<Icon name="chevron" />
    </button>}
  </>;
}

export function TimetablePanel({ stops, single, comparing, open, onChange, onPick, locationNote }: {
  stops: DisplayStop[]; single: boolean; comparing: boolean; open: boolean;
  onChange: (open: boolean) => void; onPick: (stops: DisplayStop[]) => void; locationNote: ReactNode;
}) {
  const start = useRef<number | null>(null);
  const swiped = useRef(false);
  const first = stops[0]?.Time;
  const last = stops[stops.length - 1]?.Time;

  return <section className="timetable-panel">
    <button className="timetable-handle" aria-controls="map-timetable" aria-expanded={open}
      onPointerDown={event => {
        if (!event.isPrimary || event.button !== 0) return;
        swiped.current = false;
        start.current = event.clientY;
        event.currentTarget.setPointerCapture(event.pointerId);
      }}
      onPointerCancel={() => { start.current = null; }}
      onPointerUp={event => {
        if (!event.isPrimary || start.current === null) return;
        const next = timetableSwipe(start.current, event.clientY);
        start.current = null;
        if (next !== null) {
          swiped.current = true;
          onChange(next);
        }
      }}
      onClick={event => {
        if (!swiped.current || event.detail === 0) onChange(!open);
        swiped.current = false;
      }}>
      <Icon name="clock" />
      <strong>{comparing ? '시간순 비교' : '정류장 시간표'} <em>{stops.length}곳</em></strong>
      {single && first && last && stops.length > 1 && <span>{first} – {last}</span>}
      <Icon name="chevron" />
    </button>
    <div id="map-timetable" inert={!open}>
      {locationNote}
      <Timetable stops={stops} onPick={onPick} showRoute={!single} />
      {single && !locationNote && stops.length > 1 && <p className="inline-note">점선은 정류장 순서를 표시하며 실제 주행 경로와 다를 수 있어요.</p>}
      <p className="disclaimer"><Icon name="info" />탑승 전 소속 센터의 최신 공지를 확인하세요.</p>
    </div>
  </section>;
}

export function StopSheet({ items, onDismiss, onSelect, onShare, onCopy, onRoute }: {
  items: DisplayStop[]; onDismiss: () => void; onSelect: (items: DisplayStop[]) => void;
  onShare: (stop: DisplayStop) => void; onCopy: (stop: DisplayStop) => void; onRoute: (stop: DisplayStop) => void;
}) {
  const [showPhoto, setShowPhoto] = useState(false);
  if (items.length > 1) return <Sheet title={`이 위치의 정류장 · ${items.length}곳`} onDismiss={onDismiss}>
    <div className="sheet-scroll"><Timetable key={items.length} stops={items} showRoute onPick={onSelect} /></div>
  </Sheet>;
  const stop = items[0];
  const photo = stopPhotoUrl(stop['Image URL']);
  const valid = shuttleCoordinates(stop.Latitude, stop.Longitude);
  const note = passengerNote(stop);
  const diagnostic = note && /위치이상|좌표 없음|간격 너무 멂|현실 불가능한 속도|센터와 너무 멂/.test(note);
  return <Sheet title="정류장 상세" onDismiss={onDismiss}>
    <div className="sheet-scroll stop-info">
      <p className="tag">{label(stop)}</p>
      <div className="line-title"><h3>{passengerStopName(stop)}</h3><time>{stop.Time || '미확인'}</time></div>
      <DepartureClock stops={[stop]}><DepartureRemaining stop={stop} /></DepartureClock>
      <p>{stop.Address || '주소 미등록'}</p>
      {!valid && <p className="warning">위치를 확인할 수 없어요. {stop.Address ? '주소' : '정류장 이름'}로 지도를 검색한 뒤 센터 공지와 대조해 주세요.</p>}
      {diagnostic ? <details className="stop-note">
        <summary>{valid ? '탑승 위치 확인이 필요해요' : '위치 점검 내역'}</summary><p>{note}</p>
      </details> : note && <p className="stop-note">{note}</p>}
      <div className="stop-tools">
        <StopDirections stop={stop} locate={getCurrentLocation} appName="com.mkjmkalt.logisticsshuttlemap" />
        {stop.Address && <button onClick={() => onCopy(stop)}><Icon name="copy" />주소 복사</button>}
        {stopNotice(stop) !== '운행 확인 필요' &&
          <button onClick={() => openDirections(stop)}><Icon name="external" />{valid ? (stopNotice(stop) ? '참고 위치 보기' : '지도 열기') : '지도 검색'}</button>}
        <button onClick={() => onShare(stop)}><Icon name="share" />공유</button>
        {photo && <button aria-haspopup="dialog" onClick={() => setShowPhoto(true)}>
          <Icon name="photo" />정류장 사진
        </button>}
      </div>
      <button className="primary" onClick={() => onRoute(stop)}><Icon name="route" />이 노선 지도 보기</button>
    </div>
    {showPhoto && photo && <StopPhotoViewer key={photo} src={photo} name={stop.Name}
      time={stop.Time} onDismiss={() => setShowPhoto(false)} />}
  </Sheet>;
}
