import assert from 'node:assert/strict';
import { test } from 'node:test';
import '../site/vendor/d3.min.js';
import { dash } from '../site/js/lib/dash.js';
import { awayFor, resultNear } from '../site/js/lib/data.js';

const load = (data) => dash.load({ data, rows: {} });

test('the nearest marker wins in either input order and conflicting ties stay blank', () => {
  const result = (date, value) => ({ date, value, biomarker: 'example' });
  const exact = result('2011-06-04', 5);
  const earlier = result('2011-06-02', 1);
  const later = result('2011-06-06', 3);
  const lookup = () => resultNear('example', '2011-06-04');
  for (const labs of [
    [earlier, exact, later],
    [later, earlier, exact],
  ]) {
    load({ labs });
    assert.equal(lookup(), '5');
  }
  load({ labs: [earlier, later] });
  assert.equal(lookup(), '—');
  load({ labs: [earlier, { ...later, value: 1 }] });
  assert.equal(lookup(), '1');
  load({ labs: [result('2011-06-01', 2), result('', 1), result(null, 4), { ...exact, biomarker: 'different' }] });
  assert.equal(lookup(), '—');
  assert.equal(resultNear('example', null), '—');
});

test('overlapping trips on leap day occupy one of 366 days', () => {
  load({ travel: ['2008-02-29', '2008-02-29', '2010-01-01'].map((date, i) => ({ date, place: String(i), kind: 'day' })) });
  const years = awayFor('year');
  assert.deepEqual(years['2008'], { days: 1, frac: 1 / 366, text: '0, 1' });
  assert.equal(years['2010'].frac, 1 / 365);
});
