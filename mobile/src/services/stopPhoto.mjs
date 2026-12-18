export function stopPhotoUrl(value) {
  if (typeof value !== 'string') return null;
  try {
    const url = new URL(value);
    if (url.origin !== 'https://coufc.coupang.com' || url.username || url.password) return null;
    return /^\/api\/file\/[^/]+\.(?:jpe?g|png)$/i.test(url.pathname) ? url.href : null;
  } catch {
    return null;
  }
}

export const initialView = { scale: 1, x: 0, y: 0 };
export const maxZoom = 4;

// Coordinates are relative to the center of the viewer. Keep the point under
// the fingers in place and don't pan beyond the edges of the fitted image.
export function movePhoto(view, frame, factor, from, to) {
  const scale = Math.min(maxZoom, Math.max(1, view.scale * factor));
  if (scale === 1) return initialView;
  const fit = Math.min(frame.width / frame.imageWidth, frame.height / frame.imageHeight);
  const offset = (axis, extent, imageExtent) => {
    const limit = (imageExtent * fit * scale - extent) / 2;
    if (limit <= 0) return 0;
    const next = to[axis] + (view[axis] - from[axis]) * scale / view.scale;
    return Math.max(-limit, Math.min(limit, next));
  };
  return {
    scale,
    x: offset('x', frame.width, frame.imageWidth),
    y: offset('y', frame.height, frame.imageHeight),
  };
}
