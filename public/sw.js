// Runs in the browser also when the app is closed, and shows the notifications that src/server/push.ts sends.
// It keeps no pages and does nothing else, so an old copy of it can't show an old app.

self.addEventListener("push", (event) => {
  let message = {};
  try {
    message = event.data.json();
  } catch {
    // The browser demands that something appears for every push.
  }
  const { title = "Siyana", body = "", lang = "", dir = "auto", tag = "", url = "/" } = message;
  event.waitUntil(self.registration.showNotification(title, { body, lang, dir, tag, icon: "/icon-192.png", badge: "/badge.png", data: { url } }));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  // Always a page of this app. A new window, because an open one may hold a half-written form.
  const { origin } = self.location;
  const url = new URL(event.notification.data?.url ?? "/", origin);
  event.waitUntil(self.clients.openWindow(url.origin === origin ? url.href : origin));
});
