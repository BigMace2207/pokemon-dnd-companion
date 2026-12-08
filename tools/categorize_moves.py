"""Sorts the moves the app leaves to the DM (the ones whose effect text it can't turn into a rule) by how hard each would be to automate.

    python tools/categorize_moves.py            # prints the summary
    python tools/categorize_moves.py --write    # writes docs/move-automation.md

It runs the app's own effect reader (js/pokemon/moveEffects.js) through node, so the list is always the real "DM decides" set:
a move is in it when effectsOf(move).note is set (nothing automated, or only part of it). Each move goes in the first category whose
rule matches its name or its effect text; a move that matches none is listed as "unsorted" so nothing is silently dropped.
"""
import json
import os
import re
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent

NODE = r"""
import fs from "node:fs"; import { pathToFileURL } from "node:url";
const R = process.env.APP_ROOT;
const { effectsOf } = await import(pathToFileURL(R + "/js/pokemon/moveEffects.js").href);
const moves = JSON.parse(fs.readFileSync(R + "/data/moves.json", "utf8")).filter((m) => !(m.stub && !String(m.effect || "").trim()));
const out = [];
for (const m of moves) { const f = effectsOf(m); if (f.note) out.push({ name: m.name, category: m.category, power: m.power, text: f.note.replace(/\s+/g, " "), partly: f.automated }); }
console.log(JSON.stringify({ total: moves.length, rows: out }));
"""

# tier: 1 nothing to build, 2 easy (one move, data the app already has), 3 needs a small per-Pokémon battle state or a hook,
# 4 needs state for a whole side or the whole field, 5 needs a different kind of engine (copying, random moves, order changes)
CATEGORIES = [
    # id, tier, title, what automating it takes, [(kind, pattern)] ; kind "name" (exact names, | separated) or "text" (regex on the effect, case-insensitive)
    ("already", 1, "Already automated; the note is just a leftover",
     "Nothing: the damage rule exists in data/special_moves.json (fixed damage, level damage, half HP, one-hit KO, Endeavor). Delete the note.", []),  # filled from special_moves.json
    ("nothing", 1, "Does nothing in a fight, or only matters out of battle",
     "Say 'no effect' in the move text; Pay Day and Happy Hour could add prize money to the trainer.",
     [("name", "Splash|Celebrate|Hold Hands|Happy Hour|Pay Day")]),
    ("plain", 1, "Plain damage with a note about who it can hit",
     "Nothing: ordinary damage. 'Can hit Dig/Dive/Fly users' only matters once semi-invulnerable moves exist (category 'Two-turn moves that vanish').",
     [("text", r"^inflicts regular damage\.?$|^inflicts regular damage and can hit [^.]*\.?$")]),
    ("multihit", 2, "Hits several times",
     "Roll the number of hits (2, 3 or 2 to 5) and run the damage once per hit; Triple Kick raises its power each hit, Beat Up counts the trainer's conscious Pokémon.",
     [("text", r"hits? (twice|three times|2[-–]5 times|once for every)")]),
    ("crit", 2, "Critical hits",
     "The app has no critical hits yet. Decide the rule once (for example a d20 of 18 or more, or always for 'always crits') and add a flag 'critBoost' to the damage call; Focus Energy and Laser Focus set a flag on the user.",
     [("text", r"critical hit")]),
    ("nevermiss", 2, "Never misses",
     "Skip the accuracy roll (rollMove already treats a move with no accuracy as a sure hit): set accuracy to none, or read the text.",
     [("text", r"^never misses\.?$|^always hits\.?$")]),
    ("hpfloor", 2, "Cannot knock the target out",
     "Clamp the damage to leave the target at 1 HP (False Swipe, Hold Back).", [("text", r"cannot lower the target's hp below 1")]),
    ("hpcost", 2, "Costs the user HP",
     "Subtract a fraction of max HP from the user (the recoil code does this already for 'recoilMax'): Mind Blown, Steel Beam and Belly Drum on use, Jump Kick and High Jump Kick when they miss. Belly Drum also sets Attack to +6.",
     [("name", "Mind Blown|Steel Beam|Belly Drum|Jump Kick|High Jump Kick")]),
    ("healone", 2, "One-off healing or HP changes",
     "Heal or set HP once using the existing heal code; the weather versions use the plain 'half' until weather exists.",
     [("name", "Heal Pulse|Floral Healing|Purify|Pain Split|Parabolic Charge|Pollen Puff|Present|Shore Up|Morning Sun|Synthesis|Moonlight")]),
    ("stages", 2, "Moves that rearrange stat stages",
     "Work directly on mon.stages (already tracked): copy, swap, average, reset, invert or steal them.",
     [("name", "Haze|Clear Smog|Psych Up|Heart Swap|Power Swap|Guard Swap|Topsy Turvy|Spectral Thief|Acupressure|Rototiller|Flower Shield|Aromatic Mist|Power Trick|Speed Swap|Guard Split|Power Split")]),
    ("power_state", 2, "Power depends on something the app already tracks",
     "Compute the power from HP, status, stat stages, speed, level or the held item before the damage formula (the formula takes a power).",
     [("name", "Facade|Hex|Venoshock|Brine|Smelling Salts|Wake Up Slap|Eruption|Water Spout|Flail|Reversal|Wring Out|Crush Grip|Stored Power|Power Trip|Punishment|Acrobatics|Gyro Ball|Electro Ball|Pluck|Bug Bite|Knock Off|Hidden Power|Return|Frustration|Magnitude")]),
    ("power_data", 3, "Power depends on data the app does not have",
     "Needs weights in data/pokemon.json (Low Kick, Grass Knot, Heavy Slam, Heat Crash), a held-item table (Natural Gift, Fling), PP tracking (Trump Card), or a rule for happiness.",
     [("name", "Low Kick|Grass Knot|Heavy Slam|Heat Crash|Natural Gift|Fling|Trump Card")]),
    ("calc", 2, "Changes how the damage is worked out",
     "Pass an option to computeBattleDamage: use the other defence stat, ignore stat stages or abilities, use the target's Attack, use the higher attack stat.",
     [("name", "Psyshock|Psystrike|Secret Sword|Foul Play|Chip Away|Sacred Sword|Darkest Lariat|Light That Burns The Sky|Sunsteel Strike|Moongeist Beam|Searing Sunraze Smash|Menacing Moonraze Maelstrom|Core Enforcer")]),
    ("typed", 3, "Changes the move's type or what it is effective against",
     "A type override for the move: from the weather, a plate or drive, the user's type, the terrain, or a special rule (Freeze-Dry vs Water, Flying Press as a second type).",
     [("name", "Weather Ball|Judgment|Techno Blast|Multi Attack|Revelation Dance|Freeze Dry|Flying Press|Synchronoise|Thousand Arrows|Smack Down|Burn Up|Natures Power|Nature Power|Secret Power")]),
    ("cure", 2, "Cures or moves a status condition",
     "Clear or copy mon.status on the target, the user, or the whole party (the party ones need the console to look at the trainer's other Pokémon).",
     [("name", "Refresh|Psycho Shift|Sparkling Aria|Heal Bell|Aromatherapy|Stuff Cheeks|Healing Wish|Lunar Dance")]),
    ("charge", 3, "Two-turn moves (charge, then hit)",
     "Remember on the Pokémon that it is charging (like mon.rampage), skip the accuracy roll on the first turn, and attack on the next. Solar Beam in sun skips the charge once weather exists.",
     [("name", "Razor Wind|Solar Beam|Skull Bash|Sky Attack|Freeze Shock|Ice Burn|Solar Blade|Geomancy")]),
    ("vanish", 4, "Two-turn moves that vanish",
     "The charge state above, plus a 'cannot be targeted' flag with the exceptions (Earthquake hits Dig, Surf hits Dive, Thunder hits Fly) and a way for the other side to see it.",
     [("name", "Fly|Dig|Dive|Bounce|Shadow Force|Phantom Force|Sky Drop")]),
    ("recharge", 3, "Must rest after attacking",
     "Set a 'recharging' flag after the hit and skip that Pokémon's next action: the same pre-move check that confusion now uses.",
     [("text", r"foregoes its next turn to recharge")]),
    ("trap", 3, "Traps or binds the target",
     "A 'trapped' flag (blocks switching and running) plus damage at the end of each turn for 2 to 5 turns. Needs an end-of-turn step.",
     [("text", r"prevents the target from (fleeing|leaving battle)|^traps the target|prevents all pok.mon from fleeing")]),
    ("residual", 3, "Effects that happen at the end of each turn, or later",
     "An end-of-turn step that ticks timers on the Pokémon: Leech Seed, Nightmare, Ingrain, Aqua Ring, Perish Song, Yawn, Wish, Future Sight, Grass Pledge's damage, Toxic's growing damage.",
     [("name", "Leech Seed|Nightmare|Curse|Ingrain|Aqua Ring|Toxic|Perish Song|Yawn|Wish|Future Sight|Doom Desire|Jaw Lock|Swallow|Stockpile|Spit Up|Rest|Magnet Rise")]),
    ("restrict", 3, "Limits what the target can do",
     "A restriction list on the Pokémon (can't use damaging moves, the same move twice, a disabled move, held items, healing) that the move menu and the move check respect.",
     [("name", "Taunt|Encore|Disable|Torment|Imprison|Heal Block|Embargo|Throat Chop|Spite|Instruct|Last Resort|Belch|Uproar|Attract|Powder|No Retreat")]),
    ("protect", 3, "Protects the user for a turn",
     "A 'protected' flag for this turn that makes incoming moves fail (or punishes contact); cleared at the turn's end. Feint and similar moves ignore it.",
     [("name", "Protect|Detect|Endure|Max Guard|Spiky Shield|Kings Shield|Baneful Bunker|Mat Block|Quick Guard|Wide Guard|Crafty Shield|Feint|Hyperspace Hole|Hyperspace Fury|Magic Coat|Snatch|Beak Blast|Substitute")]),
    ("itemability", 3, "Changes or steals an item or an ability",
     "Edit mon.item or mon.ability for the rest of the battle (the battle copy is thrown away afterwards, so nothing needs undoing).",
     [("name", "Trick|Switcheroo|Thief|Covet|Bestow|Recycle|Incinerate|Skill Swap|Role Play|Worry Seed|Simple Beam|Entrainment|Gastro Acid|Magic Room|Embargo")]),
    ("typechange", 3, "Changes a Pokémon's type",
     "A type override on the Pokémon used by the damage and immunity code.",
     [("name", "Soak|Conversion|Conversion 2|Camouflage|Reflect Type|Trick Or Treat|Forests Curse")]),
    ("nextmove", 3, "Affects the user's or target's next move",
     "A one-turn flag that the next roll reads: guaranteed hit, no evasion, double power next turn.",
     [("name", "Mind Reader|Lock On|Telekinesis|Foresight|Odor Sleuth|Miracle Eye|Charge|Mist|Focus Energy|Laser Focus")]),
    ("history", 4, "Depends on what happened earlier this turn or battle",
     "A per-battle ledger of who moved, who was hit and for how much (and each Pokémon's last move and turns on the field). That one piece would unlock Counter, Mirror Coat, Revenge, Payback, Assurance, Fake Out and about 25 more.",
     [("name", "Counter|Mirror Coat|Metal Burst|Bide|Revenge|Avalanche|Assurance|Payback|Stomping Tantrum|Retaliate|Rollout|Ice Ball|Fury Cutter|Echoed Voice|Round|First Impression|Pursuit|Sucker Punch|Fake Out|Focus Punch|Shell Trap|Rage|Destiny Bond|Grudge")]),
    ("weather", 4, "Weather",
     "A battle-wide weather with a 5-turn timer, read by the damage formula (rain, sun), by end-of-turn damage (sandstorm, hail), and by the weather heals and Weather Ball.",
     [("name", "Rain Dance|Sunny Day|Sandstorm|Hail|Aurora Veil")]),
    ("terrain", 4, "Terrain",
     "A battle-wide terrain with a timer: it strengthens a type, heals, blocks status or priority, and feeds Nature Power, Secret Power and Camouflage.",
     [("name", "Grassy Terrain|Electric Terrain|Misty Terrain|Psychic Terrain|Genesis Supernova|Splintered Stormshards")]),
    ("side", 4, "Screens, hazards and other one-side conditions",
     "State for each side (Reflect, Light Screen, Safeguard, Tailwind, Mist, Lucky Chant, Spikes, Stealth Rock, Toxic Spikes, Sticky Web, the Pledge combinations) read when damage is dealt or when a Pokémon switches in.",
     [("name", "Reflect|Light Screen|Safeguard|Tailwind|Lucky Chant|Spikes|Stealth Rock|Toxic Spikes|Sticky Web|Water Pledge|Fire Pledge|Grass Pledge|Brick Break|Psychic Fangs|Rapid Spin|Dynamax Cannon|Snipe Shot|Fairy Lock")]),
    ("room", 4, "Rooms and other whole-field rules",
     "A battle-wide flag that bends the rules for everyone: turn order (Trick Room), stats (Wonder Room), items (Magic Room), flying (Gravity), move types (Ion Deluge, Electrify, Mud Sport, Water Sport).",
     [("name", "Trick Room|Gravity|Wonder Room|Magic Room|Mud Sport|Water Sport|Ion Deluge|Electrify|Lets Snuggle Forever")]),
    ("switch", 4, "Forces or makes a switch",
     "The trainer switch flow (battleview switchTo, fullturn's Out toggle) called from the move, choosing a replacement, with Baton Pass carrying stages along and Healing Wish healing the newcomer. In a wild battle 'ends the fight'.",
     [("name", "Whirlwind|Roar|Teleport|Circle Throw|Dragon Tail|U Turn|Volt Switch|Baton Pass|Parting Shot|Ally Switch")]),
    ("copy", 5, "Copies, borrows or randomises moves",
     "Needs the move history (above) and a way to run a different move in this move's place: Metronome, Mirror Move, Copycat, Me First, Assist, Sleep Talk, Mimic, Sketch, Transform, Nature Power.",
     [("name", "Metronome|Mirror Move|Copycat|Me First|Assist|Sleep Talk|Mimic|Sketch|Transform")]),
    ("order", 5, "Changes who acts when",
     "Edit the turn order for this turn only: After You and Quash move a Pokémon in the queue; Round and Echoed Voice need to know who already moved.",
     [("name", "After You|Quash")]),
    ("allies", 4, "Needs allies (double battles)",
     "Targeting that understands friendly Pokémon next to the user: redirecting (Follow Me, Rage Powder, Spotlight), helping, splash damage and combination moves.",
     [("name", "Helping Hand|Follow Me|Rage Powder|Spotlight|Flame Burst|Fusion Flare|Fusion Bolt|Clangorous Soulblaze")]),
]


def split(spec):
    return set(spec.split("|")) if spec else set()


def load():
    out = subprocess.run(["node", "--input-type=module", "-e", NODE], capture_output=True, text=True, encoding="utf-8", env={**os.environ, "APP_ROOT": str(ROOT)})
    if out.returncode:
        sys.exit(out.stderr)
    data = json.loads(out.stdout)
    special = json.loads((ROOT / "data" / "special_moves.json").read_text(encoding="utf-8")).get("moves", {})
    return data, special


def classify(data, special):
    direct = {n for n, r in special.items() if r.get("kind") not in (None, "tier", "dm")}
    sorted_ = {c[0]: [] for c in CATEGORIES}
    unsorted = []
    for row in data["rows"]:
        name, text = row["name"], row["text"]
        placed = None
        if name in direct:
            placed = "already"
        else:
            for cid, _tier, _title, _how, rules in CATEGORIES:
                for kind, pat in rules:
                    if (kind == "name" and name in split(pat)) or (kind == "text" and re.search(pat, text, re.I)):
                        placed = cid
                        break
                if placed:
                    break
        (sorted_[placed].append(row) if placed else unsorted.append(row))
    return sorted_, unsorted


def render(data, sorted_, unsorted):
    rows = data["rows"]
    only = [r for r in rows if not r["partly"]]
    lines = ["# Which moves the DM still decides, and how hard each group would be to automate", "",
             "Generated by `python tools/categorize_moves.py --write` from the app's own effect reader, so it follows the code. "
             f"Of {data['total']} moves, **{len(only)}** have an effect the app does not apply at all and **{len(rows) - len(only)}** apply part of it and leave "
             "the rest to the DM; together the **" + str(len(rows)) + "** below. Moves that are only a name (no description) are not on the site any more and are not counted.", "",
             "## How the tiers work", "",
             "| Tier | Meaning |", "|---|---|",
             "| 1 | Nothing to build: the move already works, or does nothing |",
             "| 2 | Easy: one move at a time, using data the app already has (HP, status, stat stages, items) |",
             "| 3 | Medium: needs a small per-Pokémon battle state or a new step (charging, recharging, an end-of-turn step, restrictions, flags) |",
             "| 4 | Hard: needs state for a whole side or the whole field, or a battle history ledger, or the switch flow |",
             "| 5 | Different engine: copying other moves, random moves, changing turn order |", "",
             "Confusion, and Thrash/Outrage/Petal Dance, now work this way (a counter on the Pokémon and a check before it acts), so tier 3 groups that need "
             "'skip this Pokémon's action' (recharge, charge, sleep, freeze, full paralysis, flinch) can reuse the same pre-move check.", "",
             "## Summary", "", "| Group | Tier | Moves |", "|---|---|---|"]
    for cid, tier, title, how, _ in sorted(CATEGORIES, key=lambda c: (c[1], c[0])):
        n = len(sorted_[cid])
        if n:
            lines.append(f"| {title} | {tier} | {n} |")
    if unsorted:
        lines.append(f"| Unsorted | ? | {len(unsorted)} |")
    by_tier = {}
    for cid, tier, *_ in CATEGORIES:
        by_tier[tier] = by_tier.get(tier, 0) + len(sorted_[cid])
    lines += ["", "By tier: " + ", ".join(f"tier {t}: **{n}**" for t, n in sorted(by_tier.items())) + (f", unsorted: **{len(unsorted)}**" if unsorted else "") + ".", "",
              "## Suggested order", "",
              "1. **Tier 1 and 2 first** (about " + str(sum(n for t, n in by_tier.items() if t <= 2)) + " moves): deleting redundant notes, multi-hit, critical hits, never-miss, HP floor and cost, one-off healing, stat-stage tricks, variable power and damage tweaks. No new infrastructure.",
              "2. **Three pieces of infrastructure unlock most of tier 3 and 4:** (a) the pre-move check that confusion now uses, extended to charging, recharging, sleep, freeze and full paralysis; (b) an end-of-turn step that ticks timers and residual damage (trapping, Leech Seed, Perish Song, Wish, weather damage later); (c) a battle ledger of who moved and who was hit this turn.",
              "3. **Field state last** (weather, terrain, screens and hazards, rooms): the most moves per feature, but each touches the damage formula, the switch flow and the UI.", "",
              "## The groups", ""]
    for cid, tier, title, how, _ in sorted(CATEGORIES, key=lambda c: (c[1], c[0])):
        moves = sorted_[cid]
        if not moves:
            continue
        lines += [f"### {title} (tier {tier}, {len(moves)})", "", f"**What automating it takes:** {how}", ""]
        for r in sorted(moves, key=lambda r: r["name"]):
            cat = f"{r['category']}{', power ' + str(r['power']) if r['power'] else ''}"
            lines.append(f"- **{r['name']}** ({cat}){' (part is automated)' if r['partly'] else ''}: {r['text']}")
        lines.append("")
    if unsorted:
        lines += ["### Unsorted", "", "Moves no rule matched: sort them by adding the name to a group in `tools/categorize_moves.py`.", ""]
        for r in sorted(unsorted, key=lambda r: r["name"]):
            lines.append(f"- **{r['name']}** ({r['category']}): {r['text']}")
        lines.append("")
    return "\n".join(lines)


def main():
    data, special = load()
    sorted_, unsorted = classify(data, special)
    text = render(data, sorted_, unsorted)
    if "--write" in sys.argv:
        (ROOT / "docs" / "move-automation.md").write_text(text, encoding="utf-8")
        print("wrote docs/move-automation.md")
    print(f"{len(data['rows'])} moves: " + ", ".join(f"{cid} {len(v)}" for cid, v in sorted_.items() if v) + f", unsorted {len(unsorted)}")
    for r in unsorted:
        print("  unsorted:", r["name"], "::", r["text"][:100])


if __name__ == "__main__":
    main()
