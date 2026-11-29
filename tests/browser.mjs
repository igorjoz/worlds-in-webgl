import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { cpus, platform, release } from 'node:os';
import { fileURLToPath } from 'node:url';
import { launchBrowser, installProbe } from './browser-support.mjs';

const url = process.env.OCEAN_TEST_URL || 'http://127.0.0.1:4173/pelagia/';
const duration = Number(process.env.OCEAN_BENCH_SECONDS || 10);
const benchmarkSizes = duration > 0 ? [[1920, 1080], [2560, 1440]] : [];
const output = new URL('../test-results/', import.meta.url);
await mkdir(output, { recursive: true });
const report = { date: new Date().toISOString(), platform: `${platform()} ${release()}`, cpu: cpus()[0]?.model, results: [] };
const browsers = (process.env.OCEAN_BROWSERS || 'chromium,firefox').split(',');
for (const name of browsers) {
  let browser;
  try { browser = await launchBrowser(name); }
  catch (error) {
    report.results.push({ browser: name, unavailable: error.message.split('\n')[0] });
    console.log(`${name}: unavailable (${error.message.split('\n')[0]})`);
    continue;
  }
  const result = { browser: name, version: browser.version(), checks: [], profiles: {} };
  report.results.push(result);
  try {
    const page = await browser.newPage({ viewport: { width: 960, height: 640 }, reducedMotion: 'reduce' });
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
    await installProbe(page);
    await page.goto(url);
    await page.locator('#loading').waitFor({ state: 'hidden', timeout: 90000 });
    const staticFallback = await page.locator('#ocean-fallback').isVisible();
    if (staticFallback) { result.unavailable = 'WebGL2 unavailable; static fallback shown'; continue; }
    result.gpu = await page.locator('canvas').evaluate(canvas => {
      const gl = canvas.getContext('webgl2'), ext = gl.getExtension('WEBGL_debug_renderer_info');
      return ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);
    });
    result.hardwareGPU = /swiftshader|llvmpipe|software|softpipe/i.test(result.gpu) ? false
      : /nvidia|geforce|amd|radeon|intel|apple|adreno|mali/i.test(result.gpu) ? true : null;
    await page.waitForTimeout(500);
    assert.equal(await page.locator('#pause').getAttribute('aria-pressed'), 'true');
    assert.equal(await page.locator('#quality').inputValue(), 'auto');
    const state = await page.locator('#quality-status').getAttribute('data-profile');
    result.fftAvailable = await page.locator('#quality-status').getAttribute('data-fft') === 'true';
    assert.equal(state, result.fftAvailable ? 'standard' : 'economy');
    const snapshot = () => page.evaluate(() => ({ ...window.__oceanProbe, frameTimes: undefined }));
    const paused = await snapshot();
    await page.mouse.move(800, 300);
    await page.waitForTimeout(600);
    assert.equal((await snapshot()).draws, paused.draws, 'paused scene must submit no GPU draws');
    result.checks.push('reduced motion + pause submit zero GPU draws');

    for (const profile of ['economy', 'standard', 'realistic', 'standard']) {
      await page.locator('#quality').selectOption(profile);
      await page.waitForTimeout(300);
      assert.equal((await snapshot()).time, paused.time, 'profile changes preserve simulation time');
      const ready = await snapshot();
      await page.waitForTimeout(200);
      assert.equal((await snapshot()).draws, ready.draws, 'quality change renders once while paused');
    }
    const memoryBefore = (await snapshot()).liveTextures;
    for (let i = 0; i < 3; i++) for (const profile of ['realistic', 'economy', 'standard']) {
      await page.locator('#quality').selectOption(profile);
    }
    await page.waitForTimeout(300);
    assert.equal((await snapshot()).liveTextures, memoryBefore, 'repeated profile switches release textures');
    result.checks.push('all profiles, time continuity, no retained GPU textures');
    await page.locator('#pause').click();
    await page.waitForFunction(() => window.__oceanProbe.time > 0, null, { timeout: 30000 });
    await page.locator('#pause').click();
    const timeBefore = (await snapshot()).time;
    await page.locator('#pause').click();
    await page.waitForTimeout(600);
    await page.locator('#pause').click();
    const timeAfter = (await snapshot()).time;
    assert.ok(timeAfter >= timeBefore && timeAfter - timeBefore < 2, 'resume must not jump in time');
    result.checks.push('pause / resume continuity');

    await page.locator('#about-toggle').focus(); await page.keyboard.press('Enter');
    assert.ok(await page.locator('#about-panel').isVisible());
    await page.keyboard.press('Escape'); assert.ok(await page.locator('#about-panel').isHidden());
    assert.ok(await page.locator('#about-toggle').evaluate(el => el === document.activeElement));
    await page.locator('#interface-toggle').focus(); await page.keyboard.press('Enter');
    assert.ok(await page.locator('.masthead').evaluate(el => el.inert));
    assert.ok(await page.locator('#interface-toggle').isVisible());
    await page.keyboard.press('Escape'); assert.ok(await page.locator('.masthead').evaluate(el => !el.inert));
    result.checks.push('keyboard About / Escape / focus and hide / restore interface');
    if (await page.locator('#fullscreen').isVisible()) {
      await page.locator('#fullscreen').click();
      await page.waitForFunction(() => !!document.fullscreenElement);
      await page.locator('#fullscreen').click();
      await page.waitForFunction(() => !document.fullscreenElement);
      result.checks.push('fullscreen');
    }
    const beforeResize = (await snapshot()).draws;
    await page.setViewportSize({ width: 1000, height: 700 });
    await page.waitForFunction(before => window.__oceanProbe.draws > before, beforeResize, { timeout: 30000 });
    assert.ok((await snapshot()).draws > beforeResize, 'paused resize must redraw');
    await page.waitForTimeout(300); const afterResize = (await snapshot()).draws;
    await page.waitForTimeout(300); assert.equal((await snapshot()).draws, afterResize);
    result.checks.push('paused resize redraws once');

    await page.locator('#pause').click();
    await page.waitForTimeout(500);
    await page.evaluate(() => {
      Object.defineProperty(document, 'hidden', { configurable: true, get: () => true });
      document.dispatchEvent(new Event('visibilitychange'));
    });
    const hidden = await snapshot(); await page.waitForTimeout(600);
    assert.equal((await snapshot()).draws, hidden.draws, 'hidden tab must not submit GPU draws');
    await page.evaluate(() => { delete document.hidden; document.dispatchEvent(new Event('visibilitychange')); });
    await page.waitForFunction(previous => window.__oceanProbe.frames > previous, hidden.frames);
    result.checks.push('hidden tab stops simulation and rendering');

    for (const [width, height] of benchmarkSizes) {
      await page.setViewportSize({ width, height });
      result.profiles[`${width}x${height}`] = {};
      for (const profile of ['economy', 'standard', 'realistic']) {
        await page.locator('#quality').selectOption(profile);
        await page.waitForTimeout(1000);
        console.log(`${name}: ${profile}, ${width}×${height}, ${duration}s`);
        const measured = await page.evaluate(async seconds => {
          const probe = window.__oceanProbe, before = probe.frames;
          probe.frameTimes = []; probe.lastFrame = undefined;
          const started = performance.now();
          await new Promise(resolve => setTimeout(resolve, seconds * 1000));
          const elapsed = (performance.now() - started) / 1000;
          const frames = window.__oceanProbe.frames - before;
          const sorted = window.__oceanProbe.frameTimes.slice().sort((a, b) => a - b);
          const percentile = p => sorted.length ? sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * p))] : null;
          return { fps: frames / elapsed, seconds: elapsed, frames, p50Ms: percentile(.5), p95Ms: percentile(.95), p99Ms: percentile(.99) };
        }, duration);
        result.profiles[`${width}x${height}`][profile] = measured;
        // Pause for deterministic screenshots: change doesn't advance simulation.
        await page.locator('#pause').click();
        await page.screenshot({ path: fileURLToPath(new URL(`${name}-${profile}-${height}p.png`, output)) });
        await page.locator('#pause').click();
      }
    }
    assert.ok((await snapshot()).minimumHeight > 6, 'camera remains above the bounded FFT surface');
    if (benchmarkSizes.length) result.checks.push('1080p / 1440p benchmark');
    result.checks.push('camera clearance');
    await page.locator('#pause').click();
    await page.setViewportSize({ width: 390, height: 844 });
    await page.locator('#quality').selectOption('auto');
    await page.waitForTimeout(300);
    await page.screenshot({ path: fileURLToPath(new URL(`${name}-mobile.png`, output)) });
    assert.ok(await page.locator('.controls').evaluate(el => el.getBoundingClientRect().right <= innerWidth));
    for (const id of ['pause', 'quality', 'fullscreen', 'about-toggle', 'interface-toggle']) {
      const box = await page.locator(`#${id}`).boundingBox();
      if (box) assert.ok(box.height >= 44 && box.width >= 44, `${id} needs a 44px target`);
    }
    result.checks.push('mobile layout and 44px controls');
    assert.deepEqual(errors, [], 'no runtime or shader errors');
    await page.locator('canvas').evaluate(canvas => canvas.getContext('webgl2').getExtension('WEBGL_lose_context')?.loseContext());
    await page.locator('#ocean-fallback').waitFor({ state: 'visible' });
    assert.ok(await page.locator('#pause').isDisabled());
    result.checks.push('context loss shows static ocean');

    const unsupported = await browser.newPage({ viewport: { width: 390, height: 844 } });
    await unsupported.addInitScript(() => {
      const original = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function(type, ...args) { return type === 'webgl2' ? null : original.call(this, type, ...args); };
    });
    await unsupported.goto(url);
    await unsupported.locator('#ocean-fallback').waitFor({ state: 'visible' });
    assert.ok(await unsupported.locator('#ocean-fallback').evaluate(el => el.complete && el.naturalWidth > 0));
    await unsupported.locator('#about-toggle').click(); assert.ok(await unsupported.locator('#about-panel').isVisible());
    await unsupported.keyboard.press('Escape');
    await unsupported.screenshot({ path: fileURLToPath(new URL(`${name}-no-webgl.png`, output)) });
    await unsupported.close(); result.checks.push('no WebGL2 shows local image, navigation still works');
    const limited = await browser.newPage({ viewport: { width: 800, height: 600 }, reducedMotion: 'reduce' });
    await limited.addInitScript(() => {
      const original = WebGL2RenderingContext.prototype.getExtension;
      WebGL2RenderingContext.prototype.getExtension = function(name) { return name === 'EXT_color_buffer_float' ? null : original.call(this, name); };
    });
    await limited.goto(url); await limited.locator('#loading').waitFor({ state: 'hidden', timeout: 90000 });
    assert.equal(await limited.locator('#quality-status').getAttribute('data-profile'), 'economy');
    await limited.locator('#quality').selectOption('realistic');
    assert.match(await limited.locator('#quality-status').textContent(), /tryb zgodności/);
    await limited.close(); result.checks.push('missing float buffers falls back to Gerstner');
    console.log(JSON.stringify(result, null, 2));
  } catch (error) { result.failure = error.message; console.error(error); process.exitCode = 1; }
  finally {
    await browser.close();
    await writeFile(new URL('browser-report.json', output), JSON.stringify(report, null, 2));
  }
}
await writeFile(new URL('browser-report.json', output), JSON.stringify(report, null, 2));
