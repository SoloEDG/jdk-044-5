import type { Point } from "../../../shared/types";
export type { Point };

export interface PlateSlit {
  id: string;
  a: Point;
  b: Point;
  half: number;
}
export interface PlateItem {
  id: string;
  name: string;
  /** 来源物件类型，沿用寻物关卡的 ItemKind */
  kind: "radio" | "clock" | "toy" | "jar";
  color: string;
  /** 可选频段（Hz），选中同频段才会相干叠加 */
  bands: number[];
  /** 相对电平，异频干扰物更低 */
  level: number;
}
export interface PlateSource {
  itemId: string;
  x: number;
  y: number;
  freq: number;
  phase: number;
  level: number;
  color: string;
}
export interface PlatePlacement {
  itemId: string;
  x: number;
  y: number;
  bandIndex: number;
}
export type VerdictKind = "closed" | "open" | "uncertain";
export interface SandReport {
  /** 目标轮廓覆盖率 0..1 */
  coverage: number;
  /** 轮廓上最大连续断口（板单位） */
  maxGap: number;
  /** 三个内部种子是否全部被沙脊围住 */
  closed: boolean;
  /** 窄缝上出现的沙脊网格点数 */
  slitViolations: number;
  verdict: VerdictKind;
  /** 待确认时给出的频率闭区间（Hz） */
  pendingBand: { lo: number; hi: number } | null;
  reasons: string[];
}
