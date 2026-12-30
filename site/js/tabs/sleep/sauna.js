// Sleep: sauna sessions, their heat and the nights after.
import { COLORS, barChart, lineChart } from '../../lib/charts.js';
import { dash } from '../../lib/dash.js';
import { getRows, missing, newestFirst, oldestFirst, targetOf } from '../../lib/data.js';
import { addCell, addCellOf, addNumber, encodeValue, groupRow, make, mark, small, span, tile } from '../../lib/dom.js';
import { DAY, isNumber, isoDate, lowerFirst, num, parseDate, shortDate, signed } from '../../lib/format.js';
import { fill, words } from '../../lib/text.js';

const saunaRows = () => getRows('sauna_summary');

dash.draw('sa_tiles', (el) => {
  if (missing(el, ['sauna_summary'], true)) return;
  const S = saunaRows();
  const by = (id) => S.find((r) => r.id === id) || {};
  const yrs = newestFirst(
    S.filter((r) => r.kind === 'year'),
    'period',
  );
  const mos = oldestFirst(
    S.filter((r) => r.kind === 'month'),
    'period',
  );
  const r4 = by('r_4w');
  const cur = yrs[0] || {};
  const prev = yrs[1] || {};
  const first = mos.length ? d3.utcFormat('%b %Y')(parseDate(`${mos[0].period}-01`)) : '';
  const d4 = make('span');
  d4.append(
    mark('sauna_summary', 'sessions', 'id=r_4w', num(r4.sessions, 0)),
    ' sessions; the 12 weeks before ',
    mark('sauna_summary', 'per_week', 'id=r_12w', num(by('r_12w').per_week, 1)),
    ' a week',
  );
  const wk = (r) => {
    const s = make('span');
    s.append(mark('sauna_summary', 'per_week', `id=${encodeValue(r.id)}`, num(r.per_week, 1)), ' a week');
    return s;
  };
  el.replaceChildren(
    tile('Last 4 weeks', mark('sauna_summary', 'per_week', 'id=r_4w', num(r4.per_week, 1)), 'a week', d4),
    tile(
      `${cur.period || ''} so far`,
      mark('sauna_summary', 'sessions', `id=${encodeValue(cur.id)}`, num(cur.sessions, 0)),
      'sessions',
      wk(cur),
    ),
    tile(
      String(prev.period || ''),
      mark('sauna_summary', 'sessions', `id=${encodeValue(prev.id)}`, num(prev.sessions, 0)),
      'sessions',
      wk(prev),
    ),
    tile(
      `Since ${first}`,
      num(
        d3.sum(yrs, (r) => +r.sessions || 0),
        0,
      ),
      'sessions',
      `${num(
        d3.sum(yrs, (r) => +r.days || 0),
        0,
      )} days with a tag`,
    ),
  );
});

dash.draw('ch_sa_month', (el) => {
  if (missing(el, ['sauna_summary'])) return;
  const mos = oldestFirst(
    saunaRows().filter((r) => r.kind === 'month'),
    'period',
  );
  const target = targetOf('sauna');
  barChart(el, {
    height: 200,
    aria: 'Sauna sessions each month since the first Oura sauna tag, with the target line',
    name: 'Sessions',
    yFmt: (v) => num(v, 0),
    refs: target ? [{ y: (target * 52) / 12, label: `${num(target, 0)} a week` }] : [],
    data: mos.map((r) => ({
      y: +r.sessions || 0,
      xl: d3.utcFormat('%b ’%y')(parseDate(`${r.period}-01`)),
      muted: r.partial,
      tip: r.label + (r.partial ? ' (so far)' : ''),
      lines: [`Sessions: ${num(r.sessions, 0)}`, `Days with a tag: ${num(r.days, 0)}`],
    })),
  });
});

const heatRows = () => getRows('sauna_heat');

const heatOf = (k) => heatRows().filter((r) => r.kind === k);

const heatByLabel = (k, lab) => heatOf(k).find((r) => r.label === lab) || {};

const heat = (id) => heatRows().find((r) => r.id === id) || {};

dash.draw('sh_tiles', (el) => {
  if (missing(el, ['sauna_heat'], true)) return;
  const yrs = oldestFirst(heatOf('year'), 'label');
  const y1 = yrs.at(-1) || {};
  const y0 = yrs.find((r) => r.label === words('sleep.sauna.compare-year')) || yrs[0] || {};
  const l4 = heatByLabel('recent', 'Latest 4 weeks');
  const p12 = heatByLabel('recent', 'The 12 weeks before');
  const found = d3.sum(heatOf('session'), (r) => (r.found ? 1 : 0));
  const recent = (+l4.found_n || 0) + (+p12.found_n || 0);
  const anyRec = heat('sf_any_recovery');
  const dose = heat('sf_dose_recovery');
  const wy = (r) => `id=${encodeValue(r.id)}`;
  const lastWk = heatOf('week')
    .map((r) => String(r.week))
    .sort()
    .slice(-1)[0];
  el.replaceChildren(
    tile(
      `Sessions a week, 4 weeks to ${shortDate(lastWk ? isoDate(Date.parse(`${lastWk}T00:00:00Z`) + 6 * DAY) : '')}`,
      mark('sauna_heat', 'per_week', wy(l4), num(l4.per_week, 2)),
      '',
      span(
        'the 12 weeks before: ',
        num(p12.per_week, 2),
        `; target ${targetOf('sauna')}; tagged plus sessions the ring found`,
      ),
      l4.per_week >= 0.75 * targetOf('sauna') ? 'ok' : 'warn',
    ),
    tile(
      `Warm stretch per session, ${y1.label || ''}`,
      mark('sauna_heat', 'med_m98', wy(y1), num(y1.med_m98, 0)),
      'min',
      span('median minutes at 98.6 F or more on the ring; ', y0.label || '', ': ', num(y0.med_m98, 0), ' min'),
      +y1.med_m98 < +y0.med_m98 - 2 ? 'warn' : 'ok',
    ),
    tile(
      `Minutes at 102 F+ a week, ${y1.label || ''}`,
      mark('sauna_heat', 'wk_m102', wy(y1), num(y1.wk_m102, 1)),
      'min',
      span(
        y0.label || '',
        ': ',
        num(y0.wk_m102, 1),
        '; median peak ',
        num(y1.med_peak_f, 1),
        ' F (',
        num(y0.med_peak_f, 1),
        ' in ',
        y0.label || '',
        ')',
      ),
      +y1.wk_m102 < +y0.wk_m102 / 2 ? 'warn' : 'ok',
    ),
    tile(
      'Sessions only the ring caught',
      span(num(found, 0)),
      '',
      span(
        `untagged days with 10+ minutes at 100 F; ${
          recent ? `${num(recent, 0)} in the latest 16 weeks` : 'none in the latest 16 weeks'
        }`,
      ),
      'info',
    ),
    tile(
      'Next-night recovery after a session',
      mark('sauna_heat', 'effect', 'id=sf_any_recovery', signed(anyRec.effect, 2)),
      'SD',
      span(
        '95% ',
        signed(anyRec.ci_lo, 2),
        ' to ',
        signed(anyRec.ci_hi, 2),
        '; more heat per session: ',
        signed(dose.effect, 2),
        ' SD per 10 min at 102 F+ (',
        dose.verdict || '—',
        ')',
      ),
      'info',
    ),
  );
});

dash.draw('ch_sh', (el) => {
  if (missing(el, ['sauna_heat'])) return;
  const wk = oldestFirst(heatOf('week'), 'week');
  const roll = (f) =>
    wk.map((r, i) => {
      const s = wk.slice(Math.max(0, i - 3), i + 1);
      return {
        x: parseDate(r.week),
        y: d3.mean(s, (z) => +z[f] || 0),
        wk: parseDate(r.week),
        r: { n: s.length, ses: d3.sum(s, (z) => +z.sessions || 0), end: r.week },
      };
    });
  lineChart(el, {
    height: 230,
    aria: 'Minutes a week at 100, 102 and 104 F or more on the ring during sauna sessions, 4-week average',
    series: [
      { name: '100 F+', color: COLORS[0], pts: roll('m100') },
      { name: '102 F+', color: COLORS[1], pts: roll('m102') },
      { name: '104 F+', color: COLORS[2], pts: roll('m104') },
    ],
    tipFmt: (v) => `${num(v, 0)} min a week`,
    tipRow: (q) => [`n = ${q.ses} sessions in the ${q.n} weeks averaged`],
    snap: 4,
    y0: true,
    yFmt: (v) => d3.format('~f')(v),
  });
  const lg = make('div', 'hd-legend');
  ['100 F+', '102 F+', '104 F+'].forEach((t, k) => {
    const s = make('span');
    const i = make('i', 'hd-dot');
    i.style.background = COLORS[k];
    s.append(i, t);
    lg.append(s);
  });
  lg.append(make('span', null, 'Lines: 4-week average of minutes a week'));
  el.prepend(lg);
});

const HEAT_KIND = { year: 'Year', phase: 'Life phase', ring: 'Ring', recent: 'Recent' };

dash.draw('t_sh_year', (el) => {
  if (missing(el, ['sauna_heat'], true)) return;
  const out = [];
  ['year', 'phase', 'ring', 'recent'].forEach((k) => {
    const rows = heatOf(k);
    if (!rows.length) return;
    out.push(groupRow(9, make('b', null, HEAT_KIND[k])));
    rows.forEach((r) => {
      const tr = make('tr');
      const w = `id=${encodeValue(r.id)}`;
      addCell(tr, r.label);
      addCellOf(
        tr,
        'hd-r',
        mark('sauna_heat', 'sessions', w, num(r.sessions, 0)),
        +r.found_n ? small(`${num(r.found_n, 0)} found by the ring`) : '',
      );
      addCellOf(tr, 'hd-r', mark('sauna_heat', 'per_week', w, num(r.per_week, 2)));
      addCellOf(tr, 'hd-r', mark('sauna_heat', 'med_m98', w, num(r.med_m98, 0)));
      addCellOf(tr, 'hd-r', mark('sauna_heat', 'med_m100', w, num(r.med_m100, 1)));
      addCellOf(tr, 'hd-r', mark('sauna_heat', 'med_m102', w, num(r.med_m102, 1)));
      addCellOf(tr, 'hd-r hd-lo', mark('sauna_heat', 'med_peak_f', w, num(r.med_peak_f, 1)));
      addCellOf(
        tr,
        'hd-r hd-lo',
        mark('sauna_heat', 'share_10_102', w, isNumber(r.share_10_102) ? `${num(+r.share_10_102, 0)}%` : '—'),
      );
      addCellOf(tr, 'hd-r', mark('sauna_heat', 'wk_m102', w, num(r.wk_m102, 1)));
      out.push(tr);
    });
  });
  el.replaceChildren(...out);
});

const HEAT_VERDICT = {
  clear: ['Clear', 'warn'],
  suggestive: ['Suggestive', 'neutral'],
  'no clear effect': ['No clear effect', 'neutral'],
  shift: ['Shifts', 'neutral'],
  'no clear shift': ['No clear shift', 'neutral'],
};

dash.draw('t_sh_eff', (el) => {
  if (missing(el, ['sauna_heat'], true)) return;
  const byOutcome = d3.groups(heatOf('effect'), (r) => r.outcome);
  el.replaceChildren(
    ...byOutcome.map(([, rows]) => {
      const [any, dose] = ['any', 'dose'].map((model) => rows.find((r) => r.model === model));
      const tr = make('tr');
      addCell(tr, `${rows[0].outcome_label} (${rows[0].unit})`);
      [any, dose].forEach((r) => (r ? effectCell(tr, r) : addCell(tr, '—', 'hd-r')));
      addCell(tr, any && `${num(any.n_on, 0)} of ${num(any.n, 0)}`, 'hd-r hd-lo');
      return tr;
    }),
  );
});

const isSignal = (r) => ['clear', 'suggestive'].includes(r.verdict);
const heatDecimals = (r) => Math.max(+r.dec || 0, 1);
const heatEffect = (r) => mark('sauna_heat', 'effect', `id=${encodeValue(r.id)}`, signed(r.effect, heatDecimals(r)));

function effectCell(tr, r) {
  const show = (v) => signed(v, heatDecimals(r));
  const [verdict] = HEAT_VERDICT[r.verdict] || [r.verdict];
  const range = small(`${show(r.ci_lo)} to ${show(r.ci_hi)}; ${verdict.toLowerCase()}`);
  addCellOf(tr, `hd-r${isSignal(r) ? ' hd-strong' : ''}`, heatEffect(r), range);
}

// ---------- is the heat worth tracking? the evidence, with the numbers from these nights ----------

const SOURCES = [
  ['Laukkanen 2015, JAMA Internal Medicine', 'https://pubmed.ncbi.nlm.nih.gov/25705824/'],
  ['Brunt 2016, Journal of Physiology', 'https://pubmed.ncbi.nlm.nih.gov/27270841/'],
  ['Passive heating trials pooled, 2025', 'https://pmc.ncbi.nlm.nih.gov/articles/PMC12490526/'],
  [
    'Harvard Health on the 8-week trial',
    'https://health.harvard.edu/heart-health/can-regular-sauna-sessions-support-a-healthy-heart',
  ],
];

dash.draw('sh_lit', (el) => {
  if (missing(el, ['sauna_heat'], true)) return;
  const years = oldestFirst(heatOf('year'), 'label');
  const [first, latest] = [years[0], years.at(-1)];
  const recent = heatByLabel('recent', 'Latest 4 weeks');
  const values = {
    own: ownNights(),
    perWeek: mark('sauna_heat', 'per_week', `id=${encodeValue(recent.id)}`, num(recent.per_week, 2)),
    warm: mark('sauna_heat', 'med_m98', `id=${encodeValue(latest.id)}`, num(latest.med_m98, 0)),
    year: latest.label,
    warmFirst: num(first.med_m98, 0),
    firstYear: first.label,
  };
  el.replaceChildren(...words('sleep.sauna.evidence').map((name) => item(...fill(name, values))), item(...sourceLinks()));
});

function item(...content) {
  const li = make('li');
  li.append(...content);
  return li;
}

// What a session went with the next night, in a sentence
function ownNights() {
  const [any, dose] = ['any', 'dose'].map((model) => heatOf('effect').filter((r) => r.model === model && isSignal(r)));
  const named = any.map((r) => span(lowerFirst(r.outcome_label), ' ', heatEffect(r), ' ', r.unit));
  const list = named.flatMap((name, i) => (i ? [i === named.length - 1 ? ' and ' : ', ', name] : [name]));
  return span(
    ...(named.length
      ? ['A session day went with ', ...list, ' the next night (suggestive: p under 0.05, not past the correction), ']
      : ['A session day went with no clear change the next night, ']),
    'and recovery moved ',
    mark('sauna_heat', 'effect', 'id=sf_any_recovery', signed(heat('sf_any_recovery').effect, 2)),
    ' SD (no clear effect). ',
    dose.length
      ? `More heat per session showed some link: ${dose.map((r) => lowerFirst(r.outcome_label)).join(', ')}.`
      : 'The supplied estimates show no clear association with minutes at 102 °F or above.',
  );
}

function sourceLinks() {
  const links = SOURCES.flatMap(([title, url], i) => {
    const link = make('a', null, title);
    Object.assign(link, { href: url, target: '_blank', rel: 'noopener noreferrer' });
    return i ? ['; ', link] : [link];
  });
  return [make('b', null, 'Sources. '), ...links];
}

// ---------- by year, and by sessions in the week before ----------

dash.draw('t_sa_year', (el) => {
  if (missing(el, ['sauna_summary'], true)) return;
  const years = saunaRows().filter((r) => r.kind === 'year');
  el.replaceChildren(
    ...newestFirst(years, 'period').map((r) => {
      const tr = make('tr');
      const cell = (field, text) => addNumber(tr, 'sauna_summary', field, `id=${encodeValue(r.id)}`, text);
      addCell(tr, r.label);
      cell('sessions', num(r.sessions, 0));
      cell('per_week', num(r.per_week, 1));
      cell('weeks_3', num(r.weeks_3, 0)).append(` of ${num(r.weeks_n, 0)}`);
      cell('rest_pct', isNumber(r.rest_pct) ? `${num(r.rest_pct, 0)}%` : '—');
      return tr;
    }),
  );
});

const BIN_COLUMNS = [
  ['nights', 0, 'hd-lo'],
  ['hrv', 1],
  ['low_hr', 1],
  ['deep', 0, 'hd-lo'],
  ['readiness', 1],
];

dash.draw('t_sa_bins', (el) => {
  if (missing(el, ['sauna_summary'], true)) return;
  const bins = saunaRows().filter((r) => r.kind === 'bin');
  el.replaceChildren(
    ...d3
      .sort(bins, (r) => +r.period)
      .map((r) => {
        const tr = make('tr');
        addCell(tr, r.label);
        BIN_COLUMNS.forEach(([field, decimals, className]) =>
          addNumber(tr, 'sauna_summary', field, `id=${encodeValue(r.id)}`, num(r[field], decimals), className),
        );
        return tr;
      }),
  );
});
