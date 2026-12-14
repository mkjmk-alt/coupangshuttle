'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { Map, CustomOverlayMap, Polyline, ZoomControl, useKakaoLoader } from 'react-kakao-maps-sdk';
import type { ShuttleStop } from '../types/shuttle';

interface RouteMapInstance {
  setCenter(position: unknown): void;
  setLevel(level: number): void;
  setBounds(bounds: unknown, top: number, right: number, bottom: number, left: number): void;
  relayout(): void;
}

interface Props {
  stops: ShuttleStop[];
  connectStops: boolean;
  focused: number | null;
  onFocusStop: (index: number | null) => void;
}

function RouteMap({ stops, focused, onFocusStop, connectStops }: Props) {
  const [map, setMap] = useState<RouteMapInstance | null>(null);
  // Keep the complete route on first load. Nearby boarding stops can overlap when the center is far away.
  const [boardingRoute, setBoardingRoute] = useState<ShuttleStop[] | null>(null);
  const showBoarding = connectStops && stops.length > 2 && /^도착\s*[:：]/.test(stops[stops.length - 1].name)
    && !stops.slice(0, -1).some((stop) => /^도착\s*[:：]/.test(stop.name));
  const boardingOnly = showBoarding && boardingRoute === stops && focused === null;
  const container = useRef<HTMLDivElement>(null);
  const [loading, error] = useKakaoLoader({
    appkey: process.env.NEXT_PUBLIC_KAKAO_APP_KEY || '',
    libraries: ['services'],
  });

  const showStops = useCallback(() => {
    const maps = window.kakao?.maps;
    if (!map || !maps) return;
    const points = boardingOnly ? stops.slice(0, -1) : stops;
    const selected = stops.find((stop) => stop.index === focused);
    const first = selected ?? stops[0];
    if (selected || points.every((point) => point.lat === first.lat && point.lng === first.lng)) {
      map.setLevel(3);
      map.setCenter(new maps.LatLng(first.lat, first.lng));
      return;
    }
    const bounds = new maps.LatLngBounds();
    for (const stop of points) bounds.extend(new maps.LatLng(stop.lat, stop.lng));
    map.setBounds(bounds, 90, 46, 46, 46);
  }, [map, stops, focused, boardingOnly]);

  useEffect(() => {
    if (!map || !container.current) return;
    showStops();
    const observer = new ResizeObserver(() => {
      map.relayout();
      showStops();
    });
    observer.observe(container.current);
    return () => observer.disconnect();
  }, [map, showStops]);

  if (error) return <p className="route-no-stops" role="status">지도를 불러오지 못했습니다. 시간표에서 정류장과 주소를 확인해 주세요.</p>;
  if (loading) return <p className="route-no-stops" role="status">카카오 지도를 불러오는 중입니다.</p>;

  return (
    <div ref={container} className="h-full w-full">
      <Map
        center={{ lat: stops[0].lat, lng: stops[0].lng }}
        style={{ width: '100%', height: '100%' }}
        onCreate={(instance) => setMap(instance as RouteMapInstance)}
        level={7}
      >
        <ZoomControl position="RIGHT" />
        {connectStops && stops.length > 1 && (
          <Polyline path={stops.map(({ lat, lng }) => ({ lat, lng }))}
            strokeWeight={4} strokeColor="#008873" strokeOpacity={0.85} strokeStyle="shortdash" />
        )}
        {stops.map((stop) => {
          const active = focused === stop.index;
          return (
            <CustomOverlayMap
              key={stop.id}
              position={{ lat: stop.lat, lng: stop.lng }}
              yAnchor={1}
              zIndex={active ? 2 : 1}
              clickable
            >
              <button type="button" className="map-pin" aria-pressed={active}
                aria-label={`${stop.index}번 ${stop.name} ${stop.time} 시간표에서 보기`}
                onClick={() => onFocusStop(stop.index ?? null)}>
                {(active || !connectStops) && (
                  <span className="pin-bubble" style={active ? undefined : { color: stop.color }}>
                    {active ? `${stop.time} ${stop.name}` : stop.route}
                  </span>
                )}
                <span className="pin-marker" style={{ background: active ? "var(--coral)" : stop.color }}>
                  <span className="pin-number">{stop.index}</span>
                </span>
              </button>
            </CustomOverlayMap>
          );
        })}
      </Map>
      {connectStops && stops.length > 1 && <span className="route-line-note">점선은 정차 순서만 표시합니다.</span>}
      <div className="map-actions">
        {showBoarding && (
          <button type="button" className="map-reset" aria-pressed={boardingOnly}
            onClick={() => {
              setBoardingRoute(stops);
              onFocusStop(null);
              if (boardingOnly) showStops();
            }}>탑승지 보기</button>
        )}
        <button type="button" className="map-reset" onClick={() => {
          setBoardingRoute(null);
          onFocusStop(null);
          if (!boardingOnly && focused === null) showStops();
        }}>전체 보기</button>
      </div>
    </div>
  );
}

export default function KakaoMapWrapper(props: Props) {
  if (!props.stops.length) {
    return <p className="route-no-stops">표시할 정류장 좌표가 없습니다. 시간표와 센터 공지를 확인해 주세요.</p>;
  }
  if (!process.env.NEXT_PUBLIC_KAKAO_APP_KEY) {
    return <p className="route-no-stops">지도 연결을 확인하고 있습니다. 시간표에서 정류장과 주소를 확인해 주세요.</p>;
  }
  return <RouteMap {...props} />;
}
