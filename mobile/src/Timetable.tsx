import { useState, type CSSProperties } from 'react';
import type { DisplayStop } from './types';
import { formatDistance } from './services/nearbyStops';
import { displayName, matches } from './services/routeView.mjs';
import { openDirections, openExternal } from './services/device';
import { shuttleCoordinates } from './services/mapProvider.mjs';
import { Sheet } from './RoutePicker';
import { Icon } from './Icon';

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
    <ol className={showRoute ? 'stop-list' : 'stop-list timeline'}>
      {stops.slice(0, count).map((stop, index) => (
        <li key={`${index}-${stop.Name}-${stop.Time}`} style={{ '--route-color': stop.color } as CSSProperties}>
          <button onClick={() => onPick([stop])}>
            <span className={stop.color ? "number colored" : "number"}>{stop.Order ?? index + 1}</span>
            <span className="stop-name">
              <strong>{stop.Name}</strong>
              {showRoute && <small className="tag">{label(stop)}</small>}
              <small>{stop.Address || '주소 미등록'}</small>
              {!shuttleCoordinates(stop.Latitude, stop.Longitude) && <small className="warning">위치 확인 필요</small>}
              {typeof stop.distanceMeters === 'number' && <small className="distance">{formatDistance(stop.distanceMeters)}</small>}
            </span>
            <time>{stop.Time || '미확인'}</time>
            <Icon name="right" />
          </button>
        </li>
      ))}
    </ol>
    {stops.length > count && <button className="load-more" onClick={() => setCount(count + limit)}>
      정류장 더 보기 · {count} / {stops.length}<Icon name="chevron" />
    </button>}
  </>;
}

export function StopSheet({ items, onDismiss, onSelect, onShare, onCopy, onRoute }: {
  items: DisplayStop[]; onDismiss: () => void; onSelect: (items: DisplayStop[]) => void;
  onShare: (stop: DisplayStop) => void; onCopy: (stop: DisplayStop) => void; onRoute: (stop: DisplayStop) => void;
}) {
  if (items.length > 1) return <Sheet title={`이 위치의 정류장 · ${items.length}곳`} onDismiss={onDismiss}>
    <div className="sheet-scroll"><Timetable key={items.length} stops={items} showRoute onPick={onSelect} /></div>
  </Sheet>;
  const stop = items[0];
  const photo = stop['Image URL'];
  const valid = shuttleCoordinates(stop.Latitude, stop.Longitude);
  const note = stop.Remarks || stop.Info;
  const diagnostic = note && /위치이상|좌표 없음|간격 너무 멂|현실 불가능한 속도|센터와 너무 멂/.test(note);
  return <Sheet title="정류장 상세" onDismiss={onDismiss}>
    <div className="sheet-scroll stop-info">
      <p className="tag">{label(stop)}</p>
      <div className="line-title"><h3>{stop.Name}</h3><time>{stop.Time || '미확인'}</time></div>
      <p>{stop.Address || '주소 미등록'}</p>
      {!valid && <p className="warning">위치를 확인할 수 없어요. {stop.Address ? '주소' : '정류장 이름'}로 지도를 검색한 뒤 센터 공지와 대조해 주세요.</p>}
      {diagnostic ? <details className="stop-note">
        <summary>{valid ? '탑승 위치 확인이 필요해요' : '위치 점검 내역'}</summary><p>{note}</p>
      </details> : note && <p className="stop-note">{note}</p>}
      <div className="stop-tools">
        {stop.Address && <button onClick={() => onCopy(stop)}><Icon name="copy" />주소 복사</button>}
        <button onClick={() => openDirections(stop)}><Icon name="external" />{valid ? '지도 열기' : '지도 검색'}</button>
        <button onClick={() => onShare(stop)}><Icon name="share" />공유</button>
        {typeof photo === 'string' && photo.startsWith('https://coufc.coupang.com/api/file/') &&
          <button onClick={() => openExternal(photo)}><Icon name="photo" />정류장 사진</button>}
      </div>
      <button className="primary" onClick={() => onRoute(stop)}><Icon name="route" />이 노선 지도 보기</button>
    </div>
  </Sheet>;
}
