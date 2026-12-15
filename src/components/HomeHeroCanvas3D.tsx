import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { ExplorerAvatarId } from '../types/game';
import {
  createBarMagnet3D,
  createExplorerCharacter,
  createHorseshoeMagnet3D,
  createMoleculeCluster3D,
  createParticleSpriteTexture,
  createPastelGlobe3D,
  createScienceFlask3D,
  ExplorerRig,
} from '../three/proceduralAssets';

interface HomeHeroCanvas3DProps {
  avatar: ExplorerAvatarId;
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

export const HomeHeroCanvas3D: React.FC<HomeHeroCanvas3DProps> = ({ avatar }) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const avatarRef = useRef<ExplorerAvatarId>(avatar);
  const explorerSlotRef = useRef<THREE.Group | null>(null);
  const explorerRigRef = useRef<ExplorerRig | null>(null);
  const rimTorusMatRef = useRef<THREE.MeshBasicMaterial | null>(null);

  useEffect(() => {
    avatarRef.current = avatar;
    const isBlue = avatar === 'nat';
    if (rimTorusMatRef.current) {
      rimTorusMatRef.current.color.setHex(isBlue ? 0x22d3ee : 0xec4899);
    }
    if (explorerSlotRef.current) {
      const slot = explorerSlotRef.current;
      while (slot.children.length > 0) {
        slot.remove(slot.children[0]);
      }
      // High-saturation Electric Cyan vs Hot Pink Explorer Suit
      const rig = createExplorerCharacter(isBlue ? 0x06b6d4 : 0xec4899);
      rig.group.scale.setScalar(1.24);
      slot.add(rig.group);
      explorerRigRef.current = rig;
    }
  }, [avatar]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = detectSoftwareWebGL();
    const width = Math.max(container.clientWidth, 260);
    const height = Math.max(container.clientHeight, 260);

    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      alpha: true,
      powerPreference: 'high-performance',
    });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.22;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.setSize(width, height);
    renderer.setClearColor(0x000000, 0);
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(40, width / height, 0.2, 50);
    camera.position.set(0, 2.35, 6.2);
    camera.lookAt(0, 1.45, 0);

    const pmrem = new THREE.PMREMGenerator(renderer);
    scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();

    const hemi = new THREE.HemisphereLight(0x22d3ee, 0x7c3aed, 1.25);
    scene.add(hemi);

    const keyLight = new THREE.DirectionalLight(0xffffff, 1.6);
    keyLight.position.set(4, 6, 5);
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0xec4899, 1.0);
    rimLight.position.set(-4, 4, -3);
    scene.add(rimLight);

    // High-Saturation Electric Purple + Cyan Neon Pedestal Platform
    const pedestal = new THREE.Group();
    const topDisk = new THREE.Mesh(
      new THREE.CylinderGeometry(1.78, 1.55, 0.3, 32),
      new THREE.MeshStandardMaterial({
        color: 0x4c1d95,
        roughness: 0.28,
        metalness: 0.45,
      })
    );
    topDisk.position.y = -0.15;

    const rimTorusMat = new THREE.MeshBasicMaterial({
      color: avatarRef.current === 'nat' ? 0x22d3ee : 0xec4899,
    });
    rimTorusMatRef.current = rimTorusMat;
    const rimTorus = new THREE.Mesh(
      new THREE.TorusGeometry(1.78, 0.075, 10, 40),
      rimTorusMat
    );
    rimTorus.rotation.x = Math.PI / 2;
    rimTorus.position.y = -0.01;

    const haloRing1 = new THREE.Mesh(
      new THREE.TorusGeometry(2.18, 0.055, 8, 44),
      new THREE.MeshBasicMaterial({
        color: 0xec4899,
        transparent: true,
        opacity: 0.9,
      })
    );
    haloRing1.rotation.x = Math.PI / 2.25;
    haloRing1.position.y = 0.3;

    const haloRing2 = new THREE.Mesh(
      new THREE.TorusGeometry(2.38, 0.045, 8, 44),
      new THREE.MeshBasicMaterial({
        color: 0xfacc15,
        transparent: true,
        opacity: 0.88,
      })
    );
    haloRing2.rotation.x = -Math.PI / 2.6;
    haloRing2.position.y = 0.7;

    pedestal.add(topDisk, rimTorus, haloRing1, haloRing2);
    scene.add(pedestal);

    // Character Slot
    const explorerSlot = new THREE.Group();
    explorerSlotRef.current = explorerSlot;
    const initialRig = createExplorerCharacter(
      avatarRef.current === 'nat' ? 0x06b6d4 : 0xec4899
    );
    initialRig.group.scale.setScalar(1.24);
    explorerSlot.add(initialRig.group);
    explorerRigRef.current = initialRig;
    scene.add(explorerSlot);

    // Surrounding Vivid Science Props & Orbiting Energy Orbs
    const maxAniso = renderer.capabilities.getMaxAnisotropy();

    const barMagnet = createBarMagnet3D(1.42, 0.4, 0.44, maxAniso);
    barMagnet.position.set(-1.75, 2.2, 0.25);
    barMagnet.rotation.z = 0.28;
    scene.add(barMagnet);

    const globe = createPastelGlobe3D(0.48);
    globe.position.set(1.78, 2.25, 0.15);
    scene.add(globe);

    const molecule = createMoleculeCluster3D(0.52);
    molecule.position.set(-1.55, 0.92, 0.55);
    scene.add(molecule);

    const flask = createScienceFlask3D(0x4ade80, 0.68);
    flask.position.set(1.44, 0.02, 0.55);
    scene.add(flask);

    const uMagnet = createHorseshoeMagnet3D(0.65, maxAniso);
    uMagnet.position.set(-1.35, 0.24, -0.35);
    uMagnet.rotation.y = 0.5;
    scene.add(uMagnet);

    // Orbiting Vivid Energy Balls
    const energyOrbs: { mesh: THREE.Mesh; angle: number; radius: number; y: number }[] = [];
    const orbPalette = [0xfacc15, 0x22d3ee, 0xec4899, 0x4ade80, 0xf97316];
    for (let i = 0; i < 5; i += 1) {
      const orb = new THREE.Mesh(
        new THREE.SphereGeometry(0.14, 12, 10),
        new THREE.MeshBasicMaterial({ color: orbPalette[i] })
      );
      scene.add(orb);
      energyOrbs.push({
        mesh: orb,
        angle: (i / 5) * Math.PI * 2,
        radius: 1.95,
        y: 0.7 + (i % 3) * 0.55,
      });
    }

    // High-Saturation Neon Sparkle Particles
    const pCount = 42;
    const pPos = new Float32Array(pCount * 3);
    const pCol = new Float32Array(pCount * 3);
    const pBaseY = new Float32Array(pCount);
    const cols = [
      new THREE.Color(0xfacc15), // lemon yellow
      new THREE.Color(0xec4899), // hot pink
      new THREE.Color(0x22d3ee), // cyan neon
      new THREE.Color(0x4ade80), // neon green
      new THREE.Color(0xf97316), // bright orange
    ];
    for (let i = 0; i < pCount; i += 1) {
      const ang = (i / pCount) * Math.PI * 2 * 2.3;
      const rad = 1.15 + (i % 4) * 0.42;
      const y = 0.3 + (i % 7) * 0.45;
      pPos[i * 3] = Math.cos(ang) * rad;
      pPos[i * 3 + 1] = y;
      pPos[i * 3 + 2] = Math.sin(ang) * rad;
      pBaseY[i] = y;
      const c = cols[i % cols.length];
      pCol[i * 3] = c.r;
      pCol[i * 3 + 1] = c.g;
      pCol[i * 3 + 2] = c.b;
    }
    const pGeo = new THREE.BufferGeometry();
    pGeo.setAttribute('position', new THREE.BufferAttribute(pPos, 3));
    pGeo.setAttribute('color', new THREE.BufferAttribute(pCol, 3));
    const sparkles = new THREE.Points(
      pGeo,
      new THREE.PointsMaterial({
        size: 0.3,
        map: createParticleSpriteTexture(),
        vertexColors: true,
        transparent: true,
        opacity: 0.98,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      })
    );
    scene.add(sparkles);

    const clock = new THREE.Clock();
    let frameId = 0;
    let disposed = false;

    const afterDraw = (cb: () => void) => {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      if (typeof gl.fenceSync === 'function') {
        const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
        gl.flush();
        const poll = () => {
          if (disposed) return;
          const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
          if (state === gl.UNSIGNALED) {
            frameId = window.setTimeout(poll, 5);
          } else {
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

      if (explorerRigRef.current) {
        const rig = explorerRigRef.current;
        rig.group.rotation.y = Math.sin(t * 0.85) * 0.3;
        rig.group.position.y = Math.sin(t * 2.2) * 0.05;
        rig.rightArm.rotation.x = -0.58 + Math.sin(t * 2.6) * 0.22;
        rig.leftArm.rotation.x = Math.sin(t * 1.8) * 0.14;
        if (rig.backpackCore) {
          rig.backpackCore.rotation.y = t * 2.8;
        }
      }

      haloRing1.rotation.z = t * 0.85;
      haloRing2.rotation.z = -t * 0.65;

      for (const eo of energyOrbs) {
        const a = eo.angle + t * 1.35;
        eo.mesh.position.set(
          Math.cos(a) * eo.radius,
          eo.y + Math.sin(t * 2.4 + eo.angle) * 0.25,
          Math.sin(a) * eo.radius
        );
      }

      barMagnet.rotation.y = t * 0.95;
      barMagnet.position.y = 2.2 + Math.sin(t * 1.9) * 0.14;
      globe.rotation.y = t * 0.75;
      globe.position.y = 2.25 + Math.cos(t * 1.7) * 0.12;
      molecule.rotation.y = -t * 0.85;
      molecule.rotation.x = Math.sin(t * 1.0) * 0.28;
      molecule.position.y = 0.95 + Math.sin(t * 2.1 + 1) * 0.12;
      uMagnet.rotation.y = 0.5 + Math.sin(t * 1.2) * 0.5;
      uMagnet.position.y = 0.26 + Math.cos(t * 1.9) * 0.08;

      const attr = sparkles.geometry.getAttribute('position') as THREE.BufferAttribute;
      for (let i = 0; i < pCount; i += 1) {
        attr.setY(i, pBaseY[i] + Math.sin(t * 2.0 + i) * 0.16);
      }
      attr.needsUpdate = true;
      sparkles.rotation.y = t * 0.28;

      renderer.render(scene, camera);

      if (isSoftwareGl) {
        afterDraw(tick);
      } else {
        frameId = requestAnimationFrame(tick);
      }
    };

    const handleResize = () => {
      if (disposed) return;
      const w = Math.max(container.clientWidth, 260);
      const h = Math.max(container.clientHeight, 260);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };

    const ro = new ResizeObserver(handleResize);
    ro.observe(container);

    tick();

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
  }, []);

  return (
    <div
      ref={mountRef}
      className="w-full h-[250px] sm:h-[310px] lg:h-[380px] select-none"
      aria-label="ตัวละครนักสำรวจวิทยาศาสตร์ 3 มิติและอุปกรณ์ทดลองแม่เหล็กนีออน"
    />
  );
};
