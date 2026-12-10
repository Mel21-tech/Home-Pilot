/// <reference lib="webworker" />
import { precacheAndRoute, cleanupOutdatedCaches, createHandlerBoundToURL } from 'workbox-precaching';
import { registerRoute, NavigationRoute } from 'workbox-routing';
import { CacheFirst } from 'workbox-strategies';
import { clientsClaim } from 'workbox-core';
import { ExpirationPlugin } from 'workbox-expiration';

declare const self: ServiceWorkerGlobalScope & { __WB_MANIFEST: (string | { url: string; revision: string | null })[] };

/* Service worker Home Pilot : application disponible hors connexion + notifications push.
 *
 * Mise à jour : une nouvelle version s'active tout de suite (skipWaiting + clientsClaim).
 * Sans ça, sur iPhone, l'appli installée sur l'écran d'accueil n'est presque jamais
 * fermée complètement : la nouvelle version restait « en attente » et l'ancienne
 * continuait d'être servie depuis le cache, alors que l'ordinateur voyait la nouvelle. */
self.skipWaiting();
clientsClaim();
cleanupOutdatedCaches();
precacheAndRoute(self.__WB_MANIFEST);
registerRoute(new NavigationRoute(createHandlerBoundToURL('index.html')));
// fichiers des documents/photos déjà consultés (URL signées Supabase) : cache local
registerRoute(({ url }) => url.hostname.endsWith('.supabase.co') && url.pathname.includes('/storage/v1/object/sign/'), new CacheFirst({ cacheName: 'hp-files' }));

// photos de la maison : gardées en cache (elles ne changent qu'avec un nouveau nom de fichier)
registerRoute(({ url }) => url.origin === self.location.origin && url.pathname.includes('/scenes/'), new CacheFirst({ cacheName: 'hp-scenes', plugins: [new ExpirationPlugin({ maxEntries: 60, maxAgeSeconds: 60 * 60 * 24 * 60 })] }));

self.addEventListener('message', (e) => { if (e.data?.type === 'SKIP_WAITING') self.skipWaiting(); });

self.addEventListener('push', (event) => {
  let data: { title?: string; body?: string; route?: string; tag?: string } = {};
  try { data = event.data?.json() ?? {}; } catch { data = { body: event.data?.text() }; }
  event.waitUntil(self.registration.showNotification(data.title ?? 'Home Pilot', { body: data.body, icon: 'icon-192.png', badge: 'icon-192.png', tag: data.tag, data: { route: data.route ?? '/' } }));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const route = (event.notification.data?.route as string) ?? '/';
  const target = new URL(`./#${route}`, self.registration.scope).href;
  event.waitUntil((async () => {
    const all = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const c of all) { if ('focus' in c) { await (c as WindowClient).navigate(target).catch(() => undefined); return (c as WindowClient).focus(); } }
    return self.clients.openWindow(target);
  })());
});
