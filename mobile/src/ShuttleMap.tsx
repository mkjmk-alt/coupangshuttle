import { useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { chooseMapProvider, createKakaoMapsLoader, locateStops, shuttleCoordinates } from './services/mapProvider.mjs';
import { canCompareBoarding, canZoomToBoarding, clusterStops, isDestination } from './services/routeView.mjs';
import { Icon } from './Icon';
import type { DisplayStop } from './types';

const apiKey = (import.meta.env.VITE_KAKAO_APP_KEY || '').trim();
const loadKakao = createKakaoMapsLoader(window, document);
type Point = { lat: number; lng: number; stop: DisplayStop };
type ViewProps = {
  points: Point[];
  fit: Point[];
  single: boolean;
  onPick: (stops: DisplayStop[]) => void;
};

function pin(group: Point[], single: boolean) {
  const { stop } = group[0];
  const clustered = group.length > 1;
  const node = document.createElement('span');
  node.className = clustered ? 'pin-group' : 'pin-dot';
  if (!clustered && stop.color) node.style.setProperty('--pin-color', stop.color);
  node.textContent = clustered ? `${group.length}곳` : single ? String(stop.Order) : '';
  const title = clustered ? `정류장 ${group.length}곳 보기` : `${stop.Name} ${stop.Time || '시각 미확인'} 상세 보기`;
  return { node, title };
}

function LeafletView({ points, fit, single, onPick }: ViewProps) {
  const element = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!element.current) return;
    const map = L.map(element.current, { zoomControl: false, attributionControl: true, scrollWheelZoom: false });
    L.control.zoom({ position: 'topright', zoomInTitle: '확대', zoomOutTitle: '축소' }).addTo(map);
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
      maxZoom: 19,
    }).addTo(map);
    const bounds = (list: Point[]) => L.latLngBounds(list.map(p => [p.lat, p.lng]));
    const fitMap = () => {
      map.invalidateSize({ pan: false });
      map.fitBounds(bounds(fit), { paddingTopLeft: [25, 78], paddingBottomRight: [79, 38], maxZoom: 15, animate: false });
    };
    fitMap();
    if (single && points.length > 1) {
      L.polyline(points.map(p => [p.lat, p.lng]), {
        color: '#007c68', weight: 4, opacity: 0.9, dashArray: '7 7', interactive: false,
      }).addTo(map);
    }
    const layer = L.layerGroup().addTo(map);
    const renderPins = () => {
      layer.clearLayers();
      const groups = clusterStops(points, p => map.project([p.lat, p.lng]), single ? 36 : 44);
      for (const group of groups) {
        const { node, title } = pin(group, single);
        const marker = L.marker([group[0].lat, group[0].lng], {
          icon: L.divIcon({ html: node, className: 'map-pin', iconSize: [40, 40], iconAnchor: [20, 20] }),
          title, riseOnHover: true,
        }).addTo(layer);
        marker.getElement()?.setAttribute('aria-label', title);
        marker.on('click', () => {
          const zoom = map.getZoom();
          if (group.length > 1 && zoom < map.getMaxZoom() && !bounds(group).getNorthEast().equals(bounds(group).getSouthWest())) {
            map.fitBounds(bounds(group), { paddingTopLeft: [25, 78], paddingBottomRight: [79, 38], maxZoom: Math.min(zoom + 4, 19), animate: false });
            if (map.getZoom() <= zoom) map.setView([group[0].lat, group[0].lng], zoom + 1);
          } else onPick(group.map(p => p.stop));
        });
      }
    };
    renderPins();
    map.on('zoomend', renderPins);
    const resize = new ResizeObserver(fitMap);
    resize.observe(element.current);
    return () => { resize.disconnect(); map.remove(); };
  }, [points, fit, single, onPick]);

  return <div className="map-canvas" ref={element} aria-label="정류장 지도" />;
}

type Bounds = { extend(position: object): void };
type KakaoInstance = {
  setBounds(bounds: Bounds, top: number, right: number, bottom: number, left: number): void;
  getProjection(): { pointFromCoords(position: object): { x: number; y: number } };
  relayout(): void;
};
type Overlay = { setMap(map: KakaoInstance | null): void };
type KakaoMaps = {
  Map: new (element: HTMLElement, options: { center: object; level: number }) => KakaoInstance;
  LatLng: new (latitude: number, longitude: number) => object;
  LatLngBounds: new () => Bounds;
  CustomOverlay: new (options: { map: KakaoInstance; position: object; content: HTMLElement; yAnchor: number; clickable: boolean }) => Overlay;
  Polyline: new (options: object) => Overlay;
  event: {
    addListener(map: KakaoInstance, name: string, callback: () => void): void;
    removeListener(map: KakaoInstance, name: string, callback: () => void): void;
  };
};

function KakaoView(props: ViewProps) {
  const { points, fit, single, onPick } = props;
  const element = useRef<HTMLDivElement>(null);
  const [state, setState] = useState<'loading' | 'ready' | 'failed'>('loading');

  const failed = state === 'failed';
  useEffect(() => {
    const target = element.current;
    if (!target || failed) return;
    let cancelled = false;
    let cleanup: (() => void) | undefined;
    void loadKakao(apiKey).then((maps: KakaoMaps) => {
      if (cancelled) return;
      const pos = (p: Point) => new maps.LatLng(p.lat, p.lng);
      const map = new maps.Map(target, { center: pos(fit[0]), level: 4 });
      const fitMap = () => {
        map.relayout();
        if (fit.length === 1) return;
        const bounds = new maps.LatLngBounds();
        fit.forEach(p => bounds.extend(pos(p)));
        map.setBounds(bounds, 78, 32, 45, 32);
      };
      fitMap();
      const path = single && points.length > 1 ? new maps.Polyline({
        map, path: points.map(pos), strokeWeight: 4, strokeStyle: 'shortdash', strokeColor: '#007c68',
      }) : null;
      let markers: Overlay[] = [];
      const renderPins = () => {
        markers.forEach(marker => marker.setMap(null));
        const projection = map.getProjection();
        markers = clusterStops(points, p => projection.pointFromCoords(pos(p)), single ? 36 : 44).map(group => {
          const { node, title } = pin(group, single);
          const content = document.createElement('button');
          content.className = 'map-pin';
          content.setAttribute('aria-label', title);
          content.append(node);
          content.onclick = () => onPick(group.map(p => p.stop));
          return new maps.CustomOverlay({ map, content, position: pos(group[0]), yAnchor: 0.5, clickable: true });
        });
      };
      renderPins();
      maps.event.addListener(map, 'zoom_changed', renderPins);
      const resize = new ResizeObserver(fitMap);
      resize.observe(target);
      cleanup = () => {
        resize.disconnect();
        maps.event.removeListener(map, 'zoom_changed', renderPins);
        path?.setMap(null);
        markers.forEach(marker => marker.setMap(null));
      };
      setState('ready');
    }).catch(() => { if (!cancelled) setState('failed'); });
    return () => {
      cancelled = true;
      cleanup?.();
      target.replaceChildren();
    };
  }, [points, fit, single, onPick, failed]);

  if (failed) return <LeafletView {...props} />;
  return <>
    <div ref={element} className="map-canvas" aria-label="정류장 지도" />
    {state === 'loading' && <div className="map-loading" role="status">카카오 지도를 불러오는 중입니다.</div>}
  </>;
}

export function ShuttleMap({ stops, single, onPick }: {
  stops: DisplayStop[]; single: boolean; onPick: (stops: DisplayStop[]) => void;
}) {
  const points = useMemo(() => locateStops(stops, shuttleCoordinates), [stops]);
  const complete = single && points.length === stops.length;
  const boarding = useMemo(() => points.length === stops.length &&
    (single ? canZoomToBoarding(stops) : canCompareBoarding(stops)), [points, stops, single]);
  const container = useRef<HTMLDivElement>(null);
  const [view, setView] = useState<{ points: Point[]; boarding: boolean } | null>(null);
  const [expanded, setExpanded] = useState(false);
  const { boardingOnly, fit } = useMemo(() => {
    const boardingOnly = boarding && (view?.points !== points || view.boarding);
    return { boardingOnly, fit: boardingOnly ? points.filter(p => !isDestination(p.stop)) : [...points] };
  }, [points, boarding, view]);
  useEffect(() => {
    if (expanded) container.current?.scrollIntoView({ block: 'start' });
  }, [expanded]);
  const Provider = chooseMapProvider(apiKey) === 'kakao' ? KakaoView : LeafletView;
  if (!points.length) return <p className="inline-note">지도에 표시할 위치 정보가 없습니다. 시간표에서 정류장을 확인하세요.</p>;
  return <div ref={container} className={expanded ? 'map-box expanded' : 'map-box'}>
    <Provider points={points} fit={fit} single={complete} onPick={onPick} />
    <div className="map-controls">
      <button aria-label={expanded ? '지도 크기 복원' : '지도 크게 보기'} onClick={() => setExpanded(!expanded)}>
        <Icon name={expanded ? 'collapse' : 'expand'} />
      </button>
      {boarding && <button aria-pressed={boardingOnly} onClick={() => setView({ points, boarding: true })}>탑승지</button>}
      <button aria-pressed={!boardingOnly && boarding} onClick={() => setView({ points, boarding: false })}>전체 보기</button>
    </div>
  </div>;
}
