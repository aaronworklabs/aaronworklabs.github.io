// The tabs, links into a tab, and printing every tab.
import { make } from './dom.js';

const tabs = () => [...document.querySelectorAll('.hd-tab[role="tab"]')];
const panels = () => [...document.querySelectorAll('[role="tabpanel"]')];

function setAttributes(el, attributes) {
  Object.entries(attributes).forEach(([name, value]) => el.setAttribute(name, value));
}

// The native viewer uses an isolated document origin with no navigable URL.
function setLocation(id) {
  if (location.protocol === 'awldashboard:') return;
  try {
    history.replaceState(null, '', '#' + id);
  } catch {
    /* isolated file previews may forbid URL edits */
  }
}
function select(tab, open) {
  tab.setAttribute('aria-selected', open);
  tab.tabIndex = open ? 0 : -1;
}

// Adds a button and a panel for each tab and fills the panel from tabs/<name>.html. The first one is open.
export async function buildTabs(names, loadTab) {
  names.forEach((name, i) => {
    const button = make('button', 'hd-tab', name[0].toUpperCase() + name.slice(1));
    const panel = make('section', 'hd-panel');
    setAttributes(button, { type: 'button', role: 'tab', id: `tb-${name}`, 'aria-controls': `tab-${name}` });
    setAttributes(panel, { id: `tab-${name}`, role: 'tabpanel', 'aria-labelledby': `tb-${name}` });
    select(button, i === 0);
    panel.hidden = i > 0;
    document.getElementById('tab-bar').append(button);
    document.getElementById('panels').append(panel);
  });
  await Promise.all(
    names.map(async (name) => {
      document.getElementById(`tab-${name}`).innerHTML = await loadTab(name);
    }),
  );
}

// A hidden panel draws nothing until it opens, so its charts draw at their real width.
export function openTab(id, focus) {
  panels().forEach((panel) => {
    panel.hidden = panel.id !== id;
  });
  tabs().forEach((tab) => {
    const open = tab.getAttribute('aria-controls') === id;
    select(tab, open);
    if (open && focus) tab.focus();
  });
  setLocation(id);
}

// Opens the tab a card is in, then scrolls to the card
function goTo(id, behavior) {
  const target = document.getElementById(id);
  const panel = target?.closest('[role="tabpanel"]');
  if (!panel) return false;
  for (let p = target; p; p = p.parentElement) if (p.tagName === 'DETAILS') p.open = true;
  openTab(panel.id);
  setLocation(id);
  if (target !== panel) setTimeout(() => target.scrollIntoView({ behavior, block: 'start' }), 80);
  return true;
}

export function startTabs() {
  tabs().forEach((tab, i, all) => {
    tab.addEventListener('click', () => openTab(tab.getAttribute('aria-controls')));
    tab.addEventListener('keydown', (event) => {
      const to = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: all.length - 1 }[event.key];
      if (to === undefined) return;
      event.preventDefault();
      openTab(all.at(to % all.length).getAttribute('aria-controls'), true);
    });
  });
  document.querySelectorAll('a[href^="#"]').forEach((a) => {
    a.addEventListener('click', (event) => {
      if (goTo(a.getAttribute('href').slice(1), 'smooth')) event.preventDefault();
    });
  });
  if (location.hash) goTo(location.hash.slice(1), 'auto');
  window.addEventListener('hashchange', () => goTo(location.hash.slice(1), 'auto'));

  let before = null; // the panel that was open before printing
  window.addEventListener('beforeprint', () => {
    before ??= panels().find((p) => !p.hidden).id;
    panels().forEach((p) => {
      p.hidden = false;
    });
  });
  window.addEventListener('afterprint', () => {
    panels().forEach((p) => {
      p.hidden = p.id !== before;
    });
    before = null;
  });
}
