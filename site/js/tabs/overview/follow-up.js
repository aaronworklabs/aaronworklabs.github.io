// Overview: clinical follow-ups and what success means.
import { dash } from '../../lib/dash.js';
import { getRows, missing, oldestFirst } from '../../lib/data.js';
import { addCell, chip, encodeValue, liveText, make, mark, small, stateChip } from '../../lib/dom.js';
import { blank, longDate, num } from '../../lib/format.js';
import { assessOf } from './common.js';

// ---------- Clinical follow-up ----------

const FOLLOWUP_TONE = { completed: 'ok', scheduled: 'info', superseded: 'neutral' };

dash.draw('t_ov_followup', (el) => {
  if (missing(el, ['followup_view'], true)) return;
  el.replaceChildren(
    ...getRows('followup_view').map((r) => {
      const tr = make('tr');
      const test = make('div', 'hd-tw');
      test.append(make('b', '', r.test), r.reason ? small(r.reason) : '');
      const result = make('div', 'hd-tw');
      result.append(r.result || '', r.marker ? latestOf(r.marker) : '');
      const soon = r.days_to_due !== null && r.days_to_due <= 30;
      addCell(tr, test);
      addCell(tr, result.textContent ? result : '—');
      addCell(tr, r.due_date ? longDate(r.due_date) + (r.overdue ? ' (overdue)' : '') : 'no date');
      addCell(tr, chip(r.status, r.overdue ? 'bad' : FOLLOWUP_TONE[r.status] || (soon ? 'warn' : 'neutral')));
      addCell(tr, r.note, 'hd-lo');
      return tr;
    }),
  );
});

// The latest saved result of the marker a follow-up tracks
function latestOf(marker) {
  const latest = oldestFirst(
    getRows('labs').filter((r) => r.biomarker === marker && !blank(r.value)),
    'date',
  ).at(-1);
  const line = small(`Latest ${marker.split(' (')[0]}: `);
  if (!latest) {
    line.append('not measured yet');
    return line;
  }
  const where = `biomarker=${encodeValue(marker)}&date=${encodeValue(latest.date)}`;
  const text = `${/titer/i.test(marker) ? '1:' : ''}${latest.value} ${latest.units || ''}`.trim();
  line.append(mark('labs', 'value', where, text), ` (${longDate(latest.date)})`);
  return line;
}

// ---------- What success means, and the data behind it ----------

dash.draw('t_ov_defs', (el) => {
  if (missing(el, ['assessments'], true)) return;
  el.replaceChildren(
    ...assessOf('definition').map((r) => {
      const tr = make('tr');
      addCell(tr, r.goal);
      addCell(tr, liveText(r.definition, make('div', 'hd-tw')));
      addCell(tr, r.basis, 'hd-lo');
      addCell(tr, liveText(r.note, make('div', 'hd-tw')), 'hd-lo');
      return tr;
    }),
  );
});

dash.draw('t_ov_sources', (el) => {
  if (missing(el, ['assessments', 'freshness_live'], true)) return;
  const live = {};
  getRows('freshness_live').forEach((r) => {
    live[r.source] = r;
  });
  el.replaceChildren(
    ...assessOf('source').map((r) => {
      const tr = make('tr');
      const w = `id=${encodeValue(r.id)}`;
      const l = live[r.label] || {};
      addCell(tr, r.label);
      const c = addCell(tr, '', 'hd-r');
      c.replaceChildren(mark('assessments', 'as_of', w, longDate(r.as_of)));
      const a = addCell(tr, '', 'hd-r');
      a.replaceChildren(mark('assessments', 'age_days', w, `${num(r.age_days, 0)} d`));
      addCell(tr, stateChip(r.state));
      addCell(tr, l.state ? stateChip(l.state, ` · ${num(l.age_days, 0)} d`) : '—');
      return tr;
    }),
  );
});
