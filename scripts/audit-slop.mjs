import fs from "node:fs";
import path from "node:path";

const ROOT = process.cwd();
const SCAN_TARGETS = ["src", "packages", "worker/src", "README.md"];

const BANNED_EN = [
  "delve", "tapestry", "realm", "unlock", "elevate", "harness", "robust",
  "seamless", "cutting-edge", "pivotal", "foster", "underscore", "showcase",
  "leverage", "streamline", "empower", "journey", "navigate", "landscape",
  "next-gen", "ai-powered", "welcome back", "game-changer", "effortlessly",
];

const BANNED_ID = [
  "mulus", "terdepan", "komprehensif", "holistik", "era digital", "solusi",
  "memberdayakan", "menggali potensi", "merupakan", "selamat datang kembali",
];

const BANNED_COLORS = ["#6366f1", "#8b5cf6", "#7c3aed", "#0f172a"];
const BANNED_PLACEHOLDERS = ["TODO:", "FIXME:", "lorem ipsum"];
const BANNED_UI_CLASSES = ["transition-all", "backdrop-blur", "font-extrabold", "font-black"];

const EMOJI_RE = /[\p{Extended_Pictographic}]/u;

function collectFiles(targetPath) {
  const full = path.join(ROOT, targetPath);
  if (!fs.existsSync(full)) return [];
  const stat = fs.statSync(full);
  if (stat.isFile()) return [full];
  const out = [];
  for (const entry of fs.readdirSync(full, { withFileTypes: true })) {
    if (entry.name === "node_modules" || entry.name === ".next" || entry.name === ".data") continue;
    const child = path.join(full, entry.name);
    if (entry.isDirectory()) out.push(...collectFiles(path.relative(ROOT, child)));
    else if (/\.(ts|tsx|js|mjs|css|md|json|svg)$/i.test(entry.name)) out.push(child);
  }
  return out;
}

const files = SCAN_TARGETS.flatMap(collectFiles);
const errors = [];

for (const file of files) {
  const rel = path.relative(ROOT, file);
  const content = fs.readFileSync(file, "utf8");
  const lower = content.toLowerCase();

  if (EMOJI_RE.test(content)) {
    errors.push(`${rel}: contains emoji character`);
  }
  for (const color of BANNED_COLORS) {
    if (lower.includes(color)) errors.push(`${rel}: contains banned color ${color}`);
  }
  for (const ph of BANNED_PLACEHOLDERS) {
    if (lower.includes(ph.toLowerCase())) errors.push(`${rel}: contains placeholder ${ph}`);
  }

  // UI class hygiene rules enforced across TSX components
  if (/\.tsx$/i.test(file)) {
    for (const cls of BANNED_UI_CLASSES) {
      if (content.includes(cls)) {
        errors.push(`${rel}: contains disallowed class "${cls}"`);
      }
    }
  }

  // Copy buzzwords checked inside UI/README/i18n files
  if (/\.(tsx|md)$/i.test(file) || rel.includes("dictionaries.ts")) {
    for (const word of [...BANNED_EN, ...BANNED_ID]) {
      const re = new RegExp(`\\b${word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "i");
      if (re.test(content)) {
        errors.push(`${rel}: contains banned copy word "${word}"`);
      }
    }
  }
}

if (errors.length) {
  console.error("Anti-slop audit failed:");
  for (const err of errors) console.error("  - " + err);
  process.exit(1);
}

console.log(`Anti-slop audit passed across ${files.length} files (0 errors).`);
