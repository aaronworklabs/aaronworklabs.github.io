// Data: freshness, coverage, noise gates and the changelog.
import { dash } from '../../lib/dash.js';
import { DURATION_GATES, getRows, missing } from '../../lib/data.js';
import { addCell, chip, make, stateChip } from '../../lib/dom.js';
import { hoursMinutes, isNumber, longDate, num, signed } from '../../lib/format.js';

// A table straight from a dataset. columns: [field, how to show it, class]
function plainTable(el, dataset, columns) {
  if (missing(el, [dataset], true)) return;
  el.replaceChildren(
    ...getRows(dataset).map((r) => {
      const tr = make('tr');
      columns.forEach(([field, show = (v) => v, className]) => addCell(tr, show(r[field], r), className));
      return tr;
    }),
  );
}

const count = (v) => num(v, 0);

dash.draw('t_fresh', (el) =>
  plainTable(el, 'freshness_live', [
    ['source'],
    ['as_of', longDate],
    ['age_days', count, 'hd-r'],
    ['state', (v) => stateChip(v)],
    ['aging_days', count, 'hd-r'],
    ['stale_days', count, 'hd-r'],
    ['fix'],
  ]),
);

dash.draw('t_quality', (el) =>
  plainTable(el, 'quality', [['source'], ['coverage'], ['last_ingest'], ['validation'], ['known_gaps']]),
);

const isDuration = (gate) => DURATION_GATES.includes(gate.id);
const WHOLE_GATES = ['steps', 'active_kcal', 'kcal', 'protein', 'sodium'];
const figure = (v, gate) => (isDuration(gate) ? hoursMinutes(v) : num(v, WHOLE_GATES.includes(gate.id) ? 0 : 1));
const change = (v, gate) => (isDuration(gate) ? hoursMinutes(v, true) : signed(v, WHOLE_GATES.includes(gate.id) ? 0 : 1));

function gateLabel(label, gate) {
  const unit = isDuration(gate) ? gate.unit !== 'min' && 'per day' : gate.unit !== 'nights' && gate.unit;
  return unit ? `${label} (${unit})` : label;
}

function gateStatus(status, { stale, adverse }) {
  if (stale) return chip('stale');
  return chip(status, status === 'crossed' ? (adverse ? 'bad' : 'ok') : 'neutral');
}

dash.draw('t_gates', (el) =>
  plainTable(el, 'gates', [
    ['label', gateLabel],
    ['source'],
    ['as_of', longDate],
    ['last28_mean', figure, 'hd-r'],
    ['prior90_mean', figure, 'hd-r'],
    ['delta', change, 'hd-r'],
    ['gate', (v, gate) => (isNumber(v) ? `±${figure(v, gate)}` : '—'), 'hd-r'],
    ['last28_n', count, 'hd-r'],
    ['status', gateStatus],
  ]),
);

dash.draw('t_rcv', (el) =>
  plainTable(el, 'lab_rcv', [
    ['biomarker'],
    ['cvi_pct', (v) => num(v, 2), 'hd-r'],
    ['cva_pct', (v) => num(v, 2), 'hd-r'],
    ['rcv_pct', (v) => num(v, 1), 'hd-r'],
    ['note'],
  ]),
);

dash.draw('t_changelog', (el) => plainTable(el, 'changelog', [['date', longDate], ['figure'], ['old'], ['new'], ['note']]));
