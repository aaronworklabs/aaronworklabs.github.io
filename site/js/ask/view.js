import { make } from '../lib/dom.js';
import { num, longDate } from '../lib/format.js';
import { openTab } from '../lib/tabs.js';
import { dailyChart } from '../evidence.js';
import { answer } from './answers.js';
import { deviceModel, route } from './model.js';
import { parseQuestion } from './intent.js';

const by = (id) => document.getElementById(id);
const button = (text, act, style = 'ask-choice') => {
  const b = make('button', style, text);
  b.type = 'button';
  b.onclick = act;
  return b;
};
function table({ headers, rows }) {
  const frame = make('div', 'ask-scroll');
  frame.tabIndex = 0;
  const grid = make('table', 'ask-grid');
  const head = make('thead'),
    title = make('tr'),
    body = make('tbody');
  for (const word of headers) title.append(make('th', '', word));
  head.append(title);
  for (const record of rows) {
    const tr = make('tr');
    record.forEach((item, i) => {
      const value = make(i ? 'td' : 'th', item === 'Missed' ? 'ask-warm' : item === 'Met' ? 'ask-good' : '', item);
      if (i === 0) value.setAttribute('scope', 'row');
      tr.append(value);
    });
    body.append(tr);
  }
  grid.append(head, body);
  frame.append(grid);
  return frame;
}

function fold(label, content) {
  const f = make('details', 'ask-disclose');
  f.append(make('summary', '', label), content);
  return f;
}

function scatter({ pairs, x, y, lag }) {
  const figure = make('figure', 'ask-plot');
  const svg = d3
    .create('svg')
    .attr('viewBox', '0 0 560 180')
    .attr('role', 'img')
    .attr(
      'aria-label',
      pairs.length + ' observations of ' + x.label + ' against ' + y.label + '. Paired readings are listed below.',
    );
  const a = d3
    .scaleLinear(
      d3.extent(pairs, (d) => d.x),
      [60, 526],
    )
    .nice();
  const b = d3
    .scaleLinear(
      d3.extent(pairs, (d) => d.y),
      [144, 16],
    )
    .nice();
  for (const k of b.ticks(4)) {
    svg
      .append('path')
      .attr('d', 'M60 ' + b(k) + 'H526')
      .attr('stroke', 'var(--chart-grid)');
    svg
      .append('text')
      .attr('x', 51)
      .attr('y', b(k) + 4)
      .attr('text-anchor', 'end')
      .text(k);
  }
  for (const k of a.ticks(6)) svg.append('text').attr('x', a(k)).attr('y', 166).attr('text-anchor', 'middle').text(k);
  svg
    .selectAll('circle')
    .data(pairs)
    .join('circle')
    .attr('cx', (p) => a(p.x))
    .attr('cy', (p) => b(p.y))
    .attr('r', 4)
    .attr('fill', 'var(--sea)')
    .attr('fill-opacity', 0.68)
    .append('title')
    .text((p) => p.date + ' · ' + p.x + ' ' + x.unit + ' / ' + p.yDate + ' · ' + p.y + ' ' + y.unit);
  figure.append(
    make('figcaption', '', (lag ? 'Next-day ' : '') + y.label + ' (' + y.unit + ') ↑'),
    svg.node(),
    make('figcaption', '', x.label + ' (' + x.unit + ') →'),
  );
  return figure;
}

function prompts(pack) {
  const ids = pack.data.evidence.map((e) => e.id);
  const qs = [];
  if (pack.data.evidence.some((e) => e.op)) qs.push('Which targets did I miss?');
  if (ids.includes('sleep_total') && ids.includes('hrv'))
    qs.push('How did sleep and HRV change?', 'Did sleep and HRV move together over 90 days?');
  if (ids.includes('steps'))
    qs.push('How did my steps differ on weekends?', 'What would it take to hit my steps target next week?');
  if (ids.includes('satfat')) qs.push('Which days were missing for saturated fat?');
  if (ids.includes('alcohol') && ids.includes('hrv')) qs.push('Compare alcohol and next-night HRV over 90 days');
  if (!pack.profile) qs.push('Which labs were out of range?', 'Did my body scans agree?');
  if (qs.length < 5) qs.push('Which days were missing?', 'How fresh are my sources?');
  return qs;
}

function followups(plan, result) {
  const { ids, days } = plan;
  if (!result.metrics?.length) return [];
  if (ids.length === 2) return [days === 90 ? 'What about the last 28 days?' : 'What about the last 90 days?'];
  if (ids.length === 0) return [];
  const opts = [];
  if (plan.kind !== 'split') opts.push('And on weekends?');
  if (plan.kind !== 'gaps') opts.push('Which days were missing?');
  if (plan.kind !== 'extremes') opts.push('What were my highest and lowest days?');
  return opts;
}

export function mountAsk(pack, explain, openDialog, model = deviceModel()) {
  const input = by('ask-query'),
    go = by('ask-send'),
    status = by('ask-status'),
    result = by('ask-result');
  const enable = by('ask-enable'),
    mode = by('ask-mode'),
    device = by('ask-device');
  const items = [];
  const questions = prompts(pack);
  let previous = null,
    active = null,
    activation = null,
    installed = false;
  const evidence = pack.data.evidence;
  const date = pack.profile?.asOf ?? evidence[0]?.end;
  by('ask-context').textContent =
    (pack.profile?.fictional === false ? 'Local profile' : 'Fictional data') +
    ' · ' +
    evidence.length +
    ' daily measures through ' +
    longDate(date);
  by('ask-suggestions').replaceChildren(...questions.map((q) => button(q, () => ask(q, true))));
  by('ask-measures').replaceChildren(
    ...evidence.map((e) =>
      button(e.label, () => ask('Show my average ' + e.label.toLowerCase() + ' over 28 days', true), 'ask-tag'),
    ),
  );
  const sync = () => {
    go.disabled = !active && !input.value.trim();
    go.textContent = active ? 'Stop' : 'Ask ↗';
    go.setAttribute('aria-label', active ? 'Stop answering' : 'Ask question');
    enable.disabled = !!active;
    input.readOnly = !!active;
    by('ask-clear').disabled = !(items.length || active || input.value);
  };
  function inspect(e) {
    if (e.days === 28 && explain('evidence', e, 'mean')) return;
    const rows = pack.data[e.source]
      .filter((r) => r.date >= e.priorStart && r.date <= e.end)
      .sort((a, b) => a.date.localeCompare(b.date));
    openDialog(
      e.label,
      [
        ['Current', e.start + ' – ' + e.end],
        [
          'Arithmetic',
          e.included
            ? Number(e.total.toFixed(6)) + ' ÷ ' + e.included + ' = ' + num(e.mean, 4) + ' ' + e.unit
            : 'No eligible readings',
        ],
        [
          'Excluded',
          e.records
            .filter((r) => r.reason)
            .map((r) => r.date + ' · ' + r.reason)
            .join(', ') || 'None',
        ],
        ['Comparison', e.priorStart + ' – ' + e.priorEnd + ' · ' + e.priorIncluded + ' of ' + e.priorDays + ' days'],
        ['Rule', 'At least ' + Math.ceil(e.days * 0.7) + ' usable days per period. Food requires complete logs.'],
        ['Source', e.source + '.' + e.field],
      ],
      rows,
    );
  }

  function interpretation({ kind, days, ids, lag }) {
    const operation = {
      summary: 'Profile review',
      metric: 'Daily average',
      total: 'Recorded total',
      pair: lag ? 'Next-day association' : 'Same-day association',
      split: 'Weekend comparison',
      extremes: 'Highs and lows',
      training: 'Recorded lifting days',
      gaps: 'Data coverage',
      pace: 'Seven-day target scenario',
      labs: 'Latest lab results',
      sources: 'Data freshness',
      model: 'Reported estimates',
      scans: 'Scan discrepancies',
    };
    if (!operation[kind]) return '';
    const names = ids.map((id) => evidence.find((e) => e.id === id)?.label ?? id.replaceAll('_', ' '));
    const duration = ['scans', 'model', 'sources', 'labs'].includes(kind) ? '' : days + ' days';
    return [operation[kind], names.join(lag ? ' → ' : ' + '), duration].filter(Boolean).join(' · ');
  }

  function show(item, example = false) {
    const { q, via, plan, output, warning } = item;
    previous = example || ['unsupported', 'medical'].includes(plan.kind) ? null : plan;
    const article = make('article', 'ask-answer');
    const stamp = make('div', 'ask-stamp');
    stamp.append(make('span', '', example ? 'Worked example' : via), make('span', '', output.period ?? ''));
    const query = make('p', 'ask-question', q);
    const heading = make('h3', '', output.title);
    heading.tabIndex = -1;
    article.append(stamp, query);
    const caption = interpretation(plan);
    if (caption && !example) article.append(make('p', 'ask-reading', caption));
    article.append(heading, make('p', 'ask-explain', output.body));
    if (warning) article.append(make('p', 'ask-notice', warning));
    if (output.chart) {
      article.append(
        dailyChart(output.chart),
        make(
          'p',
          'ask-caption',
          'Tap a bar or use the arrow keys. Gray marks excluded dates.' +
            (output.chart.op ? ' The dashed line is the target.' : ''),
        ),
      );
    }
    if (output.plot) article.append(scatter(output.plot));
    if (output.table) article.append(table(output.table));
    if (output.detail) article.append(fold(output.detail.label, table(output.detail)));
    if (output.metrics?.length) {
      const records = make('div', 'ask-records');
      for (const e of output.metrics)
        records.append(button(e.label + ' · ' + e.included + '/' + e.days, () => inspect(e), 'ask-tag'));
      article.append(fold('Check the calculations', records));
    }
    if (output.link)
      article.append(
        button(
          'Open ' + output.link[1] + ' ↗',
          () => {
            const target = by(output.link[0]);
            const panel = target?.closest('[role=tabpanel]');
            if (!panel) return;
            openTab(panel.id, true);
            if (panel !== target) target.scrollIntoView?.({ block: 'start' });
          },
          'ask-quiet',
        ),
      );
    result.replaceChildren(article);
    const next = followups(plan, output);
    if (next.length && !example) {
      const foot = make('div', 'ask-next');
      for (const text of next) foot.append(button(text, () => ask(text), 'ask-tag'));
      result.append(foot);
    }
    by('ask-recents').hidden = items.length === 0;
    by('ask-history').replaceChildren(
      ...items.map((entry) =>
        button(
          entry.q,
          () => {
            if (!active) {
              show(entry);
              status.textContent = 'Following up on this question.';
              input.focus();
            }
          },
          entry === item ? 'ask-choice current' : 'ask-choice',
        ),
      ),
    );
  }

  function initial() {
    const q = evidence.some((e) => e.op)
      ? 'Which targets did I miss?'
      : evidence.some((e) => e.id === 'sleep_total')
        ? 'What was my average sleep duration?'
        : evidence.length
          ? 'Show my average ' + evidence[0].label.toLowerCase()
          : 'How fresh are my sources?';
    const plan = parseQuestion(q);
    show({ q, plan, output: answer(pack, plan, q) }, true);
    sync();
  }
  function cancel() {
    if (!active) return;
    active.abort();
    active = null;
    status.textContent = 'Stopped. Your question is still in the box.';
    sync();
  }
  async function ask(text, fresh = false) {
    const q = text.trim();
    if (!q || active || q.length > 400) return;
    input.value = q;
    const job = new AbortController();
    active = job;
    sync();
    const viaModel = model.ready;
    status.textContent = viaModel ? 'Interpreting your question on this device…' : 'Checking the records…';
    // Only inference has a deadline. Cancellation never commits partial output.

    const context = fresh ? null : previous;
    try {
      const timeout = viaModel ? AbortSignal.timeout(35000) : null;
      let intent;
      try {
        intent = await route(q, context, model, timeout ? AbortSignal.any([job.signal, timeout]) : job.signal);
      } catch (err) {
        if (job.signal.aborted) return;
        if (!timeout?.aborted) throw err;
        intent = await route(q, context, null, job.signal);
        intent.note = 'The model timed out. Used the built-in analysis.';
      }
      if (job.signal.aborted || active !== job) return;
      const output = answer(pack, intent.plan, q);
      const item = { q, output, via: intent.via, plan: intent.plan, warning: intent.note };
      items.unshift(item);
      if (items.length > 10) items.pop();
      show(item);
      status.textContent = '';
      input.value = '';
      const h = result.querySelector('h3');
      h.focus({ preventScroll: true });
      const top = h.getBoundingClientRect().top;
      if (top > globalThis.innerHeight - 90 || top < 0) result.scrollIntoView?.({ block: 'start' });
    } catch {
      if (active === job)
        status.textContent = 'I couldn’t check that question. Try a measure from the list or a shorter question.';
    } finally {
      if (job === active) {
        active = null;
        sync();
      }
    }
  }
  function setMode() {
    mode.toggleAttribute('data-enabled', model.ready);
    mode.textContent = model.ready
      ? model.name + ' · On device'
      : enable.hidden
        ? 'Built-in analysis · Model unavailable'
        : !installed
          ? 'Built-in analysis · Model download required'
          : 'Built-in analysis · AI off';
    enable.textContent = activation
      ? 'Cancel setup'
      : model.ready
        ? 'Turn off AI'
        : installed
          ? 'Enable on-device AI'
          : 'Set up on-device AI';
  }
  async function startAI() {
    if (activation) {
      activation.abort();
      activation = null;
      model.close();
      setMode();
      status.textContent = 'Setup canceled.';
      return;
    }
    if (model.ready) {
      model.close();
      setMode();
      status.textContent = 'AI is off. Built-in analysis is available.';
      return;
    }
    const job = new AbortController();
    activation = job;
    setMode();
    status.textContent = 'Checking the model with a sample question…';
    const signal = AbortSignal.any([job.signal, AbortSignal.timeout(installed ? 40000 : 600000)]);
    try {
      await model.enable(signal, (n) => {
        if (activation === job) status.textContent = 'Preparing the on-device model · ' + n + '%';
      });
      if (activation === job) {
        installed = true;
        status.textContent = 'On-device AI passed its self-check. You can now ask a question.';
      }
    } catch {
      if (activation === job) {
        model.close();
        status.textContent = 'The model could not complete the self-check. Built-in analysis still works.';
      }
    } finally {
      if (activation === job) {
        activation = null;
        setMode();
        sync();
      }
    }
  }
  async function checkDevice() {
    const state =
      typeof AbortSignal.any === 'function' && typeof AbortSignal.timeout === 'function'
        ? await model.availability()
        : 'unavailable';
    installed = state === 'available';
    enable.hidden = state === 'unavailable';
    device.textContent = installed
      ? model.name + ' is available to test on this device.'
      : state === 'unavailable'
        ? 'No local model was offered here. Try a supported desktop Chrome installation or the optional Mac viewer. The standard calculations work in this window.'
        : 'Chrome may need a one-time model download before AI can start.';
    setMode();
  }
  input.addEventListener('input', sync);
  input.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) {
      event.preventDefault();
      ask(input.value);
    }
  });
  go.onclick = () => (active ? cancel() : ask(input.value));
  enable.onclick = startAI;
  by('ask-clear').onclick = () => {
    cancel();
    items.length = 0;
    previous = null;
    input.value = '';
    initial();
    status.textContent = 'Conversation cleared.';
    input.focus();
  };
  window.addEventListener('pagehide', () => {
    cancel();
    activation?.abort();
    activation = null;
    model.close();
    items.length = 0;
    previous = null;
    input.value = '';
    initial();
    setMode();
    status.textContent = '';
  });
  initial();
  setMode();
  checkDevice().catch(() => {
    enable.hidden = true;
  });
}
