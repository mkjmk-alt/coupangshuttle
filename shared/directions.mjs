import { getCenterHomepage } from './centerHomepage.mjs';

// Construct links only after the passenger chooses a map. No tracking or location storage.
const clean = value => typeof value === 'string' ? value.trim().replace(/\s+/g, ' ') : '';

function decimal(value) {
  if (typeof value === 'string' && /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(value.trim())) {
    return Number(value);
  }
  return typeof value === 'number' ? value : NaN;
}

function localPoint(lat, lng) {
  const latitude = decimal(lat);
  const longitude = decimal(lng);
  // Match the domestic area used by the shuttle map and reject sentinel coordinates.
  return latitude >= 33 && latitude <= 39 && longitude >= 124 && longitude <= 132
    ? { latitude, longitude } : null;
}

export function directionTarget(stop) {
  const name = clean(stop.Name);
  const address = clean(stop.Address);
  const note = [stop.Remarks, stop.Info, stop.route, stop['Route Name']].map(clean).join(' ');
  const caution = /참고 위치|운행\s*예정|운행\s*확인\s*필요|위치\s*(?:확인\s*필요|확인\s*불가|이상)|좌표\s*없음|간격 너무 멂|현실 불가능한 속도|센터와 너무 멂|동일 시간대 위치 차이/.test(note);
  const point = !caution ? localPoint(stop.Latitude, stop.Longitude) : null;
  const query = [address, name].find(text => /[a-z가-힣]/i.test(text)
    && !/^(?:주소\s*)?(?:정보가 없습니다\.?|미등록|미확인|확인 필요|없음|null|undefined)$/i.test(text)) || '';
  const center = clean(stop.fcCode) || clean(stop['Center (EN)']);
  const centerUrl = /^[a-z0-9_-]+$/i.test(center) ? getCenterHomepage(center) + '/shuttle' : '';
  return { name, address, point, query, centerUrl };
}

// https://apis.map.kakao.com/web/guide/#url
// https://guide.ncloud-docs.com/docs/application-maps-url-scheme-vpc
// https://developers.google.com/maps/documentation/urls/get-started
/** @param {{latitude: number, longitude: number} | null} [origin] */
export function directionsUrl(provider, stop, origin = null, appName = '') {
  const { point, name, query } = directionTarget(stop);
  if (!point) {
    if (!query) return null;
    if (provider === 'kakao') return 'https://map.kakao.com/link/search/' + encodeURIComponent(query);
    if (provider === 'google') return 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(query);
    return null;
  }
  const start = origin && localPoint(origin.latitude, origin.longitude);
  const destination = point.latitude + ',' + point.longitude;
  const label = encodeURIComponent(name || '정류장');
  const from = start && start.latitude + ',' + start.longitude;
  if (provider === 'kakao') {
    const prefix = from ? 'by/walk/' + encodeURIComponent('현재 위치') + ',' + from + '/' : 'to/';
    return 'https://map.kakao.com/link/' + prefix + label + ',' + destination;
  }
  if (provider === 'google') {
    const params = new URLSearchParams({ api: '1', destination, travelmode: 'walking' });
    if (from) params.set('origin', from);
    return 'https://www.google.com/maps/dir/?' + params;
  }
  if (provider === 'naver' && appName) {
    const params = new URLSearchParams({
      dlat: String(point.latitude), dlng: String(point.longitude), dname: name || '정류장', appname: appName,
    });
    if (start) {
      params.set('slat', String(start.latitude));
      params.set('slng', String(start.longitude));
      params.set('sname', '현재 위치');
    }
    return 'nmap://route/walk?' + params.toString().replace(/\+/g, '%20');
  }
  return null;
}

export function locateInBrowser() {
  return new Promise((resolve, reject) => {
    if (!globalThis.navigator?.geolocation) {
      reject({ code: 'unavailable' });
      return;
    }
    navigator.geolocation.getCurrentPosition(
      position => resolve(position.coords), reject,
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 },
    );
  });
}

export async function directionsOrigin(locate = locateInBrowser, timeoutMs = 12000) {
  let timer;
  try {
    const location = await Promise.race([
      locate(),
      new Promise((_, reject) => { timer = setTimeout(() => reject({ code: 3 }), timeoutMs); }),
    ]);
    const point = localPoint(location?.latitude, location?.longitude);
    if (!point) throw new Error('Invalid coordinates');
    return point;
  } finally {
    clearTimeout(timer);
  }
}

export function directionsError(error) {
  switch (error?.code) {
    case 1:
    case 'OS-PLUG-GLOC-0003':
    case 'OS-PLUG-GLOC-0008':
      return '위치 권한이 허용되지 않았습니다.';
    case 'OS-PLUG-GLOC-0007':
      return '기기의 위치 서비스가 꺼져 있습니다.';
    case 'unavailable':
      return '이 환경에서는 현재 위치를 사용할 수 없습니다.';
    case 3:
    case 'OS-PLUG-GLOC-0010':
      return '위치 확인 시간이 초과됐습니다.';
    default:
      return '현재 위치를 확인할 수 없습니다.';
  }
}
