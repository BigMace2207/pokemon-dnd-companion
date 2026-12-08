// A small level-up flourish: the Pokémon's sprite pops up near the bottom of the screen with "Lv N", a ring and a few
// sparkles, with a rising chime. Opacity / transform only, about 1.4s; reduced motion gets a plain fade.

import { spriteImg } from "../pokemon/sprites.js";
import { hubSound } from "./hubSound.js";

export function playLevelUpFx({ dex = null, name = "Pokémon", toLevel = null, from = null } = {}) {
  if (typeof document === "undefined") return;
  try { hubSound("levelup"); } catch { /* no audio */ }
  const box = document.createElement("div");
  box.className = "lvfx";
  box.setAttribute("role", "status");
  const ring = document.createElement("span"); ring.className = "lvfx-ring"; ring.setAttribute("aria-hidden", "true");
  const card = document.createElement("div"); card.className = "lvfx-card";
  if (dex) card.appendChild(spriteImg(dex, { alt: "", className: "lvfx-sprite" }));
  const text = document.createElement("div"); text.className = "lvfx-text";
  const up = document.createElement("b"); up.textContent = `▲ Lv ${toLevel ?? ""}`.trim();
  const sub = document.createElement("small"); sub.textContent = from != null && toLevel != null && toLevel - from > 1 ? `${name} grew ${toLevel - from} levels!` : `${name} grew!`;
  text.append(up, sub); card.appendChild(text);
  box.append(ring, card);
  for (let i = 0; i < 6; i++) {
    const s = document.createElement("span"); s.className = "lvfx-spark"; s.setAttribute("aria-hidden", "true");
    s.style.setProperty("--dx", `${(i - 2.5) * 22}px`); s.style.setProperty("--dy", `${-34 - (i % 3) * 14}px`); s.style.animationDelay = `${i * 40}ms`;
    box.appendChild(s);
  }
  document.body.appendChild(box);
  setTimeout(() => box.remove(), 1700);
}
