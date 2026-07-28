// 樹形図ノード用の小サムネイル（public/vehicles/thumb/）を生成する。
//
// 詳細パネル用の中サイズ写真（public/vehicles/*.jpg, 長辺 900px）をそのまま
// ノードに出すと、樹形図の表示は 26px なのに 1枚 170KB を数百枚読むことになる。
// そこで長辺 160px の縮小版を別に持ち、ノードはそちらだけを読む。
//
// 依存ゼロで済ませるため macOS 標準の sips を使う（fetch-toyota.mjs と同じく
// 定期実行はせず、写真を追加/差し替えたときに手で叩く運用）。
//
//   node scripts/make-thumbs.mjs        # 未生成ぶんだけ作る
//   node scripts/make-thumbs.mjs --all  # 全部作り直す

import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const SRC_DIR = "public/vehicles";
const OUT_DIR = path.join(SRC_DIR, "thumb");
const MAX_PX = 160;
const QUALITY = 65;

const all = process.argv.includes("--all");
fs.mkdirSync(OUT_DIR, { recursive: true });

const files = fs.readdirSync(SRC_DIR).filter((f) => f.toLowerCase().endsWith(".jpg"));
let made = 0;
for (const f of files) {
  const out = path.join(OUT_DIR, f);
  if (!all && fs.existsSync(out)) continue;
  execFileSync("sips", [
    "-Z",
    String(MAX_PX),
    "-s",
    "format",
    "jpeg",
    "-s",
    "formatOptions",
    String(QUALITY),
    path.join(SRC_DIR, f),
    "--out",
    out,
  ]);
  made++;
}

console.log(`サムネイル ${made} 件生成（対象 ${files.length} 件 / 出力先 ${OUT_DIR}）`);
