/* LVCYW app: reconnect screen.
   The app shows this page when the member portal can't be loaded. It waits a little (longer after
   each failed try), then opens the portal again. If that fails too, the app brings this page back,
   so the number of tries is kept in sessionStorage. */
(function () {
  var PORTAL = 'https://portal.lvcyw.org/';
  var KEY = 'lvcyw-reconnect';
  var waits = [2500, 4000, 6000, 9000, 12000];
  var title = document.getElementById('title'), text = document.getElementById('text'), hint = document.getElementById('hint');
  var n = 0, timer = null, cardShown = false, CARD_WAIT = 15000;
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
  // When the network comes back (force), reconnect at once even if the card is showing.
  function schedule(ms, force) { clearTimeout(timer); timer = setTimeout(go, cardShown && !force ? Math.max(ms, CARD_WAIT) : ms); }

  // Membership card saved on the phone by the portal (App settings), so members can show it without internet.
  // If the member turned on the app lock, the card is shown only after Face ID / fingerprint / passcode.
  function esc(v) { return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function showCard() {
    var C = window.Capacitor, Pl = C && C.Plugins;
    var Pref = Pl && C.isPluginAvailable && C.isPluginAvailable('Preferences') ? Pl.Preferences : null;
    if (!Pref) return;
    Promise.all([Pref.get({ key: 'lvcyw.card' }), Pref.get({ key: 'lvcyw.lock' })]).then(function (r) {
      var c = null;
      try { c = JSON.parse(r[0] && r[0].value); } catch (e) {}
      if (!c || !c.name) return;
      var box = document.getElementById('card'), btn = document.getElementById('showcard');
      var du = c.dues;
      box.innerHTML = '<h2>LVCYW member</h2><b>' + esc(c.name) + '</b><dl>' +
        '<div><dt>Membership no.</dt><dd>' + esc(c.number || 'Not yet issued') + '</dd></div>' +
        '<div><dt>Status</dt><dd>' + esc(c.status) + '</dd></div>' +
        '<div><dt>Shares</dt><dd>' + esc(c.shares) + '</dd></div>' +
        '<div><dt>Value</dt><dd>' + esc(c.value) + '</dd></div>' +
        (du ? '<div><dt>Contributions</dt><dd>' + esc(du.total) + '</dd></div><div><dt>This year</dt><dd>' + esc(du.paid) + '</dd></div>' : '') +
        '</dl>' + (du ? '<em>' + esc(du.month + ': ' + du.label) + '</em>' : '') +
        '<small>Saved ' + esc(c.saved) + '. Reconnect to see the latest.</small>';
      var reveal = function () { box.hidden = false; btn.hidden = true; document.body.classList.add('has-card'); cardShown = true; schedule(CARD_WAIT); };
      var bio = C.isPluginAvailable('NativeBiometric') ? Pl.NativeBiometric : null;
      if (r[1] && r[1].value === '1' && bio) {
        btn.hidden = false;
        btn.addEventListener('click', function () {
          bio.verifyIdentity({ reason: 'Show your LVCYW membership card', title: 'LVCYW', negativeButtonText: 'Cancel', useFallback: true, maxAttempts: 3 }).then(reveal).catch(function () {});
        });
      } else {
        reveal();
      }
    }).catch(function () {});
  }

  // Native network events (Capacitor Network plugin) are more reliable than the browser's.
  try {
    var Net = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.Network;
    if (Net) Net.addListener('networkStatusChange', function (st) { if (st && st.connected) schedule(800, true); });
  } catch (e) {}
  document.getElementById('retry').addEventListener('click', function () {
    n = 0; remember(0); go();
  });
  window.addEventListener('online', function () { schedule(800, true); });
  window.addEventListener('offline', function () { show(); schedule(3000); });
  show();
  showCard();
  schedule(waits[Math.min(n, waits.length - 1)]);
})();
