import type { LocationPoint, NearbyStop, ShuttleStop } from '../types';
import { shuttleCoordinates } from './mapProvider.mjs';

function distanceMeters(a: LocationPoint, b: LocationPoint) {
  const radians = Math.PI / 180;
  const latitudeDelta = (b.latitude - a.latitude) * radians;
  const longitudeDelta = (b.longitude - a.longitude) * radians;
  const meanLatitude = ((a.latitude + b.latitude) / 2) * radians;
  const x = longitudeDelta * Math.cos(meanLatitude);
  const y = latitudeDelta;
  return Math.sqrt(x * x + y * y) * 6371000;
}

export function sortStopsByDistance(stops: ShuttleStop[], origin: LocationPoint): NearbyStop[] {
  return stops
    .flatMap((stop, sourceIndex) => {
      const coordinates = shuttleCoordinates(stop.Latitude, stop.Longitude);
      if (!coordinates) return [];
      return [{ ...stop, distanceMeters: distanceMeters(origin, coordinates), sourceIndex }];
    })
    .sort((a, b) => a.distanceMeters - b.distanceMeters);
}

export function formatDistance(meters: number) {
  return meters < 1000 ? `${Math.round(meters)}m` : `${(meters / 1000).toFixed(1)}km`;
}
