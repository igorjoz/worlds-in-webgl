import {
  AdditiveBlending, BackSide, BufferAttribute, BufferGeometry, Color, CylinderGeometry,
  DoubleSide, LatheGeometry, MathUtils, Mesh, Points, Scene, ShaderMaterial, SphereGeometry, Vector2, Vector3,
} from 'three';
import type { Quality } from './config';
import { createCavernGeometry, createIceNoise, probeMountPosition } from './europa-cavern';
import { createCreature } from './europa-creature';
import { europaCreature } from './europa-shot';
import iceVertex from './shaders/europa-ice.vert.glsl?raw';
import iceFragment from './shaders/europa-ice.frag.glsl?raw';
import waterColor from './shaders/europa-water-color.glsl?raw';
import waterFragment from './shaders/europa-water.frag.glsl?raw';
import lifeVertex from './shaders/europa-life.vert.glsl?raw';
import lifeFragment from './shaders/europa-life.frag.glsl?raw';
import lampLighting from './shaders/europa-lamp.glsl?raw';
import lampFragment from './shaders/europa-probe.frag.glsl?raw';
import shaftFragment from './shaders/europa-shaft.frag.glsl?raw';

export const EUROPA_QUALITY = {
  economy: {
    pixelRatio: 1, maxPixels: 960_000, iceSegments: 40, iceDetail: 0, lifeCount: 530,
    bodySegments: 36, bodyRings: 24, ribbonSegments: 26, bloom: false,
  },
  standard: {
    pixelRatio: 1.25, maxPixels: 1_750_000, iceSegments: 58, iceDetail: 1, lifeCount: 1120,
    bodySegments: 64, bodyRings: 36, ribbonSegments: 52, bloom: true,
  },
  realistic: {
    pixelRatio: 1.5, maxPixels: 3_700_000, iceSegments: 80, iceDetail: 2, lifeCount: 1940,
    bodySegments: 88, bodyRings: 56, ribbonSegments: 74, bloom: true,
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

function createProbeLamp(aim: { value: Vector3 }, light: { value: number }) {
  const mount = probeMountPosition();
  const target = new Vector3(25, -12, -36);
  const axis = new Vector3().subVectors(target, mount).normalize();
  const origin = mount.clone().addScaledVector(axis, 1.85);
  const length = origin.distanceTo(target);
  const aperture = 0.21;
  const lensRadius = 0.36;
  const uniforms = {
    uLampOrigin: { value: origin },
    uLampAxis: { value: axis },
    uLampColor: { value: new Color('#b5e3eb') },
    uLampAperture: { value: aperture },
    uLampLensRadius: { value: lensRadius },
  };
  const up = new Vector3(0, 1, 0);
  const housingProfile = [
    new Vector2(0, -2.04), new Vector2(0.24, -2.04), new Vector2(0.18, -1.05),
    new Vector2(0.39, -0.82), new Vector2(0.48, -0.23), new Vector2(0.54, -0.16),
    new Vector2(0.54, 0.05), new Vector2(lensRadius, 0.05),
    new Vector2(lensRadius, 0), new Vector2(0, 0),
  ];
  const housing = new Mesh(new LatheGeometry(housingProfile, 24), new ShaderMaterial({
    vertexShader: iceVertex, fragmentShader: waterColor + '\n' + lampLighting + '\n' + lampFragment,
    uniforms: { ...uniforms, uAim: aim, uLight: light },
  }));
  housing.position.copy(origin);
  housing.quaternion.setFromUnitVectors(up, axis);

  const beam = new Mesh(
    new CylinderGeometry(lensRadius, lensRadius + aperture * length, length, 24, 1, true),
    new ShaderMaterial({
      vertexShader: iceVertex, fragmentShader: lampLighting + '\n' + shaftFragment,
      transparent: true, blending: AdditiveBlending, depthWrite: false,
      uniforms: { ...uniforms, uLength: { value: length } },
    }),
  );
  beam.position.copy(origin).addScaledVector(axis, length * 0.5);
  beam.quaternion.setFromUnitVectors(up, axis.clone().negate());
  beam.renderOrder = 1;
  return { housing, beam, uniforms };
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
  const lamp = createProbeLamp(aim, light);
  const iceNoise = createIceNoise();
  const profile = EUROPA_QUALITY[initialQuality];
  const surface = new Mesh(createCavernGeometry(profile.iceSegments), new ShaderMaterial({
    vertexShader: iceVertex, fragmentShader: waterColor + '\n' + lampLighting + '\n' + iceFragment,
    side: DoubleSide,
    uniforms: {
      ...lamp.uniforms, uAim: aim, uLight: light, uDetail: level, uSpotStrength: spotStrength,
      uIceNoise: { value: iceNoise },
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
  scene.add(water, surface, lamp.housing, lamp.beam, organisms, creature.group);

  function setDensity(quality: Quality) {
    const detail = EUROPA_QUALITY[quality];
    organisms.geometry.setDrawRange(0, detail.lifeCount);
    level.value = detail.iceDetail;
  }
  setDensity(initialQuality);

  return {
    scene,
    aim: aim.value,
    setProfile(quality: Quality) {
      const detail = EUROPA_QUALITY[quality];
      const previous = surface.geometry;
      surface.geometry = createCavernGeometry(detail.iceSegments);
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
      spotStrength.value = 0.54 + 0.46 * MathUtils.smoothstep(value, 0.5, 5.0);
    },
    dispose() {
      creature.dispose();
      iceNoise.dispose();
      for (const object of [water, surface, organisms, lamp.housing, lamp.beam]) {
        object.geometry.dispose();
        object.material.dispose();
      }
    },
  };
}
