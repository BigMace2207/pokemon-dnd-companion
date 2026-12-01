// The title screen at fluxdev.org: the Beta announcement, "Cosmos D&D", PLAY, and the maker's credit with a way to the portfolio.
// Shown once per browser session (so reloading mid-game goes straight back in) before js/app.js's init() runs.
// Resolves when PLAY is pressed (or at once if it was already shown this session).

import { el } from "./components.js";
import { CHANGELOG, LATEST } from "./changelog.js";

const SEEN_KEY = "pkdnd.intro.seen";

function alreadySeen() {
  try { return sessionStorage.getItem(SEEN_KEY) === "1"; } catch { return false; }
}
function markSeen() {
  try { sessionStorage.setItem(SEEN_KEY, "1"); } catch { /* private mode: it just shows again next time */ }
}

export function showIntro() {
  if (alreadySeen()) return Promise.resolve();
  return new Promise((resolve) => {
    const play = el("button", { class: "intro-play", type: "button" }, "PLAY");
    // "What's new": bottom left, opposite the credit; opens the changelog (js/ui/changelog.js) over the title screen
    const whatsNew = el("button", { type: "button", class: "intro-whatsnew", "aria-haspopup": "dialog" }, [
      el("span", { class: "intro-whatsnew-kicker" }, "What's new"), el("span", {}, `Version ${LATEST.version} · ${LATEST.title}`),
    ]);
    whatsNew.addEventListener("click", () => openChangelog(whatsNew));
    const page = el("div", { class: "intro", role: "dialog", "aria-modal": "true", "aria-label": "Cosmos D&D" }, [
      el("div", { class: "start-bg intro-bg", "aria-hidden": "true" }, [el("i", { class: "start-stars" }), el("i", { class: "start-nebula" })]),
      el("main", { class: "intro-main" }, [
        // the announcement: Cosmos D&D is in beta
        el("p", { class: "intro-news", role: "note" }, [el("span", { class: "intro-news-mark", "aria-hidden": "true" }, "β"), el("span", {}, ["Celebrating ", el("strong", {}, "Cosmos D&D"), " entering ", el("strong", {}, "Beta")])]),
        el("img", { class: "intro-logo", src: "assets/cosmos-logo.svg", alt: "", width: "96", height: "96", draggable: "false" }),
        el("h1", { class: "intro-title" }, "Cosmos D&D"),
        play,
      ]),
      whatsNew,
      el("p", { class: "intro-credit" }, [
        el("span", {}, "Created by Mason Allen"),
        el("a", { class: "intro-more", href: "/portfolio" }, "More from Me"),
      ]),
    ]);
    document.body.append(page);
    play.focus({ preventScroll: true });

    let done = false;
    play.addEventListener("click", () => {
      if (done) return;
      done = true;
      markSeen();
      resolve();   // the app starts loading underneath while the screen fades
      const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
      if (calm || !page.animate) { page.remove(); return; }
      page.style.pointerEvents = "none";
      page.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 220, easing: "cubic-bezier(.23, 1, .32, 1)", fill: "forwards" })
        .finished.then(() => page.remove(), () => page.remove());
    });
  });
}

// The changelog: newest first, each release a numbered entry under a rule, in the reference-book look.
function openChangelog(opener) {
  const close = el("button", { type: "button", class: "cl-close", "aria-label": "Close" }, "×");
  const box = el("div", { class: "cl-box", role: "dialog", "aria-modal": "true", "aria-labelledby": "cl-title" }, [
    el("header", { class: "cl-head" }, [
      el("div", {}, [el("span", { class: "cl-kicker" }, "Changelog"), el("h2", { id: "cl-title" }, "What's new")]),
      close,
    ]),
    el("div", { class: "cl-list" }, CHANGELOG.map((r) => el("section", { class: "cl-entry" }, [
      el("div", { class: "cl-meta" }, [el("span", { class: "cl-version" }, r.version), el("span", { class: "cl-date" }, r.date)]),
      el("h3", {}, r.title),
      el("ul", {}, r.items.map((t) => el("li", {}, t))),
    ]))),
  ]);
  const layer = el("div", { class: "cl-layer" }, [box]);
  const shut = () => { layer.remove(); document.removeEventListener("keydown", onKey, true); opener?.focus({ preventScroll: true }); };
  const onKey = (e) => { if (e.key === "Escape") { e.stopPropagation(); shut(); } };
  close.addEventListener("click", shut);
  layer.addEventListener("pointerdown", (e) => { if (e.target === layer) shut(); });
  document.addEventListener("keydown", onKey, true);
  document.body.append(layer);
  close.focus({ preventScroll: true });
}
