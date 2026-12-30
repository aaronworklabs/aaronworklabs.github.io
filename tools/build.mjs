// The portable edition has one specific, reviewed input. It never accepts a data path.
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { prepare } from './metrics.mjs';
import { validate, validatePrepared } from './reconcile.mjs';
import { quality } from './quality.mjs';
import { build } from 'esbuild';

const root = path.resolve(import.meta.dirname, '..');
const read = (name) => fs.readFileSync(path.join(root, name), 'utf8');
const tabs = ['overview', 'ask', 'training', 'food', 'body', 'sleep', 'activity', 'labs', 'data'];
const sampleDigest = '290380c0b7b6af194d39882c8df9c5fabf50d8d2b319de736574eb6c7e8fdb84';

export function loadSample() {
  const data = {};
  const names = fs
    .readdirSync(path.join(root, 'sample/data'))
    .filter((name) => name.endsWith('.json'))
    .sort();
  for (const name of names) data[path.basename(name, '.json')] = JSON.parse(read(`sample/data/${name}`));
  return { data, text: JSON.parse(read('sample/text.json')), rows: JSON.parse(read('sample/rows.json')) };
}

// Hash the parsed fixture so formatting changes do not require a new review.
export function checkSample(sample) {
  const digest = createHash('sha256').update(JSON.stringify(sample)).digest('hex');
  if (digest !== sampleDigest) throw new Error('Unreviewed sample. Inspect fixture changes before exporting.');
}

export async function dashboard() {
  const pack = loadSample();
  checkSample(pack);
  validate(pack);
  const ready = quality(prepare(pack));
  validatePrepared(ready);
  return render(ready);
}

// A renderer for already-prepared data. Only dashboard() writes a release.
export async function render(pack) {
  const panels = pack.profile
    ? Object.fromEntries(
        ['overview', 'ask', ...pack.profile.tabs.slice(1)].map((tab) => [
          tab,
          tab === 'ask' ? read('site/tabs/ask.html') : '',
        ]),
      )
    : Object.fromEntries(tabs.map((tab) => [tab, read(`site/tabs/${tab}.html`)]));
  const bundle = await build({
    absWorkingDir: root,
    entryPoints: ['site/js/demo.js'],
    bundle: true,
    write: false,
    metafile: true,
    format: 'iife',
    target: 'es2022',
    minify: true,
  });
  for (const name of Object.keys(bundle.metafile.inputs)) {
    if (!name.startsWith('site/js/')) throw new Error(`Unexpected module: ${name}`);
  }

  const css = [
    'site/styles/theme.css',
    'site/styles/page.css',
    'site/styles/demo.css',
    'site/styles/evidence.css',
    'site/styles/ask.css',
  ]
    .map(read)
    .join('\n');
  const payload = JSON.stringify({ pack, panels }).replaceAll('<', '\\u003c');
  const d3 = read('site/vendor/d3.min.js');
  const code = bundle.outputFiles[0].text;
  if (/<\/script/i.test(d3 + code) || /<\/style/i.test(css)) throw new Error('Unsafe inline asset');
  return read('site/index.html')
    .replace('<!-- styles -->', () => `<style>${css}</style>`)
    .replace('<!-- scripts -->', () =>
      [
        `<script type="application/json" id="example">${payload}</script>`,
        `<script>/*${read('site/vendor/d3-license.md')}*/\n${d3}\n</script>`,
        `<script>${code}</script>`,
      ].join('\n'),
    );
}

if (import.meta.main) {
  if (process.argv.length > 2) throw new Error('The build takes no arguments. Only the bundled sample is allowed.');
  const html = await dashboard();
  const dest = path.join(root, 'dist');
  fs.mkdirSync(dest, { recursive: true });
  fs.writeFileSync(path.join(dest, 'index.html'), html);
  console.log('Open dist/index.html in a browser. No server is needed.');
}
