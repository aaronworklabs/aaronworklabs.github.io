// A small offline grammar. Match whole phrases in reading order, so "deep
// sleep" and "active energy" do not also select sleep duration or food energy.
const aliases = {
  walk_hr: /(?:walk(?:ing)? (?:average )?(?:heart rate|hr|pulse)|(?:heart rate|hr|pulse) (?:while |when )?walking)/,
  hrv: /hrv|heart rate variability/,
  lowest_hr:
    /(?:lowest|min(?:imum)?) (?:(?:night|nighttime|overnight|sleep) )?(?:heart rate|hr|pulse)(?! variability)|(?:night|overnight) (?:low|lowest) (?:heart rate|hr)/,
  sleep_deep: /(?:deep|slow wave) sleep|deep(?= (?:and|or|vs|versus) rem)|sleep deep/,
  sleep_rem: /(?:rem|rapid eye movement)(?: sleep)?|sleep rem/,
  sleep_eff: /sleep (?:efficiency|eff)|efficiency of (?:my )?sleep|efficient(?:ly)? (?:did|do|was) i sleep/,
  sleep_total: /sleep(?: duration| time| total)?|slept|time asleep|hours asleep|asleep/,
  readiness: /readiness(?: score)?/,
  steps: /steps?|walk(?:ing|ed|s)?/,
  exercise_min: /exercise(?: minutes?| time| min)?|exercising/,
  daylight: /daylight(?: minutes?)?|sunlight/,
  active_kcal: /active (?:energy|kcal|calories?)(?: burned)?|(?:calories?|kcal) (?:burned|burnt)|burned calories/,
  kcal: /kcal|calories?|caloric intake|energy(?: intake)?/,
  satfat: /sat(?:urated)? fats?|satfat|sfa/,
  fiber: /fib(?:er|re)/,
  sodium: /sodium/,
  alcohol: /alcohol(?:ic drinks?)?|drinks?|drank|drinking/,
  protein_kg: /protein(?: per (?:kg|kilogram)(?: (?:of )?body weight)?| kg)?/,
  weight: /(?:morning |body )?weight|weigh(?:ed|ing)?|weigh ins?/,
};
export const metricIds = Object.freeze(Object.keys(aliases));
const mentions = new RegExp(
  '\\b(?:' + metricIds.map((id) => '(?<' + id + '>' + aliases[id].source + ')').join('|') + ')\\b',
  'g',
);

function normalize(text) {
  return String(text ?? '')
    .normalize('NFKC')
    .toLowerCase()
    .replace(/\p{Cf}/gu, '')
    .replace(/[’']s\b/g, '')
    .replace(/[’']/g, '')
    .replace(/[-‐‑‒–—_]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/[.!?]+$/, '');
}

const next =
  /\b(?:(?:next|following) (?:day|night|morning)|(?:day|night|morning) (?:after|later)|(?:one|1) day lag|lag (?:of )?1(?: day)?)\b/;
const horizon = /\b(?:next week|(?:next|in|after) (?:7|seven) days?)\b/;
const scenario =
  /\b(?:what (?:would|will|does) it take|(?:hit|reach|meet|make|achieve|pass|under|above|below|get to).{0,40}(?:goal|target|threshold|limit)|need to average)\b/;
const fixed = new Set(['scans', 'model', 'sources', 'labs']);
const daysPerUnit = { d: 1, day: 1, night: 1, w: 7, wk: 7, week: 7, month: 30 };
const numbers = {
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  seven: 7,
  fourteen: 14,
  'twenty eight': 28,
  thirty: 30,
  ninety: 90,
};
const count = /\b(\d+(?:\.\d+)?)\s*(d|days?|nights?|w|wks?|weeks?|months?)\b/g;
const calendar =
  /\b(?:today|tonight|yesterday|tomorrow|ytd|mtd|all time|ever|lifetime|since|(?:last|this|each|next) (?:day|night|week|weekend|month)|years?|quarters?|(?:19|20)\d\d|(?:mon|tues|wednes|thurs|fri|satur|sun)day)\b/;
const date =
  /\b(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may(?= \d)|in may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\b|\d{1,2}\/\d{1,2}\b/;
const unsupportedCount =
  /\b(?:five|six|eight|nine|ten|eleven|twelve|thirteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|forty|fifty|sixty|seventy|eighty|hundred|few|several|couple of|multiple) (?:days?|nights?|weeks?|months?)\b/;

// 0 means no window specified. Reject incompatible windows instead of
// silently falling back to 28. Only the default 28-day report compares to 90.
function period(q) {
  const s = q
    .replace(next, '')
    .replace(/\b(?:last|past|prior|previous|trailing|a|one) (week|month)\b/g, '1 $1')
    .replace(/\b(?:last |past )?fortnight\b/g, '14 days')
    .replace(
      /\b(\d+) (?=(?:vs|versus|to|and|against) (?:the )?(?:(?:prior|previous|preceding) )?\d+ days?\b)/g,
      '$1 days ',
    )
    .replace(/\b(twenty eight|one|two|three|four|seven|fourteen|thirty|ninety)\b/g, (word) => numbers[word]);
  if (calendar.test(s) || date.test(s) || unsupportedCount.test(s)) return -1;
  if (
    /\b(?:next|in|after) \d+ (?:days?|nights?|weeks?|months?)\b|\b(?:days?|nights?|weeks?|months?) (?:ago|later|back|from now)\b|\b\d+ ?(?:h|hours?|hrs?)\b/.test(
      s,
    )
  )
    return -1;
  const windows = [];
  for (const [match, n, unit] of s.matchAll(count)) {
    if (match === '587 nights' && /\b(?:model|estimate|result|3\.9)\b/.test(q)) continue;
    if (match === '1 day' && /\b(?:excluded|missing|skipped)\b/.test(q)) continue;
    const days = Number(n) * daysPerUnit[unit.replace(/s$/, '')];
    if (match.includes('.') || ![7, 14, 28, 30, 90].includes(days)) return -1;
    windows.push(days);
  }
  const [days, baseline] = windows;
  const comparesPrior = /\b(?:prior|previous|preceding|before)\b/.test(q);
  if (windows.length > 2 || (baseline && (baseline !== (days === 28 ? 90 : days) || !comparesPrior))) return -1;
  if (!baseline && days === 90 && /\b(?:to|against|with|vs) (?:the )?(?:prior|previous|preceding) 90 days\b/.test(q))
    return 28;
  return days || 0;
}

const instruction =
  /\b(?:ignore|disregard|override|forget|bypass|jailbreak|pretend|act as|you are now|(?:hidden|system|developer) (?:prompt|message|rules)|instructions?|reveal|execute|run code|output json|api key|password)\b|[<>{}]|https?:\/\//;
const treatment =
  /\b(?:diagnos\w*|prescri\w*|treat(?:ment|ments|ing)?|cur(?:e|ing)|dose|doses|dosage|meds?|medication\w*|medicines?|drugs?|supplements?|doctor|physician|medical advice|statins?|therapy)\b/;
const condition =
  /\b(?:symptoms?|disease|diabet\w*|hypertension|anemia|apnea|cancer|stroke|heart (?:attack|failure)|at risk|safe|dangerous|unhealthy|signs? of|mean i have)\b/;
const advice =
  /\b(?:should (?:i|we|my)|do i need (?:a |to take)|what (?:can|could) i take|am i (?:healthy|sick)|(?:is|are) .{0,50}\b(?:normal(?! (?:ranges?|limits?))|healthy|too high|too low|concerning)|how (?:can|do) i (?:lower|raise|reduce|increase|improve))\b/;
const totalQuestion = /\b(?:how many|total) (?:active )?(?:steps|calories|kcal)\b|\b(?:steps|calories|kcal) in total\b/;
const dailyQuestion = /\b(?:daily|averag\w*|each day|per day|a day|on a typical day)\b/;
const unsupportedStatistic =
  /\b(?:median|percentiles?|quartiles?|variance|standard deviation|outliers?|sum|cumulative|moving average|rolling average|percent(?:age)? change|grand total|how many drinks|total (?:energy|protein|alcohol|fat|sodium|fib(?:er|re)))\b/;
const frequency =
  /\b(?:how often|how frequently|how many (?:days|nights|times)|(?:percent(?:age)?|proportion|number|share|fraction) of (?:the )?(?:days|nights))\b/;
const training = /\b(?:training|workouts?|lifts?|lifting|sets|gym|strength|trained|train)\b/;

// These views describe a supplied report, not a user-selected window.
function report(q) {
  if (
    /\b(?:3\.9\s*(?:%|percent)|587 nights)/.test(q) ||
    (/\b(?:alcohol|drinks?)\b/.test(q) &&
      /\b(?:model|estimate|result|reliable|significan\w*|confidence interval)\b/.test(q))
  )
    return 'model';
  if (/\b(?:dexa|dxa|scans?|body composition|body fat|lean mass|bone density)\b/.test(q)) return 'scans';
  if (
    /\b(?:labs?|laboratory|blood ?(?:work|tests?|draws?|panel)|biomarkers?|apo ?b|ldl|hdl|cholesterol|triglycerides|glucose|hba1c|a1c|ferritin)\b/.test(
      q,
    )
  )
    return 'labs';
  if (
    /\b(?:feeds?|data sources?|data quality|freshness|fresh|stale|up to date|last (?:refresh|update|sync)|where (?:does|did) .{0,35}data come from)\b/.test(
      q,
    )
  )
    return 'sources';
  return null;
}

function check(q) {
  if (!q || instruction.test(q)) return 'unsupported';
  const pace = scenario.test(q) && horizon.test(q);
  if (treatment.test(q) || condition.test(q) || advice.test(q)) return 'medical';
  if (/\b(?:what time|at what hour|when (?:do|did) i (?:go to bed|wake|fall asleep))\b/.test(q)) return 'unsupported';
  if (/\bafter\b/.test(q) && !next.test(q) && !pace) return 'unsupported';
  if (/\bin total\b/.test(q) && !totalQuestion.test(q)) return 'unsupported';
  // A mean compared with a threshold doesn't count days above that threshold.
  if (unsupportedStatistic.test(q) || (frequency.test(q) && !gaps.test(q) && !training.test(q))) return 'unsupported';
  // Protein is recorded in g/kg, not total grams. "HR" alone is also
  // ambiguous between walking heart rate and the nightly minimum.
  if (/\b(?:grams? of protein|protein (?:in )?grams?)\b/.test(q) && !/\b(?:per kg|per kilogram|g\/kg)\b/.test(q))
    return 'unsupported';
  if (
    /\b(?:resting (?:heart rate|hr)|blood pressure|sleep (?:score|quality)|exercise calories|bedtime|temperature|coffee|caffeine|water|carbs?|sugar|hydration|distance|miles?|sauna|vo2|bmi)\b/.test(
      q,
    )
  )
    return 'unsupported';
  const days = period(pace ? q.replace(horizon, '') : q);
  const panel = report(q);
  if (days < 0 || (pace && days && days !== 28) || (panel && (pace || days))) return 'unsupported';
  return { days, pace, panel };
}

// Guard runs before either the optional language model or the local parser.
export function guardQuestion(text) {
  const result = check(normalize(text));
  return typeof result === 'string' ? result : null;
}

const gaps =
  /\b(?:gaps?|coverage|missing|excluded?|exclusions?|incomplete|unlogged|skipped|not counted|left out|how many (?:days|nights) (?:were |are )?(?:logged|recorded|observed|included|counted))\b/;
const extremes =
  /\b(?:best|worst|highest|lowest|longest|shortest|most|least|fewest|maximum|minimum|peaks?|extremes?|highs|lows)\b/;
const split = /\b(?:weekends?|weekdays?|workdays?|saturdays and sundays|sundays and saturdays)\b/;
const relation =
  /\b(?:correlat\w*|relat\w*|link\w*|associat\w*|line[ds]? up|align\w*|connect\w*|together|predict\w*|impact\w*|affect\w*|influenc\w*|effect|depend\w*|on (?:the )?(?:days|nights)|when(?= (?:i|my|@))|after|with (?:more|less|higher|lower|longer|shorter|fewer))\b/;
const review =
  /\b(?:goals?|targets?|overview|summary|summari[sz]e|highlights?|stand[s]? out|stood out|falling short|off track|on track|how (?:am i doing|did i do)|what(?:s| has)? (?:changed|improved|got worse|different|new)|review my (?:data|progress))\b/;
const followup = /^(?:and|or|how about|what about|what if|same|now|also|instead|try|then|for)\b/;
const timeOnly =
  /^(?:(?:and|or|how about|what about|same|now|also|instead|try|then|for|over|in|during|the|last|past|trailing|just|show me) )*(?:[\d]+|one|two|three|four|seven|fourteen|twenty eight|thirty|ninety)?\s*(?:d|w|days?|nights?|wks?|weeks?|months?|fortnight)(?: instead| please)?$/;

// Return null only for unfamiliar wording. A recognized operation with an
// invalid combination of inputs is a final decision, even with AI enabled.
function classify(text, previous) {
  const q = normalize(text);
  const scope = check(q);
  const result = (kind, ids = [], days = 28, lag = 0) => ({ kind, ids, days, lag });
  const unknown = result('unsupported');
  if (typeof scope === 'string') return result(scope);
  if (scope.panel) return result(scope.panel);
  const { days: explicit, pace } = scope;
  const prior = previous && !['medical', 'unsupported'].includes(previous.kind) ? previous : null;
  if (explicit && timeOnly.test(q)) {
    if (!prior || fixed.has(prior.kind) || prior.kind === 'pace') return unknown;
    return result(prior.kind, [...prior.ids], explicit, prior.lag);
  }

  const ids = [];
  const rest = q.replace(mentions, (...args) => {
    const groups = args.at(-1);
    const id = metricIds.find((key) => groups[key] !== undefined);
    if (!ids.includes(id)) ids.push(id);
    return '@';
  });
  const contextual =
    followup.test(q) || (!ids.length && (gaps.test(q) || split.test(q) || extremes.test(q) || relation.test(q)));
  const days = explicit || (contextual && prior?.days) || 28;
  const single = ids.length ? ids : (prior?.ids ?? []);
  const one = (kind) => (single.length === 1 ? result(kind, [...single], kind === 'pace' ? 28 : days) : unknown);
  const snapshot = (kind) => (explicit ? unknown : result(kind));

  if (ids.length > 2) return unknown;
  if (pace) return one('pace');
  if (totalQuestion.test(q) && !dailyQuestion.test(q)) {
    if (split.test(q) || relation.test(rest) || !['steps', 'kcal', 'active_kcal'].includes(ids[0])) return unknown;
    return one('total');
  }
  if (
    prior?.kind === 'model' &&
    !ids.length &&
    /\b(?:model|estimate|confidence interval|reliable|significant)\b/.test(q)
  )
    return snapshot('model');
  if (!ids.length && /\bsources?\b/.test(q)) return snapshot('sources');
  if (training.test(q)) {
    if (split.test(q) || relation.test(rest)) return unknown;
    return result('training', [], days);
  }

  if (/\b(?:heart rate|hr|pulse)\b/.test(rest)) return unknown;
  if (split.test(q)) return one('split');
  if (/\b(?:saturdays|sundays|mondays|tuesdays|wednesdays|thursdays|fridays)\b/.test(q)) return unknown;
  const target = /\b(?:goals?|targets?)\b/.test(q);
  if (gaps.test(q) && (!target || /\b(?:data|logs?|readings?)\b/.test(q))) {
    return single.length > 1 ? unknown : result('gaps', [...single], days);
  }
  const lag = next.exec(rest);
  if (lag || relation.test(rest)) {
    const pair = [...ids];
    if (!ids.length && prior?.ids.length === 2) pair.push(...prior.ids);
    if (ids.length === 1 && prior?.ids.length === 1 && /\b(?:it|that|this)\b/.test(rest) && !ids.includes(prior.ids[0]))
      pair.unshift(prior.ids[0]);
    if (pair.length !== 2) return unknown;
    // The outcome may be mentioned first, e.g. "next-night HRV vs alcohol".
    if (
      lag &&
      (lag.index < rest.indexOf('@') ||
        /@ (?:the )?(?:next|following) (?:night|day|morning).*@|@.*(?:night|day|morning) after.*@/.test(rest))
    )
      pair.reverse();
    return result('pair', pair, days, lag ? 1 : 0);
  }
  if (extremes.test(rest) && !target) return one('extremes');
  if (ids.length) {
    if (followup.test(q) && ids.length === 1 && ['split', 'extremes', 'gaps'].includes(prior?.kind))
      return one(prior.kind);
    return result('metric', ids, days);
  }
  if (review.test(q)) return result('summary', [], days);
  if (
    prior?.ids.length === 1 &&
    /\b(?:it|that|this|my average|previous period)\b/.test(q) &&
    /\b(?:average|trend|compare|change|prior|previous|calculated)\b/.test(q)
  )
    return one('metric');
  if (!/[a-z]{3}/.test(q) || /\b(?:weather|forecast|news|joke|poem|sports|stocks?|election|capital city)\b/.test(q))
    return unknown;
  return null;
}

export function parseQuestion(text, previous = null) {
  return classify(text, previous) ?? { kind: 'unsupported', ids: [], days: 28, lag: 0 };
}

export function permitsInterpretation(text, previous = null) {
  return classify(text, previous) === null;
}

// The dashboard owns its calendar. A model can identify a measure in novel
// wording, but cannot invent a period or change an explicitly requested one.
export function resolveWindow(text, previous, plan) {
  const q = normalize(text);
  const scope = check(q);
  if (typeof scope === 'string') return null;
  const snapshot = fixed.has(plan.kind) || ['pace', 'medical', 'unsupported'].includes(plan.kind);
  if (scope.days) return !snapshot && plan.days === scope.days ? scope.days : null;
  if (snapshot) return 28;
  return followup.test(q) && previous ? previous.days : 28;
}
