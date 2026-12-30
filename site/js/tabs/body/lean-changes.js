// Body: what the lean and fat changes between scans went with.
import { COLORS, GRAY } from '../../lib/charts.js';
import { dash } from '../../lib/dash.js';
import { getRows, missing } from '../../lib/data.js';
import { emptyNote, encodeValue, mark } from '../../lib/dom.js';
import { pairedForest } from '../../lib/forest.js';
import { blank, longDate, lowerFirst, num, shortDate, signed } from '../../lib/format.js';
import { scatterPlot } from '../../lib/scatter.js';
import { showCase } from './common.js';

// the change at each scan interval, in lb
const OUTCOMES = {
  lean: { name: 'Lean', field: 'lean_change_norm', color: COLORS[0] },
  fat: { name: 'Fat', field: 'fat_change_norm', color: COLORS[1] },
};
const DAYS_IN_MONTH = 30.44;

const links = (group) => getRows('lean_attribution').filter((r) => r.grp === group);
const decimals = (driver) => (driver === 'protein_g_kg' ? 2 : 0);

// ---------- the sentences: the measure most strongly tied to an outcome ----------

// A sentence names its measures and its outcome: data-grp and data-out on '.la-say'
function strongestFor(el) {
  const { grp, out } = el.closest('.la-say').dataset;
  return links(grp).find((r) => r.outcome === out && r.strongest);
}

dash.draw('la_case', (el) => {
  if (missing(el, ['lean_attribution'])) return;
  showCase(el, strongestFor(el)?.verdict === 'clear');
});

dash.draw('la_name', (el) => {
  if (missing(el, ['lean_attribution'])) return;
  const name = strongestFor(el)?.driver_label || '—';
  el.textContent = el.dataset.case === 'lower' ? lowerFirst(name) : name;
});

const FIGURE = { n: (v) => num(v, 0), r2: (v) => num(v, 2) };

dash.draw('la_num', (el) => {
  if (missing(el, ['lean_attribution'])) return;
  const link = strongestFor(el);
  const field = el.dataset.f;
  const show = FIGURE[field] || ((v) => signed(v, 2));
  el.replaceChildren(link ? mark('lean_attribution', field, `id=${encodeValue(link.id)}`, show(link[field])) : '—');
});

dash.draw('la_per', (el) => {
  if (missing(el, ['lean_attribution'])) return;
  el.textContent = strongestFor(el)?.per_label || '—';
});

// ---------- the link per 1 SD of each measure ----------

// short enough for a phone; the tooltips and the sentences use the full names
const SHORT_LABEL = {
  kcal: 'Intake',
  net_kcal_apple: 'Net after burn',
  protein_g_kg: 'Protein',
  net_kcal_scale: 'Net, scale *',
  sets_wk: 'Working sets',
  legs_sets_wk: 'Leg sets',
  arms_sets_wk: 'Arm sets',
};

dash.draw('la_forest', (el) => {
  if (missing(el, ['lean_attribution'], true)) return;
  const measures = d3.groups(links(el.dataset.grp), (r) => r.driver);
  const kind = el.dataset.grp === 'energy' ? 'calorie or protein' : 'lifting volume';
  pairedForest(el, measures.map(forestRow), {
    aria: `Change in lean and fat mass per month for a 1 SD higher ${kind} measure, with 95% intervals`,
  });
});

function forestRow([driver, rows]) {
  const [{ driver_label: label, circular, sd, unit, n }] = rows;
  const both = Object.keys(OUTCOMES).flatMap((outcome) => rows.filter((r) => r.outcome === outcome));
  return {
    label: SHORT_LABEL[driver] || label + (circular ? ' *' : ''),
    pair: both.map((r) => ({
      value: r.per_sd,
      lo: r.sd_lo,
      hi: r.sd_hi,
      color: circular ? GRAY : OUTCOMES[r.outcome].color,
      clear: r.verdict === 'clear',
    })),
    tip: [
      label,
      ...both.map(
        (r) =>
          `${r.outcome_label}: ${signed(r.slope, 2)} lb a month ${r.per_label} (95% ${signed(r.lo, 2)} to ${signed(r.hi, 2)}), R² ${num(r.r2, 2)}, p ${num(r.p, 3)}`,
      ),
      `1 SD = ${num(sd, decimals(driver))} ${unit} · ${num(n, 0)} intervals`,
      ...(circular ? ['Built from the weight change, so it shares signal with the DEXA mass change'] : []),
    ],
  };
}

// ---------- each scan interval against one measure ----------

// The measures to pick from, the closest link first
dash.draw('la_pick', (picker) => {
  const { grp, lead } = picker.dataset;
  const rows = d3.sort(
    links(grp).filter((r) => r.outcome === lead),
    (a, b) => a.circular - b.circular || b.r2 - a.r2,
  );
  const keep = picker.value;
  picker.replaceChildren(
    ...rows.map((r) => new Option(r.driver_label + (r.circular ? ' (built from the scale)' : ''), r.driver)),
  );
  const picked = rows.find((r) => r.driver === keep) || rows.find((r) => r.strongest);
  if (picked) picker.value = picked.driver;
});

dash.draw('la_scatter', (el) => {
  if (missing(el, ['lean_attribution', 'windows_dexa'], true)) return;
  const driver = dash.picked(el.dataset.pick);
  const outcomes = el.dataset.outs.split(' ');
  const fits = links(el.dataset.grp).filter((r) => r.driver === driver && outcomes.includes(r.outcome));
  if (!fits.length) {
    el.replaceChildren();
    return;
  }
  const { driver_label: label, unit } = fits[0];
  const perMonth = (row, outcome) => row[OUTCOMES[outcome].field] / (row.days / DAYS_IN_MONTH);
  const intervals = getRows('windows_dexa').filter(
    (r) => /^(full|training)/.test(r.correction) && !blank(r[driver]) && r.days > 0,
  );
  const points = intervals.flatMap((row) =>
    outcomes
      .filter((outcome) => !blank(row[OUTCOMES[outcome].field]))
      .map((outcome) => ({ x: +row[driver], y: perMonth(row, outcome), color: OUTCOMES[outcome].color, row })),
  );
  if (points.length < 3) {
    emptyNote(el, 'Fewer than 3 scan intervals have this measure.');
    return;
  }
  scatterPlot(el, {
    height: 260,
    aria: `${outcomes.join(' and ')} change per month in each scan interval against ${label.toLowerCase()}, with the fitted line`,
    points,
    fits: fits.map((fit) => ({ fit, color: OUTCOMES[fit.outcome].color })),
    xFmt: d3.format(decimals(driver) ? `.${decimals(driver)}~f` : ',~f'),
    describe: (row) => [
      `${shortDate(row.interval_start)} to ${longDate(row.scan_date)} (${row.days} days)`,
      `${label}: ${num(row[driver], decimals(driver))} ${unit}`,
      ...outcomes
        .filter((outcome) => !blank(row[OUTCOMES[outcome].field]))
        .map((outcome) => {
          const { name, field } = OUTCOMES[outcome];
          return `${name}: ${signed(row[field], 2)} lb, ${signed(perMonth(row, outcome), 2)} lb a month`;
        }),
    ],
  });
});
