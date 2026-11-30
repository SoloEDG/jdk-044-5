import type { Point } from "../../../shared/types";
import type { PlateSlit, PlateSource, SandReport } from "./types";

// 薄板虚拟尺寸（与 RoomCanvas 同量级的板单位）
export const PLATE = { w: 720, h: 460 };
const UNIT_MM = 0.5;
const V_PLATE_MM_S = 60000;
const RIDGE_THR = 0.22;
const INCOH_E_MAX = 0.16;
const GRID = 2;
const COVER_TOL = 6;
const COVER_MIN = 0.9;
const GAP_MAX = 6;

// 预先锁住的窄缝：贴在胜局轮廓外侧，频率/位置偏移使环外扩即违规
export const PLATE_SLITS: PlateSlit[] = [
  { id: "slit-1", a: { x: 58, y: 170 }, b: { x: 58, y: 300 }, half: 5 },
  { id: "slit-2", a: { x: 662, y: 170 }, b: { x: 662, y: 300 }, half: 5 },
  { id: "slit-3", a: { x: 300, y: 36 }, b: { x: 420, y: 36 }, half: 5 },
];

export function wavenumber(freqHz: number) {
  return (2 * Math.PI * freqHz) / (V_PLATE_MM_S / UNIT_MM);
}

function attenuate(d: number) {
  return 1 / (1 + d / 240);
}

function segDist(p: Point, a: Point, b: Point) {
  const dx = b.x - a.x,
    dy = b.y - a.y;
  const t = Math.max(
    0,
    Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy || 1)),
  );
  return Math.hypot(p.x - a.x - t * dx, p.y - a.y - t * dy);
}
export function onSlit(p: Point, pad = 0) {
  return PLATE_SLITS.some((s) => segDist(p, s.a, s.b) <= s.half + pad);
}

export interface FieldPoint {
  amp: number;
  incoh: number;
  ridge: boolean;
}
// 同频段相干分量取位移实部；异频分量只贡献时间平均能量，不会相消
export function fieldAt(sources: PlateSource[], p: Point): FieldPoint {
  if (sources.length === 0)
    return { amp: 0, incoh: 0, ridge: false };
  const ref = sources[0]?.freq ?? 0;
  let u = 0,
    incohE = 0;
  for (const s of sources) {
    const d = Math.hypot(p.x - s.x, p.y - s.y) || 0.001;
    const att = attenuate(d) * s.level;
    if (s.freq === ref) u += att * Math.cos(wavenumber(s.freq) * d + s.phase);
    else incohE += 0.5 * att * att;
  }
  const ridge = Math.abs(u) < RIDGE_THR && incohE < INCOH_E_MAX;
  return { amp: Math.abs(u), incoh: Math.sqrt(2 * incohE), ridge };
}

export interface SandGrid {
  mask: Uint8Array;
  amp: Float32Array;
  cols: number;
  rows: number;
  step: number;
}
export function buildGrid(sources: PlateSource[]): SandGrid {
  const cols = Math.ceil(PLATE.w / GRID),
    rows = Math.ceil(PLATE.h / GRID);
  const mask = new Uint8Array(cols * rows);
  const amp = new Float32Array(cols * rows);
  for (let j = 0; j < rows; j++)
    for (let i = 0; i < cols; i++) {
      const p = { x: i * GRID, y: j * GRID };
      const f = fieldAt(sources, p);
      amp[j * cols + i] = f.amp;
      if (f.ridge && !onSlit(p)) mask[j * cols + i] = 1;
    }
  return { mask, amp, cols, rows, step: GRID };
}

function ridgeNear(grid: SandGrid, p: Point, maxR: number) {
  const ci = Math.round(p.x / grid.step),
    cj = Math.round(p.y / grid.step);
  const rMax = Math.round(maxR / grid.step);
  for (let r = 0; r <= rMax; r++)
    for (let v = -r; v <= r; v++)
      for (let u = -r; u <= r; u++) {
        if (Math.max(Math.abs(u), Math.abs(v)) !== r) continue;
        const x = ci + u,
          y = cj + v;
        if (x < 0 || y < 0 || x >= grid.cols || y >= grid.rows) continue;
        if (grid.mask[y * grid.cols + x]) return r * grid.step;
      }
  return 99;
}

function enclosed(grid: SandGrid, seed: Point) {
  const { mask, cols, rows, step } = grid;
  const start = Math.round(seed.y / step) * cols + Math.round(seed.x / step);
  const seen = new Uint8Array(cols * rows);
  const q = [start];
  seen[start] = 1;
  while (q.length) {
    const id = q.pop()!;
    const i = id % cols,
      j = (id / cols) | 0;
    if (i === 0 || j === 0 || i === cols - 1 || j === rows - 1) return false;
    for (const [u, v] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ]) {
      const x = i + u,
        y = j + v;
      if (x < 0 || y < 0 || x >= cols || y >= rows) continue;
      const nid = y * cols + x;
      if (seen[nid] || mask[nid]) continue;
      seen[nid] = 1;
      q.push(nid);
    }
  }
  return true;
}

export function countSlitViolations(grid: SandGrid) {
  let n = 0;
  for (let id = 0; id < grid.mask.length; id++) {
    if (!grid.mask[id]) continue;
    const p = {
      x: (id % grid.cols) * grid.step,
      y: ((id / grid.cols) | 0) * grid.step,
    };
    if (onSlit(p)) n++;
  }
  return n;
}

// 目标轮廓采样：沿胜局两件主声源的节线环取脊点
export function sampleTarget(winning: PlateSource[], radius: number): Point[] {
  const grid = buildGrid(winning);
  const pts: Point[] = [];
  for (const s of winning)
    for (let i = 0; i < 360; i++) {
      const t = (i / 360) * Math.PI * 2;
      const p = { x: s.x + radius * Math.cos(t), y: s.y + radius * Math.sin(t) };
      if (!onSlit(p) && ridgeNear(grid, p, 6) <= 6) pts.push(p);
    }
  return pts;
}

export function coverageOf(grid: SandGrid, target: Point[]) {
  let hit = 0,
    run = 0,
    maxGap = 0;
  for (const p of target) {
    if (ridgeNear(grid, p, COVER_TOL) <= COVER_TOL) {
      hit++;
      maxGap = Math.max(maxGap, run);
      run = 0;
    } else run++;
  }
  return { ratio: hit / target.length, maxGap: Math.max(maxGap, run) };
}

// 花生形轮廓内部三个种子点（随主声源位置给定）
export function contourSeeds(a: Point, b: Point): Point[] {
  return [a, b, { x: (a.x + b.x) / 2, y: a.y }];
}

export function evaluate(
  sources: PlateSource[],
  target: Point[],
  seeds: Point[],
): Omit<SandReport, "verdict" | "pendingBand"> {
  const grid = buildGrid(sources);
  const cov = coverageOf(grid, target);
  const closed = sources.length > 0 && seeds.every((s) => enclosed(grid, s));
  const slitViolations = countSlitViolations(grid);
  const reasons: string[] = [];
  if (sources.length === 0) reasons.push("板上还没有发声物件，细沙保持均匀无纹");
  else if (!closed) reasons.push("轮廓存在开口，内部细沙与板边连通");
  if (cov.ratio < COVER_MIN)
    reasons.push(`目标轮廓仅 ${(cov.ratio * 100).toFixed(0)}% 被沙脊覆盖，存在 ${cov.maxGap} 单位断口`);
  if (slitViolations > 0)
    reasons.push(`有 ${slitViolations} 处沙脊落在锁缝上，锁缝不允许积沙`);
  return {
    coverage: cov.ratio,
    maxGap: cov.maxGap,
    closed,
    slitViolations,
    reasons,
  };
}

export function settle(
  sources: PlateSource[],
  target: Point[],
  seeds: Point[],
): SandReport {
  const r = evaluate(sources, target, seeds);
  const pass =
    r.closed && r.slitViolations === 0 && r.coverage >= COVER_MIN && r.maxGap <= GAP_MAX;
  return { ...r, verdict: pass ? "closed" : "open", pendingBand: null };
}

// 粗频段试听：档位精度不足以判断闭合时，扫描给出待确认区间
export function evaluateBand(
  build: (freq: number) => PlateSource[],
  target: Point[],
  seeds: Point[],
  band: { lo: number; hi: number },
  stepHz = 4,
): SandReport {
  let anyOpen = false,
    anyClosed = false;
  let lo = NaN,
    hi = NaN;
  for (let f = band.lo; f <= band.hi; f += stepHz) {
    const r = evaluate(build(f), target, seeds);
    const ok =
      r.closed && r.slitViolations === 0 && r.coverage >= COVER_MIN && r.maxGap <= GAP_MAX;
    if (ok) {
      anyClosed = true;
      if (Number.isNaN(lo)) lo = f;
      hi = f;
    } else anyOpen = true;
  }
  const mid = build((band.lo + band.hi) / 2);
  const base = evaluate(mid, target, seeds);
  if (anyClosed && !anyOpen)
    return { ...base, verdict: "closed", pendingBand: null };
  if (!anyClosed)
    return {
      ...base,
      verdict: "open",
      pendingBand: null,
      reasons: ["该频段内所有采样频点均无法闭合"],
    };
  return {
    ...base,
    verdict: "uncertain",
    pendingBand: { lo, hi },
    reasons: [
      `频段精度不足：${band.lo}–${band.hi}Hz 内仅 ${lo}–${hi}Hz 可闭合，请收窄频段后再确认`,
    ],
  };
}
