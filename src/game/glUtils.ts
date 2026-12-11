import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

let cachedSoftwareGl: boolean | null = null;

/**
 * Detects CPU/software WebGL renderers (SwiftShader, llvmpipe, WARP)
 * strictly from the GPU renderer string so we can tune pixel ratio,
 * shadows, and frame pacing without changing scene content or logic.
 */
export function detectSoftwareGl(): boolean {
  if (cachedSoftwareGl !== null) return cachedSoftwareGl;
  try {
    const probe = document.createElement('canvas');
    const gl = probe.getContext('webgl2') || probe.getContext('webgl');
    if (!gl) {
      cachedSoftwareGl = true;
      return true;
    }
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) ?? '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    cachedSoftwareGl = /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
    return cachedSoftwareGl;
  } catch {
    cachedSoftwareGl = true;
    return true;
  }
}

export function createConfiguredRenderer(
  container: HTMLElement,
  isSoftwareGl: boolean,
): THREE.WebGLRenderer {
  const renderer = new THREE.WebGLRenderer({
    antialias: !isSoftwareGl,
    powerPreference: 'high-performance',
    logarithmicDepthBuffer: true,
  });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;
  renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
  renderer.shadowMap.enabled = !isSoftwareGl;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  const w = Math.max(1, container.clientWidth);
  const h = Math.max(1, container.clientHeight);
  renderer.setSize(w, h);
  renderer.domElement.style.display = 'block';
  renderer.domElement.style.width = '100%';
  renderer.domElement.style.height = '100%';
  container.appendChild(renderer.domElement);
  return renderer;
}

export function applyStudioEnvironment(
  renderer: THREE.WebGLRenderer,
  scene: THREE.Scene,
  intensity = 0.55,
): THREE.Texture {
  const pmrem = new THREE.PMREMGenerator(renderer);
  const roomEnv = new RoomEnvironment();
  const envTex = pmrem.fromScene(roomEnv, 0.04).texture;
  scene.environment = envTex;
  scene.environmentIntensity = intensity;
  roomEnv.dispose();
  pmrem.dispose();
  return envTex;
}

export interface FrameHandle {
  kind: 'raf' | 'timeout';
  id: number;
}

/**
 * Waits for WebGL2 GPU/software commands to finish via fenceSync before pausing
 * briefly on software WebGL so the main thread stays responsive.
 */
export function afterDraw(
  renderer: THREE.WebGLRenderer,
  cb: () => void,
  onHandle: (h: FrameHandle) => void,
): void {
  const gl = renderer.getContext();
  if ('fenceSync' in gl && typeof gl.fenceSync === 'function') {
    const gl2 = gl as WebGL2RenderingContext;
    const sync = gl2.fenceSync(gl2.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl2.flush();
    const poll = () => {
      const state = sync ? gl2.getSyncParameter(sync, gl2.SYNC_STATUS) : gl2.SIGNALED;
      if (state === gl2.UNSIGNALED) {
        onHandle({ kind: 'timeout', id: window.setTimeout(poll, 5) });
      } else {
        if (sync) gl2.deleteSync(sync);
        onHandle({ kind: 'timeout', id: window.setTimeout(cb, 80) });
      }
    };
    onHandle({ kind: 'timeout', id: window.setTimeout(poll, 5) });
  } else {
    onHandle({ kind: 'timeout', id: window.setTimeout(cb, 80) });
  }
}

export function cancelFrameHandle(handle: FrameHandle | null): void {
  if (!handle) return;
  if (handle.kind === 'raf') {
    cancelAnimationFrame(handle.id);
  } else {
    clearTimeout(handle.id);
  }
}
