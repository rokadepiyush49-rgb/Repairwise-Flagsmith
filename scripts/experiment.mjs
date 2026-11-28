#!/usr/bin/env node
// Idempotent setup of the RepairWise experiment on the local Flagsmith.
// Run after bootstrap.mjs. Everything the app shows lives in Flagsmith:
//
//   repair_quote     multivariate flag: control "price_only" vs variant "comparison"
//   repair_scenario  JSON remote config: prices, warranty, e-waste, all copy
//   metrics          repair_chosen (primary), quote_abandoned (guardrail), replace_chosen
//   experiment       100% of identities, 50/50 split, started
//
// Usage:
//   node scripts/experiment.mjs                          # the app's environment (Development)
//   node scripts/experiment.mjs --environment Simulation # a separate one for scripted traffic
//   node scripts/experiment.mjs --reseed                 # overwrite repair_scenario from the seed
//
// flagsmith/seed/repair_scenario.json is only the *initial* value of repair_scenario.
// After that, edit it in the Flagsmith dashboard; this script leaves it alone unless --reseed.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { api, results, loadState, saveState, ROOT, FLAGSMITH_URL } from './lib/flagsmith-api.mjs';

const args = process.argv.slice(2);
const argValue = (name) => (args.includes(name) ? args[args.indexOf(name) + 1] : undefined);

const state = loadState();
const { projectId } = state;
if (!projectId || !state.environmentKey) throw new Error('Run `npm run flagsmith:bootstrap` first.');

const ENVIRONMENT_NAME = argValue('--environment') ?? 'Development';
const RESEED = args.includes('--reseed');

const QUOTE_FLAG = 'repair_quote';
const SCENARIO_FLAG = 'repair_scenario';
const CONTROL_VALUE = 'price_only';
const VARIANT = { key: 'comparison', value: 'comparison' };
const EXPERIMENT_NAME = 'RepairWise: repair-vs-replace quote';
const HYPOTHESIS =
  'Showing a repair-vs-replace comparison (cost, warranty, e-waste avoided) instead of the repair ' +
  'price alone will increase the share of people who choose to repair their cracked screen, ' +
  'without increasing the share who abandon the quote.';

const METRICS = [
  {
    name: 'repair_chosen',
    description: 'Primary. The person booked the screen repair.',
    direction: 'up',
    expected: 'increase',
  },
  {
    name: 'quote_abandoned',
    description: 'Guardrail. The person saw the quote and left without choosing (clicked "Not now" or closed the page).',
    direction: 'down',
    expected: 'not_increase',
  },
  {
    name: 'replace_chosen',
    description: 'Informational. The person chose to buy a new phone instead.',
    direction: 'informational',
    expected: 'decrease',
  },
];

// 0. Environment, plus its "Flagsmith database" warehouse (where SDK events land)
let environment = results(await api('GET', `/environments/?project=${projectId}`)).find(
  (e) => e.name === ENVIRONMENT_NAME,
);
const newEnvironment = !environment;
environment ??= await api('POST', '/environments/', { name: ENVIRONMENT_NAME, project: projectId });
const env = environment.api_key;

const whPath = `/environments/${env}/warehouse-connections/`;
let warehouse = results(await api('GET', whPath))[0];
warehouse ??= await api('POST', whPath, { warehouse_type: 'postgres', config: { source: 'flagsmith_database' } });
if (warehouse.status !== 'connected') {
  warehouse = await api('POST', `${whPath}${warehouse.id}/test-warehouse-connection/`);
}
console.log(`✓ environment   ${environment.name}${newEnvironment ? ' (created)' : ''}, warehouse ${warehouse.status}`);

const features = results(await api('GET', `/projects/${projectId}/features/?page_size=200`));
const findFeature = (name) => features.find((f) => f.name === name);

// 1. repair_quote: the flag the experiment splits on
let quote = findFeature(QUOTE_FLAG);
quote ??= await api('POST', `/projects/${projectId}/features/`, {
  name: QUOTE_FLAG,
  type: 'MULTIVARIATE',
  initial_value: CONTROL_VALUE,
  default_enabled: true,
  description: 'How the repair quote is presented: price_only (control) or comparison (repair vs replace).',
});
const mvPath = `/projects/${projectId}/features/${quote.id}/mv-options/`;
let option = results(await api('GET', mvPath)).find((o) => o.key === VARIANT.key);
option ??= await api('POST', mvPath, {
  feature: quote.id,
  type: 'unicode',
  string_value: VARIANT.value,
  key: VARIANT.key,
  // Also the environment default, which Flagsmith's sample-ratio check compares against.
  default_percentage_allocation: 50,
});
console.log(`✓ flag          ${QUOTE_FLAG} (#${quote.id}): control="${CONTROL_VALUE}", ${option.key}="${option.string_value}"`);

// The environment default split is what Flagsmith's sample-ratio (SRM) check
// expects; at 0% for the variant the check is skipped. Keep it at 50/50.
{
  const fsPath = `/environments/${env}/featurestates/`;
  const [quoteState] = results(await api('GET', `${fsPath}?feature=${quote.id}`)).filter(
    (s) => !s.feature_segment && !s.identity,
  );
  const mv = quoteState.multivariate_feature_state_values.find((v) => v.multivariate_feature_option === option.id);
  if (mv && mv.percentage_allocation !== 50) {
    // Same call Flagsmith's experiment service makes; it leaves segment overrides
    // (including the experiment's rollout) untouched.
    await api('PATCH', `/api/__future__/environments/${env}/features/${quote.id}/`, {
      environment_default: { enabled: true, variants: [{ id: option.id, weight: 50 }] },
    });
    console.log(`✓ default split ${QUOTE_FLAG} set to 50/50 in ${ENVIRONMENT_NAME}`);
  }
}

// 2. repair_scenario: all the data and copy the app renders
// Parse and re-serialise so a broken seed fails here, not in the browser.
const seedValue = JSON.stringify(
  JSON.parse(readFileSync(resolve(ROOT, 'flagsmith/seed/repair_scenario.json'), 'utf8')),
);
let scenario = findFeature(SCENARIO_FLAG);
if (!scenario) {
  scenario = await api('POST', `/projects/${projectId}/features/`, {
    name: SCENARIO_FLAG,
    type: 'STANDARD',
    initial_value: seedValue,
    default_enabled: true,
    description: 'RepairWise role-play content (JSON): prices, warranties, e-waste figures and all copy. Edit here, not in code.',
  });
  console.log(`✓ remote config ${SCENARIO_FLAG} (#${scenario.id}) seeded from flagsmith/seed/repair_scenario.json`);
} else if (RESEED || newEnvironment) {
  // A new environment starts from the flag's first value, so bring it up to date too.
  const fsPath = `/environments/${env}/featurestates/`;
  const [fs] = results(await api('GET', `${fsPath}?feature=${scenario.id}`)).filter(
    (s) => !s.feature_segment && !s.identity,
  );
  await api('PATCH', `${fsPath}${fs.id}/`, { feature_state_value: seedValue, enabled: true });
  console.log(`✓ remote config ${SCENARIO_FLAG} (#${scenario.id}) set from the seed`);
} else {
  console.log(`✓ remote config ${SCENARIO_FLAG} (#${scenario.id}) exists, left as edited in Flagsmith`);
}

// 3. Metrics: one per SDK event, all "occurrence" (did it happen at least once per identity)
const metricsPath = `/environments/${env}/experiment-metrics/`;
const existingMetrics = results(await api('GET', `${metricsPath}?page_size=200`));
const metricIds = {};
for (const m of METRICS) {
  let metric = existingMetrics.find((x) => x.name === m.name);
  metric ??= await api('POST', metricsPath, {
    name: m.name,
    description: m.description,
    aggregation: 'occurrence',
    direction: m.direction,
    definition: { version: 1, event: m.name },
  });
  metricIds[m.name] = metric.id;
  console.log(`✓ metric        ${m.name} (#${metric.id}, occurrence, ${m.direction})`);
}

// 4. Experiment
const expPath = `/environments/${env}/experiments/`;
const experiments = results(await api('GET', `${expPath}?page_size=200`));
let experiment =
  experiments.find((e) => e.name === EXPERIMENT_NAME && e.status !== 'completed') ??
  (await api('POST', expPath, {
    feature: quote.id,
    name: EXPERIMENT_NAME,
    hypothesis: HYPOTHESIS,
    // Everyone who reaches the quote is enrolled, split 50/50.
    experiment_rollout: {
      enabled: true,
      rollout_percentage: 100,
      feature_state_value: { type: 'string', value: CONTROL_VALUE },
      multivariate_feature_state_values: [{ multivariate_feature_option: option.id, percentage_allocation: 50 }],
    },
  }));

const attachedPath = `${expPath}${experiment.id}/metrics/`;
const attached = results(await api('GET', attachedPath));
// Attach in order: the first metric is the primary one.
for (const m of METRICS) {
  if (!attached.some((a) => a.metric === metricIds[m.name])) {
    await api('POST', attachedPath, { metric: metricIds[m.name], expected_direction: m.expected });
  }
}

if (experiment.status === 'created') {
  experiment = await api('POST', `${expPath}${experiment.id}/start/`);
}
console.log(`✓ experiment    ${experiment.name} (#${experiment.id}) → ${experiment.status}`);

Object.assign(state, { quoteFeatureId: quote.id, scenarioFeatureId: scenario.id, variantOptionId: option.id });
state.environments ??= {};
state.environments[ENVIRONMENT_NAME] = {
  environmentId: environment.id,
  environmentKey: env,
  warehouseId: warehouse.id,
  metricIds,
  experimentId: experiment.id,
};
saveState(state);

console.log(`\nExperiment: ${FLAGSMITH_URL}/project/${projectId}/environment/${env}/experiments/${experiment.id}`);
console.log(`Scenario:   ${FLAGSMITH_URL}/project/${projectId}/environment/${env}/features?feature=${scenario.id}`);
