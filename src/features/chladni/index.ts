export { ChladniPanel } from "./ui/ChladniPanel";
export { PlateCanvas } from "./ui/PlateCanvas";
export {
  PLATE,
  PLATE_SLITS,
  buildGrid,
  settle,
  evaluateBand,
  sampleTarget,
  contourSeeds,
  wavenumber,
} from "./model/physics";
export {
  PLATE_ITEMS,
  WIN_PLACEMENT,
  toSources,
  NODAL_RADIUS,
  CHLADNI_FREQ,
  MAX_ITEMS,
} from "./model/level";
export type {
  PlateItem,
  PlateSource,
  PlatePlacement,
  SandReport,
  VerdictKind,
} from "./model/types";
