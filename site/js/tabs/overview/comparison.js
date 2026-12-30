// Overview: each measure against a reference population.
import { dash } from '../../lib/dash.js';
import { getRows, missing } from '../../lib/data.js';
import { addCell, addCellOf, chip, encodeValue, groupRow, liveText, make, mark, small } from '../../lib/dom.js';
import { isNumber, longDate, num } from '../../lib/format.js';
import { words } from '../../lib/text.js';

const cohortRows = () => getRows('cohort').filter((r) => !r.disputed && r.id !== 'obs_0');

// where a lab result sits against its reference, in words
const labPlace = (r, lv) => {
  if (!lv || !isNumber(lv.latest)) return null;
  const v = +lv.latest;
  const ref = +r.lab_ref;
  const u = String(lv.units || '');
  if (r.lab === 'lpa') {
    if (u.toLowerCase().indexOf('nmol') < 0)
      return v >= 70
        ? { where: 'at or over 70 mg/dL, the high line', tone: 'bad', chip: 'High' }
        : { where: 'under the 70 mg/dL high line; the median needs nmol/L', tone: 'neutral', chip: 'Typical' };
    return v >= 150
      ? { where: 'at or over 150 nmol/L, the high line', tone: 'bad', chip: 'High' }
      : v <= ref
        ? { where: words('cohort.lpa.under', { ref }), tone: 'ok', chip: 'Better' }
        : { where: words('cohort.lpa.over', { ref }), tone: 'neutral', chip: 'Typical' };
  }
  if (r.lab === 'hscrp')
    return v < ref
      ? { where: words('cohort.hscrp.under', { ref }), tone: 'ok', chip: 'Better' }
      : v < 1
        ? { where: words('cohort.hscrp.over', { ref }), tone: 'neutral', chip: 'Typical' }
        : v <= 3
          ? { where: 'between 1 and 3 mg/L, the average-risk band', tone: 'warn', chip: 'Watch' }
          : { where: 'over 3 mg/L: recheck, a cold or a hard session can do this', tone: 'warn', chip: 'Recheck' };
  if (r.lab_kind === 'threshold')
    return v < ref
      ? { where: `under the ${ref}% prediabetes line`, tone: 'ok', chip: 'Normal' }
      : v < 6.5
        ? { where: 'in the prediabetes range (5.7 to 6.4%)', tone: 'warn', chip: 'Watch' }
        : { where: 'in the diabetes range (6.5% or more)', tone: 'bad', chip: 'High' };
  return v < ref
    ? { where: words('cohort.average.under', { ref }), tone: 'ok', chip: 'Better' }
    : { where: words('cohort.average.over', { ref }), tone: 'warn', chip: 'Worse' };
};

const labDecimals = (v) => (Math.abs(+v) < 1 ? 2 : Math.abs(+v) < 10 ? 1 : 0);

// where a value sits in a reference range
const percentileStrip = (r) => {
  const P = String(r.pts || '')
    .split('|')
    .filter(Boolean)
    .map((s) => {
      const i = s.indexOf(':');
      return [+s.slice(0, i), +s.slice(i + 1)];
    });
  if (P.length < 3 || !isNumber(r.you)) return null;
  const Wd = 132;
  const Ht = 18;
  const v = +r.you;
  const lo = Math.min(P[0][1], v);
  const hi = Math.max(P.at(-1)[1], v);
  const pad = (hi - lo) * 0.06 || 1;
  const x = d3
    .scaleLinear()
    .domain([lo - pad, hi + pad])
    .range([5, Wd - 5]);
  const box = make('span', 'co-strip');
  const svg = d3
    .select(box)
    .append('svg')
    .attr('width', Wd)
    .attr('height', Ht)
    .attr('viewBox', `0 0 ${Wd} ${Ht}`)
    .attr('role', 'img')
    .attr(
      'aria-label',
      `Your ${r.label} of ${num(v, 1)} against the reference range from the ${P[0][0]}th to the ${P.at(-1)[0]}th percentile, ticks at the quartiles`,
    );
  svg
    .append('line')
    .attr('class', 'co-rng')
    .attr('x1', x(P[0][1]))
    .attr('x2', x(P.at(-1)[1]))
    .attr('y1', Ht / 2)
    .attr('y2', Ht / 2);
  P.filter(([p]) => p === 25 || p === 50 || p === 75).forEach(([p, pv]) =>
    svg
      .append('line')
      .attr('class', p === 50 ? 'co-med' : 'co-q')
      .attr('x1', x(pv))
      .attr('x2', x(pv))
      .attr('y1', Ht / 2 - (p === 50 ? 6 : 4))
      .attr('y2', Ht / 2 + (p === 50 ? 6 : 4)),
  );
  svg
    .append('circle')
    .attr('cx', x(v))
    .attr('cy', Ht / 2)
    .attr('r', 4.5)
    .attr('class', `co-you co-${r.tone || 'neutral'}`);
  return box;
};

const references = () =>
  d3.sort(
    cohortRows().filter((r) => r.kind === 'ref'),
    (r) => +r.order,
  );
const labFor = (r) => getRows('lab_view').find((lab) => lab.id === r.lab);

dash.draw('t_cohort', (el) => {
  if (missing(el, ['cohort'], true)) return;
  const groups = d3.groups(references(), (r) => r.group);
  el.replaceChildren(
    ...groups.flatMap(([group, rows]) => [groupRow(5, group), ...rows.map((r) => (r.lab ? labRow(r) : measureRow(r)))]),
  );
});

const comparedWith = (r) => {
  const cell = make('div', 'hd-tw');
  cell.append(r.cohort || '', r.ref_text ? small(r.ref_text) : '');
  return cell;
};

const nameCell = (label, note) => {
  const cell = make('div', 'hd-tw');
  cell.append(make('b', '', label), note ? small(note) : '');
  return cell;
};

function labRow(r) {
  const lab = labFor(r);
  const place = labPlace(r, lab);
  const tr = make('tr');
  addCell(tr, nameCell(r.label, lab?.latest_date && `latest draw ${longDate(lab.latest_date)}`));
  if (isNumber(lab?.latest)) {
    const value = num(lab.latest, labDecimals(lab.latest));
    addCellOf(tr, 'hd-r', mark('lab_view', 'latest', `id=${r.lab}`, value), lab.units ? small(lab.units) : '');
  } else addCell(tr, 'not measured', 'hd-r');
  addCell(tr, comparedWith(r), 'hd-lo');
  addCell(tr, place && make('div', 'hd-tw', place.where));
  addCell(tr, place && chip(place.chip, place.tone));
  return tr;
}

function measureRow(r) {
  const tr = make('tr');
  const text = r.you_text || num(r.you, 1);
  addCell(tr, nameCell(r.label, r.you_note));
  addCell(tr, isNumber(r.you) ? mark('cohort', 'you', `id=${encodeValue(r.id)}`, text) : r.you_text, 'hd-r');
  addCell(tr, comparedWith(r), 'hd-lo');
  const where = make('div', 'hd-tw');
  where.append(percentileStrip(r) || '—');
  addCell(tr, where);
  addCell(tr, 'Illustrative');
  return tr;
}

dash.draw('cohort_obs', (el) => {
  if (missing(el, ['cohort'], true)) return;
  const observations = d3.sort(
    cohortRows().filter((r) => r.kind === 'obs'),
    (r) => +r.order,
  );
  el.replaceChildren(...observations.map((r) => liveText(r.text, make('li'))), make('li', '', labObservation()));
});

function labObservation() {
  const placed = references()
    .filter((r) => r.lab)
    .map((r) => ({ label: r.label, place: labPlace(r, labFor(r)) }))
    .filter((r) => r.place);
  if (!placed.length) return 'Labs: no draws on file for these markers.';
  const flagged = placed.some((r) => ['warn', 'bad'].includes(r.place.tone));
  const reading = flagged
    ? 'The rows marked Watch, Worse or High are where the population comparison is least flattering; an average is not a target, so read them against your goals on the Labs tab.'
    : 'None sits on the wrong side of its reference.';
  return `Labs, from your latest draws: ${placed.map((r) => `${r.label} ${r.place.where}`).join('; ')}. ${reading}`;
}

dash.draw('t_cohort_src', (el) => {
  if (missing(el, ['cohort'], true)) return;
  el.replaceChildren(
    ...d3
      .sort(
        cohortRows().filter((r) => r.kind === 'ref'),
        (r) => +r.order,
      )
      .map((r) => {
        const tr = make('tr');
        addCell(tr, r.label);
        addCell(tr, r.caveat ? make('div', 'hd-tw', r.caveat) : '—');
        addCell(tr, make('div', 'hd-tw', r.source), 'hd-lo');
        return tr;
      }),
  );
});
