import {
  DataTexture, FloatType, HalfFloatType, LinearFilter, LinearMipmapLinearFilter, NearestFilter, NoBlending,
  RepeatWrapping, RGBAFormat, ShaderMaterial, Vector2, WebGLRenderer, WebGLRenderTarget,
  type Texture,
} from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { SPECTRUM } from './config';
import { createSpectrum, type SpectralBand } from './spectrum';

const vertexShader = `varying vec2 vUv;
void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

function material(fragmentShader: string, uniforms: ShaderMaterial['uniforms']) {
  return new ShaderMaterial({ vertexShader, fragmentShader, uniforms, depthTest: false, depthWrite: false,
    blending: NoBlending, toneMapped: false });
}
function target(size: number, smooth = false) {
  return new WebGLRenderTarget(size, size, { type: smooth ? HalfFloatType : FloatType, format: RGBAFormat,
    minFilter: smooth ? LinearFilter : NearestFilter, magFilter: smooth ? LinearFilter : NearestFilter,
    wrapS: RepeatWrapping, wrapT: RepeatWrapping, depthBuffer: false, stencilBuffer: false, generateMipmaps: false });
}

/** A shared, two-buffer, packed complex inverse FFT. xy = height; zw = Dx + i Dz. */
export class FFTKernel {
  readonly buffers: WebGLRenderTarget[];
  private readonly quad = new FullScreenQuad();
  private readonly butterfly: ShaderMaterial;
  private readonly twiddle: DataTexture;
  constructor(readonly renderer: WebGLRenderer, readonly size: number) {
    if (size < 2 || (size & (size - 1))) throw new Error('FFT size must be a power of two.');
    this.buffers = [target(size), target(size)];
    // Precomputed high-precision roots avoid driver-dependent sin/cos error
    // accumulating through the butterflies, and save per-pixel transcendental work.
    const roots = new Float32Array(size / 2 * 4);
    for (let i = 0; i < size / 2; i++) {
      roots[i * 4] = Math.cos(2 * Math.PI * i / size);
      roots[i * 4 + 1] = Math.sin(2 * Math.PI * i / size);
    }
    this.twiddle = new DataTexture(roots, size / 2, 1, RGBAFormat, FloatType);
    this.twiddle.needsUpdate = true;
    this.butterfly = material(`
      varying vec2 vUv;
      uniform sampler2D uInput, uTwiddle;
      uniform float uSize, uSpan, uAxis;
      float reverseBits(float value) {
        float result = 0.0;
        for (int bit = 0; bit < 12; bit++) {
          if (exp2(float(bit)) >= uSize) break;
          result = result * 2.0 + mod(value, 2.0);
          value = floor(value / 2.0);
        }
        return result;
      }
      vec2 mulComplex(vec2 a, vec2 b) { return vec2(a.x*b.x-a.y*b.y, a.x*b.y+a.y*b.x); }
      void main() {
        vec2 p = floor(vUv * uSize);
        float coordinate = uAxis < 0.5 ? p.x : p.y;
        float halfSpan = uSpan * 0.5;
        float j = mod(coordinate, halfSpan);
        float a = floor(coordinate / uSpan) * uSpan + j;
        float b = a + halfSpan;
        if (uSpan < 2.5) { a = reverseBits(a); b = reverseBits(b); }
        vec2 pa = uAxis < 0.5 ? vec2(a, p.y) : vec2(p.x, a);
        vec2 pb = uAxis < 0.5 ? vec2(b, p.y) : vec2(p.x, b);
        vec4 av = texture2D(uInput, (pa + 0.5) / uSize);
        vec4 bv = texture2D(uInput, (pb + 0.5) / uSize);
        vec2 twiddle = texture2D(uTwiddle, vec2(2.0 * j / uSpan + 1.0 / uSize, 0.5)).xy;
        float signValue = mod(coordinate, uSpan) < halfSpan ? 1.0 : -1.0;
        gl_FragColor = av + signValue * vec4(mulComplex(bv.xy, twiddle), mulComplex(bv.zw, twiddle));
      }`, { uInput: { value: null }, uTwiddle: { value: this.twiddle }, uSize: { value: size }, uSpan: { value: 2 }, uAxis: { value: 0 } });
  }
  render(shader: ShaderMaterial, destination: WebGLRenderTarget) {
    const previous = this.renderer.getRenderTarget();
    try {
      this.renderer.setRenderTarget(destination);
      this.quad.material = shader;
      this.quad.render(this.renderer);
    } finally { this.renderer.setRenderTarget(previous); }
  }
  transform(input: Texture) {
    let source = input;
    for (let axis = 0; axis < 2; axis++) for (let span = 2; span <= this.size; span *= 2) {
      const output = source === this.buffers[0].texture ? this.buffers[1] : this.buffers[0];
      this.butterfly.uniforms.uInput.value = source;
      this.butterfly.uniforms.uSpan.value = span;
      this.butterfly.uniforms.uAxis.value = axis;
      this.render(this.butterfly, output);
      source = output.texture;
    }
    return source;
  }
  dispose() { this.buffers.forEach(buffer => buffer.dispose()); this.butterfly.dispose(); this.twiddle.dispose(); this.quad.dispose(); }
}

interface Cascade {
  band: SpectralBand; spectrum: DataTexture; displacement: WebGLRenderTarget;
  normals: WebGLRenderTarget[]; current: number;
}

export function supportsFFT(renderer: WebGLRenderer) {
  const gl = renderer.getContext();
  if (!gl.getExtension('EXT_color_buffer_float')) return false;
  const previous = renderer.getRenderTarget();
  const probes = [target(2), target(2, true)];
  try {
    return probes.every(probe => {
      renderer.setRenderTarget(probe);
      return gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
    });
  } catch { return false; }
  finally { renderer.setRenderTarget(previous); probes.forEach(probe => probe.dispose()); }
}

export class SpectralOcean {
  readonly cascades: Cascade[] = [];
  readonly kernel: FFTKernel;
  private readonly evolve: ShaderMaterial;
  private readonly resolve: ShaderMaterial;
  private readonly normal: ShaderMaterial;
  constructor(renderer: WebGLRenderer, size: number, count: number) {
    this.kernel = new FFTKernel(renderer, size);
    this.evolve = material(`
      varying vec2 vUv;
      uniform sampler2D uSpectrum;
      uniform float uSize, uLength, uTime;
      vec2 multiply(vec2 a, vec2 b) { return vec2(a.x*b.x-a.y*b.y, a.x*b.y+a.y*b.x); }
      void main() {
        vec2 index = floor(vUv * uSize);
        vec2 wave = (index - step(vec2(uSize * 0.5), index) * uSize) * 6.28318530718 / uLength;
        float k = length(wave);
        vec4 h0 = texture2D(uSpectrum, vUv);
        float phase = sqrt(9.81 * k) * uTime;
        vec2 rotation = vec2(cos(phase), sin(phase));
        vec2 h = multiply(h0.xy, rotation) + multiply(vec2(h0.z, -h0.w), vec2(rotation.x, -rotation.y));
        vec2 direction = k > 0.00001 ? wave / k : vec2(0.0);
        vec2 dx = vec2(h.y, -h.x) * direction.x;
        vec2 dz = vec2(h.y, -h.x) * direction.y;
        gl_FragColor = vec4(h, dx.x - dz.y, dx.y + dz.x);
      }`, { uSpectrum: { value: null }, uSize: { value: size }, uLength: { value: 1 }, uTime: { value: 0 } });
    this.resolve = material(`
      varying vec2 vUv;
      uniform sampler2D uInput;
      uniform float uHeightLimit, uChoppiness;
      void main() {
        vec4 value = texture2D(uInput, vUv);
        // Bounded, smooth compression instead of clipping peaks. Each cascade's
        // bilinearly sampled height cannot exceed its declared height budget.
        float height = value.x / sqrt(1.0 + pow(value.x / uHeightLimit, 2.0));
        gl_FragColor = vec4(value.z * uChoppiness, height, value.w * uChoppiness, 1.0);
      }`, { uInput: { value: null }, uHeightLimit: { value: 1 }, uChoppiness: { value: SPECTRUM.choppiness } });
    this.normal = material(`
      varying vec2 vUv;
      uniform sampler2D uDisplacement, uPrevious;
      uniform float uSize, uLength, uDelta, uInitialize;
      void main() {
        vec2 stepUV = vec2(1.0 / uSize, 0.0);
        vec3 dx = (texture2D(uDisplacement, vUv + stepUV).xyz - texture2D(uDisplacement, vUv - stepUV).xyz) * uSize / (2.0 * uLength);
        vec3 dz = (texture2D(uDisplacement, vUv + stepUV.yx).xyz - texture2D(uDisplacement, vUv - stepUV.yx).xyz) * uSize / (2.0 * uLength);
        vec3 normal = normalize(cross(vec3(dz.x, dz.y, 1.0 + dz.z), vec3(1.0 + dx.x, dx.y, dx.z)));
        float jacobian = (1.0 + dx.x) * (1.0 + dz.z) - dx.z * dz.x;
        float source = 1.0 - smoothstep(0.36, 0.76, jacobian);
        float oldFoam = texture2D(uPrevious, vUv).a;
        float rate = source > oldFoam ? 2.8 : 0.45;
        float foam = mix(oldFoam, source, 1.0 - exp(-uDelta * rate));
        foam = mix(foam, source, uInitialize);
        gl_FragColor = vec4(normal, foam);
      }`, { uDisplacement: { value: null }, uPrevious: { value: null }, uSize: { value: size },
      uLength: { value: 1 }, uDelta: { value: 0 }, uInitialize: { value: 1 } });
    try {
      for (let i = 0; i < count; i++) {
        const band = SPECTRUM.bands[i];
        const spectrum = new DataTexture(createSpectrum(size, band, SPECTRUM.seed + i * 31), size, size, RGBAFormat, FloatType);
        spectrum.needsUpdate = true;
        const normals = [target(size, true), target(size, true)];
        for (const buffer of normals) {
          buffer.texture.generateMipmaps = true;
          buffer.texture.minFilter = LinearMipmapLinearFilter;
        }
        this.cascades.push({ band, spectrum, displacement: target(size, true), normals, current: 0 });
      }
    } catch (error) { this.dispose(); throw error; }
  }
  update(time: number, delta: number, initialize = false) {
    for (const cascade of this.cascades) {
      this.evolve.uniforms.uSpectrum.value = cascade.spectrum;
      this.evolve.uniforms.uLength.value = cascade.band.length;
      this.evolve.uniforms.uTime.value = time;
      this.kernel.render(this.evolve, this.kernel.buffers[0]);
      const spatial = this.kernel.transform(this.kernel.buffers[0].texture);
      this.resolve.uniforms.uInput.value = spatial;
      this.resolve.uniforms.uHeightLimit.value = cascade.band.heightLimit;
      this.kernel.render(this.resolve, cascade.displacement);
      this.normal.uniforms.uDisplacement.value = cascade.displacement.texture;
      this.normal.uniforms.uPrevious.value = cascade.normals[cascade.current].texture;
      this.normal.uniforms.uLength.value = cascade.band.length;
      this.normal.uniforms.uDelta.value = delta;
      this.normal.uniforms.uInitialize.value = initialize ? 1 : 0;
      cascade.current = 1 - cascade.current;
      this.kernel.render(this.normal, cascade.normals[cascade.current]);
    }
  }
  bind(uniforms: ShaderMaterial['uniforms']) {
    for (let i = 0; i < this.cascades.length; i++) {
      const cascade = this.cascades[i];
      uniforms[`uDisplacement${i}`].value = cascade.displacement.texture;
      uniforms[`uNormal${i}`].value = cascade.normals[cascade.current].texture;
      (uniforms.uBands.value as Vector2[])[i].set(cascade.band.length, cascade.band.fade);
    }
  }
  dispose() {
    this.cascades.forEach(cascade => {
      cascade.spectrum.dispose(); cascade.displacement.dispose(); cascade.normals.forEach(buffer => buffer.dispose());
    });
    this.kernel.dispose(); this.evolve.dispose(); this.resolve.dispose(); this.normal.dispose();
  }
}
