// The long-term habits and checks: each one's key number against its target, with the targets saved since the
// last refresh, and the labs that check them.
import { dash } from '../lib/dash.js';
import { clockTime, countUnit, hoursMinutes, isNumber, longDate, num, parseDate, signed, today } from '../lib/format.js';

dash.calc('plib_view', {
  inputs: ['protocol_library', 'protocols', 'retests'],
  fn: (library, protocols, followups) =>
    library.map((r) => {
      const habit = r.kpi_kind === 'retest' ? withFollowup(r, followups) : withSavedTarget(r, protocols);
      return {
        ...habit,
        kpi_value_txt: habit.kpi_value_txt ?? valueText(habit, habit.kpi_value),
        kpi_target_txt: targetText(habit),
        kpi_prev_txt: isNumber(habit.kpi_prev) ? valueText(habit, habit.kpi_prev) : '',
      };
    }),
});

// The protein protocol aims for a range, so its single saved pass line doesn't replace the target here.
function withSavedTarget(habit, protocols) {
  const saved = habit.linked === 'protein' ? null : protocols.find((p) => p.id === habit.linked)?.threshold;
  if (!isNumber(saved) || !['>=', '<='].includes(habit.kpi_dir)) return habit;
  const next = { ...habit, kpi_target: +saved };
  return { ...next, kpi_state: stateOf(next) };
}

function stateOf({ kpi_value: value, kpi_target: target, kpi_tol: tolerance, kpi_dir: dir }) {
  if (!isNumber(value)) return 'insufficient';
  const short = dir === '>=' ? target - value : value - target;
  if (short <= 0) return 'on_track';
  return short <= (isNumber(tolerance) ? +tolerance : Math.abs(target) * 0.1) ? 'near' : 'off_track';
}

function withFollowup(habit, followups) {
  const { status, due_date: due, result } = followups.find((f) => f.id === habit.kpi_retest) || {};
  const finished = ['completed', 'scheduled'].includes(status);
  const inTime = due && parseDate(due) >= today();
  const text = {
    completed: `completed${result ? `: ${result}` : ''}`,
    scheduled: 'scheduled',
  }[status];
  const waiting = due
    ? (inTime ? 'due ' : 'overdue since ') + longDate(due)
    : status === 'superseded'
      ? 'superseded'
      : 'proposed, no date';
  return {
    ...habit,
    kpi_value: finished ? 1 : 0,
    kpi_state: finished ? 'on_track' : status === 'superseded' ? 'insufficient' : inTime ? 'on_track' : 'off_track',
    kpi_value_txt: text || waiting,
  };
}

// ---------- in words ----------

const isChange = (habit) => /\bchange\b|\brate\b/i.test(habit.kpi_label) && habit.kpi_unit !== 'clock';

function valueText(habit, value) {
  if (!isNumber(value)) return '—';
  if (habit.kpi_dir === 'done') return +value >= 1 ? 'yes' : 'no';
  return figure(habit, value);
}

function figure(habit, value) {
  const change = isChange(habit);
  if (habit.kpi_unit === 'min') return hoursMinutes(value, change);
  if (habit.kpi_unit === 'clock') return clockTime(value);
  const text = (change ? signed : num)(value, isNumber(habit.kpi_dec) ? +habit.kpi_dec : 1);
  return habit.kpi_unit === '%' ? `${text}%` : text;
}

function targetText(habit) {
  const { kpi_dir: dir, kpi_unit: unit, kpi_target: low, kpi_target_hi: high } = habit;
  const units = unit && !['%', 'min', 'clock'].includes(unit) ? ` ${countUnit(unit, low)}` : '';
  const target = `${figureOrDash(habit, low)}${units}`;
  if (dir === 'between') return `${isNumber(low) ? `${figure(habit, low)} to ` : 'up to '}${figureOrDash(habit, high)}${units}`;
  const texts = {
    '>=': `≥ ${target}`,
    '<=': `≤ ${target}`,
    '<': `< ${target}`,
    '>=dyn': `≥ ${target} a year earlier`,
    base: `≥ baseline ${target}`,
    done: 'done',
    range: 'lab range',
  };
  return texts[dir] || '';
}

const figureOrDash = (habit, value) => (isNumber(value) ? figure(habit, value) : '—');

// ---------- the habits a lab result checks ----------

dash.calc('plib_labs', {
  inputs: ['protocol_library', 'labs'],
  fn: (library, labs) =>
    library
      .filter((r) => r.kpi_kind === 'lab')
      .map((r) => {
        const lab = labs.find((l) => l.is_latest && l.biomarker === r.kpi_lab);
        if (!lab) return { id: r.id, value_txt: '—', units: '', kpi_state: 'insufficient' };
        const value = isNumber(lab.value) ? num(lab.value, isNumber(r.kpi_dec) ? +r.kpi_dec : 1) : lab.value_text || '—';
        return { id: r.id, value_txt: (lab.censored || '') + value, units: lab.units || '', kpi_state: labState(r, lab) };
      }),
});

const sameUnit = (a, b) => !a || !b || a.toLowerCase().replace(/\s/g, '') === b.toLowerCase().replace(/\s/g, '');

function labState({ kpi_dir: dir, kpi_target: low, kpi_target_hi: high, kpi_lab_unit: unit }, lab) {
  if (dir === 'range')
    return (
      { in_range: 'on_track', above: 'off_track', below: 'off_track', out_of_range: 'off_track' }[lab.status] || 'insufficient'
    );
  if (!isNumber(lab.value) || !sameUnit(unit, lab.units)) return 'insufficient';
  const value = +lab.value;
  if (dir === 'between')
    return value >= low && value <= high ? 'on_track' : value >= low * 0.9 && value <= high * 1.1 ? 'near' : 'off_track';
  if (dir === '<' ? value < low : value <= low) return 'on_track';
  return value <= low * 1.1 ? 'near' : 'off_track';
}
