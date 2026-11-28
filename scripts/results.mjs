#!/usr/bin/env node
// Print the experiment's results as Flagsmith computes them (the same numbers
// as the Experiments page in the dashboard), in plain language.
//
// Usage: node scripts/results.mjs [--environment Development|Simulation]
import { api, results, loadState, FLAGSMITH_URL } from './lib/flagsmith-api.mjs';

const args = process.argv.slice(2);
const ENVIRONMENT_NAME = args.includes('--environment') ? args[args.indexOf('--environment') + 1] : 'Development';
const state = loadState();
const target = state.environments?.[ENVIRONMENT_NAME];
if (!target) throw new Error(`No experiment set up in "${ENVIRONMENT_NAME}". Run scripts/experiment.mjs first.`);

const base = `/environments/${target.environmentKey}/experiments/${target.experimentId}`;
const experiment = await api('GET', `${base}/`);
const attached = results(await api('GET', `${base}/metrics/`));

// Ask Flagsmith to recompute (allowed every 5 minutes), then wait for it.
const requested = Date.now();
for (const path of ['exposures', 'results']) {
  try {
    await api('POST', `${base}/${path}/refresh/`);
  } catch (err) {
    if (err.status !== 400 && err.status !== 429) throw err;
  }
}
let latest;
for (let i = 0; i < 20; i++) {
  latest = (await api('GET', `${base}/results/`)).results;
  if (latest && new Date(latest.as_of).getTime() >= requested - 1000) break;
  await new Promise((r) => setTimeout(r, 1000));
}
const refreshed = latest && new Date(latest.as_of).getTime() >= requested - 1000;

const pct = (x) => `${(100 * x).toFixed(1)}%`;
const signed = (x) => `${x >= 0 ? '+' : ''}${(100 * x).toFixed(1)}%`;

console.log(`${experiment.name}  [${ENVIRONMENT_NAME}, ${experiment.status}]`);
console.log(`Hypothesis: ${experiment.hypothesis}\n`);
if (!latest?.payload) {
  console.log('No results yet: no one has been exposed to the quote.');
  process.exit(0);
}
console.log(`Results as of ${latest.as_of}${refreshed ? '' : ' (Flagsmith refreshes at most every 5 minutes)'}`);

const { payload } = latest;
const exposed = {};
for (const point of payload.exposures_timeseries?.points ?? []) {
  for (const [variant, n] of Object.entries(point.new_identities)) exposed[variant] = (exposed[variant] ?? 0) + n;
}
console.log(`Exposed: control ${exposed.control ?? 0}, comparison ${exposed.comparison ?? 0}`);
if (payload.srm_p_value != null) {
  const ok = payload.srm_p_value >= 0.001;
  console.log(`Traffic split check (SRM): p = ${payload.srm_p_value.toFixed(3)} ${ok ? '— split looks fair' : '— SPLIT LOOKS BROKEN, do not trust results'}`);
}

for (const metric of payload.metrics) {
  const meta = attached.find((m) => m.metric === metric.metric_id);
  const label = meta ? `${meta.metric_name} (${meta.expected_direction.replace('_', ' ')})` : `metric #${metric.metric_id}`;
  const rate = (v) => (v && v.n ? v.sum / v.n : 0);
  const control = metric.variants.control;
  const comparison = metric.variants.comparison;
  console.log(`\n${label}`);
  console.log(`  control     ${pct(rate(control))}  (${control?.sum ?? 0}/${control?.n ?? 0})`);
  console.log(`  comparison  ${pct(rate(comparison))}  (${comparison?.sum ?? 0}/${comparison?.n ?? 0})`);
  const inf = metric.inference?.comparison;
  if (inf) {
    console.log(`  lift ${signed(inf.lift)}, 95% interval ${signed(inf.ci_low)} to ${signed(inf.ci_high)}, chance comparison is higher: ${pct(inf.chance_to_win)}`);
  } else {
    console.log('  collecting data (Flagsmith needs 50 people and 5 conversions per variant)');
  }
}

console.log(`\nDashboard: ${FLAGSMITH_URL}/project/${state.projectId}/environment/${target.environmentKey}/experiments/${target.experimentId}`);
