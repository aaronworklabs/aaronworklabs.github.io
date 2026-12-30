# Health dashboard

[Open the dashboard](https://aaronworklabs.github.io/) · [Ask a question](https://aaronworklabs.github.io/#tab-ask) · [Profile formats](docs/profiles.md) · [Calculation notes](docs/methods.md)

This is a self-contained, fictional case about two years of sleep, food, activity, training, body composition and lab results. The entire dashboard runs from a single HTML file with no account or database. The [published file and checksum](https://aaronworklabs.github.io/release.json) identify the exact source revision behind the live site.

The dashboard calculates daily means from individual observations, shows which days were excluded and withholds conclusions when measurements conflict. The [reference checks](tools/reconcile.mjs) verify the results independently. The [sample profiles](examples) show what works with just a sleep tracker or food diary.

## Ask a question

Open **Ask** beside Overview. Ask “What was my average sleep duration?” followed by “What about the last 7 days?” The case crosses its example threshold when the window changes. Open **Check the calculations** to see which night was left out. Try “How did my steps differ on weekends?” or “Did sleep and HRV move together over 90 days?”

The dashboard answers familiar questions offline. An optional on-device language model maps additional wording to a validated query. All numbers come from local functions or labeled report lookups. [Read about setup, supported questions, privacy and limits](docs/ask.md).

## Five-minute review

With Node.js 24 and Chrome installed, start in a clean checkout. Set `CHROME_PATH` if Chrome is installed outside its usual location.

```sh
npm ci
npm run build
npm run prove
node tools/profile-runner.mjs --demo sleep
```

1. Open **dist/index.html**. On the saturated fat card choose **How was this calculated?**. November 20 through December 17 includes 27 complete logs. November 26 was incomplete. The sum is 724.2 g. Dividing by 27 gives 26.8222… g/day. The example calls for less than 25. Inspect all 28 days or expand the original records. The earlier 90 days are included for comparison.
2. Follow **Link to saturated fat** and reload. The same card should be in view. Turn on **Inspect numbers**. Both the first Food tile for saturated fat and the corresponding Sources and swaps tile open the same calculation.
3. Open **Try changing one day of food data** under the charts. Select **Set 52 g**. The starting example uses 28 days at 24 g. With the last day at 52 g, the total becomes 700 g. Exactly 25 g/day misses the strict target. Reset restores the original example. The experiment is isolated from the case above.
4. Read the outputs of `npm run prove`. The command injects 23.6 g and 62 days independently, requires each to fail and repeats the clean checks. The changed inputs never touch disk.
5. Open the second HTML path printed by the sleep command. Only Overview, Ask, Sleep and Data are present. No targets, no earlier comparison and no previous person's data carry over. Then run `node tools/profile-runner.mjs --demo mixed` to see one watch reading fill a gap, a repeated import ignored and nutrition enabled.

For the same boundary experiment across all rendered Food and Overview views, run `npm run test:browser`. The test uses isolated full-case copies and also checks the display rounding boundary. The local runner can generate separate `boundary` and `changed` profiles.

## Verification

| Command | What it exercises |
| --- | --- |
| `npm run check` | Reviewed sample digest, 47 fixed comparisons, additional operand checks, seven feed diagnostics, regenerated output |
| `npm run prove` | Independent rejection of the two historical food errors, then clean recovery |
| `npm run test:unit` | Production formulas against an independent reference, tampering, calendar gaps, workouts, profiles, private marker isolation and deterministic builds |
| `npm run test:browser` | Real offline Chrome, 390 and 1512 px, both themes, all nine tabs, dialogs, charts, reloads and alternate profiles |
| `npm test` | Entire suite, including Chrome |
| `npm run preview:ask` | Same fictional edition opened on Ask and optional local Mac viewer |
| `npm run build` | Locked fictional inputs to a single offline HTML file |

CI runs a clean install, the negative examples and full suite, builds twice, compares bytes and uploads just the tested HTML. No workflow publishes it.

## Choosing a file

The public build accepts no path or profile. The [local runner](tools/profile-runner.mjs) writes separately, outside this checkout. Its simulated JSON adapters are examples of a provider boundary. They have not been tested against original vendor downloads. Never commit local inputs or outputs. A local HTML report contains its input records in plain text.

The target list uses calculated measurements. The historical model estimates in the deeper tabs are illustrations with limited provenance. Body shows both sides of seven unresolved scan conflicts. No diagnostic or treatment claim is intended.

See [methods and release procedure](docs/methods.md) for the input rules, known limits and steps to preserve the existing Pages callback.
