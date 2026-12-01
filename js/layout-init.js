// Picks the layout before first paint (no flash of the wrong one). The phone layout is a separate copy of the interface
// (css/mobile.css, js/mobile/): it turns on for a touch screen whose screen is phone-sized (its short side under 600px, so
// a phone stays a phone turned sideways and every iPad is a tablet), by what the device can do, never by sniffing the
// browser name. Other touch screens (iPads) get the full layout tuned for fingers: html.t, css/tablet.css. Settings ->
// Appearance can force the phone layout on or off. Keep this in step with js/ui/mobileMode.js.
(function () {
  var pref = "auto";
  try { pref = localStorage.getItem("pkdnd-layout") || "auto"; } catch (e) { /* storage blocked */ }
  var touch = !!(window.matchMedia && window.matchMedia("(pointer: coarse)").matches);
  var small = Math.min(screen.width || 9999, screen.height || 9999) < 600;
  var phone = pref === "phone" || (pref !== "desktop" && touch && small);
  document.documentElement.classList.toggle("m", phone);
  document.documentElement.classList.toggle("t", touch && !phone);
})();

// The graphics setting (js/ui/gfx.js), also before first paint so the heavy effects never start on Low or Medium.
// Keep the key and default in sync with js/ui/gfx.js.
(function () {
  var g = "medium";
  try { var v = localStorage.getItem("pkdnd-gfx"); if (v === "low" || v === "medium" || v === "high") g = v; } catch (e) { /* storage blocked */ }
  document.documentElement.setAttribute("data-gfx", g);
})();

// The interface preferences (js/ui/uiPrefs.js: Settings -> Interface and Accessibility), applied before first paint too.
// Keep the key, the ranges and the names in step with js/ui/uiPrefs.js.
(function () {
  var ui = {};
  try { ui = JSON.parse(localStorage.getItem("pkdnd-ui") || "{}") || {}; } catch (e) { ui = {}; }
  var root = document.documentElement, sizes = ui.sizes || {};
  Object.keys(sizes).forEach(function (id) {
    var v = Number(sizes[id]);
    if (/^[a-z]+$/.test(id) && v >= 60 && v <= 160) root.style.setProperty("--ui-" + id, String(v / 100));
  });
  var t = Number(ui.text);
  if (t >= 85 && t <= 150) root.style.setProperty("--ui-text", String(t / 100));
  var g = (ui.glass != null && (ui.glassSet === true || Number(ui.glass) !== 100)) ? Number(ui.glass) : 50;   // (half see-through unless chosen; js/ui/uiPrefs.js)
  if (g >= 20 && g < 100) { root.style.setProperty("--ui-glass", String(g / 100)); root.setAttribute("data-glass", "on"); }
  if (ui.dots === false) root.setAttribute("data-hub-dots", "off");
  if (ui.motion === "on") root.setAttribute("data-reduce-motion", "on");
  if (ui.contrast === true) root.setAttribute("data-contrast", "high");
  if (ui.focus === true) root.setAttribute("data-focus", "strong");
  // Scripts that ask "does this person want less motion?" ask matchMedia: with Reduce motion on, the answer is yes.
  var real = window.matchMedia && window.matchMedia.bind(window);
  if (real) {
    window.matchMedia = function (q) {
      if (/prefers-reduced-motion:\s*reduce/.test(String(q)) && root.getAttribute("data-reduce-motion") === "on") {
        return { matches: true, media: String(q), onchange: null, addEventListener: function () {}, removeEventListener: function () {}, addListener: function () {}, removeListener: function () {}, dispatchEvent: function () { return false; } };
      }
      return real(q);
    };
  }
})();

// Opened from the Home Screen (an installed web app): html.pwa (css/tablet.css and css/mobile.css use it; js/ui/intro.js
// doesn't replay the title screen every time iOS relaunches the app).
(function () {
  var standalone = window.navigator.standalone === true || (window.matchMedia && window.matchMedia("(display-mode: standalone)").matches);
  document.documentElement.classList.toggle("pwa", !!standalone);
})();
