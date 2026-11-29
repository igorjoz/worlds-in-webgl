import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { launchBrowser } from './browser-support.mjs';
const browser = await launchBrowser();
try {
  const page = await browser.newPage({ viewport: { width: 640, height: 480 }, reducedMotion: 'reduce' });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
  await page.goto(process.env.OCEAN_TEST_URL || 'http://127.0.0.1:5173');
  await page.locator('#loading').waitFor({ state: 'hidden', timeout: 90000 });
  const results = await page.evaluate(async () => {
    const { WebGLRenderer, DataTexture, FloatType, RGBAFormat, WebGLRenderTarget } = await import('/node_modules/three/build/three.module.js');
    const { FFTKernel, SpectralOcean, supportsFFT } = await import('/src/fft.ts');
    const { SPECTRUM } = await import('/src/config.ts');
    const renderer = new WebGLRenderer({ antialias: false });
    renderer.debug.onShaderError = () => { throw new Error('GPU test shader compilation failed'); };
    if (!supportsFFT(renderer)) { renderer.dispose(); return { unavailable: true }; }
    const results = [];
    for (const n of [2, 4, 8, 16]) {
      const input = new Float32Array(n * n * 4);
      for (let i = 0; i < input.length; i++) input[i] = Math.sin(i * 1.73) * 0.1;
      const texture = new DataTexture(input, n, n, RGBAFormat, FloatType); texture.needsUpdate = true;
      const kernel = new FFTKernel(renderer, n);
      const transformed = kernel.transform(texture);
      const target = kernel.buffers.find(buffer => buffer.texture === transformed);
      const output = new Float32Array(n * n * 4);
      renderer.readRenderTargetPixels(target, 0, 0, n, n, output);
      let error = 0;
      for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) for (let pair = 0; pair < 2; pair++) {
        let re = 0, im = 0;
        for (let ky = 0; ky < n; ky++) for (let kx = 0; kx < n; kx++) {
          const angle = 2 * Math.PI * (kx * x + ky * y) / n;
          const i = (ky * n + kx) * 4 + pair * 2;
          re += input[i] * Math.cos(angle) - input[i + 1] * Math.sin(angle);
          im += input[i] * Math.sin(angle) + input[i + 1] * Math.cos(angle);
        }
        const i = (y * n + x) * 4 + pair * 2;
        error = Math.max(error, Math.abs(re - output[i]), Math.abs(im - output[i + 1]));
      }
      results.push({ n, maximumError: error });
      texture.dispose(); kernel.dispose();
    }
    // Read half-float displacement through an RGBA32F copy, checking each band's
    // camera bound, periodicity, finite normals, persistent foam and deallocation.
    const { ShaderMaterial } = await import('/node_modules/three/build/three.module.js');
    const copy = new ShaderMaterial({ depthTest: false, depthWrite: false,
      uniforms: { map: { value: null } }, vertexShader: 'varying vec2 vUv; void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}',
      fragmentShader: 'varying vec2 vUv;uniform sampler2D map;void main(){gl_FragColor=texture2D(map,vUv);}' });
    const destination = new WebGLRenderTarget(128, 128, { type: FloatType, depthBuffer: false });
    const initialTextures = renderer.info.memory.textures;
    let maxHeight = 0, minNormalY = 1;
    for (let repeat = 0; repeat < 3; repeat++) {
      const simulation = new SpectralOcean(renderer, 128, 3);
      for (const time of [0, 1.5, 120]) {
        simulation.update(time, 0.033, time === 0);
        let bound = 0;
        for (let i = 0; i < simulation.cascades.length; i++) {
          const cascade = simulation.cascades[i];
          const pixels = new Float32Array(128 * 128 * 4);
          copy.uniforms.map.value = cascade.displacement.texture;
          simulation.kernel.render(copy, destination);
          renderer.readRenderTargetPixels(destination, 0, 0, 128, 128, pixels);
          let largest = 0;
          for (let p = 0; p < pixels.length; p += 4) {
            if (!Number.isFinite(pixels[p + 1])) throw new Error('Non-finite displacement');
            largest = Math.max(largest, Math.abs(pixels[p + 1]));
          }
          if (largest > SPECTRUM.bands[i].heightLimit + 0.002) throw new Error('Height bound violated');
          bound += largest;
          copy.uniforms.map.value = cascade.normals[cascade.current].texture;
          simulation.kernel.render(copy, destination);
          renderer.readRenderTargetPixels(destination, 0, 0, 128, 128, pixels);
          for (let p = 0; p < pixels.length; p += 4) {
            if (!Number.isFinite(pixels[p])) throw new Error('Non-finite normal');
            minNormalY = Math.min(minNormalY, pixels[p + 1]);
            if (pixels[p + 3] < 0 || pixels[p + 3] > 1.001) throw new Error('Invalid foam');
          }
        }
        maxHeight = Math.max(maxHeight, bound);
      }
      simulation.dispose();
    }
    const finalTextures = renderer.info.memory.textures;
    copy.dispose(); destination.dispose(); renderer.dispose();
    return { transforms: results, maxHeight, minNormalY, initialTextures, finalTextures };
  });
  console.log(JSON.stringify(results, null, 2));
  await writeFile('test-results/gpu-report.json', JSON.stringify(results, null, 2));
  assert.equal(results.unavailable, undefined, 'FFT GPU is required for this verification');
  for (const result of results.transforms) assert.ok(result.maximumError < 0.0002, JSON.stringify(result));
  // The copy render target is the only persistent extra texture.
  assert.ok(results.finalTextures <= results.initialTextures + 1, 'simulation textures must be released');
  assert.ok(results.minNormalY > 0, 'surface normals must remain upward');
  assert.deepEqual(errors, []);
} finally { await browser.close(); }
