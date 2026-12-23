const scope = self.registration.scope;
const prefix = "smartscan-web:" + scope;
const key = prefix + version;
const paths = new Map(
  files.map(([file, hash]) => [new URL(file, scope).href, hash]),
);
self.addEventListener("install", (event) =>
  event.waitUntil(
    (async () => {
      const cache = await caches.open(key);
      try {
        for (const [url, hash] of paths) {
          const response = await fetch(url, {
            integrity: "sha256-" + hash,
            cache: "reload",
            redirect: "error",
          });
          if (!response.ok) throw Error("Missing asset");
          await cache.put(url, response);
        }
      } catch (e) {
        await caches.delete(key);
        throw e;
      }
    })(),
  ),
);
self.addEventListener("activate", (event) =>
  event.waitUntil(
    (async () => {
      for (const name of await caches.keys())
        if (name.startsWith(prefix) && name !== key) await caches.delete(name);
      await self.clients.claim();
    })(),
  ),
);
self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET") return;
  const url =
    event.request.mode === "navigate"
      ? scope + "index.html"
      : event.request.url;
  if (paths.has(url))
    event.respondWith(
      (async () => {
        const cache = await caches.open(key);
        const hit = await cache.match(url);
        if (hit) return hit;
        const response = await fetch(url, {
          integrity: "sha256-" + paths.get(url),
        });
        if (response.ok) await cache.put(url, response.clone());
        return response;
      })(),
    );
});
self.addEventListener("message", (event) => {
  if (event.data !== "verify") return;
  event.waitUntil(
    (async () => {
      const cache = await caches.open(key);
      for (const [url, expected] of paths) {
        const hit = await cache.match(url);
        if (
          !hit ||
          btoa(
            String.fromCharCode(
              ...new Uint8Array(
                await crypto.subtle.digest("SHA-256", await hit.arrayBuffer()),
              ),
            ),
          ) !== expected
        ) {
          event.ports[0].postMessage(false);
          return;
        }
      }
      event.ports[0].postMessage(true);
    })(),
  );
});
