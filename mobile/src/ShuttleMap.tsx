import { useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { chooseMapProvider, createKakaoMapsLoader, locateStops, shuttleCoordinates } from './services/mapProvider.mjs';
import { clusterStops, mapFitPadding } from './services/routeView.mjs';
import type { DisplayStop } from './types';

const apiKey = (import.meta.env.VITE_KAKAO_APP_KEY || '').trim();
const loadKakao = createKakaoMapsLoader(window, document);
type Point = { lat: number; lng: number; stop: DisplayStop };
type ViewProps = {
  points: Point[];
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

function LeafletView({ points, single, onPick }: ViewProps) {
  const element = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!element.current) return;
    const map = L.map(element.current, { zoomControl: false, zoomSnap: 0.25 });
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
      maxZoom: 19,
    }).addTo(map);
    const bounds = (list: Point[]) => L.latLngBounds(list.map(p => [p.lat, p.lng]));
    const fitGroup = (group: Point[], maxZoom: number) => {
      const size = map.getSize();
      const { left, top, right, bottom } = mapFitPadding(size.x, size.y);
      map.fitBounds(bounds(group), {
        paddingTopLeft: [left, top], paddingBottomRight: [right, bottom], animate: false, maxZoom,
      });
    };
    const fitMap = () => {
      map.invalidateSize({ pan: false });
      fitGroup(points, 15);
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
            fitGroup(group, Math.min(zoom + 4, 19));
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
  }, [points, single, onPick]);

  return <div className="map-canvas" ref={element} aria-label="정류장 지도" />;
}

type Bounds = { extend(position: object): void };
type KakaoInstance = {
  setCenter(position: object): void;
  setLevel(level: number): void;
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
  const { points, single, onPick } = props;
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
      const map = new maps.Map(target, { center: pos(points[0]), level: 4 });
      const fitMap = () => {
        map.relayout();
        if (points.length === 1) {
          map.setLevel(4);
          map.setCenter(pos(points[0]));
          return;
        }
        const bounds = new maps.LatLngBounds();
        points.forEach(p => bounds.extend(pos(p)));
        const { left, top, right, bottom } = mapFitPadding(target.clientWidth, target.clientHeight);
        map.setBounds(bounds, top, right, bottom, left);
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
  }, [points, single, onPick, failed]);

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
  const Provider = chooseMapProvider(apiKey) === 'kakao' ? KakaoView : LeafletView;
  if (!points.length) return <p className="map-empty" role="status">
    {stops.length ? '지도에 표시할 위치 정보가 없습니다. 아래 시간표에서 정류장을 확인하세요.'
      : '선택한 조건에 맞는 정류장이 없습니다. 상단에서 근무조와 노선을 다시 선택해 주세요.'}
  </p>;
  return <div className="map-box">
    <Provider points={points} single={single && points.length === stops.length} onPick={onPick} />
  </div>;
}
