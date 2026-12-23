// src/cv.ts -> public/cv/Mason-Allen-CV.pdf and cv/sheet.png (the paper in the scene). Uses the installed Chrome, hidden.
//   npm run cv      (then: python models/cv_texture.py turns sheet.png into public/scene/cv.webp)
import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { CV } from "../src/cv.ts";
const here = dirname(fileURLToPath(import.meta.url)), esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;");
const entry = (e) => `<h3><span>${esc(e.title)}</span><i>${esc(e.when)}</i></h3><ul>${e.lines.map((l) => `<li>${esc(l)}</li>`).join("")}</ul>`;
const html = `<!doctype html><html lang="en"><meta charset="utf-8"><title>Mason Allen CV</title><style>@page{size:A4;margin:0}*{box-sizing:border-box}body{margin:0;width:210mm;height:296.5mm;padding:10mm 13mm;font:8.6pt/1.32 "Segoe UI",Arial,sans-serif;color:#22282b;background:#fff}
h1{font-size:23pt;line-height:1.1;margin:0}.r{margin:1mm 0;color:#38565a;font-weight:600;font-size:10.5pt}.c{margin:0 0 2.4mm;font-size:8.2pt}a{color:#1c5f73;text-decoration:none}h2{font-size:10.5pt;margin:2.8mm 0 1.2mm;padding-bottom:.8mm;border-bottom:.4mm solid #38565a;color:#24464b}
h3{display:flex;justify-content:space-between;gap:6mm;font-size:9.2pt;margin:1.5mm 0 .3mm}h3 i{font-weight:400;font-style:normal;color:#5a686d;white-space:nowrap}p{margin:0 0 1mm}ul{margin:0;padding-left:4.4mm}li{margin:0 0 .5mm}</style>
<h1>${CV.name}</h1><p class="r">${esc(CV.role)}</p><p class="c">${CV.contact.map(([t, h]) => (h ? `<a href="${h}">${esc(t)}</a>` : esc(t))).join(" &nbsp;|&nbsp;")}</p>
<h2>Profile</h2><p>${esc(CV.profile)}</p><h2>Technical skills</h2>${CV.skills.map(([a, b]) => `<p><b>${a}:</b> ${esc(b)}</p>`).join("")}<h2>Highlighted projects</h2>${CV.highlights.map(entry).join("")}<h2>Other projects</h2>${CV.projects.map(entry).join("")}<h2>Experience</h2>${CV.experience.map(entry).join("")}<h2>Education and certifications</h2>${CV.education.map(entry).join("")}</html>`;
const tmp = mkdtempSync(join(tmpdir(), "cv-")), page = join(tmp, "cv.html"); writeFileSync(page, html);
const chrome = process.env.CHROME || "C:/Program Files/Google/Chrome/Application/chrome.exe", run = (...a) => execFileSync(chrome, ["--headless=new", "--disable-gpu", "--no-first-run", `--user-data-dir=${join(tmp, "p")}`, ...a, pathToFileURL(page).href], { stdio: "pipe", timeout: 40000 });
run("--no-pdf-header-footer", `--print-to-pdf=${resolve(here, "../public/cv/Mason-Allen-CV.pdf")}`);
run("--hide-scrollbars", "--window-size=794,1123", "--force-device-scale-factor=1.4", `--screenshot=${join(here, "sheet.png")}`);
try { rmSync(tmp, { recursive: true, force: true }); } catch { /* Chrome can hold the folder a moment longer; it is in temp */ }
