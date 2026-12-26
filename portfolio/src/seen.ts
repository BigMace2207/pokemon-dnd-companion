import { PROJECTS } from "./data";

/* Counts which projects get opened, for the site owner's admin console: one number per project per day and nothing about who opened it (server.py,
   /api/portfolio/seen). Each is counted once a visit. Left alone for anyone whose browser asks not to be tracked. */
const done = new Set<string>(), quiet = () => (navigator as Navigator & { globalPrivacyControl?: boolean }).globalPrivacyControl || navigator.doNotTrack === "1";
export function seen(id: string) {
  if (done.has(id) || (id !== "visit" && !PROJECTS[id]) || quiet() || import.meta.env.DEV) return; done.add(id);
  void fetch("/api/portfolio/seen", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id }), keepalive: true }).catch(() => {});
}
