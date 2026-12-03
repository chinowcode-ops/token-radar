// Token Radar, radar-2 (Node 22, standard library only).
//
// The program reads the sealed snapshot from /input/snapshot.json (or --input <file|dir>), scores every
// pre-token protocol with the comparables model in lib/model.ts, writes the ranked board to
// /output/board.json, and copies this repository's dashboard/ and screenshots/ to /output. Last, it
// writes /output/dossier.json, the summary the judge reads, with the vendored make.fun library.
//
// The model prices a protocol at what the market already pays for its own kind: each category's
// multiple is the median mcap/TVL of the snapshot's live-token protocols in that category, so a
// pre-token DEX is priced at the DEX multiple and a pre-token lender at the lending multiple. The
// dashboard is a static page, no framework and no network: dashboard/index.html, dashboard/app.css
// and dashboard/app.js read /output/data.js, which this program writes from the same board.
//
// Outside the grader's container, MAKEFUN_OUTPUT_DIR stands in for /output:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input ../input/snapshot.json

import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { boardIssue, buildRadar, dataScript, parseSnapshot } from './lib/model.ts';
import type { BoardRow } from './lib/model.ts';
import { buildDossier } from './vendor/makefun-board.ts';

const here = fileURLToPath(new URL('.', import.meta.url));

/** The scorer's own caps (reference/gate.json): the text cap shapes the bytes, the rest refuse. */
const TEXT_MAX_BYTES = 65_536;
const SCREENSHOT_CAPS = { max: 4, max_bytes: 524_288 };
const IMAGE_NAME = /^[A-Za-z0-9_][A-Za-z0-9._-]{0,127}$/;

/** --name <value> out of the arguments, or the fallback. */
function arg(name: string, fallback: string): string {
  const at = process.argv.indexOf(`--${name}`);
  if (at >= 0 && at + 1 < process.argv.length) return process.argv[at + 1]!;
  const withEquals = process.argv.find((a) => a.startsWith(`--${name}=`));
  return withEquals === undefined ? fallback : withEquals.slice(name.length + 3);
}

/** A dollar figure with thousands separators, as the summary lines print it. */
function usd(n: number): string {
  return `$${n.toLocaleString('en-US')}`;
}

/**
 * The top N rows of the board as a plain-text table, for `--top N`.
 *
 * Columns: rank, protocol slug, implied launch value, category, chains. The
 * widths come from the shown rows, so the table stays aligned whatever the
 * slugs look like. A missing category prints as `Other`, the same fallback
 * the model uses when it looks up a category multiple. The footer totals the
 * shown rows and says what share of the whole board they are, so a glance
 * at `--top 10` also says how top-heavy the ranking is.
 */
function topTable(rows: BoardRow[], n: number): string {
  const shown = rows.slice(0, n);
  if (shown.length === 0) return 'token radar: the board is empty\n';
  const rankWidth = Math.max(...shown.map((r) => String(r.rank).length), 4);
  const slugWidth = Math.max(...shown.map((r) => r.slug.length), 8);
  const valueWidth = Math.max(...shown.map((r) => usd(r.implied_value_usd).length), 13);
  const categoryWidth = Math.max(...shown.map((r) => (r.category ?? 'Other').length), 8);
  const head =
    `${'rank'.padStart(rankWidth)}  ${'protocol'.padEnd(slugWidth)}  ` +
    `${'implied value'.padStart(valueWidth)}  ${'category'.padEnd(categoryWidth)}  chains`;
  const rule = '-'.repeat(head.length);
  const lines = shown.map((r) => {
    const value = usd(r.implied_value_usd);
    const chains = r.chains.join(', ');
    return (
      `${String(r.rank).padStart(rankWidth)}  ${r.slug.padEnd(slugWidth)}  ` +
      `${value.padStart(valueWidth)}  ${(r.category ?? 'Other').padEnd(categoryWidth)}  ${chains}`
    );
  });
  // The footer is computed over the whole board, not just the shown rows.
  const shownTotal = shown.reduce((sum, r) => sum + r.implied_value_usd, 0);
  const boardTotal = rows.reduce((sum, r) => sum + r.implied_value_usd, 0);
  const share = boardTotal > 0 ? ((shownTotal / boardTotal) * 100).toFixed(1) : '0.0';
  const foot =
    `${'total'.padStart(rankWidth)}  ${`${shown.length} rows`.padEnd(slugWidth)}  ` +
    `${usd(shownTotal).padStart(valueWidth)}  ${`${share}% of board`.padEnd(categoryWidth)}  `;
  return [head, rule, ...lines, rule, foot].join('\n');
}

const inputArg = arg('input', '/input');
const inputFile = inputArg.endsWith('.json') ? inputArg : join(inputArg, 'snapshot.json');
if (!existsSync(inputFile)) {
  process.stderr.write(`token radar: no snapshot at ${inputFile}: pass --input <snapshot.json|directory> or mount the sealed /input\n`);
  process.exit(2);
}
const out = arg('output', process.env.MAKEFUN_OUTPUT_DIR ?? '/output');

/**
 * --top <N> prints the top N rows as a table and changes nothing else: the
 * files written below are identical with or without it, so the flag is safe
 * to use on a scoring run. A missing flag means no table. The value must be
 * a whole number of at least 1; anything else is refused before any file is
 * written, the same way a missing snapshot is. A number larger than the
 * board just prints the whole board.
 */
const topRaw = arg('top', '');
let topN = 0;
if (topRaw !== '') {
  if (!/^\d+$/.test(topRaw)) {
    process.stderr.write(`token radar: --top ${topRaw}: give a whole number of rows, like --top 10\n`);
    process.exit(2);
  }
  topN = Number(topRaw);
  if (topN < 1) {
    process.stderr.write(`token radar: --top ${topRaw}: give at least 1 row\n`);
    process.exit(2);
  }
}

const snapshot = parseSnapshot(readFileSync(inputFile, 'utf8'));
const { board, radar } = buildRadar(snapshot);
const issue = boardIssue(board, snapshot);
if (issue !== null) {
  process.stderr.write(`token radar: the model wrote a board the gate refuses: ${issue}\n`);
  process.exit(1);
}

mkdirSync(out, { recursive: true });
writeFileSync(join(out, 'board.json'), `${JSON.stringify({ rows: board })}\n`);
writeFileSync(join(out, 'data.js'), dataScript(radar));

/** Copy one directory's regular files into `to`, skipping names that start with a dot. */
function copyFiles(from: string, to: string): string[] {
  if (!existsSync(from)) return [];
  mkdirSync(to, { recursive: true });
  const copied: string[] = [];
  for (const name of readdirSync(from)) {
    if (name.startsWith('.')) continue;
    const path = join(from, name);
    if (!statSync(path).isFile()) continue;
    copyFileSync(path, join(to, name));
    copied.push(name);
  }
  return copied;
}

copyFiles(join(here, 'dashboard'), join(out, 'dashboard'));
const shots = copyFiles(join(here, 'screenshots'), join(out, 'screenshots'));
if (shots.length < 3) {
  process.stderr.write(`token radar: screenshots/ holds ${shots.length} image${shots.length === 1 ? '' : 's'}: hand in 3, the board, a detail view and a filtered view\n`);
  process.exit(1);
}
for (const name of shots) {
  if (!IMAGE_NAME.test(name)) {
    process.stderr.write(`token radar: screenshots/${name}: a name is letters, digits and . _ -, 1 to 128 characters\n`);
    process.exit(1);
  }
}

// The dossier is written last: the scorer rebuilds it from this /output and compares bytes.
writeFileSync(join(out, 'dossier.json'), buildDossier(out, { text_max_bytes: TEXT_MAX_BYTES, screenshots: SCREENSHOT_CAPS, dashboard: { max_files: 400, max_bytes: 4_194_304 } }));

process.stdout.write(
  `token radar: ${snapshot.protocols.length} protocols, ${snapshot.watchlist.length} on the watchlist, ${board.length} rows scored (${radar.early_size} early, ${radar.live_size} live set aside)\n` +
    `token radar: model ${radar.model_version}, global multiple ${radar.global_multiple}, ${radar.comparables.length} category multiples\n` +
    `token radar: top 5: ${board.slice(0, 5).map((r) => `${r.rank}. ${r.slug} $${r.implied_value_usd.toLocaleString('en-US')}`).join(', ')}\n` +
    `token radar: wrote ${join(out, 'board.json')}, ${join(out, 'data.js')}, ${join(out, 'dashboard')} (3 files), ${join(out, 'screenshots')} (${shots.length} images) and ${join(out, 'dossier.json')}\n`,
);

// The table is printed last and only when asked for, so the four summary
// lines above read exactly as they did before the flag existed.
if (topN > 0) {
  process.stdout.write(`token radar: top ${Math.min(topN, board.length)} by implied value\n${topTable(board, topN)}\n`);
}
