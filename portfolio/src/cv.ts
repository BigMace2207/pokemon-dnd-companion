// The CV on the porch table, word for word from "CV - Remote Coding Commissions" (December 2026). The page shows this text, and
// `npm run cv` makes the PDF and the sheet of paper in the scene from it, so the three can't drift apart.
export type Entry = { title: string; when: string; lines: string[] };
export const CV = {
  name: "Mason Allen",
  role: "Developer for hire: web apps, Roblox systems and game tools | Remote",
  contact: [["largemace@gmail.com", "mailto:largemace@gmail.com"], ["fluxdev.org/portfolio", "https://fluxdev.org/portfolio"], ["github.com/BigMace2207", "https://github.com/BigMace2207"],
    ["linkedin.com/in/mason-allen-75979b281", "https://www.linkedin.com/in/mason-allen-75979b281/"], ["Lancashire, UK", ""]] as [string, string][],
  profile: "Computer Games Programming graduate (BSc First-Class Honours, Edge Hill University, May 2026) taking remote coding commissions and junior developer roles. I build full-stack web apps, Roblox (Luau) systems and game tools, and I have shipped a live Roblox game and a self-hosted multiplayer web app that I built and run solo. I have worked to a real client's brief with feedback cycles. I give a clear scope, a fixed price and a delivery date up front, and I flag problems early.",
  skills: [["Languages", "TypeScript, JavaScript, Python, Luau, C#, GDScript, C++, Java, HTML, CSS"], ["Web", "React, Three.js (react-three-fiber), Tailwind, Vite, framer-motion, GLSL shaders, Node, Python servers, automated tests, session auth, content security policy"],
    ["Games", "Roblox Studio (Luau, data saving, monetisation, UI), Godot 4, Unity, Unreal; Blender, Aseprite for assets"], ["Tools", "Git and GitHub, Figma, VS Code"]] as [string, string][],
  projects: [
    { title: "Cosmos D&D: live tabletop companion (solo build)", when: "2025 - present | fluxdev.org", lines: ["Built the whole stack alone: a no-dependency Python server, a vanilla JS front end with a realtime shared board (live cursors, drag and drop), and a D&D 5e rules engine covered by automated tests.", "Security and operations: session-based authorisation, strict content security policy, static-file allowlist, sign-in by emailed code or Google, hourly backups with automatic recovery, checked deploys.", "Responsive phone and tablet layouts, installable web app, and a Windows app built from a single script."] },
    { title: "Mega Slime Factory: Roblox idle tycoon", when: "Live 7 Nov 2026", lines: ["Luau game with game passes, developer products, Premium Payouts, daily lucky wheel, rebirths and live content updates.", "Wrote a reusable UI kit and Lucky Wheel module (data saving, gifts, configurable prizes) that drops into other experiences."] },
    { title: "fluxdev.org/portfolio: interactive 3D portfolio", when: "2026", lines: ["React 19, TypeScript, Tailwind and Three.js with a custom GLSL planet shader; spring-driven camera, keyboard and touch controls, reduced-motion support."] },
    { title: "Wandering: 2D procedural generation game (group project)", when: "2026", lines: ["Godot 4 and GDScript: noise-driven biomes, blended tiles, collisions and animated water; source on GitHub."] },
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
