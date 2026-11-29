import './style.css';
import { createScene } from './scene';
import { mountScene } from './scene-view';
import { element } from './ui';

const dispose = mountScene(element<HTMLCanvasElement>('ocean'), {
  create: createScene,
  qualityTitle: state => state.active === 'economy'
    ? 'Lżejszy ocean · fale Gerstnera'
    : 'Ocean spektralny · symulacja FFT',
  bindInput(_canvas, scene, { signal }) {
    window.addEventListener('pointermove', event => {
      if (event.pointerType === 'mouse') scene.setPointer(event.clientX / innerWidth * 2 - 1, 1 - event.clientY / innerHeight * 2);
    }, { signal });
    document.documentElement.addEventListener('pointerleave', () => scene.setPointer(0, 0), { signal });
  },
});

if (import.meta.hot) import.meta.hot.dispose(dispose);
