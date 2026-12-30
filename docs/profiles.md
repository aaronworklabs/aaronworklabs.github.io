# Run a second profile

Use a clean checkout, Node.js 24 and `npm ci`. All examples are fictional. They simulate four **daily JSON formats**. Native vendor files and live accounts have not been verified. No account, API key or edits to the application are required.

## A five-minute walkthrough

From the checkout root, run each command and open the printed HTML path in a browser. Each run creates a different temporary folder outside the checkout. Keep prior previews open to compare them.

```sh
node tools/profile-runner.mjs --demo sleep
node tools/profile-runner.mjs --demo mixed
node tools/profile-runner.mjs --demo food
node tools/profile-runner.mjs --demo mfp
node tools/profile-runner.mjs --demo sparse
```

| Case | What to look for |
|---|---|
| `sleep` | 27 nights, mean HRV 47 ms and no prior 90-day baseline. Overview, Ask, Sleep and Data are available. No other person's targets or history. |
| `mixed` | A watch fills the missing night of February 14. Two overlaps favor the ring. Importing its 27 records again leaves the total at 28 nights. Adding a food diary enables Food. No scan or lab conclusions. |
| `food` and `mfp` | Different formats, identical amounts. Both show a daily average of 23.25 g saturated fat before rounding and 2,501.21 mg sodium. The provider label changes while the dates and freshness stay the same. |
| `sparse` | February 14 is absent. The window still spans February 2–29. Coverage falls to 27/28. |

To test a strict goal, compare these two previews.

```sh
node tools/profile-runner.mjs --demo boundary
node tools/profile-runner.mjs --demo changed
```

Only these two cases opt in to a target of under 25 g/day. The first has 28 days at 24 g. The second changes the last one to 52 g. This raises the total from 672 g to 700 g, exactly 25 g/day, which misses a strict target. Inspect the contributing days. The other measures stay unchanged.

## Try another fictional input

Copy a fixture outside the repository, edit one day there and rerun. Example for macOS and Linux:

```sh
trial=$(mktemp -d)
cp examples/oura.json "$trial/ring.json"
cp examples/watch.json "$trial/watch.json"
node tools/profile-runner.mjs --as-of 2024-02-29 \
  --input "$trial/ring.json" --input "$trial/watch.json" \
  --out "$trial/check.html"
```

Open `check.html` in the temporary folder. Use a **new** filename for each run. Repeating an `--input` is safe. Input files must be outside the checkout, valid UTF-8 JSON and at most 8 MiB each. Outputs contain the imported values in plain text. Keep them local, avoid identifying data and delete temporary folders when done. The release builder accepts no input path.

## Adapter contract

Each example contains the exact required `provider`, `units` and list name. Every daily row has a stable `id` and an ISO date `YYYY-MM-DD`. Assign sleep to the local wake date and food to its local consumption date **before import**. Keep that calendar date across daylight-saving changes. These adapters do not infer time zones from timestamps.

| Fixture | Required measurements | Optional measurements |
|---|---|---|
| [Oura](../examples/oura.json) | `nights[].total_sleep_duration` in seconds | `average_hrv` in ms, `lowest_heart_rate` in bpm |
| [Watch](../examples/watch.json) | `days[].sleep_minutes` in minutes | `hrv_ms`, `low_bpm` |
| [Cronometer](../examples/cronometer.json) | `days[].logged` as a boolean and at least one measurement on complete days | `energy` (kcal), `saturated_fat` and `fiber` (g), `sodium` (mg), `protein_per_kg` (g/kg) |
| [MyFitnessPal](../examples/myfitnesspal.json) | `diary[].complete` as a boolean and at least one measurement under `totals` on complete days | `calories` (kcal), `saturated` and `fibre` (g), `sodium_g` (g), `protein_per_kg` (g/kg) |

An explicit `--as-of` sets the reporting day. Future, malformed or impossible dates fail. The inclusive window spans 28 days. A missing measurement stays absent. Zero is a measurement. Incomplete food days remain inspectable and are excluded from nutrient averages. At least 20 eligible days are needed to evaluate a goal. The prior 90-day comparison needs 63 observations. Export age uses the latest source date. A sleep file older than seven days or food file older than 30 days is flagged as stale. These are demonstration defaults.

IDs are scoped to a provider. Reject repeated IDs inside one file, conflicting reimports and multiple distinct IDs from the same source for one date. Reimported identical records across files count once. For each overlapping day, a complete diary wins over an incomplete one. Otherwise Cronometer precedes MyFitnessPal and Oura precedes Watch. Keep the winning row intact. This deterministic rule avoids combining partial quantities or counting two nights for the same date. The provider name stays attached to the selected value. A source can have no selected days after overlap resolution.

Run `node --test test/profiles.test.mjs` for failures, sparse dates, replay safety and expected results. This automated exercise tests reproducibility. A separate human walkthrough should record observed setup time, points of confusion and whether the reviewer could independently explain the changed verdict.
