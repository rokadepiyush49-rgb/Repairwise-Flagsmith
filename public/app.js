// RepairWise: the role-play a participant goes through.
//
// Nothing shown here is written in this file. Prices, warranties, e-waste
// figures and every line of copy come from the `repair_scenario` flag, and
// which quote layout a person sees comes from the `repair_quote` experiment
// flag. If Flagsmith has no data, the page says so instead of guessing.
//
// ?preview=price_only or ?preview=comparison shows that layout for demos and
// design checks: no identity, no events, nothing stored.
import flagsmith from '/vendor/flagsmith.mjs';

const QUOTE_FLAG = 'repair_quote';
const SCENARIO_FLAG = 'repair_scenario';
// Event names are the contract with the metrics created in Flagsmith.
const EVENTS = { repair: 'repair_chosen', replace: 'replace_chosen', later: 'quote_abandoned' };
const STORE_KEY = 'repairwise:v1';

const app = document.getElementById('app');
const params = new URLSearchParams(location.search);

// ---------- per-browser participant state ----------
const store = {
  read() {
    try {
      return JSON.parse(localStorage.getItem(STORE_KEY)) || {};
    } catch {
      return {};
    }
  },
  write(value) {
    try {
      localStorage.setItem(STORE_KEY, JSON.stringify(value));
    } catch {
      /* private mode: state lasts for this page only */
    }
  },
};

const LAYOUT_NAMES = ['price_only', 'comparison'];
const PREVIEW = LAYOUT_NAMES.includes(params.get('preview')) ? params.get('preview') : null;

if (!PREVIEW && params.has('reset')) {
  store.write({});
  history.replaceState(null, '', location.pathname);
}

// In preview, work on a throwaway copy so the real participant is untouched.
const state = PREVIEW ? {} : store.read();
if (!PREVIEW) {
  state.participant ||= newParticipantId();
  store.write(state);
}

function newParticipantId() {
  const bytes = crypto.getRandomValues(new Uint8Array(12));
  return 'rw_' + Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

function remember(patch) {
  Object.assign(state, patch);
  if (!PREVIEW) store.write(state);
}

// ---------- tiny DOM helper ----------
function h(tag, props = {}, ...children) {
  const el = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (value == null || value === false) continue;
    if (key === 'class') el.className = value;
    else if (key.startsWith('on')) el.addEventListener(key.slice(2), value);
    else el.setAttribute(key, value === true ? '' : value);
  }
  for (const child of children.flat(Infinity)) {
    if (child == null || child === false) continue;
    el.append(child instanceof Node ? child : String(child));
  }
  return el;
}

const template = (id) => document.getElementById(id).content.cloneNode(true);

// Every screen: a hero band, an optional body, and an optional action dock.
function page({ badge, hero = [], body = [], dock = null, pinDock = false }) {
  const label = PREVIEW ? 'Preview' : badge;
  return h('div', { class: 'page' },
    h('header', { class: 'hero' },
      h('div', { class: 'brand-row' },
        template('brand'),
        label && h('span', { class: PREVIEW ? 'pill-badge preview' : 'pill-badge' }, label),
      ),
      hero,
    ),
    body.length > 0 && h('section', { class: 'body' }, body),
    dock && h('div', { class: pinDock ? 'dock sticky' : 'dock' }, dock),
  );
}

function show(screen) {
  app.replaceChildren(screen);
  screen.querySelector('h1, h2')?.focus?.();
  window.scrollTo({ top: 0 });
}

// ---------- scenario from Flagsmith ----------
const REQUIRED = [
  'locale', 'currency', 'title', 'story', 'disclosure', 'shop', 'device', 'damage',
  'repair.label', 'repair.price', 'repair.warranty_months', 'repair.ready',
  'replace.label', 'replace.price', 'replace.warranty_months', 'replace.ready',
  'impact.ewaste_avoided_g', 'impact.co2e_avoided_kg', 'impact.note',
  'copy.badge', 'copy.disclosure_heading', 'copy.start', 'copy.quote_heading',
  'copy.compare_rows.cost', 'copy.compare_rows.warranty', 'copy.compare_rows.ready', 'copy.compare_rows.ewaste',
  'copy.saves', 'copy.co2e', 'copy.choose_prompt', 'copy.choose_repair', 'copy.choose_replace', 'copy.not_now',
  'copy.thanks_title', 'copy.thanks_body', 'copy.later_title', 'copy.later_body',
  'copy.your_choice', 'copy.you_saw', 'copy.variant_names.control', 'copy.variant_names.comparison',
  'copy.choice_names.repair', 'copy.choice_names.replace', 'copy.choice_names.later',
  'copy.participant', 'copy.share', 'copy.copied',
];

const pick = (obj, path) => path.split('.').reduce((o, k) => (o == null ? o : o[k]), obj);

class ConfigError extends Error {}

function readScenario() {
  if (!flagsmith.hasFeature(SCENARIO_FLAG)) {
    throw new ConfigError(`The "${SCENARIO_FLAG}" flag is missing or disabled in Flagsmith.`);
  }
  let scenario;
  try {
    scenario = JSON.parse(flagsmith.getValue(SCENARIO_FLAG));
  } catch {
    throw new ConfigError(`The "${SCENARIO_FLAG}" flag value is not valid JSON.`);
  }
  const missing = REQUIRED.filter((path) => pick(scenario, path) == null || pick(scenario, path) === '');
  if (missing.length) {
    throw new ConfigError(`The "${SCENARIO_FLAG}" flag is missing: ${missing.join(', ')}`);
  }
  return scenario;
}

function formatters(s) {
  const unit = (unit) =>
    new Intl.NumberFormat(s.locale, { style: 'unit', unit, unitDisplay: unit === 'month' ? 'long' : 'short' });
  return {
    money: new Intl.NumberFormat(s.locale, { style: 'currency', currency: s.currency, maximumFractionDigits: 0 }).format,
    months: unit('month').format,
    grams: unit('gram').format,
    kg: unit('kilogram').format,
  };
}

// ---------- screens ----------
function renderIntro(s) {
  show(
    page({
      badge: s.copy.badge,
      hero: [
        h('h1', { class: 'display', tabindex: '-1' }, s.title),
        h('p', { class: 'kicker' }, s.device),
        h('div', { class: 'tile art-tile' }, template('phone-art')),
      ],
      body: [
        h('div', { class: 'card story' }, h('p', {}, s.story)),
        h('aside', { class: 'card disclosure', role: 'note' },
          h('span', { class: 'icon', 'aria-hidden': 'true' }, 'i'),
          h('div', {}, h('strong', {}, s.copy.disclosure_heading), h('p', {}, s.disclosure)),
        ),
      ],
      dock: h('button', { class: 'btn primary', type: 'button', onclick: () => renderQuote(s) }, s.copy.start),
      pinDock: true,
    }),
  );
}

// Control: the repair price and nothing else.
function priceOnly(s, f) {
  return {
    hero: [
      h('div', { class: 'tiles' },
        h('div', { class: 'tile' },
          h('div', { class: 'tile-label' }, s.repair.label),
          h('div', { class: 'tile-price' }, f.money(s.repair.price)),
        ),
      ),
    ],
    body: [],
  };
}

// Variant: repair next to replace, with warranty, timing and e-waste.
function comparison(s, f) {
  const rows = s.copy.compare_rows;
  const savings = s.replace.price - s.repair.price;
  const row = (label, repair, replace) =>
    h('tr', {}, h('th', { scope: 'row' }, label), h('td', { class: 'repair' }, repair), h('td', {}, replace));
  return {
    hero: [
      h('div', { class: 'tiles two' },
        h('div', { class: 'tile' },
          h('div', { class: 'tile-label' }, s.repair.label),
          h('div', { class: 'tile-price' }, f.money(s.repair.price)),
        ),
        h('div', { class: 'tile muted' },
          h('div', { class: 'tile-label' }, s.replace.label),
          h('div', { class: 'tile-price' }, f.money(s.replace.price)),
        ),
      ),
      savings > 0 && h('span', { class: 'saves' }, `${s.copy.saves} ${f.money(savings)}`),
    ],
    body: [
      h('div', { class: 'card compare' },
        h('table', {},
          h('thead', {},
            h('tr', {},
              h('td', {}),
              h('th', { scope: 'col', class: 'repair' }, s.repair.label),
              h('th', { scope: 'col' }, s.replace.label),
            ),
          ),
          h('tbody', {},
            row(rows.warranty, f.months(s.repair.warranty_months), f.months(s.replace.warranty_months)),
            row(rows.ready, s.repair.ready, s.replace.ready),
            row(
              rows.ewaste,
              [h('span', { class: 'eco' }, f.grams(s.impact.ewaste_avoided_g)), h('span', { class: 'sub' }, `${f.kg(s.impact.co2e_avoided_kg)} ${s.copy.co2e}`)],
              f.grams(0),
            ),
          ),
        ),
        h('p', { class: 'note' }, s.impact.note),
      ),
    ],
  };
}

const LAYOUTS = { price_only: priceOnly, comparison };

let quoteOnScreen = false;

function renderQuote(s) {
  let layoutName;
  if (PREVIEW) {
    layoutName = PREVIEW;
    remember({ variant: PREVIEW === 'price_only' ? 'control' : PREVIEW });
  } else {
    // Reading the flag here, at the moment the quote is shown, records the
    // $flag_exposure event for this participant.
    const flag = flagsmith.getExperimentFlag(QUOTE_FLAG);
    if (!flag) return renderError(new ConfigError(`The "${QUOTE_FLAG}" flag is missing in Flagsmith.`));
    layoutName = flag.value;
    remember({ variant: flag.variant || 'control' });
    flagsmith.flushEvents(); // send the exposure now, not in 2 seconds
    quoteOnScreen = true;
  }
  const layout = LAYOUTS[layoutName];
  if (!layout) return renderError(new ConfigError(`"${QUOTE_FLAG}" has an unknown value: ${layoutName}`));

  const { hero, body } = layout(s, formatters(s));
  const buttons = [
    h('button', { class: 'btn primary', type: 'button', onclick: () => choose(s, 'repair', dock) }, s.copy.choose_repair),
    h('button', { class: 'btn secondary', type: 'button', onclick: () => choose(s, 'replace', dock) }, s.copy.choose_replace),
    h('button', { class: 'btn text', type: 'button', onclick: () => choose(s, 'later', dock) }, s.copy.not_now),
  ];
  const dock = h('div', { class: 'dock-inner' }, h('p', { class: 'dock-prompt' }, s.copy.choose_prompt), buttons);

  show(
    page({
      badge: s.copy.badge,
      hero: [
        h('h2', { class: 'place', tabindex: '-1' }, s.shop),
        h('p', { class: 'place-sub' }, `${s.device} · ${s.damage}`),
        h('p', { class: 'kicker' }, s.copy.quote_heading),
        hero,
      ],
      body,
      dock,
    }),
  );
}

async function choose(s, outcome, dock) {
  dock.querySelectorAll('button').forEach((b) => (b.disabled = true));
  quoteOnScreen = false;
  remember({ outcome });
  if (!PREVIEW) {
    flagsmith.trackEvent(EVENTS[outcome], { metadata: { variant: state.variant, via: 'button' } });
    // Wait for Flagsmith to receive it, but never leave the person stuck.
    await Promise.race([flagsmith.flushEvents(), new Promise((r) => setTimeout(r, 3000))]);
  }
  renderDone(s);
}

function renderDone(s) {
  const later = state.outcome === 'later';
  const shareButton = h('button', { class: 'btn secondary', type: 'button', onclick: () => share(s, shareButton) }, s.copy.share);
  const mark = h('div', { class: 'done-mark', 'aria-hidden': 'true' });
  // Static icon markup (createElement would put SVG in the HTML namespace).
  mark.innerHTML =
    '<svg viewBox="0 0 24 24" width="30" height="30"><path d="M5 12.5 10 17 19 7" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  show(
    page({
      badge: s.copy.badge,
      hero: [
        mark,
        h('h2', { class: 'title', tabindex: '-1' }, later ? s.copy.later_title : s.copy.thanks_title),
        h('p', { class: 'hero-copy' }, later ? s.copy.later_body : s.copy.thanks_body),
      ],
      body: [
        h('dl', { class: 'card summary' },
          h('div', {}, h('dt', {}, s.copy.your_choice), h('dd', {}, s.copy.choice_names[state.outcome])),
          state.variant && h('div', {}, h('dt', {}, s.copy.you_saw), h('dd', {}, s.copy.variant_names[state.variant] ?? state.variant)),
          state.participant && h('div', {}, h('dt', {}, s.copy.participant), h('dd', {}, h('code', {}, state.participant))),
        ),
        shareButton,
      ],
    }),
  );
}

async function share(s, button) {
  const url = `${location.origin}/`;
  if (navigator.share) {
    try {
      await navigator.share({ url, title: document.title });
    } catch {
      /* dismissed */
    }
    return;
  }
  try {
    await navigator.clipboard.writeText(url);
    button.textContent = s.copy.copied;
  } catch {
    button.textContent = url;
  }
}

function renderError(err) {
  const isConfig = err instanceof ConfigError;
  show(
    page({
      hero: [
        h('h2', { class: 'title', tabindex: '-1' }, isConfig ? 'The scenario isn’t set up in Flagsmith' : 'Couldn’t reach Flagsmith'),
        h('p', { class: 'hero-copy' }, isConfig
          ? 'RepairWise reads everything it shows from Flagsmith, so it won’t make anything up. Run `npm run setup`, or fix the flag in the Flagsmith dashboard.'
          : 'Check that Flagsmith is running and that the RepairWise server can reach it.'),
      ],
      body: [h('div', { class: 'card error' }, h('pre', {}, err.message))],
      dock: h('button', { class: 'btn primary', type: 'button', onclick: () => location.reload() }, 'Try again'),
    }),
  );
}

// Closing the tab or navigating away with the quote still open counts as
// abandoning it (the guardrail). keepalive lets that last request finish.
addEventListener('pagehide', () => {
  if (PREVIEW || !quoteOnScreen || state.outcome) return;
  flagsmith.trackEvent(EVENTS.later, { metadata: { variant: state.variant, via: 'left_page' } });
  flagsmith.flushEvents();
});

// ---------- start ----------
async function start() {
  try {
    const response = await fetch('/app-config.json', { cache: 'no-store' });
    if (!response.ok) throw new Error(`/app-config.json returned ${response.status}`);
    const { environmentID } = await response.json();

    await flagsmith.init({
      environmentID,
      api: new URL('/api/v1/', location.origin).href,
      cacheFlags: false,
      // Preview reads the scenario only: no identity, no events.
      ...(PREVIEW
        ? {}
        : {
            identity: state.participant,
            enableEvents: true,
            eventProcessorConfig: {
              eventsApiUrl: new URL('/api/', location.origin).href,
              flushInterval: 2000,
            },
            fetch: (url, options = {}) => fetch(url, options.method === 'POST' ? { ...options, keepalive: true } : options),
          }),
    });

    const scenario = readScenario();
    if (!PREVIEW && state.outcome) renderDone(scenario);
    else renderIntro(scenario);
  } catch (err) {
    console.error(err);
    renderError(err);
  }
}

start();
