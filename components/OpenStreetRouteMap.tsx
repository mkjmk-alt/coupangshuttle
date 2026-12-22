'use client';

import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { divIcon, DomEvent, type LatLngTuple } from 'leaflet';
import { MapContainer, Marker, Polyline, TileLayer, useMap, ZoomControl } from 'react-leaflet';
import RouteMapPin, { type RouteLayerProps } from './RouteMapPin';
import { routeViewport } from './routeMapView.mjs';
import type { ShuttleStop } from '../types/shuttle';
import './openstreet-route.css';

const latLng = ({ lat, lng }: ShuttleStop): LatLngTuple => [lat, lng];

function RouteMarker({ stop, focused, connectStops, onFocusStop }: Pick<RouteLayerProps, 'focused' | 'connectStops' | 'onFocusStop'> & {
  stop: ShuttleStop;
}) {
  // React renders stop names as text inside a real button, never as raw marker HTML.
  const [{ target, icon }] = useState(() => {
    const target = document.createElement('div');
    DomEvent.disableClickPropagation(target);
    return { target, icon: divIcon({ html: target, className: 'route-osm-anchor', iconSize: [0, 0], iconAnchor: [0, 0] }) };
  });
  const active = focused === stop.index;
  return (
    <>
      <Marker icon={icon} position={latLng(stop)} keyboard={false} interactive={false} zIndexOffset={active ? 1000 : 0} />
      {createPortal(<RouteMapPin stop={stop} active={active} connectStops={connectStops} onFocusStop={onFocusStop} />, target)}
    </>
  );
}

function Viewport({ stops, focused, boardingOnly, fitRequest }: RouteLayerProps) {
  const map = useMap();
  useEffect(() => {
    const fit = () => {
      map.invalidateSize({ pan: false, animate: false });
      const { points, single } = routeViewport(stops, focused, boardingOnly);
      if (single) map.setView(latLng(points[0]), 17, { animate: false });
      else map.fitBounds(points.map(latLng), {
        paddingTopLeft: [50, 76], paddingBottomRight: [46, 82], maxZoom: 17, animate: false,
      });
    };
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(map.getContainer());
    return () => observer.disconnect();
  }, [map, stops, focused, boardingOnly, fitRequest]);
  return null;
}

export default function OpenStreetRouteMap(props: RouteLayerProps) {
  const { stops, connectStops, focused, onFocusStop } = props;
  const [tilesUnavailable, setTilesUnavailable] = useState(false);
  return (
    <div className="route-osm" aria-label="OpenStreetMap 정류장 지도" role="region">
      <MapContainer zoomControl={false} zoomSnap={0.25} maxZoom={19} className="route-osm-map">
        <Viewport {...props} />
        <TileLayer url="https://tile.openstreetmap.org/{z}/{x}/{y}.png" maxZoom={19}
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
          eventHandlers={{ tileerror: () => setTilesUnavailable(true), tileload: () => setTilesUnavailable(false) }} />
        <ZoomControl position="bottomleft" zoomInTitle="지도 확대" zoomOutTitle="지도 축소" />
        {connectStops && stops.length > 1 && (
          <Polyline positions={stops.map(latLng)}
            pathOptions={{ color: '#008873', weight: 4, opacity: 0.85, dashArray: '7 7', interactive: false }} />
        )}
        {stops.map((stop) => (
          <RouteMarker key={stop.id} stop={stop} focused={focused} connectStops={connectStops} onFocusStop={onFocusStop} />
        ))}
      </MapContainer>
      {tilesUnavailable && <p className="route-osm-error" role="status">배경 지도 연결이 불안정합니다. 시간표의 주소도 확인하세요.</p>}
    </div>
  );
}
