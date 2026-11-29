// RepairWise launch film. A deterministic timeline: window.seek(t) puts every
// element where it belongs at time t (seconds), so render.mjs can capture any
// frame in any order. All numbers and copy come from window.DATA (Flagsmith),
// and scene start times from window.TIMING (aligned to the voice-over).
(() => {
  const D = window.DATA;
  const S = D.scenario;
  const T = window.TIMING;
  const ORDER = ['hook', 'question', 'brand', 'reveal', 'flag', 'versions', 'events', 'results', 'end'];

  // ---------- helpers ----------
  const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
  const outExpo = (x) => (x >= 1 ? 1 : 1 - Math.pow(2, -10 * x)); // ≈ cubic-bezier(.16,1,.3,1)
  const inOut = (x) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);
  const back = (x) => {
    const c1 = 1.70158;
    const c3 = c1 + 1;
    return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2);
  };
  const prog = (t, start, dur, ease = outExpo) => ease(clamp((t - start) / dur));
  const lerp = (a, b, p) => a + (b - a) * p;
  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
  const scene = Object.fromEntries(ORDER.map((id) => [id, document.getElementById(id)]));

  function blurIn(el, t, start, dur = 0.55, dy = 30) {
    const p = prog(t, start, dur);
    el.style.opacity = p;
    el.style.filter = p >= 1 ? 'none' : `blur(${(1 - p) * 16}px)`;
    el.style.transform = `translateY(${(1 - p) * dy}px)`;
    return p;
  }
  function popIn(el, t, start, dur = 0.45) {
    const p = clamp((t - start) / dur);
    el.style.opacity = clamp(p * 3);
    el.style.transform = `scale(${lerp(0.6, 1, back(p))})`;
    return p;
  }

  // ---------- data → text ----------
  const money = new Intl.NumberFormat(S.locale, { style: 'currency', currency: S.currency, maximumFractionDigits: 0 }).format;
  const unit = (u, display = 'short') => new Intl.NumberFormat(S.locale, { style: 'unit', unit: u, unitDisplay: display }).format;
  const pct = (x, digits = 1) => `${(100 * x).toFixed(digits)}%`;
  const total = Object.values(D.exposures).reduce((a, b) => a + b, 0);
  const repair = D.metrics.repair_chosen;
  const abandon = D.metrics.quote_abandoned;
  const values = {
    replacePrice: money(S.replace.price),
    replaceLabel: S.replace.label,
    repairPrice: money(S.repair.price),
    repairLabel: S.repair.label,
    replaceWarranty: `${S.copy.compare_rows.warranty}: ${unit('month', 'long')(S.replace.warranty_months)}`,
    ewaste: unit('gram')(S.impact.ewaste_avoided_g),
    ewasteLabel: S.copy.compare_rows.ewaste,
    replaceReady: S.replace.ready,
    repairReady: S.repair.ready,
    flagName: D.flag.name,
    controlValue: D.flag.control,
    variantValue: D.flag.variant,
    splitA: `${D.flag.split[0]}%`,
    splitB: `${D.flag.split[1]}%`,
    simLabel: `Simulated participants · n = ${total}`,
  };
  for (const el of $$('[data-k]')) el.textContent = values[el.dataset.k];
  $('#guardVals').textContent = `${pct(abandon.control)}  →  ${pct(abandon.comparison)}`;
  $('#url').textContent = D.repo;

  // ---------- scene windows ----------
  const starts = ORDER.map((id) => T.scenes[id]);
  const windowOf = (i) => [starts[i], i < ORDER.length - 1 ? starts[i + 1] : T.end];

  // ---------- pointer ----------
  const pointer = $('#pointer');
  const ripple = $('#ripple');
  function showPointer(x, y, pressed = 0) {
    pointer.style.display = 'block';
    pointer.style.transform = `translate(${x - 11}px, ${y - 7}px) scale(${1 - 0.12 * pressed})`;
  }
  function showRipple(x, y, p) {
    if (p <= 0 || p >= 1) return;
    ripple.style.display = 'block';
    ripple.style.left = `${x}px`;
    ripple.style.top = `${y}px`;
    ripple.style.opacity = 1 - p;
    ripple.style.transform = `scale(${lerp(0.3, 1.6, outExpo(p))})`;
  }
  const centerOf = (el) => {
    const r = el.getBoundingClientRect();
    return [r.left + r.width / 2, r.top + r.height / 2];
  };

  // ---------- glow per section ----------
  const glow = $('#glow');
  const [g1, g2] = $$('i', glow);
  const GLOW = {
    hook: ['#6b3cff', '#ff6a2b'],
    question: ['#ff6a2b', '#ff3d8b'],
    brand: ['#ffc83d', '#8b5cf6'],
    reveal: ['#ffc83d', '#3b2bd8'],
    flag: ['#ffc83d', '#3b2bd8'],
    versions: ['#ffc83d', '#3b2bd8'],
    events: ['#ffc83d', '#3b2bd8'],
    results: ['#2fd28a', '#ffc83d'],
    end: ['#7b4be8', '#8b5cf6'],
  };
  function setGlow(id, lt, strength = 1) {
    const [a, b] = GLOW[id];
    const p = prog(lt, 0, 0.9, inOut);
    g1.style.background = a;
    g2.style.background = b;
    g1.style.opacity = g2.style.opacity = 0.55 * strength * p;
    g1.style.bottom = g2.style.bottom = `${lerp(-760, -600, p)}px`;
  }

  // ---------- scenes ----------
  const hookTags = $$('.tag', scene.hook).map((el) => {
    const [x, y, depth] = el.dataset.pos.split(',').map(Number);
    return { el, x, y, depth };
  });
  const crackPaths = $$('.cracks path', scene.hook).map((p) => {
    const len = p.getTotalLength();
    p.style.strokeDasharray = len;
    return { p, len };
  });
  const hookWords = $$('.headline .w', scene.hook);

  // Reveal: the ring sits on the disclosure card (measured from the 390×844 screenshot).
  const revealPhone = $('#revealPhone');
  const ring = $('#discloseRing');
  const SCREEN_INSET = 14;
  function placeRing() {
    const img = $('img', revealPhone);
    const w = img.clientWidth;
    const h = img.clientHeight;
    Object.assign(ring.style, {
      left: `${SCREEN_INSET + 0.03 * w}px`,
      top: `${SCREEN_INSET + 0.715 * h}px`,
      width: `${0.94 * w}px`,
      height: `${0.185 * h}px`,
    });
  }

  // Flag: a stream of participants splitting into the two variant rows.
  const stream = $('#stream');
  const DOTS = 44;
  const hash = (n) => {
    const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
    return x - Math.floor(x);
  };
  const dots = Array.from({ length: DOTS }, (_, i) => {
    const el = document.createElement('i');
    const lane = i % 2; // alternate: an even 50/50 split
    el.style.background = lane ? 'var(--sun)' : '#9d95bb';
    stream.append(el);
    return { el, lane, spawn: 0.35 + i * 0.075, jitter: hash(i) };
  });

  // Events: anchor on the "Book the repair" button inside the scrolled quote.
  const eventPhone = $('#eventPhone');
  const eventQuote = $('#eventQuote');
  const eventDone = $('#eventDone');
  const anchor = document.createElement('div');
  anchor.style.cssText = 'position:absolute;width:2px;height:2px;left:50%;';
  $('.screen', eventPhone).append(anchor);
  const BUTTON_Y = 0.781; // "Book the repair" centre, as a share of the quote screenshot's height

  const UPDATE = {
    hook(lt, d) {
      const clear = prog(lt, d - 0.35, 0.35, inOut);
      hookTags.forEach(({ el, x, y, depth }, i) => {
        const p = prog(lt, 0.05 + i * 0.09, 0.6);
        const drift = lt * 18 * depth;
        el.style.opacity = p * (1 - clear) * (0.35 + 0.65 * depth);
        el.style.filter = `blur(${(1 - depth) * 6 + (1 - p) * 10}px)`;
        el.style.transform = `translate(-50%, -50%) translate(${x + Math.sin(i + lt) * 14 + (i % 2 ? drift : -drift)}px, ${y + (1 - p) * 40 - drift * 0.4}px) scale(${0.85 + depth * 0.2})`;
      });
      blurIn(hookWords[0], lt, 0.1, 0.45);
      blurIn(hookWords[1], lt, 0.4, 0.45);
      const hit = blurIn(hookWords[2], lt, 0.75, 0.3, 0);
      const shake = lt > 0.8 && lt < 1.15 ? Math.sin(lt * 90) * 10 * (1.15 - lt) * 3 : 0;
      hookWords[2].style.transform = `translateX(${shake}px)`;
      hookWords[0].style.color = `rgb(${lerp(138, 255, prog(lt, 0.85, 0.4))}, ${lerp(130, 255, prog(lt, 0.85, 0.4))}, ${lerp(168, 255, prog(lt, 0.85, 0.4))})`;
      crackPaths.forEach(({ p, len }, i) => {
        p.style.strokeDashoffset = len * (1 - prog(lt, 0.8 + i * 0.05, 0.45));
        p.style.opacity = hit * (1 - clear);
      });
      setGlow('hook', lt - 0.7, 0.8);
    },

    question(lt, d) {
      const [w0, w1] = $$('.w', scene.question);
      blurIn(w0, lt, 0.05, 0.5);
      blurIn(w1, lt, d * 0.5, 0.5);
      setGlow('question', lt, 1.1);
    },

    brand(lt, d) {
      const mark = $('.mark', scene.brand);
      const p = prog(lt, 0.05, 0.8);
      mark.style.opacity = clamp(p * 2);
      mark.style.transform = `scale(${lerp(0.35, 1, p)}) rotate(${lerp(-14, 0, p)}deg)`;
      blurIn($('.wordmark', scene.brand), lt, 0.3, 0.6);
      const [h0, h1] = $$('.hypo .w', scene.brand);
      blurIn(h0, lt, d * 0.36, 0.5);
      blurIn(h1, lt, d * 0.66, 0.5);
      blurIn($('.eyebrow', scene.brand), lt, d * 0.78, 0.5, 10);
    },

    reveal(lt, d) {
      const [w0, w1] = $$('.copy .w', scene.reveal);
      blurIn(w0, lt, 0.1, 0.5);
      blurIn(w1, lt, d * 0.4, 0.5);
      blurIn($('.eyebrow', scene.reveal), lt, 0, 0.4, 10);
      const tilt = prog(lt, 0, 1.4, inOut);
      revealPhone.style.transform = `translateY(${lerp(160, 0, tilt)}px) rotateY(${lerp(-32, -12, tilt) + lt * 1.2}deg) rotateX(${lerp(10, 4, tilt)}deg) rotateZ(${lerp(3, 0, tilt)}deg)`;
      revealPhone.style.opacity = clamp(tilt * 2);
      const r = prog(lt, d * 0.42, 0.5);
      ring.style.opacity = r;
      ring.style.transform = `scale(${lerp(1.08, 1, r)})`;
      if (lt > d * 0.3) {
        const [rx, ry] = centerOf(ring);
        const m = prog(lt, d * 0.3, 0.7, inOut);
        showPointer(lerp(1700, rx + 120, m), lerp(1000, ry + 30, m));
      }
      setGlow('reveal', lt);
    },

    flag(lt, d) {
      const [w0, w1] = $$('.copy .w', scene.flag);
      blurIn($('.eyebrow', scene.flag), lt, 0, 0.4, 10);
      blurIn(w0, lt, 0.1, 0.5);
      blurIn(w1, lt, d * 0.66, 0.5);
      const panel = $('.flagpanel', scene.flag);
      const pp = prog(lt, 0.15, 0.7);
      panel.style.opacity = pp;
      panel.style.transform = `translateY(-50%) translateX(${lerp(90, 0, pp)}px) rotateY(${lerp(-10, 0, pp)}deg)`;
      const fill = prog(lt, d * 0.55, 0.9, inOut);
      $('#varA .vbar i').style.width = `${D.flag.split[0] * fill}%`;
      $('#varB .vbar i').style.width = `${D.flag.split[1] * fill}%`;
      $$('.vpct', scene.flag).forEach((el, i) => (el.textContent = `${Math.round(D.flag.split[i] * fill)}%`));
      // participants flow in from the lower left and split by lane
      const rows = [centerOf($('#varA')), centerOf($('#varB'))];
      const panelLeft = panel.getBoundingClientRect().left + 30;
      const junction = [panelLeft - 330, 720];
      dots.forEach(({ el, lane, spawn, jitter }) => {
        const life = 1.6;
        let age = lt - spawn;
        if (age < 0) {
          el.style.opacity = 0;
          return;
        }
        age %= life + 0.5;
        const p = clamp(age / life);
        const start = [-40, 840 + jitter * 160];
        let x;
        let y;
        if (p < 0.55) {
          const q = inOut(p / 0.55);
          x = lerp(start[0], junction[0], q);
          y = lerp(start[1], junction[1], q);
        } else {
          const q = inOut((p - 0.55) / 0.45);
          x = lerp(junction[0], panelLeft, q);
          y = lerp(junction[1], rows[lane][1], q);
        }
        el.style.opacity = p >= 1 ? 0 : clamp(age * 4) * clamp((1 - p) * 6);
        el.style.transform = `translate(${x}px, ${y}px)`;
      });
      setGlow('flag', lt + 1);
    },

    versions(lt, d) {
      const a = prog(lt, 0.05, 0.8);
      const b = prog(lt, d * 0.27, 0.8);
      const sideA = $('#sideA');
      const sideB = $('#sideB');
      sideA.style.opacity = a;
      sideA.style.transform = `translateY(${lerp(140, 0, a)}px) rotateY(${lerp(14, 6, a)}deg)`;
      sideB.style.opacity = b;
      sideB.style.transform = `translateY(${lerp(140, 0, b)}px) rotateY(${lerp(-14, -6, b)}deg) scale(${1 + 0.04 * prog(lt, d * 0.55, 0.8, inOut)})`;
      // A dims while B's details are walked through
      sideA.style.filter = `brightness(${lerp(1, 0.55, prog(lt, d * 0.3, 0.6))})`;
      const img = $('#tallB');
      const screen = img.parentElement;
      const max = img.clientHeight - screen.clientHeight;
      img.style.transform = `translateY(${-max * prog(lt, d * 0.55, d * 0.3, inOut)}px)`;
      $$('.pop', scene.versions).forEach((el, i) => popIn(el, lt, d * [0.62, 0.7, 0.83][i]));
      setGlow('versions', lt + 1);
    },

    events(lt, d) {
      const g = prog(lt, 0, 0.9);
      eventPhone.style.opacity = g;
      eventPhone.style.transform = `translateX(${lerp(-140, 0, g)}px) rotateY(${lerp(22, 8, g) - lt * 0.8}deg) rotateX(3deg)`;
      const screen = eventQuote.parentElement;
      const offset = eventQuote.clientHeight - screen.clientHeight;
      eventQuote.style.transform = `translateY(${-offset}px)`;
      anchor.style.top = `${BUTTON_Y * eventQuote.clientHeight - offset}px`;
      const clickAt = Math.min(1.3, d * 0.36);
      const [bx, by] = centerOf(anchor);
      const m = prog(lt, 0.2, clickAt - 0.25, inOut);
      const pressed = lt > clickAt && lt < clickAt + 0.18 ? 1 : 0;
      if (lt < clickAt + 0.7) showPointer(lerp(1500, bx + 30, m), lerp(1020, by + 6, m), pressed);
      showRipple(bx, by, (lt - clickAt) / 0.6);
      // screens swap instantly, as in the app, with a small settle
      const swapped = lt >= clickAt + 0.3;
      eventDone.style.opacity = swapped ? 1 : 0;
      eventQuote.style.opacity = swapped ? 0 : 1;
      $('.screen', eventPhone).style.transform = swapped ? `scale(${lerp(0.97, 1, prog(lt, clickAt + 0.3, 0.4, back))})` : 'none';
      const evts = $$('.evt', scene.events);
      blurIn($('.eyebrow', scene.events), lt, 0.1, 0.4, 10);
      const times = [0.35, clickAt + 0.05, clickAt + 0.45, clickAt + 0.75];
      evts.forEach((el, i) => {
        const p = prog(lt, times[i], 0.5);
        el.style.opacity = p * (i >= 2 ? 0.75 : 1);
        el.style.transform = `translateX(${lerp(-60, 0, p)}px) scale(${lerp(0.94, 1, p)})`;
      });
      setGlow('events', lt + 1);
    },

    results(lt, d) {
      const panel = $('.results', scene.results);
      const pp = prog(lt, 0, 0.7);
      panel.style.opacity = pp;
      panel.style.transform = `translate(-50%, -50%) translateY(${lerp(120, 0, pp)}px) rotateX(${lerp(12, 0, pp)}deg)`;
      const bars = prog(lt, 0.4, d * 0.3, inOut);
      $('#barA').style.width = `${100 * repair.control * bars}%`;
      $('#barB').style.width = `${100 * repair.comparison * bars}%`;
      $('#valA').textContent = pct(repair.control * bars);
      $('#valB').textContent = pct(repair.comparison * bars);
      const liftP = prog(lt, d * 0.18, d * 0.2, inOut);
      const lift = $('#lift');
      lift.textContent = `+${(100 * repair.inference.lift * liftP).toFixed(1)}%`;
      lift.style.opacity = clamp(liftP * 4);
      const win = $('#win');
      win.textContent = `${pct(repair.inference.chance_to_win)} chance B beats A`;
      popIn(win, lt, d * 0.5);
      const guard = $('#guard');
      const gp = prog(lt, d * 0.7, 0.6);
      guard.style.opacity = gp;
      guard.style.transform = `translateY(${lerp(30, 0, gp)}px)`;
      const medal = $('#medal');
      const mp = clamp((lt - d * 0.76) / 0.6);
      medal.style.transform = `scale(${lerp(0.4, 1, back(mp))}) rotateY(${lerp(180, 0, outExpo(mp)) + Math.sin(lt * 2) * 8}deg)`;
      setGlow('results', lt);
    },

    end(lt, d) {
      const mark = $('.mark', scene.end);
      const p = prog(lt, 0, 0.8);
      mark.style.opacity = p;
      mark.style.transform = `translateY(${lerp(40, 0, p)}px) scale(${lerp(0.7, 1, p)})`;
      const word = 'RepairWise';
      const typed = Math.round(word.length * prog(lt, 0.25, 0.55, (x) => x));
      $('#endword').textContent = word.slice(0, typed) || ' ';
      const [t0, t1] = $$('.tagline .w', scene.end);
      blurIn(t0, lt, d * 0.25, 0.5);
      blurIn(t1, lt, d * 0.46, 0.5);
      blurIn($('#url'), lt, d * 0.55, 0.6, 20);
      blurIn($('#built'), lt, d * 0.62, 0.6, 10);
      setGlow('end', lt, 1.2);
    },
  };

  // ---------- seek ----------
  const fade = $('#fade');
  window.seek = (t) => {
    let idx = 0;
    for (let i = 0; i < ORDER.length; i++) if (t >= starts[i]) idx = i;
    const id = ORDER[idx];
    const [start, end] = windowOf(idx);
    ORDER.forEach((other, i) => (scene[other].style.display = i === idx ? 'flex' : 'none'));
    pointer.style.display = 'none';
    ripple.style.display = 'none';
    glow.style.display = id === 'brand' ? 'none' : 'block';
    const lt = t - start;
    const d = end - start;
    // slow camera push on every scene
    scene[id].style.transform = `scale(${1 + 0.025 * clamp(lt / d)})`;
    if (id === 'reveal') placeRing();
    UPDATE[id](lt, d);
    fade.style.opacity = clamp((t - (T.end - 0.7)) / 0.7) + (1 - clamp(t / 0.25));
    return id;
  };

  // ---------- sound cues (for the audio mix) ----------
  const at = (id, offset) => T.scenes[id] + offset;
  const len = (id) => {
    const i = ORDER.indexOf(id);
    return windowOf(i)[1] - windowOf(i)[0];
  };
  const clickAt = Math.min(1.3, len('events') * 0.36);
  const cues = [
    ...hookTags.map((_, i) => ({ t: at('hook', 0.08 + i * 0.09), sfx: 'pop', gain: 0.35 })),
    { t: at('hook', 0.78), sfx: 'crack', gain: 0.9 },
    { t: at('question', 0), sfx: 'whoosh', gain: 0.5 },
    { t: at('brand', 0.05), sfx: 'pop', gain: 0.7 },
    { t: at('reveal', 0), sfx: 'whoosh', gain: 0.5 },
    { t: at('reveal', len('reveal') * 0.42), sfx: 'pop', gain: 0.6 },
    { t: at('flag', 0.15), sfx: 'whoosh', gain: 0.4 },
    { t: at('flag', len('flag') * 0.55), sfx: 'tick', gain: 0.5 },
    { t: at('versions', 0), sfx: 'whoosh', gain: 0.5 },
    ...[0, 1, 2].map((i) => ({ t: at('versions', len('versions') * [0.62, 0.7, 0.83][i]), sfx: 'pop', gain: 0.6 })),
    { t: at('events', clickAt), sfx: 'click', gain: 1 },
    ...[0.35, clickAt + 0.05, clickAt + 0.45, clickAt + 0.75].map((o) => ({ t: at('events', o), sfx: 'pop', gain: 0.5 })),
    { t: at('results', 0), sfx: 'sweep', gain: 0.6 },
    ...Array.from({ length: 6 }, (_, i) => ({ t: at('results', len('results') * (0.18 + i * 0.033)), sfx: 'tick', gain: 0.25 + i * 0.07 })),
    { t: at('results', len('results') * 0.5), sfx: 'pop', gain: 0.7 },
    { t: at('results', len('results') * 0.76), sfx: 'chime', gain: 0.8 },
    { t: at('end', 0.3), sfx: 'resolve', gain: 0.9 },
  ];

  window.FILM = { duration: T.end, fps: 30, cues };
  window.seek(0);
})();
