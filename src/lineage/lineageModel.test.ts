import { describe, it, expect } from "vitest";
import { adjacentGenerations, buildLineageView } from "./lineageModel";
import { genealogy, lineup, specs } from "../data";
import { CATEGORIES, categoryTitle } from "../data/categories";

describe("buildLineageView", () => {
  const view = buildLineageView(genealogy, lineup, specs);
  const allNodes = view.groups.flatMap((g) => g.nodes);
  const allConnectors = view.groups.flatMap((g) => g.connectors);

  // 表示列は lineup.columns に合成列（発売年・世代／パワトレ・駆動）を挿し込んだもの。
  // 列の追加でテストが壊れないよう、番号直書きではなくラベル前方一致で引く。
  const ci = (label: string) => {
    const i = view.specCols.findIndex((c) => c.label.startsWith(label));
    expect(i, `列「${label}」が見つからない`).toBeGreaterThanOrEqual(0);
    return i;
  };

  describe("カテゴリ別グループ化", () => {
    it("グループは空でなく、各 id は既知カテゴリで CATEGORIES の順に並ぶ", () => {
      expect(view.groups.length).toBeGreaterThan(0);
      const order = CATEGORIES.map((c) => c.id);
      const idxs = view.groups.map((g) => order.indexOf(g.id));
      expect(idxs.every((i) => i >= 0)).toBe(true);
      expect(idxs).toEqual([...idxs].sort((a, b) => a - b));
    });

    it("各ネームプレートは厳密に1グループに属し、count の総和が総数と一致する", () => {
      const total = view.groups.reduce((s, g) => s + g.count, 0);
      expect(total).toBe(genealogy.nameplates.length);
      const nodeLabels = new Set(allNodes.map((n) => n.label));
      expect(nodeLabels.size).toBe(genealogy.nameplates.length);
    });

    it("group.title はカテゴリ表示名と一致する", () => {
      for (const g of view.groups) {
        expect(g.title).toBe(categoryTitle(g.id));
      }
    });

    it("各グループは正の高さと共有幅を持つ", () => {
      for (const g of view.groups) {
        expect(g.trackH).toBeGreaterThan(0);
        expect(g.trackW).toBe(view.axis.trackW);
      }
    });

    it("axis.Y0 は全世代年の最小、Y1 は現在年以上", () => {
      const min = Math.min(...genealogy.nameplates.flatMap((n) => n.generations));
      expect(view.axis.Y0).toBe(min);
      expect(view.axis.Y1).toBeGreaterThanOrEqual(2026);
    });
  });

  describe("adjacentGenerations（詳細パネルの世代送り）", () => {
    const crown = allNodes.filter((n) => n.label === "クラウン").sort((a, b) => a.year - b.year);

    it("中間の世代は前後とも隣の年を指す", () => {
      const mid = crown[3];
      const { prev, next } = adjacentGenerations(view, mid);
      expect(prev?.year).toBe(crown[2].year);
      expect(next?.year).toBe(crown[4].year);
    });

    it("初代に prev は無く、最新世代に next は無い", () => {
      expect(adjacentGenerations(view, crown[0]).prev).toBeUndefined();
      expect(adjacentGenerations(view, crown[crown.length - 1]).next).toBeUndefined();
    });

    it("別のネームプレートへは移らない", () => {
      for (const n of allNodes) {
        const { prev, next } = adjacentGenerations(view, n);
        expect(prev?.label ?? n.label).toBe(n.label);
        expect(next?.label ?? n.label).toBe(n.label);
      }
    });

    it("統合した系統は素の車種から GR 世代へ送れる（86 → GR86）", () => {
      const first = allNodes.find((n) => n.label === "86 / GR86" && n.year === 2012)!;
      expect(adjacentGenerations(view, first).next?.year).toBe(2021);
    });
  });

  it("ノードは中心の x を持ち、世代順に単調増加する", () => {
    for (const g of view.groups) {
      const byLabel = new Map<string, number[]>();
      for (const n of g.nodes) byLabel.set(n.label, [...(byLabel.get(n.label) ?? []), n.x]);
      for (const [label, xs] of byLabel) {
        expect(xs, `${label} の x が世代順に並んでいない`).toEqual([...xs].sort((a, b) => a - b));
        expect(xs.every((x) => x > 0)).toBe(true);
      }
    }
  });

  it("後継としての GR は素の車種と1系統に統合される（86 / GR86）", () => {
    const gens = allNodes.filter((n) => n.label === "86 / GR86").map((n) => n.year);
    expect(gens).toEqual([2012, 2021]);
    expect(allNodes.some((n) => n.label === "GR86")).toBe(false);
    expect(allNodes.some((n) => n.label === "GRスープラ")).toBe(false);
  });

  it("併売の GR・クロス系は素の車種と同じグループに並ぶ", () => {
    const inGroup = (id: string) =>
      new Set(view.groups.find((g) => g.id === id)!.nodes.map((n) => n.label));
    const compact = inGroup("compact");
    for (const l of ["ヤリス", "GRヤリス", "ヤリスクロス"]) expect(compact).toContain(l);
    const sedan = inGroup("sedan");
    for (const l of ["カローラ", "GRカローラ", "カローラクロス"]) expect(sedan).toContain(l);
  });

  it("現行レーンは「現在」まで伸びる（派生の分岐点が親レーンに載る）", () => {
    // trackW = xFor(Y1) + 70 なので、現在の x は trackW - 70
    const xNow = view.axis.trackW - 70;
    const compact = view.groups.find((g) => g.id === "compact")!;
    const yarisNodes = compact.nodes.filter((n) => n.label === "ヤリス");
    expect(yarisNodes.length).toBeGreaterThan(0);
    const lanes = compact.connectors.filter((c) => c.kind === "line" && c.x2 === xNow);
    expect(lanes.length).toBeGreaterThan(0);
  });

  it("廃番ネームプレートは販売終了年まで伸ばした終端印を持つ", () => {
    const discontinued = genealogy.nameplates.filter((n) => n.status === "discontinued");
    const marks = new Map(view.groups.flatMap((g) => g.endMarks).map((m) => [m.label, m] as const));
    expect(discontinued.length).toBeGreaterThan(0);
    for (const np of discontinued) {
      const m = marks.get(np.label);
      expect(m, `${np.label} の終端印が無い`).toBeDefined();
      expect(m!.text).toBe(`${np.endYear}年 販売終了`);
    }
    // 現行ネームプレートには付かない
    const activeLabels = new Set(
      genealogy.nameplates.filter((n) => n.status === "active").map((n) => n.label),
    );
    expect([...marks.keys()].some((l) => activeLabels.has(l))).toBe(false);
  });

  it("写真のあるノードは imageThumb を持ち、無いノードは両方とも undefined", () => {
    const withImage = allNodes.filter((n) => n.image);
    expect(withImage.length).toBeGreaterThan(0);
    for (const n of withImage) {
      expect(n.imageThumb).toBe(n.image!.src.replace(/^vehicles\//, "vehicles/thumb/"));
    }
    expect(allNodes.filter((n) => !n.image).every((n) => n.imageThumb === undefined)).toBe(true);
  });

  it("現行ノードは active な各ネームプレートの currentYear に1件ずつ付く", () => {
    const expected = genealogy.nameplates.filter(
      (n) => n.status === "active" && n.currentYear != null,
    ).length;
    expect(allNodes.filter((n) => n.isCurrent).length).toBe(expected);
    expect(expected).toBeGreaterThan(0);
  });

  it("各ノードの genLabel は n代目 形式で、先頭世代は 1代目", () => {
    expect(allNodes.every((n) => /^\d+代目$/.test(n.genLabel))).toBe(true);
    for (const np of genealogy.nameplates) {
      const first = allNodes.find((n) => n.label === np.label && n.year === np.generations[0]);
      expect(first?.genLabel).toBe("1代目");
    }
  });

  it("active かつ currentYear の世代ノードは isCurrent フラグを持つ", () => {
    for (const np of genealogy.nameplates) {
      if (np.status === "active" && np.currentYear != null) {
        const node = allNodes.find((n) => n.label === np.label && n.year === np.currentYear);
        expect(node?.isCurrent, `${np.label} の現行ノードが isCurrent でない`).toBe(true);
      }
    }
  });

  it("同一カテゴリ内の派生（プラド→ランクル、ともに SUV）はレーンから枝分かれする破線＋分岐円を持つ", () => {
    const suv = view.groups.find((g) => g.id === "suv");
    expect(suv).toBeDefined();
    expect(suv!.connectors.some((c) => c.kind === "path")).toBe(true);
    expect(suv!.connectors.some((c) => c.kind === "circle")).toBe(true);
  });

  it("カテゴリ跨ぎの派生（レビン=coupe-sports → 親カローラ=sedan）は分岐コネクタを描かない", () => {
    // 破線パス＋分岐円は「親が同一グループ内にいる派生」の数だけ生成される
    const drawn = allConnectors.filter((c) => c.kind === "path").length;
    const sameCatDerivatives = genealogy.nameplates.filter((n) => {
      if (n.derivativeOf == null || n.branchYear == null) return false;
      const parent = genealogy.nameplates.find((p) => p.label === n.derivativeOf);
      return parent != null && parent.category === n.category;
    }).length;
    expect(drawn).toBe(sameCatDerivatives);
    expect(allConnectors.filter((c) => c.kind === "circle").length).toBe(sameCatDerivatives);
  });

  it("ホイールベース列は最大=アルファード・最小=ヤリスに色分けされる", () => {
    const alphard = view.vehicleRows.find((v) => v.name === "アルファード");
    const yaris = view.vehicleRows.find((v) => v.name === "ヤリス");
    expect(alphard?.cells[ci("ホイールベース")].tag).toBe("最大");
    expect(yaris?.cells[ci("ホイールベース")].tag).toBe("最小");
  });

  it("WLTC燃費列は最大=ヤリス・最小=ランドクルーザーに色分けされる", () => {
    const yaris = view.vehicleRows.find((v) => v.name === "ヤリス");
    const landcruiser = view.vehicleRows.find((v) => v.name === "ランドクルーザー");
    expect(yaris?.cells[ci("WLTC燃費")].tag).toBe("最大");
    expect(landcruiser?.cells[ci("WLTC燃費")].tag).toBe("最小");
  });

  it("非数値の列（ボディタイプ）にはタグが付かない", () => {
    expect(view.vehicleRows.every((v) => v.cells[ci("ボディタイプ")].tag === "")).toBe(true);
  });

  it("compare:false の乗車定員列は数値でもタグが付かない", () => {
    expect(view.vehicleRows.every((v) => v.cells[ci("乗車定員")].tag === "")).toBe(true);
  });

  it("単位は列ヘッダに一元化される（『全長 (mm)』『価格帯 (万円)』）", () => {
    expect(view.specCols[ci("全長")].label).toBe("全長 (mm)");
    expect(view.specCols[ci("価格帯")].label).toBe("価格帯 (万円)");
  });

  it("数値セルは桁区切り整形される（アルファードのホイールベース=3,000）", () => {
    const alphard = view.vehicleRows.find((v) => v.name === "アルファード");
    expect(alphard?.cells[ci("ホイールベース")].text).toBe("3,000");
  });

  it("価格帯セルは min〜max で表示される（カローラ=230〜290）", () => {
    const corolla = view.vehicleRows.find((v) => v.name === "カローラ");
    expect(corolla?.cells[ci("価格帯")].text).toBe("230〜290");
  });

  it("発売年・世代セルは lineup.targetGen 由来", () => {
    const crown = view.vehicleRows.find((v) => v.name === "クラウン");
    expect(crown?.cells[ci("発売年・世代")].text).toBe("2022年 / 16代目");
  });

  describe("パワートレイン・駆動方式バッジ", () => {
    const nodeOf = (label: string, year: number) =>
      allNodes.find((n) => n.label === label && n.year === year);

    it("全ノードが genealogy の該当世代の語彙をそのまま持つ", () => {
      for (const np of genealogy.nameplates) {
        for (const year of np.generations) {
          const node = nodeOf(np.label, year);
          expect(node?.powertrains, `${np.label} ${year} のノードが無い`).toBeDefined();
          expect(new Set(node!.powertrains)).toEqual(new Set(np.powertrains?.[String(year)] ?? []));
          expect(new Set(node!.drives)).toEqual(new Set(np.drive?.[String(year)] ?? []));
        }
      }
    });

    it("バッジは世代ごとに変化する（クラウン: 1955=ガソリンFR → 2022=HEV/4WD）", () => {
      expect(nodeOf("クラウン", 1955)?.powertrains).toEqual(["gas"]);
      expect(nodeOf("クラウン", 1955)?.drives).toEqual(["FR"]);
      expect(nodeOf("クラウン", 2022)?.powertrains).toEqual(["hev"]);
      expect(nodeOf("クラウン", 2022)?.drives).toEqual(["4WD"]);
    });

    it("ノードのバッジは略称の文字を持ち、駆動は代表値（先頭）1つ", () => {
      for (const n of allNodes) {
        expect(n.ptBadges.length).toBe(n.powertrains.length);
        expect(n.ptBadges.every((b) => /^[A-Z]{3,4}$/.test(b.label))).toBe(true);
        expect(n.driveBadgeLabel).toBe(n.drives[0] ?? "");
      }
      expect(nodeOf("RAV4", 2019)?.ptBadges.map((b) => b.label)).toEqual(["GAS", "HEV", "PHEV"]);
      expect(nodeOf("RAV4", 2019)?.driveBadgeLabel).toBe("FF");
    });

    it("諸元表のバッジ列は現行世代のパワトレ＋駆動をバッジで持つ（テキストは空）", () => {
      const idx = ci("パワトレ・駆動");
      for (const row of view.vehicleRows) {
        expect(row.cells[idx].text).toBe("");
        expect(row.cells[idx].badges.length, `${row.name} のバッジが空`).toBeGreaterThan(0);
      }
      const crown = view.vehicleRows.find((v) => v.name === "クラウン");
      expect(crown?.cells[idx].badges.map((b) => b.label)).toEqual(["HEV", "4WD"]);
    });

    it("バッジ列以外のセルは badges を持たない", () => {
      const idx = ci("パワトレ・駆動");
      for (const row of view.vehicleRows) {
        row.cells.forEach((c, i) => {
          if (i !== idx) expect(c.badges).toEqual([]);
        });
      }
    });
  });

  it("ノード幅は最小の世代間隔（2年）でも隣と重ならない", () => {
    const gaps = genealogy.nameplates.flatMap((np) =>
      np.generations.slice(1).map((y, i) => y - np.generations[i]),
    );
    const minGap = Math.min(...gaps);
    // xFor の傾き（1年あたり px）をノード座標から逆算する
    const crown = allNodes.filter((n) => n.label === "クラウン");
    const xOf = (n: (typeof crown)[number]) => Number(/left:(-?\d+(?:\.\d+)?)px/.exec(n.style)![1]);
    const px = (xOf(crown[1]) - xOf(crown[0])) / (crown[1].year - crown[0].year);
    const nodeW = Number(/width:(\d+)px/.exec(crown[0].style)![1]);
    expect(minGap * px).toBeGreaterThan(nodeW);
  });
});
