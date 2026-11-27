#!/usr/bin/env node
/* Development-only smoke/QA checks. Not part of the standalone runtime. */
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');

const URL = process.env.APP_URL || 'http://127.0.0.1:8765/microverse-lab.html';
const results = [];
const errors = [];
const ok = (name, pass, detail) => results.push({ name, pass: !!pass, detail });

(async () => {
  const browser = await chromium.launch({ headless: true });
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const page = await ctx.newPage();
  page.on('pageerror', e => errors.push('PAGEERROR ' + e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push('CONSOLE ' + m.text()); });
  await page.goto(URL, { waitUntil: 'networkidle' });
  await page.waitForTimeout(700);

  const physics = await page.evaluate(() => {
    const L = window.MicroverseLab;
    const mk = (lab, x, y, vx, vy, r, mass) => {
      const p = lab.createParticle(x, y, { vx, vy, r, mass, massKg: mass, silent: true, effect: false });
      p.r = r; p.mass = mass; return p;
    };
    L.enterLab('particles', { preset: 'calm' });
    let lab = L.lab;
    lab.clearAll(); lab.fieldMode = 'off';

    const a = mk(lab, 0, 0, 10, 0, 5, 1), b = mk(lab, 0, 0, -10, 0, 5, 1);
    lab.step(1 / 120);
    const coincident = { finite: Number.isFinite(a.x) && Number.isFinite(b.x), sep: Math.hypot(a.x - b.x, a.y - b.y) };

    lab.particles.length = 0;
    const c = mk(lab, 0, 0, 0, 0, 30, 10), d = mk(lab, 32, 0, 0, 0, 2, .2);
    lab.step(1 / 120);
    const variable = { sep: Math.hypot(c.x - d.x, c.y - d.y), min: c.r + d.r };

    lab.particles.length = 0;
    const e = mk(lab, -60, 0, 100, 0, 4, 2), f = mk(lab, 60, 0, -50, 0, 4, 3);
    const p0 = e.mass * e.vx + f.mass * f.vx;
    for (let i = 0; i < 180; i++) lab.step(1 / 120);
    const p1 = e.mass * e.vx + f.mass * f.vx;

    lab.particles.length = 0;
    const g = mk(lab, 0, 0, 1581, 0, 1.5, 1), h = mk(lab, 9, 0, 0, 0, 1.5, 1);
    lab.step(1 / 120);
    const tunnel = { ax: g.x, bx: h.x, avx: g.vx, bvx: h.vx, d: Math.hypot(g.x - h.x, g.y - h.y) };

    L.enterLab('gravity', { preset: 'calm-system' });
    lab = L.lab; lab.bodies.length = 0; lab.merge = true;
    const ga = lab.makeBody('terran', 0, 0, 10, 0, 20);
    const gb = lab.makeBody('terran', 0, 0, -10, 0, 20);
    lab.bodies.push(ga, gb);
    const mass0 = ga.mass + gb.mass, px0 = ga.mass * ga.vx + gb.mass * gb.vx;
    lab.step(1 / 120);
    const merged = lab.bodies[0];
    const merge = { count: lab.bodies.length, mass: merged && merged.mass, px: merged && merged.mass * merged.vx, mass0, px0, finite: merged && Number.isFinite(merged.x) };

    lab.bodies.length = 0;
    const r1 = lab.makeBody('rocky', 0, 0, 0, 0, 6);
    const r2 = lab.makeBody('rocky', (r1.r * 2) * 1.05, 0, 0, 0, 6);
    lab.bodies.push(r1, r2); lab.step(1 / 120);
    const noOverlap = lab.bodies.length === 2;

    lab.bodies.length = 0; lab.merge = false;
    const s1 = lab.makeBody('moon', 0, 0, 50, 0, 10); const s2 = lab.makeBody('moon', s1.r * 2 - 2, 0, -50, 0, 10);
    lab.bodies.push(s1, s2); lab.step(1 / 120);
    const bounce = { count: lab.bodies.length, d: Math.hypot(s1.x - s2.x, s1.y - s2.y), min: s1.r + s2.r };

    lab.merge = true; lab.loadPreset('multi-planet', { silent: true }); lab.select(lab.bodies[1]); lab.updatePrediction(1);
    const prediction = { n: lab.predictionPath.length, finite: lab.predictionPath.every(p => Number.isFinite(p.x) && Number.isFinite(p.y)) };

    const data = lab.serialize(), n = lab.bodies.length;
    const loaded = lab.loadData(data, { keepCamera: true });
    return { coincident, variable, momentum: { p0, p1 }, tunnel, merge, noOverlap, bounce, prediction, roundtrip: { loaded, n, after: lab.bodies.length } };
  });

  ok('particle coincident separation', physics.coincident.finite && physics.coincident.sep > 8, physics.coincident);
  ok('variable-radius collision', physics.variable.sep >= physics.variable.min * .9, physics.variable);
  ok('particle momentum conservation', Math.abs(physics.momentum.p1 - physics.momentum.p0) < 1e-6, physics.momentum);
  ok('swept collision prevents tunnelling', physics.tunnel.avx <= 0 || physics.tunnel.bvx > 0, physics.tunnel);
  ok('gravity merge mass/momentum', physics.merge.count === 1 && Math.abs(physics.merge.mass - physics.merge.mass0) < 1e-6 && Math.abs(physics.merge.px - physics.merge.px0) < 1e-6, physics.merge);
  ok('gravity uses real radii', physics.noOverlap, physics.noOverlap);
  ok('non-merge bounce separates', physics.bounce.count === 2 && physics.bounce.d > physics.bounce.min * .9, physics.bounce);
  ok('orbit prediction finite', physics.prediction.n > 0 && physics.prediction.finite, physics.prediction);
  ok('gravity round-trip', physics.roundtrip.loaded && physics.roundtrip.n === physics.roundtrip.after, physics.roundtrip);

  const audio = await page.evaluate(async () => {
    const L = window.MicroverseLab;
    L.enterLab('particles', { preset: 'field' });
    L.startAudio();
    const A = L.audio;
    A.applySettings({ muted: false, volume: .9, ambient: true, sfx: true });
    A.setWorld('gravity');
    A.setScene({ kind: 'gravity', energy: .8, density: .5 });
    A.sfx('merge', 1.5, { mass: 800, impact: 400, pan: 0, kind: 'gravity' });
    const levels = [];
    for (let i = 0; i < 10; i++) { await new Promise(r => setTimeout(r, 45)); levels.push(A.level()); }
    return { state: A.ctx && A.ctx.state, buses: Object.keys(A.buses), level: Math.max(...levels), error: null };
  }).catch(e => ({ error: String(e), buses: [] }));

  ok('audio graph and audible output', !!audio.state && audio.buses.length >= 6 && audio.level > .001, audio);

  async function loadWith(main, backup) {
    const c = await browser.newContext({ viewport: { width: 1000, height: 700 } });
    await c.addInitScript(({ main, backup }) => {
      localStorage.setItem('microverse-lab:v1', main);
      if (backup != null) localStorage.setItem('microverse-lab:v1:backup', backup);
    }, { main, backup });
    const p = await c.newPage();
    const errs = [];
    p.on('pageerror', e => errs.push(e.message));
    await p.goto(URL, { waitUntil: 'networkidle' });
    await p.waitForTimeout(600);
    const out = await p.evaluate(() => ({
      quality: MicroverseLab.settings.quality,
      muted: MicroverseLab.settings.muted,
      saves: MicroverseLab.store.getSaves().length,
      latest: !!MicroverseLab.store.getLatest(),
      continueHidden: document.querySelector('#continue-btn').hidden
    }));
    await c.close();
    return { ...out, errs };
  }

  const fixture = {
    version: 1,
    settings: { quality: 'balanced', trails: false, muted: true, volume: .31 },
    saves: [{ id: 's1', name: 'آزمایش قدیمی', created: 1, updated: 2, data: { kind: 'particles', version: 1, camera: { x: 0, y: 0, scale: 1 }, world: { fieldMode: 'attract', fieldStrength: .8, restitution: .8, core: { x: 0, y: 0, mass: 12000 }, particles: [{ x: 1, y: 2, vx: 0, vy: 0, r: 5, mass: 1, type: 'luminous', hue: 180, z: 1 }] } } }],
    latest: { updated: 3, name: 'last', data: { kind: 'gravity', version: 1, camera: { x: 0, y: 0, scale: 1 }, world: { merge: true, bodies: [{ type: 'star', x: 0, y: 0, vx: 0, vy: 0, mass: 620, r: 27, seed: 1 }] } } }
  };
  const v1 = await loadWith(JSON.stringify(fixture), null);
  const fallback = await loadWith('{broken', JSON.stringify(fixture));
  ok('v1 store compatibility', v1.quality === 'balanced' && v1.muted === true && v1.saves === 1 && v1.latest && !v1.continueHidden, v1);
  ok('corrupt primary falls back to backup', fallback.quality === 'balanced' && fallback.saves === 1, fallback);

  const failed = results.filter(r => !r.pass);
  console.log(JSON.stringify({ results, errors }, null, 2));
  await browser.close();
  process.exit(failed.length || errors.length ? 1 : 0);
})();
