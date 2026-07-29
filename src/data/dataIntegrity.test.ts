// データ層（data/*.json）の整合性テスト。
// 手書きレイヤ（genealogy / lineup）と機械生成レイヤ（specs）の結合を守る番人。
// 壊れたデータを静的 import でブラウザに持ち込む前に、npm test / CI で落とす。

import { describe, it, expect } from "vitest";
import genealogyData from "../../data/genealogy.json";
import genspecsData from "../../data/genspecs.json";
import lineupData from "../../data/lineup.json";
import specsData from "../../data/specs.json";
import type { GenSpecs, Genealogy, Lineup, Specs, PriceRange } from "./types";
import { isCategoryId } from "./categories";
import { isDriveLayout, isPowertrain } from "./badges";

const genealogy = genealogyData as unknown as Genealogy;
const lineup = lineupData as Lineup;
const specs = specsData as Specs;
const genspecs = genspecsData as unknown as GenSpecs;

// public/vehicles 配下の実ファイル一覧（"vehicles/xxx.jpg" 形式）。
// genealogy.json の images が指す先が実在するかを照合するために使う。
// node:fs を使わないのは @types/node に依存しないため（vite が解決する）。
const vehicleFiles = Object.keys(import.meta.glob("../../public/vehicles/**/*.jpg")).map((p) =>
  p.replace("../../public/", ""),
);

function isPriceRange(v: unknown): v is PriceRange {
  return (
    typeof v === "object" &&
    v !== null &&
    typeof (v as PriceRange).min === "number" &&
    typeof (v as PriceRange).max === "number"
  );
}

describe("系譜レイヤ（genealogy.json）", () => {
  const labels = new Set(genealogy.nameplates.map((n) => n.label));

  it("ネームプレートが1件以上ある", () => {
    expect(genealogy.nameplates.length).toBeGreaterThan(0);
  });

  it("label は一意", () => {
    expect(labels.size).toBe(genealogy.nameplates.length);
  });

  for (const n of genealogy.nameplates) {
    describe(`${n.label}`, () => {
      it("世代リストは非空・昇順・重複なし", () => {
        expect(n.generations.length).toBeGreaterThan(0);
        const sorted = [...n.generations].sort((a, b) => a - b);
        expect(n.generations).toEqual(sorted);
        expect(new Set(n.generations).size).toBe(n.generations.length);
      });

      it("status は active / discontinued のいずれか", () => {
        expect(["active", "discontinued"]).toContain(n.status);
      });

      it("category は既知のカテゴリ id である", () => {
        expect(isCategoryId(n.category), `${n.label} の category「${n.category}」は未知`).toBe(
          true,
        );
      });

      it("派生元(derivativeOf)は実在するネームプレートを指し、branchYear を伴う", () => {
        if (n.derivativeOf !== undefined) {
          expect(labels.has(n.derivativeOf)).toBe(true);
          expect(typeof n.branchYear).toBe("number");
        }
      });

      it("販売終了年(endYear)は廃番にのみ付き、最終世代より後である", () => {
        if (n.status === "discontinued") {
          expect(typeof n.endYear, `${n.label} に endYear が無い`).toBe("number");
          const last = n.generations[n.generations.length - 1];
          expect(
            n.endYear!,
            `${n.label} の endYear=${n.endYear} が最終世代 ${last} 以前`,
          ).toBeGreaterThan(last);
        } else {
          expect(n.endYear, `${n.label} は現行なのに endYear がある`).toBeUndefined();
        }
      });

      it("現行年(currentYear)は世代リストに含まれる", () => {
        if (n.currentYear !== undefined) {
          expect(n.generations).toContain(n.currentYear);
        }
      });

      it("powertrains は全世代を網羅し、既知の語彙・非空である", () => {
        const years = n.generations.map(String);
        expect(n.powertrains, `${n.label} に powertrains が無い`).toBeDefined();
        expect(Object.keys(n.powertrains!).sort()).toEqual([...years].sort());
        for (const [year, ids] of Object.entries(n.powertrains!)) {
          expect(ids.length, `${n.label} ${year} の powertrains が空`).toBeGreaterThan(0);
          expect(new Set(ids).size, `${n.label} ${year} の powertrains に重複`).toBe(ids.length);
          for (const id of ids) {
            expect(isPowertrain(id), `${n.label} ${year} の「${id}」は未知のパワートレイン`).toBe(
              true,
            );
          }
        }
      });

      it("drive は全世代を網羅し、既知の語彙・非空である", () => {
        const years = n.generations.map(String);
        expect(n.drive, `${n.label} に drive が無い`).toBeDefined();
        expect(Object.keys(n.drive!).sort()).toEqual([...years].sort());
        for (const [year, ids] of Object.entries(n.drive!)) {
          expect(ids.length, `${n.label} ${year} の drive が空`).toBeGreaterThan(0);
          expect(new Set(ids).size, `${n.label} ${year} の drive に重複`).toBe(ids.length);
          for (const id of ids) {
            expect(isDriveLayout(id), `${n.label} ${year} の「${id}」は未知の駆動方式`).toBe(true);
          }
        }
      });

      it("overviews のキーは実在する世代の年に対応する", () => {
        if (n.overviews !== undefined) {
          const years = new Set(n.generations.map(String));
          for (const key of Object.keys(n.overviews)) {
            expect(years, `${n.label} の overviews キー「${key}」に対応する世代が無い`).toContain(
              key,
            );
          }
        }
      });

      it("images のキーは実在する世代の年に対応し、必須メタを持つ", () => {
        if (n.images !== undefined) {
          const years = new Set(n.generations.map(String));
          for (const [key, img] of Object.entries(n.images)) {
            expect(years, `${n.label} の images キー「${key}」に対応する世代が無い`).toContain(key);
            // CC 画像は出典明記が必須（credit / license / sourceUrl / src が揃っていること）
            for (const field of ["src", "credit", "license", "sourceUrl"] as const) {
              expect(
                typeof img[field] === "string" && img[field].length > 0,
                `${n.label} ${key} の画像に ${field} が無い`,
              ).toBe(true);
            }
          }
        }
      });

      it("images の実体ファイルとノード用サムネイルが public/ に存在する", () => {
        for (const img of Object.values(n.images ?? {})) {
          expect(vehicleFiles, `${img.src} が無い`).toContain(img.src);
          const thumb = img.src.replace(/^vehicles\//, "vehicles/thumb/");
          expect(
            vehicleFiles,
            `${thumb} が無い（node scripts/make-thumbs.mjs で生成する）`,
          ).toContain(thumb);
        }
      });
    });
  }
});

describe("世代別寸法レイヤ（genspecs.json ↔ genealogy.json）", () => {
  // 妥当な寸法の範囲（バス・トラックまで含むので幅は広めに取る）。
  // 桁の打ち間違い（4930 を 493 と書く類）を落とすのが目的。
  const RANGE = {
    length: [2900, 12000],
    width: [1400, 2600],
    height: [1100, 3500],
    wheelbase: [1800, 6000],
    weight: [500, 14000],
  } as const;

  it("genealogy と同じ系統集合を過不足なく持つ", () => {
    expect(Object.keys(genspecs).sort()).toEqual(genealogy.nameplates.map((n) => n.label).sort());
  });

  for (const n of genealogy.nameplates) {
    describe(`${n.label}`, () => {
      it("全世代のキーを過不足なく持つ", () => {
        const rows = genspecs[n.label];
        expect(rows, `genspecs に「${n.label}」が無い`).toBeDefined();
        expect(Object.keys(rows).sort()).toEqual(n.generations.map(String).sort());
      });

      it("各項目は妥当な範囲の有限数である", () => {
        for (const [year, row] of Object.entries(genspecs[n.label] ?? {})) {
          for (const [key, [lo, hi]] of Object.entries(RANGE)) {
            const v = row[key as keyof typeof row];
            if (v === undefined) continue;
            expect(
              typeof v === "number" && Number.isFinite(v) && v >= lo && v <= hi,
              `${n.label} ${year} の ${key}=${v} が範囲 ${lo}〜${hi} 外`,
            ).toBe(true);
          }
        }
      });

      it("全幅より全長が長い（縦横の取り違え検出）", () => {
        for (const [year, row] of Object.entries(genspecs[n.label] ?? {})) {
          if (row.length == null || row.width == null) continue;
          expect(row.length, `${n.label} ${year} の全長が全幅以下`).toBeGreaterThan(row.width);
        }
      });

      it("ホイールベースは全長より短い", () => {
        for (const [year, row] of Object.entries(genspecs[n.label] ?? {})) {
          if (row.length == null || row.wheelbase == null) continue;
          expect(row.wheelbase, `${n.label} ${year} のホイールベースが全長以上`).toBeLessThan(
            row.length,
          );
        }
      });
    });
  }
});

describe("諸元レイヤ（lineup.json ↔ specs.json）", () => {
  const vehicleNames = lineup.vehicles.map((v) => v.name);

  it("列定義(columns)が存在する", () => {
    expect(lineup.columns.length).toBeGreaterThan(0);
  });

  it("列の key は一意", () => {
    const keys = lineup.columns.map((c) => c.key);
    expect(new Set(keys).size).toBe(keys.length);
  });

  it("lineup の各車種に対応する specs エントリがある", () => {
    for (const name of vehicleNames) {
      expect(specs, `specs に「${name}」が無い`).toHaveProperty(name);
    }
  });

  it("specs に lineup 外の車種（孤児）が無い", () => {
    for (const name of Object.keys(specs)) {
      expect(vehicleNames, `lineup に無い specs「${name}」`).toContain(name);
    }
  });

  it("各車種の諸元は列定義に一致（キーの網羅と値の型）", () => {
    for (const name of vehicleNames) {
      const row = specs[name];
      for (const col of lineup.columns) {
        const v = row[col.key];
        expect(v, `${name}.${col.key} が欠損`).not.toBeUndefined();
        if (col.kind === "text") {
          expect(typeof v, `${name}.${col.key} は文字列であるべき`).toBe("string");
        } else if (col.kind === "number") {
          expect(
            typeof v === "number" && Number.isFinite(v),
            `${name}.${col.key} は有限数であるべき`,
          ).toBe(true);
        } else {
          // range
          expect(isPriceRange(v), `${name}.${col.key} は {min,max} であるべき`).toBe(true);
          const r = v as PriceRange;
          expect(Number.isFinite(r.min) && Number.isFinite(r.max)).toBe(true);
          expect(r.min).toBeLessThanOrEqual(r.max);
        }
      }
    }
  });

  it("modelSlug / targetGen が全車種に設定されている", () => {
    for (const v of lineup.vehicles) {
      expect(v.modelSlug.length).toBeGreaterThan(0);
      expect(v.targetGen.length).toBeGreaterThan(0);
    }
  });
});
