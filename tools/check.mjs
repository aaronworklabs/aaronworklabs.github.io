import { checkSample, loadSample } from './build.mjs';
import { prepare } from './metrics.mjs';
import { validate, validatePrepared } from './reconcile.mjs';
import { quality } from './quality.mjs';
import assert from 'node:assert/strict';

const pack = loadSample();
checkSample(pack);
const raw = validate(pack);
const ready = quality(prepare(pack));
assert.deepEqual(ready.data.quality, pack.data.quality, 'Reviewed quality report drifted');
assert.deepEqual(ready.data.freshness, pack.data.freshness, 'Reviewed freshness dates drifted');
assert.deepEqual(raw, validatePrepared(ready));
console.log(
  raw.passed + '/' + raw.total + ' targeted comparisons on saved and regenerated results. Seven feeds checked.',
);
if (process.argv.includes('--prove')) {
  for (const [field, wrong] of [
    ['sfa_g', 23.6],
    ['days', 62],
  ]) {
    const copy = structuredClone(ready);
    copy.data.nutrient_sources.find((r) => r.id === 'sum_l4w')[field] = wrong;
    assert.throws(
      () => validatePrepared(copy),
      (err) => {
        console.log('Expected rejection — ' + err.message.split('\n')[1]);
        return err.message.includes('sum_l4w.' + field + ' ') && err.message.includes('observed ' + wrong);
      },
    );
  }
  checkSample(pack);
  assert.deepEqual(validate(quality(prepare(pack))), raw);
  console.log('Clean sample still passes.');
}
