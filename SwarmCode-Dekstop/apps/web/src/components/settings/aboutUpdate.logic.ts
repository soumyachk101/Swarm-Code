export type ReleaseCategoryId = "newFeatures" | "bugFixes" | "refinements";

export interface ReleaseCategoryMeta {
  readonly id: ReleaseCategoryId;
  readonly cardTitle: string;
  readonly sectionTitle: string;
  readonly assetName: string;
  readonly cardTint: string;
  readonly countSummary: (count: number) => string;
}

export const RELEASE_CATEGORIES: ReadonlyArray<ReleaseCategoryMeta> = [
  {
    id: "newFeatures",
    cardTitle: "New",
    sectionTitle: "New features",
    assetName: "/icons/update-new-features.png",
    cardTint: "#1770D9",
    countSummary: (count) => (count === 1 ? "1 addition" : `${count} additions`),
  },
  {
    id: "bugFixes",
    cardTitle: "Bugs",
    sectionTitle: "Bug fixes",
    assetName: "/icons/update-bug-fixes.png",
    cardTint: "#E64C3D",
    countSummary: (count) => `${count} fixed`,
  },
  {
    id: "refinements",
    cardTitle: "Refinements",
    sectionTitle: "Refinements",
    assetName: "/icons/update-refinements.png",
    cardTint: "#6E3AB8",
    countSummary: (count) => `${count} improved`,
  },
];

export interface ReleaseNotesSection {
  readonly category: ReleaseCategoryMeta;
  readonly bullets: readonly string[];
  readonly rollup: string | null;
  readonly rollupCount: number;
  readonly changeCount: number;
}

export interface UpdateReleaseNotesDigest {
  readonly sections: readonly ReleaseNotesSection[];
  readonly isEmpty: boolean;
}

const BULLET_MARKERS = new Set(["-", "\u2010", "\u2013", "\u2014", "\u2212", "*", "•"]);

function bulletBody(line: string): string | null {
  const first = line.charAt(0);
  if (!BULLET_MARKERS.has(first)) return null;
  const rest = line.slice(1);
  if (rest.length === 0 || (rest.charAt(0) !== " " && rest.charAt(0) !== "\t")) return null;
  const body = rest.trim();
  return body.length > 0 ? body : null;
}

function isHeaderLine(line: string): boolean {
  if (line.startsWith("#")) {
    let rest = line;
    while (rest.startsWith("#")) {
      rest = rest.slice(1);
    }
    return rest.length === 0 || rest.startsWith(" ") || rest.startsWith("\t");
  }
  if (line.startsWith("**") && line.endsWith("**") && line.length > 4) {
    return true;
  }
  return false;
}

function categoryForHeader(line: string): ReleaseCategoryId | null {
  let text = line;
  while (text.startsWith("#")) {
    text = text.slice(1);
  }
  text = text.trim();
  if (text.startsWith("**")) text = text.slice(2);
  if (text.endsWith("**")) text = text.slice(0, -2);
  text = text.replace(/^[ \t:]+|[ \t:]+$/g, "");
  const lower = text.toLowerCase();
  if (lower === "new features" || lower === "new") return "newFeatures";
  if (lower === "bug fixes" || lower === "fixes" || lower === "bugs") return "bugFixes";
  if (lower === "refinements" || lower === "improvements") return "refinements";
  return null;
}

function rollupCountInBullet(bullet: string): number | null {
  const words = bullet.split(/\s+/);
  const extraIndex = words.findIndex((w) =>
    w.toLowerCase().replace(/[^a-z]/g, "") === "extra"
  );
  if (extraIndex <= 0) return null;
  const prevWord = words[extraIndex - 1];
  if (!prevWord) return null;
  const prevDigits = prevWord.replace(/\D/g, "");
  const value = parseInt(prevDigits, 10);
  return Number.isFinite(value) && value > 0 ? value : null;
}

export function stripInlineMarkdown(text: string): string {
  return text
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/\*\*([^*]+)\*\*/g, "$1")
    .replace(/`([^`]+)`/g, "$1")
    .trim();
}

export function parseReleaseNotes(raw: string | null | undefined): UpdateReleaseNotesDigest {
  if (!raw || !raw.trim()) {
    return { sections: [], isEmpty: true };
  }

  const collected = new Map<ReleaseCategoryId, string[]>();
  let currentCategory: ReleaseCategoryId | null = null;

  const lines = raw.split("\n");
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed === "---" || trimmed.startsWith("<")) continue;

    const bullet = bulletBody(trimmed);
    if (bullet) {
      if (!currentCategory) continue;
      const clean = stripInlineMarkdown(bullet);
      if (clean) {
        const existing = collected.get(currentCategory) ?? [];
        existing.push(clean);
        collected.set(currentCategory, existing);
      }
      continue;
    }

    const cat = categoryForHeader(trimmed);
    if (cat) {
      currentCategory = cat;
    } else if (isHeaderLine(trimmed)) {
      currentCategory = null;
    }
  }

  const sections: ReleaseNotesSection[] = [];
  for (const meta of RELEASE_CATEGORIES) {
    const rawItems = collected.get(meta.id);
    if (!rawItems || rawItems.length === 0) continue;

    // Deduplicate case-insensitively
    const seen = new Set<string>();
    const items = rawItems.filter((item) => {
      const lower = item.toLowerCase();
      if (seen.has(lower)) return false;
      seen.add(lower);
      return true;
    });

    const lastItem = items[items.length - 1];
    const rollupNum = lastItem ? rollupCountInBullet(lastItem) : null;
    if (rollupNum !== null) {
      const bullets = items.slice(0, -1);
      sections.push({
        category: meta,
        bullets,
        rollup: lastItem ?? null,
        rollupCount: rollupNum,
        changeCount: bullets.length + rollupNum,
      });
    } else {
      sections.push({
        category: meta,
        bullets: items,
        rollup: null,
        rollupCount: 0,
        changeCount: items.length,
      });
    }
  }

  return {
    sections,
    isEmpty: sections.length === 0,
  };
}

export interface SparkleParticle {
  readonly x: number;
  readonly y: number;
  readonly size: number;
  readonly speed: number;
  readonly phase: number;
  readonly drift: number;
}

export function generateSparkles(count = 14, seed = 0x5eedd80b): SparkleParticle[] {
  let state = BigInt(seed);
  function next(): number {
    state = (state + BigInt("0x9E3779B97F4A7C15")) & BigInt("0xFFFFFFFFFFFFFFFF");
    let z = state;
    z = ((z ^ (z >> BigInt(30))) * BigInt("0xBF58476D1CE4E5B9")) & BigInt("0xFFFFFFFFFFFFFFFF");
    z = ((z ^ (z >> BigInt(27))) * BigInt("0x94D049BB133111EB")) & BigInt("0xFFFFFFFFFFFFFFFF");
    z = z ^ (z >> BigInt(31));
    return Number(z >> BigInt(11)) / Number(BigInt(1) << BigInt(53));
  }

  const particles: SparkleParticle[] = [];
  for (let i = 0; i < count; i++) {
    particles.push({
      x: next(),
      y: 0.12 + next() * 0.76,
      size: 1.2 + next() * 1.6,
      speed: 0.9 + next() * 2.4,
      phase: next() * Math.PI * 2,
      drift: 0.6 + next() * 1.4,
    });
  }
  return particles;
}

export function formatByteSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "";
  const units = ["B", "KB", "MB", "GB"];
  let val = bytes;
  let unitIndex = 0;
  while (val >= 1024 && unitIndex < units.length - 1) {
    val /= 1024;
    unitIndex++;
  }
  return `${val.toFixed(unitIndex === 0 ? 0 : 1)} ${units[unitIndex]}`;
}

export function formatRelativeTime(date: Date | string | null | undefined): string {
  if (!date) return "just now";
  const timestamp = typeof date === "string" ? new Date(date).getTime() : date.getTime();
  if (!Number.isFinite(timestamp)) return "recently";
  const diffSec = Math.max(0, Math.floor((Date.now() - timestamp) / 1000));
  if (diffSec < 45) return "just now";
  if (diffSec < 90) return "1 minute ago";
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin} minutes ago`;
  const diffHours = Math.floor(diffMin / 60);
  if (diffHours < 24) return diffHours === 1 ? "1 hour ago" : `${diffHours} hours ago`;
  const diffDays = Math.floor(diffHours / 24);
  return diffDays === 1 ? "yesterday" : `${diffDays} days ago`;
}

export function compareAppVersions(v1: string, v2: string): number {
  const clean1 = v1.replace(/^v/i, "").trim();
  const clean2 = v2.replace(/^v/i, "").trim();
  const parts1 = clean1.split(/[.-]/).map((p) => parseInt(p, 10)).filter(Number.isFinite);
  const parts2 = clean2.split(/[.-]/).map((p) => parseInt(p, 10)).filter(Number.isFinite);
  const maxLen = Math.max(parts1.length, parts2.length, 3);
  for (let i = 0; i < maxLen; i++) {
    const num1 = parts1[i] ?? 0;
    const num2 = parts2[i] ?? 0;
    if (num1 > num2) return 1;
    if (num1 < num2) return -1;
  }
  return 0;
}
