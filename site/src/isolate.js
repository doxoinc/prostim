/* The page at /app is the page at /, cross-origin isolated (server/index.mjs sends it with COOP and COEP): only
   there may threads share memory, and so only there the Linux of a phone (src/linux.js) runs on several CPUs. A
   browser whose Linux runs on more than one (linux.js keeps dotop-isolate) is sent there from /, the address
   people have and the Home Screen opens; it says nothing else, and a person who chooses one CPU stays at /.

   An isolated page loads a picture from another site only when that site allows it. Steam, GitHub, Unsplash and
   the others dotop shows do allow it, but only to a request that asks the CORS way, which a plain <img> does
   not: a picture refused for that is asked again that way.

   That move is a second page after the first, so it is made once: the wish is also left for the service worker
   (src/sw.js), which from then on answers / with the isolated page itself.

   A classic script in the head, before the app: it moves the page before anything else starts. */
(function () {
  var KEY = 'dotop-isolate';
  var TRIED = 'dotop-isolate-at';
  try {
    if (self.caches && self.isSecureContext) {
      var wanted = localStorage.getItem(KEY) === '1';
      caches.open('dotop-flags').then(function (flags) { return wanted ? flags.put('/isolate-pages', new Response('1')) : flags.delete('/isolate-pages'); }).catch(function () {});
    }
  } catch (error) {}
  try {
    if (location.pathname === '/' && !self.crossOriginIsolated && localStorage.getItem(KEY) === '1') {
      // Once in a few seconds at most: an /app that comes back here (an old server) does not loop.
      var last = Number(sessionStorage.getItem(TRIED)) || 0;
      if (Date.now() - last > 10000) {
        sessionStorage.setItem(TRIED, String(Date.now()));
        self.dotopMoving = true;
        location.replace('/app' + location.search + location.hash);
        return;
      }
    }
  } catch (error) {}
  if (!self.crossOriginIsolated) return;
  document.addEventListener('error', function (event) {
    var image = event.target;
    if (!image || image.tagName !== 'IMG' || image.crossOrigin !== null || image.hasAttribute('data-cors')) return;
    var url;
    try { url = new URL(image.currentSrc || image.src, location.href); } catch (error) { return; }
    if (url.protocol !== 'https:' || url.origin === location.origin) return;
    image.setAttribute('data-cors', '');
    // Setting it loads the picture again.
    image.crossOrigin = 'anonymous';
  }, true);
})();
