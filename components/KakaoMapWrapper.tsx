'use client';

import { useSiteInsights } from './SiteInsights';
import type { MapStatus } from '@/utils/mapHealth';
import dynamic from 'next/dynamic';
import { Component, useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { Map, CustomOverlayMap, Polyline, ZoomControl, useKakaoLoader } from 'react-kakao-maps-sdk';
import RouteMapPin, { type RouteLayerProps, type RouteMapProps } from './RouteMapPin';
import { hasBoardingView, kakaoAvailable, routeViewport } from './routeMapView.mjs';
import type { ShuttleStop } from '../types/shuttle';

const OpenStreetRouteMap = dynamic(() => import('./OpenStreetRouteMap'), {
  ssr: false,
  loading: () => <p className="route-no-stops" role="status">대체 지도를 불러오는 중입니다.</p>,
});
const key = process.env.NEXT_PUBLIC_KAKAO_APP_KEY?.trim();

interface RouteMapInstance {
  setCenter(position: unknown): void;
  setLevel(level: number): void;
  setBounds(bounds: unknown, top: number, right: number, bottom: number, left: number): void;
  relayout(): void;
}

// Keep an SDK initialization failure local to the map, leaving the selected route and timetable intact.
class KakaoBoundary extends Component<{ children: ReactNode; fallback: ReactNode; onFailure: () => void }> {
  state = { failed: false };
  componentDidCatch() { this.props.onFailure(); }
  static getDerivedStateFromError() { return { failed: true }; }
  render() { return this.state.failed ? this.props.fallback : this.props.children; }
}

function KakaoLayer({ stops, focused, onFocusStop, connectStops, boardingOnly, fitRequest, onStatus }: RouteLayerProps & {
  onStatus: (status: MapStatus) => void;
}) {
  const [map, setMap] = useState<RouteMapInstance | null>(null);
  const container = useRef<HTMLDivElement>(null);
  const [loading, error] = useKakaoLoader({ appkey: key || '', libraries: ['services'] });

  useEffect(() => {
    if (map) return;
    if (error || (!loading && !kakaoAvailable(window.kakao?.maps))) {
      onStatus('error');
      return;
    }
    // An unauthorized domain or blocked SDK may never complete the Kakao loader callback.
    const timeout = window.setTimeout(() => onStatus('timeout'), 8000);
    return () => window.clearTimeout(timeout);
  }, [loading, error, map, onStatus]);

  useEffect(() => {
    const maps = window.kakao?.maps;
    if (!map || !maps || !container.current) return;
    const showStops = () => {
      try {
        map.relayout();
        const { points, single } = routeViewport(stops, focused, boardingOnly);
        if (single) {
          map.setLevel(3);
          map.setCenter(new maps.LatLng(points[0].lat, points[0].lng));
          onStatus('ready');
          return;
        }
        const bounds = new maps.LatLngBounds();
        for (const stop of points) bounds.extend(new maps.LatLng(stop.lat, stop.lng));
        map.setBounds(bounds, 90, 46, 46, 46);
        onStatus('ready');
      } catch {
        onStatus('error');
      }
    };
    showStops();
    const observer = new ResizeObserver(showStops);
    observer.observe(container.current);
    return () => observer.disconnect();
  }, [map, stops, focused, boardingOnly, fitRequest, onStatus]);

  if (loading || error || !kakaoAvailable(window.kakao?.maps)) {
    return <p className="route-no-stops" role="status">카카오 지도를 불러오는 중입니다.</p>;
  }
  return (
    <div ref={container} className="h-full w-full">
      <Map center={{ lat: stops[0].lat, lng: stops[0].lng }} style={{ width: '100%', height: '100%' }}
        onCreate={(instance) => setMap(instance as RouteMapInstance)} level={7}>
        <ZoomControl position="RIGHT" />
        {connectStops && stops.length > 1 && (
          <Polyline path={stops.map(({ lat, lng }) => ({ lat, lng }))}
            strokeWeight={4} strokeColor="#008873" strokeOpacity={0.85} strokeStyle="shortdash" />
        )}
        {stops.map((stop) => (
          <CustomOverlayMap key={stop.id} position={{ lat: stop.lat, lng: stop.lng }}
            yAnchor={1} zIndex={focused === stop.index ? 2 : 1} clickable>
            <RouteMapPin stop={stop} active={focused === stop.index} connectStops={connectStops} onFocusStop={onFocusStop} />
          </CustomOverlayMap>
        ))}
      </Map>
    </div>
  );
}

export default function KakaoMapWrapper(props: RouteMapProps) {
  const { stops, focused, connectStops, onFocusStop } = props;
  const { stats, track } = useSiteInsights();
  const [status, setStatus] = useState<MapStatus | null>(key ? null : 'missing');
  const sent = useRef<MapStatus | null>(null);
  const onStatus = useCallback((next: MapStatus) => {
    setStatus(current => current === null || (current === 'ready' && next !== 'ready') ? next : current);
  }, []);
  // Resize, zoom and timetable changes reuse the same map. Count its first result only once.
  const visible = stops.length > 0;
  useEffect(() => {
    if (!stats || !visible || !status || sent.current === status) return;
    void track('mapHealth', sent.current === 'ready' ? 'runtime' : status);
    sent.current = status;
  }, [stats, status, track, visible]);
  const [boardingRoute, setBoardingRoute] = useState<ShuttleStop[] | null>(null);
  const [fitRequest, setFitRequest] = useState(0);
  if (!stops.length) {
    return <p className="route-no-stops">표시할 정류장 좌표가 없습니다. 시간표와 센터 공지를 확인해 주세요.</p>;
  }

  const showBoarding = hasBoardingView(stops, connectStops);
  const boardingOnly = showBoarding && boardingRoute === stops && focused === null;
  const layer = { ...props, boardingOnly, fitRequest };
  const fallback = <OpenStreetRouteMap {...layer} />;
  function fit(boarding: boolean) {
    setBoardingRoute(boarding ? stops : null);
    setFitRequest((current) => current + 1);
    onFocusStop(null);
  }
  return (
    <>
      {key && (!status || status === 'ready') ? (
        <KakaoBoundary fallback={fallback} onFailure={() => onStatus('error')}>
          <KakaoLayer {...layer} onStatus={onStatus} />
        </KakaoBoundary>
      ) : fallback}
      {connectStops && stops.length > 1 && <span className="route-line-note">점선은 정차 순서만 표시합니다.</span>}
      <div className="map-actions">
        {showBoarding && <button type="button" className="map-reset" aria-pressed={boardingOnly}
          onClick={() => fit(true)}>탑승지 보기</button>}
        <button type="button" className="map-reset" onClick={() => fit(false)}>전체 보기</button>
      </div>
    </>
  );
}
