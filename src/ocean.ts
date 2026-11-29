import { CubeTexture, DataTexture, LinearMipmapLinearFilter, Mesh, RepeatWrapping, RGBAFormat, ShaderMaterial,
  Vector2, Vector3, Vector4, type WebGLRenderer } from 'three';
import { OCEAN, QUALITY, type Quality } from './config';
import { SpectralOcean } from './fft';
import { createOceanGeometry } from './geometry';
import vertexShader from './shaders/ocean.vert.glsl?raw';
import fragmentShader from './shaders/ocean.frag.glsl?raw';

/** A small periodic, deterministic normal texture. Generated locally; no requests. */
function microNormals() {
  const size = 128;
  const heights = new Float32Array(size * size);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    let value = 0;
    for (let i = 1; i <= 12; i++) {
      const a = (i * 17 % 13) - 6, b = (i * 7 % 11) - 5;
      value += Math.sin((a * x + b * y) * Math.PI * 2 / size + i * 2.399) / Math.sqrt(i);
    }
    heights[y * size + x] = value;
  }
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const at = (dx: number, dy: number) => heights[((y + dy + size) % size) * size + (x + dx + size) % size];
    const i = (y * size + x) * 4;
    data[i] = Math.round(128 + (at(1, 0) - at(-1, 0)) * 32);
    data[i + 1] = Math.round(128 + (at(0, 1) - at(0, -1)) * 32);
    data[i + 2] = Math.round(128 + at(0, 0) * 20);
    data[i + 3] = 255;
  }
  const texture = new DataTexture(data, size, size, RGBAFormat);
  texture.wrapS = texture.wrapT = RepeatWrapping;
  texture.generateMipmaps = true;
  texture.minFilter = LinearMipmapLinearFilter;
  texture.needsUpdate = true;
  return texture;
}

export function createOcean(renderer: WebGLRenderer, environment: CubeTexture, sunDirection: Vector3, quality: Quality, time: number) {
  const profile = QUALITY[quality];
  let spectral: SpectralOcean | undefined;
  const micro = microNormals();
  const geometry = createOceanGeometry(quality);
  const material = new ShaderMaterial({
    defines: { CASCADES: profile.cascades }, vertexShader, fragmentShader,
    uniforms: {
      uTime: { value: time }, uEnvironment: { value: environment }, uSunDirection: { value: sunDirection },
      uWaves: { value: OCEAN.waves.map(wave => new Vector4(...wave.direction, wave.steepness, wave.wavelength)) },
      uGravity: { value: OCEAN.gravity }, uFade: { value: [OCEAN.fadeStart, OCEAN.fadeEnd] },
      uBands: { value: [new Vector2(1, 1), new Vector2(1, 1), new Vector2(1, 1)] },
      uDisplacement0: { value: null }, uDisplacement1: { value: null }, uDisplacement2: { value: null },
      uNormal0: { value: null }, uNormal1: { value: null }, uNormal2: { value: null }, uMicro: { value: micro },
    },
  });
  const mesh = new Mesh(geometry, material);
  mesh.frustumCulled = false;
  const dispose = () => { spectral?.dispose(); geometry.dispose(); material.dispose(); micro.dispose(); };
  try {
    if (profile.cascades) {
      spectral = new SpectralOcean(renderer, profile.fftSize, profile.cascades);
      spectral.update(time, 0, true);
      spectral.bind(material.uniforms);
    }
  } catch (error) { dispose(); throw error; }
  return {
    mesh,
    update(time: number, delta: number) {
      material.uniforms.uTime.value = time;
      spectral?.update(time, delta);
      spectral?.bind(material.uniforms);
    },
    dispose,
  };
}
export type OceanEngine = ReturnType<typeof createOcean>;
export { createOceanGeometry } from './geometry';
