// The start screen: shown after signing in and before the rest of the app -- pick which campaign this device is playing in,
// create a new one, or join one with an invite code. It is two screens side by side (one above the other on a phone): the
// Dungeons & Dragons side, lava, and the Pokémon D&D side, deep space with Rayquaza's constellation as its logo. Each side lists
// that game's campaigns and creates new ones for that game. Not part of the normal VIEWS router (see js/app.js): it renders straight
// into the main container and only calls onEnter() once a campaign has actually been chosen, at which point app.js mounts the real
// app scoped to that campaign (js/core/network.js's setActiveCampaign).

import { el } from "../ui/components.js";
import { listMyCampaigns, createCampaign, joinCampaign } from "../core/network.js";
import { getSystem } from "../systems/registry.js";
import { betaBadge, versionLine } from "../ui/betaBadge.js";
import { rayquazaConstellation } from "../fx/constellation.js";
import { lavaSky } from "../fx/lavaTheme.js";
import { logout } from "../account/account.js";
import { recentCampaigns, noteRecentCampaign } from "../core/deviceSettings.js";

// the two sides: which game, what to call it, and the picture at the top
const SIDES = [
  { id: "dnd5e", cls: "dnd", title: "Cosmos Dungeons", blurb: "Characters, spells, monsters, dice and combat. A hub of lava and iron.", create: "Start a D&D campaign" },
  { id: "pokemon-dnd", cls: "pokemon", title: "Cosmos Pokémon", blurb: "Trainers, Pokémon, dice-based battles and catching, under a sky full of stars.", create: "Start a Pokémon campaign" },
];

// a d20 in lava colours: the Dungeons & Dragons side's logo
const D20 = `<svg viewBox="0 0 120 120" class="start-emblem" aria-hidden="true">
  <defs><linearGradient id="start-d20" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffd27a"/><stop offset=".55" stop-color="#ff7a2a"/><stop offset="1" stop-color="#c8280e"/></linearGradient></defs>
  <polygon points="60,6 108,34 108,86 60,114 12,86 12,34" fill="rgba(24,6,3,.6)" stroke="url(#start-d20)" stroke-width="3" stroke-linejoin="round"/>
  <polygon points="60,6 108,86 12,86" fill="none" stroke="url(#start-d20)" stroke-width="2" stroke-linejoin="round"/>
  <path d="M12 34L60 60L108 34M60 60V114M60 60L12 86M60 60L108 86" fill="none" stroke="url(#start-d20)" stroke-width="1.6" stroke-linejoin="round" opacity=".7"/>
  <text x="60" y="76" text-anchor="middle" font-family="Cinzel, Georgia, serif" font-size="26" font-weight="700" fill="url(#start-d20)">20</text>
</svg>`;

export async function renderCampaignSelect(container, networkId, onEnterCampaign) {
  // the sign-in form's field can still hold focus (and the phone keeps its keyboard up, squashing this page): let go of it
  if (document.activeElement instanceof HTMLElement && document.activeElement !== document.body) document.activeElement.blur();
  container.innerHTML = "";
  const onEnter = (id) => { noteRecentCampaign(id); onEnterCampaign(id); };

  // ---- one side: its backdrop, logo, title, campaigns, and a way to start a new one
  const lists = new Map();
  function sidePanel(side) {
    const bg = el("div", { class: "start-bg", "aria-hidden": "true" }, side.cls === "dnd" ? [lavaSky("hub-lava-sky")] : [el("div", { class: "start-stars" }), el("div", { class: "start-nebula" })]);
    const logo = el("div", { class: "start-logo" });
    if (side.cls === "dnd") logo.innerHTML = D20; else logo.append(rayquazaConstellation("start-constellation"));
    const list = el("div", { class: "start-list" });
    lists.set(side.id, list);

    const name = el("input", { type: "text", class: "start-input", placeholder: "Name your campaign", "aria-label": `${side.title} campaign name`, maxlength: "60" });
    // Which rules the new campaign uses: two themed pills (a radio group), the picked one lit like a coal
    let chosen = "2014";
    const pills = [["2014", "2014 rules", "SRD 5.1"], ["2024", "2024 rules", "SRD 5.2"]].map(([value, label, srd]) => {
      const b = el("button", { type: "button", role: "radio", class: "start-ed", "aria-checked": String(value === chosen) }, [el("strong", {}, label), el("small", {}, srd)]);
      b.addEventListener("click", () => { chosen = value; pills.forEach((p) => p.setAttribute("aria-checked", String(p === b))); });
      return b;
    });
    const edition = side.id === "dnd5e" ? el("div", { class: "start-editions", role: "radiogroup", "aria-label": "D&D rules version" }, pills) : null;
    const go = el("button", { type: "button", class: "start-btn" }, "Create");
    const msg = el("p", { class: "start-msg", role: "status" });
    async function create() {
      if (!name.value.trim()) { msg.textContent = "Give it a name first."; return; }
      go.disabled = true; msg.textContent = "";
      const result = await createCampaign(name.value.trim(), networkId, side.id, chosen);
      go.disabled = false;
      if (!result?.id) { msg.textContent = "Couldn't create the campaign. Check your connection and try again."; return; }
      onEnter(result.id);
    }
    go.addEventListener("click", create);
    name.addEventListener("keydown", (e) => { if (e.key === "Enter") create(); });

    // On a phone each side is one row (css/mobile.css): its logo on the left, its three most recent campaigns on the right,
    // then "View all campaigns" (the rest of the list, in place) and "New campaign" (the create form, folded until asked for).
    const panel = el("section", { class: `start-panel ${side.cls}`, "aria-label": side.title });
    const viewAll = el("button", { type: "button", class: "start-more-btn start-view-all" }, "View all campaigns");
    viewAll.addEventListener("click", () => showAll(viewAll));
    const newBtn = el("button", { type: "button", class: "start-more-btn start-new-btn", "aria-expanded": "false" }, "New campaign");
    newBtn.addEventListener("click", () => {
      const on = panel.classList.toggle("creating");
      newBtn.setAttribute("aria-expanded", String(on));
      if (on) name.focus();
    });
    panel.append(
      bg,
      logo,
      // the side's name with its Beta badge, and its version underneath (both from the system's manifest)
      el("h2", { class: "start-title" }, [side.title, betaBadge(getSystem(side.id))]),
      versionLine(getSystem(side.id)),
      el("p", { class: "start-tag" }, side.blurb),
      list,
      el("div", { class: "start-more" }, [viewAll, newBtn]),
      el("div", { class: "start-new" }, [el("h3", {}, side.create), el("div", { class: "start-new-row" }, [name, go]), edition, msg].filter(Boolean)),
    );
    panel.__viewAll = viewAll;
    return panel;
  }

  function campaignRow(c) {
    const meta = `${c.memberCount} member${c.memberCount === 1 ? "" : "s"}`;
    const b = el("button", { type: "button", class: "start-camp", "aria-label": `Enter ${c.name}` }, [
      el("span", { class: "start-camp-main" }, [el("strong", {}, c.name), el("small", {}, meta)]),
      c.isOwner ? el("span", { class: "start-owner" }, "Owner") : null,
      el("span", { class: "start-go", "aria-hidden": "true" }, "→"),
    ].filter(Boolean));
    b.addEventListener("click", () => onEnter(c.id));
    return b;
  }

  // ---- join with a code (the code knows which game it is for)
  const codeInput = el("input", { type: "text", class: "start-input", placeholder: "Invite code", "aria-label": "Invite code from the campaign owner" });
  const joinBtn = el("button", { type: "button", class: "start-btn ghost" }, "Join a campaign");
  const joinMsg = el("span", { class: "start-msg", role: "status" });
  joinBtn.addEventListener("click", async () => {
    const code = codeInput.value.trim();
    if (!code) { joinMsg.textContent = "Enter an invite code first."; return; }
    joinBtn.disabled = true;
    const result = await joinCampaign(code, networkId);
    joinBtn.disabled = false;
    if (!result?.id) { joinMsg.textContent = "No campaign found with that invite code."; return; }
    onEnter(result.id);
  });
  codeInput.addEventListener("keydown", (e) => { if (e.key === "Enter") joinBtn.click(); });
  const signOut = el("button", { type: "button", class: "start-link" }, "Sign out");
  signOut.addEventListener("click", async () => { await logout(); location.reload(); });

  // "Download the app here", bottom right: a link to fluxdev.org/download. Not shown inside the app itself (it has a window.pywebview).
  const getApp = el("p", { class: "start-app" }, ["Want a better experience? Download the app ", el("a", { href: "/download" }, "here")]);
  const inApp = () => typeof window.pywebview !== "undefined";
  getApp.hidden = inApp();
  window.addEventListener("pywebviewready", () => { getApp.hidden = true; }, { once: true });   // (the app's bridge arrives a moment after the page)

  // ---- every campaign in one list (from "View all campaigns"): most recent first, both games together, a coloured dot
  // for which game each one is. Back returns to the two sides.
  const allList = el("div", { class: "start-all-list", role: "list" });
  const back = el("button", { type: "button", class: "start-more-btn start-all-back" }, "← Back");
  const allView = el("section", { class: "start-all", "aria-label": "All campaigns", hidden: "" }, [
    el("header", { class: "start-all-head" }, [back, el("h2", {}, "All campaigns"), el("span", { class: "start-all-count" })]),
    allList,
  ]);
  let lastOpener = null;
  function showAll(opener) {
    lastOpener = opener;
    page.classList.add("all-open");
    allView.hidden = false;
    allList.scrollTop = 0;
    back.focus({ preventScroll: true });
  }
  back.addEventListener("click", () => { page.classList.remove("all-open"); allView.hidden = true; lastOpener?.focus({ preventScroll: true }); });

  // back to the title screen (js/ui/intro.js shows it once per visit: forget that it was seen, and start again)
  const toTitle = el("button", { type: "button", class: "start-back", "aria-label": "Back to the title screen" }, "← Back");
  toTitle.addEventListener("click", () => {
    try { sessionStorage.removeItem("pkdnd.intro.seen"); localStorage.removeItem("pkdnd.intro.seen-at"); } catch { /* storage blocked */ }
    location.reload();
  });

  const page = el("div", { class: "start-page" }, [
    toTitle,
    el("div", { class: "start-panels" }, SIDES.map(sidePanel)),
    allView,
    el("div", { class: "start-join" }, [codeInput, joinBtn, joinMsg, signOut, getApp]),
  ]);
  container.appendChild(page);

  // 2. Nothing takes focus on its own as the page opens: on a phone that would raise the keyboard over the list (iOS can
  // hand the sign-in form's focus on to the next text box). For a moment after opening, a focus nobody asked for (no
  // tap, click or key first) is let go of again.
  let asked = false;
  const ask = () => { asked = true; };
  page.addEventListener("pointerdown", ask, true);
  page.addEventListener("keydown", ask, true);
  const unasked = (e) => { if (!asked && e.target instanceof HTMLElement && e.target.matches("input, textarea")) e.target.blur(); };
  page.addEventListener("focusin", unasked);
  setTimeout(() => page.removeEventListener("focusin", unasked), 1500);
  requestAnimationFrame(() => { if (!asked && page.contains(document.activeElement) && document.activeElement.matches("input, textarea")) document.activeElement.blur(); });

  // ---- fill in each side's campaigns: the ones this device opened most recently first, then the newest
  const campaigns = (await listMyCampaigns(networkId)) || [];
  const recent = recentCampaigns();
  const byRecent = (a, b) => (recent[b.id] || 0) - (recent[a.id] || 0) || (b.createdAt || 0) - (a.createdAt || 0);
  const kindOf = (c) => (getSystem(c.system) ? c.system : "pokemon-dnd");
  allList.replaceChildren(...[...campaigns].sort(byRecent).map((c) => {
    const kind = kindOf(c) === "dnd5e" ? "dnd" : "pokemon";
    const row = campaignRow(c);
    row.classList.add("start-all-row", kind);
    row.setAttribute("role", "listitem");
    row.prepend(el("span", { class: `start-dot ${kind}`, title: kind === "dnd" ? "Cosmos Dungeons" : "Cosmos Pokémon", "aria-label": kind === "dnd" ? "Cosmos Dungeons" : "Cosmos Pokémon" }));
    return row;
  }));
  allView.querySelector(".start-all-count").textContent = `${campaigns.length}`;
  for (const side of SIDES) {
    const mine = campaigns.filter((c) => kindOf(c) === side.id).sort(byRecent);
    lists.get(side.id).replaceChildren(...(mine.length ? mine.map(campaignRow) : [el("p", { class: "start-empty" }, "No campaigns yet. Start one, or join with an invite code.")]));
    const panel = lists.get(side.id).closest(".start-panel");
    panel.classList.toggle("few", campaigns.length <= 1);   // the combined list is worth opening once there's more than one
    panel.__viewAll.textContent = `View all campaigns (${campaigns.length})`;
    if (!mine.length) panel.classList.add("creating");   // nothing to pick yet: the create form is open
  }
}
