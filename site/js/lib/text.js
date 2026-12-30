// The fictional case supplies labels, annotations and filter choices.
//
//   words('phase.now.since')          the text (or list) with that name
//   words('cohort.lpa.over', { ref }) the text with {ref} filled in
//   fill('activity.hrr.zone5-note', { n })
//                                     the same as a list of nodes: {n} may be an element, or a function
//                                     that makes one, and **double stars** make bold
//   data-text="name" in the markup    the element's content
//   data-options="name" on a select   its choices: labels, or [value, label] pairs

let entries = {};

export const setText = (text) => {
  entries = text || {};
};

export function words(name, values) {
  const text = entries[name];
  if (text === undefined) return `[${name}]`;
  if (!values) return text;
  return text.replace(/\{(\w+)\}/g, (all, key) => (key in values ? values[key] : all));
}

words.has = (name) => name in entries;

export function fill(name, values = {}) {
  const nodes = [];
  words(name)
    .split(/(\*\*.+?\*\*|\{\w+\})/)
    .filter(Boolean)
    .forEach((part) => {
      const bold = /^\*\*(.+)\*\*$/.exec(part)?.[1];
      const key = /^\{(\w+)\}$/.exec(part)?.[1];
      if (bold) {
        const b = document.createElement('b');
        b.textContent = bold;
        nodes.push(b);
      } else {
        const value = key in values ? values[key] : part;
        const made = typeof value === 'function' ? value() : value;
        nodes.push(made instanceof Node ? made : document.createTextNode(String(made)));
      }
    });
  return nodes;
}

export function placeText(root) {
  root.querySelectorAll('[data-text]').forEach((el) => {
    el.innerHTML = words(el.dataset.text);
  });
  root.querySelectorAll('[data-options]').forEach((el) => {
    const options = words(el.dataset.options);
    if (!Array.isArray(options)) return;
    el.replaceChildren(...options.map((o) => (Array.isArray(o) ? new Option(o[1], o[0]) : new Option(o))));
  });
}
