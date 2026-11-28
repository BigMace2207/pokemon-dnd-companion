// The release stage of a game system, from its manifest (js/systems/*/index.js: version, stage): a small "β Beta" pill
// beside its name (the start screen, the hub title) and a "Version 0.9.0 · Beta" line under it on the start screen.

import { el } from "./components.js";

export function betaBadge(sys, small = false) {
  if (!sys || sys.stage !== "beta") return null;
  return el("span", { class: `beta-badge${small ? " small" : ""}`, title: `${sys.name} is in beta${sys.version ? `: version ${sys.version}` : ""}` }, [el("span", { "aria-hidden": "true" }, "β"), " Beta"]);
}

export function versionLine(sys) {
  return sys?.version ? el("p", { class: "start-version" }, `Version ${sys.version}${sys.stage === "beta" ? " · Beta" : ""}`) : null;
}
