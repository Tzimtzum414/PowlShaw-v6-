import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { converter, formatHex, wcagContrast } from "culori";
import sharp from "sharp";
import { buildPaperGrain, checkContrast } from "../../../tools/asset-pipeline/src/index.ts";

const toRgb = converter("rgb");
const toOklab = converter("oklab");

const EVENT_KEYS = ["shiqing", "tenghuang", "tuorong", "canglv", "jiangzi", "zheshi"];
const FACTION_PAIRS = [
  ["canglv_jiangzi", "canglv", "jiangzi"],
  ["jiangzi_tenghuang", "jiangzi", "tenghuang"],
];

function extractCssBlockVars(css, blockHeaderRegex) {
  const match = blockHeaderRegex.exec(css);
  if (!match) {
    throw new Error(`Missing CSS block matching ${blockHeaderRegex}`);
  }
  let depth = 0;
  let start = -1;
  let end = -1;
  for (let i = match.index; i < css.length; i += 1) {
    if (css[i] === "{") {
      if (depth === 0) start = i + 1;
      depth += 1;
    } else if (css[i] === "}") {
      depth -= 1;
      if (depth === 0) {
        end = i;
        break;
      }
    }
  }
  if (start < 0 || end < 0) {
    throw new Error(`Unclosed CSS block for ${blockHeaderRegex}`);
  }
  const body = css.slice(start, end);
  const vars = new Map();
  for (const [, key, rawVal] of body.matchAll(/(--[a-z0-9-]+)\s*:\s*([^;]+);/gi)) {
    vars.set(key.trim(), rawVal.trim());
  }
  return vars;
}

function mixOklabOnBackdrop(fgHex, percent, bgHex) {
  const fg = toOklab(fgHex);
  const bg = toOklab(bgHex);
  if (!fg || !bg) throw new Error(`Invalid OKLab color mix inputs: ${fgHex}, ${bgHex}`);
  const weight = percent / 100;
  const blended = {
    mode: "oklab",
    l: fg.l * weight + bg.l * (1 - weight),
    a: fg.a * weight + bg.a * (1 - weight),
    b: fg.b * weight + bg.b * (1 - weight),
  };
  return formatHex(toRgb(blended));
}

async function resolveGrainExtrema(webRoot) {
  const texturesDir = join(webRoot, "public", "textures");
  let bytes;
  try {
    const entries = await readdir(texturesDir);
    const avif = entries.find((f) => f.startsWith("washi-grain.") && f.endsWith(".avif"));
    if (avif) {
      bytes = await readFile(join(texturesDir, avif));
    }
  } catch {
    // Fallback to deterministic synthesis if public/textures has not been built yet.
  }
  if (!bytes) {
    const built = await buildPaperGrain("powlshaw-v5.10.1-washi");
    bytes = Buffer.from(built.bytes);
  }
  const raw = await sharp(bytes).toColourspace("b-w").raw().toBuffer();
  let darkest = 255;
  let brightest = 0;
  for (const pixel of raw) {
    if (pixel < darkest) darkest = pixel;
    if (pixel > brightest) brightest = pixel;
  }
  return { darkest: darkest / 255, brightest: brightest / 255, byteLength: bytes.byteLength };
}

export async function verifyTokensContrast() {
  const webRoot = fileURLToPath(new URL("..", import.meta.url));
  const tokensPath = join(webRoot, "src", "styles", "tokens.css");
  const css = await readFile(tokensPath, "utf8");

  // Redline #2: Forbid bare `@theme {` without `inline`
  if (/@theme(?!\s+inline)\b/.test(css)) {
    throw new Error("tokens.css violates Redline #2: bare `@theme` found without `inline`");
  }
  if (!/@theme\s+inline\s*\{/.test(css)) {
    throw new Error("tokens.css is missing `@theme inline { ... }`");
  }
  if (/\bInter\b/i.test(css.replace(/\/\*[\s\S]*?\*\//g, ""))) {
    throw new Error("tokens.css violates Redline #7: non-self-hosted Inter font referenced");
  }

  const dayVars = extractCssBlockVars(css, /:root\s*\{/);
  const nightVars = extractCssBlockVars(css, /:root\[data-theme="dark"\]\s*\{/);

  const getDay = (name) => {
    const value = dayVars.get(name);
    if (!value) throw new Error(`Missing Day token ${name} in :root`);
    return value;
  };
  const getNight = (name) => {
    const value = nightVars.get(name) ?? dayVars.get(name);
    if (!value) throw new Error(`Missing Night token ${name} in :root[data-theme="dark"]`);
    return value;
  };

  const dayBackdrops = [
    getDay("--bg-editorial"),
    getDay("--bg-washi-frame"),
    getDay("--bg-book-page"),
    getDay("--bg-subtle"),
  ];
  const nightBackdrops = [
    getNight("--bg-editorial"),
    getNight("--bg-washi-frame"),
    getNight("--bg-book-page"),
    getNight("--bg-subtle"),
  ];

  const grain = await resolveGrainExtrema(webRoot);
  if (grain.byteLength > 6 * 1024) {
    throw new Error(`Paper grain AVIF (${grain.byteLength}B) exceeds 6 KB budget`);
  }

  const issues = [];
  const assertMin = (label, actual, minimum) => {
    if (actual < minimum) {
      issues.push(`${label}: actual ${actual.toFixed(4)} < minimum ${minimum}`);
    }
  };

  // 1. Invoke `@powlshaw/asset-pipeline` checkContrast across Day & Night matrices (`02 §8`)
  for (const dayOpacity of [0.04, 0.06, 0.08]) {
    for (const bg of dayBackdrops) {
      for (const evKey of EVENT_KEYS) {
        for (const [pairId, fa, fb] of FACTION_PAIRS) {
          const report = checkContrast({
            washi: {
              frame: getDay("--bg-washi-frame"),
              page: getDay("--bg-book-page"),
              grainDarkest: grain.darkest,
              opacity: dayOpacity,
              blend: "multiply",
            },
            borderControl: { foreground: getDay("--border-control"), background: bg },
            eventAccentInk: { foreground: getDay(`--palette-${evKey}-ink`), background: bg },
            nightVermilion: {
              foreground: getNight("--accent-vermilion"),
              background: nightBackdrops[3],
            },
            factions: [getDay(`--palette-${fa}`), getDay(`--palette-${fb}`)],
            tracks: [getDay("--track-fantasy"), getDay("--track-scifi")],
          });
          if (!report.ok) {
            for (const v of report.violations) {
              issues.push(
                `[Day op=${dayOpacity} bg=${bg} ev=${evKey} pair=${pairId}] ${v.gate}: ${v.actual.toFixed(4)} < ${v.minimum}`,
              );
            }
          }
        }
      }
    }
  }

  for (const bg of nightBackdrops) {
    for (const evKey of EVENT_KEYS) {
      for (const [pairId, fa, fb] of FACTION_PAIRS) {
        const report = checkContrast({
          washi: {
            frame: getDay("--bg-washi-frame"),
            page: getDay("--bg-book-page"),
            grainDarkest: grain.darkest,
            opacity: 0.06,
            blend: "multiply",
          },
          borderControl: { foreground: getNight("--border-control"), background: bg },
          eventAccentInk: { foreground: getNight(`--palette-${evKey}-ink`), background: bg },
          nightVermilion: { foreground: getNight("--accent-vermilion"), background: bg },
          factions: [getNight(`--palette-${fa}`), getNight(`--palette-${fb}`)],
          tracks: [getNight("--track-fantasy"), getNight("--track-scifi")],
        });
        if (!report.ok) {
          for (const v of report.violations) {
            issues.push(
              `[Night bg=${bg} ev=${evKey} pair=${pairId}] ${v.gate}: ${v.actual.toFixed(4)} < ${v.minimum}`,
            );
          }
        }
      }
    }
  }

  // 2. Full 4-backdrop contrast floor audit for inks, tracks, event graphics, and derived states
  const checkFourBackdrops = (modeLabel, backdrops, getter, rules) => {
    for (const [token, minRatio] of rules) {
      const fg = getter(token);
      const minActual = Math.min(...backdrops.map((bg) => wcagContrast(fg, bg)));
      assertMin(`${modeLabel} ${token}`, minActual, minRatio);
    }
  };

  checkFourBackdrops("Day", dayBackdrops, getDay, [
    ["--ink-primary", 13.8],
    ["--ink-secondary", 8.9],
    ["--ink-muted", 5.5],
    ["--border-control", 3.13],
    ["--accent-vermilion", 4.65],
    ["--accent-vermilion-ink", 7.15],
    ["--accent-indigo", 7.7],
    ["--accent-indigo-ink", 9.8],
    ["--track-out-of-comp", 4.6],
    ["--track-special", 4.8],
    ...EVENT_KEYS.map((k) => [`--palette-${k}`, 4.25]),
    ...EVENT_KEYS.map((k) => [`--palette-${k}-ink`, 5.5]),
  ]);

  checkFourBackdrops("Night", nightBackdrops, getNight, [
    ["--ink-primary", 12.1],
    ["--ink-secondary", 8.15],
    ["--ink-muted", 5.0],
    ["--border-control", 3.4],
    ["--accent-vermilion", 5.2],
    ["--accent-vermilion-ink", 7.4],
    ["--accent-indigo", 5.7],
    ["--accent-indigo-ink", 8.5],
    ["--track-out-of-comp", 4.8],
    ["--track-special", 5.35],
    ...EVENT_KEYS.map((k) => [`--palette-${k}`, 5.7]),
    ...EVENT_KEYS.map((k) => [`--palette-${k}-ink`, 5.5]),
  ]);

  // Night base sheet separation (`#080705` vs `#1F1D18` = `1.20:1` rounded per `02 §R1.1`)
  const nightWashiRatio = Number(
    wcagContrast(getNight("--bg-washi-frame"), getNight("--bg-book-page")).toFixed(2),
  );
  assertMin("Night washi-frame <-> book-page (2dp)", nightWashiRatio, 1.2);

  // Derived states (`--sel-bg >= 9.20:1` rounded, `--hl-bg >= 8.04:1`)
  const daySelMin = Math.min(
    ...dayBackdrops.map((bg) =>
      wcagContrast(getDay("--ink-primary"), mixOklabOnBackdrop(getDay("--accent-indigo"), 18, bg)),
    ),
  );
  const nightSelMin = Math.min(
    ...nightBackdrops.map((bg) =>
      wcagContrast(
        getNight("--ink-primary"),
        mixOklabOnBackdrop(getNight("--accent-indigo"), 18, bg),
      ),
    ),
  );
  const dayHlMin = Math.min(
    ...dayBackdrops.map((bg) =>
      wcagContrast(getDay("--ink-primary"), mixOklabOnBackdrop("#8c6200", 22, bg)),
    ),
  );
  const nightHlMin = Math.min(
    ...nightBackdrops.map((bg) =>
      wcagContrast(getNight("--ink-primary"), mixOklabOnBackdrop("#ddb052", 22, bg)),
    ),
  );

  assertMin("Day ::selection contrast", Number(daySelMin.toFixed(2)), 10.2);
  assertMin("Night ::selection contrast", Number(nightSelMin.toFixed(2)), 9.2);
  assertMin("Day --hl-bg contrast", Number(dayHlMin.toFixed(2)), 10.53);
  assertMin("Night --hl-bg contrast", Number(nightHlMin.toFixed(2)), 8.04);

  if (issues.length > 0) {
    throw new Error(
      `Token contrast & dichromacy verification failed:\n  - ${issues.join("\n  - ")}`,
    );
  }

  return {
    dayBackdrops: dayBackdrops.length,
    nightBackdrops: nightBackdrops.length,
    eventPalettes: EVENT_KEYS.length,
    factionPairs: FACTION_PAIRS.length,
    grainDarkest: Number(grain.darkest.toFixed(4)),
    daySelMin: Number(daySelMin.toFixed(2)),
    nightSelMin: Number(nightSelMin.toFixed(2)),
    dayHlMin: Number(dayHlMin.toFixed(2)),
    nightHlMin: Number(nightHlMin.toFixed(2)),
  };
}

if (import.meta.main) {
  const summary = await verifyTokensContrast();
  console.log("[verify-tokens-contrast] 0 violations:", JSON.stringify(summary));
}
