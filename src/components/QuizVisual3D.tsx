import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { createBarMagnet3D, createCompassDialTexture } from '../three/proceduralAssets';
import { MissionId } from '../types/game';

interface QuizVisual3DProps {
  stageId: MissionId;
}

function detectSoftwareWebGL(): boolean {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

export const QuizVisual3D: React.FC<QuizVisual3DProps> = ({ stageId }) => {
  const mountRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = detectSoftwareWebGL();
    const width = Math.max(container.clientWidth, 260);
    const height = Math.max(container.clientHeight, 140);

    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      alpha: true,
      powerPreference: 'high-performance',
    });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.setSize(width, height);
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x172554);

    const camera = new THREE.PerspectiveCamera(42, width / height, 0.2, 50);
    camera.position.set(0, 2.2, 5.4);
    camera.lookAt(0, 0.2, 0);

    const pmrem = new THREE.PMREMGenerator(renderer);
    scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();

    const hemi = new THREE.HemisphereLight(0xbae6fd, 0x312e81, 1.1);
    const key = new THREE.DirectionalLight(0xfffbeb, 1.4);
    key.position.set(4, 6, 4);
    scene.add(hemi, key);

    const maxAniso = renderer.capabilities.getMaxAnisotropy();
    const rootGroup = new THREE.Group();
    scene.add(rootGroup);

    let animTargetA: THREE.Object3D | null = null;
    let animTargetB: THREE.Object3D | null = null;

    if (stageId === 1) {
      // Bar magnet attracting metallic nail
      const mag = createBarMagnet3D(2.2, 0.72, 0.72, maxAniso);
      mag.position.set(-0.9, 0.2, 0);
      rootGroup.add(mag);

      const nailGroup = new THREE.Group();
      const ironMat = new THREE.MeshStandardMaterial({
        color: 0xe2e8f0,
        roughness: 0.2,
        metalness: 0.9,
      });
      const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.08, 1.1, 12), ironMat);
      shaft.rotation.z = Math.PI / 2;
      const head = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.1, 14), ironMat);
      head.rotation.z = Math.PI / 2;
      head.position.x = 0.56;
      nailGroup.add(shaft, head);
      nailGroup.position.set(1.3, 0.2, 0);
      rootGroup.add(nailGroup);
      animTargetA = nailGroup;
    } else if (stageId === 2) {
      // Dual Bar Magnets demonstrating N-S polarity
      const magLeft = createBarMagnet3D(1.8, 0.65, 0.65, maxAniso);
      magLeft.position.set(-1.35, 0.2, 0);
      const magRight = createBarMagnet3D(1.8, 0.65, 0.65, maxAniso);
      magRight.position.set(1.35, 0.2, 0);
      rootGroup.add(magLeft, magRight);
      animTargetA = magLeft;
      animTargetB = magRight;
    } else if (stageId === 3) {
      // Bar magnet with glowing 3D magnetic field lines
      const mag = createBarMagnet3D(2.3, 0.72, 0.72, maxAniso);
      rootGroup.add(mag);
      const lineMat = new THREE.MeshBasicMaterial({
        color: 0x5eead4,
        transparent: true,
        opacity: 0.85,
      });
      for (const r of [1.1, 1.7]) {
        for (const s of [-1, 1]) {
          const curve = new THREE.QuadraticBezierCurve3(
            new THREE.Vector3(1.0, 0, 0),
            new THREE.Vector3(0, r * 0.75, s * r),
            new THREE.Vector3(-1.0, 0, 0)
          );
          rootGroup.add(
            new THREE.Mesh(new THREE.TubeGeometry(curve, 24, 0.04, 6, false), lineMat)
          );
        }
        const topC = new THREE.QuadraticBezierCurve3(
          new THREE.Vector3(1.0, 0, 0),
          new THREE.Vector3(0, r * 1.15, 0),
          new THREE.Vector3(-1.0, 0, 0)
        );
        rootGroup.add(
          new THREE.Mesh(new THREE.TubeGeometry(topC, 24, 0.04, 6, false), lineMat)
        );
      }
      animTargetA = rootGroup;
    } else {
      // Stage 4: Earth-Magnet Compass Sphere
      const dialTex = createCompassDialTexture(maxAniso);
      const base = new THREE.Mesh(
        new THREE.CylinderGeometry(1.5, 1.6, 0.22, 32),
        [
          new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.3, metalness: 0.8 }),
          new THREE.MeshStandardMaterial({ map: dialTex, roughness: 0.35 }),
          new THREE.MeshStandardMaterial({ color: 0x1e293b }),
        ]
      );
      base.rotation.x = 0.25;
      rootGroup.add(base);

      const needle = new THREE.Group();
      const nTip = new THREE.Mesh(
        new THREE.ConeGeometry(0.18, 1.1, 6),
        new THREE.MeshStandardMaterial({ color: 0xef4444, roughness: 0.25 })
      );
      nTip.rotation.x = -Math.PI / 2;
      nTip.position.z = -0.55;
      const sTip = new THREE.Mesh(
        new THREE.ConeGeometry(0.18, 1.1, 6),
        new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.25 })
      );
      sTip.rotation.x = Math.PI / 2;
      sTip.position.z = 0.55;
      needle.add(nTip, sTip);
      needle.position.set(0, 0.2, 0);
      base.add(needle);
      animTargetA = needle;
    }

    let frameId = 0;
    let disposed = false;
    const clock = new THREE.Clock();

    const afterDraw = (cb: () => void) => {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      if (typeof gl.fenceSync === 'function') {
        const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
        gl.flush();
        const poll = () => {
          if (disposed) return;
          const st = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
          if (st === gl.UNSIGNALED) frameId = window.setTimeout(poll, 5);
          else {
            if (sync) gl.deleteSync(sync);
            frameId = window.setTimeout(cb, 80);
          }
        };
        frameId = window.setTimeout(poll, 5);
      } else {
        frameId = window.setTimeout(cb, 80);
      }
    };

    const tick = () => {
      if (disposed) return;
      const t = clock.getElapsedTime();

      if (stageId === 1 && animTargetA) {
        animTargetA.position.x = 1.0 + Math.sin(t * 2.4) * 0.38;
        rootGroup.rotation.y = Math.sin(t * 0.6) * 0.3;
      } else if (stageId === 2 && animTargetA && animTargetB) {
        const offset = Math.sin(t * 2.0) * 0.28;
        animTargetA.position.x = -1.25 - offset;
        animTargetB.position.x = 1.25 + offset;
        rootGroup.rotation.y = Math.sin(t * 0.5) * 0.28;
      } else if (stageId === 3 && animTargetA) {
        animTargetA.rotation.y = t * 0.55;
      } else if (stageId === 4 && animTargetA) {
        animTargetA.rotation.y = Math.sin(t * 1.8) * 0.35;
      }

      renderer.render(scene, camera);
      if (isSoftwareGl) afterDraw(tick);
      else frameId = requestAnimationFrame(tick);
    };

    tick();

    const ro = new ResizeObserver(() => {
      if (disposed) return;
      const w = Math.max(container.clientWidth, 260);
      const h = Math.max(container.clientHeight, 140);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    });
    ro.observe(container);

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      ro.disconnect();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, [stageId]);

  return (
    <div
      ref={mountRef}
      aria-label="ภาพจำลอง 3 มิติประกอบคำถามวิทยาศาสตร์"
      className="w-full h-36 sm:h-40 rounded-xl overflow-hidden border-2 border-sky-400/50 bg-blue-950"
    />
  );
};
