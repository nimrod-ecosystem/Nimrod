// sw.js - THE SITE'S SERVICE WORKER: notices that reach a device while Nimrod is not open in front (note IS/IT, row 2.520).
//
// IT DOES TWO THINGS AND NOTHING ELSE: shows a pushed notice, and opens the site when one is pressed.
// *** NO `fetch` HANDLER, ON PURPOSE. *** A service worker that answers fetches is a second copy of the site that can go
// stale on a screen nobody is at - the "old code keeps running" trouble the Pis already had, and the reason app.py sends
// code as no-cache. Without a fetch handler every request goes to the network exactly as before; this file only wakes
// for a push. Offline use is its own decision, not a side effect of notices.
//
// Registered only when somebody turns notices on for a device (push_notices.js), never by a page on its own load, so a
// screen that never asked for notices never has one.
//
// WHAT A NOTICE SHOWS: what the server sent - { title, body, url, tag }. The server decides whether the words go on the
// lock screen (the proposal's default: the title only, the words after the press, because a lock screen is read by
// whoever picks the phone up). This file adds nothing to it.

self.addEventListener('install', () => { self.skipWaiting(); });
self.addEventListener('activate', (event) => { event.waitUntil(self.clients.claim()); });

self.addEventListener('push', (event) => {
  let data = {};
  try { data = event.data ? event.data.json() : {}; } catch { data = { title: event.data ? event.data.text() : '' }; }
  const title = String(data.title || 'Nimrod').slice(0, 120);
  const opts = {
    body: data.body ? String(data.body).slice(0, 500) : '',
    tag: data.tag ? String(data.tag).slice(0, 64) : undefined,
    icon: '/design-assets/nimrod-app-icon-192.png',
    badge: '/design-assets/nimrod-app-icon-192.png',
    data: { url: typeof data.url === 'string' && data.url.startsWith('/') ? data.url : '/home.html' },
  };
  event.waitUntil(self.registration.showNotification(title, opts));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const url = new URL(event.notification.data?.url || '/home.html', self.location.origin).href;
  event.waitUntil((async () => {
    const open = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const c of open) {
      if (c.url === url && 'focus' in c) return c.focus();
    }
    return self.clients.openWindow ? self.clients.openWindow(url) : undefined;
  })());
});
