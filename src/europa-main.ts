import './style.css';
import './europa.css';
import { createEuropaScene } from './europa-scene';
import { mountScene } from './scene-view';
import { element } from './ui';

const dispose = mountScene(element<HTMLCanvasElement>('europa'), {
  create: createEuropaScene,
  onReady: scene => scene.start(),
  qualityTitle: state => ({
    economy: 'Prostszy lód, stworzenie i światło',
    standard: 'Szczegółowa komora i snopy światła',
    realistic: 'Więcej detali lodu, stworzenia i światła',
  })[state.active],
  bindInput(canvas, scene, { signal, announce }) {
    const light = element<HTMLButtonElement>('light');
    const sequence = element<HTMLButtonElement>('sequence');
    function updateSequence() {
      sequence.textContent = scene.intro ? 'Pomiń wstęp' : 'Odtwórz wstęp';
    }
    updateSequence();
    sequence.hidden = false;
    canvas.addEventListener('introchange', updateSequence, { signal });
    sequence.addEventListener('click', () => {
      if (scene.intro) {
        scene.skipIntro();
        canvas.focus({ preventScroll: true });
        announce('Ujęcie pominięte. Możesz się rozejrzeć.');
      } else {
        scene.replayIntro();
        announce('Odtwarzanie wstępu.');
      }
    }, { signal });
    matchMedia('(prefers-reduced-motion: reduce)').addEventListener('change', event => {
      if (event.matches) scene.skipIntro();
    }, { signal });
    light.addEventListener('click', () => {
      scene.setLight(!scene.lightOn);
      light.setAttribute('aria-pressed', String(scene.lightOn));
      announce(scene.lightOn ? 'Reflektor włączony.' : 'Reflektor wyłączony.');
    }, { signal });

    let drag: { id: number; x: number; y: number } | undefined;
    canvas.addEventListener('pointerdown', event => {
      if (event.pointerType === 'mouse' || drag) return;
      drag = { id: event.pointerId, x: event.clientX, y: event.clientY };
      canvas.setPointerCapture(event.pointerId);
    }, { signal });
    canvas.addEventListener('pointermove', event => {
      const { left, top, width, height } = canvas.getBoundingClientRect();
      if (event.pointerType === 'mouse') {
        scene.setLook((event.clientX - left) / width * 2 - 1, 1 - (event.clientY - top) / height * 2);
      } else if (drag?.id === event.pointerId) {
        const sensitivity = 3 / Math.min(width, height);
        scene.moveLook((event.clientX - drag.x) * sensitivity, (drag.y - event.clientY) * sensitivity);
        drag.x = event.clientX;
        drag.y = event.clientY;
      }
    }, { signal });
    canvas.addEventListener('lostpointercapture', event => {
      if (drag?.id === event.pointerId) drag = undefined;
    }, { signal });
    canvas.addEventListener('keydown', event => {
      const step = 0.16;
      switch (event.key) {
        case 'ArrowLeft': scene.moveLook(-step, 0); break;
        case 'ArrowRight': scene.moveLook(step, 0); break;
        case 'ArrowUp': scene.moveLook(0, step); break;
        case 'ArrowDown': scene.moveLook(0, -step); break;
        default: return;
      }
      event.preventDefault();
    }, { signal });
  },
});

if (import.meta.hot) import.meta.hot.dispose(dispose);
