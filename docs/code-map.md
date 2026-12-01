# Code map: where to look for a change

Open only the files a change needs. This page says which those are, so nobody (person or Claude) has to read the whole
app to change one thing. Each folder holds one concern; a file's first comment says what it does and what it talks to.

**Never read these to make a change** (built, generated or bulky): `assets/portfolio/` (built bundle), `data/**/*.json`
(rules data exported by `tools/`), `sprites/`, `sfx/`, `js/vendor/`, `build-app/`, `dist-app/`, `portfolio/node_modules/`.

## The folders

| Folder | What lives there |
|---|---|
| `js/app.js` | Router, the login and campaign gates, mounting the always-on pieces. Start here only for app start-up or page switching. |
| `js/core/` | No UI: the API client (`network.js`), the local save (`storage.js`), rules data loading (`data.js`), device settings and the selected campaign (`deviceSettings.js`), presence, DM directives, logs, view/nav state. |
| `js/account/` | Signing in and the session (`account.js`, `session.js`), the account card and chip. |
| `js/ui/` | Pieces shared by many pages: `components.js` (`el()` and form bits), menus (`appMenus.js`), the title screen (`intro.js`), pull tabs (`logDrawer.js`), dice, pings (`dmPings.js`), turn alerts (`turnAlert.js` + `turnOf.js`), tooltips, settings helpers (`uiPrefs.js`, `gfx.js`), the phone-layout switch (`mobileMode.js`). |
| `js/fx/` | Looks and sound only: ambience, star canvas, nebula, constellation, parallax, the lava sea (`lavaTheme.js`), hub sound effects (`hubSound.js`), battle move animations (`moveFx.js`). |
| `js/hub/` | Hub helpers: the minimap and full map (`hubMap.js`, `mapView.js`), the Pokédex pull-outs (`hubDex.js`), the session recap logic (`sessionRecap.js`). |
| `js/hubKits/` | The hub's per-system kits: `dnd.js` (D&D pieces), `widgets.js` (all widgets), `paper.js` (pages, snapping, layout maths; DOM-free). |
| `js/pokemon/` | Pokémon rules and data helpers (DOM-free where possible): stats (`calc.js`), battle maths, moves, items, abilities, eggs, sprites. |
| `js/views/` | One file per page (`hub.js`, `settings.js`, `trainer.js`, `battleview.js`, `mapEditor.js`...). |
| `js/planner/` | The Whiteboard (`boardView.js`), the Map editor's engine (`mapsTab.js`, `mapChrome.js`), generators, places. |
| `js/systems/` | Per-game manifests and the D&D 5e system (`dnd5e/engine` is DOM-free and tested). |
| `js/library/` | The e-reader. |
| `js/mobile/` | The phone layout's wheel and touch dragging. |
| `css/` | `style.css` base; one sheet per area (`hub.css`, `whiteboard.css`, `settings.css`, `lava.css`, `cosmic.css`, `mobile.css`...). |
| `tools/` | Scripts: `check.py` (all tests), `status.py` (local vs GitHub vs server), `ship.py` (commit, push, deploy), seeders and exporters. |
| `server.py` | Every API route. Search for the route (`["hub", "op"]`, `["partymap"]`, `["savedpages"]`), don't read it top to bottom. |

## Common changes and the files they need

| Change | Open | Leave alone |
|---|---|---|
| Campaign list / start screen / creating or joining | `js/views/campaignSelect.js`, `css/start.css`, `js/core/network.js` (campaign calls) | the hub, maps, Whiteboard |
| Loading a campaign, page routing | `js/app.js`, `js/systems/registry.js` | page files |
| Hub account menu, campaign switcher, "view as a player" | `js/hub/accountMenu.js`, `js/views/hub.js` (search `enterViewAs`), `css/hub.css` (search `account`) | everything else |
| Cosmos Pokémon's reference-book look on the hub chrome, drawers, rulebook and type chart | `css/encyclopedia.css` (all scoped to `[data-theme="cosmic"]`) | the D&D side |
| My Team / Stat Calculator / Control Centre pages | `js/views/team.js`, `js/views/statcalc.js`, `js/views/controlcentre.js` (the frame and page index only); the plate and numbered sections in `js/ui/sheet.js`; styles in `css/trainer.css` (bottom) | |
| One live tab per device (older tabs pause) | `js/core/singleTab.js` (checked in `network.js` and `storage.js`), notice styles in `css/appmenus.css` | |
| Local sign-in without an account | `PKDND_DEV_LOGIN` and `_dev_login_allowed` in `server.py` (tested in `DevLogin`), `tryDevLogin` in `js/account/account.js`, `--dev-login` in `tools/test_server.py` | |
| Trainer Sheet page | `js/views/trainer.js`, `css/trainer.css` (all `tr-` classes) | the hub |
| Trainer icon colour | `js/ui/iconColour.js`, `js/views/trainer.js` (the picker), `css/settings.css` (search `icon-colour`) | |
| Who's online pill (top right) | `js/views/hub.js` (search `drawPeople`), `css/hub.css` (search `hub-avatar`) | |
| Hub board items, dragging, snapping, tidy, arrow keys | `js/views/hub.js` sections `items`, `pointer: pan, drag, draw, place`, `drag effects`; `js/hubKits/paper.js` | maps, widgets |
| Fit everything (F) | `js/views/hub.js` (search `fitAll`), `clusterBoxes` in `js/hubKits/paper.js` (tested) | |
| Hub props and prop sets | `js/hub/propSets.js` (the drawn genre sets), `PROPS` in `js/views/hub.js` (Classic emoji, the picker: search `prop sets`), `css/hub.css` (search `drawn prop sets`) | |
| Home Screen app (iOS): launch screens, icons, install tip | `index.html` (head), `manifest.json`, `tools/generate_launch_screens.py` (draws `assets/launch/`), `installHint` in `js/ui/intro.js`, `html.pwa` in `js/layout-init.js` + `css/tablet.css` | |
| iPads / tablets (`html.t`) | `js/layout-init.js` + `js/ui/mobileMode.js` (which layout), `css/tablet.css` | the phone layout |
| Changelog on the title screen | `js/ui/changelog.js` (newest first; bump `version` in `js/systems/*/index.js` with it), `js/ui/intro.js`, `css/intro.css` | |
| Windows app build and publish | `tools/ship_app.py` (builds with `desktop/build_app.py`, uploads to the downloads folder) | |
| Battle damage, the d20 roll, stat stages | `js/pokemon/calc.js` (computeDamage), `js/pokemon/battleMath.js`, `js/pokemon/moveResolution.js` (tested in `tests/js/moveEffects.test.mjs`) | |
| What moves do besides damage (drain, recoil, heal, stages, status) | `js/pokemon/moveEffects.js`, applied in `js/views/battleview.js` (player) and `js/views/fullturn.js` (DM) | |
| Fainting, fleeing, finishing a battle | `js/views/battleview.js` (search `downed`), `js/views/fullturn.js` (`finishBattle`, `fleeRequest`), `server.py` (`_handle_flee`, `fleeAnswer`) | |
| Level-up heal and the learn-a-move prompt | `js/pokemon/levelUp.js` | |
| Shops on the hub | widget `shop` in `js/hubKits/widgets.js` (shopView), `server.py` (`clean_shop`, `/api/shop`) | |
| Hub widgets | `js/hubKits/widgets.js` (+ `HUB_WIDGETS` in `server.py` for a new id) | hub.js |
| Hub minimap / full map | `js/hub/hubMap.js`, `js/hub/mapView.js` | campaign loading |
| Map editor, importing maps | `js/views/mapEditor.js`, `js/planner/mapsTab.js` (section `importing and managing maps`), `js/planner/mapChrome.js` | the hub |
| Whiteboard | `js/planner/boardView.js` (view/zoom near the top), `css/whiteboard.css` | the hub |
| Settings pages | `js/views/settings.js` (one function per card: `soundCard`, `layoutCard`...), `css/settings.css` | |
| Sounds | `js/fx/hubSound.js` (the `hubSound` switch), `js/fx/ambience.js` | |
| Turn alerts | `js/ui/turnAlert.js`, `js/ui/turnOf.js` (tested) | |
| Pokémon battle | `js/views/battleview.js`, `js/views/fullturn.js`, `js/pokemon/*` | the hub |
| Side pull tabs (LOG, RULES...) | `js/ui/logDrawer.js` (icons in `TAB_ICONS`, the fold button), `css/style.css` (search `pull-`) | |
| Branding (names, logo) | `js/systems/*/index.js` (`brand`), `index.html`, `js/ui/intro.js`, `assets/cosmos-logo.svg` | |

## The hub file

`js/views/hub.js` is the biggest file. It is split into marked sections; jump to one with a search for its marker
(`// ---... <name>`): `layout`, `view (pan / zoom)`, `toolbar`, `server`, `cursors`, `items`, `backdrop`,
`text, typed where you click`, `drag effects`, `click effects`, `pings`, `hover card on encounter buttons`,
`all pages (D&D)`, `button menu (DM) and clicks`, `starting a battle (DM)`, `the DM's encounter drawer`,
`pointer: pan, drag, draw, place`, `start`. New self-contained features belong in their own module under `js/hub/`
(like `sessionRecap.js`), with only the wiring in `hub.js`.
