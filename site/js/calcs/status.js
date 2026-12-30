// Where things stand today: how fresh each source is, the protocols and the follow-ups.
import { dash } from '../lib/dash.js';
import { daysBetween, numberOrNull, parseDate, today } from '../lib/format.js';

dash.calc('freshness_live', {
  inputs: ['freshness'],
  fn: (sources) =>
    sources.map((r) => {
      const age = daysBetween(parseDate(r.as_of), today());
      const state = age > +r.stale_days ? 'stale' : age > +r.aging_days ? 'aging' : 'current';
      return { ...r, age_days: age, state };
    }),
});

// The protocols at the last refresh with the pass line saved since; `changed` when the refresh used another one
dash.calc('protocol_live', {
  inputs: ['protocol_status', 'protocols'],
  fn: (status, protocols) =>
    status
      .filter((r) => r.kind === 'protocol')
      .map((r) => {
        const used = numberOrNull(r.threshold_used);
        const saved = numberOrNull(protocols.find((p) => p.id === r.id)?.threshold);
        return { ...r, saved_threshold: saved, changed: used !== null && saved !== null && Math.abs(used - saved) > 1e-9 };
      }),
});

// The saved follow-ups, scheduled ones first, with the days to each due date (negative when overdue)
const FOLLOWUP_ORDER = ['scheduled', 'proposed', 'completed', 'superseded'];

dash.calc('followup_view', {
  inputs: ['retests'],
  fn: (followups) =>
    d3.sort(
      followups.map((r) => {
        const days = r.due_date ? daysBetween(today(), parseDate(r.due_date)) : null;
        return { ...r, days_to_due: days, overdue: days < 0 && ['scheduled', 'proposed'].includes(r.status) };
      }),
      (r) => FOLLOWUP_ORDER.indexOf(r.status),
      (r) => r.due_date || '9999',
    ),
});
