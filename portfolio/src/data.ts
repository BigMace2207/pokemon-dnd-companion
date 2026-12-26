// The portfolio's content. Each project is a channel on the television (scene/tvmenu.ts) and an entry in the plain list (Panels.tsx).
// To add work: add a project to a group and its id to ORDER below. Pictures are the project's own screens and artwork, in public/img:
// `tile` (640 x 496) fills its channel on the television, `img` (1280 x 720) is the large one. `named` means the tile's art already says its name.
// `link` is optional and becomes the channel's Start button. `skills` is what the list can be filtered by. `clip` is a short silent film of it in
// public/clips, `story` means it has a case study in story.ts. Everything here is public.
export const SKILLS = ["Games", "Web", "AI", "3D"] as const;
export type Skill = (typeof SKILLS)[number];
export type Project = { id: string; title: string; year: string; kicker: string; desc: string; tags: string[]; skills?: Skill[]; link?: string; img?: string; tile?: string; named?: boolean; clip?: string; story?: boolean; spin?: boolean };
export type Group = { id: string; name: string; blurb: string; projects: Project[] };

/** FluxDev D&D: the game on the inside table. */
export const DND = "/dnd";

/** How to reach me. Leave `linkedin` empty to hide that button. */
export const CONTACT = {
  email: "masona.2207@gmail.com",
  github: "https://github.com/BigMace2207",
  linkedin: "https://www.linkedin.com/in/mason-allen-75979b281/",
  subject: "Commission enquiry",
  body: "Hi Mason,\n\nI found your portfolio and I'd like to talk about a project.\n\nWhat I need built:\nPlatform or stack (Roblox, web, Godot, Unity...):\nDeadline:\nBudget (roughly):\nLinks or examples:\n\nThanks,\n",
  /** what I take on, shown on the "Work with me" sheet (no prices: quotes are per job) */
  services: [
    "Roblox systems: UI, shops, data saving, spin wheels and monetisation",
    "Web apps and sites: React, TypeScript, Node, Python",
    "Game tools, prototypes and gameplay systems in Godot and Unity",
    "Blender assets, optimised for real-time use",
  ],
};

const IMG = (id: string, big = `${id}.webp`) => ({ tile: `/assets/portfolio/img/${id}-tile.webp`, img: `/assets/portfolio/img/${big}` });
const CLIP = (id: string) => `/assets/portfolio/clips/${id}.mp4`;

const GROUPS: Group[] = [
  {
    id: "fluxdev-dnd", name: "FluxDev D&D", blurb: "My strongest build",
    projects: [
      { id: "hub", title: "FluxDev D&D", year: "2025–now", kicker: "Live tabletop companion, built solo", ...IMG("hub"), named: true,
        desc: "A live web app for running tabletop campaigns, titled Cosmos D&D inside the app. Everyone shares a board with notes, drawings and live cursors, while the DM runs encounters, maps with fog of war and a campaign planner. It has its own phone, tablet and Windows versions, on a Python server with no dependencies, session-based security, hourly backups and tested deploys.",
        tags: ["Realtime", "Vanilla JS", "Python", "Security"], skills: ["Web", "Games"], clip: CLIP("hub"), story: true, link: DND },
      { id: "dnd5e", title: "Cosmos Dungeons", year: "2026", kicker: "D&D 5e rules engine with tests", ...IMG("dnd5e"), named: true,
        desc: "The D&D 5e side of FluxDev D&D, built on the SRD data: character sheets and builder, dice, encounters, generators, a dungeon tool and an e-reader library. The rules engine has no DOM code, so it is covered by its own automated tests.",
        tags: ["Rules engine", "Node tests", "SRD data"], skills: ["Web", "Games"], clip: CLIP("dnd5e") },
      { id: "pokemon", title: "Cosmos Pokémon", year: "2025–now", kicker: "Pokédex, trainers and battles", ...IMG("pokemon"), named: true,
        desc: "The original half of FluxDev D&D: a Pokédex and move dex, trainer sheets, teams and bags, and battles with a d20 damage multiplier, move effects, fainting and fleeing, level-up prompts and shops, all driven by the DM's turn controls.",
        tags: ["Battles", "Game rules", "Data"], skills: ["Web", "Games"], clip: CLIP("pokemon") },
    ],
  },
  {
    id: "me", name: "Me", blurb: "About Mason",
    projects: [
      { id: "hello", title: "Hello, I'm Mason", year: "2026", kicker: "Computing (Games Programming)",
        desc: "I'm a Computer Games Programming graduate (BSc, First-Class Honours, Edge Hill) who takes remote coding commissions. My two main projects are FluxDev D&D, a live tabletop companion I built solo from the server to the interface, with its own security, backups and automated tests, and Quire, a card battler with its own computer opponent. I've worked to client briefs with feedback cycles for Gener8. I work async, ask the questions that save rework, and tell you early if something will slip.",
        tags: ["Remote", "Full-stack", "Roblox", "Client work"] },
      { id: "toolkit", title: "My toolkit", year: "2021–now", kicker: "Gener8 · Edge Hill University",
        desc: "Blender has been my passion since I started using it in 2021, in my first year of college. Unity was my first engine, but after its terms-of-service change I added Godot too, to keep my options open. I also work in Unreal, Aseprite for pixel art, and Luau for Roblox.",
        tags: ["Blender", "Unity", "Godot", "Unreal", "Aseprite", "Luau"] },
      { id: "heading", title: "Where I'm heading", year: "Next", kicker: "Availability, goals and what I do for fun",
        desc: "I'm taking on remote commissions and junior roles now: small fixed-price jobs, ongoing work, or a trial task. Long term I want to make a game that brings smiles, and a few tears, to people all over the world, and I know I'm not there yet, so I sharpen every tool by building things other people need. Outside work I read and play a lot of games, always wondering how they work behind the scenes.",
        tags: ["Goal", "Reading", "Games"] },
    ],
  },
  {
    id: "games", name: "Games", blurb: "Playable work",
    projects: [
      { id: "quire", title: "Quire", year: "2026", kicker: "Free download for Windows", ...IMG("quire"), named: true,
        desc: "A pixel-art card battler told as a spellbook, where the book is the menu. Three champions each have a roster of 150 cards, and you bind twenty into a deck to fight other players online or a CPU opponent at several difficulty levels, with animated pixel effects for every theme. It has levels, specs and paths, a cauldron that brews new cards, shareable deck codes, match history and achievements, and it plays with mouse, keyboard or gamepad.",
        tags: ["LÖVE", "Lua", "Pixel art", "Card game"], skills: ["Games", "AI"], clip: CLIP("quire"), story: true, link: "/quire" },
      { id: "wandering", title: "Wandering", year: "2026", kicker: "2D procedural generation in Godot 4", ...IMG("wandering", "wandering.jpg"), named: true,
        desc: "A 2D game whose world is built by a procedural generation algorithm: landscape and biomes, blended tiles, collisions and animated water, with hand-drawn Aseprite pixel art. A group project made to showcase an emerging technology, kept on GitHub.",
        tags: ["Godot 4", "GDScript", "Procedural generation", "Aseprite"], skills: ["Games"], link: "https://github.com/BigMace2207/Wandering" },
    ],
  },
  {
    id: "web", name: "Web & tools", blurb: "Full-stack",
    projects: [
      { id: "portfolio", title: "This Portfolio", year: "2026", kicker: "Blender and Three.js", ...IMG("portfolio"),
        desc: "The swamp you are standing in. Every board, prop and plant is modelled by script in Blender, with lamplight and ambient occlusion baked in Cycles. The browser adds the water's reflections, volumetric fog, soft moonlight and this television, which is drawn live and works like the rest of the page.",
        tags: ["Blender", "Three.js", "GLSL", "TypeScript"], skills: ["3D", "Web"] },
      { id: "brain", title: "Second Brain", year: "2026", kicker: "Personal knowledge base", ...IMG("brain"),
        desc: "A private library of articles, videos, PDFs and notes stored as an original plus an AI summary, with a search command, weekly upkeep scripts and an encrypted vault for secrets.",
        tags: ["Python", "Markdown", "Git", "Encryption"], skills: ["AI"] },
      { id: "fluxdev", title: "Fluxdev", year: "2026", kicker: "fluxdev.org, the home of everything here", ...IMG("fluxdev"), named: true,
        desc: "The site that holds my work: a front door that lists the projects, the Quire download page, FluxDev D&D and this portfolio, all served by one Python server I run on my own VM behind HTTPS. It has hourly backups and a one-command deploy that backs up, runs the tests on the server, installs and checks the result.",
        tags: ["Python", "Self-hosted", "Deploys", "Backups"], skills: ["Web"], link: "/" },
      { id: "nova", title: "Fluxdev Nova", year: "2026", kicker: "A personal workspace homepage", ...IMG("nova"), named: true,
        desc: "A local homepage for my projects. Each project gets its own environment with notes, links, files, commands and widgets, a graph of my notes sits beside them, a wheel across the top switches environments, and a prompt bar sends work to Claude from the project's own folder. Built with a small Python server and vanilla JavaScript: no installs, no build step.",
        tags: ["Python", "Vanilla JS", "Canvas", "Tooling"], skills: ["AI", "Web"] },
    ],
  },
  {
    id: "3d", name: "3D & XR", blurb: "Modelling",
    projects: [
      { id: "xr", title: "Medical Assets", year: "2025–26", kicker: "Final-year project for Gener8", ...IMG("xr"),
        desc: "A library of 3D medical assets for an extended-reality training simulation, created in Blender and optimised for export to Unity. Built to hold 60+ FPS with low polygon counts, using normal maps and human-centred design.",
        tags: ["Blender", "Unity", "XR", "Optimisation"], skills: ["3D"], spin: true },
    ],
  },
];

export const ABOUT = GROUPS.find((g) => g.id === "me")!;
export const WORK = GROUPS.filter((g) => g.id !== "me");

/** the television's channels, in this order */
const ORDER = ["hub", "quire", "nova", "dnd5e", "pokemon", "wandering", "xr", "brain", "portfolio", "fluxdev"];
export const CHANNELS: Project[] = WORK.flatMap((g) => g.projects).sort((a, b) => ORDER.indexOf(a.id) - ORDER.indexOf(b.id));
export const PROJECTS: Record<string, Project> = Object.fromEntries(CHANNELS.map((p) => [p.id, p]));

/** The three to show someone who is hiring: the two I lead with, and the work I did for a client. */
export const BEST = ["hub", "quire", "xr"].map((id) => PROJECTS[id]);

/** What clients and tutors have said, for the pinboard by the door. Real words only, with permission: { words, who, role }.
    While this is empty the pinboard and its label stay out of the hut. */
export type Quote = { words: string; who: string; role: string };
export const QUOTES: Quote[] = [];

/** The medical models that can be turned on their card: rendered pictures (models/spin.py), so the models themselves are never on the site. */
export const SPINS = [["bed", "Hospital bed"], ["stand", "Drip stand"], ["stethoscope", "Stethoscope"], ["pulse-oximeter", "Pulse oximeter"], ["forehead-thermometer", "Thermometer"], ["sink", "Sink"], ["full-bin", "Clinical bin"]] as const;
