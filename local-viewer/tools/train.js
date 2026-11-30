#!/usr/bin/env node
// Train the categorizer from a categorized CSV export and save it where the desktop app looks for it.
//   node local-viewer/tools/train.js ~/Downloads/transactions.csv            (writes the app's model.json)
//   node local-viewer/tools/train.js file.csv --out /path/model.json --force (overwrite an existing model)
// The CSV needs these columns: Original Description (or Description), Amount, Type, Parent Category, Category.
// The model contains merchant names from YOUR transactions: it stays in the app's data folder (mode 600) and is never committed.
const fs = require('fs'), path = require('path'), os = require('os');
const args = process.argv.slice(2);
const outIdx = args.indexOf('--out'), force = args.includes('--force');
const csvPath = args.find((a, i) => !a.startsWith('--') && i !== outIdx + 1 || (outIdx < 0 && !a.startsWith('--')));
if (!csvPath) { console.error('Usage: node train.js <categorized.csv> [--out model.json] [--force]'); process.exit(1); }
// Same folder as Electron's userData for the app named "Redstone Local".
const dataDir = process.platform === 'darwin' ? path.join(os.homedir(), 'Library/Application Support/Redstone Local')
  : process.platform === 'win32' ? path.join(process.env.APPDATA || path.join(os.homedir(), 'AppData/Roaming'), 'Redstone Local')
  : path.join(process.env.XDG_CONFIG_HOME || path.join(os.homedir(), '.config'), 'Redstone Local');
const out = outIdx >= 0 ? args[outIdx + 1] : path.join(dataDir, 'model.json');
if (fs.existsSync(out) && !force) { console.error(`${out} already exists (it may hold your corrections). Re-run with --force to replace it, or import the CSV inside the app instead.`); process.exit(2); }

global.window = {};
for (const f of ['taxonomy', 'categories', 'model']) require(path.join(__dirname, '../app/js', f + '.js'));
const M = window.RS.model, m = M.empty();
const r = M.trainFromCsv(m, fs.readFileSync(csvPath, 'utf8'), path.basename(csvPath));
if (!r.added) { console.error('No categorized rows found. Check the CSV columns.'); process.exit(3); }
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, JSON.stringify(m, (k, v) => (k === '_V' ? undefined : v)), { mode: 0o600 });
const st = M.stats(m);
console.log(`Trained on ${r.added.toLocaleString()} labeled transactions (${r.skipped} skipped) | ${st.merchants} merchants | saved ${out}`);
