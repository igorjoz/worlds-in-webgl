import { chromium, firefox } from 'playwright';

export async function launchBrowser(name = 'chromium') {
  const options = { headless: true };
  const executable = process.env[`OCEAN_${name.toUpperCase()}_EXECUTABLE`];
  if (executable) options.executablePath = executable;
  if (name === 'chromium' && process.env.OCEAN_SOFTWARE_GPU === '1') {
    options.args = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'];
  }
  return (name === 'firefox' ? firefox : chromium).launch(options);
}

export async function installProbe(page) {
  await page.addInitScript(() => {
    window.__oceanProbe = { draws: 0, frames: 0, time: 0, cameraHeight: 0, minimumHeight: Infinity, frameTimes: [], liveTextures: 0, lastFrame: undefined };
    const locations = new WeakMap();
    const vertexUniforms = new Map();
    const currentPrograms = new WeakMap();
    const proto = WebGL2RenderingContext.prototype;
    const textures = new Set();
    const createTexture = proto.createTexture, deleteTexture = proto.deleteTexture;
    proto.createTexture = function() { const value = createTexture.call(this); if(value) textures.add(value); window.__oceanProbe.liveTextures = textures.size; return value; };
    proto.deleteTexture = function(value) { textures.delete(value); window.__oceanProbe.liveTextures = textures.size; return deleteTexture.call(this, value); };
    const useProgram = proto.useProgram;
    proto.useProgram = function(program) { currentPrograms.set(this, program); return useProgram.call(this, program); };
    const getLocation = proto.getUniformLocation;
    proto.getUniformLocation = function(program, name) {
      const location = getLocation.call(this, program, name);
      if (location) locations.set(location, { name, program });
      return location;
    };
    const uniform1f = proto.uniform1f;
    proto.uniform1f = function(location, value) {
      const info = locations.get(location);
      if (info?.name === 'uTime') vertexUniforms.set(info.program, value);
      return uniform1f.call(this, location, value);
    };
    const uniform3f = proto.uniform3f;
    proto.uniform3f = function(location, x, y, z) {
      if (locations.get(location)?.name === 'cameraPosition' && y > 0) {
        window.__oceanProbe.cameraHeight = y;
        window.__oceanProbe.minimumHeight = Math.min(window.__oceanProbe.minimumHeight, y);
      }
      return uniform3f.call(this, location, x, y, z);
    };
    for (const method of ['drawArrays', 'drawElements']) {
      const original = proto[method];
      proto[method] = function(...args) {
        const probe = window.__oceanProbe;
        probe.draws++;
        // Only the visible ocean mesh uses indexed geometry. FFT, sky and
        // postprocessing use non-indexed full-screen triangles / a sky box.
        if (method === 'drawElements' && args[1] > 10000) {
          const now = performance.now();
          if (probe.lastFrame !== undefined) probe.frameTimes.push(now - probe.lastFrame);
          probe.lastFrame = now;
          probe.frames++;
          const program = currentPrograms.get(this);
          probe.time = vertexUniforms.get(program) ?? probe.time;
        }
        return original.apply(this, args);
      };
    }
  });
}
