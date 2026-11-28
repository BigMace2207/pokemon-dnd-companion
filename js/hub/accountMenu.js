// The hub's account button and its menu (top right): who you are, every campaign you're in on both sides (Cosmos Dungeons
// and Cosmos Pokémon) to switch straight to, the start screen, the DM's "view as a player" preview, the icon colour,
// Settings and Sign out. js/views/hub.js owns the shared menu element and the preview itself; it passes them in here.
//
// ctx: {
//   menu, closeMenu(), openMenuAt(x, y, owner), root, accountBtn,   the hub's shared menu and where to put it
//   me, dnd, openFromHub(view), viewing() -> {name}|null,         who you are, which side, what you're doing
//   dmToken(), enterViewAs({id, name}), exitViewAs(),              the preview (hub.js)
// }

import { el } from "../ui/components.js";
import { loadSave } from "../core/storage.js";
import { iconColourPicker } from "../ui/iconColour.js";
import { listMyCampaigns, getRoster } from "../core/network.js";
import { logout } from "../account/account.js";
import { getSelectedCampaignId, setSelectedCampaignId, clearSelectedCampaignId } from "../core/deviceSettings.js";

// the icon colour lives in js/ui/iconColour.js (the Trainer page has the picker; a D&D campaign's menu keeps one)
export { paintIconColour as paintAccountColour } from "../ui/iconColour.js";

/** The account menu's two screens, bound to the hub. Returns { open(), openViewAs() }. */
export function accountMenu(ctx) {
  const { menu, closeMenu, openMenuAt, root, accountBtn } = ctx;
  const place = () => {
    const r = accountBtn.getBoundingClientRect(), rr = root.getBoundingClientRect();
    openMenuAt(r.right - rr.left - (menu.offsetWidth || 260), r.bottom - rr.top + 8, "account");
  };
  const item = (label, fn, cls = "") => { const b = el("button", { type: "button", class: `hub-menu-item ${cls}` }, label); b.addEventListener("click", () => { closeMenu(); fn(); }); return b; };
  const leave = (id) => { if (id) setSelectedCampaignId(id); else clearSelectedCampaignId(); location.hash = ""; location.reload(); };

  function open() {
    const camps = el("div", { class: "hub-acct-camps", role: "group", "aria-label": "Your campaigns" }, [el("p", { class: "hub-menu-note" }, "Loading campaigns…")]);
    const viewing = ctx.viewing();
    menu.classList.remove("wide");
    menu.replaceChildren(
      el("p", { class: "hub-menu-title" }, accountBtn.dataset.email || "Account"),
      el("p", { class: "hub-menu-note hub-acct-head" }, "Your campaigns"),
      camps,
      item("All campaigns…", () => leave(null)),
      ...(ctx.dmToken() ? [item("View as a player…", () => openViewAs())] : viewing ? [item(`Exit ${viewing.name}'s view`, () => ctx.exitViewAs())] : []),
      el("hr", { class: "hub-menu-rule" }),
      // (a Pokémon campaign picks the icon colour on the Trainer page; D&D has no Trainer page, so it stays here)
      ...(ctx.dnd ? [el("p", { class: "hub-menu-note hub-acct-head" }, "Icon colour"), iconColourPicker(), el("hr", { class: "hub-menu-rule" })] : []),
      item("Settings", () => ctx.openFromHub("settings")),
      item("Sign out", async () => { await logout(); location.reload(); }, "danger"),
    );
    const current = getSelectedCampaignId();
    listMyCampaigns(loadSave().networkId).then((list) => {
      if (!list.length) { camps.replaceChildren(el("p", { class: "hub-menu-note" }, "No campaigns yet.")); return; }
      camps.replaceChildren(...list.map((c) => {
        const here = c.id === current, dnd = c.system === "dnd5e";
        const b = el("button", { type: "button", class: `hub-menu-item hub-acct-camp ${dnd ? "dnd" : "pokemon"}${here ? " here" : ""}`, "aria-current": here ? "true" : null }, [
          el("span", { class: "hub-acct-dot", "aria-hidden": "true" }),
          el("span", { class: "hub-acct-name" }, c.name),
          el("small", {}, here ? "Here" : dnd ? "Dungeons" : "Pokémon"),
        ]);
        if (here) b.disabled = true; else b.addEventListener("click", () => { closeMenu(); leave(c.id); });
        return b;
      }));
    }).catch(() => camps.replaceChildren(el("p", { class: "hub-menu-note" }, "Couldn't load your campaigns.")));
    place();
  }

  // the DM picks whose view to preview: everyone in the campaign but the DMs
  async function openViewAs() {
    const list = el("div", { class: "hub-acct-camps" }, [el("p", { class: "hub-menu-note" }, "Loading the party…")]);
    menu.classList.remove("wide");
    menu.replaceChildren(el("p", { class: "hub-menu-title" }, "View as a player"), el("p", { class: "hub-menu-note" }, "See the hub and the map exactly as they do. Only your screen changes."), list);
    place();
    const roster = (await getRoster(ctx.dmToken()).catch(() => null)) || [];
    const people = roster.filter((p) => p.id && p.id !== ctx.me.id && !p.dm);
    if (!people.length) { list.replaceChildren(el("p", { class: "hub-menu-note" }, "Nobody else has joined yet.")); return; }
    list.replaceChildren(...people.map((p) => {
      const b = el("button", { type: "button", class: "hub-menu-item hub-acct-camp" }, [el("span", { class: "hub-acct-dot", "aria-hidden": "true" }), el("span", { class: "hub-acct-name" }, p.name || "Player"), el("small", {}, p.online ? "Online" : "")]);
      b.addEventListener("click", () => { closeMenu(); ctx.enterViewAs({ id: p.id, name: p.name }); });
      return b;
    }));
  }

  return { open, openViewAs };
}
