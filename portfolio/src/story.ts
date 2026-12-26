// The longer reads: a case study for each main project, short pieces of real code, and the devlog. All of it comes from the projects' own
// documents, source and history. Code is copied from the projects as it is, cut to the part the note is about.
export type Case = { id: string; title: string; lead: string; problem: string[]; choices: { name: string; why: string }[]; result: string[]; facts: [string, string][]; code: string[] };
export type Sample = { id: string; title: string; from: string; lang: string; note: string; code: string };
export type Entry = { date: string; project: string; title: string; text: string };

export const CASES: Record<string, Case> = {
  hub: {
    id: "hub", title: "FluxDev D&D", lead: "A shared table for running D&D and Pokémon campaigns in the browser",
    problem: [
      "A tabletop session needs character sheets, maps, notes, dice and a turn order, and they usually live in separate apps. Everyone at the table also turns up with a different device.",
      "The app had to hold all of it on one page, work for two different games, and be dependable enough to use in the middle of a session.",
    ],
    choices: [
      { name: "One shell, separate game systems", why: "Accounts, campaigns and syncing sit in a shell that knows nothing about any one game. Each game plugs in as a module, so D&D 5e was added beside Pokémon without rewriting either." },
      { name: "Rules that know nothing about the page", why: "The 5e engine is plain functions with no interface code. The browser uses it to run the game and the tests use the same functions to check it." },
      { name: "No dependencies", why: "The front end is plain JavaScript with no framework and no build step. There is nothing to upgrade and little to break." },
    ],
    result: [
      "It is live at fluxdev.org with a phone layout, a tablet layout and a Windows app, all from the same code.",
      "Players share a board with live cursors, and the DM drags encounters onto it, uncovers maps through fog of war and runs the turns.",
    ],
    facts: [["232", "automated tests of the game code, run before every release"], ["2", "game systems on one shell"], ["3", "layouts from one page: desktop, tablet and phone"]],
    code: ["dice", "dice-test"],
  },
  quire: {
    id: "quire", title: "Quire", lead: "A pixel-art card battler where the menu is a spellbook",
    problem: [
      "A card game needs a lot of cards that feel different, three champions that stay even with each other, and an opponent worth playing when nobody else is online.",
      "Doing that by hand means writing every card twice, once as code and once as words, and guessing at the balance.",
    ],
    choices: [
      { name: "A small language for cards", why: "Each card is one line of text. The game reads it to run the effect and to write the words on the card face, so the two can't disagree." },
      { name: "An opponent that tries things out", why: "The computer plays each card in its hand on a sketch of the table, sees what changes, and weighs what it sets up for the next turn. On Hard it plays the whole turn on a copy of the fight and lets the other side answer." },
      { name: "Its own dice", why: "The computer never draws from the fight's random numbers. A replay needs only the seed and the moves to play out the same way again." },
      { name: "Balance by simulation", why: "Scripts play the computer against itself for every pairing, swapping who goes first, and report who wins. Card numbers are changed from those results." },
    ],
    result: [
      "It is a free Windows download with online battles, a branching campaign and a computer opponent at three difficulty levels.",
      "It plays with a mouse, a keyboard or a gamepad.",
    ],
    facts: [["450", "cards across three champions"], ["50", "daily challenges"], ["45", "starter decks, tested in simulation"]],
    code: ["quire-cards", "quire-score", "quire-balance"],
  },
};

export const SAMPLES: Sample[] = [
  {
    id: "quire-score", title: "How the computer weighs a card", from: "Quire", lang: "Lua",
    note: "A card is worth what it does now, plus a share of how much better it leaves the next turn. A winning move skips the second part. The last line adds a little noise, so it can't be read perfectly.",
    code: `local function score(combat, side, inst)
  local at
  for i, c in ipairs(combat.players[side].hand) do
    at = c == inst and i or at
  end
  local me, foe = lay(combat, side, at)
  local idle = #me.hand > 0 and nextTurn(me, foe) or 0
  local s = judge(me, foe, inst)
  if #me.hand > 0 and s < LETHAL / 2 then
    s = s + SETUP * (nextTurn(me, foe) - idle)
  end
  return s + noise:float() * 0.5
end`,
  },
  {
    id: "quire-cards", title: "A card in one line", from: "Quire", lang: "Lua",
    note: "The comment is the whole grammar: do 6 damage; with 3 of the resource, 4 more; summon a wolf; draw a card at the start of the next three turns. The table under it maps each word to an effect and the fields it takes.",
    code: `--   "dmg 6; ?r3:dmg 4; summon Thorn_Wolf 2 3; @3:draw 1"

local SPEC = {
  dmg = { "damage", "amount" },
  pdmg = { "damage", "amount", pierce = true },
  blk = { "block", "amount" },
  heal = { "heal", "amount" },
  curse = { "curse", "amount", "turns" },
  draw = { "draw", "count" },
  summon = { "summon", "name:s", "atk", "hp" },
  -- ...
}`,
  },
  {
    id: "quire-balance", title: "Playing itself to find what is unfair", from: "Quire", lang: "Lua",
    note: "One simulated match between two random decks. The seed decides everything, so a strange result can be played again and looked at.",
    code: `local function play(charA, charB, seed)
  local rng = Rng.new(seed)
  local c = Combat.new({
    names = { "A", "B" },
    chars = { charA, charB },
    decks = { Deck.random(rng, charA), Deck.random(rng, charB) },
    seed = seed + 7,
  })
  for side = 1, 2 do
    assert(c:apply(side, AI.chooseStart(c, side)))
  end
  local steps = 0
  while c.phase ~= "over" do
    steps = steps + 1
    assert(steps < 600, "game did not end")
    assert(c:apply(c.active, AI.chooseAction(c, c.active)))
  end
  return c.winner, c.turn
end`,
  },
  {
    id: "dice", title: "Reading dice the way players write them", from: "FluxDev D&D", lang: "JavaScript",
    note: "Players type rolls like 4d6kh3 or 2d20 adv + 5. This turns the words for advantage into a mode, and leaves the rest for one pattern to read from left to right.",
    code: `const TERM_RE = /([+-]?)(\\d*)d(%|\\d+)((?:kh\\d*|kl\\d*|dh\\d*|dl\\d*|ro?<?=?\\d+|mi\\d+|!)*)|([+-]?)(\\d+)/gy;

function applyAdvWords(text) {
  let mode = null;
  let t = String(text).toLowerCase();
  if (/\\b(disadvantage|dis)\\b/.test(t)) mode = "dis";
  else if (/\\b(advantage|adv)\\b/.test(t)) mode = "adv";
  t = t.replace(/\\b(disadvantage|advantage|dis|adv)\\b/g, "");
  return { text: t.replace(/\\s+/g, ""), mode };
}`,
  },
  {
    id: "dice-test", title: "Testing something random", from: "FluxDev D&D", lang: "JavaScript",
    note: "The engine lets a test hand it the numbers, so a roll can be checked exactly. Here four dice land on 1, 6, 5 and 4, and keeping the best three has to give 15.",
    code: `// A scripted RNG: returns the given die faces in order
function script(faces, sides) {
  let i = 0;
  setRng(() => (faces[i++ % faces.length] - 1) / sides + 0.0001);
}

test("keep highest (4d6kh3) drops the lowest die", () => {
  script([1, 6, 5, 4], 6);
  const r = roll("4d6kh3");
  assert.equal(r.total, 15);
});`,
  },
  {
    id: "fog", title: "Fog that thickens near the water", from: "This portfolio", lang: "GLSL",
    note: "Run a few times along every line of sight. The mist is densest at the water, drifts with the noise, and is cleared from inside the hut. The shadow lookup is what makes moonbeams between the trees.",
    code: `float dens = (.0075 + .085 * exp(-max(p.y, 0.) * .95)
  * smoothstep(.28, .78, n)) * (1. - inside(p) * .93);
vec4 s = uShadow * vec4(p, 1.); s.xyz /= s.w;
float lit = texture(tShadow, vec3(s.xy, s.z - .002));
vec3 L = uAmb * 1.15 + uMoonCol * lit * ph * .30;
for (int k = 0; k < GLOWS; k++) {
  vec3 q = uGP[k] - p; L += uGC[k] / (.22 + dot(q, q) * 1.5);
}
float e = exp(-dens * dt); acc += T * (1. - e) * L; T *= e;`,
  },
  {
    id: "rocker", title: "A rocking chair that doesn't sink", from: "This portfolio", lang: "TypeScript",
    note: "Tip a chair about a fixed point and its rockers go through the floor. This gives the height of their lowest point at any angle, so the chair is lifted to roll along the boards.",
    code: `/** How far the chair's lowest point of its curved rockers is above its origin
    when it is tipped by a */
const rocker = (a: number) =>
  .033 * Math.cos(a) - Math.sin(a) ** 2 / (1.12 * Math.cos(a));`,
  },
];

export const DEVLOG: Entry[] = [
  { date: "2026-12-24", project: "This portfolio", title: "Real pictures, calmer buttons", text: "The television's channels now show the projects' own screens and artwork. The buttons and cards lost their decoration and became plain paper and dark oak." },
  { date: "2026-12-24", project: "Quire", title: "Balance pass", text: "Five rule fixes, extra block for whoever goes second, and 51 cards retuned from simulated matches. The computer now plans ahead and knows how many summons it can have." },
  { date: "2026-12-24", project: "This portfolio", title: "Nothing clips when it moves", text: "Checked every moving part against everything near it. The rocking chair now rolls on its rockers, and the spellbook opens the way the game's does." },
  { date: "2026-12-23", project: "Quire", title: "Online battles", text: "Instant matches, private lists with a password, and a new online screen. The book became a real 3D object with raised brass and candlelight." },
  { date: "2026-12-23", project: "This portfolio", title: "The hut", text: "Replaced the old page with a hut in a swamp, modelled in Blender by script, with its lamplight worked out in advance and the water and fog drawn live." },
  { date: "2026-12-22", project: "Quire", title: "A campaign and a new look", text: "Three lessons, a road map, twelve foes and boss fights. Leather, brass and candlelight replaced the plain book." },
  { date: "2026-12-18", project: "Quire", title: "New keywords, slower fights", text: "Six more keywords and effects that repeat each turn. Battles now play one beat per keyword, so it is clear what each card did." },
  { date: "2026-12-16", project: "Fluxdev", title: "A front door", text: "fluxdev.org became a home page that lists everything, with Quire's download page and the D&D app behind it." },
  { date: "2026-12-15", project: "Quire", title: "First playable week", text: "Computer opponents, records, replays, deck codes, a tutorial, and keyboard and gamepad control." },
  { date: "2026-12-09", project: "FluxDev D&D", title: "Turns with priority", text: "Players declare their moves, quick moves go first, and the rulebook was rewritten to match." },
  { date: "2026-11-28", project: "FluxDev D&D", title: "One tab per device", text: "Only one tab is live at a time, so two copies of the same sheet can't overwrite each other. The team page became one line per Pokémon." },
  { date: "2026-11-13", project: "FluxDev D&D", title: "The D&D side gets its own hub", text: "A lava sky, a compendium, a map editor and smart widgets, on the same board as the Pokémon side." },
  { date: "2026-11-04", project: "FluxDev D&D", title: "A layout for phones", text: "A separate phone layout, three graphics levels, and the stars drawn on one canvas to keep it smooth." },
  { date: "2026-10-17", project: "FluxDev D&D", title: "D&D 5e joins in", text: "The first version with a second game system, a 5e rules engine with its own tests, and a library for reading rulebooks." },
  { date: "2026-10-14", project: "FluxDev D&D", title: "First beta", text: "Version 1.0.0-beta.1: Pokédex, calculators, trainer sheets and live campaigns." },
];
