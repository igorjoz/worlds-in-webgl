import {
  AdditiveBlending, BackSide, BufferAttribute, BufferGeometry, Color, CylinderGeometry,
  DoubleSide, MathUtils, Mesh, Points, Scene, ShaderMaterial, SphereGeometry, Vector3,
} from 'three';
import type { Quality } from './config';
import { createCavernGeometry } from './europa-cavern';
import { createCreature } from './europa-creature';
import { europaCreature } from './europa-shot';
import iceVertex from './shaders/europa-ice.vert.glsl?raw';
import iceFragment from './shaders/europa-ice.frag.glsl?raw';
import waterColor from './shaders/europa-water-color.glsl?raw';
import waterFragment from './shaders/europa-water.frag.glsl?raw';
import lifeVertex from './shaders/europa-life.vert.glsl?raw';
import lifeFragment from './shaders/europa-life.frag.glsl?raw';
import shaftFragment from './shaders/europa-shaft.frag.glsl?raw';

export const EUROPA_QUALITY = {
  economy: {
    pixelRatio: 1, maxPixels: 960_000, iceSegments: 32, iceDetail: 1, lifeCount: 530,
    bodySegments: 36, bodyRings: 24, ribbonSegments: 26, shafts: 1, bloom: false,
  },
  standard: {
    pixelRatio: 1.25, maxPixels: 1_750_000, iceSegments: 50, iceDetail: 3, lifeCount: 1120,
    bodySegments: 64, bodyRings: 36, ribbonSegments: 52, shafts: 3, bloom: true,
  },
  realistic: {
    pixelRatio: 1.5, maxPixels: 3_700_000, iceSegments: 72, iceDetail: 5, lifeCount: 1940,
    bodySegments: 88, bodyRings: 56, ribbonSegments: 74, shafts: 4, bloom: true,
  },
} as const;

function makeLife() {
  const geometry = new BufferGeometry();
  const count = EUROPA_QUALITY.realistic.lifeCount;
  const position = new Float32Array(count * 3);
  const life = new Float32Array(count * 3);
  let seed = 46213;
  function random() {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 0x100000000;
  }
  const schools = [
    [3, -4.9, -18], [11, -6.2, -28], [-9, -7, -32], [17, -2.5, -45],
    [-16, -8.5, -50], [-4, -14, -60], [15, 2.5, -59], [-1, -7, -75],
  ];
  for (let index = 0; index < count; index++) {
    const offset = index * 3;
    const organism = index % 14 === 0;
    if (organism) {
      const school = schools[(index / 14) % schools.length];
      position[offset] = school[0] + (random() - 0.5) * 9;
      position[offset + 1] = school[1] + (random() - 0.5) * 5.5;
      position[offset + 2] = school[2] + (random() - 0.5) * 9;
    } else {
      position[offset] = (random() - 0.5) * 58;
      position[offset + 1] = -21 + random() * 40;
      position[offset + 2] = 13 - random() * 100;
    }
    life[offset] = organism ? 0.22 + Math.pow(random(), 3) * 0.65 : 0.05 + random() * 0.12;
    life[offset + 1] = random();
    life[offset + 2] = Number(organism);
  }
  geometry.setAttribute('position', new BufferAttribute(position, 3));
  geometry.setAttribute('aLife', new BufferAttribute(life, 3));
  return geometry;
}

function shaft(
  origin: Vector3, end: Vector3, radius: number, color: string, strength: number, time: { value: number },
) {
  const axis = new Vector3().subVectors(end, origin);
  const length = axis.length();
  axis.normalize();
  const mesh = new Mesh(new CylinderGeometry(0.6, radius, length, 18, 1, true), new ShaderMaterial({
    vertexShader: iceVertex, fragmentShader: shaftFragment,
    transparent: true, blending: AdditiveBlending, depthWrite: false, side: DoubleSide, forceSinglePass: true,
    uniforms: {
      uOrigin: { value: origin }, uAxis: { value: axis }, uColor: { value: new Color(color) },
      uLength: { value: length }, uRadius: { value: radius }, uStrength: { value: strength }, uTime: time,
    },
  }));
  mesh.position.copy(origin).lerp(end, 0.5);
  mesh.quaternion.setFromUnitVectors(new Vector3(0, 1, 0), axis.clone().negate());
  mesh.renderOrder = 1;
  return mesh;
}

export function createEuropaWorld(initialQuality: Quality) {
  const scene = new Scene();
  const aim = { value: new Vector3(0, 0, -1) };
  const light = { value: 1 };
  const time = { value: 0 };
  const pointScale = { value: 1 };
  const level = { value: EUROPA_QUALITY[initialQuality].iceDetail };
  const creatureGlow = { value: 0 };
  const spotStrength = { value: 1 };
  const creature = createCreature(EUROPA_QUALITY[initialQuality], aim, light, time);
  const profile = EUROPA_QUALITY[initialQuality];
  const surface = new Mesh(createCavernGeometry(profile.iceSegments, profile.iceDetail), new ShaderMaterial({
    vertexShader: iceVertex, fragmentShader: waterColor + '\n' + iceFragment, side: DoubleSide,
    uniforms: {
      uAim: aim, uLight: light, uDetail: level, uSpotStrength: spotStrength,
      uCreaturePosition: { value: creature.group.position }, uCreatureGlow: creatureGlow,
    },
  }));
  const water = new Mesh(new SphereGeometry(185, 20, 12), new ShaderMaterial({
    vertexShader: iceVertex, fragmentShader: waterColor + '\n' + waterFragment, side: BackSide, depthWrite: false,
    uniforms: { uLight: light, uAim: aim },
  }));
  water.renderOrder = -1;
  const organisms = new Points(makeLife(), new ShaderMaterial({
    vertexShader: lifeVertex, fragmentShader: lifeFragment, transparent: true,
    depthWrite: false, blending: AdditiveBlending,
    uniforms: { uTime: time, uPointScale: pointScale, uLight: light, uAim: aim },
  }));
  organisms.renderOrder = 2;
  const shafts = [
    shaft(new Vector3(-5, 22, -42), new Vector3(13, -26, -51), 9.7, '#8beeff', 0.70, time),
    shaft(new Vector3(-10, 22, -47), new Vector3(1, -19, -58), 4.6, '#91e8f7', 0.46, time),
    shaft(new Vector3(-2, 23, -45), new Vector3(20, -20, -60), 6.1, '#5cbfed', 0.48, time),
    shaft(new Vector3(7, 29, -66), new Vector3(-7, -29, -74), 12.1, '#538cf0', 0.61, time),
  ];
  scene.add(water, surface, ...shafts, organisms, creature.group);

  function setDensity(quality: Quality) {
    const detail = EUROPA_QUALITY[quality];
    organisms.geometry.setDrawRange(0, detail.lifeCount);
    shafts.forEach((mesh, index) => { mesh.visible = index < detail.shafts; });
    level.value = detail.iceDetail;
  }
  setDensity(initialQuality);

  return {
    scene,
    aim: aim.value,
    setProfile(quality: Quality) {
      const detail = EUROPA_QUALITY[quality];
      const previous = surface.geometry;
      surface.geometry = createCavernGeometry(detail.iceSegments, detail.iceDetail);
      previous.dispose();
      creature.setDetail(detail);
      setDensity(quality);
    },
    setLight(enabled: boolean) { light.value = Number(enabled); },
    setPointScale(value: number) { pointScale.value = value; },
    setTime(value: number) {
      time.value = value;
      creature.group.rotation.y = europaCreature(value, creature.group.position);
      creature.group.rotation.x = 0.14 + 0.05 * Math.sin(value * 0.58);
      const reveal = MathUtils.clamp((value - 4.2) / 4.1, 0, 1);
      creature.pulse.value = value < 8.3 ? -0.24 + 1.43 * reveal : ((value - 8.3) * 0.16 + 1.54) % 1.65 - 0.35;
      creatureGlow.value = 0.25 + 1.28 * Math.exp(-((value - 6.75) ** 2) / 1.5) + 0.11 * Math.sin(value * 1.4);
      spotStrength.value = 0.24 + 0.76 * MathUtils.smoothstep(value, 0.5, 5.0);
    },
    dispose() {
      creature.dispose();
      for (const object of [water, surface, organisms, ...shafts]) {
        object.geometry.dispose();
        object.material.dispose();
      }
    },
  };
}
