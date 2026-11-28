// One live copy of the app per device. Two tabs (or app windows) on the same browser share one local save, so both
// pushing it, polling and posting hub moves led to one undoing the other. Each copy says hello on a BroadcastChannel
// when it starts; any older copy that hears a newer one pauses itself: it stops saving and stops talking to the server
// (network.js and storage.js check isInactive()), and covers itself with a notice. "Use this tab" reloads it, which
// makes it the newest, so the other one pauses instead.

const CHANNEL = "pkdnd-instance";
const me = { id: (crypto.randomUUID?.() || String(Math.random()).slice(2)), born: Date.now() };
let inactive = false;

/** True once a newer copy of the app has opened on this device. */
export function isInactive() { return inactive; }

export function startSingleTab() {
  if (typeof BroadcastChannel === "undefined") return;
  const ch = new BroadcastChannel(CHANNEL);
  ch.addEventListener("message", (e) => {
    const m = e.data;
    if (!m || m.id === me.id) return;
    // a newer copy (ties broken by id, so exactly one of two simultaneous starts stays live)
    if (m.type === "hello" && (m.born > me.born || (m.born === me.born && m.id > me.id))) pause();
  });
  ch.postMessage({ type: "hello", ...me });
}

function pause() {
  if (inactive) return;
  inactive = true;
  window.dispatchEvent(new CustomEvent("pkdnd-inactive"));
  const use = document.createElement("button");
  use.type = "button";
  use.className = "inactive-use";
  use.textContent = "Use this tab";
  use.addEventListener("click", () => location.reload());
  const card = document.createElement("div");
  card.className = "inactive-card";
  card.setAttribute("role", "alertdialog");
  card.setAttribute("aria-modal", "true");
  card.setAttribute("aria-labelledby", "inactive-title");
  card.innerHTML = `<span class="inactive-kicker">Paused</span><h2 id="inactive-title">Open in another tab</h2>
    <p>Cosmos D&amp;D was opened again on this device, so this copy has stopped saving and syncing. That keeps the two from
    overwriting each other.</p>`;
  card.append(use);
  const layer = document.createElement("div");
  layer.className = "inactive-layer";
  layer.append(card);
  document.body.append(layer);
  document.title = `Paused · ${document.title}`;
  use.focus();
}
