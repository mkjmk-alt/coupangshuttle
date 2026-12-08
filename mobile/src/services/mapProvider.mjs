export function chooseMapProvider(apiKey) {
  return apiKey?.trim() ? 'kakao' : 'openstreetmap';
}

function parseCoordinate(value, limit) {
  if (typeof value === 'string') {
    value = value.trim();
    if (!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(value)) return null;
    value = Number(value);
  }
  return typeof value === 'number' && Number.isFinite(value) && Math.abs(value) <= limit ? value : null;
}

export function parseCoordinates(latitude, longitude) {
  const lat = parseCoordinate(latitude, 90);
  const lng = parseCoordinate(longitude, 180);
  return lat === null || lng === null ? null : { latitude: lat, longitude: lng };
}

/** @template {{ Latitude?: unknown, Longitude?: unknown }} T @param {T[]} stops */
export function locateStops(stops) {
  return stops.flatMap((stop) => {
    const coordinates = parseCoordinates(stop.Latitude, stop.Longitude);
    return coordinates ? [{ stop, lat: coordinates.latitude, lng: coordinates.longitude }] : [];
  });
}

export function createKakaoMapsLoader(browserWindow, browserDocument, timeoutMs = 10000) {
  let pending;
  return (apiKey) => {
    pending ??= new Promise((resolve, reject) => {
      const script = browserDocument.createElement('script');
      const fail = () => {
        clearTimeout(timeout);
        reject(new Error('Kakao Maps SDK could not be loaded.'));
      };
      const ready = (maps) => {
        if (!['Map', 'LatLng', 'LatLngBounds', 'Marker'].every((name) => typeof maps?.[name] === 'function')) {
          fail();
          return;
        }
        clearTimeout(timeout);
        resolve(maps);
      };
      const load = () => {
        const maps = browserWindow.kakao?.maps;
        try {
          if (typeof maps?.load === 'function') maps.load(() => ready(maps));
          else ready(maps);
        } catch {
          fail();
        }
      };
      const timeout = setTimeout(fail, timeoutMs);
      if (browserWindow.kakao?.maps) {
        load();
        return;
      }
      script.async = true;
      script.src = `https://dapi.kakao.com/v2/maps/sdk.js?appkey=${encodeURIComponent(apiKey)}&autoload=false`;
      script.addEventListener('load', load, { once: true });
      script.addEventListener('error', fail, { once: true });
      browserDocument.head.appendChild(script);
    });
    return pending;
  };
}
