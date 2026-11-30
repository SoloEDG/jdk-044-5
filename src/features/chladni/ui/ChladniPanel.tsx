import { useCallback, useMemo, useRef, useState } from "react";
import { PlateCanvas } from "./PlateCanvas";
import { usePlateAudio } from "../model/usePlateAudio";
import {
  ITEM_A,
  ITEM_B,
  ITEM_C,
  JAR_SPOT,
  MAX_ITEMS,
  PLATE_BOUNDS,
  PLATE_ITEMS,
  WIN_PLACEMENT,
  FAIL_MOVE,
  NODAL_RADIUS,
  toSources,
} from "../model/level";
import {
  PLATE,
  PLATE_SLITS,
  buildGrid,
  contourSeeds,
  evaluateBand,
  onSlit,
  sampleTarget,
  settle,
} from "../model/physics";
import type { PlatePlacement, SandReport } from "../model/types";

const WIN_SOURCES = toSources(WIN_PLACEMENT);
const TARGET = sampleTarget(WIN_SOURCES, NODAL_RADIUS);
const SEEDS = contourSeeds(
  { x: WIN_PLACEMENT[0].x, y: WIN_PLACEMENT[0].y },
  { x: WIN_PLACEMENT[1].x, y: WIN_PLACEMENT[1].y },
);

interface Preview {
  grid: ReturnType<typeof buildGrid>;
  placements: PlatePlacement[];
}

export function ChladniPanel() {
  const [placements, setPlacements] = useState<PlatePlacement[]>([]);
  const [report, setReport] = useState<SandReport | null>(null);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [illegal, setIllegal] = useState(false);
  const [bandIndex, setBandIndex] = useState<Record<string, number>>({
    [ITEM_A.id]: 2,
    [ITEM_B.id]: 2,
    [ITEM_C.id]: 2,
  });
  const canvasWrap = useRef<HTMLDivElement>(null);
  const audio = usePlateAudio();

  const sources = useMemo(() => toSources(placements), [placements]);
  const shownSources = useMemo(
    () => (preview ? toSources(preview.placements) : sources),
    [preview, sources],
  );

  const clamp = (x: number, y: number) => ({
    x: Math.max(PLATE_BOUNDS.minX, Math.min(PLATE_BOUNDS.maxX, x)),
    y: Math.max(PLATE_BOUNDS.minY, Math.min(PLATE_BOUNDS.maxY, y)),
  });
  const overlaps = (x: number, y: number, selfId: string, list: PlatePlacement[]) =>
    list.some(
      (p) => p.itemId !== selfId && Math.hypot(p.x - x, p.y - y) < 30,
    );

  const findFreeSpot = (list: PlatePlacement[]) => {
    for (let x = 90; x <= PLATE.w - 90; x += 40)
      for (let y = 90; y <= PLATE.h - 90; y += 40) {
        if (onSlit({ x, y }, 14)) continue;
        if (!overlaps(x, y, "__new__", list)) return { x, y };
      }
    return { x: 120, y: 120 };
  };

  const addItem = (itemId: string) => {
    if (placements.length >= MAX_ITEMS) return;
    if (placements.some((p) => p.itemId === itemId)) return;
    const preferJar =
      itemId === ITEM_C.id &&
      !onSlit(JAR_SPOT, 14) &&
      !overlaps(JAR_SPOT.x, JAR_SPOT.y, "__new__", placements);
    const spot = preferJar ? JAR_SPOT : findFreeSpot(placements);
    setPlacements((prev) => [
      ...prev,
      {
        itemId,
        x: spot.x,
        y: spot.y,
        bandIndex: bandIndex[itemId] ?? 0,
      },
    ]);
    setReport(null);
  };

  const toPlatePoint = useCallback((e: PointerEvent | React.PointerEvent) => {
    const el = canvasWrap.current!.querySelector("canvas")!;
    const r = el.getBoundingClientRect();
    return clamp(
      ((e.clientX - r.left) / r.width) * PLATE.w,
      ((e.clientY - r.top) / r.height) * PLATE.h,
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const beginDrag = (itemId: string, e: React.PointerEvent) => {
    e.preventDefault();
    setDraggingId(itemId);
    setIllegal(false);
    setReport(null);
    const move = (ev: PointerEvent) => {
      const pos = toPlatePoint(ev);
      setPlacements((prev) => {
        const next = prev.map((p) =>
          p.itemId === itemId ? { ...p, ...pos } : p,
        );
        const legal = !onSlit(pos, 14) && !overlaps(pos.x, pos.y, itemId, next);
        setIllegal(!legal);
        // 仅更新预览网格，next 不提交
        setPreview({ grid: buildGrid(toSources(next)), placements: next });
        return prev;
      });
    };
    const up = (ev: PointerEvent) => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      const pos = toPlatePoint(ev);
      setDraggingId(null);
      setPlacements((prev) => {
        if (onSlit(pos, 14) || overlaps(pos.x, pos.y, itemId, prev)) {
          setIllegal(true);
          setPreview(null);
          return prev;
        }
        const next = prev.map((p) =>
          p.itemId === itemId ? { ...p, ...pos } : p,
        );
        setPreview(null);
        return next;
      });
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  };

  const changeBand = (itemId: string, idx: number) => {
    setBandIndex((prev) => ({ ...prev, [itemId]: idx }));
    setPlacements((prev) =>
      prev.map((p) => (p.itemId === itemId ? { ...p, bandIndex: idx } : p)),
    );
    setReport(null);
  };

  const confirm = () => {
    setReport(settle(shownSources, TARGET, SEEDS));
  };

  // 粗频段试听：档位精度 ±40Hz，无法判定时返回待确认区间
  const trialBand = () => {
    const primary = placements.filter(
      (p) => p.itemId === ITEM_A.id || p.itemId === ITEM_B.id,
    );
    if (primary.length < 2) {
      setReport({
        coverage: 0,
        maxGap: 0,
        closed: false,
        slitViolations: 0,
        verdict: "open",
        pendingBand: null,
        reasons: ["粗频段试听需要两件主声源同时在板上"],
      });
      return;
    }
    const item = PLATE_ITEMS.find((v) => v.id === primary[0].itemId)!;
    const center = item.bands[primary[0].bandIndex];
    const band = { lo: center - 40, hi: center + 40 };
    const r = evaluateBand(
      (f) =>
        toSources(placements).map((s) =>
          s.itemId === ITEM_A.id || s.itemId === ITEM_B.id
            ? { ...s, freq: f }
            : s,
        ),
      TARGET,
      SEEDS,
      band,
    );
    setReport(r);
    audio.play(shownSources);
  };

  const listen = () => audio.play(shownSources);
  const loadReference = () => {
    setPlacements(structuredClone(WIN_PLACEMENT));
    setReport(null);
    setPreview(null);
    setIllegal(false);
  };
  const clearPlate = () => {
    setPlacements([]);
    setReport(null);
    setPreview(null);
    setIllegal(false);
  };
  const loadFailDemo = () => {
    const moved = structuredClone(WIN_PLACEMENT).map((p) =>
      p.itemId === FAIL_MOVE.itemId
        ? { ...p, x: p.x + FAIL_MOVE.dx, y: p.y + FAIL_MOVE.dy }
        : p,
    );
    setPlacements(moved);
    setPreview(null);
    setReport(settle(toSources(moved), TARGET, SEEDS));
  };

  const placedIds = placements.map((p) => p.itemId);
  const draggingItem = draggingId
    ? PLATE_ITEMS.find((v) => v.id === draggingId)
    : null;

  return (
    <section className="chladni-panel card">
      <div className="card-heading">
        <div>
          <div className="eyebrow">声振雕像 / CHLADNI PLATE</div>
          <h2>细沙闭合轮廓</h2>
        </div>
        <span className="direction-readout mono">
          {placements.length}/{MAX_ITEMS} 件
        </span>
      </div>

      <div className="plate-wrap" ref={canvasWrap}>
        <PlateCanvas
          sources={sources}
          items={PLATE_ITEMS}
          placed={(preview ? preview.placements : placements).map((p) => ({
            itemId: p.itemId,
            x: p.x,
            y: p.y,
          }))}
          target={TARGET}
          preview={preview?.grid ?? null}
          draggingId={draggingId}
          onPointerDown={beginDrag}
        />
        {draggingItem && (
          <div className="preview-banner">
            预览中 · {draggingItem.name}：松手只提交位置，点「确认结算」才固化沙纹
          </div>
        )}
        {illegal && !draggingId && (
          <div className="preview-banner warn">
            该位置压到锁缝或与其他物品重叠，已回弹
          </div>
        )}
      </div>

      <div className="plate-legend">
        <span><i className="ridge" /> 积沙节线</span>
        <span><i className="slit" /> 锁缝（不可积沙）</span>
        <span><i className="target" /> 目标轮廓</span>
      </div>

      <div className="item-tray">
        {PLATE_ITEMS.map((item) => {
          const used = placedIds.includes(item.id);
          return (
            <button
              key={item.id}
              disabled={used || placements.length >= MAX_ITEMS}
              onClick={() => addItem(item.id)}
              className="tray-item"
            >
              <i style={{ background: item.color }} />
              {item.name}
              {used ? "（已在板上）" : " · 放上板"}
            </button>
          );
        })}
      </div>

      <div className="band-controls">
        {placements.map((p) => {
          const item = PLATE_ITEMS.find((v) => v.id === p.itemId)!;
          return (
            <label key={p.itemId} className="band-row">
              <span style={{ color: item.color }}>{item.name}</span>
              <select
                value={p.bandIndex}
                onChange={(e) => changeBand(p.itemId, Number(e.target.value))}
              >
                {item.bands.map((f, i) => (
                  <option key={f} value={i}>
                    {f - 40}–{f + 40}Hz（中心 {f}Hz）
                  </option>
                ))}
              </select>
            </label>
          );
        })}
      </div>

      <div className="plate-actions">
        <button className="primary-action" onClick={confirm}>
          ✓ 确认结算
        </button>
        <button onClick={listen}>♫ 试听当前摆法</button>
        <button onClick={trialBand}>♫ 粗频段试听</button>
        <button onClick={loadFailDemo}>载入失败教学</button>
        <button onClick={loadReference}>载入参考摆法</button>
        <button onClick={clearPlate}>清空板</button>
      </div>

      {report && <ReportCard report={report} />}

      <p className="caption">
        拖动只渲染预览沙纹，不改已结算形状；确认失败时物品归还托盘并给出沙纹解释。
        单件只能描出自己的节线环，两件同频且相位匹配时，零曲线在衔接区重连成目标花生轮廓。
      </p>
      <ul className="slit-list mono">
        {PLATE_SLITS.map((s) => (
          <li key={s.id}>
            {s.id}：({s.a.x},{s.a.y}) → ({s.b.x},{s.b.y})
          </li>
        ))}
      </ul>
    </section>
  );
}

function ReportCard({ report }: { report: SandReport }) {
  const tone =
    report.verdict === "closed"
      ? "ok"
      : report.verdict === "uncertain"
        ? "warn"
        : "bad";
  return (
    <div className={`report-card ${tone}`}>
      <div className="report-head">
        <b>
          {report.verdict === "closed"
            ? "轮廓闭合，雕像显形"
            : report.verdict === "uncertain"
              ? "频率精度不足 · 待确认"
              : "结算失败：轮廓不连续"}
        </b>
        <span className="mono">
          覆盖 {(report.coverage * 100).toFixed(1)}% · 断口 {report.maxGap} · 缝{" "}
          {report.slitViolations}
        </span>
      </div>
      <ul>
        {report.reasons.map((r, i) => (
          <li key={i}>{r}</li>
        ))}
      </ul>
      {report.pendingBand && (
        <div className="pending-band mono">
          待确认区间：{report.pendingBand.lo}–{report.pendingBand.hi}Hz
          <br />
          请把两件主声源切到包含该区间的更窄频段后重新确认
        </div>
      )}
      {report.verdict === "open" && (
        <p className="explain">
          沙纹解释：挪动单件改变了两源到衔接区的波程差。波程差接近 π 的奇数倍时，
          两件声源在交点反相相消，原本相连的零曲线被撕开断口；移回同相位置后断口重新焊合。
        </p>
      )}
    </div>
  );
}
