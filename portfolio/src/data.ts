// The portfolio's content. Each project is a channel on the television (scene/tvmenu.ts) and an entry in the plain list (Panels.tsx).
// To add work: add a project to a group. `img` is optional (a path under public/img); without one the channel shows its logo large. Give it a logo in logos.ts.
// `link` is optional and becomes the channel's Start button. ORDER below picks what comes first. Everything here is public.
export type Project = { id: string; title: string; year: string; kicker: string; desc: string; tags: string[]; link?: string; img?: string };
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

const IMG = (name: string) => `/assets/portfolio/img/${name}`;

const GROUPS: Group[] = [
  {
    id: "cosmos", name: "Cosmos", blurb: "My strongest build",
    projects: [
      { id: "hub", title: "The Hub", year: "2025–now", kicker: "Shared board for the whole table", img: IMG("cosmos-hub.jpg"),
        desc: "Every player lands on a shared whiteboard with notes, drawings and everyone's live cursor in their own colour. The DM drags encounters, maps and widgets onto it, players drag their team and bag items out, and pings point something out to the table.",
        tags: ["Realtime", "Vanilla JS", "Canvas", "UX"], link: DND },
      { id: "dnd5e", title: "Cosmos Dungeons (D&D 5e)", year: "2026", kicker: "Rules engine with tests", img: IMG("cosmos-dnd5e.jpg"),
        desc: "A full 5e system built on the SRD data: character sheets and builder, dice, encounters, generators, a dungeon tool and an e-reader library. The rules engine has no DOM code, so it is covered by its own automated tests.",
        tags: ["Rules engine", "Node tests", "SRD data"] },
      { id: "pokemon", title: "Cosmos Pokémon", year: "2025–now", kicker: "Pokédex, trainers and battles", img: IMG("cosmos-pokemon.jpg"),
        desc: "The original half of the app: a Pokédex and move dex, trainer sheets, teams and bags, and battles with a d20 damage multiplier, move effects, fainting and fleeing, level-up prompts and shops, all driven by the DM's turn controls.",
        tags: ["Battles", "Game rules", "Data"] },
      { id: "devices", title: "Phone, tablet and Windows app", year: "2026", kicker: "One app, every screen",
        desc: "A separate phone layout built for touch, a full layout for iPads, Add to Home Screen support on iPhone and iPad, and a Windows app that is built and published from a single script.",
        tags: ["Responsive", "PWA", "Windows app"] },
      { id: "server", title: "Server and security", year: "2026", kicker: "Python standard library only",
        desc: "A no-dependency Python server with session-based authorisation, a strict content security policy, an allowlist for static files, sign-in by emailed code or Google, hourly backups and automatic recovery. Deploys are backed up and checked against the live save file.",
        tags: ["Python", "Security", "Self-hosted", "Backups"] },
      { id: "planner", title: "Campaign planner and maps", year: "2026", kicker: "Prep tools for the DM",
        desc: "A shared planner for notes and checklists, a map editor with importing, places and fog of war, and a minimap on the hub that shows only what the DM has revealed.",
        tags: ["Maps", "Fog of war", "Planning"] },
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
    id: "web", name: "Web & Apps", blurb: "Full-stack tools",
    projects: [
      { id: "portfolio", title: "This Portfolio", year: "2026", kicker: "Blender · Three.js",
        desc: "The swamp you are standing in. Every board, prop and plant is modelled by script in Blender, with lamplight and ambient occlusion baked in Cycles. The browser adds the water's reflections, volumetric fog, soft moonlight and this television, which is drawn live and works like the rest of the page.",
        tags: ["Blender", "Three.js", "GLSL", "TypeScript"] },
      { id: "brain", title: "Second Brain", year: "2026", kicker: "Personal knowledge base",
        desc: "A private library of articles, videos, PDFs and notes stored as an original plus an AI summary, with a search command, weekly upkeep scripts and an encrypted vault for secrets.",
        tags: ["Python", "Markdown", "Git", "Encryption"] },
      { id: "fluxdev", title: "Fluxdev", year: "2026", kicker: "fluxdev.org, the home of everything here",
        desc: "The site that holds my work: a front door that lists the projects, the Quire download page, Cosmos D&D and this portfolio, all served by one Python server I run on my own VM behind HTTPS. It has hourly backups and a one-command deploy that backs up, runs the tests on the server, installs and checks the result.",
        tags: ["Python", "Self-hosted", "Deploys", "Backups"], link: "/" },
      { id: "nova", title: "Fluxdev Nova", year: "2026", kicker: "A personal workspace homepage",
        desc: "A local homepage for my projects. Each project gets its own environment with notes, links, files, commands and widgets, a graph of my notes sits beside them, a wheel across the top switches environments, and a prompt bar sends work to Claude from the project's own folder. Built with a small Python server and vanilla JavaScript: no installs, no build step.",
        tags: ["Python", "Vanilla JS", "Canvas", "Tooling"] },
    ],
  },
  {
    id: "roblox", name: "Roblox", blurb: "Live games",
    projects: [
      { id: "slime", title: "Mega Slime Factory", year: "2026", kicker: "Live on Roblox · 7 Nov 2026", img: IMG("slime.jpg"),
        desc: "An idle tycoon where you build slime machines, watch the slime ride the conveyor into your tank and collect the cash. Launched on 7 November 2026 with game passes, developer products and Premium Payouts, plus a daily lucky wheel, playtime gifts, rebirths, a rare rainbow slime and a night-time slime-hunting update with a boss.",
        tags: ["Luau", "Monetisation", "Live ops", "UI"] },
      { id: "uikit", title: "UI Kit & Lucky Wheel", year: "2026", kicker: "Reusable Roblox modules",
        desc: "The interface kit and spin-the-wheel module built for Mega Slime Factory, written to drop into any other experience: data saving, gifts and a configurable prize wheel.",
        tags: ["Luau", "UI", "Modules"] },
    ],
  },
  {
    id: "godot", name: "Godot", blurb: "Small games",
    projects: [
      { id: "wandering", title: "Wandering", year: "2026", kicker: "2D procedural generation · Godot 4", img: IMG("wandering.jpg"),
        desc: "A 2D game whose world is built by a procedural generation algorithm: landscape and biomes, blended tiles, collisions and animated water, with hand-drawn Aseprite pixel art. A group project made to showcase an emerging technology, kept on GitHub.",
        tags: ["Godot 4", "GDScript", "Procedural generation", "Aseprite"], link: "https://github.com/BigMace2207/Wandering" },
      { id: "chat", title: "Chat Tycoon", year: "2026", kicker: "Messaging tycoon",
        desc: "A management game about running a messaging service, with about twenty GDScript files driving its economy and interface.",
        tags: ["Godot 4", "GDScript", "Systems"] },
      { id: "pong", title: "Pong", year: "2026", kicker: "Classic, rebuilt",
        desc: "A clean rebuild of Pong in Godot, used to practise scenes, signals and game feel.",
        tags: ["Godot 4", "GDScript"], link: "https://github.com/BigMace2207/pong" },
    ],
  },
  {
    id: "love", name: "LÖVE", blurb: "Pixel card battler",
    projects: [
      { id: "quire", title: "Quire", year: "2026", kicker: "Free download for Windows", img: IMG("quire.jpg"),
        desc: "A pixel-art card battler told as a spellbook, where the book is the menu. Three champions each have a roster of 150 cards, and you bind twenty into a deck to fight a CPU opponent at several difficulty levels, with animated pixel effects for every theme. It has levels, specs and paths, a cauldron that brews new cards, shareable deck codes, match history and achievements, and it plays with mouse, keyboard or gamepad. Online play is still in progress.",
        tags: ["LÖVE", "Lua", "Pixel art", "Card game"], link: "/quire" },
    ],
  },
  {
    id: "unity", name: "Unity & XR", blurb: "3D & simulation",
    projects: [
      { id: "xr", title: "Medical Assets", year: "2025–26", kicker: "Final-year project · Gener8", img: IMG("medical.jpg"),
        desc: "A library of 3D medical assets for an extended-reality training simulation, created in Blender and optimised for export to Unity. Built to hold 60+ FPS with low polygon counts, using normal maps and human-centred design.",
        tags: ["Blender", "Unity", "XR", "Optimisation"] },
      { id: "fry", title: "Fry Me to the Moon", year: "2025", kicker: "Group game · Professional Practice II",
        desc: "A team game proposal and working artefact demo built in Unity with TrenchBroom-authored levels, presented as a pitch and a playable slice.",
        tags: ["Unity", "TrenchBroom", "Teamwork"] },
      { id: "quake", title: "Quake-style Prototype", year: "2025", kicker: "Tremble / QuakeLike",
        desc: "Fast first-person movement and combat experiments in Unity, importing Quake-style maps made in TrenchBroom.",
        tags: ["Unity", "C#", "Level design"] },
      { id: "chars", title: "Characters & Scene", year: "2026", kicker: "Digital Design & Production",
        desc: "Modelled and animated characters in Blender, composed into a lit Unity scene with sound effects.",
        tags: ["Blender", "Unity", "Animation"] },
    ],
  },
  {
    id: "gfx", name: "Graphics & Art", blurb: "Rendering & pixels",
    projects: [
      { id: "donuts", title: "Donuts", year: "2024", kicker: "Blender", img: IMG("donuts.jpg"),
        desc: "A high-fidelity scene featuring doughnuts, modelled, shaded and lit in Blender and rendered as an animation.",
        tags: ["Blender", "Shading", "Lighting", "Rendering"] },
      { id: "kitchen", title: "Cute Kitchen", year: "2026", kicker: "Recently completed",
        desc: "Render concept art for a Minecraft mod I attempted to develop, featuring pastel colours and smooth edges.",
        tags: ["Blender", "Concept art", "Minecraft"] },
      { id: "canal", title: "Canal Town", year: "2026", kicker: "Recently started",
        desc: "A small work-in-progress town featuring a canal, dense dystopian geometry and a vertical design philosophy, based on my experiences in China.",
        tags: ["Blender", "Environment art", "WIP"] },
      { id: "opengl", title: "PyGame & PyOpenGL", year: "2025", kicker: "Computer Graphics portfolio",
        desc: "A series of Python graphics programs written for a computer graphics module, from 2D PyGame experiments to PyOpenGL scenes with transforms and lighting.",
        tags: ["Python", "OpenGL", "Maths"] },
      { id: "unreal", title: "Unreal Practice Tasks", year: "2024", kicker: "C++ and Blueprints",
        desc: "A set of Unreal Engine exercises: a character controller, a game UI and a dice game feature written in C++.",
        tags: ["Unreal", "C++", "UI"] },
      { id: "blender", title: "Blender Library", year: "2023–now", kicker: "47 models and counting",
        desc: "A growing folder of Blender models, levels and props made for games, exported to Unity and Godot, with Aseprite pixel art alongside.",
        tags: ["Blender", "Aseprite", "Assets"] },
    ],
  },
];

export const ABOUT = GROUPS.find((g) => g.id === "me")!;
export const WORK = GROUPS.filter((g) => g.id !== "me");

/** the television's channels: these first, then everything else in the order above */
const ORDER = ["hub", "quire", "dnd5e", "pokemon", "nova", "brain", "fluxdev", "wandering", "xr", "donuts", "canal", "portfolio", "chat", "planner", "server", "devices", "slime"];
const rank = (p: Project) => { const i = ORDER.indexOf(p.id); return i < 0 ? ORDER.length : i; };
export const CHANNELS: Project[] = WORK.flatMap((g) => g.projects).sort((a, b) => rank(a) - rank(b));
export const PROJECTS: Record<string, Project> = Object.fromEntries(CHANNELS.map((p) => [p.id, p]));
