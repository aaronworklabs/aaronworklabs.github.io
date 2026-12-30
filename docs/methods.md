# Calculation and release notes

## From observations to the screen

The shared [daily calculator](../site/js/lib/observations.js) accepts one provider-normalized observation per local date for each table. Calendar math is in UTC after dates have been assigned. Duplicate daily keys, impossible dates and invalid units are errors. The [full-case adapter](../tools/metrics.mjs) builds gates, outcomes, food windows, protocol metrics, comparisons and scan summaries. The [renderer](../site/js/evidence.js) consumes these results. The [reference checks](../tools/reconcile.mjs) separately select observations by date difference and sum millionths. They import no production helpers.

| Output | Definition and limits |
| --- | --- |
| Recorded | Fictional daily fields, workouts and lab results. Each day contributes at most once to a daily mean. Implied intake on unlogged days is unknown. |
| Calculated | Recent mean, coverage, delta, example target and daily bars for 19 measures. The reference verifies the 17 named daily gates plus protein per kg and weight. No weight is borrowed from a neighboring day. |
| Calculated, separate periods | The comparison baseline is the preceding 90 calendar days. The detailed outcomes table also uses the preceding 84 days and a 28-day window ending 365 days earlier. The benchmark panel uses a trailing 90 days including the latest day for sleep, HRV and steps. Monthly trends use a partial final month. |
| Supplied illustrations | Weekly routines, other historical phases, absolute grams of protein, illness flags, plan adherence, reference populations, most detailed strength and lab interpretations, ingredient splits, fitted trends and model estimates. These do not select Overview targets. The last supplied weekly illustration ends on Saturday. |
| Unresolved | The final body scan has seven pairs of conflicting reported readings. The synthetic scan ledger keeps the summary value as a storage convention and preserves each alternative in `replaced_trend_readings`. Both are visible in Body. Neither is corroborated. Reported changes, related records, forecast headline and affected judgments are withheld. Agreed normalized measurements and illustrative fitted trends have their own fields. |

### Measurement decisions

The ending date comes from the fictional refresh or the local profile. The window includes that day and the previous 27 calendar dates. Only finite readings count. A zero is a reading. A missing date, missing field or incomplete log never enters the denominator. Food requires an explicit complete-day flag. Calories and saturated fat must come from exactly the same eligible dates for an energy share. The percentage is 900 × grams divided by kilocalories.

A report needs 20 of 28 observations for a target decision and at least 63 of the preceding 90 to display a comparison. These 70% coverage cutoffs are product choices. They cannot fix selection bias. A missed target is distinct from passing the example threshold for change against historical noise. Display precision never controls a verdict. At 24.95 g/day the displayed 25.0 still passes. At 25.00 it fails. The inspector shows extra precision and the operands.

| Fixed review order | Example goal |
| --- | --- |
| Saturated fat | < 25 g/day |
| Steps | ≥ 8,000/day |
| Sodium | < 2,300 mg/day |
| Sleep | ≥ 435 min/night |
| Fiber | ≥ 28 g/day |
| Protein | ≥ 1.6 g/kg/day |

The first three missed goals appear in the order above. This is editorial ordering without scores, weights or medical priority. A goal leaves the list when its unrounded mean meets its threshold or coverage drops below the minimum. The next eligible item moves up. Review after seven additional days. This cadence is illustrative. The local examples inherit no case goals.

The Sleep estimate of +3.9% next-night HRV per drink has a 95% interval of −0.2% to +7.9% over 587 nights. The interval includes zero. It is inconclusive, and the model cannot be reproduced from the published observations alone. Schedule, training and other meals could vary together. A separate Food model uses 640 nights. The estimates use different samples and never enter the review list.

## Updating the fictional fixture

The locked build verifies the stored summaries **before** recomputing anything. This prevents a corrected output from hiding a corrupted input. To intentionally revise the fictional case, review the daily observations, run `node tools/refresh-summaries.mjs --write` in an isolated checkout and inspect the diff. This is a maintenance command. Only use it on reviewed fictional records. A new scan needs an explicit source and conflict decision. Never invent a missing clinical record.

Reconcile the quality and freshness snapshots against [quality.mjs](../tools/quality.mjs). Review the changed JSON and any new dates, field names or unsupported claims. Only then change the digest of the parsed sample in [build.mjs](../tools/build.mjs). Run the complete suite again. A matching digest alone says nothing about the correctness of an analysis.

## Promoting an approved artifact

1. Require successful Node 24 installation, full Chrome tests, the two corruptions caught and byte-identical builds in the review workflow. Review the generated HTML in both themes. Record the source commit and SHA-256. A different hash needs renewed review.
2. Obtain approval for the exact artifact. Download the verified CI artifact and compare its SHA-256 against the reviewed build. The source branch and Pages branch are distinct.
3. Start from the current `gh-pages` tip. Preserve all existing paths, including `.nojekyll` and `withings-callback/index.html`. Record the callback blob ID before staging. Replace only the root `index.html` with verified bytes. Update `release.json` truthfully using its existing schema. Never copy a directory of local previews.
4. Confirm the staged diff changes only those intended files. Confirm the callback blob ID is unchanged. Use a normal, fast-forward update after approval. If the branch advanced, review again against the new tip.
5. Verify the public root against the artifact hash and confirm that the callback path is still served without sending credentials or initiating a sign-in. Preserve the previous Pages tip for rollback by reverting just the release commit.

No hosting, visibility or authentication setting is changed by the build or tests.
