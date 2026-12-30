// Data, worked-out numbers and drawings, in one place that knows what to redraw.
//
//   dash.draw(name, fn)            fn(el) fills every [data-draw="name"] that is showing
//   dash.data(id)                  a dataset or a calc: { status: 'ok' or 'missing', data }
//   dash.calc(id, { inputs, fn })  numbers worked out from other datasets, read like one
//   dash.picked(id)                the choice in a dropdown or checkbox
//
// A drawing runs again when anything it read changes: a dataset, a choice or its width.

const datasets = new Map();
const calcs = new Map();
const drawings = new Map();
let reads = null; // while a drawing runs: what it has read so far

export const dash = {
  errors: [],

  load(pack) {
    datasets.clear();
    Object.entries({ ...pack.data, ...pack.rows }).forEach(([id, rows]) => datasets.set(id, rows));
  },

  data(id) {
    reads?.add(id);
    const calc = calcs.get(id);
    if (!calc) return datasets.has(id) ? { status: 'ok', data: datasets.get(id) } : { status: 'missing' };
    const inputs = calc.inputs.map(dash.data);
    if (inputs.some((x) => x.status !== 'ok')) return { status: 'missing' };
    if (!calc.seen || inputs.some((x, i) => x.data !== calc.seen[i])) {
      calc.seen = inputs.map((x) => x.data);
      calc.result = { status: 'ok', data: calc.fn(...calc.seen) };
    }
    return calc.result;
  },

  calc(id, spec) {
    calcs.set(id, { ...spec });
  },

  picked(id) {
    reads?.add(`#${id}`);
    const field = document.getElementById(id);
    return field.type === 'checkbox' ? field.checked : field.value;
  },

  draw(name, fn) {
    if (fn) drawings.set(name, fn);
    else document.querySelectorAll(`[data-draw="${name}"]`).forEach(run);
  },

  // Draws what is showing, then keeps up with tabs, folded sections, choices and the window's width.
  start() {
    drawWhere(() => true);
    document.addEventListener('change', (event) => drawWhere((el) => el.reads?.has(`#${event.target.id}`)));
    const shown = new MutationObserver(() => drawWhere((el) => !el.reads));
    shown.observe(document.body, { subtree: true, attributes: true, attributeFilter: ['hidden', 'open'] });
    let settled;
    const resized = new ResizeObserver(() => {
      clearTimeout(settled);
      settled = setTimeout(() => drawWhere((el) => el.reads && el.clientWidth !== el.drawnWidth), 120);
    });
    resized.observe(document.body);
  },
};

function drawWhere(test) {
  document.querySelectorAll('[data-draw]').forEach((el) => {
    if (test(el)) run(el);
  });
}

function run(el) {
  const fn = drawings.get(el.dataset.draw);
  if (!fn) return;
  if (el.closest('[hidden]') || (el.closest('details:not([open])') && !el.closest('summary'))) {
    el.reads = null; // drawn when it shows
    return;
  }
  const outer = reads;
  reads = new Set();
  try {
    fn(el);
  } catch (e) {
    dash.errors.push(`${el.dataset.draw}: ${e.stack || e}`);
    console.error(e);
  }
  el.reads = reads;
  el.drawnWidth = el.clientWidth;
  reads = outer;
}
