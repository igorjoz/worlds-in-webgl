import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { launchBrowser, installProbe } from './browser-support.mjs';
const browser = await launchBrowser();
try {
  const page = await browser.newPage({ reducedMotion: 'reduce', viewport: { width: 1920, height: 1080 } });
  await installProbe(page);
  await page.goto(process.env.OCEAN_TEST_URL || 'http://127.0.0.1:4173/pelagia/');
  await page.locator('#loading').waitFor({ state: 'hidden', timeout: 90000 });
  await page.evaluate(async () => {
    await document.fonts.load('48px "Cormorant Garamond"', 'Zażółć gęślą jaźń');
    await document.fonts.load('italic 48px "Cormorant Garamond"', 'światłem');
    await document.fonts.ready;
  });
  const captures = [];
  for (const [width, height] of [[1920, 1080], [2560, 1440]]) {
    await page.setViewportSize({ width, height });
    for (const profile of ['economy', 'standard', 'realistic']) {
      await page.locator('#quality').selectOption(profile);
      await page.waitForTimeout(700);
      const time = await page.evaluate(() => window.__oceanProbe.time);
      assert.equal(time, 0, 'comparison captures must share simulation time and camera');
      const path = `test-results/comparison-${profile}-${height}p.png`;
      await page.screenshot({ path });
      captures.push({ path, profile, time, width, height });
    }
  }
  await page.locator('#quality').selectOption('realistic');
  await page.locator('#interface-toggle').click();
  // A screenshot of the canvas via the browser, including tone mapping and bloom.
  await page.locator('#interface-toggle').evaluate(el => el.style.visibility = 'hidden');
  await page.waitForTimeout(500);
  await page.screenshot({ path: 'test-results/ocean-clean.png' });
  const mobile = await browser.newPage({ reducedMotion: 'reduce', viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  await mobile.goto(process.env.OCEAN_TEST_URL || 'http://127.0.0.1:4173/pelagia/');
  await mobile.locator('#loading').waitFor({ state: 'hidden', timeout: 90000 });
  assert.equal(await mobile.locator('#quality-status').getAttribute('data-profile'), 'economy');
  await mobile.screenshot({ path: 'test-results/comparison-mobile.png' });
  await mobile.setViewportSize({ width: 844, height: 390 });
  await mobile.screenshot({ path: 'test-results/comparison-mobile-landscape.png' });
  await writeFile('test-results/comparison.json', JSON.stringify(captures, null, 2));
  console.log('Captured six profiles at time=0, clean ocean and mobile layouts.');
} finally { await browser.close(); }
