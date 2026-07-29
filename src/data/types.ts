// data/ 配下の JSON（データ層）の型定義。
// buildLineageView() はこれらを入力に受け取り、描画用の LineageView を組み立てる。
// レイヤは3つ: 系譜（手書き）/ 現行車種マニフェスト＋列定義（手書き）/ 諸元（機械生成）。

import type { DriveLayout, Powertrain } from "./badges";
import type { CategoryId } from "./categories";

// ---- 系譜レイヤ（手書き: data/genealogy.json） ----

export type NameplateStatus = "active" | "discontinued";

export interface Nameplate {
  /** ネームプレート名。識別子も兼ね、派生の derivativeOf 参照に使う */
  label: string;
  /** 補足ラベル（例: "1966–現行" / "派生 / カローラ"） */
  sub: string;
  /** 樹形図のカテゴリ（グループ分割の所属先）。categories.ts の CategoryId のいずれか */
  category: CategoryId;
  status: NameplateStatus;
  /**
   * 販売終了の年（status=discontinued のとき）。最終世代のノードからこの年まで
   * レーンを伸ばし、終端に「YYYY年 販売終了」の印を打つのに使う。
   */
  endYear?: number;
  /** 現行世代の年（status=active のとき）。現行ノードの強調に使う */
  currentYear?: number;
  /** 派生元ネームプレートの label（派生系統のとき） */
  derivativeOf?: string;
  /** 派生が親から枝分かれした年（derivativeOf とセット） */
  branchYear?: number;
  /** 世代の年リスト（左→右に並ぶノード） */
  generations: number[];
  /**
   * 世代ごとのパワートレイン（キー = generations の年を文字列化）。
   * 1世代に複数の設定がありうるため配列。語彙は badges.ts の POWERTRAINS。
   */
  powertrains?: Record<string, Powertrain[]>;
  /**
   * 世代ごとの駆動方式（キー = generations の年を文字列化）。
   * 配列の先頭が代表値で、樹形図ノードにはこれだけを表示する。語彙は badges.ts の DRIVES。
   */
  drive?: Record<string, DriveLayout[]>;
  /**
   * 世代ごとの解説文（キー = generations の年を文字列化）。
   * ノードクリック時の詳細パネルに表示するプロトタイプ用のダミー文。任意。
   */
  overviews?: Record<string, string>;
  /**
   * 世代ごとの写真（キー = generations の年を文字列化）。CC ライセンス画像のみ。
   * 樹形図ノードの小画像と詳細パネルの中サイズ写真に使う。無い世代はシルエット表示にフォールバック。任意。
   */
  images?: Record<string, VehicleImage>;
}

/** 世代の写真1枚とその出典。CC ライセンスの再利用可能画像のみを収録する。 */
export interface VehicleImage {
  /** 画像パス。public/ 配下からの相対（例: "vehicles/2000gt-1967.jpg"）。表示時に BASE_URL を前置する */
  src: string;
  /** クレジット表記（撮影者・提供元） */
  credit: string;
  /** ライセンス名（例: "CC BY-SA 4.0", "CC BY 2.0", "Public domain"） */
  license: string;
  /** 出典ページの URL */
  sourceUrl: string;
}

export interface Genealogy {
  /** 縦の並び順（配列順＝上→下）。派生は親の直上に置く慣習 */
  nameplates: Nameplate[];
}

// ---- 諸元の列定義＋現行車種マニフェスト（手書き: data/lineup.json） ----

export type SpecKind = "text" | "number" | "range";

export interface SpecColumn {
  /** specs 値のキー（VehicleSpecs のキーと一致） */
  key: string;
  /** 表示ラベル */
  label: string;
  kind: SpecKind;
  /** 単位（number/range のとき、表示時に付与） */
  unit?: string;
  /** 列内で最大/最小をハイライトするか（number のみ有効） */
  compare?: boolean;
  /** 表示上まとめる列グループ名（例: 全長/全幅/全高 → "寸法"） */
  group?: string;
}

export interface LineupVehicle {
  /** 車種名（specs のキーと一致させる） */
  name: string;
  /** 行の補足ラベル（ボディタイプの短縮など） */
  type: string;
  /** toyota.jp の車種スラッグ（例: "crowncrossover"）。パイプラインが公式諸元 PDF の取得に使う */
  modelSlug: string;
  /** 抽出対象の世代。記事内で対象世代を特定し、表示にも使う（例: "2022年 / 16代目"） */
  targetGen: string;
}

export interface Lineup {
  /** 諸元表の列定義（順序＝表示順） */
  columns: SpecColumn[];
  /** 比較表に載せる現行車種（系譜とは独立にキュレーション） */
  vehicles: LineupVehicle[];
}

// ---- 諸元（機械生成: data/specs.json） ----

export interface PriceRange {
  min: number;
  max: number;
}

/**
 * 1車種の諸元。キーは Lineup.columns の key に対応。
 * 値の型は列の kind に従う: text=string / number=number / range=PriceRange。
 * 単位はセルに持たず列定義（SpecColumn.unit）側に一元化する。
 * 発売年・世代は諸元に含めない（LineupVehicle.targetGen から引く）。
 */
export type VehicleSpecs = Record<string, string | number | PriceRange>;

/** 車種名（LineupVehicle.name）→ 諸元 */
export type Specs = Record<string, VehicleSpecs>;

// ---- 世代別の主要寸法（手書き相当の生成データ: data/genspecs.json） ----

/**
 * 1世代ぶんの主要寸法。全世代ぶんの公式諸元は存在しない（toyota.jp の PDF は現行のみ）ため、
 * この層は水準B の生成データで、出典を持たない推定値である。
 * 公式値がある現行世代は specs.json 側が優先される（GenSpecs はフォールバックと差分計算に使う）。
 * 単位は length/width/height/wheelbase=mm、weight=kg。欠損は undefined で表す。
 */
export interface GenerationSpecs {
  length?: number;
  width?: number;
  height?: number;
  wheelbase?: number;
  weight?: number;
}

/** ネームプレート名 → 世代の年（文字列）→ 主要寸法 */
export type GenSpecs = Record<string, Record<string, GenerationSpecs>>;
