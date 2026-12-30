// Overview: how fresh the data is, and the headline numbers.
import { dash } from '../../lib/dash.js';
import { getRows, missing } from '../../lib/data.js';
import { encodeValue, make, mark, stateChip } from '../../lib/dom.js';
import { num, shortDate } from '../../lib/format.js';

// ---------- Data freshness ----------

dash.draw('freshness', (el) => {
  if (missing(el, ['freshness_live'], true)) return;
  el.replaceChildren(
    ...getRows('freshness_live').map((r) => {
      const d = make('div', 'hd-fchip');
      const top = make('div');
      const b = make('b', '', r.source);
      top.append(b);
      const mid = make('div', '', `${shortDate(r.as_of)} · `);
      const age = mark('freshness_live', 'age_days', `source=${encodeValue(r.source)}`, num(r.age_days, 0));
      mid.append(age, ' d');
      const bot = make('div');
      bot.append(stateChip(r.state));
      d.append(top, mid, bot);
      d.title = r.state === 'current' ? '' : `Fix: ${r.fix}`;
      return d;
    }),
  );
});
