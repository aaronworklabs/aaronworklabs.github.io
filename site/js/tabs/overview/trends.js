// Overview: every tracked measure now and 3, 6 and 12 months ago.
import { sparkline } from '../../lib/charts.js';
import { dash } from '../../lib/dash.js';
import { getRows, missing } from '../../lib/data.js';
import { chip, encodeValue, make, mark } from '../../lib/dom.js';
import { clockTime, hoursMinutes, isNumber, longDate, num, parseDate, signed } from '../../lib/format.js';

const trendValue = (r, v, withSign) => {
  if (!isNumber(v)) return '—';
  if (r.fmt === 'hm') return hoursMinutes(+v, withSign);
  if (r.fmt === 'clock') return withSign ? hoursMinutes(+v * 60, true) : clockTime(+v);
  return (withSign ? signed : num)(v, +r.dec || 0);
};

const trendUnit = (r) => (r.fmt === 'hm' || r.fmt === 'clock' ? '' : r.unit === '%' ? '%' : ` ${r.unit}`);

dash.draw('ex_trends', (el) => {
  if (missing(el, ['health_pillars', 'pillar_monthly'], true)) return;
  const P = getRows('health_pillars');
  const M = getRows('pillar_monthly');
  const names = Object.fromEntries(P.filter((r) => r.kind === 'pillar').map((r) => [r.pillar, r.label]));
  const rows = [];
  ['cardio', 'strength', 'body', 'sleep', 'nutrition', 'activity'].forEach((pil) => {
    const g = P.filter((r) => r.kind === 'metric' && r.pillar === pil);
    const tr0 = make('tr', 'hd-grp');
    const th = make('td', null, names[pil] || pil);
    th.colSpan = 8;
    tr0.append(th);
    rows.push(tr0);
    g.forEach((r) => {
      const tr = make('tr');
      const w = `id=${encodeValue(r.id)}`;
      const lab = make('td');
      lab.append(r.label);
      if (r.target_dir)
        lab.append(
          make(
            'span',
            'ex-tg',
            ` target ${{ '>=': '≥ ', '<=': '≤ ', '<': '< ', between: '' }[r.target_dir] || ''}${trendValue(r, r.target)}${
              r.target_dir === 'between' ? `-${trendValue(r, r.target_hi)}` : ''
            }${trendUnit(r)}`,
          ),
        );
      tr.append(lab);
      const v = make('td', 'hd-r');
      v.append(mark('health_pillars', 'now', w, trendValue(r, r.now)), trendUnit(r));
      v.title = `As of ${longDate(r.as_of)}`;
      tr.append(v);
      ['m3', 'm6', 'm12'].forEach((k, i) => {
        const td = make('td', `hd-r${i < 2 ? ' hd-lo' : ''}`);
        td.append(mark('health_pillars', k, w, trendValue(r, r[k])));
        tr.append(td);
      });
      const phase = make('td', 'hd-r hd-lo');
      phase.append(mark('health_pillars', 'phase_now', w, trendValue(r, r.phase_now)));
      tr.append(phase);
      const sp = make('td', 'hd-lo');
      const s = make('span', 'pl-spark');
      sp.append(s);
      sparkline(
        s,
        d3.sort(
          M.filter((m) => m.id === r.id).map((m) => ({ x: parseDate(m.date), y: +m.value })),
          (r) => +r.x,
        ),
      );
      s.title = 'Monthly, last 24 months';
      tr.append(sp);
      const ch = make('td');
      const t = r.trend12;
      if (t) {
        const c = chip(
          t === 'better' ? 'Better' : t === 'worse' ? 'Worse' : 'Flat',
          t === 'better' ? 'ok' : t === 'worse' ? 'bad' : 'neutral',
        );
        c.title = `12-month change ${trendValue(r, r.chg12, true)}${trendUnit(r)}; noise ${trendValue(r, r.noise)}`;
        ch.append(c);
      }
      tr.append(ch);
      rows.push(tr);
    });
  });
  el.replaceChildren(...rows);
});
