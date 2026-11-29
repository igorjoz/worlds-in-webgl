import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { launchBrowser } from './browser-support.mjs';

const base = new URL(process.env.SCENES_TEST_URL || 'http://127.0.0.1:4173/');
const urls = Object.fromEntries(['pelagia', 'europa'].map(id => [id, new URL(id + '/', base).href]));
const browser = await launchBrowser();
const errors = [];
await mkdir('test-results', { recursive: true });

async function newPage(options = {}) {
  const page = await browser.newPage({ viewport: { width: 960, height: 640 }, reducedMotion: 'reduce', ...options });
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
  page.on('response', response => { if (!response.ok() && response.status() !== 304) errors.push(`${response.status()} ${response.url()}`); });
  return page;
}

async function installEuropaProbe(page) {
  await page.addInitScript(() => {
    const state = window.__europaProbe = { draws: 0, uTime: 0, uLight: 0, uAim: [0, 0, 0] };
    const locations = new WeakMap();
    const gl = WebGL2RenderingContext.prototype;
    const originalLocation = gl.getUniformLocation;
    gl.getUniformLocation = function(program, name) {
      const location = originalLocation.call(this, program, name);
      if (location) locations.set(location, name);
      return location;
    };
    const one = gl.uniform1f;
    gl.uniform1f = function(location, value) {
      const name = locations.get(location);
      if (name === 'uTime' || name === 'uLight') state[name] = value;
      return one.call(this, location, value);
    };
    const three = gl.uniform3f;
    gl.uniform3f = function(location, x, y, z) {
      if (locations.get(location) === 'uAim') state.uAim = [x, y, z];
      return three.call(this, location, x, y, z);
    };
    for (const method of ['drawElements', 'drawArrays']) {
      const original = gl[method];
      gl[method] = function(...args) {
        state.draws++;
        return original.apply(this, args);
      };
    }
  });
}

async function ready(page, id) {
  await page.locator('#loading').waitFor({ state: 'hidden' });
  assert.ok(await page.locator('#' + id).isVisible(), `${id} must start WebGL`);
}

async function assertFallback(page) {
  const fallback = page.locator('#europa-fallback');
  await fallback.waitFor({ state: 'visible' });
  await page.waitForFunction(() => document.getElementById('europa-fallback').naturalWidth > 0);
  for (const id of ['pause', 'quality', 'light']) assert.ok(await page.locator('#' + id).isDisabled());
  assert.ok(await page.locator('#sequence').isHidden());
  assert.ok(await page.locator('#retry').isEnabled());
  assert.ok(await page.getByRole('link', { name: 'Wybierz scenę' }).isVisible());
}

try {
  const desktop = await newPage();
  await installEuropaProbe(desktop);
  const scripts = [];
  desktop.on('request', request => { if (request.resourceType() === 'script') scripts.push(request.url()); });
  await desktop.goto(base.href);
  assert.equal(await desktop.locator('canvas').count(), 0);
  assert.deepEqual(scripts, [], 'the gallery must not load a renderer');
  assert.ok(await desktop.locator('.scene-card img').evaluateAll(images => images.every(image => image.naturalWidth > 0)));
  await desktop.screenshot({ path: 'test-results/gallery-desktop.png' });
  await desktop.keyboard.press('Tab');
  assert.ok(await desktop.getByRole('link', { name: /Pelagia/ }).evaluate(link => link.matches(':focus-visible')));
  await desktop.keyboard.press('Enter');
  await desktop.waitForURL(urls.pelagia);
  await ready(desktop, 'ocean');
  await desktop.getByRole('link', { name: 'Wybierz scenę' }).click();
  await desktop.waitForURL(base.href);
  await desktop.getByRole('link', { name: /Pod lodem Europy/ }).click();
  await desktop.waitForURL(urls.europa);
  await ready(desktop, 'europa');
  await desktop.goBack();
  await desktop.waitForURL(base.href);
  await desktop.goForward();
  await ready(desktop, 'europa');
  await desktop.waitForURL(urls.europa);
  await desktop.reload();
  await ready(desktop, 'europa');

  const snapshot = () => desktop.evaluate(() => window.__europaProbe);
  const pause = desktop.locator('#pause');
  const light = desktop.locator('#light');
  const sequence = desktop.locator('#sequence');
  assert.equal(await pause.getAttribute('aria-pressed'), 'true');
  assert.equal(await sequence.textContent(), 'Odtwórz wstęp');
  assert.equal(await desktop.locator('#quality-status').getAttribute('data-profile'), 'standard');
  await desktop.screenshot({ path: 'test-results/europa-desktop.png' });

  const initial = await snapshot();
  assert.equal(initial.uLight, 1);
  assert.equal(initial.uTime, 7, 'reduced motion opens on the climax');
  await desktop.mouse.move(220, 100);
  await desktop.locator('#europa').focus();
  await desktop.keyboard.press('ArrowUp');
  assert.deepEqual(await snapshot(), initial, 'look controls leave the paused frame alone');

  await light.click();
  await desktop.waitForFunction(() => window.__europaProbe.uLight === 0);
  assert.equal(await light.getAttribute('aria-pressed'), 'false');
  assert.equal((await snapshot()).uTime, initial.uTime);
  await light.click();
  await desktop.waitForFunction(() => window.__europaProbe.uLight === 1);
  await desktop.locator('#quality').selectOption('realistic');
  await desktop.waitForFunction(before => window.__europaProbe.draws > before, initial.draws);
  assert.equal(await desktop.locator('#quality-status').getAttribute('data-profile'), 'realistic');
  assert.equal((await snapshot()).uTime, initial.uTime);
  await desktop.locator('#quality').selectOption('economy');

  await light.click();
  await sequence.click();
  await desktop.waitForFunction(() => window.__europaProbe.uTime < 1);
  assert.equal(await sequence.textContent(), 'Pomiń wstęp');
  assert.equal(await pause.getAttribute('aria-pressed'), 'false');
  assert.equal(await desktop.locator('#quality').inputValue(), 'economy');
  assert.equal((await snapshot()).uLight, 0, 'replay preserves the flashlight setting');

  await pause.click();
  const pausedIntro = await snapshot();
  await desktop.waitForTimeout(350);
  assert.deepEqual(await snapshot(), pausedIntro, 'pausing during the intro freezes simulation and draws');
  await sequence.click();
  await desktop.waitForFunction(() => window.__europaProbe.uTime === 7);
  assert.equal(await sequence.textContent(), 'Odtwórz wstęp');
  assert.ok(await desktop.locator('#europa').evaluate(canvas => document.activeElement === canvas));
  await light.click();
  await pause.click();
  await desktop.mouse.move(480, 38);
  await desktop.waitForFunction(before => window.__europaProbe.uAim[1] > before + 0.05, initial.uAim[1]);
  const beforeKeys = await snapshot();
  await desktop.locator('#europa').focus();
  await desktop.keyboard.press('ArrowRight');
  await desktop.waitForFunction(before => window.__europaProbe.uAim[0] > before + 0.025, beforeKeys.uAim[0]);
  assert.ok((await snapshot()).uTime > initial.uTime);
  await desktop.evaluate(() => {
    Object.defineProperty(document, 'hidden', { configurable: true, value: true });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  const hidden = await snapshot();
  await desktop.waitForTimeout(400);
  assert.deepEqual(await snapshot(), hidden, 'hidden tabs submit no draws or simulation time');
  await desktop.evaluate(() => {
    delete document.hidden;
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await desktop.waitForFunction(before => window.__europaProbe.uTime > before, hidden.uTime);

  await desktop.locator('#interface-toggle').click();
  assert.equal(await desktop.locator('#masthead').evaluate(header => header.inert), true);
  await desktop.keyboard.press('Escape');
  assert.equal(await desktop.locator('#masthead').evaluate(header => header.inert), false);
  await desktop.locator('#europa').evaluate(canvas => {
    const extension = canvas.getContext('webgl2').getExtension('WEBGL_lose_context');
    if (!extension) throw new Error('Missing WEBGL_lose_context');
    extension.loseContext();
  });
  await assertFallback(desktop);
  await desktop.locator('#retry').click();
  await ready(desktop, 'europa');
  await desktop.close();

  const cinematic = await newPage({ viewport: { width: 640, height: 360 }, reducedMotion: 'no-preference' });
  await installEuropaProbe(cinematic);
  await cinematic.goto(urls.europa);
  await ready(cinematic, 'europa');
  assert.equal(await cinematic.locator('#sequence').textContent(), 'Pomiń wstęp');
  await cinematic.waitForFunction(() => window.__europaProbe.uTime > 0.15);
  await cinematic.waitForFunction(() => window.__europaProbe.uTime >= 8, null, { timeout: 90000 });
  assert.equal(await cinematic.locator('#sequence').textContent(), 'Odtwórz wstęp');
  const timeAfterIntro = await cinematic.evaluate(() => window.__europaProbe.uTime);
  await cinematic.waitForFunction(before => window.__europaProbe.uTime > before, timeAfterIntro);
  await cinematic.close();

  const noHDR = await newPage();
  await noHDR.addInitScript(() => {
    const getExtension = WebGL2RenderingContext.prototype.getExtension;
    WebGL2RenderingContext.prototype.getExtension = function(name) {
      return name === 'EXT_color_buffer_float' ? null : getExtension.call(this, name);
    };
  });
  await noHDR.goto(urls.europa);
  await ready(noHDR, 'europa');
  await noHDR.locator('#quality').selectOption('realistic');
  assert.equal(await noHDR.locator('#quality-status').getAttribute('data-profile'), 'realistic');
  await noHDR.locator('#light').click();
  await noHDR.close();

  const unsupported = await newPage();
  await unsupported.addInitScript(() => {
    const getContext = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function(type, ...args) {
      return type === 'webgl2' ? null : getContext.call(this, type, ...args);
    };
  });
  await unsupported.goto(urls.europa);
  await assertFallback(unsupported);
  await unsupported.getByRole('link', { name: 'Wybierz scenę' }).click();
  await unsupported.waitForURL(base.href);
  await unsupported.close();

  const mobile = await newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  await installEuropaProbe(mobile);
  await mobile.goto(base.href);
  const cards = await mobile.locator('.scene-card').evaluateAll(items => items.map(item => item.getBoundingClientRect().top));
  assert.ok(cards[1] > cards[0] + 100);
  await mobile.screenshot({ path: 'test-results/gallery-mobile.png' });
  await mobile.goto(urls.europa);
  await ready(mobile, 'europa');
  assert.equal(await mobile.locator('#quality-status').getAttribute('data-profile'), 'economy');
  for (const id of ['pause', 'quality', 'light', 'interface-toggle', 'sequence']) {
    const box = await mobile.locator('#' + id).boundingBox();
    assert.ok(box.width >= 44 && box.height >= 44 && box.x + box.width <= 390, `${id} fits mobile layout`);
  }
  await mobile.screenshot({ path: 'test-results/europa-mobile.png' });

  await mobile.locator('#pause').tap();
  const touch = await mobile.context().newCDPSession(mobile);
  const beforeDrag = await mobile.evaluate(() => window.__europaProbe.uAim[0]);
  await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 135, y: 240 }] });
  await touch.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: 265, y: 225 }] });
  await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await mobile.waitForFunction(before => window.__europaProbe.uAim[0] > before + 0.08, beforeDrag);

  assert.deepEqual(errors, [], 'no browser, shader, or asset errors');
  console.log(`Gallery, scene navigation, Europa WebGL, controls, fallback and touch passed at ${base.href}`);
} finally {
  await browser.close();
}
