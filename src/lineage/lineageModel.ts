// 「系譜ビューア.dc.html」(Claude Design) の renderVals() を TypeScript へ移植したもの。
// データはベタ書きせず data/*.json（Genealogy / Lineup / Specs）を引数に受け取り、
// レイアウト計算（タイムライン座標・SVG コネクタ・grid 列幅・諸元の最大/最小ハイライト）
// と完成済みインライン CSS 文字列の生成だけを担う純粋・決定的な関数。
// スタイル文字列はデザインモックのものをそのまま再現している。
//
// 樹形図はカテゴリ別の「自己完結サブトラック」に分割される（categories.ts の順）。
// 各グループは自前の SVG・自前の高さ・グループローカル y 座標を持ち、
// x 軸（xFor / ticks / trackW）だけを全グループで共有して年代を縦に揃える。
// これにより折りたたみ（コンポーネント側の UI 関心）でグループをまたぐ座標再計算が
// 不要になり、buildLineageView は折りたたみ状態から独立した純粋関数のまま保てる。

import {
  type DriveLayout,
  type Powertrain,
  driveMeta,
  powertrainMeta,
  sortDrives,
  sortPowertrains,
} from "../data/badges";
import { CATEGORIES, type CategoryId } from "../data/categories";
import type {
  GenSpecs,
  GenerationSpecs,
  Genealogy,
  Lineup,
  Nameplate,
  PriceRange,
  SpecColumn,
  Specs,
  VehicleImage,
  VehicleSpecs,
} from "../data/types";

export interface LabelItem {
  name: string;
  sub: string;
  color: string;
  subStyle: string;
  style: string;
}

export interface Tick {
  label: string;
  lineStyle: string;
  labelStyle: string;
}

export interface TreeNode {
  /** ネームプレート名（例: "カローラ"）。詳細パネルの識別・見出しに使う */
  label: string;
  /** この世代の年。label と組で1ノードを一意に識別する */
  year: number;
  genLabel: string;
  isCurrent: boolean;
  /** 世代ごとの解説文（genealogy.json の overviews 由来。無い場合あり） */
  overview?: string;
  /** 世代ごとの写真（genealogy.json の images 由来。無ければシルエット表示） */
  image?: VehicleImage;
  /** 上記写真のノード用サムネイル（scripts/make-thumbs.mjs が生成する縮小版）のパス */
  imageThumb?: string;
  /** この世代のパワートレイン（表示順に整列済み。データ未設定なら空） */
  powertrains: Powertrain[];
  /** この世代の駆動方式（表示順に整列済み。データ未設定なら空） */
  drives: DriveLayout[];
  /** この世代の主要寸法と前世代からの差分（詳細パネル用。全世代に付く） */
  genSpecRows: GenSpecRow[];
  /** genSpecRows に推定値（非公式）が含まれるか。パネルの注記出し分けに使う */
  hasEstimatedSpecs: boolean;
  silColor: string;
  thumbStyle: string;
  genStyle: string;
  /** ノード下部のバッジ行（最大2段に折り返す）のコンテナ */
  badgeRowStyle: string;
  /** ノードに出す駆動方式の代表値（drives の先頭）。空なら描画しない */
  driveBadgeLabel: string;
  driveBadgeStyle: string;
  /** ノード内のパワートレインバッジ（文字入り）。powertrains と同じ並び */
  ptBadges: Badge[];
  style: string;
}

/**
 * 詳細パネルに出す主要寸法1行。全世代ぶん出せるのは genspecs.json（水準B の推定値）が
 * 全世代を埋めているため。公式諸元（specs.json）に同じ値があればそちらを優先し official=true にする。
 */
export interface GenSpecRow {
  /** 表示ラベル（例: "全長"） */
  label: string;
  /** 単位付きの値（例: "4,930 mm"）。値が無ければ空 */
  text: string;
  /** 前世代からの差分（例: "+20" / "−15"）。初代・欠損時は空 */
  delta: string;
  deltaStyle: string;
  /** 公式諸元由来か（false は推定値。パネル側で注記を出す） */
  official: boolean;
}

/** 文字入りバッジ1つ分（詳細パネル・諸元表で使う） */
export interface Badge {
  label: string;
  /** ツールチップ用の正式名（例: "ハイブリッド"） */
  title: string;
  style: string;
}

export type Connector =
  | {
      kind: "line";
      x1: number;
      y1: number;
      x2: number;
      y2: number;
      stroke: string;
      strokeWidth: number;
      strokeLinecap: string;
    }
  | { kind: "path"; d: string; stroke: string; strokeWidth: number; strokeDasharray: string }
  | { kind: "circle"; cx: number; cy: number; r: number; fill: string };

/** 廃番レーンの終端に打つ印（丸＋「YYYY年 販売終了」） */
export interface EndMark {
  /** ネームプレート名（キー用） */
  label: string;
  /** 表示テキスト（例: "2001年 販売終了"） */
  text: string;
  dotStyle: string;
  textStyle: string;
}

/** カテゴリ1つ分の自己完結サブトラック（縦積みされる単位＝折りたたみの単位） */
export interface LineageGroup {
  id: CategoryId;
  title: string;
  /** このグループに属するネームプレート数（見出しに表示） */
  count: number;
  labelColStyle: string;
  labels: LabelItem[];
  ticks: Tick[];
  nodes: TreeNode[];
  connectors: Connector[];
  /** 廃番レーンの終端印（現行のみのグループでは空） */
  endMarks: EndMark[];
  /** 全グループ共有の幅（年代を縦に揃えるため） */
  trackW: number;
  /** このグループ固有の高さ */
  trackH: number;
  trackStyle: string;
}

export interface SpecCol {
  label: string;
  num?: boolean;
  headStyle: string;
}

export interface Cell {
  text: string;
  /** 文字ではなくバッジで見せるセル（パワトレ・駆動の合成列）。空なら text を描く */
  badges: Badge[];
  tag: string;
  tagStyle: string;
  textStyle: string;
  style: string;
}

export interface VehicleRow {
  name: string;
  type: string;
  silColor: string;
  cells: Cell[];
  rowStyle: string;
  vehStyle: string;
  thumbStyle: string;
}

export interface LineageView {
  /** 全グループ共有の時間軸メタ（テスト・デバッグ用） */
  axis: { Y0: number; Y1: number; trackW: number };
  /** カテゴリ別サブトラック（CATEGORIES 順、空カテゴリは含まない） */
  groups: LineageGroup[];
  specCols: SpecCol[];
  vehicleRows: VehicleRow[];
  compareHeadStyle: string;
  headVehStyle: string;
}

// tokens.css の @theme と同じ色。色を変える場合は両方を更新すること。
const RED = "#EB0A1E",
  GREY9 = "#1A1B1C",
  GREY6 = "#58595B",
  GREY4 = "#9A9C9F",
  GREY3 = "#BDBEC0",
  GREY2 = "#D9DADC",
  GREY1 = "#ECECED",
  GREY05 = "#F5F5F6";

// ---- レイアウト定数（グループ幾何で共有） ----
const NODE_H = 86, // 文字入りバッジ2段ぶんを含む高さ（旧60）
  CEN = 43, // ノード上端からの中心オフセット（= NODE_H / 2）
  START = 46, // グループ内 先頭ノードの top
  TIGHT = 100, // 派生とその親の縦間隔（詰め。NODE_H より大きく保つこと）
  LOOSE = 126; // 系統グループ間の縦間隔（余白）
const AXIS = 34, // 年目盛り帯の高さ
  NODE_W = 80, // ノード幅。文字入りバッジを収めるため拡幅（PX とセットで調整すること）
  BADGE_AREA_H = 25, // バッジ2段ぶん（1段11px＋段間3px）。1段の世代は上下中央に寄る
  END_LABEL_W = 96; // 「YYYY年 販売終了」注記の想定幅（右端でのはみ出し判定用）

// 数値の表示整形（桁区切り。小数は保持）。例: 2850 → "2,850" / 22.4 → "22.4"
const fmtNum = (n: number) => n.toLocaleString("ja-JP");

// 中サイズ写真のパスから、ノード用サムネイル（scripts/make-thumbs.mjs が
// public/vehicles/thumb/ に同名で吐く縮小版）のパスを導く。
// 例: "vehicles/crown-1955.jpg" → "vehicles/thumb/crown-1955.jpg"
const thumbPath = (image: VehicleImage | undefined) =>
  image && image.src.replace(/^vehicles\//, "vehicles/thumb/");

// 詳細パネルに出す主要寸法の並びと単位（genspecs.json / specs.json の共通キー）。
const GEN_SPEC_FIELDS = [
  { key: "length", label: "全長", unit: "mm" },
  { key: "width", label: "全幅", unit: "mm" },
  { key: "height", label: "全高", unit: "mm" },
  { key: "wheelbase", label: "ホイールベース", unit: "mm" },
  { key: "weight", label: "車両重量", unit: "kg" },
] as const;

/**
 * 1世代ぶんの主要寸法行を組む。前世代の同項目との差分を ± で添える。
 * official（specs.json の公式値）があればそれを優先し、無ければ genspecs の推定値を使う。
 */
function buildGenSpecRows(
  cur: GenerationSpecs | undefined,
  prev: GenerationSpecs | undefined,
  official: VehicleSpecs | undefined,
): GenSpecRow[] {
  return GEN_SPEC_FIELDS.map(({ key, label, unit }) => {
    const off = official?.[key];
    const isOfficial = typeof off === "number";
    const value = isOfficial ? off : cur?.[key];
    const before = prev?.[key];
    // 差分は「同じ項目が両世代にある」ときだけ。−は U+2212（数字と並べたときの見栄え）。
    const diff = typeof value === "number" && typeof before === "number" ? value - before : null;
    return {
      label,
      text: typeof value === "number" ? `${fmtNum(value)} ${unit}` : "",
      delta:
        diff == null || diff === 0
          ? diff === 0
            ? "±0"
            : ""
          : `${diff > 0 ? "+" : "−"}${fmtNum(Math.abs(diff))}`,
      deltaStyle: `font-size:11px;font-weight:700;color:${GREY4};letter-spacing:0.01em;white-space:nowrap`,
      official: isOfficial,
    };
  });
}

// バッジの寸法。"compact" は樹形図ノード内（幅が限られるので一回り小さい）。
const BADGE_SIZE = {
  normal: { font: 10, pad: "2px 7px", padOutline: "1px 6px", border: 1.5 },
  compact: { font: 8, pad: "2px 4.5px", padOutline: "1px 3.5px", border: 1 },
} as const;
type BadgeSize = keyof typeof BADGE_SIZE;

/**
 * パワートレインの文字入りバッジ（塗りつぶし＝badges.ts の色）。
 * GAS / HEV のような略称を出すので、色を覚えていなくてもバッジ単体で読める。
 */
export const powertrainBadges = (
  ids: readonly Powertrain[],
  size: BadgeSize = "normal",
  opacity = 1,
): Badge[] => {
  const z = BADGE_SIZE[size];
  return sortPowertrains(ids).map((id) => {
    const m = powertrainMeta(id);
    return {
      label: m.short,
      title: m.label,
      style:
        `display:inline-flex;align-items:center;font-size:${z.font}px;font-weight:800;letter-spacing:0.02em;` +
        `line-height:1;color:#fff;background:${m.color};padding:${z.pad};opacity:${opacity};` +
        `border-radius:var(--radius-pill);white-space:nowrap`,
    };
  });
};

/** 駆動方式の文字入りバッジ（色は持たせず枠線のみ。色はパワトレ側の語彙に取っておく） */
export const driveBadges = (
  ids: readonly DriveLayout[],
  size: BadgeSize = "normal",
  color = GREY6,
  borderColor = GREY3,
): Badge[] => {
  const z = BADGE_SIZE[size];
  return sortDrives(ids).map((id) => ({
    label: id,
    title: driveMeta(id).label,
    style:
      `display:inline-flex;align-items:center;font-size:${z.font}px;font-weight:800;letter-spacing:0.02em;` +
      `line-height:1;color:${color};background:#fff;border:${z.border}px solid ${borderColor};` +
      `padding:${z.padOutline};border-radius:var(--radius-pill);white-space:nowrap`,
  }));
};

/**
 * カテゴリ1つ分のサブトラックを組む。縦位置・ラベル・ノード・コネクタ・目盛りを
 * グループローカル座標で算出する。x 軸（xFor / Y0 / Y1 / trackW）は呼び出し側から
 * 共有で受け取り、全グループで年代を縦に揃える。
 */
function buildGroupTrack(
  id: CategoryId,
  title: string,
  members: Nameplate[],
  xFor: (y: number) => number,
  Y0: number,
  Y1: number,
  trackW: number,
  genspecs: GenSpecs,
  /** その世代に公式諸元（specs.json）があれば返す。無ければ undefined */
  officialFor: (label: string, year: number) => VehicleSpecs | undefined,
): LineageGroup {
  // ---- 縦位置レイアウト（グループ内ローカル） ----
  // 派生（derivativeOf）は配列上で親の直上に置く慣習。
  // 「派生→その親」の間は詰め、系統グループの境界には余白を入れる。
  const ys: number[] = [];
  members.forEach((np, i) => {
    if (i === 0) {
      ys.push(START);
      return;
    }
    const prev = members[i - 1];
    // 直前が派生で、その親が今の行なら詰める（派生は親の直上・同一カテゴリ内）
    const isParentOfPrev = prev.derivativeOf != null && prev.derivativeOf === np.label;
    ys.push(ys[i - 1] + (isParentOfPrev ? TIGHT : LOOSE));
  });
  const yByLabel = new Map(members.map((np, i) => [np.label, ys[i]]));
  const trackH = ys[ys.length - 1] + NODE_H + 34;

  // ---- 目盛り（1年ごと・グループ高さに合わせる） ----
  const ticks: Tick[] = [];
  for (let y = Y0; y <= Y1; y++) {
    const x = xFor(y);
    const isNow = y === Y1;
    const decade = y % 10 === 0;
    ticks.push({
      label: isNow ? "現在" : String(y),
      lineStyle: `position:absolute;top:${AXIS}px;left:${x}px;width:1px;height:${trackH - AXIS}px;background:${isNow ? "rgba(235,10,30,0.18)" : decade ? GREY1 : GREY05};z-index:0`,
      labelStyle: `position:absolute;top:13px;left:${x}px;transform:translateX(-50%);font-size:9px;font-weight:${isNow || decade ? 700 : 500};color:${isNow ? RED : decade ? GREY6 : GREY3};letter-spacing:0;white-space:nowrap`,
    });
  }

  // ---- ネームプレート列（固定） ----
  const labelColStyle = `position:relative;width:132px;flex:none;background:${GREY05};border-right:1px solid ${GREY2};height:${trackH}px`;
  const labels: LabelItem[] = members.map((np, i) => ({
    name: np.label,
    sub: np.sub,
    color: np.status === "discontinued" ? GREY4 : GREY9,
    subStyle: `display:block;margin-top:3px;font-size:10px;font-weight:500;color:${GREY4}`,
    style: `position:absolute;top:${ys[i] + 6}px;left:0;width:132px;padding:0 14px;height:${NODE_H}px;display:flex;flex-direction:column;justify-content:center`,
  }));

  // ---- ノード ----
  const nodes: TreeNode[] = [];
  members.forEach((np, i) => {
    const top = ys[i];
    np.generations.forEach((year, gi) => {
      const x = xFor(year);
      const isCurrent = np.status === "active" && np.currentYear === year;
      let border: string, gc: string, sil: string, thumbBg: string, shadow: string;
      if (np.status === "discontinued") {
        border = `1.5px solid ${GREY2}`;
        gc = GREY4;
        sil = GREY3;
        thumbBg = GREY05;
        shadow = "0 1px 2px rgba(0,0,0,0.05)";
      } else if (isCurrent) {
        border = `1.5px solid ${RED}`;
        gc = RED;
        sil = RED;
        thumbBg = "#fdeef0";
        shadow = "0 4px 14px rgba(235,10,30,0.22)";
      } else {
        border = `1.5px solid ${GREY3}`;
        gc = GREY9;
        sil = GREY6;
        thumbBg = GREY1;
        shadow = "0 1px 3px rgba(0,0,0,0.07)";
      }
      // バッジ（世代ごと）。廃番世代は色を弱めて過去であることを保つ。
      const powertrains = sortPowertrains(np.powertrains?.[String(year)] ?? []);
      const drives = sortDrives(np.drive?.[String(year)] ?? []);
      const dim = np.status === "discontinued" ? 0.55 : 1;
      const dimBorder = np.status === "discontinued" ? GREY2 : GREY3;

      // 主要寸法と前世代差分（gi=0 の初代は比較対象が無いので差分は空になる）
      const byYear = genspecs[np.label];
      const genSpecRows = buildGenSpecRows(
        byYear?.[String(year)],
        gi > 0 ? byYear?.[String(np.generations[gi - 1])] : undefined,
        officialFor(np.label, year),
      );

      nodes.push({
        label: np.label,
        year,
        genLabel: gi + 1 + "代目",
        isCurrent,
        overview: np.overviews?.[String(year)],
        image: np.images?.[String(year)],
        imageThumb: thumbPath(np.images?.[String(year)]),
        powertrains,
        drives,
        genSpecRows,
        hasEstimatedSpecs: genSpecRows.some((r) => r.text !== "" && !r.official),
        silColor: sil,
        thumbStyle: `width:100%;height:26px;background:${thumbBg};border-radius:5px;display:flex;align-items:center;justify-content:center;margin-bottom:5px`,
        genStyle: `font-size:10px;font-weight:700;color:${gc};letter-spacing:0.01em;line-height:1`,
        badgeRowStyle:
          `display:flex;flex-wrap:wrap;align-items:center;align-content:center;justify-content:center;` +
          `gap:3px;margin-top:4px;height:${BADGE_AREA_H}px;width:100%`,
        // ノードは幅が足りないので駆動方式は代表値（先頭）1つだけ。全量は詳細パネルで見せる。
        driveBadgeLabel: drives[0] ?? "",
        driveBadgeStyle: driveBadges(drives.slice(0, 1), "compact", gc, dimBorder)[0]?.style ?? "",
        ptBadges: powertrainBadges(powertrains, "compact", dim),
        style:
          `position:absolute;top:${top}px;left:${x - NODE_W / 2}px;width:${NODE_W}px;height:${NODE_H}px;box-sizing:border-box;padding:6px 6px 7px;` +
          `display:flex;flex-direction:column;align-items:center;justify-content:center;` +
          `background:#fff;border:${border};border-radius:11px;z-index:2;box-shadow:${shadow};` +
          `transition:transform var(--duration-base) var(--ease-standard),box-shadow var(--duration-base) var(--ease-standard);cursor:pointer`,
      });
    });
  });

  // ---- コネクタ ----
  const connectors: Connector[] = [];
  const endMarks: EndMark[] = [];
  members.forEach((np, i) => {
    const xs = np.generations.map(xFor);
    const y = ys[i] + CEN;
    const laneCol = np.status === "discontinued" ? GREY2 : GREY4;
    // レーンは最終世代のノードで切らない。廃番は販売終了の年まで、現行は「現在」まで
    // 伸ばす（いまも売られていることが読み取れ、後発の派生の分岐点も親レーンに載る）。
    const endYear = np.status === "discontinued" ? np.endYear : undefined;
    const xEnd = endYear != null ? xFor(endYear) : xFor(Y1);
    connectors.push({
      kind: "line",
      x1: xs[0],
      y1: y,
      x2: xEnd,
      y2: y,
      stroke: laneCol,
      strokeWidth: 3,
      strokeLinecap: "round",
    });
    if (endYear != null) {
      // 終端の丸＋注記。右端に近いレーンは注記が軌道からはみ出すので左側へ回す。
      const flip = xEnd + END_LABEL_W > trackW;
      endMarks.push({
        label: np.label,
        text: `${endYear}年 販売終了`,
        dotStyle: `position:absolute;top:${y - 4}px;left:${xEnd - 4}px;width:8px;height:8px;border-radius:50%;background:${GREY4};z-index:2`,
        textStyle:
          `position:absolute;top:${y - 7}px;${flip ? `right:${trackW - xEnd + 10}px` : `left:${xEnd + 10}px`};` +
          `font-size:10px;font-weight:700;color:${GREY6};letter-spacing:0.01em;white-space:nowrap;z-index:2`,
      });
    }
    // 派生系統: 親レーンから枝分かれ年で分岐する破線＋分岐点。
    // 親が同一グループ内にいる場合のみ描く（別カテゴリの派生は独立レーンへ縮退）。
    const parentY = np.derivativeOf != null ? yByLabel.get(np.derivativeOf) : undefined;
    if (np.branchYear != null && parentY != null) {
      const bx = xFor(np.branchYear);
      const py = parentY + CEN;
      connectors.push({
        kind: "path",
        d: `M ${bx} ${py} L ${bx} ${y}`,
        stroke: GREY4,
        strokeWidth: 2,
        strokeDasharray: "4 4",
      });
      connectors.push({ kind: "circle", cx: bx, cy: py, r: 3, fill: GREY4 });
    }
  });

  const trackStyle = `position:relative;width:${trackW}px;height:${trackH}px;background:#fff`;

  return {
    id,
    title,
    count: members.length,
    labelColStyle,
    labels,
    ticks,
    nodes,
    connectors,
    endMarks,
    trackW,
    trackH,
    trackStyle,
  };
}

export function buildLineageView(
  genealogy: Genealogy,
  lineup: Lineup,
  specs: Specs,
  genspecs: GenSpecs,
  nowYear = 2026,
): LineageView {
  const nameplates = genealogy.nameplates;

  // 公式諸元（specs.json）は lineup の車種の targetGen 世代にだけ存在する。
  // その世代のノードでは推定値（genspecs）ではなくこちらを優先する。
  const officialByKey = new Map<string, VehicleSpecs>();
  for (const v of lineup.vehicles) {
    const np = nameplates.find((n) => n.label === v.name);
    const year = np?.currentYear ?? np?.generations[np.generations.length - 1];
    if (year != null && specs[v.name]) officialByKey.set(`${v.name}::${year}`, specs[v.name]);
  }
  const officialFor = (label: string, year: number) => officialByKey.get(`${label}::${year}`);

  // ---- 共有タイムライン幾何 ----
  const allYears = nameplates.flatMap((np) => np.generations);
  const Y0 = Math.min(...allYears),
    Y1 = Math.max(nowYear, ...allYears), // 右端＝「現在」（データが未来年を含んでも安全側）
    PAD = 60,
    PX = 42; // 1年あたりの px。最小の世代間隔（2年）でも NODE_W が衝突しない幅を確保する
  const xFor = (y: number) => PAD + (y - Y0) * PX;
  const trackW = xFor(Y1) + 70;

  // ---- カテゴリ別グループ化（CATEGORIES 順・配列内順序は保持） ----
  const groups: LineageGroup[] = [];
  for (const cat of CATEGORIES) {
    const members = nameplates.filter((np) => np.category === cat.id);
    if (members.length === 0) continue;
    groups.push(
      buildGroupTrack(cat.id, cat.title, members, xFor, Y0, Y1, trackW, genspecs, officialFor),
    );
  }

  // ---- 諸元比較表（車種=行 / 諸元=列） ----
  // 表示列 = lineup.columns（ボディタイプ→寸法3列→…→価格）に、
  // ボディタイプ直後へ「発売年・世代」（targetGen 由来の合成列）を差し込む。
  interface DispCol {
    key: string; // specs のキー。合成列は "__gen"
    label: string; // 単位付きの表示ラベル
    kind: SpecColumn["kind"];
    compare: boolean; // 数値の最大/最小ハイライト対象か
    width: number; // grid 列幅(px)
  }
  const GEN_KEY = "__gen";
  const BADGE_KEY = "__badges";

  // 諸元表のバッジ列は系譜レイヤ（genealogy.json）の現行世代から引く。
  // specs.json（PDF 由来の機械生成）にはスキーマを足さず、樹形図と同じ語彙で揃える。
  const npByLabel = new Map(nameplates.map((np) => [np.label, np]));
  const badgesForVehicle = (vehName: string): Badge[] => {
    const np = npByLabel.get(vehName);
    if (!np) return [];
    const year = String(np.currentYear ?? np.generations[np.generations.length - 1]);
    return [
      ...powertrainBadges(np.powertrains?.[year] ?? []),
      ...driveBadges(np.drive?.[year] ?? []),
    ];
  };
  const withUnit = (c: SpecColumn) =>
    (c.kind === "number" || c.kind === "range") && c.unit ? `${c.label} (${c.unit})` : c.label;
  const widthFor = (kind: SpecColumn["kind"]) =>
    kind === "range" ? 150 : kind === "number" ? 100 : 140;

  const dispCols: DispCol[] = [];
  lineup.columns.forEach((c, ci) => {
    dispCols.push({
      key: c.key,
      label: withUnit(c),
      kind: c.kind,
      compare: c.kind === "number" && c.compare === true,
      width: widthFor(c.kind),
    });
    // 先頭（ボディタイプ）の直後に発売年・世代とバッジ列を挿入
    if (ci === 0) {
      dispCols.push({
        key: GEN_KEY,
        label: "発売年・世代",
        kind: "text",
        compare: false,
        width: 128,
      });
      dispCols.push({
        key: BADGE_KEY,
        label: "パワトレ・駆動",
        kind: "text",
        compare: false,
        width: 168,
      });
    }
  });

  const specCols: SpecCol[] = dispCols.map((c) => ({
    label: c.label,
    num: c.kind === "number",
    headStyle: `padding:16px 14px;border-left:1px solid ${GREY2};font-size:11.5px;font-weight:700;color:${GREY6};display:flex;align-items:flex-end;line-height:1.35`,
  }));

  // 各セルの表示文字列を算出（発売年・世代は lineup、諸元は specs から）
  const cellText = (c: DispCol, vehName: string, targetGen: string): string => {
    if (c.key === GEN_KEY) return targetGen;
    if (c.key === BADGE_KEY) return "";
    const raw = specs[vehName]?.[c.key];
    if (raw == null) return "";
    if (c.kind === "range") {
      const p = raw as PriceRange;
      return `${fmtNum(p.min)}〜${fmtNum(p.max)}`;
    }
    if (c.kind === "number") return fmtNum(raw as number);
    return String(raw);
  };

  // 列ごとの最大/最小インデックス（compare 対象の数値列のみ）
  const colStats = dispCols.map((c) => {
    if (!c.compare) return null;
    let mx = -Infinity,
      mn = Infinity,
      maxI = -1,
      minI = -1;
    lineup.vehicles.forEach((v, i) => {
      const raw = specs[v.name]?.[c.key];
      if (typeof raw !== "number") return;
      if (raw > mx) {
        mx = raw;
        maxI = i;
      }
      if (raw < mn) {
        mn = raw;
        minI = i;
      }
    });
    if (mx === mn) return null;
    return { maxI, minI };
  });

  const GRID = `display:grid;grid-template-columns:200px ${dispCols.map((c) => c.width + "px").join(" ")}`;
  const compareHeadStyle = `${GRID};background:${GREY05};border-bottom:1px solid ${GREY2}`;
  const headVehStyle = `position:sticky;left:0;z-index:3;background:${GREY05};padding:16px 18px;font-size:12px;font-weight:700;letter-spacing:0.06em;color:${GREY4};display:flex;align-items:flex-end;border-right:1px solid ${GREY2}`;

  const vehicleRows: VehicleRow[] = lineup.vehicles.map((v, vi) => {
    const cells: Cell[] = dispCols.map((c, ci) => {
      const text = cellText(c, v.name, v.targetGen);
      const st = colStats[ci];
      const isMax = !!st && st.maxI === vi;
      const isMin = !!st && st.minI === vi;
      let bg = "transparent",
        tc = GREY9,
        tag = "",
        tagStyle = "";
      if (isMax) {
        bg = "#fdeef0";
        tc = RED;
        tag = "最大";
        tagStyle = `font-size:8.5px;font-weight:800;letter-spacing:0.04em;color:#fff;background:${RED};padding:1px 6px;border-radius:var(--radius-pill)`;
      } else if (isMin) {
        bg = GREY05;
        tc = GREY4;
        tag = "最小";
        tagStyle = `font-size:8.5px;font-weight:800;letter-spacing:0.04em;color:${GREY6};background:${GREY2};padding:1px 6px;border-radius:var(--radius-pill)`;
      }
      return {
        text,
        badges: c.key === BADGE_KEY ? badgesForVehicle(v.name) : [],
        tag,
        tagStyle,
        textStyle: `font-size:13.5px;font-weight:${isMax ? 700 : 500};color:${tc};letter-spacing:-0.01em`,
        style: `padding:14px 14px;border-left:1px solid ${GREY1};display:flex;align-items:center;flex-wrap:wrap;gap:7px;background:${bg}`,
      };
    });
    return {
      name: v.name,
      type: v.type,
      silColor: GREY6,
      cells,
      rowStyle: `${GRID};border-bottom:1px solid ${GREY1};background:#fff`,
      vehStyle: `position:sticky;left:0;z-index:2;background:#fff;padding:14px 18px;display:flex;align-items:center;gap:12px;border-right:1px solid ${GREY1}`,
      thumbStyle: `width:64px;height:40px;flex:none;background:${GREY1};border-radius:6px;display:flex;align-items:center;justify-content:center`,
    };
  });

  return {
    axis: { Y0, Y1, trackW },
    groups,
    specCols,
    vehicleRows,
    compareHeadStyle,
    headVehStyle,
  };
}
