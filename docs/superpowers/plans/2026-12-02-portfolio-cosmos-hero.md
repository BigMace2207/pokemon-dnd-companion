# Portfolio: Cosmos as the hero, implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make Cosmos the first thing a visitor sees on fluxdev.org/portfolio: a hero panel, its own first region with real feature markers, and "Cosmos" copy throughout.

**Architecture:** The planet, shader and controls stay. `data.ts` gains a first region (`cosmos`) flagged `hero`. A new `Hero.tsx` panel shows over the planet whenever the selected region is the hero region, the view is in orbit (`mode === "browse"`) and the opening is over. `N`, the shader's region count and the rail all derive from `COUNTRIES`, so a 7th region needs no scene change.

**Tech Stack:** React 19, Three.js (react-three-fiber), framer-motion, Tailwind 4, Vite 8, TypeScript. No JS test runner exists in `portfolio/`; verification is `npm run build` (typecheck + bundle) plus a browser check. Run scripts with `npm run`, never `npx` (the `&` in `D:\Pokemon D&D` breaks `.bin` shims).

**Spec:** `docs/superpowers/specs/2026-12-02-portfolio-cosmos-hero-design.md`

## Global Constraints

- Work in `D:\Pokemon D&D\pokemon-dnd-public` (portfolio source in `portfolio/`, built output in `assets/portfolio/`, committed with the source).
- Do not deploy, do not merge `feature/cosmos-round2` / `feature/cosmos-branding`, do not touch `server.py`.
- Public site: no phone number, no secrets, no real player data in screenshots.
- Cosmos region is first in `RAW`, with an accent colour distinct from the existing six (cyan, pink, green, violet, amber, coral).
- "Pokémon D&D Companion" becomes "Cosmos" on the portfolio and in the repo README line that links to the portfolio.
- Marker count for Cosmos: 4 to 6. Other regions stay reachable and unchanged apart from the old companion marker leaving "Web & Apps".
- Reduced motion still skips the opening; the hero must work without animation.

## Review Focus

- Phone width (375px): the hero must not cover the "land here" label or the region rail; it needs a compact layout.
- Dragging or scrolling away from Cosmos and back: the hero hides while the region is not selected and returns when it is.
- A visitor who lands on a Cosmos marker (`mode === "focus"`): the hero must be hidden so it does not overlap the marker panel.
- Missing or slow screenshots: the hero keeps its layout and text with `alt` text, no broken-image icon.
- `/portfolio/` opened with reduced motion on: the hero shows immediately (no waiting for the opening that never runs).

---

### Task 1: Cosmos region and copy in `data.ts`

**Files:**
- Modify: `portfolio/src/data.ts` (types, `RAW`, `Me` text, remove the `companion` marker from `web`)
- Create: `portfolio/public/img/cosmos-logo.svg` (copy of `D:\Pokemon D&D\cosmos-wt\assets\cosmos-logo.svg`)

**Interfaces:**
- Produces: `Country.hero?: boolean`; `Country.pitch?: string` (one-line hero pitch, only on the hero region); `export const HERO_LINKS = { play: string; source: string }`; a `RAW` entry `{ id: "cosmos", hero: true, ... }` at index 0; image paths via the existing `IMG(name)` helper.
- Consumed by Task 2 (`Hero.tsx`) and Task 3 (screenshot file names).

- [ ] **Step 1: Extend the types.** Add `hero?: boolean` and `pitch?: string` to `Country` (and so to `RawCountry`).
- [ ] **Step 2: Add `HERO_LINKS`** with `play: "/"` and `source: "https://github.com/BigMace2207/pokemon-dnd-companion"`.
- [ ] **Step 3: Add the Cosmos region first in `RAW`:** `id: "cosmos"`, `name: "Cosmos"`, `blurb: "My strongest build"`, `hero: true`, `me` unset, `color: [0.78, 0.85, 1.0]` (a blue-white, distinct from the other six accents), `lat: 0.1`, `pitch` one sentence saying what Cosmos is (a live tabletop companion for D&D 5e and Pokémon campaigns, built solo, full stack).
- [ ] **Step 4: Cosmos markers (ids fixed, descriptions written from `README.md` and `docs/code-map.md` in `cosmos-wt`, 40 to 60 words each, no invented features):** `hub` "The Hub", `dnd5e` "D&D 5e system", `pokemon` "Pokémon side", `devices` "Phone, tablet and Windows app", `server` "Server and security", `planner` "Campaign planner and maps". Each gets `year`, `kicker`, `tags`; screenshots attach in Task 3.
- [ ] **Step 5: Remove the `companion` project from the `web` region** (Cosmos replaces it). Rename any remaining "Pokémon D&D Companion" text in `data.ts` to Cosmos.
- [ ] **Step 6: In the `Me` region,** add one sentence to the `hello` description pointing at Cosmos ("My biggest project is Cosmos, a live tabletop companion I built from server to interface.").
- [ ] **Step 7: Copy the logo** to `portfolio/public/img/cosmos-logo.svg`.
- [ ] **Step 8: Verify:** `cd portfolio && npm run typecheck` passes (0 errors); `COUNTRIES[0].id === "cosmos"` and `COUNTRIES.length === 7` (check with `node --input-type=module -e` after a build, or read in the browser console in Task 4).
- [ ] **Step 9: Commit** `portfolio/src/data.ts portfolio/public/img/cosmos-logo.svg` as "Portfolio: add the Cosmos region and copy".

### Task 2: Hero panel

**Files:**
- Create: `portfolio/src/Hero.tsx`
- Modify: `portfolio/src/App.tsx` (render `<Hero>`; hide the hint while it shows is NOT required)
- Modify: `portfolio/src/index.css` (hero styles, scoped under `.pf-hero`; phone rules in the existing mobile media query)

**Interfaces:**
- Consumes: `Country` (with `hero`, `pitch`), `HERO_LINKS`, `Project.img` from Task 1; `MagneticButton`, `WordReveal` from `./amicro/*`; the `--acc` CSS variable set on `.pf`.
- Produces: `export default function Hero(props: { country: Country; visible: boolean; screenshots: string[] }): JSX.Element | null`.

- [ ] **Step 1: Implement `Hero` in `Hero.tsx`.** Renders `null` unless `country.hero && visible`. Shows the logo (`/assets/portfolio/img/cosmos-logo.svg`), `pitch` through `WordReveal`, a "Play it" `a` to `HERO_LINKS.play`, a "Source" `a` (target `_blank`, `rel="noopener noreferrer"`) to `HERO_LINKS.source`, and up to 3 screenshot `img` elements with `alt` text and fixed aspect ratio so layout never shifts. Wrap in `AnimatePresence`/`motion.section` with the same enter/exit style as `.pf-panel` (see `App.tsx` `EASE_OUT`).
- [ ] **Step 2: Wire it in `App.tsx`:** `<Hero country={country} visible={mode === "browse" && !introOn} screenshots={country.projects.map(p => p.img).filter(Boolean)} />`, placed before `<Player>`. Reduced motion: `introOn` already starts false, so the hero shows at once.
- [ ] **Step 3: Style in `index.css`:** panel sits opposite the planet label so neither overlaps at desktop widths; at max-width 700px it collapses to logo + pitch + two buttons (no screenshots) above the rail. Match the sketchbook look (existing fonts, dark-paper surface, `--acc`). Do not change existing selectors.
- [ ] **Step 4: Verify:** `npm run build` succeeds. In the browser (`npm run dev`, then the printed URL): hero visible on Cosmos after the opening; hidden after scrolling one region; hidden after landing on the region ("click the planet"); visible again after "back to orbit" and returning to Cosmos.
- [ ] **Step 5: Commit** `portfolio/src/Hero.tsx portfolio/src/App.tsx portfolio/src/index.css` as "Portfolio: Cosmos hero panel".

### Task 3: Screenshots from the demo campaign

**Files:**
- Create: `portfolio/public/img/cosmos-hub.jpg`, `cosmos-dnd5e.jpg`, `cosmos-pokemon.jpg`, `cosmos-devices.jpg`, `cosmos-server.jpg` (server and planner markers may reuse another image or fall back to generated art)
- Modify: `portfolio/src/data.ts` (set `img: IMG("cosmos-….jpg")` on the markers)

**Interfaces:**
- Consumes: marker ids from Task 1 (`hub`, `dnd5e`, `pokemon`, `devices`, `server`, `planner`).
- Produces: JPEGs under 250 KB each, 16:10, referenced via `IMG(name)`.

- [ ] **Step 1: Start the throwaway server** from `D:\Pokemon D&D\cosmos-wt` (the branch that has the Cosmos UI): `python tools/test_server.py --admin admin@test.example.com` and seed with `python tools/seed_pokemon_campaign.py` (campaign "The Aurora Circuit", port 8860, data in `~/.pkdnd-test/...`; the sign-in code is read from the server's `outbox` folder). A D&D 5e demo campaign is created in the app UI if no seed exists.
- [ ] **Step 2: Capture** the hub, a D&D 5e sheet, a Pokémon battle or Dex, and a phone-width (375px) view with the in-app browser at the sizes above. Only demo data may appear: check each frame for real emails or names before saving.
- [ ] **Step 3: Convert** to JPEG at roughly 1280x800, quality about 80, into `portfolio/public/img/`.
- [ ] **Step 4: Set `img`** on the matching markers in `data.ts`.
- [ ] **Step 5: Verify:** each marker panel in `npm run dev` shows its image; the hero shows three. Stop the test server.
- [ ] **Step 6: Commit** the images and `data.ts` as "Portfolio: Cosmos screenshots".

### Task 4: README line, build and final check

**Files:**
- Modify: `README.md` (the "Made by Mason Allen · More from me" line stays; update the title/tagline wording only if `README.md` on this branch already says Cosmos, otherwise leave it and report)
- Modify (built output): `assets/portfolio/*`

**Interfaces:**
- Consumes: everything above.

- [ ] **Step 1: `cd portfolio && npm run build`** from `D:\Pokemon D&D\pokemon-dnd-public`; expect a clean typecheck and Vite output into `../assets/portfolio/`.
- [ ] **Step 2: Serve the built page** with `python server.py 8861` (or the test server) and open `/portfolio/` in the browser pane at desktop width and via `resize_window` at mobile (375x812). Check, in order: opening plays; hero shows on Cosmos with the three screenshots and working Play/Source links; scroll to Me and back; land on Cosmos and open each marker; rail lists 7 regions with Cosmos first; no console errors.
- [ ] **Step 3: Reduced motion check:** emulate `prefers-reduced-motion: reduce`, reload, confirm the hero shows without the opening.
- [ ] **Step 4: Run the repo tests** `python -m unittest discover -s tests -v` (the portfolio route has a test) and confirm they pass.
- [ ] **Step 5: Commit** `assets/portfolio README.md` as "Portfolio: build with the Cosmos hero". Do not push or deploy; report the commits to Mason.
