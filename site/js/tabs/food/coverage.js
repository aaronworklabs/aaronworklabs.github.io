// Both Food sections use the same unrounded decision as the overview.
import { getRows } from '../../lib/data.js';
import { shortDate, shortDateYear } from '../../lib/format.js';

export function nutritionStatus(id) {
  const r = getRows('evidence').find((entry) => entry.id === id);
  if (!r) return 'No observations';
  const period = `${shortDate(r.start)} – ${shortDateYear(r.end)}`;
  const coverage = `${r.included}/${r.days} days`;
  if (r.status === 'insufficient') return `Insufficient data · ${coverage} · ${period}`;
  if (r.threshold == null) return `${coverage} · ${period}`;
  const rule = r.op === '<' ? 'under' : 'at least';
  return `Target ${r.status} · ${rule} ${r.threshold} ${r.unit} · ${coverage} · ${period}`;
}
