# Portfolio: Cosmos as the hero (short design)

## Intent
Cosmos (the D&D / Pokémon companion, live at fluxdev.org) is Mason's strongest work. A visitor to fluxdev.org/portfolio should
meet Cosmos first and understand within seconds what it is, that it is live, and that it is one person's full-stack build.

## Goals
- The first screen after the opening leads with Cosmos: a short pitch, a "Play it" button, and real screenshots.
- Cosmos gets its own region on the planet with several markers, each a real feature.
- Other work stays reachable but reads as "More from me".
- Copy says "Cosmos" everywhere on the portfolio; "Me" mentions it.

## Non-goals / anti-goals
- No rebuild of the planet, shader or controls (that is approach 2, rejected).
- No move to a long-form case-study page (approach 3, rejected).
- Do not deploy, merge the Cosmos rebrand branch, or touch `server.py` as part of this.
- Do not make the other regions look abandoned or hidden.

## Approaches
1. **Cosmos as the hero (chosen by Mason).** Keep the planet as navigation; add a Cosmos hero and region. Smallest change; keeps the look.
2. Cosmos as the planet itself. Strongest statement, biggest rebuild, buries other work. Rejected.
3. Case study first, planet dropped. Conventional, loses what is distinctive. Rejected.

## Design
- **Hero:** after the opening, the Cosmos region is selected first and a hero panel shows: logo (`assets/cosmos-logo.svg`),
  one-line pitch, "Play it" (fluxdev.org), "Source" (GitHub), and 2-3 screenshots. (My call: reuse the existing label/panel
  system rather than a new full-screen layout.)
- **Region order:** Cosmos first, then Me, then Web & Apps (minus the old companion marker), Roblox, Godot, Unity & XR,
  Graphics & Art. Region colour: a new accent distinct from the existing six. (My call.)
- **Cosmos markers (draft, from the code map and README):** The Hub (shared board, live cursors, DM tools); D&D 5e system
  (rules engine with tests); Pokémon side (Dex, battles, d20 damage); Phone, tablet and Windows app; Server and security
  (stdlib Python, session auth, hourly backups, no-build front end); Campaign planner and maps.
- **Copy:** "Pokémon D&D Companion" becomes "Cosmos" in `src/data.ts` and the repo README line that links here.
  "Me" region text gains one sentence pointing at Cosmos. "Web & Apps" keeps This Portfolio and Second Brain.
- **Screenshots:** taken by me from the local test server (`tools/test_server.py` plus the seeded demo campaign "The Aurora
  Circuit"), saved as web JPEGs in `portfolio/public/img/`. No real player data. (My call.)

## Constraints
- Portfolio source is `portfolio/` (React 19, Three.js, Tailwind 4, Vite); run scripts with `npm run`, not `npx`
  (the `&` in the path). `npm run build` writes `assets/portfolio/`, committed with the source.
- The Cosmos rebrand lives on `feature/cosmos-round2` (worktree `cosmos-wt`), not on this checkout's branch; the logo and
  facts are read from there. Copy follows the rebrand, but the live app still says Pokémon D&D until that ships.
- Public site: no phone number, no secrets, no player data.

## Left to the builder
Exact wording, marker count (4-6), hero layout details, accent colour value, screenshot framing.

## Verification
`npm run build` succeeds; load the built page in the browser pane at desktop and phone width; check the opening, hero,
region order, markers and "Play it" link; reduced-motion still skips the opening.
