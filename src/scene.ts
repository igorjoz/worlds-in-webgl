import {
  ACESFilmicToneMapping, CubeCamera, HalfFloatType, LinearMipmapLinearFilter, MathUtils, PerspectiveCamera,
  Scene, SRGBColorSpace, UnsignedByteType, Vector2, Vector3, WebGLCubeRenderTarget, WebGLRenderer,
} from 'three';
import { Sky } from 'three/addons/objects/Sky.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { CAMERA, QUALITY, SUN, type Quality, type QualitySelection } from './config';
import { AutoQuality } from './auto-quality';
import { CameraRig } from './camera';
import { supportsFFT } from './fft';
import { createOcean, type OceanEngine } from './ocean';

export interface QualityState { selected: QualitySelection; active: Quality; scale: number; fftAvailable: boolean }

export function createScene(canvas: HTMLCanvasElement) {
  const context = canvas.getContext('webgl2', { antialias: true, alpha: false, powerPreference: 'high-performance' });
  if (!context) throw new Error('WebGL2 jest niedostępne. Możesz podziwiać statyczny widok lub włączyć akcelerację sprzętową i spróbować ponownie.');
  const renderer = new WebGLRenderer({ canvas, context, antialias: true, alpha: false });
  renderer.outputColorSpace = SRGBColorSpace;
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.70;
  // Make shader initialization failures recoverable instead of silently showing black water.
  renderer.debug.onShaderError = (_gl, _program, vertex, fragment) => {
    throw new Error(`Nie udało się uruchomić shadera oceanu: ${context.getShaderInfoLog(vertex) || context.getShaderInfoLog(fragment) || 'błąd kompilacji'}`);
  };
  const scene = new Scene();
  const camera = new PerspectiveCamera(CAMERA.fieldOfView, 1, CAMERA.near, CAMERA.far);
  const rig = new CameraRig(camera);
  const sunDirection = new Vector3().setFromSphericalCoords(1, MathUtils.degToRad(90 - SUN.elevation), MathUtils.degToRad(SUN.azimuth));
  const sky = new Sky();
  sky.scale.setScalar(100000);
  const skyUniforms = sky.material.uniforms;
  skyUniforms.turbidity.value = 5.8;
  skyUniforms.rayleigh.value = 2.3;
  skyUniforms.mieCoefficient.value = 0.004;
  skyUniforms.mieDirectionalG.value = 0.78;
  skyUniforms.sunPosition.value.copy(sunDirection);
  skyUniforms.cloudCoverage.value = 0.16;
  skyUniforms.cloudDensity.value = 0.24;
  scene.add(sky);
  let fftAvailable = supportsFFT(renderer);
  const environment = new WebGLCubeRenderTarget(256, {
    type: fftAvailable ? HalfFloatType : UnsignedByteType, generateMipmaps: true, minFilter: LinearMipmapLinearFilter,
  });
  const cubeCamera = new CubeCamera(1, CAMERA.far, environment);
  const mobile = matchMedia('(max-width: 660px), (pointer: coarse)').matches;
  let selected: QualitySelection = 'auto';
  let quality: Quality = fftAvailable && !mobile ? 'standard' : 'economy';
  let scale = 1;
  let ocean: OceanEngine | undefined;
  let composer: EffectComposer | undefined;
  let width = 1, height = 1;
  let paused = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let time = 0;
  let lastTimestamp: number | undefined;
  let frame = 0;
  let stopped = false;
  let disposed = false;
  const auto = new AutoQuality();

  function status(): QualityState { return { selected, active: quality, scale, fftAvailable }; }
  function announceQuality() {
    canvas.dispatchEvent(new CustomEvent<QualityState>('qualitychange', { detail: status() }));
  }
  function render() {
    if (composer) composer.render();
    else renderer.render(scene, camera);
  }
  function schedule() {
    if (!frame && !stopped && !disposed && !document.hidden) frame = requestAnimationFrame(draw);
  }
  function configureSize() {
    width = Math.max(1, canvas.clientWidth); height = Math.max(1, canvas.clientHeight);
    const ratio = Math.min(window.devicePixelRatio || 1, QUALITY[quality].pixelRatio) * scale;
    renderer.setPixelRatio(ratio); renderer.setSize(width, height, false);
    camera.aspect = width / height; camera.updateProjectionMatrix();
    if (composer) { composer.setPixelRatio(ratio); composer.setSize(width, height); }
  }
  function resize() { configureSize(); auto.reset(); schedule(); }
  function disposeComposer() {
    composer?.passes.forEach(pass => pass.dispose()); composer?.dispose(); composer = undefined;
  }
  function setProfile(next: Quality) {
    next = !fftAvailable && next !== 'economy' ? 'economy' : next;
    if (ocean && next === quality) return;
    let replacement: OceanEngine | undefined;
    try {
      replacement = createOcean(renderer, environment.texture, sunDirection, next, time);
      renderer.compile(replacement.mesh, camera, scene);
    } catch (error) {
      // Release partially constructed engines before falling back. Failed FFT
      // support is sticky for this session, so Auto never repeatedly retries it.
      replacement?.dispose();
      if (next === 'economy') throw error;
      fftAvailable = false;
      next = 'economy';
      replacement = createOcean(renderer, environment.texture, sunDirection, next, time);
    }
    if (ocean) { scene.remove(ocean.mesh); ocean.dispose(); }
    ocean = replacement; scene.add(ocean.mesh); quality = next;
    disposeComposer();
    if (QUALITY[quality].bloom) {
      composer = new EffectComposer(renderer);
      composer.addPass(new RenderPass(scene, camera));
      composer.addPass(new UnrealBloomPass(new Vector2(width, height), 0.025, 0.25, 3.0));
      composer.addPass(new OutputPass());
    }
    configureSize();
  }
  function setQuality(next: QualitySelection) {
    selected = next; scale = 1; auto.reset();
    setProfile(next === 'auto' ? (fftAvailable && !mobile ? 'standard' : 'economy') : next);
    configureSize(); announceQuality(); schedule();
  }
  function draw(timestamp: number) {
    frame = 0;
    if (stopped || disposed || document.hidden) return;
    const frameMs = lastTimestamp === undefined ? 0 : timestamp - lastTimestamp;
    const delta = Math.min(frameMs / 1000, 0.1);
    lastTimestamp = timestamp;
    if (!paused) {
      time += delta;
      rig.update(time, delta, true);
      ocean?.update(time, delta);
    }
    render();
    if (!paused && selected === 'auto' && frameMs > 0) {
      const adjustment = auto.sample(frameMs, quality, scale, fftAvailable && !mobile);
      if (adjustment) {
        scale = adjustment.scale;
        setProfile(adjustment.quality);
        configureSize(); announceQuality();
        lastTimestamp = undefined;
      }
    }
    if (!paused) schedule();
    else lastTimestamp = undefined;
  }
  function stop() { stopped = true; cancelAnimationFrame(frame); frame = 0; lastTimestamp = undefined; }
  function onVisibility() {
    cancelAnimationFrame(frame); frame = 0; lastTimestamp = undefined; auto.reset();
    if (!document.hidden) schedule();
  }
  const observer = new ResizeObserver(resize);
  function dispose() {
    if (disposed) return;
    stop(); disposed = true; observer.disconnect();
    document.removeEventListener('visibilitychange', onVisibility);
    ocean?.dispose(); sky.geometry.dispose(); sky.material.dispose(); environment.dispose();
    disposeComposer(); renderer.dispose();
  }
  try {
    // Sky and water use the same frozen atmosphere. Rebuild once, never per frame.
    skyUniforms.showSunDisc.value = 0; cubeCamera.update(renderer, scene); skyUniforms.showSunDisc.value = 1;
    rig.update(0, 0, false);
    setProfile(quality);
    observer.observe(canvas);
    document.addEventListener('visibilitychange', onVisibility);
    render();
    if (!paused) schedule();
  } catch (error) { dispose(); throw error; }
  return {
    get paused() { return paused; },
    get qualityState() { return status(); },
    setPaused(value: boolean) {
      if (value === paused) return;
      paused = value; lastTimestamp = undefined; auto.reset();
      cancelAnimationFrame(frame); frame = 0;
      if (!paused) schedule();
    },
    setQuality,
    setPointer(x: number, y: number) { if (!paused) rig.setPointer(x, y); },
    stop, dispose,
  };
}
export type OceanScene = ReturnType<typeof createScene>;
