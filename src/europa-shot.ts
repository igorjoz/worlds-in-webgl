import { CatmullRomCurve3, MathUtils, Vector3 } from 'three';

export const REVEAL_END = 8;
export const HERO_FRAME = 7;

const dolly = new CatmullRomCurve3([
  new Vector3(-3.9, -2.7, 14),
  new Vector3(-3.55, -2.3, 10),
  new Vector3(-2.8, -1.6, 3),
  new Vector3(-1.45, -0.9, -5.5),
  new Vector3(-0.75, -0.65, -6.8),
]);
const gaze = new CatmullRomCurve3([
  new Vector3(-0.2, 2.3, -40),
  new Vector3(0.2, 1.9, -41),
  new Vector3(0.5, 1.4, -42),
  new Vector3(5.2, 0.75, -39),
  new Vector3(5.5, 0.7, -39),
]);

export function europaCamera(time: number, aspect: number, position: Vector3, target: Vector3) {
  const linear = Math.min(time / REVEAL_END, 1);
  const braking = Math.max((linear - 0.8) / 0.2, 0);
  const progress = linear + 0.2 * braking * braking * (1 - braking);
  dolly.getPoint(progress, position);
  gaze.getPoint(progress, target);

  const drift = Math.max(time - REVEAL_END, 0);
  const ease = MathUtils.smoothstep(drift, 0, 5);
  position.x += ease * Math.sin(drift * 0.11) * 3.2;
  position.y += ease * Math.sin(drift * 0.16) * 0.65;
  position.z += ease * (Math.cos(drift * 0.085) - 1) * 2.2;
  target.x += ease * Math.sin(drift * 0.11) * 4.5;
  target.y += ease * Math.sin(drift * 0.071) * 1.05;

  // Portrait needs a slightly wider field to keep the long silhouette in frame.
  const portrait = 1 - MathUtils.smoothstep(aspect, 0.46, 1.12);
  position.z += portrait * 14 * MathUtils.smoothstep(time, 0, 6);
  target.x += portrait * 0.9;
  return 49 + portrait * 32;
}

export function europaCreature(time: number, position: Vector3) {
  const entrance = MathUtils.smoothstep(time, 0, REVEAL_END);
  const swim = Math.max(time - REVEAL_END, 0);
  const orbit = swim * (2 * Math.PI / 79);
  const retreat = 0.5 * (1 - Math.cos(orbit));
  position.set(
    MathUtils.lerp(1.45, -0.5, entrance) + 8 * retreat,
    MathUtils.lerp(4.5, 1.7, entrance) + 3.0 * Math.sin(orbit * 2) * retreat,
    MathUtils.lerp(-55, -39, entrance) - 39 * retreat,
  );
  return -0.23 + 0.75 * retreat + 0.25 * Math.sin(orbit) * retreat;
}
