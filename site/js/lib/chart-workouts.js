// Never infer exercise type from the presence of a heart-rate sample.
export function workoutGroup(type) {
  if (type === 'Running') return 'run';
  if (type === 'Walking' || type === 'Hiking') return 'walk';
  if (!type || type === 'not matched') return 'unmatched';
  return 'other';
}
