import { OCEAN, SPECTRUM } from './config';

export interface SpectralBand {
  length: number; minWave: number; maxWave: number; rms: number; heightLimit: number; fade: number;
}

/** Stable noise keyed by signed wave vector: common modes survive FFT resizing. */
function randomAt(x: number, y: number, salt: number) {
  let hash = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(salt, 1442695041);
  hash = Math.imul(hash ^ (hash >>> 13), 1274126177);
  return ((hash ^ (hash >>> 16)) >>> 0) / 4294967296;
}

export function createSpectrum(size: number, band: SpectralBand, seed: number = SPECTRUM.seed) {
  if (size < 2 || (size & (size - 1))) throw new Error('FFT size must be a power of two.');
  const initial = new Float64Array(size * size * 2);
  const windLength = SPECTRUM.windSpeed ** 2 / OCEAN.gravity;
  let energy = 0;
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const nx = x < size / 2 ? x : x - size;
    const ny = y < size / 2 ? y : y - size;
    const kx = 2 * Math.PI * nx / band.length;
    const ky = 2 * Math.PI * ny / band.length;
    const k = Math.hypot(kx, ky);
    const wavelength = k ? 2 * Math.PI / k : Infinity;
    // Nyquist axes must be zero for the odd horizontal-displacement multiplier
    // to preserve Hermitian symmetry (and hence real spatial displacements).
    if (!k || x === size / 2 || y === size / 2 || wavelength < band.minWave || wavelength > band.maxWave) continue;
    const direction = (kx * SPECTRUM.wind[0] + ky * SPECTRUM.wind[1]) / k;
    const phillips = Math.exp(-1 / (k * windLength) ** 2) / k ** 4 * direction ** 2
      * Math.exp(-((k * 0.07) ** 2)) * (direction < 0 ? 0.18 : 1);
    const radius = Math.sqrt(-2 * Math.log(Math.max(1e-9, randomAt(nx, ny, seed))));
    const angle = 2 * Math.PI * randomAt(nx, ny, seed + 1);
    const scale = Math.sqrt(phillips * 0.5) * radius;
    const i = (y * size + x) * 2;
    initial[i] = Math.cos(angle) * scale;
    initial[i + 1] = Math.sin(angle) * scale;
    energy += scale * scale;
  }
  // Fourier series coefficients, not a discretized image: the inverse transform
  // is deliberately unnormalized, independent of the chosen FFT resolution.
  const scale = energy ? band.rms / Math.sqrt(2 * energy) : 0;
  const data = new Float32Array(size * size * 4);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const i = (y * size + x) * 4;
    const a = (y * size + x) * 2;
    const b = (((size - y) % size) * size + (size - x) % size) * 2;
    data[i] = initial[a] * scale;
    data[i + 1] = initial[a + 1] * scale;
    data[i + 2] = initial[b] * scale;
    data[i + 3] = initial[b + 1] * scale;
  }
  return data;
}

/** Unnormalized radix-2 inverse, also used as an independent GPU test oracle. */
export function inverseFFT(input: Float64Array) {
  const n = input.length / 2;
  if (n < 2 || (n & (n - 1))) throw new Error('FFT size must be a power of two.');
  const output = input.slice();
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) for (let c = 0; c < 2; c++) [output[2 * i + c], output[2 * j + c]] = [output[2 * j + c], output[2 * i + c]];
  }
  for (let span = 2; span <= n; span *= 2) for (let base = 0; base < n; base += span) {
    for (let j = 0; j < span / 2; j++) {
      const angle = 2 * Math.PI * j / span;
      const a = (base + j) * 2;
      const b = (base + j + span / 2) * 2;
      const re = output[b] * Math.cos(angle) - output[b + 1] * Math.sin(angle);
      const im = output[b] * Math.sin(angle) + output[b + 1] * Math.cos(angle);
      const ar = output[a], ai = output[a + 1];
      output[a] = ar + re; output[a + 1] = ai + im;
      output[b] = ar - re; output[b + 1] = ai - im;
    }
  }
  return output;
}
