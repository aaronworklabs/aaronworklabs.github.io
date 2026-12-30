import { mountAsk } from './ask/view.js';
import { mount } from './evidence.js';
import { dash } from './lib/dash.js';
import { getRows } from './lib/data.js';
import { findRow, make } from './lib/dom.js';
import { buildTabs, startTabs, openTab } from './lib/tabs.js';
import { placeText, setText } from './lib/text.js';

const page = document.getElementById('dash-root');
const status = document.getElementById('loading');
const inspect = document.getElementById('inspect');
const dialog = document.getElementById('source-dialog');
const marker = '[data-source][data-field]';

let explain;
function inspectValue(el) {
  const { source, field, where } = el.dataset;
  const row = findRow(getRows(source), where, field);
  if (explain(source, row, field)) return;
  const lines = [
    ['Displayed', el.textContent.trim()],
    ['Source value', row?.[field] ?? 'Unavailable'],
    ['Dataset', source],
    ['Field', field],
    ['Selection', where || 'First row'],
  ];
  openDialog('Source record', lines, row);
}

function openDialog(title, lines, row, method = false) {
  document.getElementById('source-title').textContent = title;
  if (!method) document.getElementById('source-method').replaceChildren();
  document
    .getElementById('source-summary')
    .replaceChildren(...lines.flatMap(([key, value]) => [make('dt', '', key), make('dd', '', value)]));
  document.getElementById('source-row').textContent = JSON.stringify(row ?? null, null, 2);
  dialog.querySelector('pre').parentElement.open = false;
  dialog.scrollTop = 0;
  dialog.showModal();
}

// Values can be replaced on tab changes, dropdown changes and resizes.
function enableValue(el) {
  if (el.closest('a,button,summary') || el.hasAttribute('tabindex')) return;
  el.tabIndex = 0;
  el.setAttribute('role', 'button');
  el.setAttribute('aria-haspopup', 'dialog');
  el.setAttribute('data-inspectable', '');
}
const updates = new MutationObserver((changes) => {
  for (const change of changes)
    for (const node of change.addedNodes) {
      if (node.nodeType !== Node.ELEMENT_NODE) continue;
      if (node.matches(marker)) enableValue(node);
      node.querySelectorAll(marker).forEach(enableValue);
    }
});

function setInspection(active) {
  page.toggleAttribute('data-inspecting', active);
  inspect.setAttribute('aria-pressed', String(active));
  inspect.textContent = active ? 'Exit inspection' : 'Inspect numbers';
  document.getElementById('inspect-hint').hidden = !active;
  if (active) {
    page.querySelectorAll(marker).forEach(enableValue);
    updates.observe(page, { subtree: true, childList: true });
  } else {
    updates.disconnect();
    page.querySelectorAll('[data-inspectable]').forEach((el) => {
      for (const attr of ['tabindex', 'role', 'aria-haspopup', 'data-inspectable']) el.removeAttribute(attr);
    });
  }
}
inspect.addEventListener('click', () => setInspection(!page.hasAttribute('data-inspecting')));
document.getElementById('close-source').addEventListener('click', () => dialog.close());
page.addEventListener('click', (event) => {
  const value = event.target.closest('[data-inspectable]');
  if (value) inspectValue(value);
});
page.addEventListener('keydown', (event) => {
  if (dialog.open || !page.hasAttribute('data-inspecting')) return;
  if (event.key === 'Escape') {
    setInspection(false);
    inspect.focus();
  } else if (event.target.matches('[data-inspectable]') && ['Enter', ' '].includes(event.key)) {
    event.preventDefault();
    inspectValue(event.target);
  }
});

async function start() {
  const { pack, panels } = JSON.parse(document.getElementById('example').textContent);
  dash.load(pack);
  setText(pack.text);
  await buildTabs(Object.keys(panels), (name) => panels[name]);
  placeText(page);
  if (!pack.profile) await import('./page.js');
  explain = mount(pack, openDialog);
  mountAsk(pack, explain, openDialog);
  page.hidden = false;
  startTabs();
  if (!location.hash && document.documentElement.hasAttribute('data-open-ask')) openTab('tab-ask');
  dash.start();
  status.hidden = true;
  document.documentElement.dataset.ready = 'yes';
}

start().catch((error) => {
  page.hidden = true;
  status.textContent = 'Unable to open the dashboard. Check the browser console for details.';
  console.error(error);
});
