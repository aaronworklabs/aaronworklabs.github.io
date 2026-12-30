// Labs: the priority markers and the full panel.
import { sparkline } from '../../lib/charts.js';
import { dash } from '../../lib/dash.js';
import { getRows, missing } from '../../lib/data.js';
import { addCell, chip, make } from '../../lib/dom.js';
import { blank, daysBetween, longDate, num, parseDate, signed } from '../../lib/format.js';

// ---------- Labs (live) ----------

const fmtLab = (v) => (blank(v) ? '—' : String(+v));

dash.draw('t_labs', (el) => {
  if (missing(el, ['lab_priority', 'labs'], true)) return;
  const labs = getRows('labs');
  el.replaceChildren(
    ...getRows('lab_priority').map((r) => {
      const tr = make('tr');
      const name = addCell(tr, r.label);
      if (r.note) name.title = r.note;
      addCell(tr, r.group);
      addCell(tr, r.latest === null ? r.latest_text || 'not in panel' : fmtLab(r.latest), 'hd-r');
      addCell(tr, r.units);
      addCell(tr, r.latest_date ? longDate(r.latest_date) : '');
      addCell(tr, fmtLab(r.previous), 'hd-r');
      const c = addCell(tr, r.change_pct === null ? '—' : signed(r.change_pct, 1), 'hd-r');
      if (r.beats) c.classList.add('hd-strong');
      addCell(tr, r.rcv_pct === null ? 'no EFLM CVi' : num(r.rcv_pct, 1), 'hd-r');
      const st = make('span');
      st.append(chip(r.status_label || '—', r.tone));
      if (r.beats) {
        st.append(' ');
        st.append(chip('Beats RCV', 'warn'));
      }
      addCell(tr, st);
      const sp = make('span');
      sparkline(
        sp,
        d3.sort(
          labs
            .filter((x) => x.biomarker === r.biomarker)
            .map((x) => ({ x: parseDate(x.date), y: x.value === null ? null : +x.value })),
          (r) => +r.x,
        ),
      );
      addCell(tr, sp);
      return tr;
    }),
  );
});

dash.draw('lab_cats', (sel) => {
  const rows = getRows('labs');
  const keep = sel.value;
  const cats = [...new Set(rows.map((r) => r.category))].sort();
  sel.replaceChildren(new Option('All categories', ''), ...cats.map((c) => new Option(c, c)));
  sel.value = cats.includes(keep) ? keep : '';
  sel.onchange = () => dash.draw('t_panel');
});

dash.draw('t_panel', (el) => {
  if (missing(el, ['labs'], true)) return;
  const cat = dash.picked('lab-cat');
  const rows = getRows('labs')
    .filter((r) => r.is_latest && (!cat || r.category === cat))
    .sort((a, b) => a.category.localeCompare(b.category) || a.biomarker.localeCompare(b.biomarker));
  el.replaceChildren(
    ...rows.map((r) => {
      const tr = make('tr');
      const n = addCell(tr, r.biomarker);
      if (r.note) n.title = r.note;
      addCell(tr, r.category);
      addCell(tr, r.value_text, 'hd-r');
      addCell(tr, r.units);
      addCell(tr, r.range);
      addCell(tr, r.date ? longDate(r.date) : '');
      addCell(tr, chip(r.status_label || '—', r.tone));
      return tr;
    }),
  );
});

// ---------- Notes on these numbers ----------

dash.draw('lab_draws', (el) => {
  if (missing(el, ['labs'])) return;
  const ds = [
    ...new Set(
      getRows('labs')
        .map((r) => r.date)
        .filter(Boolean),
    ),
  ].sort();
  const draws = [];
  ds.forEach((d) => {
    if (!draws.length || daysBetween(parseDate(draws.at(-1)), parseDate(d)) > 2) draws.push(d);
  });
  el.textContent = draws.map((d) => longDate(d)).join(', ');
});
