/**
 * Upsert the layout-preview entry in this repository's market index.json.
 *
 * Usage (run from the index repository root):
 *   node scripts/update-index.mjs <version> <commit-sha>
 *
 * The commit must already be pushed: the index pins an immutable commit and a
 * package sub-directory (`layout-preview`).
 */
import { readFileSync, writeFileSync } from 'node:fs';

const [, , version, commit] = process.argv;
if (!version || !commit) {
  console.error('usage: node scripts/update-index.mjs <version> <commit-sha>');
  process.exit(1);
}

const REPO = 'https://github.com/wupeide518/dsh-model-pick-chip';
const DIR = 'layout-preview';
const NAME = 'dsh-layout-preview';
const LEGACY_NAMES = ['dsh-dxf-preview'];

const index = JSON.parse(readFileSync('index.json', 'utf8'));
index.plugins = index.plugins.filter((plugin) => !LEGACY_NAMES.includes(plugin.name));

const entry = {
  name: NAME,
  title: {
    en: 'Layout preview (DXF / GDS / OASIS)',
    zh: '版图预览（DXF / GDS / OASIS）',
  },
  description: {
    en: 'View DXF, GDSII and OASIS layouts inside the conversation: a vector board with zoom, pan, layer toggles, endpoint/edge snap measurements (distance, gap, angle, area, chain), two-version diff and PNG/SVG/A4 PDF export. Ships the dxf_preview tool plus a fenced-block board in the reply body.',
    zh: '在会话内直接查看 DXF / GDSII / OASIS 版图：矢量画板支持缩放平移、图层开关、端点/边吸附测量（距离、间距、角度、面积、链长）、两版对比，并可导出 PNG / SVG / A4 PDF；提供 dxf_preview 工具和正文围栏画板。',
  },
  author: 'wupeide518',
  homepage: REPO,
  repository: { url: REPO, directory: DIR },
  keywords: ['dxf', 'gds', 'gdsii', 'oasis', 'layout', 'preview', 'measurement', 'export'],
  versions: [],
};

const row = {
  version,
  publishTimestamp: Math.floor(Date.now() / 1000),
  source: { type: 'git', url: REPO, commit, path: DIR },
  engines: { dsh: '^0.3.0-rc.1' },
};

const existing = index.plugins.find((plugin) => plugin.name === NAME);
if (existing) {
  existing.title = entry.title;
  existing.description = entry.description;
  existing.repository = entry.repository;
  existing.versions = existing.versions.filter((item) => item.version !== version);
  existing.versions.unshift(row);
} else {
  entry.versions.unshift(row);
  index.plugins.unshift(entry);
}

writeFileSync('index.json', `${JSON.stringify(index, null, 2)}\n`);
console.log(`index.json: ${NAME}@${version} -> ${commit.slice(0, 12)} (${DIR})`);