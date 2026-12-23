// Both map providers fit the same validated stops. A final arrival can be outside the boarding area.
export function hasBoardingView(stops, connectStops) {
  const arrival = (stop) => /^도착\s*[:：]/.test(stop.name);
  return connectStops && stops.length > 2 && arrival(stops.at(-1)) && !stops.slice(0, -1).some(arrival);
}

export function routeViewport(stops, focused, boardingOnly) {
  const selected = stops.find((stop) => stop.index === focused);
  const points = selected ? [selected] : boardingOnly ? stops.slice(0, -1) : stops;
  const single = points.every((point) => point.lat === points[0].lat && point.lng === points[0].lng);
  return { points, single };
}

export function kakaoAvailable(maps) {
  return ['Map', 'LatLng', 'LatLngBounds', 'CustomOverlay'].every((name) => typeof maps?.[name] === 'function');
}

// The editor switches between road and aerial map types. The loader can
// complete even if only part of the SDK was installed on window.kakao.
export function kakaoPreviewAvailable(maps) {
  return kakaoAvailable(maps) && maps.MapTypeId?.ROADMAP != null && maps.MapTypeId?.HYBRID != null;
}
