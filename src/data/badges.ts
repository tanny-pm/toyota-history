// パワートレイン／駆動方式バッジの体系の単一の正。
// 語彙（Powertrain / DriveLayout の値）・表示ラベル・色をここだけで定義し、
// lineageModel（インライン CSS 文字列）とコンポーネント（凡例）の両方がここから読む。
// 色はトヨタレッドを避ける（レッドは「現行」バッジ専用のため）。

/** パワートレイン（1世代に複数ありうる。並び順＝電動化の段階） */
export const POWERTRAINS = [
  { id: "gas", short: "GAS", label: "ガソリン", color: "#7A7C7F" },
  { id: "diesel", short: "DSL", label: "ディーゼル", color: "#4A4C4F" },
  { id: "lpg", short: "LPG", label: "LPG", color: "#B08A2E" },
  { id: "hev", short: "HEV", label: "ハイブリッド", color: "#2E8B6B" },
  { id: "phev", short: "PHEV", label: "プラグインHV", color: "#2F7D9B" },
  { id: "bev", short: "BEV", label: "電気（BEV）", color: "#2B5FA8" },
  { id: "fcev", short: "FCEV", label: "燃料電池（FCEV）", color: "#6B4E9B" },
] as const;

/** 駆動方式（1世代に複数ありうる。並び順＝表示順） */
export const DRIVES = [
  { id: "FF", label: "前輪駆動（FF）" },
  { id: "FR", label: "後輪駆動（FR）" },
  { id: "MR", label: "ミッドシップ（MR）" },
  { id: "RR", label: "リアエンジン（RR）" },
  { id: "4WD", label: "四輪駆動（4WD）" },
] as const;

export type Powertrain = (typeof POWERTRAINS)[number]["id"];
export type DriveLayout = (typeof DRIVES)[number]["id"];

const PT_BY_ID = new Map(POWERTRAINS.map((p) => [p.id as string, p]));
const DR_BY_ID = new Map(DRIVES.map((d) => [d.id as string, d]));

/** 既知のパワートレイン id か（データ整合検査に使う） */
export const isPowertrain = (v: unknown): v is Powertrain =>
  typeof v === "string" && PT_BY_ID.has(v);

/** 既知の駆動方式 id か（データ整合検査に使う） */
export const isDriveLayout = (v: unknown): v is DriveLayout =>
  typeof v === "string" && DR_BY_ID.has(v);

export const powertrainMeta = (id: Powertrain) => PT_BY_ID.get(id)!;
export const driveMeta = (id: DriveLayout) => DR_BY_ID.get(id)!;

/** 表示順（POWERTRAINS / DRIVES の並び）に整列する。データ側の順序ゆれを吸収する */
const orderBy = <T extends string>(order: readonly { id: string }[], ids: readonly T[]): T[] =>
  [...ids].sort((a, b) => order.findIndex((o) => o.id === a) - order.findIndex((o) => o.id === b));

export const sortPowertrains = (ids: readonly Powertrain[]) => orderBy(POWERTRAINS, ids);
export const sortDrives = (ids: readonly DriveLayout[]) => orderBy(DRIVES, ids);
