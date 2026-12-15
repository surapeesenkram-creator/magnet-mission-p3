import * as THREE from 'three';
import { MagneticObjectData } from '../types/game';

export function createPoleLabelTexture(
  label: 'N' | 'S',
  bgHex: string,
  maxAnisotropy: number
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = bgHex;
  ctx.fillRect(0, 0, 256, 256);

  ctx.strokeStyle = 'rgba(255,255,255,0.35)';
  ctx.lineWidth = 12;
  ctx.strokeRect(14, 14, 228, 228);

  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 148px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, 128, 134);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

export function createCompassDialTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#172554';
  ctx.fillRect(0, 0, 512, 512);

  // Inner radial glow
  const grad = ctx.createRadialGradient(256, 256, 20, 256, 256, 230);
  grad.addColorStop(0, '#1e3a8a');
  grad.addColorStop(1, '#0f172a');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(256, 256, 232, 0, Math.PI * 2);
  ctx.fill();

  // Bright gold outer bezel
  ctx.beginPath();
  ctx.arc(256, 256, 236, 0, Math.PI * 2);
  ctx.strokeStyle = '#fbbf24';
  ctx.lineWidth = 14;
  ctx.stroke();

  for (let deg = 0; deg < 360; deg += 15) {
    const rad = (deg * Math.PI) / 180;
    const inner = deg % 45 === 0 ? 184 : 208;
    const outer = 224;
    ctx.beginPath();
    ctx.moveTo(256 + Math.cos(rad) * inner, 256 + Math.sin(rad) * inner);
    ctx.lineTo(256 + Math.cos(rad) * outer, 256 + Math.sin(rad) * outer);
    ctx.strokeStyle = deg % 90 === 0 ? '#fef08a' : '#60a5fa';
    ctx.lineWidth = deg % 90 === 0 ? 6 : 2.5;
    ctx.stroke();
  }

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = 'bold 54px sans-serif';
  ctx.fillStyle = '#f87171';
  ctx.fillText('N', 256, 78);

  ctx.fillStyle = '#60a5fa';
  ctx.fillText('S', 256, 434);

  ctx.fillStyle = '#e2e8f0';
  ctx.font = 'bold 42px sans-serif';
  ctx.fillText('E', 432, 256);
  ctx.fillText('W', 80, 256);

  ctx.font = 'bold 26px sans-serif';
  ctx.fillStyle = '#fde047';
  ctx.fillText('เหนือ', 256, 124);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

export function createGroundGridTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  // Lush vibrant mint-emerald science meadow
  ctx.fillStyle = '#2dd4bf';
  ctx.fillRect(0, 0, 512, 512);

  const baseGrad = ctx.createLinearGradient(0, 0, 512, 512);
  baseGrad.addColorStop(0, '#22c55e');
  baseGrad.addColorStop(0.5, '#10b981');
  baseGrad.addColorStop(1, '#14b8a6');
  ctx.fillStyle = baseGrad;
  ctx.fillRect(0, 0, 512, 512);

  // Soft stylized grass patches
  for (let i = 0; i < 320; i += 1) {
    const x = Math.abs((Math.sin(i * 12.9898) * 43758.5453) % 1) * 512;
    const y = Math.abs((Math.sin(i * 78.233) * 43758.5453) % 1) * 512;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.08)' : 'rgba(6, 78, 59, 0.08)';
    ctx.beginPath();
    ctx.arc(x, y, 8 + (i % 6), 0, Math.PI * 2);
    ctx.fill();
  }

  // Subtle glowing cyan science coordinate grid
  ctx.strokeStyle = 'rgba(224, 242, 254, 0.16)';
  ctx.lineWidth = 2;
  for (let p = 0; p <= 512; p += 128) {
    ctx.beginPath();
    ctx.moveTo(p, 0);
    ctx.lineTo(p, 512);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, p);
    ctx.lineTo(512, p);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(14, 14);
  tex.anisotropy = maxAnisotropy;
  return tex;
}

export function createParticleSpriteTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext('2d')!;

  const grad = ctx.createRadialGradient(32, 32, 2, 32, 32, 30);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.35, 'rgba(255,255,255,0.8)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 64, 64);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export interface ExplorerRig {
  group: THREE.Group;
  leftLeg: THREE.Group;
  rightLeg: THREE.Group;
  leftArm: THREE.Group;
  rightArm: THREE.Group;
  wandTip: THREE.Object3D;
  backpackCore: THREE.Mesh;
}

export function createExplorerCharacter(suitColorHex: number): ExplorerRig {
  const group = new THREE.Group();

  const labCoatMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.42,
    metalness: 0.05,
  });
  const suitAccentMat = new THREE.MeshStandardMaterial({
    color: suitColorHex,
    roughness: 0.35,
    metalness: 0.18,
  });
  const bootMat = new THREE.MeshStandardMaterial({
    color: 0x312e81,
    roughness: 0.55,
    metalness: 0.2,
  });
  const skinMat = new THREE.MeshStandardMaterial({
    color: 0xffedd5,
    roughness: 0.65,
    metalness: 0.0,
  });
  const visorMat = new THREE.MeshStandardMaterial({
    color: 0x38bdf8,
    emissive: 0x0ea5e9,
    emissiveIntensity: 0.35,
    roughness: 0.15,
    metalness: 0.3,
    transparent: true,
    opacity: 0.48,
  });
  const metalMat = new THREE.MeshStandardMaterial({
    color: 0xe2e8f0,
    roughness: 0.22,
    metalness: 0.85,
  });

  // Cute chunky legs & boots (bottom-center pivot y = 0)
  const makeLeg = (offsetX: number) => {
    const legPivot = new THREE.Group();
    legPivot.position.set(offsetX, 0.68, 0);

    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.13, 0.46, 12), suitAccentMat);
    leg.position.y = -0.23;
    leg.castShadow = true;

    const boot = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.24, 0.38), bootMat);
    boot.position.set(0, -0.56, 0.05);
    boot.castShadow = true;

    const bootSole = new THREE.Mesh(
      new THREE.BoxGeometry(0.3, 0.07, 0.4),
      new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.5 })
    );
    bootSole.position.set(0, -0.65, 0.05);

    legPivot.add(leg, boot, bootSole);
    return legPivot;
  };

  const leftLeg = makeLeg(-0.2);
  const rightLeg = makeLeg(0.2);
  group.add(leftLeg, rightLeg);

  // Cute Scientist Lab Coat Torso
  const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.42, 0.78, 16), labCoatMat);
  torso.position.y = 1.08;
  torso.castShadow = true;
  torso.receiveShadow = true;
  group.add(torso);

  // Colorful Inner Shirt & Belt
  const shirtStrip = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.55, 0.1), suitAccentMat);
  shirtStrip.position.set(0, 1.12, 0.34);
  group.add(shirtStrip);

  const belt = new THREE.Mesh(
    new THREE.CylinderGeometry(0.4, 0.4, 0.1, 16),
    new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.35, metalness: 0.3 })
  );
  belt.position.y = 0.88;
  group.add(belt);

  // Science Backpack with Spinning Glowing Magnet Core
  const pack = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.56, 0.28), suitAccentMat);
  pack.position.set(0, 1.12, -0.36);
  pack.castShadow = true;
  group.add(pack);

  const backpackCore = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.16, 0),
    new THREE.MeshStandardMaterial({
      color: 0x5eead4,
      emissive: 0x14b8a6,
      emissiveIntensity: 0.85,
      roughness: 0.15,
      metalness: 0.3,
    })
  );
  backpackCore.position.set(0, 1.14, -0.54);
  group.add(backpackCore);

  // Cute Chibi Head + Expressive Eyes + Science Goggles/Helmet Rim
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.38, 22, 18), skinMat);
  head.position.y = 1.82;
  head.castShadow = true;
  group.add(head);

  // Cute Hair / Explorer Cap
  const capDome = new THREE.Mesh(
    new THREE.SphereGeometry(0.41, 20, 14, 0, Math.PI * 2, 0, Math.PI * 0.55),
    suitAccentMat
  );
  capDome.position.y = 1.85;
  capDome.rotation.x = -0.18;
  capDome.castShadow = true;
  group.add(capDome);

  // Cute Expressive Eyes + Rosy Cheeks
  const eyeMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.2 });
  const eyeL = new THREE.Mesh(new THREE.SphereGeometry(0.055, 10, 10), eyeMat);
  eyeL.position.set(-0.13, 1.8, 0.34);
  const eyeR = new THREE.Mesh(new THREE.SphereGeometry(0.055, 10, 10), eyeMat);
  eyeR.position.set(0.13, 1.8, 0.34);

  const cheekMat = new THREE.MeshStandardMaterial({ color: 0xf472b6, roughness: 0.8 });
  const cheekL = new THREE.Mesh(new THREE.SphereGeometry(0.05, 8, 8), cheekMat);
  cheekL.scale.set(1.2, 0.7, 0.5);
  cheekL.position.set(-0.22, 1.72, 0.31);
  const cheekR = new THREE.Mesh(new THREE.SphereGeometry(0.05, 8, 8), cheekMat);
  cheekR.scale.set(1.2, 0.7, 0.5);
  cheekR.position.set(0.22, 1.72, 0.31);

  // Clear Protective Science Visor
  const visor = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.4, 0.24, 20, 1, true, -0.9, 1.8), visorMat);
  visor.position.set(0, 1.81, 0.03);

  // Cute Glowing Antenna
  const antStem = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.03, 0.26, 8), metalMat);
  antStem.position.set(0.22, 2.22, -0.05);
  const antOrb = new THREE.Mesh(
    new THREE.SphereGeometry(0.075, 12, 10),
    new THREE.MeshStandardMaterial({
      color: 0xfde047,
      emissive: 0xfacc15,
      emissiveIntensity: 0.85,
      roughness: 0.2,
    })
  );
  antOrb.position.set(0.22, 2.36, -0.05);

  group.add(eyeL, eyeR, cheekL, cheekR, visor, antStem, antOrb);

  // Left Arm
  const leftArm = new THREE.Group();
  leftArm.position.set(-0.46, 1.38, 0);
  const leftSleeve = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.1, 0.48, 10), labCoatMat);
  leftSleeve.position.y = -0.22;
  leftSleeve.castShadow = true;
  const leftGlove = new THREE.Mesh(new THREE.SphereGeometry(0.12, 10, 10), suitAccentMat);
  leftGlove.position.y = -0.48;
  leftArm.add(leftSleeve, leftGlove);
  group.add(leftArm);

  // Right Arm + Cute Oversized Glowing U-Shaped Magnet Tool
  const rightArm = new THREE.Group();
  rightArm.position.set(0.46, 1.38, 0);
  const rightSleeve = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.1, 0.48, 10), labCoatMat);
  rightSleeve.position.y = -0.22;
  rightSleeve.castShadow = true;
  const rightGlove = new THREE.Mesh(new THREE.SphereGeometry(0.12, 10, 10), suitAccentMat);
  rightGlove.position.y = -0.48;

  const wandHandle = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.36, 10), metalMat);
  wandHandle.rotation.x = Math.PI / 2;
  wandHandle.position.set(0, -0.48, 0.22);

  // Curved U-Magnet Head
  const uCurve = new THREE.Mesh(
    new THREE.TorusGeometry(0.14, 0.05, 10, 18, Math.PI),
    new THREE.MeshStandardMaterial({ color: 0xf43f5e, roughness: 0.3, metalness: 0.3 })
  );
  uCurve.rotation.x = Math.PI / 2;
  uCurve.rotation.z = Math.PI;
  uCurve.position.set(0, -0.48, 0.42);

  const redTip = new THREE.Mesh(
    new THREE.BoxGeometry(0.09, 0.09, 0.16),
    new THREE.MeshStandardMaterial({
      color: 0xef4444,
      emissive: 0xef4444,
      emissiveIntensity: 0.25,
      roughness: 0.25,
    })
  );
  redTip.position.set(-0.14, -0.48, 0.5);

  const blueTip = new THREE.Mesh(
    new THREE.BoxGeometry(0.09, 0.09, 0.16),
    new THREE.MeshStandardMaterial({
      color: 0x3b82f6,
      emissive: 0x3b82f6,
      emissiveIntensity: 0.25,
      roughness: 0.25,
    })
  );
  blueTip.position.set(0.14, -0.48, 0.5);

  const wandTip = new THREE.Object3D();
  wandTip.position.set(0, -0.48, 0.65);

  rightArm.add(rightSleeve, rightGlove, wandHandle, uCurve, redTip, blueTip, wandTip);
  group.add(rightArm);

  return { group, leftLeg, rightLeg, leftArm, rightArm, wandTip, backpackCore };
}

export function createBarMagnet3D(
  length: number,
  height: number,
  depth: number,
  maxAnisotropy: number
): THREE.Group {
  const group = new THREE.Group();
  const halfLen = length / 2;

  const nTex = createPoleLabelTexture('N', '#ef4444', maxAnisotropy);
  const sTex = createPoleLabelTexture('S', '#2563eb', maxAnisotropy);

  const northMat = new THREE.MeshStandardMaterial({
    map: nTex,
    roughness: 0.32,
    metalness: 0.25,
  });
  const southMat = new THREE.MeshStandardMaterial({
    map: sTex,
    roughness: 0.32,
    metalness: 0.25,
  });
  const collarMat = new THREE.MeshStandardMaterial({
    color: 0xf8fafc,
    roughness: 0.2,
    metalness: 0.8,
  });

  const northMesh = new THREE.Mesh(new THREE.BoxGeometry(halfLen, height, depth), northMat);
  northMesh.position.x = halfLen / 2;
  northMesh.castShadow = true;
  northMesh.receiveShadow = true;

  const southMesh = new THREE.Mesh(new THREE.BoxGeometry(halfLen, height, depth), southMat);
  southMesh.position.x = -halfLen / 2;
  southMesh.castShadow = true;
  southMesh.receiveShadow = true;

  const collar = new THREE.Mesh(
    new THREE.BoxGeometry(length * 0.08, height + 0.05, depth + 0.05),
    collarMat
  );
  collar.castShadow = true;

  group.add(northMesh, southMesh, collar);
  return group;
}

export function createCrystalCluster(colorHex: number, scale = 1): THREE.Group {
  const group = new THREE.Group();
  const crystalMat = new THREE.MeshStandardMaterial({
    color: colorHex,
    emissive: colorHex,
    emissiveIntensity: 0.35,
    roughness: 0.15,
    metalness: 0.25,
    flatShading: true,
  });
  const baseMat = new THREE.MeshStandardMaterial({
    color: 0x475569,
    roughness: 0.85,
    flatShading: true,
  });

  const rockBase = new THREE.Mesh(new THREE.DodecahedronGeometry(1.15, 0), baseMat);
  rockBase.scale.set(1.2, 0.55, 1.1);
  rockBase.position.y = 0.4;
  rockBase.castShadow = true;
  rockBase.receiveShadow = true;

  const spire1 = new THREE.Mesh(new THREE.ConeGeometry(0.58, 2.5, 6), crystalMat);
  spire1.position.set(0, 1.5, 0);
  spire1.rotation.z = 0.08;
  spire1.castShadow = true;

  const spire2 = new THREE.Mesh(new THREE.ConeGeometry(0.42, 1.85, 6), crystalMat);
  spire2.position.set(0.65, 1.1, 0.25);
  spire2.rotation.z = -0.32;
  spire2.castShadow = true;

  const spire3 = new THREE.Mesh(new THREE.ConeGeometry(0.38, 1.6, 6), crystalMat);
  spire3.position.set(-0.6, 0.95, -0.2);
  spire3.rotation.z = 0.38;
  spire3.castShadow = true;

  group.add(rockBase, spire1, spire2, spire3);
  group.scale.setScalar(scale);
  return group;
}

export function createScienceLabPod(accentHex: number, scale = 1): THREE.Group {
  const group = new THREE.Group();

  const whiteDomeMat = new THREE.MeshStandardMaterial({
    color: 0xf8fafc,
    roughness: 0.25,
    metalness: 0.1,
  });
  const trimMat = new THREE.MeshStandardMaterial({
    color: 0x334155,
    roughness: 0.45,
    metalness: 0.5,
  });
  const glassMat = new THREE.MeshStandardMaterial({
    color: 0x38bdf8,
    emissive: 0x0ea5e9,
    emissiveIntensity: 0.3,
    roughness: 0.15,
    metalness: 0.2,
  });
  const glowMat = new THREE.MeshStandardMaterial({
    color: accentHex,
    emissive: accentHex,
    emissiveIntensity: 0.75,
    roughness: 0.2,
  });

  // Base platform
  const base = new THREE.Mesh(new THREE.CylinderGeometry(2.6, 2.9, 0.45, 24), trimMat);
  base.position.y = 0.22;
  base.receiveShadow = true;

  // Dome shell
  const dome = new THREE.Mesh(
    new THREE.SphereGeometry(2.2, 24, 16, 0, Math.PI * 2, 0, Math.PI * 0.52),
    whiteDomeMat
  );
  dome.position.y = 0.4;
  dome.castShadow = true;
  dome.receiveShadow = true;

  // Glowing Energy Ring Belt
  const ring = new THREE.Mesh(new THREE.TorusGeometry(2.22, 0.08, 10, 32), glowMat);
  ring.rotation.x = Math.PI / 2;
  ring.position.y = 0.55;

  // Lab Window Arch
  const windowArch = new THREE.Mesh(new THREE.BoxGeometry(1.1, 1.15, 0.4), glassMat);
  windowArch.position.set(0, 1.0, 2.02);

  // Roof Antenna Spire
  const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.1, 1.1, 10), trimMat);
  mast.position.y = 2.95;
  const dish = new THREE.Mesh(new THREE.ConeGeometry(0.45, 0.35, 12), glowMat);
  dish.rotation.x = Math.PI;
  dish.position.y = 3.55;

  group.add(base, dome, ring, windowArch, mast, dish);
  group.scale.setScalar(scale);
  return group;
}

export function createMagneticProp3D(item: MagneticObjectData): THREE.Group {
  const group = new THREE.Group();

  const ironMat = new THREE.MeshStandardMaterial({
    color: 0xe2e8f0,
    roughness: 0.22,
    metalness: 0.88,
  });
  const darkIronMat = new THREE.MeshStandardMaterial({
    color: 0x64748b,
    roughness: 0.35,
    metalness: 0.8,
  });

  if (item.shape === 'nail') {
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.09, 1.05, 12), ironMat);
    shaft.rotation.z = Math.PI / 2;
    shaft.position.y = 0.25;
    const head = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 0.11, 14), darkIronMat);
    head.rotation.z = Math.PI / 2;
    head.position.set(-0.54, 0.25, 0);
    const tip = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.3, 12), ironMat);
    tip.rotation.z = -Math.PI / 2;
    tip.position.set(0.65, 0.25, 0);
    group.add(shaft, head, tip);
  } else if (item.shape === 'clip') {
    const loop1 = new THREE.Mesh(new THREE.TorusGeometry(0.36, 0.065, 10, 24), ironMat);
    loop1.rotation.x = Math.PI / 2;
    loop1.scale.set(1.4, 0.75, 1);
    loop1.position.y = 0.16;
    const loop2 = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.055, 10, 20), ironMat);
    loop2.rotation.x = Math.PI / 2;
    loop2.scale.set(1.3, 0.68, 1);
    loop2.position.set(0.08, 0.16, 0);
    group.add(loop1, loop2);
  } else if (item.shape === 'bolt') {
    const hexHead = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.34, 0.26, 6), darkIronMat);
    hexHead.position.y = 0.2;
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.17, 0.65, 12), ironMat);
    stem.position.y = 0.6;
    const washer = new THREE.Mesh(new THREE.CylinderGeometry(0.44, 0.44, 0.06, 16), ironMat);
    washer.position.y = 0.05;
    group.add(washer, hexHead, stem);
  } else if (item.shape === 'coin') {
    const nickelMat = new THREE.MeshStandardMaterial({
      color: 0xf8fafc,
      roughness: 0.18,
      metalness: 0.92,
    });
    const coinBody = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.45, 0.11, 24), nickelMat);
    coinBody.position.y = 0.48;
    coinBody.rotation.x = Math.PI / 2.2;
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.43, 0.045, 10, 24), darkIronMat);
    rim.position.copy(coinBody.position);
    rim.rotation.copy(coinBody.rotation);
    group.add(coinBody, rim);
  } else if (item.shape === 'eraser') {
    const pinkRubber = new THREE.Mesh(
      new THREE.BoxGeometry(0.58, 0.3, 0.46),
      new THREE.MeshStandardMaterial({ color: 0xf472b6, roughness: 0.82, metalness: 0.0 })
    );
    pinkRubber.position.set(-0.18, 0.17, 0);
    const blueRubber = new THREE.Mesh(
      new THREE.BoxGeometry(0.32, 0.3, 0.46),
      new THREE.MeshStandardMaterial({ color: 0x38bdf8, roughness: 0.82, metalness: 0.0 })
    );
    blueRubber.position.set(0.25, 0.17, 0);
    group.add(pinkRubber, blueRubber);
  } else if (item.shape === 'ruler') {
    const plasticMat = new THREE.MeshStandardMaterial({
      color: 0xfacc15,
      roughness: 0.35,
      metalness: 0.05,
    });
    const body = new THREE.Mesh(new THREE.BoxGeometry(1.35, 0.09, 0.36), plasticMat);
    body.position.y = 0.14;
    body.rotation.y = 0.3;
    const stripe = new THREE.Mesh(
      new THREE.BoxGeometry(1.24, 0.1, 0.07),
      new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.7 })
    );
    stripe.position.set(0, 0.14, 0);
    stripe.rotation.y = 0.3;
    group.add(body, stripe);
  } else if (item.shape === 'spoon') {
    const woodMat = new THREE.MeshStandardMaterial({
      color: 0xd97706,
      roughness: 0.75,
      metalness: 0.0,
    });
    const bowl = new THREE.Mesh(new THREE.SphereGeometry(0.3, 14, 10), woodMat);
    bowl.scale.set(1.2, 0.45, 0.9);
    bowl.position.set(0.4, 0.16, 0);
    const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.085, 0.9, 10), woodMat);
    handle.rotation.z = Math.PI / 2;
    handle.position.set(-0.2, 0.16, 0);
    group.add(bowl, handle);
  } else {
    const aluMat = new THREE.MeshStandardMaterial({
      color: 0xf43f5e,
      roughness: 0.28,
      metalness: 0.72,
    });
    const topMat = new THREE.MeshStandardMaterial({
      color: 0xf1f5f9,
      roughness: 0.22,
      metalness: 0.85,
    });
    const cylinder = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 0.78, 18), aluMat);
    cylinder.position.y = 0.4;
    const lid = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.28, 0.06, 18), topMat);
    lid.position.y = 0.81;
    group.add(cylinder, lid);
  }

  // Bright Glowing Base Ring
  const ring = new THREE.Mesh(
    new THREE.RingGeometry(0.68, 0.82, 28),
    new THREE.MeshBasicMaterial({
      color: 0xfef08a,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.78,
    })
  );
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.04;
  ring.name = 'indicatorRing';
  group.add(ring);

  group.traverse((child) => {
    if ((child as THREE.Mesh).isMesh && child.name !== 'indicatorRing') {
      child.castShadow = true;
      child.receiveShadow = true;
    }
  });

  return group;
}

export function createPineTreeGroup(scale = 1, tintColor = 0x22c55e): THREE.Group {
  const group = new THREE.Group();
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x92400e, roughness: 0.85 });
  const leafMat1 = new THREE.MeshStandardMaterial({ color: tintColor, roughness: 0.65 });
  const leafMat2 = new THREE.MeshStandardMaterial({
    color: new THREE.Color(tintColor).multiplyScalar(0.85),
    roughness: 0.68,
  });

  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.34, 1.6, 8), trunkMat);
  trunk.position.y = 0.8;
  trunk.castShadow = true;

  const cone1 = new THREE.Mesh(new THREE.ConeGeometry(1.42, 2.0, 9), leafMat2);
  cone1.position.y = 2.2;
  cone1.castShadow = true;

  const cone2 = new THREE.Mesh(new THREE.ConeGeometry(1.06, 1.7, 9), leafMat1);
  cone2.position.y = 3.2;
  cone2.castShadow = true;

  const cone3 = new THREE.Mesh(new THREE.ConeGeometry(0.7, 1.3, 9), leafMat1);
  cone3.position.y = 4.1;
  cone3.castShadow = true;

  group.add(trunk, cone1, cone2, cone3);
  group.scale.setScalar(scale);
  return group;
}

export function createRockCluster(scale = 1): THREE.Group {
  const group = new THREE.Group();
  const rockMat = new THREE.MeshStandardMaterial({
    color: 0x64748b,
    roughness: 0.82,
    metalness: 0.1,
    flatShading: true,
  });

  const mainRock = new THREE.Mesh(new THREE.DodecahedronGeometry(1.1, 0), rockMat);
  mainRock.scale.set(1.2, 0.8, 1.0);
  mainRock.position.y = 0.65;
  mainRock.castShadow = true;
  mainRock.receiveShadow = true;

  const sideRock = new THREE.Mesh(new THREE.DodecahedronGeometry(0.65, 0), rockMat);
  sideRock.position.set(0.9, 0.38, 0.4);
  sideRock.castShadow = true;

  const smallRock = new THREE.Mesh(new THREE.DodecahedronGeometry(0.45, 0), rockMat);
  smallRock.position.set(-0.7, 0.25, 0.6);
  smallRock.castShadow = true;

  group.add(mainRock, sideRock, smallRock);
  group.scale.setScalar(scale);
  return group;
}

export function createPastelCloud3D(scale = 1, tintHex = 0xffffff): THREE.Group {
  const group = new THREE.Group();
  const cloudMat = new THREE.MeshStandardMaterial({
    color: tintHex,
    emissive: 0xfce7f3,
    emissiveIntensity: 0.16,
    roughness: 0.9,
    metalness: 0.0,
  });

  const puffs: [number, number, number, number][] = [
    [0, 0.25, 0, 1.05],
    [-0.95, 0.05, 0.1, 0.78],
    [0.95, 0.08, -0.08, 0.82],
    [-0.45, 0.45, -0.25, 0.72],
    [0.48, 0.42, 0.22, 0.7],
    [1.65, -0.08, 0.05, 0.56],
    [-1.6, -0.1, -0.05, 0.54],
  ];

  for (const [x, y, z, r] of puffs) {
    const puff = new THREE.Mesh(new THREE.SphereGeometry(r, 14, 12), cloudMat);
    puff.position.set(x, y, z);
    puff.scale.y = 0.76;
    group.add(puff);
  }

  group.scale.setScalar(scale);
  return group;
}

export function createPastelRainbowArch3D(radius = 28, tubeRadius = 0.46): THREE.Group {
  const group = new THREE.Group();
  const pastelBands = [
    0xfda4af, // pastel coral pink
    0xfdba74, // pastel peach
    0xfef08a, // pastel lemon yellow
    0x86efac, // pastel mint green
    0x93c5fd, // pastel sky blue
    0xd8b4fe, // pastel lavender
  ];

  pastelBands.forEach((hex, idx) => {
    const bandRadius = radius - idx * (tubeRadius * 1.75);
    const mat = new THREE.MeshStandardMaterial({
      color: hex,
      emissive: hex,
      emissiveIntensity: 0.28,
      roughness: 0.35,
      metalness: 0.05,
      transparent: true,
      opacity: 0.86,
    });
    const arc = new THREE.Mesh(
      new THREE.TorusGeometry(bandRadius, tubeRadius, 10, 48, Math.PI),
      mat
    );
    group.add(arc);
  });

  return group;
}

export function createFloatingSkyIsland3D(
  topColorHex = 0x6ee7b7,
  crystalHex = 0xd8b4fe,
  scale = 1
): THREE.Group {
  const group = new THREE.Group();

  const rockMat = new THREE.MeshStandardMaterial({
    color: 0xc4b5fd,
    roughness: 0.78,
    metalness: 0.08,
    flatShading: true,
  });
  const grassMat = new THREE.MeshStandardMaterial({
    color: topColorHex,
    roughness: 0.65,
    metalness: 0.05,
  });

  const underCone = new THREE.Mesh(new THREE.ConeGeometry(2.4, 3.2, 7), rockMat);
  underCone.rotation.x = Math.PI;
  underCone.position.y = -1.6;

  const topDeck = new THREE.Mesh(new THREE.CylinderGeometry(2.55, 2.35, 0.55, 16), grassMat);
  topDeck.position.y = 0.22;

  const crystals = createCrystalCluster(crystalHex, 0.78);
  crystals.position.set(-0.7, 0.45, -0.3);

  const miniTree = createPineTreeGroup(0.55, 0x5eead4);
  miniTree.position.set(0.95, 0.45, 0.4);

  const glowRing = new THREE.Mesh(
    new THREE.TorusGeometry(2.75, 0.06, 8, 32),
    new THREE.MeshBasicMaterial({
      color: 0xfef08a,
      transparent: true,
      opacity: 0.7,
    })
  );
  glowRing.rotation.x = Math.PI / 2;
  glowRing.position.y = 0.05;

  group.add(underCone, topDeck, crystals, miniTree, glowRing);
  group.scale.setScalar(scale);
  return group;
}

export function createMoleculeCluster3D(scale = 1): THREE.Group {
  const group = new THREE.Group();
  const atomSpecs: { pos: [number, number, number]; r: number; color: number }[] = [
    { pos: [0, 0, 0], r: 0.36, color: 0xc084fc },
    { pos: [0.85, 0.42, 0.18], r: 0.24, color: 0x7dd3fc },
    { pos: [-0.82, 0.35, -0.22], r: 0.24, color: 0xf9a8d4 },
    { pos: [0.18, -0.78, 0.45], r: 0.22, color: 0x6ee7b7 },
    { pos: [-0.25, 0.76, 0.52], r: 0.2, color: 0xfde047 },
  ];

  const bondMat = new THREE.MeshStandardMaterial({
    color: 0xf8fafc,
    roughness: 0.25,
    metalness: 0.4,
  });

  const origin = new THREE.Vector3(0, 0, 0);
  atomSpecs.forEach((atom, idx) => {
    const mat = new THREE.MeshStandardMaterial({
      color: atom.color,
      emissive: atom.color,
      emissiveIntensity: 0.28,
      roughness: 0.2,
      metalness: 0.25,
    });
    const sphere = new THREE.Mesh(new THREE.SphereGeometry(atom.r, 18, 14), mat);
    sphere.position.set(...atom.pos);
    group.add(sphere);

    if (idx > 0) {
      const target = new THREE.Vector3(...atom.pos);
      const len = origin.distanceTo(target);
      const bond = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, len, 8), bondMat);
      bond.position.copy(target).multiplyScalar(0.5);
      bond.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), target.clone().normalize());
      group.add(bond);
    }
  });

  group.scale.setScalar(scale);
  return group;
}

export function createPastelGlobe3D(radius = 0.75): THREE.Group {
  const group = new THREE.Group();

  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#7dd3fc';
  ctx.fillRect(0, 0, 256, 128);
  ctx.fillStyle = '#86efac';
  const continents: [number, number, number, number][] = [
    [52, 48, 28, 22],
    [135, 38, 36, 20],
    [182, 74, 24, 18],
    [76, 86, 18, 24],
    [220, 44, 20, 22],
  ];
  for (const [cx, cy, rx, ry] of continents) {
    ctx.beginPath();
    ctx.ellipse(cx, cy, rx, ry, 0.2, 0, Math.PI * 2);
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;

  const globe = new THREE.Mesh(
    new THREE.SphereGeometry(radius, 24, 18),
    new THREE.MeshStandardMaterial({ map: tex, roughness: 0.35, metalness: 0.1 })
  );
  globe.rotation.z = 0.22;

  const orbitRing = new THREE.Mesh(
    new THREE.TorusGeometry(radius * 1.38, 0.04, 8, 36),
    new THREE.MeshStandardMaterial({
      color: 0xfde047,
      emissive: 0xfacc15,
      emissiveIntensity: 0.45,
      roughness: 0.25,
    })
  );
  orbitRing.rotation.x = Math.PI / 2.4;
  orbitRing.rotation.y = 0.3;

  group.add(globe, orbitRing);
  return group;
}

export function createScienceFlask3D(liquidColor = 0xf472b6, scale = 1): THREE.Group {
  const group = new THREE.Group();

  const glassMat = new THREE.MeshStandardMaterial({
    color: 0xe0f2fe,
    transparent: true,
    opacity: 0.42,
    roughness: 0.1,
    metalness: 0.15,
    depthWrite: false,
  });
  const liqMat = new THREE.MeshStandardMaterial({
    color: liquidColor,
    emissive: liquidColor,
    emissiveIntensity: 0.45,
    roughness: 0.2,
    metalness: 0.1,
  });

  const body = new THREE.Mesh(new THREE.ConeGeometry(0.55, 0.95, 20), glassMat);
  body.position.y = 0.48;
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.2, 0.42, 16), glassMat);
  neck.position.y = 1.05;
  const rim = new THREE.Mesh(
    new THREE.TorusGeometry(0.2, 0.04, 8, 18),
    new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.2 })
  );
  rim.rotation.x = Math.PI / 2;
  rim.position.y = 1.25;

  const liquid = new THREE.Mesh(new THREE.ConeGeometry(0.44, 0.55, 18), liqMat);
  liquid.position.y = 0.31;

  group.add(liquid, body, neck, rim);
  group.scale.setScalar(scale);
  return group;
}

export function createHorseshoeMagnet3D(scale = 1, maxAnisotropy = 4): THREE.Group {
  const group = new THREE.Group();
  const nTex = createPoleLabelTexture('N', '#fb7185', maxAnisotropy);
  const sTex = createPoleLabelTexture('S', '#60a5fa', maxAnisotropy);

  const arch = new THREE.Mesh(
    new THREE.TorusGeometry(0.45, 0.14, 12, 24, Math.PI),
    new THREE.MeshStandardMaterial({ color: 0xfda4af, roughness: 0.28, metalness: 0.25 })
  );
  arch.position.y = 0.25;

  const nLeg = new THREE.Mesh(
    new THREE.BoxGeometry(0.28, 0.52, 0.28),
    new THREE.MeshStandardMaterial({ map: nTex, roughness: 0.3, metalness: 0.2 })
  );
  nLeg.position.set(-0.45, 0, 0);

  const sLeg = new THREE.Mesh(
    new THREE.BoxGeometry(0.28, 0.52, 0.28),
    new THREE.MeshStandardMaterial({ map: sTex, roughness: 0.3, metalness: 0.2 })
  );
  sLeg.position.set(0.45, 0, 0);

  group.add(arch, nLeg, sLeg);
  group.scale.setScalar(scale);
  return group;
}
