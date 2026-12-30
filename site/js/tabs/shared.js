// Drawings used on more than one tab.
import { pointsOf, sparkline } from '../lib/charts.js';
import { dash } from '../lib/dash.js';
import { gateRow, getRows, missing, oldestFirst } from '../lib/data.js';
import { chip, encodeValue, findRow, formatValue, liveText, make, mark } from '../lib/dom.js';
import { countUnit, longDate, num } from '../lib/format.js';

// ---------- numbers and notes ----------

// One live number in the markup or in a note: data-source (the dataset), data-field, data-where and data-format.
dash.draw('number', (el) => {
  const { source, field, where, format } = el.dataset;
  if (missing(el, [source])) return;
  const row = findRow(getRows(source), where, field);
  el.textContent = formatValue(row?.[field], format, field);
  if (where === 'last' && row?.date) el.title = `As of ${longDate(row.date)}`;
});

// A section's notes. Those on how the numbers are made sit in the tab's closing block, in a list marked data-method.
dash.draw('notes', (el) => {
  if (missing(el, ['insight_notes'], true)) return;
  const method = el.hasAttribute('data-method');
  const notes = getRows('insight_notes').filter((n) => n.section === el.dataset.section && n.method === method);
  el.replaceChildren(...d3.sort(notes, (n) => +n.rank).map((n) => liveText(n.text, make('li'))));
});

// ---------- noise gates and stale sources ----------

dash.draw('gate_chip', (el) => {
  if (missing(el, ['gates'])) return;
  const gate = gateRow(el.dataset.k);
  el.replaceChildren(gate ? gateChip(gate) : '—');
});

function gateChip({ stale, status, adverse }) {
  if (stale) return chip('Stale source');
  if (status === 'insufficient') return chip('Insufficient data');
  if (status !== 'crossed') return chip('No meaningful change');
  if (adverse) return chip('Adverse change', 'bad');
  return chip(adverse === false ? 'Favorable change' : 'Beyond gate', 'ok');
}

dash.draw('stale_banner', (el) => {
  if (missing(el, ['freshness_live'])) return;
  const source = getRows('freshness_live').find((r) => r.source === el.dataset.k);
  el.hidden = !source || source.state === 'current';
  if (!source) return;
  const age = mark('freshness_live', 'age_days', `source=${encodeValue(source.source)}`, num(source.age_days, 0));
  const effect =
    source.state === 'stale'
      ? 'its tiles and charts below stop there and its gates and protocols read "insufficient data".'
      : 'tiles compare its own last 28 days, which end there.';
  el.replaceChildren(
    make('b', '', `${source.source} data ends ${longDate(source.as_of)} (${source.state}). `),
    age,
    ` days old; ${effect} Fix: ${source.fix}.`,
  );
});

// ---------- long-term habits and checks ----------

const HABIT_STATE = {
  on_track: ['On track', 'ok'],
  near: ['Near', 'warn'],
  off_track: ['Off track', 'bad'],
  insufficient: ['Not enough data', 'neutral'],
};

dash.draw('pl_list', (el) => {
  if (missing(el, ['plib_view'], true)) return;
  const habits = getRows('plib_view').filter((r) => r.tab === el.dataset.tab);
  el.replaceChildren(
    ...habits.map((r) => {
      const li = make('li', 'pl-item');
      const body = make('div', 'pl-body');
      const match = getRows('evidence').find((e) => e.id === r.metric);
      body.append(make('div', 'pl-title', r.title));
      if (match) {
        const state =
          match.status === 'met'
            ? 'Target met'
            : match.status === 'missed'
              ? 'Target missed'
              : match.status === 'observed'
                ? 'Observed'
                : 'Low coverage';
        const detail = make('p', 'pl-kpi');
        detail.append(
          chip(state, match.status === 'met' ? 'ok' : match.status === 'missed' ? 'warn' : 'neutral'),
          mark('evidence', 'mean', 'id=' + match.id, num(match.mean, match.precision)),
          ' ' + match.unit + ' · ' + match.included + '/' + match.days + ' days',
        );
        body.append(detail);
      } else {
        body.append(make('p', 'pl-action', 'Illustrative routine · ' + r.action), keyNumber(r));
      }
      li.append(body);
      return li;
    }),
  );
});

// One line: state, label, value, target, a two-year trend and the value 3 months ago
function keyNumber(habit) {
  const where = `id=${encodeValue(habit.id)}`;
  const lab = habit.kpi_kind === 'lab' ? getRows('plib_labs').find((r) => r.id === habit.id) : null;
  const state = habit.kpi_kind === 'lab' ? lab?.kpi_state || 'insufficient' : habit.kpi_state;
  const line = make('div', 'pl-kpi');
  line.append(
    chip(...(HABIT_STATE[state] || [state])),
    make('span', '', habit.kpi_label + (habit.kpi_window ? `, ${habit.kpi_window}` : '')),
  );

  if (habit.kpi_kind === 'lab') {
    const units = lab?.units && (lab.units === '%' ? '%' : ` ${lab.units}`);
    line.append(mark('plib_labs', 'value_txt', where, lab?.value_txt || '—', 'pl-v'), units || '');
  } else {
    const spelledOut = habit.kpi_dir === 'done' || ['%', 'min', 'clock', ''].includes(habit.kpi_unit || '');
    line.append(
      mark('plib_view', 'kpi_value_txt', where, habit.kpi_value_txt, 'pl-v'),
      spelledOut ? '' : ` ${countUnit(habit.kpi_unit, habit.kpi_value)}`,
    );
  }
  if (habit.kpi_target_txt && habit.kpi_dir !== 'done')
    line.append(make('span', 'pl-t', `target ${habit.kpi_target_txt}`));

  const history = oldestFirst(
    getRows('protocol_kpi_history').filter((r) => r.id === habit.id),
    'date',
  );
  if (history.length >= 3) {
    const trend = make('span', 'pl-spark');
    trend.title = 'Monthly, last 2 years';
    sparkline(trend, pointsOf(history, 'value'));
    line.append(trend);
  }
  if (habit.kpi_prev_txt) {
    const before = make('span');
    before.append('3 months ago ', mark('plib_view', 'kpi_prev_txt', where, habit.kpi_prev_txt));
    line.append(before);
  }
  return line;
}
