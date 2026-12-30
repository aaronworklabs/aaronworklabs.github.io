// Explicit maintenance command for reviewers. The public builder never calls
// this command or rewrites the digest. Review each resulting diff separately.
import fs from 'node:fs';
import path from 'node:path';
import { prepare } from './metrics.mjs';
import { validate } from './reconcile.mjs';

const dir = path.resolve(import.meta.dirname, '../sample/data');
const data = Object.fromEntries(
  fs
    .readdirSync(dir)
    .filter((f) => f.endsWith('.json'))
    .sort()
    .map((f) => [path.basename(f, '.json'), JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'))]),
);

// One-time migration of the synthetic case. There was no underlying clinical
// report. Define a fictional scan series, explicitly retaining the competing
// readings for review. Never apply this policy to personal observations.
if (data.dexa_scans.every((s) => !s.observations)) {
  for (const scan of data.dexa_scans) {
    scan.scan_id = 'fictional-A-' + scan.date;
    scan.observations = {};
    for (const point of data.dexa_trend.filter((p) => p.date === scan.date)) {
      const summary = data.dexa_lsc.find((v) => v.date === scan.date && v.metric === point.metric);
      if (summary && (summary.unit !== point.unit || summary.normalized !== point.normalized))
        throw Error('Ambiguous normalized fixture');
      scan.observations[point.metric] = {
        unit: point.unit,
        reported: summary?.reported ?? point.reported,
        normalized: point.normalized,
      };
      if (summary && summary.reported !== point.reported) {
        scan.replaced_trend_readings ??= {};
        scan.replaced_trend_readings[point.metric] = point.reported;
      }
    }
    scan.observations.vat_mass_lbs = { unit: 'lb', reported: scan.vat_lb, normalized: null };
    scan.observations.bmd_total_g_cm2 = { unit: 'g/cm2', reported: scan.bmd_total_g_cm2, normalized: null };
    scan.provenance = scan.replaced_trend_readings
      ? 'Synthetic definition. Latest report uses the fictional change summary. The replaced trend readings are retained here. No original clinical report exists.'
      : 'Synthetic definition. Reported and normalized marks from the fictional scan history.';
  }
}
const prepared = prepare({ data }).data;
validate({ data: prepared });
const files = [
  'gates',
  'assessments',
  'nutrient_sources',
  'fat_mix',
  'dexa_scans',
  'dexa_lsc',
  'dexa_trend',
  'cohort',
  'brief',
];
for (const file of files) {
  if (JSON.stringify(data[file]) === JSON.stringify(prepared[file])) continue;
  const text = '[\n' + prepared[file].map((r) => '  ' + JSON.stringify(r)).join(',\n') + '\n]\n';
  if (process.argv[2] === '--write') fs.writeFileSync(path.join(dir, file + '.json'), text);
  else throw Error('Reconcile the fixture first: ' + file);
}
