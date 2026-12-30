import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, mkdtempSync, rmSync, statSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { demo, profile } from '../tools/profiles.mjs';
import { readSource, writePreview } from '../tools/profile-runner.mjs';

const fixture = (name) => JSON.parse(readFileSync(new URL('../examples/' + name + '.json', import.meta.url)));
const asOf = '2024-02-29';
const make = (...files) => profile(files, { asOf });
const metric = (p, id) => p.data.evidence.find((r) => r.id === id);

test('sleep alone needs no baseline, second device, goals, saved rows or previous conclusions', () => {
  const sleep = demo('sleep');
  assert.deepEqual(sleep.profile.tabs, ['overview', 'sleep', 'data']);
  assert.deepEqual(Object.keys(sleep.data).sort(), ['evidence', 'freshness', 'sleep_daily']);
  assert.deepEqual(sleep.rows, {});
  assert.deepEqual(sleep.text, { 'page.today': asOf });
  assert.equal(sleep.profile.fictional, true);
  assert.equal(sleep.data.sleep_daily[0].total_min, 437);
  assert.equal(metric(sleep, 'hrv').mean, 47);
  assert.equal(metric(sleep, 'sleep_total').included, 27);
  assert.ok(
    sleep.data.evidence.every((e) => e.prior === null && e.status === 'observed' && e.threshold === null),
  );
  const ring = fixture('oura');
  for (const r of ring.nights) delete r.average_hrv;
  const partial = make(ring);
  assert.equal(partial.profile.fictional, false);
  assert.equal(metric(partial, 'hrv'), undefined);
  assert.equal(metric(partial, 'sleep_total').included, 27);
});

test('different food shapes and units yield equal results and freshness', () => {
  const a = demo('food'),
    b = demo('mfp');
  assert.deepEqual(a.data.evidence, b.data.evidence);
  assert.equal(metric(b, 'sodium').total, 70034);
  const freshness = (p) => p.profile.sources.map(({ age, stale, through }) => ({ age, stale, through }));
  assert.deepEqual(freshness(a), freshness(b));
  assert.deepEqual(freshness(a), [{ age: 0, stale: false, through: asOf }]);
  assert.equal(b.data.nutrition_daily[0].source, 'MyFitnessPal');
  assert.equal(metric(a, 'satfat').mean, 23.25);
});

test('the 28th day changes a strict goal while independent figures stay unchanged', () => {
  const before = demo('boundary'),
    after = demo('changed');
  const summary = (p) => {
    const e = metric(p, 'satfat');
    return [e.mean, e.included, e.status, e.threshold, e.op];
  };
  assert.deepEqual(summary(before), [24, 28, 'met', 25, '<']);
  assert.deepEqual(summary(after), [25, 28, 'missed', 25, '<']);
  const others = (p) => p.data.evidence.filter((e) => e.id !== 'satfat');
  assert.deepEqual(others(before), others(after));
});

test('a missing day keeps the denominator intact, zero counts, and older history survives', () => {
  const gap = metric(demo('sparse'), 'satfat');
  assert.equal(gap.included, 27);
  assert.equal(gap.days, 28);
  assert.ok(gap.records.find((r) => r.date === '2024-02-14').reason);
  const diary = fixture('cronometer');
  diary.days[0].saturated_fat = 0;
  diary.days[1].logged = false;
  diary.days[2].saturated_fat = null;
  diary.days.unshift({ ...diary.days[0], id: 'prior', date: '2023-12-29' });
  const p = make(diary);
  const metricRows = metric(p, 'satfat');
  assert.equal(p.data.nutrition_daily[0].date, '2023-12-29');
  assert.equal(metricRows.records[0].value, 0);
  assert.equal(metricRows.included, 26);
  assert.equal(metric(p, 'kcal').included, 27);
  assert.equal(metricRows.priorIncluded, 1);
});

test('device additions fill a gap, imports replay safely and row ordering cannot choose the winner', () => {
  const ring = fixture('oura'),
    watch = fixture('watch');
  const a = make(ring, ring, watch);
  ring.nights.reverse();
  watch.days.reverse();
  assert.deepEqual(make(watch, ring, ring), a);
  assert.deepEqual(make(ring, watch).data, a.data);
  assert.equal(a.profile.duplicates, 27);
  assert.equal(a.profile.overlaps, 2);
  assert.equal(metric(a, 'sleep_total').included, 28);
  assert.deepEqual(
    a.data.sleep_daily.slice(11, 14).map((r) => r.source),
    ['Oura', 'Watch', 'Oura'],
  );
  const diary = fixture('cronometer'),
    mfp = fixture('myfitnesspal');
  diary.days[1].logged = false;
  assert.deepEqual(make(diary, mfp), make(mfp, diary));
  assert.deepEqual(
    make(diary, mfp)
      .data.nutrition_daily.slice(0, 2)
      .map((r) => r.source),
    ['Cronometer', 'MyFitnessPal'],
  );
});

test('invalid units, dates, numbers, duplicate identities and ambiguous days fail before rendering', () => {
  const rejects = (mutate, rx) => {
    const r = fixture('oura');
    mutate(r, r.nights[0], r.nights[1]);
    assert.throws(() => make(r), rx);
  };
  rejects((r) => (r.units.duration = 'hours'), /duration in s/);
  rejects((_, a) => (a.date = '2024-02-31'), /calendar date/);
  rejects((_, a) => (a.date = '2024-03-01'), /cutoff/);
  rejects((_, a) => (a.average_hrv = -3), /HRV/);
  rejects((_, a) => (a.total_sleep_duration = '360'), /sleep seconds/);
  rejects((_, a, b) => (a.id = b.id), /Duplicate ID/);
  rejects((_, a, b) => (a.date = b.date), /Multiple IDs/);
  const copy = fixture('oura');
  copy.nights[0].lowest_heart_rate++;
  assert.throws(() => make(fixture('oura'), copy), /Conflicting reimport/);
  assert.throws(() => make({ provider: '__proto__' }), /Unknown provider/);
});

test('stale inputs remain historical and cannot count as current achievements', () => {
  const late = profile([fixture('cronometer')], { asOf: '2024-05-01', goals: { satfat: 25 } });
  assert.equal(late.profile.sources[0].stale, true);
  assert.equal(metric(late, 'satfat').status, 'insufficient');
  assert.equal(metric(late, 'satfat').mean, null);
});

test('local output is new, owner-only, and resolves parent directories before writing', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'profile-check-'));
  t.after(() => rmSync(dir, { force: true, recursive: true }));
  const file = join(dir, 'preview.html');
  const repo = join(import.meta.dirname, '..');
  if (process.platform !== 'win32') {
    symlinkSync(repo, join(dir, 'alias'), 'dir');
    assert.throws(() => writePreview(join(dir, 'alias', 'test.html'), 'blocked'), /outside/);
  }
  assert.throws(() => readSource(join(repo, 'examples/oura.json')), /outside/);
  writePreview(file, 'test');
  assert.equal(readFileSync(file, 'utf8'), 'test');
  if (process.platform !== 'win32') assert.equal(statSync(file).mode & 0o777, 0o600);
  assert.throws(() => writePreview(file, 'replacement'), /unused/);
});

test('standalone local preview consumes a private sentinel, public build sees neither it nor the local profile', async (t) => {
  const { writeFileSync } = await import('node:fs');
  const { execFileSync } = await import('node:child_process');
  const { dashboard } = await import('../tools/build.mjs');
  const dir = mkdtempSync(join(tmpdir(), 'profile-isolation-'));
  t.after(() => rmSync(dir, { force: true, recursive: true }));
  const sentinel = 'LOCAL_ONLY_4519_zJ7x';
  const ring = fixture('oura');
  ring.nights[0].id = sentinel;
  const source = join(dir, 'ring.json'),
    target = join(dir, 'report.html');
  writeFileSync(source, JSON.stringify(ring), { mode: 0o600 });
  const htmlBefore = await dashboard();
  const stdout = execFileSync(
    process.execPath,
    [
      join(import.meta.dirname, '..', 'tools', 'profile-runner.mjs'),
      '--as-of',
      asOf,
      '--input',
      source,
      '--out',
      target,
    ],
    { encoding: 'utf8' },
  );
  assert.ok(!stdout.includes(sentinel) && !stdout.includes(source));
  const local = readFileSync(target, 'utf8');
  assert.ok(local.includes(sentinel));
  assert.ok(!local.includes('2011-12-17'));
  const htmlAfter = await dashboard();
  assert.ok(!htmlAfter.includes(sentinel));
  assert.ok(htmlBefore === htmlAfter);
});

test('a stale last reading blocks a target verdict even if 20 days are available', () => {
  const r = fixture('oura');
  r.nights = r.nights.filter((n) => n.date <= '2024-02-22');
  const late = profile([r, fixture('watch')], { asOf: '2024-03-01', goals: { sleep_total: 300 } });
  const duration = metric(late, 'sleep_total');
  assert.equal(duration.included, 20);
  assert.equal(duration.stale, true);
  assert.equal(duration.status, 'insufficient');
});
