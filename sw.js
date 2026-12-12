/* Tickly service worker: lets the app open offline.
   The app page (index.html): a fresh launch opens the saved copy, so a new version never swaps in by itself; a reload while the app is open fetches the latest.
   The app asks the server about updates (index.html?_=) and only saves the new page when you tap Update now (index.html?apply=).
   Other files of yours: network first, cache as the offline fallback.
   Firebase library and fonts: cached after the first visit. */
const V = "tickly-v25";
const CORE = ["./", "./index.html", "./manifest.json", "./icon.svg", "./icon-192.png", "./icon-512.png", "./apple-touch-icon.png", "./firebase-config.js"];

const isPage = (u) => /\/(index\.html)?$/.test(u.pathname);

self.addEventListener("install", (e) => {
  e.waitUntil(
    caches.open(V).then((c) => Promise.all(CORE.map(async (u) => {
      try {
        if (u === "./" || u === "./index.html") {
          // keep the page you are already on; a new page only arrives through Update now
          const old = await caches.match("./index.html", { ignoreSearch: true });
          if (old) { await c.put("./index.html", old.clone()); await c.put("./", old.clone()); return; }
        }
        await c.add(new Request(u, { cache: "reload" }));
      } catch (err) {}
    }))).then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys()
      .then((ks) => Promise.all(ks.filter((k) => k !== V).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin === location.origin) {
    if (isPage(url)) {
      if (url.searchParams.has("_")) { e.respondWith(fetch(req)); return; }
      if (url.searchParams.has("apply")) {
        e.respondWith(fetch(req).then((res) => {
          if (res && res.ok) { const a = res.clone(), b = res.clone(); caches.open(V).then((c) => { c.put("./index.html", a); c.put("./", b); }); }
          return res;
        }));
        return;
      }
      e.respondWith((async () => {
        const cache = await caches.open(V);
        const hit = await caches.match("./index.html", { ignoreSearch: true });
        // A reload while the app is already open means "get the latest" (the old Update now button just reloads).
        // A fresh launch opens the saved copy, so nothing changes until you decide.
        let open = false;
        if (req.mode === "navigate") { try { open = (await self.clients.matchAll({ type: "window" })).length > 0; } catch (err) {} }
        if (!hit || open) {
          try {
            const res = await fetch(req);
            if (res && res.ok) { await cache.put("./index.html", res.clone()); await cache.put("./", res.clone()); return res; }
          } catch (err) {}
        }
        return hit || fetch(req);
      })());
      return;
    }
    e.respondWith(
      fetch(req)
        .then((res) => {
          if (res && res.ok) { const copy = res.clone(); caches.open(V).then((c) => c.put(req, copy)); }
          return res;
        })
        .catch(() => caches.match(req, { ignoreSearch: true }).then((r) => r || caches.match("./index.html")))
    );
    return;
  }
  const lib = url.host === "www.gstatic.com" && url.pathname.indexOf("/firebasejs/") === 0;
  const fonts = url.host === "fonts.googleapis.com" || url.host === "fonts.gstatic.com";
  if (lib || fonts) {
    e.respondWith(
      caches.open(V).then((c) =>
        c.match(req).then((hit) => {
          const net = fetch(req).then((res) => { if (res && (res.ok || res.type === "opaque")) c.put(req, res.clone()); return res; }).catch(() => hit);
          return hit || net;
        })
      )
    );
  }
});
