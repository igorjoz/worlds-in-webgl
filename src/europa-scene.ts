import { ACESFilmicToneMapping, MathUtils, PerspectiveCamera, SRGBColorSpace, Vector2, Vector3, WebGLRenderer } from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { AutoQuality } from './auto-quality';
import type { Quality, QualitySelection } from './config';
import { europaCamera, HERO_FRAME, REVEAL_END } from './europa-shot';
import { createEuropaWorld, EUROPA_QUALITY } from './europa-world';
import type { SceneQualityState } from './scene-view';

export function createEuropaScene(canvas: HTMLCanvasElement, onError: (error: unknown) => void) {
  const context = canvas.getContext('webgl2', { antialias: true, alpha: false, powerPreference: 'high-performance' });
  if (!context) throw new Error('WebGL2 jest niedostępne. Scena jest dostępna jako statyczny widok.');

  const renderer = new WebGLRenderer({ canvas, context, antialias: true, alpha: false });
  renderer.outputColorSpace = SRGBColorSpace;
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;
  renderer.debug.onShaderError = (_gl, _program, vertex, fragment) => {
    throw new Error(`Błąd shadera Europy: ${context.getShaderInfoLog(vertex) || context.getShaderInfoLog(fragment) || 'błąd kompilacji'}`);
  };

  const mobile = matchMedia('(max-width: 660px), (pointer: coarse)').matches;
  const initialQuality = mobile ? 'economy' : 'standard';
  const world = createEuropaWorld(initialQuality);
  const camera = new PerspectiveCamera(49, 1, 0.18, 220);
  const target = new Vector3();
  const look = new Vector2();
  const smoothedLook = new Vector2();
  const auto = new AutoQuality();
  let selected: QualitySelection = 'auto';
  let quality: Quality = initialQuality;
  let scale = 1;
  let paused = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let intro = !paused;
  let lightOn = true;
  let time = paused ? HERO_FRAME : 0;
  let ready = false;
  let canBloom = context.getExtension('EXT_color_buffer_float') !== null;
  let composer: EffectComposer | undefined;
  let lastTimestamp: number | undefined;
  let frame = 0;
  let stopped = false;
  let disposed = false;

  function qualityState(): SceneQualityState { return { selected, active: quality, scale }; }

  function configureSize() {
    const width = Math.max(1, canvas.clientWidth);
    const height = Math.max(1, canvas.clientHeight);
    const profile = EUROPA_QUALITY[quality];
    const pixelRatio = Math.min(window.devicePixelRatio || 1, profile.pixelRatio,
      Math.sqrt(profile.maxPixels / (width * height))) * scale;
    renderer.setPixelRatio(pixelRatio);
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.fov = europaCamera(time, camera.aspect, camera.position, target);
    camera.updateProjectionMatrix();
    world.setPointScale(height * pixelRatio / (2 * Math.tan(MathUtils.degToRad(camera.fov / 2))));
    composer?.setPixelRatio(pixelRatio);
    composer?.setSize(width, height);
  }

  function disposeComposer() {
    composer?.passes.forEach(pass => pass.dispose());
    composer?.dispose();
    composer = undefined;
  }

  function configureComposer() {
    const enabled = canBloom && EUROPA_QUALITY[quality].bloom;
    if (!enabled) disposeComposer();
    else if (!composer) {
      composer = new EffectComposer(renderer);
      composer.addPass(new RenderPass(world.scene, camera));
      composer.addPass(new UnrealBloomPass(new Vector2(1, 1), 0.53, 0.37, 0.43));
      composer.addPass(new OutputPass());
    }
  }

  function render(delta: number) {
    smoothedLook.lerp(look, 1 - Math.exp(-delta * 3.5));
    europaCamera(time, camera.aspect, camera.position, target);
    target.sub(camera.position).normalize();
    const lookStrength = intro ? MathUtils.lerp(0.16, 1, MathUtils.smoothstep(time, 6.2, REVEAL_END)) : 1;
    const yaw = Math.atan2(target.x, -target.z) + smoothedLook.x * 0.56 * lookStrength;
    const pitch = Math.asin(target.y) + smoothedLook.y * 0.51 * lookStrength;
    target.set(Math.sin(yaw), Math.tan(pitch), -Math.cos(yaw)).add(camera.position);
    camera.lookAt(target);
    camera.getWorldDirection(world.aim);
    world.setTime(time);
    if (composer) {
      try {
        composer.render();
        return;
      } catch {
        // The direct pass also exposes shader failures unrelated to postprocessing.
        canBloom = false;
        disposeComposer();
        renderer.setRenderTarget(null);
      }
    }
    renderer.render(world.scene, camera);
  }

  function setIntro(value: boolean) {
    if (intro === value) return;
    intro = value;
    canvas.dispatchEvent(new Event('introchange'));
  }

  function schedule() {
    if (!frame && !stopped && !disposed && !document.hidden) frame = requestAnimationFrame(draw);
  }

  function applyProfile(next: Quality, nextScale: number) {
    if (quality !== next) world.setProfile(next);
    quality = next;
    scale = nextScale;
    configureComposer();
    configureSize();
    canvas.dispatchEvent(new CustomEvent('qualitychange', { detail: qualityState() }));
  }

  function draw(timestamp: number) {
    frame = 0;
    if (stopped || disposed || document.hidden) return;
    const frameMs = lastTimestamp === undefined ? 0 : timestamp - lastTimestamp;
    const advancing = ready && !paused;
    const delta = advancing ? Math.min(frameMs / 1000, 0.25) : 0;
    lastTimestamp = advancing ? timestamp : undefined;
    time += delta;
    if (intro && time >= REVEAL_END) setIntro(false);
    try {
      render(delta);
      if (advancing && selected === 'auto') {
        const adjustment = auto.sample(frameMs, quality, scale, !mobile);
        if (adjustment) {
          applyProfile(adjustment.quality, adjustment.scale);
          lastTimestamp = undefined;
        }
      }
      if (advancing && !paused) schedule();
    } catch (error) {
      onError(error);
    }
  }

  function cancelFrame() {
    cancelAnimationFrame(frame);
    frame = 0;
    lastTimestamp = undefined;
  }
  function stop() { stopped = true; cancelFrame(); }
  function onVisibility() { cancelFrame(); auto.reset(); schedule(); }
  const observer = new ResizeObserver(() => { configureSize(); auto.reset(); schedule(); });

  function dispose() {
    if (disposed) return;
    stop();
    disposed = true;
    observer.disconnect();
    document.removeEventListener('visibilitychange', onVisibility);
    disposeComposer();
    world.dispose();
    renderer.dispose();
  }

  try {
    configureComposer();
    configureSize();
    render(0);
    observer.observe(canvas);
    document.addEventListener('visibilitychange', onVisibility);
  } catch (error) {
    dispose();
    throw error;
  }

  function setLook(x: number, y: number) {
    if (!paused) look.set(MathUtils.clamp(x, -1, 1), MathUtils.clamp(y, -1, 1));
  }

  function setPaused(value: boolean) {
    if (value === paused) return;
    paused = value;
    auto.reset();
    cancelFrame();
    if (!paused) schedule();
    canvas.dispatchEvent(new Event('pausechange'));
  }

  function seek(value: number, playIntro: boolean) {
    time = value;
    look.set(0, 0);
    smoothedLook.set(0, 0);
    setIntro(playIntro);
    auto.reset();
    cancelFrame();
    schedule();
  }

  return {
    get intro() { return intro; },
    get paused() { return paused; },
    get qualityState() { return qualityState(); },
    get lightOn() { return lightOn; },
    start() {
      ready = true;
      if (!paused) schedule();
    },
    skipIntro() { if (intro) seek(HERO_FRAME, false); },
    replayIntro() {
      seek(0, true);
      setPaused(false);
    },
    setPaused,
    setQuality(value: QualitySelection) {
      selected = value;
      auto.reset();
      applyProfile(value === 'auto' ? initialQuality : value, 1);
      schedule();
    },
    setLook,
    moveLook(x: number, y: number) { setLook(look.x + x, look.y + y); },
    setLight(value: boolean) {
      lightOn = value;
      world.setLight(value);
      schedule();
    },
    stop,
    dispose,
  };
}
