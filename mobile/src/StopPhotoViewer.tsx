import { useLayoutEffect, useRef, useState, type PointerEvent } from 'react';
import { Icon } from './Icon';
import { initialView, maxZoom, movePhoto } from './services/stopPhoto.mjs';

type Point = { x: number; y: number };
const center = { x: 0, y: 0 };

function gesture(points: Map<number, Point>) {
  const [a, b] = points.values();
  if (!b) return { focus: a, distance: 0 };
  return {
    focus: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 },
    distance: Math.hypot(a.x - b.x, a.y - b.y),
  };
}

export default function StopPhotoViewer({ src, name, time, onDismiss }: {
  src: string; name: string; time: string; onDismiss: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const image = useRef<HTMLImageElement>(null);
  const pointers = useRef(new Map<number, Point>());
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [attempt, setAttempt] = useState(0);
  const [view, setView] = useState(initialView);

  useLayoutEffect(() => {
    const element = dialog.current!;
    element.showModal();
    const reset = () => {
      pointers.current.clear();
      setView(initialView);
    };
    window.addEventListener('resize', reset);
    return () => {
      window.removeEventListener('resize', reset);
      element.close();
    };
  }, []);

  function zoom(factor: number, from = center, to = center) {
    const photo = image.current;
    if (!photo?.naturalWidth || !photo.naturalHeight) return;
    const frame = {
      width: photo.clientWidth, height: photo.clientHeight,
      imageWidth: photo.naturalWidth, imageHeight: photo.naturalHeight,
    };
    setView(current => movePhoto(current, frame, factor, from, to));
  }

  function position(event: PointerEvent<HTMLDivElement>) {
    const rect = event.currentTarget.getBoundingClientRect();
    return { x: event.clientX - rect.left - rect.width / 2, y: event.clientY - rect.top - rect.height / 2 };
  }

  function start(event: PointerEvent<HTMLDivElement>) {
    if (status !== 'ready' || pointers.current.size >= 2) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    pointers.current.set(event.pointerId, position(event));
  }

  function move(event: PointerEvent<HTMLDivElement>) {
    if (!pointers.current.has(event.pointerId)) return;
    const before = gesture(pointers.current);
    pointers.current.set(event.pointerId, position(event));
    const after = gesture(pointers.current);
    zoom(before.distance ? after.distance / before.distance : 1, before.focus, after.focus);
  }

  return <dialog ref={dialog} className="photo-viewer" aria-labelledby="photo-title"
    onCancel={event => { event.preventDefault(); event.stopPropagation(); onDismiss(); }}>
    <header>
      <div>
        <small>정류장 사진{time && ` · ${time}`}</small>
        <h2 id="photo-title">{name}</h2>
      </div>
      <button aria-label="사진 닫기" onClick={onDismiss}><Icon name="close" /></button>
    </header>
    <div className="photo-stage" onPointerDown={start} onPointerMove={move}
      onLostPointerCapture={event => pointers.current.delete(event.pointerId)}>
      {status === 'loading' && <p role="status">사진을 불러오는 중입니다.</p>}
      {status === 'error' ? <div className="photo-error">
        <p role="alert">정류장 사진을 불러오지 못했어요.</p>
        <button onClick={() => { setAttempt(current => current + 1); setStatus('loading'); }}>
          <Icon name="refresh" />다시 시도
        </button>
      </div> : (
        // Capacitor loads the original photo without a Next.js image server.
        // eslint-disable-next-line @next/next/no-img-element
        <img key={attempt} ref={image} src={src} alt={`${name} 정류장 사진`} referrerPolicy="no-referrer"
          draggable={false} onLoad={() => setStatus('ready')} onError={() => setStatus('error')}
          style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.scale})` }} />
      )}
    </div>
    {status === 'ready' && <footer>
      <button aria-label="사진 축소" disabled={view.scale <= 1} onClick={() => zoom(1 / 1.5)}>−</button>
      <output aria-live="off">{Math.round(view.scale * 100)}%</output>
      <button aria-label="사진 확대" disabled={view.scale >= maxZoom} onClick={() => zoom(1.5)}>+</button>
      <button className="photo-fit" disabled={view.scale <= 1} onClick={() => setView(initialView)}>화면 맞춤</button>
    </footer>}
  </dialog>;
}
