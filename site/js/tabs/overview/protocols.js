// Overview: the protocols, week by week.
import { dash } from '../../lib/dash.js';
import { getRows, missing, oldestFirst } from '../../lib/data.js';
import { addCell, addCellOf, chip, encodeValue, make, mark, small } from '../../lib/dom.js';
import { isNumber, longDate, num } from '../../lib/format.js';
import { protocolStat } from './common.js';

const protocolDec = (pid, v) =>
  pid === 'protein' ? 2 : pid === 'steps' ? 0 : Math.abs(+v) >= 100 ? 0 : ['satfat', 'fiber'].includes(pid) ? 1 : 2;

// the last 26 weeks as small squares
const weekSquares = (pid) => {
  const wk = oldestFirst(
    getRows('protocol_weeks').filter((r) => r.protocol === pid),
    'week',
  ).slice(-26);
  const sq = make('span', 'hd-sq hd-sq-s');
  const st = (r) => (r.away ? 'away' : r.met ? 'on track' : r.met === false ? 'off track' : 'no data');
  sq.setAttribute(
    'aria-label',
    `Last 26 weeks, oldest first, each on its 4-home-week average: ${wk.map(st).join(', ')}`,
  );
  wk.forEach((r) => {
    const s = st(r);
    const i = make(
      'i',
      s === 'on track' ? 'hd-ok' : s === 'off track' ? 'hd-bad' : s === 'away' ? 'hd-away' : 'hd-nod',
    );
    i.title = `Week of ${longDate(r.week)}: ${s === 'away' ? `away ${num(r.days_away, 0)} days, skipped` : s}${
      isNumber(r.value) ? `; that week ${num(+r.value, protocolDec(pid, r.value))}` : ''
    }${isNumber(r.roll) && s !== 'away' ? `; 4-home-week average ${num(+r.roll, protocolDec(pid, r.roll))}` : ''}`;
    sq.append(i);
  });
  return sq;
};

const PROTOCOL_TONE = { 'on track': 'ok', 'off track': 'bad', 'insufficient data': 'neutral' };

dash.draw('t_ov_protocols', (el) => {
  if (missing(el, ['protocol_live', 'protocol_weeks'], true)) return;
  const rows = getRows('protocol_live');
  const out = rows.map((r) => {
    const tr = make('tr');
    const w = `id=${encodeValue(r.id)}`;
    const name = make('div', 'hd-tw');
    name.append(make('b', null, r.label));
    addCell(tr, name);
    const tg = make('div', 'hd-tw');
    tg.append(r.target);
    if (r.rule === 'count' && isNumber(r.on_track_line))
      tg.append(make('span', 'fat-k', `On track at ${num(+r.on_track_line, 2)} or more on the average`));
    if (r.changed)
      tg.append(
        make(
          'span',
          'fat-k',
          `Saved target now ${String(+(+r.saved_threshold).toFixed(2))}: it applies at the next refresh.`,
        ),
      );
    addCell(tr, tg, 'hd-lo');
    const d = protocolDec(r.id, r.roll_l4w);
    const sub =
      r.rule === 'count'
        ? `${num(r.sessions_l4w, 0)} in ${num(r.home_weeks_l4w, 0)} home weeks${
            +r.away_l4w ? `; ${num(r.away_l4w, 0)} of the latest 4 away` : ''
          }`
        : `${num(r.home_weeks_l4w, 0)} home weeks${+r.away_l4w ? `; ${num(r.away_l4w, 0)} of the latest 4 away` : ''}`;
    addCellOf(tr, 'hd-r', mark('protocol_status', 'roll_l4w', w, num(r.roll_l4w, d)), ` ${r.unit}`, small(sub));
    addCellOf(
      tr,
      'hd-r',
      mark('protocol_status', 'rate_p12w', w, isNumber(r.rate_p12w) ? `${num(+r.rate_p12w, 0)}%` : '—'),
      small(isNumber(r.value_p12w) ? `average ${num(+r.value_p12w, protocolDec(r.id, r.value_p12w))}` : '—'),
    );
    addCellOf(
      tr,
      'hd-r hd-lo',
      mark('protocol_status', 'rate_phase_now', w, isNumber(r.rate_phase_now) ? `${num(+r.rate_phase_now, 0)}%` : '—'),
    );
    addCell(tr, weekSquares(r.id));
    addCell(tr, chip(r.status, PROTOCOL_TONE[r.status]));
    return tr;
  });
  const t = protocolStat('training_min');
  if (t.id) {
    const tr = make('tr', 'hd-ref-row');
    const w = 'id=training_min';
    const nm = make('div', 'hd-tw');
    nm.append(
      make('b', null, 'Training minimum, all four on track in the same week'),
      small('Home weeks only. Sessions past the minimum are credited as upside and never raise it.'),
    );
    addCell(tr, nm);
    addCell(tr, t.target, 'hd-lo');
    addCellOf(
      tr,
      'hd-r',
      mark('protocol_status', 'met_l4w', w, num(t.met_l4w, 0)),
      ' of 4',
      small('latest home weeks'),
    );
    addCellOf(
      tr,
      'hd-r',
      mark('protocol_status', 'rate_p12w', w, isNumber(t.rate_p12w) ? `${num(+t.rate_p12w, 0)}%` : '—'),
    );
    addCell(tr, '—', 'hd-r hd-lo');
    addCellOf(
      tr,
      null,
      mark('protocol_status', 'extra_l4w', w, num(t.extra_l4w, 0)),
      ' sessions past the minimum in the latest 4 weeks',
    );
    addCell(tr, chip((t.met_l4w || 0) >= 3 ? 'on track' : 'off track', (t.met_l4w || 0) >= 3 ? 'ok' : 'bad'));
    out.push(tr);
  }
  el.replaceChildren(...out);
});
