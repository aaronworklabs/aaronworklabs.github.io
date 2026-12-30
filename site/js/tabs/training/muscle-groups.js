// Training: sets by muscle group in each week, month or quarter.
import { barChart } from '../../lib/charts.js';
import { dash } from '../../lib/dash.js';
import { getRows, missing, newestFirst, oldestFirst, targetLine } from '../../lib/data.js';
import { addCell, encodeValue, make, mark } from '../../lib/dom.js';
import { isNumber, num, parseDate, shortDate, signed } from '../../lib/format.js';
import { words } from '../../lib/text.js';

const SET_GROUP = {
  sets: 'All working sets',
  legs: 'Legs',
  back: 'Back',
  chest: 'Chest',
  shoulders: 'Shoulders',
  arms: 'Arms',
  core: 'Core',
};

dash.draw('ch_cuts', (el) => {
  if (missing(el, ['training_cuts'])) return;
  const per = dash.picked('cut-period');
  const grp = dash.picked('cut-group');
  const T = getRows('training_cuts');
  const rows = oldestFirst(
    T.filter((r) => r.period_type === per),
    'period',
  ).slice(per === 'week' ? -26 : per === 'month' ? -24 : -16);
  const f = `per_wk_${grp}`;
  const wk = T.find((r) => r.period_type === 'phase' && String(r.period) === words('phase.now.start'));
  const refs = wk && isNumber(wk[f]) ? [{ y: +wk[f], label: `${words('phase.now.since')} ${num(wk[f], 1)}` }] : [];
  if (grp === 'legs') refs.push(...targetLine('legs', (target) => `target ${target}`));
  barChart(el, {
    height: 200,
    aria: `${SET_GROUP[grp]}, sets per week by ${per}`,
    name: `${SET_GROUP[grp]} a week`,
    yFmt: (v) => num(v, 0),
    refs,
    data: rows.map((r) => ({
      y: +r[f] || 0,
      xl:
        per === 'week'
          ? shortDate(r.period)
          : per === 'month'
            ? d3.utcFormat('%b %y')(parseDate(r.period))
            : String(r.label).replace(' 20', ' ’'),
      muted: r.partial,
      tip: r.label + (r.partial ? ' (so far)' : ''),
      lines: [
        `${SET_GROUP[grp]}: ${num(r[f], 1)} sets a week`,
        `Sessions: ${num(r.per_wk_sessions, 1)} a week (${r.ses_lower} lower, ${r.ses_upper} upper, ${r.ses_full} full)`,
      ],
    })),
  });
});

const cutSel = () => ({ per: dash.picked('cut-period'), grp: dash.picked('cut-group') });

dash.draw('t_cuts_head', (el) => {
  const { per, grp } = cutSel();
  const g = grp === 'sets' ? '(all)' : `(${SET_GROUP[grp].toLowerCase()})`;
  const th = (t, c) => make('th', c || null, t);
  const cells = [
    th('Period'),
    th('Sessions', 'hd-r hd-lo'),
    th('All', 'hd-r'),
    th('Legs', 'hd-r'),
    th('Back', 'hd-r'),
    th('Chest', 'hd-r'),
    th('Shoulders', 'hd-r'),
    th('Arms', 'hd-r'),
    th('Core', 'hd-r hd-lo'),
  ];
  if (per !== 'week') cells.push(th(`vs prior ${g}`, 'hd-r'), th(`vs a year ago ${g}`, 'hd-r'));
  el.replaceChildren(...cells);
});

dash.draw('t_cuts', (el) => {
  if (missing(el, ['training_cuts'], true)) return;
  const { per, grp } = cutSel();
  const T = getRows('training_cuts');
  const rows = newestFirst(
    T.filter((r) => r.period_type === per),
    'period',
  )
    .slice(0, per === 'quarter' ? 8 : 12)
    .concat(T.filter((r) => r.period_type === 'phase'));
  const pop = per !== 'week';
  el.replaceChildren(
    ...rows.map((r) => {
      const tr = make('tr', r.period_type === 'phase' ? 'hd-ref-row' : '');
      const w = `period_type=${encodeValue(r.period_type)}&period=${encodeValue(r.period)}`;
      addCell(tr, r.label + (r.partial ? ' (so far)' : ''));
      const c = (f, cls, d = 1) => {
        const td = make('td', `hd-r${cls ? ` ${cls}` : ''}`);
        td.append(mark('training_cuts', f, w, num(r[f], d)));
        tr.append(td);
      };
      c('per_wk_sessions', 'hd-lo');
      c('per_wk_sets');
      c('per_wk_legs');
      c('per_wk_back');
      c('per_wk_chest');
      c('per_wk_shoulders');
      c('per_wk_arms');
      c('per_wk_core', 'hd-lo');
      if (pop)
        ['chg_prev_', 'chg_yoy_'].forEach((k) => {
          const f = k + grp;
          const td = make('td', 'hd-r');
          td.append(mark('training_cuts', f, w, isNumber(r[f]) ? signed(r[f], 1) : '—'));
          tr.append(td);
        });
      return tr;
    }),
  );
});
