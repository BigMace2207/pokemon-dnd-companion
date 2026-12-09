// The state of a battle that lives outside a single move: the weather and terrain, the rooms, each side's screens and
// hazards, this round's history, and each Pokémon's own battle conditions (mon.b). The engine (battleEngine.js) reads and
// writes it while a move resolves; endOfRound() runs when a round ends (burn, poison, Leech Seed, trapping, weather,
// timers counting down). All of it is plain JSON, saved with the battle (fullTurn.field and the combatants' mon.b), so every
// screen sees the same thing, and it is thrown away with the battle.
//
// mon.b, the conditions on one Pokémon (all optional):
//   charge {move, target}   charging a two-turn move        recharge          must rest next turn
//   vanish "air"|"ground"|"water"|"shadow"   out of reach    trap {n, frac, by, name}   bound by Wrap/Whirlpool ...
//   seeded cid              Leech Seed (cid of whoever heals)   nightmare / curse / ingrain / aquaRing: true
//   perish n                Perish Song counter              yawn n          drowsy
//   wish {n, hp}            Wish on its way                  stockpile n     Stockpile count
//   taunt n  encore {move,n}  disable {move,n}  torment  healBlock n  embargo n  throatChop n  imprison
//   protect: "protect"|"king"|"spiky"|"baneful"|"mat"|"quick"|"wide"|"crafty"|"max"   endure   (this round only)
//   substitute hp           a decoy                           lockOn cid / mindReader cid   next move can't miss
//   focusEnergy / laserFocus  critical hits                   charged  Electric power doubles next move
//   flinch                  can't act this round             helpingHand       ally's move ×1.5 this round
//   types [t1, t2]          a changed type                    transform {name}  copied species
//   magnetRise n            immune to Ground                 foresight         evasion ignored, Ghosts hittable
//   toxic n                 badly poisoned (damage grows)    ateBerry          Belch is allowed
//   last {name, round}      its last move                    used [names]      moves used since it came in
//   hitBy [{by, dmg, cat, round}]  what hit it this round    turnsOut n        rounds since it came in

import { calcAllStats } from "./calc.js";
import { stageMult } from "./stages.js";
import { bracketOf } from "./priority.js";

export const sideOf = (c) => c.side || "A";
export const nameOf = (mon) => mon?.nickname || mon?.name || "The Pokémon";
export const bstate = (mon) => (mon.b ||= {});

export function newField() {
  return { weather: null, terrain: null, rooms: {}, sides: { A: {}, B: {} }, round: { moved: [], last: null, failed: [], pledge: null, flags: {} } };
}
/** A saved field (or none) with every part present. */
export function normField(f) {
  const out = f && typeof f === "object" ? f : newField();
  out.rooms ||= {}; out.sides ||= {}; out.sides.A ||= {}; out.sides.B ||= {};
  out.round ||= { moved: [], last: null, failed: [], pledge: null, flags: {} };
  out.round.moved ||= []; out.round.failed ||= []; out.round.flags ||= {};
  return out;
}

// ---- stats and types of whoever is in the battle (a transformed or retyped Pokémon counts as it is now)
export function speciesOf(state, mon) {
  const base = state.pokemonByName.get(mon.name);
  if (!base) return null;
  let sp = base;
  const b = mon.b;
  if (b?.transform) {
    const t = state.pokemonByName.get(b.transform.name);
    if (t) sp = { ...base, atk: t.atk, def: t.def, spa: t.spa, spd: t.spd, spe: t.spe, type1: t.type1, type2: t.type2 };
  }
  if (b?.types) sp = { ...sp, type1: b.types[0] || null, type2: b.types[1] || null };
  return sp;
}
/** A Pokémon's weight in kilograms (Heavy Metal doubles it, Light Metal halves it; 50 kg if the species is unknown). */
export function weightOf(state, mon) {
  const base = state.weights?.get(mon.b?.transform?.name || mon.name) ?? 50;
  return base * (mon.ability === "Heavy Metal" ? 2 : mon.ability === "Light Metal" ? 0.5 : 1);
}
export function levelOf(mon) { return Math.min(100, Math.max(1, Number(mon.level) || 1)); }
export function statsOf(state, mon) {
  const sp = speciesOf(state, mon);
  return sp ? { ...sp, ...calcAllStats(sp, levelOf(mon), 15, 0, 1), ...(mon.b?.stat || {}) } : null;   // (mon.b.stat: stats swapped or shared by Power Trick, Speed Swap, Guard Split ...)
}
export function maxHpOf(state, mon) { return statsOf(state, mon)?.hp ?? 0; }
export function hpOf(state, mon) { return mon.currentHp ?? maxHpOf(state, mon); }
export const typesOf = (sp) => [sp?.type1, sp?.type2].filter(Boolean);
export const isFainted = (state, c) => hpOf(state, c.mon) <= 0;

/** Standing on the ground: not Flying, no Levitate, no Magnet Rise, not up in the air. */
export function isGrounded(state, field, mon) {
  if ((field.rooms.gravity || 0) > 0 || mon.b?.smackedDown) return true;
  const sp = speciesOf(state, mon);
  if (typesOf(sp).includes("Flying") || mon.ability === "Levitate") return false;
  return !(mon.b?.magnetRise > 0) && mon.b?.vanish !== "air";
}

/** How fast a Pokémon is right now: its Speed, stat stages, paralysis and Tailwind. Trick Room is applied by the caller (reverse the order). */
export function speedOf(state, field, c) {
  const st = statsOf(state, c.mon);
  if (!st) return 0;
  let v = st.spe * stageMult(c.mon.stages?.spe || 0);
  if (c.mon.status === "Paralysis") v *= 0.5;
  if ((normField(field).sides[sideOf(c)].tailwind || 0) > 0) v *= 2;
  return Math.floor(v);
}

// ---- damage and healing, with the messages
export function hurt(ctx, c, amount, why, { floor = 0 } = {}) {
  const before = hpOf(ctx.state, c.mon);
  const dmg = Math.max(0, Math.min(Math.floor(amount), before - floor));
  c.mon.currentHp = before - dmg;
  if (dmg && ctx.log) ctx.log.push(`${nameOf(c.mon)} lost ${dmg} HP${why ? ` (${why})` : ""} (${before}→${c.mon.currentHp})`);
  if (dmg && c.mon.currentHp === 0) ctx.msgs.push(`${nameOf(c.mon)} fainted!`);
  return dmg;
}
export function heal(ctx, c, amount, why) {
  const max = maxHpOf(ctx.state, c.mon), before = hpOf(ctx.state, c.mon);
  if (before <= 0 || before >= max) return 0;
  if (c.mon.b?.healBlock > 0) { ctx.msgs.push(`${nameOf(c.mon)} can't heal!`); return 0; }
  const after = Math.min(max, before + Math.max(1, Math.floor(amount)));
  c.mon.currentHp = after;
  if (ctx.log) ctx.log.push(`${nameOf(c.mon)} regained ${after - before} HP${why ? ` (${why})` : ""} (${before}→${after})`);
  return after - before;
}

// ---- weather and terrain
export const WEATHER_TEXT = {
  rain: ["It started to rain!", "The rain stopped."], sun: ["The sunlight turned harsh!", "The sunlight faded."],
  sand: ["A sandstorm kicked up!", "The sandstorm subsided."], hail: ["It started to hail!", "The hail stopped."],
};
export const TERRAIN_TEXT = {
  grassy: ["Grass grew to cover the battlefield!", "The grass disappeared."], electric: ["An electric current ran across the battlefield!", "The electricity disappeared."],
  misty: ["Mist swirled around the battlefield!", "The mist disappeared."], psychic: ["The battlefield got weird!", "The weirdness disappeared."],
};
export function setWeather(ctx, type, turns = 5) {
  const f = ctx.field;
  if (f.weather?.type === type) { ctx.msgs.push("But it failed!"); return false; }
  f.weather = { type, turns };
  ctx.msgs.push(WEATHER_TEXT[type][0]); ctx.log.push(`Weather: ${type} for ${turns} turns`);
  return true;
}
export function setTerrain(ctx, type, turns = 5) {
  const f = ctx.field;
  if (f.terrain?.type === type) { ctx.msgs.push("But it failed!"); return false; }
  f.terrain = { type, turns };
  ctx.msgs.push(TERRAIN_TEXT[type][0]); ctx.log.push(`Terrain: ${type} for ${turns} turns`);
  return true;
}
export const weatherOf = (field) => field?.weather?.type || null;
export const terrainOf = (field) => field?.terrain?.type || null;

// ---- one side's screens and hazards
export const SIDE_NAMES = { reflect: "Reflect", lightScreen: "Light Screen", auroraVeil: "Aurora Veil", safeguard: "Safeguard", mist: "Mist", luckyChant: "Lucky Chant", tailwind: "Tailwind", rainbow: "a rainbow", fire: "a sea of fire", swamp: "a swamp" };
export function setSideTimer(ctx, side, key, turns) {
  const s = ctx.field.sides[side];
  if (s[key] > 0) { ctx.msgs.push("But it failed!"); return false; }
  s[key] = turns;
  ctx.msgs.push(`${SIDE_NAMES[key]} appeared on ${side === "A" ? "side A" : "side B"}!`);
  ctx.log.push(`Side ${side}: ${SIDE_NAMES[key]} for ${turns} turns`);
  return true;
}

/** A Pokémon coming onto the field takes the hazards on its side. */
export function enterField(ctx, c) {
  const s = ctx.field.sides[sideOf(c)], mon = c.mon;
  if (!s || isFainted(ctx.state, c)) return;
  const sp = speciesOf(ctx.state, mon), max = maxHpOf(ctx.state, mon), grounded = isGrounded(ctx.state, ctx.field, mon);
  if (s.rocks) {
    const eff = ctx.state.typeEffectiveness("Rock", sp.type1) * (sp.type2 ? ctx.state.typeEffectiveness("Rock", sp.type2) : 1);
    ctx.msgs.push(`Pointed stones dug into ${nameOf(mon)}!`);
    hurt(ctx, c, max * eff / 8, "Stealth Rock");
  }
  if (s.spikes > 0 && grounded) {
    ctx.msgs.push(`${nameOf(mon)} was hurt by the spikes!`);
    hurt(ctx, c, max * ([0, 1 / 8, 1 / 6, 1 / 4][Math.min(3, s.spikes)]), "Spikes");
  }
  if (s.toxicSpikes > 0 && grounded) {
    if (typesOf(sp).includes("Poison")) { s.toxicSpikes = 0; ctx.msgs.push(`${nameOf(mon)} absorbed the poison spikes!`); }
    else if (!typesOf(sp).includes("Steel") && (!mon.status || mon.status === "None")) {
      mon.status = "Poison"; if (s.toxicSpikes > 1) bstate(mon).toxic = 1;
      ctx.msgs.push(`${nameOf(mon)} was poisoned!`);
    }
  }
  if (s.web && grounded) {
    mon.stages = { ...(mon.stages || {}), spe: Math.max(-6, (mon.stages?.spe || 0) - 1) };
    ctx.msgs.push(`${nameOf(mon)} was caught in a sticky web!`);
  }
  if (s.wishHeal) {   // Healing Wish / Lunar Dance: the Pokémon that comes in is fully healed
    delete s.wishHeal;
    mon.currentHp = max; mon.status = "None"; delete bstate(mon).toxic;
    ctx.msgs.push(`${nameOf(mon)} was healed by the sacrifice!`);
  }
  const b = bstate(mon); b.turnsOut = 0; b.entered = true;
}

/** Things that stop a Pokémon acting or taking a condition: used by the engine and by the screens' move menus. */
export function lockedMoveFor(mon) {
  const b = mon.b;
  if (b?.charge) return b.charge.move;
  if (b?.bide) return "Bide";
  if (b?.roll?.move) return b.roll.move;
  if (b?.uproar?.n > 0) return "Uproar";
  if (mon.rampage?.left > 0) return mon.rampage.move;
  if (b?.encore?.n > 0) return b.encore.move;
  return null;
}

/** Why this Pokémon can't use this move right now ("" if it can), for greying out the menu and for the engine. */
export function moveBlockedReason(state, field, c, move) {
  const b = c.mon.b || {}, name = move.name;
  if (b.disable?.n > 0 && b.disable.move === name) return `${name} is disabled`;
  if (b.taunt > 0 && move.category === "Status") return "taunted: it can only use damaging moves";
  if (b.torment && b.last?.name === name) return "tormented: it can't use the same move twice in a row";
  if (b.throatChop > 0 && SOUND_MOVES.has(name)) return "its throat is sore: it can't use sound moves";
  if (b.healBlock > 0 && HEALING_MOVES.has(name)) return "heal block: it can't use healing moves";
  const foes = (field.__foes || []);
  for (const f of foes) if (f.mon.b?.imprison && (f.mon.moves || []).includes(name)) return "imprisoned";
  return "";
}
export const SOUND_MOVES = new Set(["Growl", "Roar", "Sing", "Supersonic", "Screech", "Snore", "Uproar", "Metal Sound", "Grass Whistle", "Hyper Voice", "Perish Song", "Bug Buzz", "Chatter", "Relic Song", "Boomburst", "Disarming Voice", "Echoed Voice", "Round", "Sparkling Aria", "Throat Chop", "Clanging Scales", "Noble Roar", "Parting Shot", "Confide", "Eerie Spell", "Overdrive", "Snarl"]);
export const HEALING_MOVES = new Set(["Recover", "Roost", "Soft-Boiled", "Softboiled", "Milk Drink", "Slack Off", "Heal Order", "Moonlight", "Morning Sun", "Synthesis", "Shore Up", "Wish", "Rest", "Swallow", "Heal Pulse", "Floral Healing", "Purify", "Pain Split", "Drain Punch", "Giga Drain", "Absorb", "Mega Drain", "Leech Life", "Draining Kiss", "Parabolic Charge", "Horn Leech", "Oblivion Wing", "Strength Sap", "Healing Wish", "Lunar Dance", "Aqua Ring", "Ingrain", "Leech Seed", "Pollen Puff"]);

// ---------------------------------------------------------------------------------------------------------------------------
// the end of a round
export function endOfRound(ctx) {
  const { state, field, combatants } = ctx;
  const rng = ctx.rng || Math.random;
  const live = () => combatants.filter((c) => !c.benched && !isFainted(state, c));
  const note = (m) => ctx.msgs.push(m);

  // the Future Sight / Doom Desire that were aimed two turns ago
  for (const side of ["A", "B"]) {
    const s = field.sides[side];
    for (const f of s.future || []) f.n -= 1;
    const due = (s.future || []).filter((f) => f.n <= 0);
    s.future = (s.future || []).filter((f) => f.n > 0);
    for (const f of due) {
      const tc = combatants.find((c) => c.id === f.target && !c.benched);
      if (tc && !isFainted(state, tc)) { note(`${nameOf(tc.mon)} took the ${f.name} attack!`); hurt(ctx, tc, f.damage, f.name); }
    }
  }

  for (const c of live()) {
    const mon = c.mon, b = bstate(mon), max = maxHpOf(state, mon);
    const sp = speciesOf(state, mon), types = typesOf(sp);
    // weather
    const w = weatherOf(field);
    if (w === "sand" && !types.some((t) => ["Rock", "Ground", "Steel"].includes(t))) { note(`${nameOf(mon)} is buffeted by the sandstorm!`); hurt(ctx, c, max / 16, "sandstorm"); }
    if (w === "hail" && !types.includes("Ice")) { note(`${nameOf(mon)} is pelted by hail!`); hurt(ctx, c, max / 16, "hail"); }
    if (isFainted(state, c)) continue;
    // terrain
    if (terrainOf(field) === "grassy" && isGrounded(state, field, mon)) heal(ctx, c, max / 16, "Grassy Terrain");
    // burn and poison
    if (mon.status === "Burn") { note(`${nameOf(mon)} was hurt by its burn!`); hurt(ctx, c, max / 16, "burn"); }
    else if (mon.status === "Poison") {
      note(`${nameOf(mon)} was hurt by poison!`);
      if (b.toxic) { hurt(ctx, c, max * Math.min(15, b.toxic) / 16, "bad poison"); b.toxic += 1; } else hurt(ctx, c, max / 8, "poison");
    }
    if (isFainted(state, c)) continue;
    // Leech Seed, Nightmare, Curse, Ingrain, Aqua Ring
    if (b.seeded) {
      const giver = combatants.find((x) => x.id === b.seeded && !x.benched && !isFainted(state, x));
      note(`${nameOf(mon)}'s health is sapped by Leech Seed!`);
      const lost = hurt(ctx, c, max / 8, "Leech Seed");
      if (giver && lost) heal(ctx, giver, lost, "Leech Seed");
    }
    if (b.nightmare && mon.status === "Sleep") { note(`${nameOf(mon)} is locked in a nightmare!`); hurt(ctx, c, max / 4, "Nightmare"); }
    if (b.curse) { note(`${nameOf(mon)} is afflicted by the curse!`); hurt(ctx, c, max / 4, "Curse"); }
    if (isFainted(state, c)) continue;
    if (b.ingrain) heal(ctx, c, max / 16, "Ingrain");
    if (b.aquaRing) heal(ctx, c, max / 16, "Aqua Ring");
    // binding moves
    if (b.trap) {
      const holder = combatants.find((x) => x.id === b.trap.by && !x.benched && !isFainted(state, x));
      if (!holder) delete b.trap;
      else {
        note(`${nameOf(mon)} is hurt by ${b.trap.name}!`);
        hurt(ctx, c, max * (b.trap.frac || 1 / 8), b.trap.name);
        b.trap.n -= 1;
        if (b.trap.n <= 0) { note(`${nameOf(mon)} was freed from ${b.trap.name}!`); delete b.trap; }
      }
    }
    if (isFainted(state, c)) continue;
    // Sea of Fire (Fire + Grass Pledge)
    if (field.sides[sideOf(c)].fire > 0 && !types.includes("Fire")) { note(`${nameOf(mon)} is hurt by the sea of fire!`); hurt(ctx, c, max / 8, "sea of fire"); }
    // Wish
    if (b.wish) { b.wish.n -= 1; if (b.wish.n <= 0) { note(`The wish came true for ${nameOf(mon)}!`); heal(ctx, c, b.wish.hp, "Wish"); delete b.wish; } }
    // Yawn
    if (b.yawn) {
      b.yawn -= 1;
      if (b.yawn <= 0) {
        delete b.yawn;
        const blocked = (!mon.status || mon.status === "None") ? sleepBlocked(ctx, c) : true;
        if (!blocked) { mon.status = "Sleep"; b.sleepLeft = 1 + Math.floor(rng() * 3); note(`${nameOf(mon)} fell asleep!`); }
      }
    }
    // Perish Song
    if (b.perish) {
      b.perish -= 1;
      note(`${nameOf(mon)}'s perish count fell to ${b.perish}!`);
      if (b.perish <= 0) { delete b.perish; hurt(ctx, c, 99999, "Perish Song"); }
    }
    // timers that count down
    for (const k of ["taunt", "healBlock", "embargo", "throatChop", "magnetRise"]) if (b[k] > 0) { b[k] -= 1; if (b[k] <= 0) delete b[k]; }
    for (const k of ["encore", "disable"]) if (b[k]) { b[k].n -= 1; if (b[k].n <= 0) delete b[k]; }
    if (typeof b.noEscape === "number") { b.noEscape -= 1; if (b.noEscape <= 0) delete b.noEscape; }
    // this round only
    delete b.electrified; delete b.beakBlast; delete b.powder;
    delete b.flinch; delete b.protect; delete b.endure; delete b.helpingHand; delete b.hitBy; delete b.destinyBond; delete b.grudge; delete b.redirect; delete b.snatch; delete b.magicCoat; delete b.moved;
    b.turnsOut = (b.turnsOut || 0) + 1;
    delete b.entered;
  }

  // weather, terrain, rooms, screens
  for (const key of ["weather", "terrain"]) {
    const f = field[key];
    if (!f) continue;
    f.turns -= 1;
    if (f.turns <= 0) { note((key === "weather" ? WEATHER_TEXT : TERRAIN_TEXT)[f.type][1]); field[key] = null; }
  }
  for (const k of Object.keys(field.rooms)) {
    if (!(field.rooms[k] > 0)) { delete field.rooms[k]; continue; }
    field.rooms[k] -= 1;
    if (field.rooms[k] <= 0) { delete field.rooms[k]; note(`${ROOM_NAMES[k] || k} wore off.`); }
  }
  for (const side of ["A", "B"]) {
    const s = field.sides[side];
    for (const k of Object.keys(SIDE_NAMES)) if (s[k] > 0) { s[k] -= 1; if (s[k] <= 0) { delete s[k]; note(`${SIDE_NAMES[k]} wore off on side ${side}.`); } }
  }
  // a fresh round
  field.n = (field.n || 0) + 1;
  field.round = { moved: [], last: field.round.last, failed: [], pledge: null, flags: {}, used: [] };
}
export const ROOM_NAMES = { trick: "Trick Room", gravity: "Gravity", wonder: "Wonder Room", magic: "Magic Room", mudSport: "Mud Sport", waterSport: "Water Sport" };

/** Sleep can't start on a Pokémon that already has a status, or under Electric/Misty Terrain, or behind Safeguard. */
export function sleepBlocked(ctx, c) {
  if (ctx.combatants.some((x) => !x.benched && x.mon.b?.uproar?.n > 0)) return true;   // nobody can fall asleep during an uproar
  const t = terrainOf(ctx.field);
  if ((t === "electric" || t === "misty") && isGrounded(ctx.state, ctx.field, c.mon)) return true;
  if ((ctx.field.sides[sideOf(c)].safeguard || 0) > 0) return true;
  return ["Insomnia", "Vital Spirit", "Sweet Veil"].includes(c.mon.ability);
}

/** Order a round by speed: Trick Room reverses it, everything else is in the screens (priority flag, tiebreak). */
export function sortBySpeed(state, field, list, getTiebreak = (c) => c.tiebreak ?? -1) {
  const f = normField(field), trick = (f.rooms.trick || 0) > 0;
  list.sort((a, b) => {
    const pa = bracketOf(a, f), pb = bracketOf(b, f);
    if (pa !== pb) return pb - pa;   // the move's priority bracket first (+1 beats 0 beats -1), then speed
    if (a.priority !== b.priority) return a.priority ? -1 : 1;
    const sa = speedOf(state, f, a), sb = speedOf(state, f, b);
    if (sb !== sa) return trick ? sa - sb : sb - sa;
    return getTiebreak(b) - getTiebreak(a);
  });
  // After You (act next) and Quash (act last) only move someone who has not acted yet this round
  const moved = new Set(f.round.moved), next = f.round.next, quashed = f.round.quashed || [];
  if ((next || quashed.length) && list.length > 1) {
    const done = list.filter((c) => moved.has(c.id)), rest = list.filter((c) => !moved.has(c.id));
    const front = rest.filter((c) => c.id === next), back = rest.filter((c) => quashed.includes(c.id)), mid = rest.filter((c) => c.id !== next && !quashed.includes(c.id));
    list.splice(0, list.length, ...done, ...front, ...mid, ...back);
  }
  return list;
}

/** A line for the screen: what's in play on the field. */
export function fieldSummary(field) {
  const f = normField(field), out = [];
  if (f.weather) out.push(`${{ rain: "Rain", sun: "Harsh sun", sand: "Sandstorm", hail: "Hail" }[f.weather.type]} (${f.weather.turns})`);
  if (f.terrain) out.push(`${{ grassy: "Grassy", electric: "Electric", misty: "Misty", psychic: "Psychic" }[f.terrain.type]} Terrain (${f.terrain.turns})`);
  for (const [k, n] of Object.entries(f.rooms)) if (n > 0) out.push(`${ROOM_NAMES[k] || k} (${n})`);
  for (const side of ["A", "B"]) {
    const s = f.sides[side], bits = [];
    for (const k of Object.keys(SIDE_NAMES)) if (s[k] > 0) bits.push(`${SIDE_NAMES[k]} ${s[k]}`);
    if (s.spikes) bits.push(`Spikes ×${s.spikes}`);
    if (s.toxicSpikes) bits.push(`Toxic Spikes ×${s.toxicSpikes}`);
    if (s.rocks) bits.push("Stealth Rock");
    if (s.web) bits.push("Sticky Web");
    if (bits.length) out.push(`Side ${side}: ${bits.join(", ")}`);
  }
  return out;
}
