import { useMemo, useState } from "react";
import { buildLineageView, type TreeNode } from "./lineage/lineageModel";
import { genealogy, lineup, specs } from "./data";
import { Header } from "./components/Header";
import { GenealogySection, nodeKey } from "./components/GenealogySection";
import { CompareSection } from "./components/CompareSection";
import { DetailPanel } from "./components/DetailPanel";

export default function App() {
  // 「現行車種のみ表示」（既定 ON）。廃番のネームプレートを樹形図から外す。
  // 絞り込みはタイムライン幾何（Y0 や高さ）に効くので、モデルへ渡す前のデータ側で行う。
  // これで buildLineageView は「渡されたデータをそのまま描く」純粋関数のままでいられる。
  const [activeOnly, setActiveOnly] = useState(true);
  const view = useMemo(() => {
    const source = activeOnly
      ? { ...genealogy, nameplates: genealogy.nameplates.filter((np) => np.status === "active") }
      : genealogy;
    return buildLineageView(source, lineup, specs);
  }, [activeOnly]);

  // 選択中ノードのキー（label::year）。null なら詳細パネルは閉じている。
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const selectedNode =
    view.groups.flatMap((g) => g.nodes).find((n) => nodeKey(n) === selectedKey) ?? null;

  // 同じノードを再クリックしたら閉じる（トグル）。
  const handleSelect = (node: TreeNode) =>
    setSelectedKey((prev) => (prev === nodeKey(node) ? null : nodeKey(node)));

  // 詳細パネルの世代送り。トグルではなく必ずそのノードを開く。
  const handleNavigate = (node: TreeNode) => setSelectedKey(nodeKey(node));

  return (
    <div className="mx-auto max-w-[1200px] px-6 pt-0 pb-24">
      <Header />
      <GenealogySection
        view={view}
        selectedKey={selectedKey}
        onSelect={handleSelect}
        activeOnly={activeOnly}
        onActiveOnlyChange={setActiveOnly}
      />
      <CompareSection view={view} />
      <DetailPanel
        node={selectedNode}
        view={view}
        onClose={() => setSelectedKey(null)}
        onNavigate={handleNavigate}
      />
    </div>
  );
}
