// What's changed, newest first: shown from the title screen ("What's new", js/ui/intro.js). Add an entry at the top for
// each release (and bump `version` in both js/systems/*/index.js to match, so the Beta badges agree). Plain words about
// what someone at the table will notice; no file names.

export const CHANGELOG = [
  {
    version: "0.9.7", date: "1 December 2026", title: "Battles, shops and the bag",
    items: [
      "Damage is the Pokémon games' formula now, and the d20 you roll to hit decides how hard it lands: a 1 deals 10%, a 20 deals 200%. Move tiers are gone.",
      "Moves do what they say: Absorb drains, Double-Edge recoils, Recover heals, Swords Dance and Growl change stats, Thunder Wave paralyses, Ember can burn. Anything the app can't do itself, it tells the DM.",
      "When your Pokémon faints you choose who comes out next straight away, or ask the DM to let you flee.",
      "Levelling up heals a Pokémon by the max HP it gains, and a new move shows its details beside the four it knows. The DM can level up everyone who fought when a battle finishes.",
      "Starting an encounter has a quick setup that brings every trainer's whole team and every Pokémon in the encounter; adding or removing Pokémon keeps the turn where it was.",
      "The DM can put a shop on the hub; players buy, or haggle with one tap.",
      "Pick an icon for any item in your bag, and it shows on the item's card on the hub. The quick bag works properly on phones.",
      "Place players on a map by clicking where they go, a Back button on the campaign screen, and drop-down lists that stay solid on phones and tablets.",
    ],
  },
  {
    version: "0.9.6", date: "1 December 2026", title: "Better on phones",
    items: [
      "The start screen on a phone shows each side's logo beside its three most recent campaigns, with View all campaigns and New campaign.",
      "On the phone hub the buttons in the bottom right stand in one matching column, the side-tab arrow sits below your picture, and the online count steps aside.",
      "Medium graphics keeps panels and widgets nearly solid, so they're easier to read.",
      "Double-tapping no longer zooms the page.",
      "Clearer steps for adding Cosmos D&D to an iPhone's Home Screen.",
    ],
  },
  {
    version: "0.9.5", date: "1 December 2026", title: "On your Home Screen",
    items: [
      "On an iPad or iPhone, a tip on the title screen shows how to add Cosmos D&D to your Home Screen.",
      "Opened from the Home Screen it has its own launch screen, sits under the status bar like an app, and doesn't replay the title screen every time it reopens.",
    ],
  },
  {
    version: "0.9.4", date: "1 December 2026", title: "iPads and phones",
    items: [
      "iPads get the full layout, sized for fingers: bigger buttons, press-and-hold dragging and room around the screen's edges.",
      "Phones no longer show an empty band at the bottom of the screen, and the side tabs start folded so pages use the full width.",
      "This changelog, on the title screen.",
    ],
  },
  {
    version: "0.9.3", date: "28 November 2026", title: "Prop sets and motion",
    items: [
      "Props come in sets: Wilderness, Star chart, Dungeon, Town and Haunted, each drawn in its own style, beside the original icons.",
      "The side tabs slide in when unfolded, and their pages fade up as they open.",
      "My Team shows each Pokémon on one line with an HP bar; Expand opens its details, View in… finds it in the Pokédex or the Stat Calculator, and you can drag to reorder.",
      "The DM's Control Centre matches the Trainer and Team pages.",
    ],
  },
  {
    version: "0.9.2", date: "28 November 2026", title: "One tab at a time",
    items: [
      "Opening Cosmos D&D in a second tab pauses the first, so the two never overwrite each other.",
      "My Team and the Stat Calculator have the reference-book look.",
      "The side tabs can be folded away, and sit clear of the top bar.",
      "The hub's bars, drawers, rulebook and type chart share the new look; the rulebook's contents are numbered.",
    ],
  },
  {
    version: "0.9.1", date: "28 November 2026", title: "The Trainer Sheet",
    items: [
      "The Trainer Sheet reads like an encyclopedia entry: portrait, name, eight badges to click, then numbered sections.",
      "The side tabs are one rail of icons with plain labels.",
      "Shorter widget descriptions.",
      "Fit everything centres on your content, even with a page parked far away.",
    ],
  },
  {
    version: "0.9.0", date: "28 November 2026", title: "Cosmos D&D enters Beta",
    items: [
      "Two sides under one name: Cosmos Dungeons and Cosmos Pokémon.",
      "A campaign switcher, a session recap widget, alerts when it's your turn, and a DM preview of what any player sees.",
      "Tidy the board, move cards with the arrow keys, and save pages to reuse.",
    ],
  },
];

export const LATEST = CHANGELOG[0];
