export type Quality = 'economy' | 'standard' | 'realistic';
export type QualitySelection = 'auto' | Quality;

export const QUALITY = {
  economy: { pixelRatio: 1, angularSegments: 160, radialSegments: 144, bloom: false, fftSize: 0, cascades: 0 },
  standard: { pixelRatio: 1.25, angularSegments: 256, radialSegments: 224, bloom: false, fftSize: 128, cascades: 2 },
  realistic: { pixelRatio: 1.5, angularSegments: 384, radialSegments: 288, bloom: true, fftSize: 256, cascades: 3 },
} as const;

export const QUALITY_LABEL: Record<Quality, string> = {
  economy: 'Oszczędna', standard: 'Standardowa', realistic: 'Realistyczna',
};

export const OCEAN = {
  radius: 16000, fadeStart: 7000, fadeEnd: 14000,
  waves: [
    { direction: [1, 0.28], steepness: 0.24, wavelength: 38 },
    { direction: [-0.45, 1], steepness: 0.17, wavelength: 22 },
    { direction: [0.7, -0.7], steepness: 0.12, wavelength: 12 },
    { direction: [-0.8, -0.3], steepness: 0.08, wavelength: 7 },
  ],
  gravity: 9.81,
} as const;

export const SPECTRUM = {
  seed: 1627, wind: [0.94, 0.34], windSpeed: 10, choppiness: 0.85,
  // Non-overlapping wavelength bands in metres. RMS controls energy; the soft
  // height limits are also used by the GPU and give a hard camera clearance.
  bands: [
    { length: 768, minWave: 32, maxWave: 768, rms: 0.85, heightLimit: 2.8, fade: 2400 },
    { length: 128, minWave: 3, maxWave: 32, rms: 0.21, heightLimit: 0.7, fade: 180 },
    { length: 24, minWave: 0.35, maxWave: 3, rms: 0.045, heightLimit: 0.18, fade: 32 },
  ],
} as const;

export const GERSTNER_MAX_HEIGHT = OCEAN.waves.reduce(
  (height, wave) => height + wave.steepness * wave.wavelength / (2 * Math.PI), 0,
);
export const FFT_MAX_HEIGHT = SPECTRUM.bands.reduce((sum, band) => sum + band.heightLimit, 0);
export const MAX_WAVE_HEIGHT = Math.max(GERSTNER_MAX_HEIGHT, FFT_MAX_HEIGHT);
export const CAMERA = {
  height: MAX_WAVE_HEIGHT + 2.8, bobAmplitude: 0.28, fieldOfView: 54, near: 0.5, far: 200000,
} as const;
export const SUN = { elevation: 2.2, azimuth: 168 } as const;
