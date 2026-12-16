/* LVCYW app: reconnect screen. Tries the portal again with growing gaps and opens it as soon as it answers. */
(function () {
  var PORTAL = 'https://portal.lvcyw.org/';
  var title = document.getElementById('title'), text = document.getElementById('text'), hint = document.getElementById('hint');
  var waits = [2000, 3000, 5000, 8000, 10000], n = 0, timer = null, busy = false;
  function online() { return navigator.onLine !== false; }
  function show() {
    if (!online()) {
      title.textContent = "You're offline";
      text.textContent = 'Turn on mobile data or Wi-Fi. LVCYW opens by itself when you are back online.';
    } else if (n > 2) {
      title.textContent = 'Still connecting…';
      text.textContent = 'The network is slow right now. We keep trying for you.';
    } else {
      title.textContent = 'Connecting to LVCYW';
      text.textContent = "Please wait, we're reconnecting you to the member portal.";
    }
    hint.textContent = n ? 'Attempt ' + (n + 1) : '';
  }
  function attempt() {
    clearTimeout(timer);
    if (busy) return;
    show();
    if (!online()) { timer = setTimeout(attempt, 3000); return; }
    busy = true;
    var ctl = window.AbortController ? new AbortController() : null;
    var stop = setTimeout(function () { if (ctl) ctl.abort(); }, 9000);
    fetch(PORTAL + '?lvcyw_ping=' + Date.now(), { method: 'HEAD', cache: 'no-store', mode: 'no-cors', signal: ctl ? ctl.signal : undefined })
      .then(function () { location.replace(PORTAL); })
      .catch(function () {
        busy = false; n++; show();
        timer = setTimeout(attempt, waits[Math.min(n, waits.length - 1)]);
      })
      .then(function () { clearTimeout(stop); });
  }
  document.getElementById('retry').addEventListener('click', function () { n = 0; busy = false; attempt(); });
  window.addEventListener('online', function () { n = 0; attempt(); });
  window.addEventListener('offline', show);
  timer = setTimeout(attempt, 1500);
  show();
})();
