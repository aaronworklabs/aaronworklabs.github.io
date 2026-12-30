# Ask your data

Open the Ask tab to explore the profile already in the file. The public dashboard is a fictional case ending December 17, 2011. Its dates, goals and results belong to that case only.

| Try asking | What to check |
|---|---|
| What was my average sleep duration? | 435.7 minutes across 26 of 28 dates, just over the 435-minute example target. |
| What about the last 7 days? | 427.2 minutes across six eligible dates. Check the calculation to see the 2,563-minute numerator and omitted night. |
| How many steps did I take last week? | 43,027 steps over the final seven calendar dates. If a date is excluded, the total is labeled partial. |
| How did my steps differ on weekends? | Eight weekend days averaged 6,671.875 steps. Twenty weekdays averaged 7,556. |
| What would it take to hit my steps target next week? | The retained 21 days contribute 143,821 steps. Another 80,179 would bring the rolling total to 224,000. |
| Compare alcohol and next-night HRV over 90 days | Only the 78 eligible pairs separated by exactly one calendar day count. Inspect the points and dates. |
| Is the alcohol model reliable? | Both supplied model intervals include zero. Their samples and methods differ from the unadjusted paired comparison. |
| Did my body scans agree? | The two extracts disagree on seven readings. The underlying reports would be needed to resolve those conflicts. |

Use **Explore a measure** to see the current profile's fields. Select a previous question to return to its result and follow up from that context. Enter submits. Shift + Enter inserts a line break. Stop discards a pending answer. Clear conversation forgets the ten most recent questions and their results. Reloading resets the tab.

## Run locally

After `npm ci` with Node 24, `npm run preview:ask` builds `dist/Health_Dashboard_Ask.html`. It works as one file with scripts enabled. Normal builds still open on Overview. The portable preview accepts only the digest-checked case. The [profile runner](profiles.md) also includes Ask in reports it builds locally from supported inputs. Any such file embeds its input records. Keep personal reports private.

**Built-in analysis** works by default. It recognizes common English questions and follow-ups. Choose a suggested question if the wording is unclear. A model is optional. The answer identifies the method, measures and time period so you can check the interpretation.

**Chrome** can offer its built-in Gemini Nano model through the [Prompt API](https://developer.chrome.com/docs/ai/prompt-api). Availability depends on the device, the browser and the page context. Click **Enable on-device AI** or **Set up on-device AI** if offered. The browser may need a one-time model download. The file itself makes no network requests. If the browser reports no model, the standard calculations remain available.

**Optional Mac viewer** uses the Apple Foundation Models framework through a local WebKit window. The launcher targets Apple silicon, macOS 26+, Apple Intelligence and the separate Command Line Tools 26+ installation. Run `cd dist/Ask_Mac` followed by `./Open_Ask.command --check` to compile the viewer and check the HTML digest and reported model availability. Run `./Open_Ask.command` to open the window. Keep all three files together. The check does not exercise inference. The digest detects a mismatched file within a trusted build. It does not authenticate the distributor. The viewer only accepts the packaged fictional case.

Both integrations start off. Enabling one sends a fixed example to that local model. The indicator switches on only after a correct answer. A failed check leaves the standard calculations available. A single successful example cannot establish general model accuracy.

## Where the answer comes from

1. The browser checks the question length, screens known unsupported requests and parses common wording. These checks have finite vocabulary.
2. With AI enabled, the model receives the current question, the allowed measures and operations, and optionally the preceding query type, IDs, period and lag. It never receives the report, earlier question text or computed results from the app. Details you type are part of the question. Each prompt uses a fresh session.
3. The response must contain exactly four fields. The validator checks operation, number and identity of measures, period and lag. A conflict with a recognized local query, a timeout or an invalid response triggers a labeled fallback. The model cannot emit visible prose, write a query language expression, fetch data or change a record. It can still misunderstand an unfamiliar phrase. Inspect the interpretation above each result.
4. Local code computes the answer against the active profile. Unavailable data stays unavailable. Charts, coverage, source records, limits and model estimates are rendered by the application. No chat history goes to disk through dashboard code. Browser extensions, operating system settings and anything you copy are outside that boundary.

## Interpretation limits

- All windows end on the profile date. If a question leaves out the period, the dashboard uses 28 days. A follow-up such as “And on weekends?” inherits the previous period. The 28-day mean uses the preceding 90 days for comparison. The 7-, 14-, 30- and 90-day options compare equal consecutive windows. Last week and last month mean trailing 7 and 30 days. Dates without eligible readings never count as zero.
- A period needs at least 70% coverage for a target verdict. Each side needs that coverage for a change. A sparse mean can still be displayed with its counts. Weekend comparisons require two observations per group. Seven-day target scenarios replace the oldest seven calendar dates with seven assumed complete dates. They describe arithmetic only.
- A paired comparison requires 14 complete pairs, varying values and current sources. Next day is an exact calendar join within the window. Correlations are unadjusted. A Fisher interval assumes independent pairs and can be too narrow with serial dependence. Exploring many relationships can yield chance patterns. No result establishes causation.
- Labs and scans are report lookups. The supplied historical model estimates are illustrative. Ask cannot recompute those fitted models, diagnose conditions or change treatment. It supports a fixed catalog of calculations. Free-form advice, arbitrary statistics and unrelated questions are outside its scope.

## Verification

Run `npm run prove`, `npm run test:unit` and `npm run test:browser`. The browser suite needs Chrome. The model tests use simulated transports so they can deliberately supply invalid queries, disagreeing results, aborted requests and missing model support. Before claiming device support, activate the model on a target machine, ask an unfamiliar paraphrase, inspect the method label and verify both the answer and the fallback with AI off.
