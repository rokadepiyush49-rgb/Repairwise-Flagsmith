# RepairWise

**Your phone screen just cracked. Do you repair it or buy a new phone?**

RepairWise is a small role-play web app that runs one real A/B test with
[Flagsmith Experimentation](https://docs.flagsmith.com/experimentation). It asks
whether showing people a **repair-vs-replace comparison** (cost, warranty, e-waste
avoided), instead of the **repair price on its own**, gets more of them to repair.
Repairing instead of replacing keeps a phone out of landfill, so this is a
circular-economy question.

Built for the WeMakeDevs × Flagsmith hackathon, **Track 01: Test Something Real**.

**Demo video (37 s):** [`video/out/repairwise-launch.mp4`](video/out/repairwise-launch.mp4)

---

## The experiment

| | |
| --- | --- |
| **Hypothesis** | Showing a repair-vs-replace comparison (cost, warranty, e-waste avoided) instead of the repair price alone will increase the share of people who choose to repair their cracked screen, without increasing the share who abandon the quote. |
| **Flag** | `repair_quote` (multivariate): `price_only` is control, `comparison` is the variant |
| **Primary metric** | `repair_chosen`, occurrence, expected to **increase** |
| **Guardrail** | `quote_abandoned`, occurrence, **should not increase** |
| **Also tracked** | `replace_chosen`, occurrence (informational) |
| **Who's in it** | 100% of people who open the quote, split 50/50 by Flagsmith |
| **Exposure** | Recorded when the quote appears on screen, not when the page loads |

**What each group sees**

- **Control (`price_only`)**: the shop quotes the screen repair price, nothing else.
- **Variant (`comparison`)**: the same repair price side by side with buying a new
  phone: cost, warranty, how soon it's ready, and the e-waste and CO₂e avoided by
  repairing.

Both groups get the same three buttons: **Book the repair**, **Buy a new phone
instead**, or **Not now**. Clicking "Not now", or closing the page while the quote is
open, counts as abandoning the quote.

### Role-play disclosure

This is a role-play. The first screen says so before anything else happens:
nobody's phone is actually broken, nothing is booked or charged, and the only thing
recorded is the button a person picks, under a random ID. No names, emails or other
personal data are collected.

---

## How Flagsmith is used

Flagsmith runs the whole experiment, not just one toggle:

1. **A multivariate flag decides what each person sees.** Every browser gets a random
   anonymous ID (for example `rw_666d…`) and is identified to Flagsmith. Flagsmith
   assigns it to `price_only` or `comparison`, and the same person always gets the
   same version.
2. **Remote config holds all the data and copy.** Prices, warranty lengths, e-waste
   figures and every line of text live in the `repair_scenario` flag as JSON. The app
   contains no numbers or copy of its own. Change a price in the Flagsmith dashboard
   and the app shows it on the next load. If the flag is missing, the app shows an
   error instead of guessing.
3. **An experiment with metrics** is created through the Flagsmith Admin API by
   [`scripts/experiment.mjs`](scripts/experiment.mjs). It sets up the primary metric,
   the guardrail, the 50/50 rollout, and then starts the experiment.
4. **The SDK sends events.** The app uses the Flagsmith JavaScript SDK with
   `enableEvents: true`:
   - `flagsmith.getExperimentFlag('repair_quote')` when the quote appears, which
     records the `$flag_exposure` event
   - `flagsmith.trackEvent('repair_chosen' | 'replace_chosen' | 'quote_abandoned')`
     when the person chooses
   - closing the page sends `quote_abandoned` using `fetch` with `keepalive`, so the
     event still arrives as the tab closes
5. **Self-hosted.** Flagsmith runs locally with Docker. SDK events are stored in
   Flagsmith's own Postgres (the "Flagsmith database" warehouse).
6. **Flagsmith computes the results:** conversion rates, lift, a 95% interval, the
   chance the variant beats control, and a sample-ratio check. You can read them on
   the Experiments page in the dashboard, or in the terminal with `npm run results`.
7. **Real and simulated traffic never mix.** Real people use the `Development`
   environment. Scripted traffic gets its own `Simulation` environment, with its own
   copy of the experiment.

```mermaid
flowchart LR
  P[Participant's browser] -->|page, identify, flags, events| S[server.mjs]
  S -->|"/api/v1/flags, identities, events only"| F[(Self-hosted Flagsmith)]
  F --> W[(Postgres: SDK events)]
  W --> R[Experiment results]
  Sim[scripts/simulate.mjs] -->|same JS SDK| F
```

The server forwards only Flagsmith's SDK endpoints, so participants need just one
URL and the Flagsmith admin API is never exposed through the app.

---

## Run it yourself

You need **[Docker Desktop](https://www.docker.com/products/docker-desktop/)**,
**[Node.js 20+](https://nodejs.org/)** and **git**.

### 1. Get the code

```bash
git clone https://github.com/rokadepiyush49-rgb/Repairwise-Flagsmith.git
```

```bash
cd Repairwise-Flagsmith
```

```bash
npm install
```

### 2. Start Flagsmith

```bash
npm run flagsmith:up
```

This starts Flagsmith, its task processor and Postgres in Docker. The first start
takes a minute or two. When it's ready, http://localhost:8000 shows the Flagsmith
sign-in page.

### 3. Create your Flagsmith login

1. Open http://localhost:8000 and **sign up**. The setup script creates the RepairWise
   organisation under this account.
2. Copy `flagsmith/.admin.env.example` to `flagsmith/.admin.env` and put that email
   and password in it. The setup scripts use it to talk to the Flagsmith Admin API.
   This file is git-ignored.

### 4. Set up the project and experiment

```bash
npm run setup
```

This creates the organisation, project, `Development` environment, SDK keys and
event warehouse, then the flags, metrics and experiment, and starts it. It writes
the SDK keys to `.env` (git-ignored). It's safe to run again: it only creates what's
missing.

### 5. Start the app

```bash
npm start
```

Open http://localhost:3000 and go through the role-play. To take part again as a new
person, open http://localhost:3000/?reset.

To look at either version without taking part, for a demo or a design check, open
http://localhost:3000/?preview=price_only or http://localhost:3000/?preview=comparison.
Preview reads the scenario from Flagsmith but sends no identity and no events, so it
never touches the experiment's data.

### 6. See the results

```bash
npm run results
```

Or open the experiment in the Flagsmith dashboard: **Experiments →
RepairWise: repair-vs-replace quote**. Flagsmith needs **50 people and 5 conversions
in each group** before it shows lift and chance to win. Until then it says
"collecting data". It recalculates at most every 5 minutes.

---

## Simulated traffic (optional)

The hackathon allows simulated users. RepairWise keeps them in their own
environment so they never mix with real participants:

```bash
npm run setup:simulation
```

```bash
npm run simulate
```

```bash
npm run results -- --environment Simulation
```

Each simulated visitor goes through the same steps as a real person, with the same
JavaScript SDK: identify, read `repair_scenario`, `getExperimentFlag` (exposure),
then `trackEvent` with their choice. **Flagsmith assigns the variant and computes
the results.** The simulator only decides which button a visitor presses, using a
small choice model that reacts to what the quote shows and to the prices in
Flagsmith. Its assumptions are written out in
[`simulator/model.json`](simulator/model.json). The simulator refuses to run against
the environment real people use.

> Simulated results show the experiment works end to end and how to read the
> results. They reflect the model's assumptions, not real human behaviour.

### Simulated run: what Flagsmith reported

600 scripted visitors (`npm run simulate -- --seed 2026`) plus a 20-visitor trial.
563 reached the quote and were exposed: 257 control, 306 comparison. Numbers are
Flagsmith's own, from `npm run results -- --environment Simulation`:

| Metric | Control (price only) | Comparison | Flagsmith says |
| --- | --- | --- | --- |
| `repair_chosen` (primary) | 55.3% (142/257) | **65.4%** (200/306) | **+18.3% lift**, 95% interval +2.1% to +34.5%, **98.6% chance** the comparison is higher |
| `quote_abandoned` (guardrail) | 27.6% (71/257) | 27.8% (85/306) | +0.5%, 95% interval −26.4% to +27.5% |
| `replace_chosen` | 17.1% (44/257) | 6.9% (21/306) | −59.9%, 95% interval −79.7% to −40.1% |

Traffic split check (sample ratio mismatch): p = 0.039. Flagsmith only warns below
0.001, so the 257 / 306 split is ordinary random variation, not a broken
assignment.

**How to read it**

- **Primary metric:** in this run the comparison moved people from "buy a new phone"
  to "repair", and Flagsmith is 98.6% sure the repair rate is higher.
- **Guardrail:** abandonment stayed flat (27.6% vs 27.8%), so there's no sign the
  bigger quote scared people off. The interval is still wide, so a moderate rise
  can't be ruled out yet.
- **Why it came out this way:** most of the effect comes from one assumption in the
  model. People who aren't shown a new phone's price underestimate it
  (`control_replace_price_awareness: 0.5`). The simulation proves the pipeline works,
  not that people behave this way. Real participants in the `Development` experiment
  answer that.

---

## Change the scenario

Everything the app shows is in the **`repair_scenario`** flag:

- **In the dashboard:** Flagsmith → Development → Features → `repair_scenario`, edit
  the JSON, then save. Reload the app to see the change.
- **From the repo:** edit [`flagsmith/seed/repair_scenario.json`](flagsmith/seed/repair_scenario.json),
  then run `node scripts/experiment.mjs --reseed`.

Changing the quote while the experiment is running changes what new people see, so
make edits before you start collecting data, or start a new experiment.

## Let other people take part

The server listens on `127.0.0.1:3000`, so only your computer can open it. To share
it, put it behind a public URL, for example with
[Cloudflare Tunnel](https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/do-more-with-tunnels/trycloudflare/):

```bash
cloudflared tunnel --url http://localhost:3000
```

Only the role-play page and Flagsmith's SDK endpoints are reachable through it.

---

## The demo video

[`video/out/repairwise-launch.mp4`](video/out/repairwise-launch.mp4) is a 37-second launch
film: 1080p at 30 fps, with an ElevenLabs voice-over. It's built from the project itself:

- **Real screens:** [`video/capture-screens.mjs`](video/capture-screens.mjs) captures the app at
  iPhone resolution in headless Chrome, using `?preview=` so no events reach the experiment.
- **Real numbers:** [`video/fetch-data.mjs`](video/fetch-data.mjs) reads the scenario, the flag
  split and the experiment results from Flagsmith into `video/data.js`. Nothing in the film
  is typed by hand, and the results are labelled as simulated.
- **Motion:** [`video/film.html`](video/film.html) is one timeline. [`video/render.mjs`](video/render.mjs)
  steps it frame by frame into ffmpeg, then mixes the voice-over with sound effects it
  synthesises itself. No music or third-party footage is used.

To rebuild it (the app must be running with `npm start`, and Chrome and ffmpeg must be
installed):

```bash
npm run video
```

## Project structure

```
server.mjs                     web server + Flagsmith SDK proxy (SDK endpoints only)
public/                        the role-play (index.html, app.js, styles.css)
scripts/bootstrap.mjs          org, project, environment, keys, warehouse → .env
scripts/experiment.mjs         flags, scenario config, metrics, experiment
scripts/simulate.mjs           scripted participants (Simulation environment only)
scripts/results.mjs            prints Flagsmith's results
simulator/model.json           the simulator's behaviour assumptions
flagsmith/docker-compose.yml   self-hosted Flagsmith with experimentation enabled
flagsmith/seed/                first value of the repair_scenario flag
```

## Known limits

- **One browser is one participant.** Clearing site data or switching device makes a
  new participant.
- **Leaving the page on a phone.** On mobile, switching apps doesn't always fire the
  "page closed" signal, so some abandonments are missed. They should be missed about
  equally in both groups, so the comparison holds, but the abandonment rate itself
  reads a little low.
- **Test participants.** While building, a few test participants (`rw_…`) went
  through the `Development` experiment. They are a handful against the 50-per-group
  minimum.
