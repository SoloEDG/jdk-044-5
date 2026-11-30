import { useEffect, useRef } from "react";
import type { Point } from "../../../shared/types";
import {
  PLATE,
  PLATE_SLITS,
  buildGrid,
  type SandGrid,
} from "../model/physics";
import type { PlateItem, PlateSource } from "../model/types";

interface Props {
  sources: PlateSource[];
  items: PlateItem[];
  placed: { itemId: string; x: number; y: number }[];
  target: Point[];
  preview: SandGrid | null;
  /** 预览态下被拖动的物品 id */
  draggingId: string | null;
  onPointerDown: (itemId: string, e: React.PointerEvent) => void;
}

const W = 720,
  H = 460;

export function PlateCanvas({
  sources,
  items,
  placed,
  target,
  preview,
  draggingId,
  onPointerDown,
}: Props) {
  const ref = useRef<HTMLCanvasElement>(null);
  const grid = useRef<SandGrid>(buildGrid(sources));
  grid.current = preview ?? buildGrid(sources);

  useEffect(() => {
    const c = ref.current,
      ctx = c?.getContext("2d");
    if (!c || !ctx) return;
    const z = c.width / PLATE.w;
    // 细沙底
    ctx.fillStyle = "#d6c8a8";
    ctx.fillRect(0, 0, c.width, c.height);
    const g = grid.current;
    const img = ctx.createImageData(g.cols, g.rows);
    for (let id = 0; id < g.mask.length; id++) {
      const shade = Math.max(0, 1 - g.amp[id] / 1.4);
      let r = 214 - shade * 34,
        gg = 200 - shade * 38,
        b = 168 - shade * 44;
      if (g.mask[id]) {
        r = 36;
        gg = 32;
        b = 27;
      }
      const o = id * 4;
      img.data[o] = r;
      img.data[o + 1] = gg;
      img.data[o + 2] = b;
      img.data[o + 3] = 255;
    }
    // 放大网格到画布
    const off = document.createElement("canvas");
    off.width = g.cols;
    off.height = g.rows;
    off.getContext("2d")!.putImageData(img, 0, 0);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(off, 0, 0, c.width, c.height);

    // 锁缝：红色窄缝，强制清沙
    ctx.lineCap = "round";
    for (const s of PLATE_SLITS) {
      ctx.strokeStyle = "#b23e2c";
      ctx.lineWidth = s.half * 2 * z;
      ctx.beginPath();
      ctx.moveTo(s.a.x * z, s.a.y * z);
      ctx.lineTo(s.b.x * z, s.b.y * z);
      ctx.stroke();
      ctx.strokeStyle = "#7d2a1e";
      ctx.lineWidth = 1;
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.moveTo(s.a.x * z, s.a.y * z);
      ctx.lineTo(s.b.x * z, s.b.y * z);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // 目标闭合轮廓（虚线提示）
    ctx.strokeStyle = "#3f79b6";
    ctx.lineWidth = 1.6;
    ctx.setLineDash([7, 6]);
    ctx.beginPath();
    target.forEach((p, i) =>
      i ? ctx.lineTo(p.x * z, p.y * z) : ctx.moveTo(p.x * z, p.y * z),
    );
    ctx.stroke();
    ctx.setLineDash([]);

    // 已放置物品
    for (const p of placed) {
      const item = items.find((v) => v.id === p.itemId)!;
      const isDrag = p.itemId === draggingId;
      ctx.save();
      ctx.globalAlpha = isDrag ? 0.45 : 1;
      ctx.beginPath();
      ctx.arc(p.x * z, p.y * z, (isDrag ? 12 : 10) * z, 0, Math.PI * 2);
      ctx.fillStyle = item.color;
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = "#1d2422";
      ctx.stroke();
      ctx.fillStyle = "#f5f0e2";
      ctx.font = `${9 * z}px 'DM Mono', monospace`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(item.name.slice(0, 1), p.x * z, p.y * z + 0.5);
      ctx.restore();
    }
  }, [sources, items, placed, target, preview, draggingId]);

  return (
    <canvas
      ref={ref}
      width={W}
      height={H}
      className="plate-canvas"
      aria-label="声振细沙板"
      onPointerDown={(e) => {
        const r = e.currentTarget.getBoundingClientRect();
        const x = ((e.clientX - r.left) / r.width) * PLATE.w,
          y = ((e.clientY - r.top) / r.height) * PLATE.h;
        const hit = placed.find(
          (p) => Math.hypot(p.x - x, p.y - y) < 16,
        );
        if (hit) onPointerDown(hit.itemId, e);
      }}
    />
  );
}
