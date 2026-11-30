import type { Point } from "../../../shared/types";
import type { PlateItem, PlatePlacement, PlateSource } from "./types";
import { PLATE, wavenumber } from "./physics";

export const CHLADNI_FREQ = 800;
export const NODAL_RADIUS = 150;
export const MAX_ITEMS = 3;

// 胜局相位：让每件物品在 800Hz 处拥有半径 150 的节线环，
// n 取偶数差（4 与 6），衔接区两源同相，零曲线重连成连续花生形外轮廓
function phaseFor(freq: number, radius: number, n: number) {
  return Math.PI / 2 + n * Math.PI - wavenumber(freq) * radius;
}

export const ITEM_A: PlateItem = {
  id: "item-radio",
  name: "旧收音机",
  kind: "radio",
  color: "#d18a4c",
  bands: [720, 760, 800, 840, 880],
  level: 1,
};
export const ITEM_B: PlateItem = {
  id: "item-clock",
  name: "黄铜钟",
  kind: "clock",
  color: "#6b98a0",
  bands: [720, 760, 800, 840, 880],
  level: 1,
};
export const ITEM_C: PlateItem = {
  id: "item-jar",
  name: "玻璃罐",
  kind: "jar",
  color: "#967d9d",
  // 异频档位：它的频段与主声源不相干，只能作弱纹干扰
  bands: [1080, 1160, 1240, 1320],
  level: 0.55,
};
export const PLATE_ITEMS: PlateItem[] = [ITEM_A, ITEM_B, ITEM_C];

export const WIN_A: Point = { x: 232, y: 235 };
export const WIN_B: Point = { x: 488, y: 235 };
export const JAR_SPOT: Point = { x: 600, y: 380 };

export const WIN_PLACEMENT: PlatePlacement[] = [
  { itemId: ITEM_A.id, x: WIN_A.x, y: WIN_A.y, bandIndex: 2 },
  { itemId: ITEM_B.id, x: WIN_B.x, y: WIN_B.y, bandIndex: 2 },
];

// 教学用失败挪动：收音机从胜局位置左移 70 单位，两环分离、衔接区断口
export const FAIL_MOVE: { itemId: string; dx: number; dy: number } = {
  itemId: ITEM_A.id,
  dx: -70,
  dy: 0,
};
// 细微失败：仅左移 4 单位，衔接区出现 53 单位断口（覆盖 87.6%）
export const FAIL_MOVE_FINE: { itemId: string; dx: number; dy: number } = {
  itemId: ITEM_A.id,
  dx: -4,
  dy: 0,
};

export function phaseOf(itemId: string) {
  if (itemId === ITEM_A.id) return phaseFor(CHLADNI_FREQ, NODAL_RADIUS, 4);
  if (itemId === ITEM_B.id) return phaseFor(CHLADNI_FREQ, NODAL_RADIUS, 6);
  return 1.2;
}

export function toSources(
  placements: PlatePlacement[],
  items: PlateItem[] = PLATE_ITEMS,
): PlateSource[] {
  return placements.map((p) => {
    const item = items.find((v) => v.id === p.itemId)!;
    return {
      itemId: item.id,
      x: p.x,
      y: p.y,
      freq: item.bands[p.bandIndex],
      phase: phaseOf(item.id),
      level: item.level,
      color: item.color,
    };
  });
}

export const PLATE_BOUNDS = {
  minX: 36,
  maxX: PLATE.w - 36,
  minY: 36,
  maxY: PLATE.h - 36,
};
