#!/usr/bin/env node
// Scripted participants for the RepairWise experiment.
//
// Each simulated person goes through the same Flagsmith path as a real one in
// the browser, with the same JavaScript SDK:
//   identify → read repair_scenario → getExperimentFlag('repair_quote') (exposure)
//   → choose → trackEvent('repair_chosen' | 'replace_chosen' | 'quote_abandoned')
// Variant assignment comes from Flagsmith, and Flagsmith computes the results.
// The behaviour assumptions live in simulator/model.json.
//
// It only runs against a separate environment (default "Simulation"), never the
// one the real app uses, so simulated and real participants are never mixed.
//
// Usage: node scripts/simulate.mjs [--environment Simulation] [--visitors 600] [--seed 42]
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createFlagsmithInstance } from '@flagsmith/flagsmith/isomorphic';
import { loadState, readEnvFile, ROOT, FLAGSMITH_URL } from './lib/flagsmith-api.mjs';

const args = process.argv.slice(2);
const argValue = (name) => (args.includes(name) ? args[args.indexOf(name) + 1] : undefined);

const model = JSON.parse(readFileSync(resolve(ROOT, 'simulator/model.json'), 'utf8'));
const ENVIRONMENT_NAME = argValue('--environment') ?? 'Simulation';
const VISITORS = Number(argValue('--visitors') ?? model.visitors);
const SEED = Number(argValue('--seed') ?? Date.now() % 2 ** 31);

const environmentKey = loadState().environments?.[ENVIRONMENT_NAME]?.environmentKey;
if (!environmentKey) {
  throw new Error(`No "${ENVIRONMENT_NAME}" environment yet. Run: node scripts/experiment.mjs --environment ${ENVIRONMENT_NAME}`);
}
if (environmentKey === readEnvFile('.env').FLAGSMITH_ENVIRONMENT_KEY) {
  throw new Error(`"${ENVIRONMENT_NAME}" is the environment real participants use. Simulate in a separate one.`);
}

const EVENTS = { repair: 'repair_chosen', replace: 'replace_chosen', later: 'quote_abandoned' };

// One seeded PRNG (mulberry32) per visitor, so --seed reproduces a run
// whatever order the concurrent visits finish in.
function prng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function drawPerson(random) {
  const between = ([min, max]) => min + (max - min) * random();
  return {
    price_sensitivity: between(model.people.price_sensitivity),
    eco_concern: between(model.people.eco_concern),
    impatience: between(model.people.impatience),
  };
}

// Logit choice between the three buttons, given what this layout shows.
function choose(random, person, scenario, layout) {
  const u = model.utility;
  const comparison = layout === 'comparison';
  const priceUtility = (price) => u.price_per_100 * person.price_sensitivity * (price / 100);
  const replacePriceWeighed = comparison
    ? scenario.replace.price
    : scenario.replace.price * model.control_replace_price_awareness;

  const utilities = {
    repair:
      u.repair_base +
      priceUtility(scenario.repair.price) +
      (comparison ? u.ewaste_per_100g * person.eco_concern * (scenario.impact.ewaste_avoided_g / 100) : 0),
    replace:
      u.replace_base +
      priceUtility(replacePriceWeighed) +
      (comparison ? u.warranty_per_year * ((scenario.replace.warranty_months - scenario.repair.warranty_months) / 12) : 0),
    later: u.later_base + (comparison ? u.comparison_overload * person.impatience : 0),
  };

  const weights = Object.entries(utilities).map(([option, value]) => [option, Math.exp(value)]);
  const total = weights.reduce((sum, [, w]) => sum + w, 0);
  let roll = random() * total;
  for (const [option, w] of weights) {
    roll -= w;
    if (roll <= 0) return option;
  }
  return weights.at(-1)[0];
}

const runId = `${Date.now().toString(36)}_${SEED.toString(36)}`;
const tally = {};

async function visit(index) {
  const identifier = `sim_${runId}_${index}`;
  const random = prng(Math.imul(SEED ^ 0x9e3779b9, index + 1));
  const person = drawPerson(random);
  const reachesQuote = random() < model.reach_quote_rate;

  const flagsmith = createFlagsmithInstance();
  await flagsmith.init({
    environmentID: environmentKey,
    api: `${FLAGSMITH_URL}/api/v1/`,
    identity: identifier,
    cacheFlags: false,
    enableEvents: true,
    eventProcessorConfig: { eventsApiUrl: `${FLAGSMITH_URL}/api/`, flushInterval: 60_000 },
  });
  try {
    if (!reachesQuote) return record('bounced', 'bounced');
    const scenario = JSON.parse(flagsmith.getValue('repair_scenario'));
    const flag = flagsmith.getExperimentFlag('repair_quote'); // records $flag_exposure
    const variant = flag?.variant || 'control';
    const outcome = choose(random, person, scenario, flag.value);
    flagsmith.trackEvent(EVENTS[outcome], { metadata: { variant, via: 'simulator' } });
    record(variant, outcome);
  } finally {
    await flagsmith.close(10_000); // sends the buffered exposure and choice
  }
}

function record(variant, outcome) {
  tally[variant] ??= {};
  tally[variant][outcome] = (tally[variant][outcome] ?? 0) + 1;
}

console.log(`Simulating ${VISITORS} visitors in "${ENVIRONMENT_NAME}" (seed ${SEED}, run ${runId})…`);
let next = 0;
let done = 0;
await Promise.all(
  Array.from({ length: model.concurrency }, async () => {
    while (next < VISITORS) {
      const index = next++;
      try {
        await visit(index);
      } catch (err) {
        record('errors', err.message.slice(0, 80));
      }
      if (++done % 100 === 0) console.log(`  ${done}/${VISITORS}`);
    }
  }),
);

console.log('\nWhat the simulator sent (Flagsmith computes the real results):');
for (const [variant, outcomes] of Object.entries(tally)) {
  const n = Object.values(outcomes).reduce((a, b) => a + b, 0);
  const parts = Object.entries(outcomes).map(([o, c]) => `${o} ${c} (${((100 * c) / n).toFixed(0)}%)`);
  console.log(`  ${variant.padEnd(11)} n=${String(n).padEnd(4)} ${parts.join(', ')}`);
}
console.log(`\nNext: npm run results -- --environment ${ENVIRONMENT_NAME}`);
