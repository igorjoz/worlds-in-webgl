import assert from 'node:assert/strict';
import test from 'node:test';
import { FFT_MAX_HEIGHT, SPECTRUM } from '../src/config';
import { createSpectrum, inverseFFT } from '../src/spectrum';
import { AutoQuality } from '../src/auto-quality';

for (const n of [2, 4, 8, 16]) {
  test(`inverse FFT ${n}: matches direct complex DFT`, () => {
    const input = Float64Array.from({ length: 2 * n }, (_, i) => Math.sin(i * 1.37));
    const fft = inverseFFT(input);
    for (let x = 0; x < n; x++) {
      let re = 0, im = 0;
      for (let k = 0; k < n; k++) {
        const angle = 2 * Math.PI * k * x / n;
        re += input[2 * k] * Math.cos(angle) - input[2 * k + 1] * Math.sin(angle);
        im += input[2 * k] * Math.sin(angle) + input[2 * k + 1] * Math.cos(angle);
      }
      assert.ok(Math.abs(fft[2 * x] - re) < 1e-10);
      assert.ok(Math.abs(fft[2 * x + 1] - im) < 1e-10);
    }
  });
}

test('Phillips coefficients are deterministic, finite, band limited and mirror-addressed', () => {
  for (const size of [128, 256]) for (const band of SPECTRUM.bands) {
    const data = createSpectrum(size, band);
    assert.deepEqual(data, createSpectrum(size, band));
    let energy = 0;
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      const i = (y * size + x) * 4;
      const mirror = (((size - y) % size) * size + (size - x) % size) * 4;
      assert.equal(data[i + 2], data[mirror]);
      assert.equal(data[i + 3], data[mirror + 1]);
      assert.ok(Number.isFinite(data[i]));
      if (data[i] || data[i + 1]) {
        const nx = x < size / 2 ? x : x - size, ny = y < size / 2 ? y : y - size;
        const wavelength = band.length / Math.hypot(nx, ny);
        assert.ok(wavelength >= band.minWave && wavelength <= band.maxWave);
      }
      energy += data[i] ** 2 + data[i + 1] ** 2;
      if (x === size / 2 || y === size / 2) assert.equal(data[i], 0);
    }
    assert.ok(Math.abs(Math.sqrt(2 * energy) - band.rms) < 1e-6);
  }
});

test('time evolution is Hermitian and horizontal complex packing produces real fields', () => {
  const n = 8;
  const band = { length: 128, minWave: 2, maxWave: 128, rms: 1, heightLimit: 3, fade: 100 };
  const data = createSpectrum(n, band);
  for (const time of [0, 1.27, 120]) {
    const heights = new Float64Array(n * n * 2);
    const packed = new Float64Array(n * n * 2);
    const xs = new Float64Array(n * n * 2), zs = new Float64Array(n * n * 2);
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      const i = (y * n + x) * 4, j = (y * n + x) * 2;
      const kx = 2 * Math.PI * (x < n / 2 ? x : x - n) / band.length;
      const kz = 2 * Math.PI * (y < n / 2 ? y : y - n) / band.length;
      const k = Math.hypot(kx, kz), phase = Math.sqrt(9.81 * k) * time;
      const c = Math.cos(phase), s = Math.sin(phase);
      const re = data[i] * c - data[i + 1] * s + data[i + 2] * c - data[i + 3] * s;
      const im = data[i] * s + data[i + 1] * c - data[i + 2] * s - data[i + 3] * c;
      heights[j] = re; heights[j + 1] = im;
      xs[j] = k ? im * kx / k : 0; xs[j + 1] = k ? -re * kx / k : 0;
      zs[j] = k ? im * kz / k : 0; zs[j + 1] = k ? -re * kz / k : 0;
      packed[j] = xs[j] - zs[j + 1]; packed[j + 1] = xs[j + 1] + zs[j];
    }
    // A direct 2D DFT, independent of the production butterfly addressing.
    for (const [x, y] of [[0, 0], [2, 3], [7, 7]]) {
      const sum = (input: Float64Array) => {
        let re = 0, im = 0;
        for (let ky = 0; ky < n; ky++) for (let kx = 0; kx < n; kx++) {
          const angle = 2 * Math.PI * (kx * x + ky * y) / n, i = (ky * n + kx) * 2;
          re += input[i] * Math.cos(angle) - input[i + 1] * Math.sin(angle);
          im += input[i] * Math.sin(angle) + input[i + 1] * Math.cos(angle);
        }
        return [re, im];
      };
      assert.ok(Math.abs(sum(heights)[1]) < 1e-6);
      assert.ok(Math.abs(sum(xs)[1]) < 1e-6);
      assert.ok(Math.abs(sum(zs)[1]) < 1e-6);
      assert.ok(Math.abs(sum(packed)[0] - sum(xs)[0]) < 1e-6);
      assert.ok(Math.abs(sum(packed)[1] - sum(zs)[0]) < 1e-6);
    }
  }
});

test('soft height limits remain bounded for all finite input magnitudes', () => {
  let upper = 0;
  for (const band of SPECTRUM.bands) {
    for (const value of [-1e6, -40, -1, 0, 0.5, 40, 1e6]) {
      const height = value / Math.sqrt(1 + (value / band.heightLimit) ** 2);
      assert.ok(Math.abs(height) <= band.heightLimit);
    }
    upper += band.heightLimit;
  }
  assert.equal(upper, FFT_MAX_HEIGHT);
});

test('Auto reduces resolution before FFT quality, promotes with headroom, respects fallback', () => {
  const controller = new AutoQuality();
  const next = (ms: number, quality: 'standard' | 'economy', scale: number, available = true) => {
    for (let i = 0; i < 2000; i++) {
      const result = controller.sample(ms, quality, scale, available);
      if (result) return result;
    }
  };
  assert.deepEqual(next(50, 'standard', 1), { quality: 'standard', scale: 0.85 });
  assert.deepEqual(next(50, 'standard', 0.55), { quality: 'economy', scale: 1 });
  const fresh = new AutoQuality();
  let promoted;
  for (let i = 0; i < 700; i++) promoted = fresh.sample(16.7, 'standard', 1, true) ?? promoted;
  assert.deepEqual(promoted, { quality: 'realistic', scale: 1 });
  const fallback = new AutoQuality();
  for (let i = 0; i < 2000; i++) assert.equal(fallback.sample(16.7, 'economy', 1, false), undefined);
});

test('Auto rejects invalid samples and cannot oscillate immediately after degradation', () => {
  const controller = new AutoQuality();
  for (const value of [NaN, Infinity, -5, 0]) assert.equal(controller.sample(value, 'standard', 1, true), undefined);
  let degraded;
  for (let i = 0; i < 200; i++) degraded = controller.sample(50, 'standard', 1, true) ?? degraded;
  assert.ok(degraded);
  for (let i = 0; i < 1200; i++) assert.equal(controller.sample(16.7, 'standard', 0.85, true), undefined);
});
