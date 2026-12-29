// The CV on the porch table. The page shows this text, and `npm run cv` makes the PDF and the sheet of paper in the scene from it, so
// the three can't drift apart. Focus (Mason, 23 Dec 2026): game design, software design and AI development, led by FluxDev D&D and Quire.
export type Entry = { title: string; when: string; lines: string[] };
export const CV = {
  name: "Mason Allen",
  role: "Game design, software design and AI development | Onsite and remote - relocation possible",
  contact: [["masona.2207@gmail.com", "mailto:masona.2207@gmail.com"], ["fluxdev.org/portfolio", "https://fluxdev.org/portfolio"], ["github.com/BigMace2207", "https://github.com/BigMace2207"],
    ["linkedin.com/in/mason-allen-75979b281", "https://www.linkedin.com/in/mason-allen-75979b281/"], ["Lancashire, UK", ""]] as [string, string][],
  profile: "Computer Games Programming graduate (BSc First-Class Honours, Edge Hill University, May 2026) who designs games and builds the software and AI tools around them. I have designed and built a card battler with 450 cards and its own computer opponent, and a live multiplayer tabletop companion that I run on my own server. I have worked to a real client's brief with feedback cycles. Open to junior roles and remote commissions.",
  skills: [["Game design", "Rules and systems, card and deck design, balancing by simulation, progression, tutorials, encounter and level design, UX for play"],
    ["Software design", "Full-stack architecture, rules engines kept apart from the interface, realtime multiplayer, session auth, automated tests, checked deploys and backups"],
    ["AI development", "Computer opponents with difficulty levels, desktop and web tools built around Claude, model routing, context and usage management, custom skills, hooks and agents"],
    ["Languages", "TypeScript, JavaScript, Python, Lua, Luau, C#, GDScript, C++, Java, GLSL, HTML, CSS"], ["Tools", "Godot 4, Unity, Unreal, LÖVE, Roblox Studio, Three.js, React, Blender, Aseprite, Figma, Git and GitHub"]] as [string, string][],
  highlights: [
    { title: "FluxDev D&D: live tabletop companion (solo build)", when: "2025 - present | fluxdev.org/dnd", lines: ["Designed the table's shared board: live cursors, notes, maps with fog of war, and encounters the Dungeon Master drags into play.", "Wrote a D&D 5e rules engine with no interface code in it, so it is covered by its own automated tests, and a Pokémon ruleset beside it.", "Built and run the whole stack: a no-dependency Python server, realtime sync, session-based authorisation, hourly backups, and phone, tablet and Windows versions."] },
    { title: "Quire: pixel-art card battler", when: "2026 | fluxdev.org/quire", lines: ["Designed three champions with 150 cards each, a deck budget, levels, specs and paths, 50 daily challenges and a branching campaign with lessons.", "Wrote the computer opponent: it scores every card against the state of the fight and plays at several difficulty levels.", "Built its online battles: level-based matchmaking, private matches by password, rematches, and a server that checks every move and lets dropped players rejoin.", "Balance comes from simulation: scripts play CPU against CPU for every pairing and report win rates by champion and difficulty."] },
  ] as Entry[],
  projects: [
    { title: "Fluxdev Nova and Second Brain: AI workspace", when: "2026", lines: ["A desktop app that runs Claude inside each project's folder, with permission prompts, automatic model choice, chat compaction and a usage ledger.", "A private knowledge base where AI summaries sit beside the originals, with search, upkeep scripts and an encrypted vault."] },
    { title: "fluxdev.org/portfolio: interactive 3D portfolio", when: "2026", lines: ["React 19, TypeScript and Three.js; a hut modelled in Blender with custom GLSL water, fog and materials; keyboard and touch controls."] },
    { title: "Wandering: procedural generation game (group project)", when: "2026", lines: ["Godot 4 and GDScript: noise-driven biomes, blended tiles, collisions and animated water; source on GitHub."] },
  ] as Entry[],
  experience: [
    { title: "Gener8 (industry client): 3D Artist, final-year project", when: "Dec 2025 - Jun 2026", lines: ["Built optimised Blender assets and UI elements for an XR training application, holding 60+ FPS targets.", "Worked to the client's brief through iterative feedback cycles and delivered production-ready assets for Unity."] },
    { title: "iKO Projects, The Green Room: Bartender", when: "Jul 2023 - present", lines: ["Fast-paced customer service with accurate cash handling; trained and supported new staff. Earlier roles in catering and activity-centre supervision (2021 - 2023)."] },
  ] as Entry[],
  education: [
    { title: "Edge Hill University: BSc (Hons) Computer Games Programming, First-Class Honours", when: "Sep 2023 - May 2026", lines: ["Game development and computer graphics, AI and software engineering, object-oriented programming, mathematics for games, UX and interactive systems. Team projects using Git."] },
    { title: "West Lancashire College", when: "2021 - 2023", lines: ["Microsoft Office Specialist: Word | Intro to Godot 4 Game Development | Godot 4 Mini Projects"] },
  ] as Entry[],
};
export const CV_PDF = "cv/Mason-Allen-CV.pdf";
