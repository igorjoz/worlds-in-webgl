import type { Quality, QualitySelection } from './config';
import { bindUI, element, showError, type ViewControls } from './ui';

export interface SceneQualityState {
  selected: QualitySelection;
  active: Quality;
  scale: number;
  fftAvailable?: boolean;
}

export interface SceneView {
  readonly paused: boolean;
  readonly qualityState: SceneQualityState;
  setPaused(value: boolean): void;
  setQuality(value: QualitySelection): void;
  stop(): void;
  dispose(): void;
}

interface MountOptions<T extends SceneView> {
  create(canvas: HTMLCanvasElement, onError: (error: unknown) => void): T;
  qualityTitle(state: SceneQualityState): string;
  onReady?(scene: T): void;
  bindInput?(canvas: HTMLCanvasElement, scene: T, controls: ViewControls): void;
}

export function mountScene<T extends SceneView>(canvas: HTMLCanvasElement, options: MountOptions<T>) {
  const lifetime = new AbortController();
  const loading = element('loading');
  let scene: T | undefined;
  let unbindUI: (() => void) | undefined;
  let startupFrame = 0;
  let startupTimer = 0;
  let loadingTimer = 0;

  function bind(scene?: T) {
    unbindUI?.();
    unbindUI = bindUI(canvas, scene, options.qualityTitle, (controls) => {
      if (scene) options.bindInput?.(canvas, scene, controls);
    });
  }

  function fail(error: unknown) {
    const active = document.activeElement;
    const restoreFocus = active === canvas || active?.closest('.controls, [data-scene-control]');
    window.clearTimeout(loadingTimer);
    scene?.dispose();
    scene = undefined;
    bind();
    showError(canvas, error instanceof Error ? error.message : 'Wystąpił problem podczas uruchamiania sceny.');
    if (restoreFocus) element('retry').focus();
  }

  function dispose() {
    cancelAnimationFrame(startupFrame);
    window.clearTimeout(startupTimer);
    window.clearTimeout(loadingTimer);
    lifetime.abort();
    unbindUI?.();
    scene?.dispose();
    scene = undefined;
  }

  element('retry').addEventListener('click', () => location.reload(), { signal: lifetime.signal });

  canvas.addEventListener('webglcontextlost', event => {
    event.preventDefault();
    fail(new Error('Utracono połączenie z kartą graficzną. Uruchom scenę ponownie.'));
  }, { signal: lifetime.signal });

  window.addEventListener('pagehide', event => {
    // A page kept in the back/forward cache still owns its scene.
    if (!event.persisted) dispose();
  }, { signal: lifetime.signal });

  // Let the loading state paint before allocating GPU resources.
  startupFrame = requestAnimationFrame(() => {
    startupTimer = window.setTimeout(() => {
      try {
        scene = options.create(canvas, fail);
        bind(scene);
        loading.classList.add('is-ready');
        loadingTimer = window.setTimeout(() => {
          loading.hidden = true;
          if (scene) options.onReady?.(scene);
        }, 750);
      } catch (error) {
        console.warn(error);
        fail(error);
      }
    }, 0);
  });

  return dispose;
}
