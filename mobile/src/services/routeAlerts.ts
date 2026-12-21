import { Capacitor } from '@capacitor/core';
import { LocalNotifications } from '@capacitor/local-notifications';
import { webAlerts, type AlertDriver } from '../../../shared/RouteAlerts';

const alertId = 41053;

export const deviceAlerts: AlertDriver = Capacitor.isNativePlatform() ? {
  async request() {
    return (await LocalNotifications.requestPermissions()).display === 'granted';
  },
  async send(body) {
    if ((await LocalNotifications.checkPermissions()).display !== 'granted') throw new Error('Permission required');
    await LocalNotifications.schedule({
      notifications: [{ id: alertId, title: '물류센터 셔틀맵 · 저장 노선 변경', body }],
    });
  },
} : webAlerts;

export async function onAlertTap(openSaved: () => void) {
  if (!Capacitor.isNativePlatform()) return;
  return LocalNotifications.addListener('localNotificationActionPerformed', action => {
    if (action.notification.id === alertId) openSaved();
  });
}
