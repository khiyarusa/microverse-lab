#!/usr/bin/env node
/* Development-only interaction checks. Not part of the standalone runtime. */
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const fs = require('fs');
const os = require('os');
const path = require('path');

const URL = process.env.APP_URL || 'http://127.0.0.1:8765/microverse-lab.html';
const results = [];
const errors = [];
const ok = (name, pass, detail) => results.push({ name, pass: !!pass, detail });

(async () => {
  const browser = await chromium.launch({ headless: true });
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, acceptDownloads: true });
  const page = await ctx.newPage();
  page.on('pageerror', e => errors.push('PAGEERROR ' + e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push('CONSOLE ' + m.text()); });
  await page.goto(URL, { waitUntil: 'networkidle' });
  await page.waitForTimeout(700);

  await page.click('#labs-btn'); await page.waitForTimeout(450);
  ok('lab selection opens', await page.evaluate(() => document.body.dataset.screen === 'select'));
  await page.click('[data-enter="gravity"]'); await page.waitForTimeout(600);
  ok('gravity lab enters', await page.evaluate(() => MicroverseLab.screen === 'sim' && MicroverseLab.lab.kind === 'gravity'));

  await page.click('#presets-btn'); await page.waitForTimeout(350);
  const preset = await page.evaluate(() => ({ open: !document.querySelector('#modal-layer').hidden, n: document.querySelectorAll('[data-preset]').length }));
  ok('preset modal shows 7 gravity presets', preset.open && preset.n === 7, preset);
  await page.evaluate(() => document.querySelector('[data-preset="two-body"]').click()); await page.waitForTimeout(700);
  ok('preset switch', await page.evaluate(() => MicroverseLab.lab.presetId === 'two-body'));

  await page.click('#sim-info'); await page.waitForTimeout(350);
  await page.keyboard.press('Escape'); await page.waitForTimeout(200);
  ok('info modal opens and Esc closes', await page.evaluate(() => document.querySelector('#modal-layer').hidden));

  await page.evaluate(() => MicroverseLab.saveCurrent('تست ذخیره')); await page.waitForTimeout(250);
  ok('save to library', await page.evaluate(() => MicroverseLab.store.getSaves().some(s => s.name === 'تست ذخیره')));

  const downloadPromise = page.waitForEvent('download', { timeout: 4000 }).catch(() => null);
  await page.evaluate(() => MicroverseLab.exportCurrent());
  const download = await downloadPromise;
  ok('JSON export download', !!download, download && download.suggestedFilename());

  const data = await page.evaluate(() => MicroverseLab.lab.serialize());
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'microverse-qa-'));
  const goodFile = path.join(tmp, 'good.json');
  const badFile = path.join(tmp, 'bad.json');
  fs.writeFileSync(goodFile, JSON.stringify({ format: 'microverse-lab/experiment', version: 1, name: 'import', data }));
  fs.writeFileSync(badFile, JSON.stringify({ format: 'x', data: { kind: 'gravity', world: null } }));
  await page.setInputFiles('#import-file', goodFile); await page.waitForTimeout(700);
  ok('valid import', await page.evaluate(() => MicroverseLab.lab.kind === 'gravity' && MicroverseLab.lab.bodies.length > 0));
  await page.setInputFiles('#import-file', badFile); await page.waitForTimeout(500);
  ok('corrupt import rejected', await page.evaluate(() => document.querySelector('#toast-wrap').children.length > 0) && errors.length === 0);

  await page.evaluate(() => {
    MicroverseLab.setTool('create');
    MicroverseLab.lab.bodies.length = 0;
    MicroverseLab.lab.effects.length = 0;
    MicroverseLab.lab.brush.type = 'terran';
    MicroverseLab.lab.cam.set(0, 0, .8, true);
  });
  const box = await page.locator('#world-canvas').boundingBox();
  await page.mouse.click(box.x + box.width * .34, box.y + box.height * .5); await page.waitForTimeout(400);
  ok('create tool', await page.evaluate(() => MicroverseLab.lab.bodies.length >= 1));

  await page.evaluate(() => MicroverseLab.setTool('select'));
  const pos = await page.evaluate(() => {
    const b = MicroverseLab.lab.bodies[0];
    const p = MicroverseLab.lab.cam.toScreen(b.x, b.y);
    return { x: p.x, y: p.y, id: b.id };
  });
  await page.mouse.move(box.x + pos.x, box.y + pos.y);
  await page.mouse.down();
  await page.mouse.move(box.x + pos.x + 55, box.y + pos.y + 25, { steps: 6 });
  await page.mouse.up(); await page.waitForTimeout(250);
  ok('mouse drag', await page.evaluate(id => !!MicroverseLab.lab.bodies.find(b => b.id === id), pos.id));

  const z0 = await page.evaluate(() => MicroverseLab.lab.cam.tscale);
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.wheel(0, -400); await page.waitForTimeout(400);
  const z1 = await page.evaluate(() => MicroverseLab.lab.cam.tscale);
  ok('wheel zoom', z1 > z0, { z0, z1 });

  await page.setViewportSize({ width: 320, height: 568 }); await page.waitForTimeout(500);
  const over = await page.evaluate(() => ({ doc: document.documentElement.scrollWidth, body: document.body.scrollWidth, inner: innerWidth }));
  ok('no 320px horizontal overflow', over.doc <= 321 && over.body <= 321, over);

  const mobile = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const mp = await mobile.newPage();
  await mp.goto(URL, { waitUntil: 'networkidle' }); await mp.waitForTimeout(600);
  await mp.evaluate(() => MicroverseLab.enterLab('particles', { preset: 'field' })); await mp.waitForTimeout(500);
  const touch = await mp.evaluate(() => {
    const canvas = document.querySelector('#world-canvas');
    const L = MicroverseLab;
    const z0 = L.lab.cam.tscale;
    const fire = (type, id, x, y) => canvas.dispatchEvent(new PointerEvent(type, {
      pointerId: id, pointerType: 'touch', clientX: x, clientY: y,
      bubbles: true, cancelable: true, isPrimary: id === 1
    }));
    fire('pointerdown', 1, 140, 400); fire('pointerdown', 2, 250, 400);
    for (let i = 1; i <= 6; i++) { fire('pointermove', 1, 140 - i * 12, 400); fire('pointermove', 2, 250 + i * 12, 400); }
    const z1 = L.lab.cam.tscale;
    fire('pointerup', 1, 68, 400); fire('pointerup', 2, 322, 400);
    L.setTool('create');
    const n0 = L.lab.particles.length;
    const r = canvas.getBoundingClientRect();
    const x = r.left + r.width / 2, y = r.top + r.height / 2;
    canvas.dispatchEvent(new PointerEvent('pointerdown', { pointerId: 5, pointerType: 'touch', clientX: x, clientY: y, bubbles: true, cancelable: true, isPrimary: true }));
    canvas.dispatchEvent(new PointerEvent('pointerup', { pointerId: 5, pointerType: 'touch', clientX: x, clientY: y, bubbles: true, cancelable: true }));
    return { z0, z1, before: n0, after: L.lab.particles.length, pointers: L.pointers.size };
  });
  ok('touch pinch zoom', touch.z1 > touch.z0 * 1.1, touch);
  ok('touch create', touch.after > touch.before, touch);
  await mobile.close();

  const failed = results.filter(r => !r.pass);
  console.log(JSON.stringify({ results, errors }, null, 2));
  await browser.close();
  process.exit(failed.length || errors.length ? 1 : 0);
})();
