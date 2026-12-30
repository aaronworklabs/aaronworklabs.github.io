// A separate local entry point. Never passed to npm run build.
import { readFileSync, writeFileSync, mkdtempSync, realpathSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve, relative, dirname, basename, join, sep } from 'node:path';
import { parseArgs } from 'node:util';
import { demo, profile } from './profiles.mjs';

const root = realpathSync(resolve(import.meta.dirname, '..'));
const usage = [
  'node tools/profile-runner.mjs --demo sleep [--out /path/outside/checkout.html]',
  'node tools/profile-runner.mjs --as-of YYYY-MM-DD --input /path/diary.json [--input /path/other.json]',
  'Examples: sleep, food, mfp, mixed, sparse, boundary, changed.',
].join('\n');

function outside(file) {
  const path = relative(root, file);
  if (!path.startsWith('..' + sep)) throw Error('Choose a location outside this checkout.');
  return file;
}

export function readSource(file) {
  let path;
  try {
    path = realpathSync(file);
  } catch {
    throw Error('Cannot open the requested input.');
  }
  outside(path);
  try {
    const stat = statSync(path);
    if (!path.endsWith('.json') || !stat.isFile() || stat.size > 8 * 1024 * 1024) throw Error();
    return JSON.parse(readFileSync(path, 'utf8'));
  } catch {
    throw Error('Each input must be a readable JSON file up to 8 MiB.');
  }
}

export function writePreview(file, html) {
  let destination;
  if (file) {
    if (!file.endsWith('.html')) throw Error('Use an .html output filename.');
    let dir;
    try {
      dir = realpathSync(dirname(file));
    } catch {
      throw Error('Output folder must already exist.');
    }
    destination = join(dir, basename(file));
  } else {
    destination = join(mkdtempSync(join(outside(realpathSync(tmpdir())), 'dashboard-')), 'index.html');
  }
  outside(destination);
  try {
    writeFileSync(destination, html, { flag: 'wx', mode: 0o600 });
  } catch {
    throw Error('Cannot create preview. Choose an unused output filename in a writable folder.');
  }
  return destination;
}

async function main() {
  let options;
  try {
    options = parseArgs({
      options: {
        demo: { type: 'string' },
        'as-of': { type: 'string' },
        input: { type: 'string', multiple: true },
        out: { type: 'string' },
        help: { type: 'boolean' },
      },
    }).values;
  } catch {
    throw Error(usage);
  }
  if (options.help) return console.log(usage);
  const { demo: name, input, out, 'as-of': asOf } = options;
  if (name ? input || asOf : !input || !asOf) throw Error(usage);
  const pack = name ? demo(name) : profile(input.map(readSource), { asOf });
  let html;
  try {
    const { render } = await import('./build.mjs');
    html = await render(pack);
  } catch {
    throw Error('Rendering failed. Verify npm ci and npm test with the fictional examples.');
  }
  const destination = writePreview(out, html);
  // User-provided paths and input values must stay out of build and CI logs.
  if (out) console.log('Local preview saved. Open the requested output file.');
  else console.log('Open the local preview at', destination);
}

if (import.meta.main)
  main().catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
