// Prop sets for the hub's Props tool: themed libraries of drawn icons, each set in its own style (a field guide's ink,
// a star chart's glow, a dungeon woodcut, a town atlas, a haunted lantern-light). A prop is stored by "set:name"
// (24 characters at most, server.py), so boards keep working whatever the sets grow into; the original emoji props are the
// "Classic" set in hub.js and keep their plain names. Icons are 24x24 line drawings; the set decides the stroke.

export const PROP_SETS = [
  {
    id: "wild", name: "Wilderness", attrs: { stroke: "#d4e7bf", "stroke-width": "1.5" },
    items: [
      ["pine", "Pine", "M12 2l5 7h-3l4 6h-4l3 5H7l3-5H6l4-6H7zM12 20v2"],
      ["oak", "Oak", "M12 21v-6M8 15a5 5 0 0 1-1-9.8A5 5 0 0 1 16.5 5 4.5 4.5 0 0 1 16 15z"],
      ["reeds", "Tall grass", "M6 21c0-6-2-9-3-11M10 21c0-8 1-12 3-15M14 21c0-6 2-9 5-11M18 21c0-4 1-6 3-7"],
      ["flower", "Flowers", "M12 14v8M12 14a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM12 10c0-3 1-5 0-7-1 2 0 4 0 7zM10 12c-3 0-5 1-7 0 2-1 4 0 7 0zM14 12c3 0 5-1 7 0-2 1-4 0-7 0zM9 21c0-3 1-5 3-7 2 2 3 4 3 7"],
      ["mushroom", "Mushroom", "M4 12a8 7 0 0 1 16 0zM9 12v6a3 3 0 0 0 6 0v-6M8 8.5h.01M15 7h.01"],
      ["rock", "Boulder", "M3 19l3-7 5-4 5 2 4 5 1 4zM8 12l3 2 5-4"],
      ["peak", "Mountain", "M2 20l7-13 4 6 3-4 6 11zM9 7l2 4 2-1"],
      ["river", "River", "M3 7c3-2 6 2 9 0s6-2 9 0M3 12c3-2 6 2 9 0s6-2 9 0M3 17c3-2 6 2 9 0s6-2 9 0"],
      ["cave", "Cave", "M2 20c0-8 4-14 10-14s10 6 10 14zM8 20c0-4 2-7 4-7s4 3 4 7"],
      ["campfire", "Campfire", "M12 3c2 3 4 4 4 7a4 4 0 0 1-8 0c0-2 1-3 2-4 0 2 1 3 2 3 0-2-1-4 0-6zM4 21l16-3M4 18l16 3"],
      ["tent", "Camp", "M3 20L12 4l9 16zM12 4v16M9 20l3-6 3 6"],
    ],
  },
  {
    id: "star", name: "Star chart", attrs: { stroke: "#e4dcff", "stroke-width": "1.3" },
    items: [
      ["planet", "Planet", "M12 7a5 5 0 1 0 .01 0zM3 16c-1-2 6-6 11-7.5s8-1 7.5 1.5"],
      ["spark", "Star", "M12 2l2.2 7.8L22 12l-7.8 2.2L12 22l-2.2-7.8L2 12l7.8-2.2z"],
      ["comet", "Comet", "M16 6a3 3 0 1 0 .01 0zM14 11L3 21M13 8L4 14M18 11l-6 10"],
      ["moon", "Moon", "M15 3a9 9 0 1 0 6 13A7 7 0 0 1 15 3z"],
      ["chart", "Constellation", "M4 18l5-6 5 3 6-9M4 18m-1.2 0a1.2 1.2 0 1 0 2.4 0 1.2 1.2 0 1 0-2.4 0M9 12m-1.2 0a1.2 1.2 0 1 0 2.4 0 1.2 1.2 0 1 0-2.4 0M14 15m-1.2 0a1.2 1.2 0 1 0 2.4 0 1.2 1.2 0 1 0-2.4 0M20 6m-1.2 0a1.2 1.2 0 1 0 2.4 0 1.2 1.2 0 1 0-2.4 0"],
      ["galaxy", "Galaxy", "M12 12m-1 0a1 1 0 1 0 2 0 1 1 0 1 0-2 0M12 12c3 0 4-3 2-5s-7-1-8 3 2 8 7 8 9-4 7-9"],
      ["rocket", "Rocket", "M12 2c3 3 4 7 3 12H9C8 9 9 5 12 2zM9 14l-3 3 3 1M15 14l3 3-3 1M11 18l1 3 1-3M12 8m-1.5 0a1.5 1.5 0 1 0 3 0 1.5 1.5 0 1 0-3 0"],
      ["satellite", "Satellite", "M7 11l4-4 6 6-4 4zM7 11L3 7l2-2 4 4M17 13l4 4-2 2-4-4M16 3a5 5 0 0 1 5 5"],
      ["scope", "Observatory", "M4 20h16M6 20v-6a6 6 0 0 1 12 0v6M12 8l5-5M15 3l3 3"],
      ["portal", "Star gate", "M5 21V9a7 7 0 0 1 14 0v12zM8 21V10a4 4 0 0 1 8 0v11"],
      ["crystal", "Star crystal", "M12 2l5 6-5 14-5-14zM7 8h10M12 2v20"],
    ],
  },
  {
    id: "dgn", name: "Dungeon", attrs: { stroke: "#e6c48a", "stroke-width": "2", "stroke-linecap": "square", "stroke-linejoin": "miter" },
    items: [
      ["door", "Door", "M5 21V8a7 7 0 0 1 14 0v13zM12 4v17M15 13h.01M3 21h18"],
      ["chest", "Chest", "M3 10h18v10H3zM3 10a9 5 0 0 1 18 0M11 13h2v3h-2z"],
      ["torch", "Torch", "M10 11h4l-1 10h-2zM12 2c2 2 3 4 3 6a3 3 0 0 1-6 0c0-2 1-4 3-6z"],
      ["skull", "Skull", "M12 3a8 8 0 0 0-5 14v3h10v-3a8 8 0 0 0-5-14zM9 11m-1.5 0a1.5 1.5 0 1 0 3 0 1.5 1.5 0 1 0-3 0M15 11m-1.5 0a1.5 1.5 0 1 0 3 0 1.5 1.5 0 1 0-3 0M10 20v-2M14 20v-2"],
      ["stairs", "Stairs", "M3 21h4v-4h4v-4h4V9h4V5h2M3 21h18"],
      ["pillar", "Pillar", "M5 3h14M7 6h10M8 6v12M16 6v12M12 6v12M7 18h10M5 21h14"],
      ["spikes", "Trap", "M2 20h20M4 20l2-8 2 8M10 20l2-10 2 10M16 20l2-8 2 8"],
      ["sword", "Sword", "M14 3h7v7L10 21l-3-3zM5 14l5 5M3 19l2 2"],
      ["shield", "Shield", "M12 2l8 3v6c0 5-3.5 9-8 11-4.5-2-8-6-8-11V5zM12 2v20M4 10h16"],
      ["potion", "Potion", "M9 2h6M10 2v6L5 18a3 3 0 0 0 3 4h8a3 3 0 0 0 3-4l-5-10V2M7 15h10"],
      ["key", "Key", "M7 14a4 4 0 1 0 .01 0zM10 11L20 1M16 5l3 3M14 7l2 2"],
      ["scroll", "Scroll", "M6 4h12v14a2 2 0 0 1-2 2H6M6 4a2 2 0 0 0 0 4h2M6 20a2 2 0 0 1 0-4h10M10 8h6M10 12h6"],
    ],
  },
  {
    id: "town", name: "Town", attrs: { stroke: "#a9d8ff", "stroke-width": "1.6" },
    items: [
      ["house", "House", "M3 11l9-8 9 8M5 9.5V21h14V9.5M10 21v-6h4v6"],
      ["shop", "Shop", "M3 9l2-5h14l2 5zM3 9c0 2 4 2 4 0 0 2 5 2 5 0 0 2 5 2 5 0 0 2 4 2 4 0M5 11v10h14V11M9 21v-5h6v5"],
      ["inn", "Inn", "M4 21V7l8-4 8 4v14zM2 21h20M9 21v-5h6v5M8 10h2M14 10h2"],
      ["center", "Pokémon Center", "M3 21V9h18v12zM2 21h20M12 12a3 3 0 1 0 .01 0zM9 15h6M5 9l2-4h10l2 4"],
      ["gym", "Gym", "M2 21h20M4 21V10h16v11M2 10l10-7 10 7M8 21v-7h8v7M12 14v7"],
      ["fountain", "Fountain", "M4 15h16v3a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2zM12 15V8M12 8c-2-3-5-3-6 0M12 8c2-3 5-3 6 0M12 4v4"],
      ["well", "Well", "M5 11h14v10H5zM5 11l7-7 7 7M12 4v7M9 16h6"],
      ["lamp", "Street lamp", "M12 22V10M9 22h6M8 10h8l-1-5H9zM12 5V3"],
      ["signpost", "Signpost", "M12 22V3M12 5h7l2 2-2 2h-7M12 12H5l-2 2 2 2h7"],
      ["bridge", "Bridge", "M2 16h20M2 16c3-6 17-6 20 0M6 16v-3M10 16v-4.5M14 16v-4.5M18 16v-3M2 20h20"],
      ["boat", "Boat", "M3 15h18l-3 5H6zM12 15V3l7 10h-7M12 5l-6 8h6"],
      ["stall", "Market stall", "M3 8h18l-2-4H5zM4 8v13M20 8v13M4 14h16"],
    ],
  },
  {
    id: "ghost", name: "Haunted", attrs: { stroke: "#c3f7d9", "stroke-width": "1.6" },
    items: [
      ["grave", "Gravestone", "M6 21V9a6 6 0 0 1 12 0v12zM4 21h16M12 9v6M9.5 11h5"],
      ["spirit", "Ghost", "M5 21V10a7 7 0 0 1 14 0v11l-2.5-2-2.3 2-2.2-2-2.2 2-2.3-2zM9.5 10h.01M14.5 10h.01"],
      ["bat", "Bat", "M12 9c-1-2-3-3-5-2-2-2-4-1-5 1 2 0 3 1 3 3 2-1 4 0 5 2 1-1 1-2 2-2s1 1 2 2c1-2 3-3 5-2 0-2 1-3 3-3-1-2-3-3-5-1-2-1-4 0-5 2z"],
      ["fullmoon", "Full moon", "M12 3a9 9 0 1 0 .01 0zM9 9m-1.5 0a1.5 1.5 0 1 0 3 0 1.5 1.5 0 1 0-3 0M15 14m-2 0a2 2 0 1 0 4 0 2 2 0 1 0-4 0"],
      ["cauldron", "Cauldron", "M4 10h16M5 10c0 6 3 10 7 10s7-4 7-10M7 20l-1 2M17 20l1 2M10 6a1.5 1.5 0 1 0 .01 0M15 4a1 1 0 1 0 .01 0"],
      ["candle", "Candle", "M9 10h6v11H9zM12 10V7M12 2c1.5 1.5 2 2.5 2 3.5a2 2 0 0 1-4 0c0-1 .5-2 2-3.5zM7 21h10"],
      ["deadtree", "Dead tree", "M12 22V12M12 12L7 7M12 14l5-6M7 7L5 4M7 7L4 8M17 8l1-4M17 8l3-1M9 22h6"],
      ["eye", "Watching eye", "M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12zM12 12m-3 0a3 3 0 1 0 6 0 3 3 0 1 0-6 0"],
      ["web", "Cobweb", "M12 12L3 3M12 12l9-9M12 12l9 9M12 12l-9 9M12 3v18M3 12h18M7.5 7.5c3 1 6 1 9 0M7.5 16.5c3-1 6-1 9 0M7.5 7.5c1 3 1 6 0 9M16.5 7.5c-1 3-1 6 0 9"],
      ["crypt", "Crypt", "M3 21V11l9-7 9 7v10zM9 21v-6a3 3 0 0 1 6 0v6M12 4V1M10.5 2.5h3"],
    ],
  },
];

const BY_ID = new Map();
for (const set of PROP_SETS) for (const [name, label, d] of set.items) BY_ID.set(`${set.id}:${name}`, { set: set.id, label, d, attrs: set.attrs });

/** Pokémon-only props, left out of a D&D campaign's library. */
export const POKEMON_ONLY_PROPS = new Set(["town:center"]);

function svgFor(p) {
  const attrs = { fill: "none", "stroke-linecap": "round", "stroke-linejoin": "round", ...p.attrs };
  const a = Object.entries(attrs).map(([k, v]) => `${k}="${v}"`).join(" ");
  return `<svg viewBox="0 0 24 24" ${a} aria-hidden="true"><path d="${p.d}"/></svg>`;
}

/** A drawn prop ("set:name"): { set, label, svg }, or null for a Classic (emoji) prop or an unknown one. */
export function propIcon(id) {
  const p = BY_ID.get(id);
  return p ? { set: p.set, label: p.label, svg: svgFor(p) } : null;
}
