import type { SceneQualityState, SceneView } from './scene-view';
import { QUALITY_LABEL, type QualitySelection } from './config';

export function element<T extends HTMLElement>(id: string) {
  const node = document.getElementById(id);
  if (!node) throw new Error(`Brak elementu interfejsu: ${id}`);
  return node as T;
}
export function showError(canvas: HTMLCanvasElement, message: string) {
  element('loading').hidden = true;
  canvas.hidden = true;
  element(`${canvas.id}-fallback`).hidden = false;
  element('fallback-note').hidden = false;
  element('error-message').textContent = message;
  // Keep the scene readable. Details are available from the About panel.
  element('announcement').textContent = message;
  const status = element('quality-status');
  status.textContent = 'Widok statyczny';
  status.removeAttribute('title');
  for (const key of ['profile', 'scale', 'fft']) delete status.dataset[key];
  document.body.classList.add('has-error');
  for (const control of document.querySelectorAll<HTMLButtonElement | HTMLSelectElement>('.controls button, .controls select, [data-scene-control]')) {
    if (control.id !== 'fullscreen') control.disabled = true;
  }
}
export interface ViewControls {
  signal: AbortSignal;
  announce(text: string): void;
}

export function bindUI(
  canvas: HTMLCanvasElement,
  scene: SceneView | undefined,
  qualityTitle: (state: SceneQualityState) => string,
  bindInput: (controls: ViewControls) => void,
) {
  const controller = new AbortController();
  const { signal } = controller;
  const pause = element<HTMLButtonElement>('pause');
  const quality = element<HTMLSelectElement>('quality');
  const fullscreen = element<HTMLButtonElement>('fullscreen');
  const announce = (text: string) => { element('announcement').textContent = text; };
  function updatePause() {
    const paused = scene?.paused ?? true;
    pause.setAttribute('aria-pressed', String(paused));
    pause.setAttribute('aria-label', paused ? 'Wznów animację' : 'Zatrzymaj animację');
    element('pause-label').textContent = paused ? 'Wznów' : 'Pauza';
    pause.querySelector<SVGElement>('.pause-icon')!.style.display = paused ? 'none' : '';
    pause.querySelector<SVGElement>('.play-icon')!.toggleAttribute('hidden', !paused);
  }
  function updateQuality() {
    if (!scene) return;
    const state = scene.qualityState;
    const status = element('quality-status');
    status.textContent = state.selected === 'auto' ? `Auto · ${QUALITY_LABEL[state.active]}` :
      state.active !== state.selected ? `${QUALITY_LABEL[state.active]} · tryb zgodności` : QUALITY_LABEL[state.active];
    status.dataset.profile = state.active;
    status.dataset.scale = String(state.scale);
    if (state.fftAvailable !== undefined) status.dataset.fft = String(state.fftAvailable);
    status.title = qualityTitle(state);
  }
  updatePause(); updateQuality();
  canvas.addEventListener('pausechange', updatePause, { signal });
  canvas.addEventListener('qualitychange', updateQuality, { signal });
  pause.addEventListener('click', () => {
    if (!scene) return;
    scene.setPaused(!scene.paused); updatePause();
    announce(scene.paused ? 'Animacja zatrzymana.' : 'Animacja wznowiona.');
  }, { signal });
  quality.addEventListener('change', () => {
    scene?.setQuality(quality.value as QualitySelection);
    updateQuality();
    announce(`Jakość: ${element('quality-status').textContent}.`);
  }, { signal });
  if (!document.fullscreenEnabled) fullscreen.hidden = true;
  fullscreen.addEventListener('click', async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await document.documentElement.requestFullscreen();
    } catch { announce('Przeglądarka nie pozwoliła włączyć pełnego ekranu.'); }
  }, { signal });
  function updateFullscreen() {
    const active = !!document.fullscreenElement;
    fullscreen.setAttribute('aria-label', active ? 'Wyłącz pełny ekran' : 'Włącz pełny ekran');
    fullscreen.setAttribute('aria-pressed', String(active));
    fullscreen.title = active ? 'Wyłącz pełny ekran' : 'Pełny ekran';
  }
  updateFullscreen();
  document.addEventListener('fullscreenchange', updateFullscreen, { signal });
  const aboutToggle = element<HTMLButtonElement>('about-toggle');
  const about = element('about-panel');
  function setAbout(open: boolean) {
    about.hidden = !open; aboutToggle.setAttribute('aria-expanded', String(open));
    if (open) element('about-close').focus(); else aboutToggle.focus();
  }
  aboutToggle.addEventListener('click', () => setAbout(about.hidden), { signal });
  element('about-close').addEventListener('click', () => setAbout(false), { signal });
  const toggle = element<HTMLButtonElement>('interface-toggle');
  const hiddenContent = ['.masthead', '.introduction', '.bottom-bar', '.horizon-note', '.about-panel', '.fallback-note'];
  function setInterface(hidden: boolean) {
    if (hidden && !about.hidden) setAbout(false);
    document.body.classList.toggle('interface-hidden', hidden);
    for (const selector of hiddenContent) {
      const content = document.querySelector<HTMLElement>(selector);
      if (content) content.inert = hidden;
    }
    toggle.setAttribute('aria-pressed', String(hidden));
    toggle.querySelector('span')!.textContent = hidden ? 'Pokaż interfejs' : 'Ukryj interfejs';
    toggle.focus({ preventScroll: true });
  }
  toggle.addEventListener('click', () => setInterface(!document.body.classList.contains('interface-hidden')), { signal });
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape') {
      if (document.body.classList.contains('interface-hidden')) setInterface(false);
      else if (!about.hidden) setAbout(false);
    }
  }, { signal });
  bindInput({ signal, announce });
  matchMedia('(prefers-reduced-motion: reduce)').addEventListener('change', event => {
    if (event.matches) { scene?.setPaused(true); updatePause(); }
  }, { signal });
  return () => controller.abort();
}
