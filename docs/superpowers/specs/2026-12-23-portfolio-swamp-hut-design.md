# Portfolio: the swamp hut

Replaces the planet at fluxdev.org/portfolio. Approved by Mason on 2026-12-23 from three plan images (layout, reference sheet, TV menu).

## Intent
A small hut in a swamp that visitors explore to find Mason's work, CV and contact details. It has to show off 3D skill and still get a
recruiter to a project, the CV or an email within a few clicks.

## Decided by Mason
- Realistic and moody (over painterly or low poly).
- Replaces the planet at /portfolio (over a new page beside it, or a separate site). The planet stays in git history.
- Click to glide (over first-person walking, or both).
- The layout below, including the jetty, windows, lamplight, TV stand, boombox shelf, paperweight and plain list of links.

## Layout (metres; x right, y back, water at z 0, deck at z 0.6)
| What | Where | Click |
|---|---|---|
| Hut 5.0 x 4.0, ridge 4.7 high | x -2.5..2.5, y 0..4 | the door: go in |
| Porch 6.0 x 2.2, jetty 1.5 wide | y -2.2..0, then to y -4.5 | |
| Television, Wii beside it, cable between | back wall, facing the open door | the project menu |
| D&D game on a table | right, (1.55, 1.7) | fluxdev.org/dnd |
| Boombox on a shelf | left wall, y 2.25 | play or pause the song |
| Phone | left wall by the door, y 0.78 | contact card |
| CV papers under a stone | porch table, (1.7, -1.3) | read it, download the PDF |

## TV menu
Drawn from scratch in the manner of a Wii home screen: 4 x 3 channels a page, arrows, a clock, two round buttons (CV, mail). No Nintendo
logo, icons, font, music, sound or cursor art. Channels come from `data.ts`. Opening one shows picture, text, tags and Start.

## Polish checks
Procedural noise, normal maps, roughness maps, ambient occlusion, soft directional shadows, subsurface scattering, planar reflection,
volumetric fog, emissive bloom. Each gets a switch in dev (`?fx=`) so it can be compared on and off.

## How (Claude's calls)
- Models are scripts in `portfolio/models/`, built with Blender into GLB files, zipped (`.glb.gz`) and unzipped by the page. AO and lamplight are baked in Cycles to a second UV set.
- Textures ship as separate files, never inside the GLB: loading embedded ones needs `connect-src blob:`, which the site's CSP forbids.
  No WASM decoders for the same reason.
- React for the panels, plain Three.js for the scene. `@react-three/fiber` and the planet's libraries go.
- The Spotify player logic (`deck.ts`, `spotify.ts`), the owner's song box and all project text are kept.
- Three quality levels, picked from the device and lowered if frames are slow. Reduced motion: cuts instead of glides.
- No WebGL: the plain list of links is the page.

## Not doing
First-person walking, any `server.py` change.

## Second round (asked for by Mason on 2026-12-23)
- Outside: rocking chair, ashtrays, fishing rod, buckets, ropes, barrel, lobster pot, boots, boat, life ring, bell, landing net.
- The door opens on the way in; the windows are clear glass.
- Inside: bed and quilt, rug, stove, tankards on a shelf, food, books, candles, herbs, firewood. Sharper wood, cloth and paper textures.
- The modern things aged to suit: Bakelite and brass television, wooden boombox and phone, the console in a wooden cradle.
- Objects for more projects, each in keeping with the room: Quire (spellbook on a lectern), Wandering (framed map), Second Brain (chest of
  books), Fluxdev Nova (orrery), Medical Assets (medicine cabinet, green cross: the red one is legally protected), Donuts (a plate of them),
  Canal Town (town in a bottle).
- Things to play with: ring the bell, rock the chair, cast the line, open the stove.
- Every project has its own logo (`src/logos.ts`), shown on its channel, its card and the plain list.
- On the television: a hand pointer and menu sounds. Both are original, in the manner of the console. All sounds are made in code (`src/sound.ts`).
- On a phone the television menu fills the screen at the phone's own resolution (`src/Television.tsx`) instead of being a small set in the scene.
- CV and highlights: games design, software design and AI development; FluxDev D&D and Quire lead. Every address is the one in `src/data.ts`.
- Interface (unslop): paper tags on string for the main things and brass tacks for the small ones, Instrument Sans with Newsreader headings,
  one lamp-coloured accent. A lantern fills while loading; the list, the cards and the CV open and close with a short movement.
- Claude's call: a sound on/off button, because the page now makes sounds.

## Professional look and real artwork (asked for by Mason on 2026-12-24; replaces the older lines above where they differ)
- Page: smooth cream paper and flat dark oak, one amber main button, a small brass pin on the labels. In the television view the page's own buttons turn white and blue too.
- Channels show each project's real artwork or a real screenshot (`public/img/<id>-tile.webp`, `<id>.webp`); the drawn logos are gone. Canal Town has no picture, so its channel is plain.
- FluxDev D&D is three channels: the hub, Cosmos Dungeons and Cosmos Pokémon.
- Taken out: Mega Slime Factory, Donuts (its plate stays in the hut, no longer clickable), Pong, PyGame & PyOpenGL, Unreal Practice Tasks, Quake-style Prototype,
  Fry Me to the Moon, Characters & Scene, UI Kit, Chat Tycoon, Cute Kitchen, Blender Library.
