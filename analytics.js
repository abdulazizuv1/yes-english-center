/* Google Analytics 4 (G-C35MNGCK4V) for every public page of the site.
 *
 * Loaded with a plain <script src="/analytics.js?v=…"> in each page's <head>
 * (before the page's own modules), it defines at once:
 *   window.gtag                     the standard Google tag function
 *   window.yesTrack(name, params)   sends an event (the site's own code calls
 *                                   it as window.yesTrack?.(…), so a page
 *                                   without this file simply sends nothing)
 *   window.yesIdentify(uid, role)   ties the visit to a signed-in account:
 *                                   the Firebase uid (never a name or an
 *                                   email) and a `user_role` property, so
 *                                   staff traffic can be filtered out
 *   window.yesPageView(path, title) a page view for an in-app route
 *
 * <script … data-spa> (the React dashboard) turns off the automatic page
 * view: its routes live after "#/", which GA cannot tell apart, so the
 * dashboard reports each route itself through yesPageView.
 *
 * Nothing is sent from a development machine (localhost, 127.0.0.1, …) so
 * testing does not pollute the statistics; add ?ga_debug=1 to the address to
 * send from there anyway (with debug_mode on, for GA's DebugView).
 *
 * Staff tools under /settings/admin/ deliberately do not load this file. */
(function () {
  var ID = 'G-C35MNGCK4V';
  var script = document.currentScript;
  var host = location.hostname;
  var debug = /[?&]ga_debug=1\b/.test(location.search);
  var dev = host === 'localhost' || host === '127.0.0.1' || host === '[::1]' ||
    host === '' || /\.(localhost|test|local)$/.test(host) || location.protocol === 'file:';
  var on = !dev || debug;

  window.dataLayer = window.dataLayer || [];
  function gtag() { window.dataLayer.push(arguments); }
  window.gtag = window.gtag || gtag;

  window.yesTrack = function (name, params) {
    if (on) window.gtag('event', name, params || {});
  };
  window.yesIdentify = function (uid, role) {
    if (!on) return;
    if (uid) window.gtag('set', { user_id: uid });
    if (role) window.gtag('set', 'user_properties', { user_role: role });
  };
  window.yesPageView = function (path, title) {
    if (!on) return;
    window.gtag('event', 'page_view', {
      page_location: location.origin + path,
      page_title: title || document.title,
    });
  };

  if (!on) return;

  var config = {};
  if (script && script.hasAttribute('data-spa')) config.send_page_view = false;
  if (debug) config.debug_mode = true;   // GA reads any value here as "on": set only when wanted
  window.gtag('js', new Date());
  window.gtag('config', ID, config);

  var tag = document.createElement('script');
  tag.async = true;
  tag.src = 'https://www.googletagmanager.com/gtag/js?id=' + ID;
  document.head.appendChild(tag);

  // Phone, Telegram and Instagram links: the ways people get in touch.
  // GA already logs clicks to other sites, but not tel: links, and this
  // gives all three one event to count.
  document.addEventListener('click', function (e) {
    var a = e.target && e.target.closest ? e.target.closest('a[href]') : null;
    if (!a) return;
    var href = a.getAttribute('href') || '';
    var method =
      /^tel:/i.test(href) ? 'phone' :
      /^https?:\/\/(www\.)?(t\.me|telegram\.me)\//i.test(href) ? 'telegram' :
      /^https?:\/\/(www\.)?instagram\.com\//i.test(href) ? 'instagram' : '';
    if (method) window.yesTrack('contact_click', { method: method, link_url: href });
  }, true);
})();
