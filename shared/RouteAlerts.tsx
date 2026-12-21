'use client';

import { useEffect, useState } from 'react';
import { alertSummary } from './alertSummary.mjs';
import './route-alerts.css';

export type Watch = { alertAfter?: string; alertSince?: string; deviceAlert?: boolean };
export type AlertDriver = {
  request: () => Promise<boolean>;
  send: (message: string) => Promise<void>;
};
type Entry = { id: string; timestamp: string };
type Item = Watch & { center?: string; centerCode?: string; shift: string; route: string; seenId?: string };

const deliveryKey = 'shuttle.alert-deliveries';
export function clearAlertDeliveries() {
  try { localStorage.removeItem(deliveryKey); } catch { /* Unavailable storage */ }
}

export const webAlerts: AlertDriver = {
  async request() {
    if (!('Notification' in window) || !window.isSecureContext) return false;
    const permission = await Notification.requestPermission();
    if (permission !== 'granted') return false;
    if ('serviceWorker' in navigator) await navigator.serviceWorker.register('/alerts/notify.js');
    return true;
  },
  async send(body) {
    if (!('Notification' in window) || Notification.permission !== 'granted') throw new Error('Permission required');
    const title = '물류센터 셔틀맵 · 저장 노선 변경';
    const options = { body, tag: 'shuttle-change' };
    if ('serviceWorker' in navigator) {
      const registration = await navigator.serviceWorker.register('/alerts/notify.js');
      if (registration.active) {
        await registration.showNotification(title, options);
        return;
      }
    }
    const notification = new Notification(title, options);
    notification.onclick = () => {
      window.focus();
      document.getElementById('saved-routes')?.showPopover();
      notification.close();
    };
  },
};

export function useRouteAlerts(entries: Entry[] | null | undefined, saved: Item[], driver = webAlerts) {
  const [failed, setFailed] = useState(false);
  const summary = alertSummary(entries || [], saved);
  useEffect(() => {
    if (!entries?.length || !saved.some(row => row.deviceAlert && row.alertAfter)) return;
    let disposed = false;
    const deliver = async () => {
      if (disposed) return;
      let delivered: string[] = [];
      try {
        const raw = JSON.parse(localStorage.getItem(deliveryKey) || '[]');
        if (Array.isArray(raw)) delivered = raw.filter(id => typeof id === 'string');
      } catch { /* in-app alerts remain usable without browser storage */ }
      const next = alertSummary(entries, saved, delivered, true);
      if (!next.count) return;
      // Reserve the change IDs before asynchronous OS delivery to avoid duplicates.
      localStorage.setItem(deliveryKey, JSON.stringify([...next.ids, ...delivered].slice(0, 100)));
      try {
        await driver.send('저장한 노선 ' + next.routes + '개에서 ' + next.text + ' 변경을 확인하세요.');
        if (!disposed) setFailed(false);
      } catch (error) {
        localStorage.setItem(deliveryKey, JSON.stringify(delivered));
        throw error;
      }
    };
    const task = navigator.locks ? navigator.locks.request(deliveryKey, deliver) : deliver();
    void task.catch(() => { if (!disposed) setFailed(true); });
    return () => { disposed = true; };
  }, [entries, saved, driver]);
  return { ...summary, failed: failed && saved.some(item => item.deviceAlert) };
}

export function RouteAlertBanner({ summary, onOpen }: {
  summary: ReturnType<typeof useRouteAlerts>; onOpen: () => void;
}) {
  const [hidden, setHidden] = useState('');
  const key = summary.ids.join('/') + '/' + summary.count;
  if (!summary.count || hidden === key) return null;
  return <aside className="route-alert-banner" role="status">
    <button type="button" onClick={onOpen}>
      <strong>저장한 노선 {summary.routes}개 변경</strong>
      <span>{summary.text} · 확인하기 ›</span>
    </button>
    <button type="button" onClick={() => setHidden(key)} aria-label="변경 알림 닫기">×</button>
  </aside>;
}

export function WatchControls({ item, onChange, driver = webAlerts, enabled }: {
  item: Watch; driver?: AlertDriver; enabled: boolean;
  onChange: (active: boolean, device: boolean) => void;
}) {
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);
  async function device() {
    if (item.deviceAlert) {
      onChange(true, false);
      setStatus('');
      return;
    }
    setBusy(true);
    try {
      if (await driver.request()) {
        onChange(true, true);
        setStatus('이 기기에서도 알려드릴게요.');
      } else setStatus('기기 알림 권한이 없거나 지원되지 않아 화면에서만 알려드립니다.');
    } catch {
      setStatus('기기 알림을 사용할 수 없어 화면에서만 알려드립니다.');
    } finally { setBusy(false); }
  }
  return <div className="route-watch">
    <div>
      <button type="button" aria-pressed={!!item.alertAfter} disabled={busy || (!enabled && !item.alertAfter)}
        onClick={() => { setStatus(''); onChange(!item.alertAfter, false); }}>
        {item.alertAfter ? '변경 알림 끄기' : '변경 알림 켜기'}
      </button>
      {item.alertAfter && <button type="button" disabled={busy} aria-pressed={!!item.deviceAlert} onClick={device}>
        {item.deviceAlert ? '기기 알림 끄기' : '기기 알림 허용'}
      </button>}
    </div>
    {item.alertAfter && <small>열거나 다시 돌아올 때, 이용 중에는 5분마다 시각과 승차 안내 변경을 확인합니다.</small>}
    {status && <small role="status">{status}</small>}
  </div>;
}
