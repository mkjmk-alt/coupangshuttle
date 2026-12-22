import type { ShuttleStop } from '../types/shuttle';

export interface RouteMapProps {
  stops: ShuttleStop[];
  connectStops: boolean;
  focused: number | null;
  onFocusStop: (index: number | null) => void;
}
export interface RouteLayerProps extends RouteMapProps {
  boardingOnly: boolean;
  fitRequest: number;
}

export default function RouteMapPin({ stop, active, connectStops, onFocusStop }: {
  stop: ShuttleStop;
  active: boolean;
  connectStops: boolean;
  onFocusStop: RouteMapProps['onFocusStop'];
}) {
  return (
    <button type="button" className="map-pin" aria-pressed={active}
      aria-label={`${stop.index}번 ${stop.name} ${stop.time ?? ''} 시간표에서 보기`}
      onClick={() => onFocusStop(stop.index ?? null)}>
      {(active || !connectStops) && (
        <span className="pin-bubble" style={active ? undefined : { color: stop.color }}>
          {active ? `${stop.time ?? ''} ${stop.name}` : stop.route}
        </span>
      )}
      <span className="pin-marker" style={{ background: active ? 'var(--coral)' : stop.color }}>
        <span className="pin-number">{stop.index}</span>
      </span>
    </button>
  );
}
