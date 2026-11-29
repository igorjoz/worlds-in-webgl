import { PerspectiveCamera, Vector2, Vector3 } from 'three';
import { CAMERA } from './config';

export class CameraRig {
  private pointer = new Vector2();
  private smoothedPointer = new Vector2();
  private target = new Vector3();

  constructor(readonly camera: PerspectiveCamera) {}

  setPointer(x: number, y: number) { this.pointer.set(x, y); }

  update(time: number, delta: number, animate: boolean) {
    // Pointer and drift freeze together; the camera always stays above the maximum crest.
    if (animate) this.smoothedPointer.lerp(this.pointer, 1 - Math.exp(-delta * 2));
    const drift = Math.sin(time * 0.065) * 0.035;
    const yaw = drift + this.smoothedPointer.x * 0.09;
    this.camera.position.set(Math.sin(time * 0.08) * 1.1, CAMERA.height + Math.sin(time * 0.43) * CAMERA.bobAmplitude, 0);
    this.target.set(
      this.camera.position.x + Math.sin(yaw) * 120,
      this.camera.position.y + 4.5 + this.smoothedPointer.y * 5.5 + Math.sin(time * 0.12) * 0.6,
      -Math.cos(yaw) * 120,
    );
    this.camera.lookAt(this.target);
  }
}
