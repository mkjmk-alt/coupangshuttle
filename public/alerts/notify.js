// Scoped to /alerts/ only. No request interception or offline caching.
self.addEventListener('notificationclick', event => {
  event.notification.close();
  event.waitUntil(self.clients.openWindow('/#saved-routes'));
});
