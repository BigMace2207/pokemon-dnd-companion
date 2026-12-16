// The portfolio's content. Regions ("countries") are the planet's categories; each project is a marker on its region.
// To add work: add a project to a region, or add a region (the planet lays regions out evenly around its equator and
// the shader draws one landmass per region). `img` is optional (a path under public/img, built to /assets/portfolio/img):
// without one, an artwork is generated from the project's id. `link` is optional. Everything here is public.
export type Project = {
  id: string; title: string; year: string; kicker: string; desc: string; tags: string[];
  link?: string; img?: string;
  /** unit vector on the planet, filled in below */
  at: [number, number, number];
};
export type Country = {
  id: string; name: string; blurb: string;
  /** accent colour, 0..1 rgb */
  color: [number, number, number];
  /** latitude of the landmass, radians */
  lat: number;
  /** the "Me" region also carries the music box */
  me?: boolean;
  /** the hero region: a panel with a pitch, links and screenshots shows while it is selected in orbit */
  hero?: boolean;
  /** one-line pitch for the hero panel */
  pitch?: string;
  projects: Project[];
  center: [number, number, number];
};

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

/** Where the hero's buttons go. */
export const HERO_LINKS = {
  play: "/",
  source: "https://github.com/BigMace2207/pokemon-dnd-companion",
};

type RawProject = Omit<Project, "at">;
type RawCountry = Omit<Country, "center" | "projects"> & { projects: RawProject[] };

const IMG = (name: string) => `/assets/portfolio/img/${name}`;

const RAW: RawCountry[] = [
  {
    id: "cosmos", name: "Cosmos", blurb: "My strongest build", color: [0.78, 0.85, 1.0], lat: 0.1, hero: true,
    pitch: "Cosmos D&D is a live tabletop companion for D&D 5e and Pokémon campaigns, built solo from the server to the interface and running at fluxdev.org.",
    projects: [
      { id: "hub", title: "The Hub", year: "2025–now", kicker: "Shared board for the whole table", img: IMG("cosmos-hub.jpg"),
        desc: "Every player lands on a shared whiteboard with notes, drawings and everyone's live cursor in their own colour. The DM drags encounters, maps and widgets onto it, players drag their team and bag items out, and pings point something out to the table.",
        tags: ["Realtime", "Vanilla JS", "Canvas", "UX"], link: HERO_LINKS.play },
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
    id: "me", name: "Me", blurb: "About Mason", color: [1.0, 0.55, 0.42], lat: 0.06, me: true,
    projects: [
      { id: "hello", title: "Hello, I'm Mason", year: "2026", kicker: "Computing (Games Programming)",
        desc: "I'm a Computer Games Programming graduate (BSc, First-Class Honours, Edge Hill) who takes remote coding commissions. My biggest project is Cosmos, a live tabletop companion I built solo from the server to the interface, with its own security, backups and automated tests. I've shipped a live Roblox game, and I've worked to client briefs with feedback cycles for Gener8. I work async, ask the questions that save rework, and tell you early if something will slip.",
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
    id: "web", name: "Web & Apps", blurb: "Full-stack tools", color: [0.36, 0.9, 1.0], lat: 0.18,
    projects: [
      { id: "portfolio", title: "This Portfolio", year: "2026", kicker: "React · Three.js",
        desc: "The planet you are flying around. A custom shader draws one landmass per category, springs carry the camera between orbit and surface, and the interface uses Amicro's open-source micro-interactions.",
        tags: ["React", "Three.js", "GLSL", "Motion"] },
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
    id: "roblox", name: "Roblox", blurb: "Live games", color: [1.0, 0.37, 0.82], lat: -0.22,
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
    id: "godot", name: "Godot", blurb: "Small games", color: [0.42, 1.0, 0.69], lat: 0.12,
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
    id: "love", name: "LÖVE", blurb: "Pixel card battler", color: [0.86, 0.95, 0.45], lat: -0.05,
    projects: [
      { id: "quire", title: "Quire", year: "2026", kicker: "Free download for Windows", img: IMG("quire.jpg"),
        desc: "A pixel-art card battler told as a spellbook, where the book is the menu. Three champions each have a roster of 150 cards, and you bind twenty into a deck to fight a CPU opponent at several difficulty levels, with animated pixel effects for every theme. It has levels, specs and paths, a cauldron that brews new cards, shareable deck codes, match history and achievements, and it plays with mouse, keyboard or gamepad. Online play is still in progress.",
        tags: ["LÖVE", "Lua", "Pixel art", "Card game"], link: "/quire" },
    ],
  },
  {
    id: "unity", name: "Unity & XR", blurb: "3D & simulation", color: [0.61, 0.48, 1.0], lat: -0.15,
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
    id: "gfx", name: "Graphics & Art", blurb: "Rendering & pixels", color: [1.0, 0.78, 0.34], lat: 0.25,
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

export const N = RAW.length;
/** longitude between neighbouring regions */
export const STEP = (Math.PI * 2) / N;
/** how far from a region's centre its markers sit, radians */
const MARKER_RING = 0.15;

export const COUNTRIES: Country[] = RAW.map((c, i) => {
  const lon = i * STEP, lat = c.lat;
  const center: [number, number, number] = [Math.cos(lat) * Math.sin(lon), Math.sin(lat), Math.cos(lat) * Math.cos(lon)];
  const east = [Math.cos(lon), 0, -Math.sin(lon)];
  const north = [-Math.sin(lat) * Math.sin(lon), Math.cos(lat), -Math.sin(lat) * Math.cos(lon)];
  const n = c.projects.length;
  const projects = c.projects.map((p, k): Project => {
    const r = n === 1 ? 0 : Math.tan(MARKER_RING * (n > 4 ? 1.12 : 1));
    const a = (k / n) * Math.PI * 2 + 0.6 + i * 0.9;
    const v = [0, 1, 2].map((j) => center[j] + r * (Math.cos(a) * east[j] + Math.sin(a) * north[j]));
    const len = Math.hypot(v[0], v[1], v[2]);
    return { ...p, at: [v[0] / len, v[1] / len, v[2] / len] };
  });
  return { ...c, projects, center };
});

export const mod = (n: number, m: number) => ((n % m) + m) % m;
export const css = (c: [number, number, number], a = 1) =>
  `rgb(${Math.round(c[0] * 255)} ${Math.round(c[1] * 255)} ${Math.round(c[2] * 255)} / ${a})`;
