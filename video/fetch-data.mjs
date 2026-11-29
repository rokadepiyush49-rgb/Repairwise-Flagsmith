#!/usr/bin/env node
// Pulls everything the film shows from Flagsmith, so no number in it is typed by hand:
// the scenario (prices, warranty, e-waste) from the repair_scenario flag, the variant
// split from repair_quote, and the experiment results from the Simulation environment.
// Writes video/data.js (window.DATA = {...}) for film.html.
import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { api, results, loadState, ROOT } from '../scripts/lib/flagsmith-api.mjs';

const state = loadState();
const dev = state.environments.Development;
const sim = state.environments.Simulation;

const flags = await fetch(`${process.env.FLAGSMITH_URL ?? 'http://localhost:8000'}/api/v1/flags/`, {
  headers: { 'X-Environment-Key': dev.environmentKey },
}).then((r) => r.json());
const scenario = JSON.parse(flags.find((f) => f.feature.name === 'repair_scenario').feature_state_value);

const [quoteState] = results(await api('GET', `/environments/${sim.environmentKey}/featurestates/?feature=${state.quoteFeatureId}`))
  .filter((s) => !s.feature_segment && !s.identity);
const variantShare = quoteState.multivariate_feature_state_values[0]?.percentage_allocation ?? 50;

const base = `/environments/${sim.environmentKey}/experiments/${sim.experimentId}`;
const experiment = await api('GET', `${base}/`);
const attached = results(await api('GET', `${base}/metrics/`));
const { payload, as_of } = (await api('GET', `${base}/results/`)).results;

const exposures = {};
for (const p of payload.exposures_timeseries.points) {
  for (const [v, n] of Object.entries(p.new_identities)) exposures[v] = (exposures[v] ?? 0) + n;
}
const metrics = Object.fromEntries(
  payload.metrics.map((m) => {
    const name = attached.find((a) => a.metric === m.metric_id).metric_name;
    const rate = (v) => v.sum / v.n;
    return [name, {
      control: rate(m.variants.control),
      comparison: rate(m.variants.comparison),
      inference: m.inference.comparison,
    }];
  }),
);

const data = {
  fetchedAt: new Date().toISOString(),
  resultsAsOf: as_of,
  scenario,
  flag: { name: 'repair_quote', control: 'price_only', variant: 'comparison', split: [100 - variantShare, variantShare] },
  experiment: { name: experiment.name, hypothesis: experiment.hypothesis, environment: 'Simulation' },
  exposures,
  srm: payload.srm_p_value,
  metrics,
  repo: 'github.com/rokadepiyush49-rgb/Repairwise-Flagsmith',
};
writeFileSync(resolve(ROOT, 'video/data.js'), `window.DATA = ${JSON.stringify(data, null, 2)};\n`);
console.log(`✓ video/data.js  exposures ${JSON.stringify(exposures)}, repair ${(100 * metrics.repair_chosen.control).toFixed(1)}% → ${(100 * metrics.repair_chosen.comparison).toFixed(1)}%, lift ${(100 * metrics.repair_chosen.inference.lift).toFixed(1)}%, win ${(100 * metrics.repair_chosen.inference.chance_to_win).toFixed(1)}%, srm ${data.srm?.toFixed(3)}`);
