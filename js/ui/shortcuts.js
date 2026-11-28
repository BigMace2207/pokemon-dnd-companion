// Two keyboard shortcuts for desktop use, active everywhere:
//   /    jump to the page's search box (when it has one)
//   Esc  close the Quick Console / Dice Tray if either is open
// Neither fires while you're typing in a field (except Esc, which always
// closes a floating panel), so they never get in the way of normal input.

function isTyping(target) {
  const t = target;
  return !!t && (t.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(t.tagName));
}

// getClientRects() is empty for display:none, and (unlike offsetParent) works for fixed-position panels
function visible(el) {
  return !!el && el.getClientRects().length > 0;
}

function closeFloatingPanels() {
  let closed = false;
  for (const [panelSel, btnId] of [[".quick-console-panel", "quickConsoleBtn"], [".dice-widget-panel", "diceWidgetBtn"]]) {
    const panel = document.querySelector(panelSel);
    if (panel && panel.style.display !== "none" && visible(panel)) {
      document.getElementById(btnId)?.click(); // the button toggles its own panel
      closed = true;
    }
  }
  return closed;
}

export function toggleUiHidden(on) {
  const root = document.documentElement;
  const hide = on === undefined ? !root.classList.contains("ui-hidden") : on;
  root.classList.toggle("ui-hidden", hide);
  if (!hide) window.__uiShownAt = performance.now();   // (so the Esc that brought it back doesn't also open the pause menu)
}

export function mountShortcuts() {
  window.addEventListener("keydown", (e) => {
    // F1: hide the interface to see the board on its own; press it again (or Esc) to bring it back
    if (e.key === "F1" && !e.ctrlKey && !e.altKey && !e.metaKey) { e.preventDefault(); toggleUiHidden(); return; }
    if (e.key === "Escape" && document.documentElement.classList.contains("ui-hidden")) { toggleUiHidden(false); return; }
    // the ones the right-click menu lists (js/ui/appMenus.js)
    if (e.ctrlKey && e.key === ",") { e.preventDefault(); location.hash = "#settings"; return; }
    if (e.altKey && !e.ctrlKey && !e.metaKey) {
      const k = e.key.toLowerCase();
      if (k === "d") { e.preventDefault(); document.getElementById("diceWidgetBtn")?.click(); }
      else if (k === "p") { const b = document.getElementById("pingWidgetBtn"); if (b && !b.hidden) { e.preventDefault(); b.click(); } }
      else if (k === "h") { e.preventDefault(); import("./appMenus.js").then((m) => m.goHome()); }
      else if (k === "t") { e.preventDefault(); import("./appMenus.js").then((m) => m.goTeam()); }
      else if (k === "r") { e.preventDefault(); import("./appMenus.js").then((m) => m.goTo("trainer")); }
      return;
    }
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === "Escape") {
      if (closeFloatingPanels()) e.preventDefault();
      return;
    }
    if (e.key === "/" && !isTyping(e.target)) {
      const search = [...document.querySelectorAll('main input[type="text"], main input[type="search"]')].find(visible);
      if (search) {
        e.preventDefault();
        search.focus();
        search.select?.();
      }
    }
  });
}
