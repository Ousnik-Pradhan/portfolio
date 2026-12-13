export interface ProjectItem {
  id: string;
  title: string;
  tags: string[];
  status?: string;
  description: string;
  note?: string;
  link?: string;
}

export function esc(str: unknown): string {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function normText(str: unknown): string {
  return String(str)
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase();
}

export function hashStr(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function makeRng(seed: number): () => number {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function cubicBezier(x1: number, y1: number, x2: number, y2: number): (t: number) => number {
  return function (t: number): number {
    if (t <= 0) return 0;
    if (t >= 1) return 1;
    let lo = 0;
    let hi = 1;
    let u = t;
    for (let i = 0; i < 12; i++) {
      u = (lo + hi) * 0.5;
      const mu = 1 - u;
      const x = 3 * mu * mu * u * x1 + 3 * mu * u * u * x2 + u * u * u;
      if (x < t) lo = u;
      else hi = u;
    }
    const mu = 1 - u;
    return 3 * mu * mu * u * y1 + 3 * mu * u * u * y2 + u * u * u;
  };
}

export function poolGrid(srcRows: string[], bSize: number): string[] {
  if (bSize <= 1) return srcRows;
  const rows = srcRows.length;
  const cols = srcRows[0]?.length || 0;
  if (rows === 0 || cols === 0) return srcRows;
  const out: string[] = [];
  for (let y = 0; y < rows; y += bSize) {
    const blockH = Math.min(bSize, rows - y);
    const blockRows: string[] = Array.from({ length: blockH }, () => "");
    for (let x = 0; x < cols; x += bSize) {
      const blockW = Math.min(bSize, cols - x);
      const counts = [0, 0, 0, 0];
      for (let dy = 0; dy < blockH; dy++) {
        const r = srcRows[y + dy] || "";
        for (let dx = 0; dx < blockW; dx++) {
          const idx = Number(r[x + dx]) || 0;
          counts[idx >= 0 && idx < 4 ? idx : 0]++;
        }
      }
      let bestIdx = 0;
      let bestCount = -1;
      for (let c = 0; c < 4; c++) {
        if (counts[c] > bestCount) {
          bestCount = counts[c];
          bestIdx = c;
        }
      }
      const ch = String(bestIdx);
      for (let dy = 0; dy < blockH; dy++) {
        blockRows[dy] += ch.repeat(blockW);
      }
    }
    for (let dy = 0; dy < blockH; dy++) out.push(blockRows[dy]);
  }
  return out;
}

export function parseAsciiPortrait(lines: string[]): string[] {
  return lines.map((line) =>
    Array.from(line)
      .map((ch) => (ch === "#" ? "2" : ch === "o" ? "1" : "0"))
      .join("")
  );
}

/**
 * Quantizes an RGBA pixel buffer into a 4-tone palette grid:
 * '0' = background/highlight (cream wall -> sodium/light tone)
 * '1' = mid-tone skin/shadow (blue/accent)
 * '2' = dark hair/shirt/frames (ink)
 * '3' = bright specular highlight (paper)
 */
export function quantizeRgbaToGrid(rgba: Uint8ClampedArray | number[], width = 32, height = 32): string[] {
  const rows: string[] = [];
  for (let y = 0; y < height; y++) {
    let row = "";
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      const r = rgba[i] ?? 240;
      const g = rgba[i + 1] ?? 240;
      const b = rgba[i + 2] ?? 240;
      const luma = 0.2126 * r + 0.7152 * g + 0.0722 * b;
      const saturation = Math.max(r, g, b) - Math.min(r, g, b);
      if (luma < 72) {
        row += "2"; // dark hair, glasses, navy collar
      } else if (luma < 158 || (saturation > 28 && luma < 195)) {
        row += "1"; // skin / warm midtones
      } else if (luma > 246) {
        row += "3"; // specular highlights
      } else {
        row += "0"; // light backdrop
      }
    }
    rows.push(row);
  }
  return rows;
}

export function filterProjects(
  projects: ProjectItem[],
  selectedTags: string[],
  query: string
): ProjectItem[] {
  const q = normText(query.trim());
  return projects.filter((p) => {
    if (selectedTags.length > 0 && !selectedTags.some((t) => p.tags.includes(t))) {
      return false;
    }
    if (q) {
      const hay = normText(`${p.title} ${p.description} ${p.tags.join(" ")} ${p.status || ""} ${p.note || ""}`);
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}

export function computeSquareCrop(imgW: number, imgH: number): { sx: number; sy: number; sSize: number } {
  if (imgW <= 0 || imgH <= 0) return { sx: 0, sy: 0, sSize: 1 };
  const sSize = Math.min(imgW, imgH);
  const sx = Math.floor((imgW - sSize) / 2);
  // Bias vertical crop slightly upward for portraits so head & eyes stay centered
  const sy = Math.floor((imgH - sSize) * 0.2);
  return { sx, sy, sSize };
}

export function computeAspectCrop(
  imgW: number,
  imgH: number,
  targetAspect: number
): { sx: number; sy: number; sw: number; sh: number } {
  if (imgW <= 0 || imgH <= 0 || targetAspect <= 0) return { sx: 0, sy: 0, sw: 1, sh: 1 };
  const imgAspect = imgW / imgH;
  if (imgAspect > targetAspect) {
    const sh = imgH;
    const sw = Math.round(sh * targetAspect);
    const sx = Math.floor((imgW - sw) / 2);
    return { sx, sy: 0, sw, sh };
  }
  const sw = imgW;
  const sh = Math.round(sw / targetAspect);
  const sy = Math.floor((imgH - sh) * 0.2);
  return { sx: 0, sy, sw, sh };
}
