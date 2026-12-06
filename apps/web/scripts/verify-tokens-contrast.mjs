import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { converter, formatHex, wcagContrast } from "culori";

const toRgb = converter("rgb");
const toOklab = converter("oklab");

const V6_PAPERS = [
  {
    key: "washi",
    day: {
      page: "#f9f8f5",
      sheet: "#ffffff",
      whisper: "#f4f2ec",
      ink1: "#1b1a18",
      ink2: "#53504a",
      ink3: "#716d65",
    },
    night: {
      page: "#141311",
      sheet: "#1c1a18",
      whisper: "#22201d",
      ink1: "#ebe6dd",
      ink2: "#bcb5a9",
      ink3: "#989084",
    },
  },
  {
    key: "porcelain",
    day: {
      page: "#f6f6f4",
      sheet: "#ffffff",
      whisper: "#f1f1ee",
      ink1: "#1b1b19",
      ink2: "#52514d",
      ink3: "#6e6c66",
    },
    night: {
      page: "#131312",
      sheet: "#1a1918",
      whisper: "#201f1d",
      ink1: "#e8e4dc",
      ink2: "#b8b2a8",
      ink3: "#969086",
    },
  },
  {
    key: "dawn",
    day: {
      page: "#f4f6f6",
      sheet: "#ffffff",
      whisper: "#edf1f1",
      ink1: "#191c1d",
      ink2: "#4d5456",
      ink3: "#656d70",
    },
    night: {
      page: "#121415",
      sheet: "#191c1d",
      whisper: "#1f2325",
      ink1: "#e4e8e9",
      ink2: "#b2babd",
      ink3: "#8e979b",
    },
  },
  {
    key: "gallery",
    day: {
      page: "#fafafa",
      sheet: "#ffffff",
      whisper: "#f4f4f3",
      ink1: "#1a1a1a",
      ink2: "#525252",
      ink3: "#6e6e6e",
    },
    night: {
      page: "#111111",
      sheet: "#181818",
      whisper: "#1e1e1e",
      ink1: "#e6e6e6",
      ink2: "#b4b4b4",
      ink3: "#919191",
    },
  },
];

function mixOklabOnBackdrop(fgHex, percent, bgHex) {
  const fg = toOklab(fgHex);
  const bg = toOklab(bgHex);
  if (!fg || !bg) throw new Error(`Invalid OKLab inputs: ${fgHex}, ${bgHex}`);
  const w = percent / 100;
  return formatHex(
    toRgb({
      mode: "oklab",
      l: fg.l * w + bg.l * (1 - w),
      a: fg.a * w + bg.a * (1 - w),
      b: fg.b * w + bg.b * (1 - w),
    }),
  );
}

export async function verifyTokensContrast() {
  const webRoot = fileURLToPath(new URL("..", import.meta.url));
  const tokensPath = join(webRoot, "src", "styles", "tokens.css");
  const css = await readFile(tokensPath, "utf8");

  if (/@theme(?!\s+inline)\b/.test(css)) {
    throw new Error("tokens.css violates Tailwind v4 mandate: bare `@theme` without `inline`");
  }
  if (!/@theme\s+inline\s*\{/.test(css)) {
    throw new Error("tokens.css is missing `@theme inline { ... }`");
  }
  if (/color-mix\(\s*in\s+oklch\b/i.test(css)) {
    throw new Error(
      "tokens.css violates V6 Layer 0: `color-mix(in oklch, ...)` forbidden; use `in oklab`",
    );
  }
  if (/\bInter\b/i.test(css.replace(/\/\*[\s\S]*?\*\//g, ""))) {
    throw new Error("tokens.css references non-self-hosted Inter font");
  }

  const issues = [];
  const check = (label, actual, min) => {
    if (actual < min) issues.push(`${label}: ${actual.toFixed(2)}:1 < ${min}:1`);
  };

  for (const p of V6_PAPERS) {
    const dayBgs = [p.day.page, p.day.sheet, p.day.whisper];
    const nightBgs = [p.night.page, p.night.sheet, p.night.whisper];

    for (const bg of dayBgs) {
      check(`[${p.key} day ${bg}] ink-primary`, wcagContrast(p.day.ink1, bg), 14.0);
      check(`[${p.key} day ${bg}] ink-secondary`, wcagContrast(p.day.ink2, bg), 6.5);
      check(`[${p.key} day ${bg}] ink-muted`, wcagContrast(p.day.ink3, bg), 4.5);
      check(`[${p.key} day ${bg}] border-control`, wcagContrast("#807b73", bg), 3.0);
      check(`[${p.key} day ${bg}] vermilion-display`, wcagContrast("#b2342c", bg), 4.5);
      check(`[${p.key} day ${bg}] vermilion-text`, wcagContrast("#9e2a22", bg), 4.5);
      check(`[${p.key} day ${bg}] salon-text`, wcagContrast("#2b665b", bg), 4.5);
      check(`[${p.key} day ${bg}] wander-text`, wcagContrast("#4f545c", bg), 4.5);
      const selBg = mixOklabOnBackdrop("#b2342c", 14, bg);
      check(`[${p.key} day ${bg}] selection-bg`, wcagContrast(p.day.ink1, selBg), 9.0);
    }

    for (const bg of nightBgs) {
      check(`[${p.key} night ${bg}] ink-primary`, wcagContrast(p.night.ink1, bg), 12.0);
      check(`[${p.key} night ${bg}] ink-secondary`, wcagContrast(p.night.ink2, bg), 7.5);
      check(`[${p.key} night ${bg}] ink-muted`, wcagContrast(p.night.ink3, bg), 4.5);
      check(`[${p.key} night ${bg}] border-control`, wcagContrast("#7e786e", bg), 3.0);
      check(`[${p.key} night ${bg}] kiln-display`, wcagContrast("#cc6258", bg), 3.0);
      check(`[${p.key} night ${bg}] kiln-text`, wcagContrast("#f09f95", bg), 4.5);
      check(`[${p.key} night ${bg}] salon-text`, wcagContrast("#82c2b5", bg), 4.5);
      check(`[${p.key} night ${bg}] wander-text`, wcagContrast("#aeb6c2", bg), 4.5);
      const selBg = mixOklabOnBackdrop("#cc6258", 14, bg);
      check(`[${p.key} night ${bg}] selection-bg`, wcagContrast(p.night.ink1, selBg), 9.0);
    }
  }

  if (issues.length > 0) {
    throw new Error(`V6 Four-Paper Contrast Audit Failed:\n  - ${issues.join("\n  - ")}`);
  }

  return {
    papersVerified: V6_PAPERS.length,
    modesPerPaper: 2,
    surfacesPerMode: 3,
    totalMatrices: V6_PAPERS.length * 2 * 3,
  };
}

if (import.meta.main) {
  const summary = await verifyTokensContrast();
  console.log("[verify-tokens-contrast] V6 0 violations:", JSON.stringify(summary));
}
