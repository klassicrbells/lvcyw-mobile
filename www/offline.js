/* LVCYW app: reconnect screen.
   The app shows this page when the member portal can't be loaded. It waits a little (longer after
   each failed try), then opens the portal again. If that fails too, the app brings this page back,
   so the number of tries is kept in sessionStorage. */
(function () {
  var PORTAL = 'https://portal.lvcyw.org/';
  var KEY = 'lvcyw-reconnect';
  var waits = [2500, 4000, 6000, 9000, 12000];
  var title = document.getElementById('title'), text = document.getElementById('text'), hint = document.getElementById('hint');
  var n = 0, timer = null;
  // Count tries only within one outage: a try more than 2 minutes ago starts the count again.
  try {
    var saved = (sessionStorage.getItem(KEY) || '').split(':');
    if (Date.now() - (parseInt(saved[1], 10) || 0) < 120000) n = parseInt(saved[0], 10) || 0;
  } catch (e) {}
  function remember(v) { try { sessionStorage.setItem(KEY, v + ':' + Date.now()); } catch (e) {} }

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
  function go() {
    clearTimeout(timer);
    show();
    // Don't wait for navigator.onLine: some Android phones keep it false after the network is
    // back. Opening the portal is the real test; if it fails, the app shows this page again.
    remember(n + 1);
    try { console.log('LVCYW reconnect: opening the portal, try ' + (n + 1)); } catch (e) {}
    location.replace(PORTAL);
  }
  function schedule(ms) { clearTimeout(timer); timer = setTimeout(go, ms); }

  // Native network events (Capacitor Network plugin) are more reliable than the browser's.
  try {
    var Net = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.Network;
    if (Net) Net.addListener('networkStatusChange', function (st) { if (st && st.connected) schedule(800); });
  } catch (e) {}
  document.getElementById('retry').addEventListener('click', function () {
    n = 0; remember(0); go();
  });
  window.addEventListener('online', function () { schedule(800); });
  window.addEventListener('offline', function () { show(); schedule(3000); });
  show();
  schedule(waits[Math.min(n, waits.length - 1)]);
})();
