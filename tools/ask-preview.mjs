// Build the same locked sample, opening directly on Ask for offline review.
// The optional Mac launcher only accepts this exact, self-contained file.
import { dashboard } from './build.mjs';
import { chmod, copyFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { createHash } from 'node:crypto';
const dir = resolve(import.meta.dirname, '../dist');
const native = resolve(import.meta.dirname, '../native');
const filename = 'Health_Dashboard_Ask.html';
if (process.argv.length > 2) throw Error('The preview uses the bundled sample only.');
const html = (await dashboard()).replace('<html lang="en">', '<html lang="en" data-open-ask>');
if (!html.includes('data-open-ask>')) throw Error('Preview entry unavailable.');
const digest = createHash('sha256').update(html).digest('hex');
const text = await readFile(resolve(native, 'Ask.swift'), 'utf8');
if (text.split('__DASHBOARD_SHA256__').length !== 2) throw Error('Missing unique viewer digest placeholder.');
const mac = resolve(dir, 'Ask_Mac');
await mkdir(mac, { recursive: true });
await writeFile(resolve(dir, filename), html);
await writeFile(resolve(mac, 'Ask.swift'), text.replace('__DASHBOARD_SHA256__', digest));
await copyFile(resolve(dir, filename), resolve(mac, filename));
await copyFile(resolve(native, 'Open_Ask.command'), resolve(mac, 'Open_Ask.command'));
await chmod(resolve(mac, 'Open_Ask.command'), 0o755);
console.log('dist/' + filename, digest);
