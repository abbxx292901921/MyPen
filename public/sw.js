// MyPen × Aurora Service Worker
// Caches same-origin shell & Vite build assets for offline play.
// Never caches cross-origin requests or requests carrying Authorization headers.
// Activation deletes only old `mypen-`-prefixed caches, never unrelated caches on the origin.

const CACHE_PREFIX = "mypen-";
const CACHE_NAME = "mypen-v0.5.0";

const SHELL_ASSETS = [
  "./",
  "./index.html",
  "./manifest.json",
  "./icons/icon.svg",
  "./icons/icon-180.png",
  "./icons/icon-192.png",
  "./icons/icon-512.png",
  "./icons/icon-maskable-512.png",
];

const MATCH_OPTIONS = {
  ignoreSearch: true,
  ignoreVary: true,
};

async function collectPrecacheAssets() {
  const merged = new Set(SHELL_ASSETS);
  try {
    const res = await fetch("./sw-assets.json", { cache: "no-store" });
    if (res && res.ok) {
      const payload = await res.json();
      const list = Array.isArray(payload) ? payload : payload?.assets;
      if (Array.isArray(list)) {
        for (const item of list) {
          if (typeof item === "string" && item.trim()) {
            merged.add(item.trim());
          }
        }
      }
    }
  } catch {
    // Fall back to SHELL_ASSETS when manifest is absent
  }
  return Array.from(merged);
}

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then(async (cache) => {
        const assets = await collectPrecacheAssets();
        await cache.addAll(assets);
      })
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key.startsWith(CACHE_PREFIX) && key !== CACHE_NAME)
            .map((key) => caches.delete(key)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;

  let url;
  try {
    url = new URL(request.url);
  } catch {
    return;
  }

  if (url.origin !== self.location.origin) return;
  if (request.headers.has("authorization")) return;

  if (request.mode === "navigate") {
    event.respondWith(networkFirst(request));
    return;
  }

  event.respondWith(staleWhileRevalidate(event, request));
});

async function networkFirst(request) {
  try {
    const fresh = await fetch(request);
    if (fresh && fresh.ok) {
      const cache = await caches.open(CACHE_NAME);
      await cache.put(request, fresh.clone());
    }
    return fresh;
  } catch {
    const cached = await caches.match(request, MATCH_OPTIONS);
    if (cached) return cached;
    const shell = await caches.match("./index.html", MATCH_OPTIONS);
    return shell || offlineResponse();
  }
}

async function staleWhileRevalidate(event, request) {
  const cache = await caches.open(CACHE_NAME);
  const cached = await cache.match(request, MATCH_OPTIONS);
  const networkPromise = fetch(request)
    .then(async (fresh) => {
      if (fresh && fresh.ok) {
        await cache.put(request, fresh.clone());
      }
      return fresh;
    })
    .catch(() => null);

  if (cached) {
    event.waitUntil(networkPromise);
    return cached;
  }

  const fresh = await networkPromise;
  return fresh || offlineResponse();
}

function offlineResponse() {
  return new Response("MyPen is offline and this resource is not cached yet.", {
    status: 503,
    statusText: "Offline",
    headers: { "Content-Type": "text/plain; charset=utf-8" },
  });
}
