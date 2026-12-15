import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { MAGNETIC_OBJECTS, MISSION_STAGES } from '../data/magnetCurriculum';
import { ExplorerAvatarId, MagneticObjectData, MissionId } from '../types/game';
import {
  createBarMagnet3D,
  createCompassDialTexture,
  createCrystalCluster,
  createExplorerCharacter,
  createFloatingSkyIsland3D,
  createGroundGridTexture,
  createHorseshoeMagnet3D,
  createMagneticProp3D,
  createMoleculeCluster3D,
  createParticleSpriteTexture,
  createPastelCloud3D,
  createPastelGlobe3D,
  createPineTreeGroup,
  createRockCluster,
  createScienceLabPod,
  ExplorerRig,
} from './proceduralAssets';

export interface EngineCallbacks {
  onObjectTested: (obj: MagneticObjectData) => void;
  onNearZoneChanged: (stageId: MissionId | null) => void;
  onNearObjectChanged: (obj: MagneticObjectData | null) => void;
  onStage2BridgeSolved?: () => void;
  onStage3CoreRescued?: () => void;
}

export interface EngineExternalState {
  isPlaying: boolean;
  avatar: ExplorerAvatarId;
  discoveredObjectIds: string[];
  stage2MovablePole: 'N' | 'S';
  stage2BoulderPole: 'N' | 'S';
  stage3MagnetPower: number;
  stage3ShowFieldLines: boolean;
  stage3CoreRescued: boolean;
  compassAngleDeg: number;
}

// Reusable math objects (zero GC in loop)
const _camOffset = new THREE.Vector3(0, 10.5, 13.5);
const _camTarget = new THREE.Vector3();
const _moveDir = new THREE.Vector3();
const _rayMouse = new THREE.Vector2();
const _groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
const _planeHit = new THREE.Vector3();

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

export class MagnetWorldEngine {
  private container: HTMLElement;
  private callbacks: EngineCallbacks;
  private isSoftwareGl: boolean;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private clock = new THREE.Clock();
  private raycaster = new THREE.Raycaster();
  private frameId = 0;
  private disposed = false;

  // Player & Controls
  private explorerRig: ExplorerRig;
  private keys: Record<string, boolean> = {};
  private dpadVec = { x: 0, z: 0 };
  private clickTarget: THREE.Vector3 | null = null;
  private targetMarker: THREE.Mesh;
  private walkTime = 0;
  private pulseRing: THREE.Mesh;
  private pulseRingOuter: THREE.Mesh;
  private pulseTime = -1;

  // Ambient floating science particles
  private ambientParticles!: THREE.Points;
  private ambientBaseY: Float32Array = new Float32Array(0);
  private energyRings: THREE.Mesh[] = [];

  // Home Screen Pastel Fantasy Science 3D Backdrop (hidden during 4-stage gameplay)
  private homeFantasyGroup = new THREE.Group();
  private homeClouds: { group: THREE.Group; baseAngle: number; radius: number; y: number; speed: number }[] = [];
  private homeFloatingIslands: { group: THREE.Group; basePos: THREE.Vector3; phase: number }[] = [];
  private homeOrbitProps: { group: THREE.Group; basePos: THREE.Vector3; phase: number; spin: number }[] = [];
  private homeBubbles: { mesh: THREE.Mesh; baseX: number; baseZ: number; minY: number; spanY: number; speed: number; phase: number }[] = [];
  private homeShootingStars: { group: THREE.Group; phase: number; speed: number; y: number; z: number }[] = [];
  private homeSkyDome!: THREE.Mesh;

  // Interactive Scene Props
  private propMeshes = new Map<
    string,
    { group: THREE.Group; data: MagneticObjectData; basePos: THREE.Vector3; pulled: boolean }
  >();
  private clickableTargets: THREE.Object3D[] = [];
  private zoneBeacons: { stageId: MissionId; pos: THREE.Vector3; crystal: THREE.Mesh }[] = [];

  // Stage 2 Bridge & Boulder Magnets
  private stage2BridgeCart!: THREE.Group;
  private stage2BoulderCart!: THREE.Group;

  // Stage 3 Field Lines & Core Sphere
  private stage3FieldLinesGroup!: THREE.Group;
  private stage3CoreMesh!: THREE.Mesh;
  private stage3CorePos = new THREE.Vector3(-18, 0.75, 16.2);

  // Stage 4 Compass Needle
  private compassNeedleGroup!: THREE.Group;

  // External state cache
  private state: EngineExternalState = {
    isPlaying: false,
    avatar: 'nat',
    discoveredObjectIds: [],
    stage2MovablePole: 'N',
    stage2BoulderPole: 'N',
    stage3MagnetPower: 30,
    stage3ShowFieldLines: false,
    stage3CoreRescued: false,
    compassAngleDeg: 140,
  };

  private lastNearZone: MissionId | null = null;
  private lastNearObjectId: string | null = null;
  private resizeObserver: ResizeObserver;

  constructor(container: HTMLElement, callbacks: EngineCallbacks) {
    this.container = container;
    this.callbacks = callbacks;
    this.isSoftwareGl = detectSoftwareWebGL();

    const width = Math.max(container.clientWidth, 320);
    const height = Math.max(container.clientHeight, 240);

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;
    this.renderer.setPixelRatio(
      this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2)
    );
    this.renderer.setSize(width, height);
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    // Bright, cheerful Science-Fantasy sky & horizon fog
    this.scene.background = new THREE.Color(0x38bdf8);
    this.scene.fog = new THREE.FogExp2(0x7dd3fc, 0.0085);

    this.camera = new THREE.PerspectiveCamera(50, width / height, 0.5, 220);
    this.camera.position.set(0, 14, 22);

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();

    this.setupLighting();
    this.buildWorldEnvironment();
    this.buildAmbientParticles();
    this.buildHomeFantasyDecor();
    this.applyHomeBackdropMode(!this.state.isPlaying);

    // Cute Scientist Explorer Character (Sky Blue for Nat, Sunset Orange-Pink for Minnie)
    this.explorerRig = createExplorerCharacter(0x0ea5e9);
    this.explorerRig.group.position.set(0, 0, 4);
    this.scene.add(this.explorerRig.group);

    // Click-to-walk target marker
    this.targetMarker = new THREE.Mesh(
      new THREE.RingGeometry(0.35, 0.55, 24),
      new THREE.MeshBasicMaterial({
        color: 0xfde047,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.9,
      })
    );
    this.targetMarker.rotation.x = -Math.PI / 2;
    this.targetMarker.position.y = 0.05;
    this.targetMarker.visible = false;
    this.scene.add(this.targetMarker);

    // Dual Magnet Pulse Energy Rings
    this.pulseRing = new THREE.Mesh(
      new THREE.RingGeometry(0.45, 0.72, 32),
      new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.95,
      })
    );
    this.pulseRing.rotation.x = -Math.PI / 2;
    this.pulseRing.visible = false;
    this.scene.add(this.pulseRing);

    this.pulseRingOuter = new THREE.Mesh(
      new THREE.RingGeometry(0.25, 0.45, 32),
      new THREE.MeshBasicMaterial({
        color: 0xfde047,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.95,
      })
    );
    this.pulseRingOuter.rotation.x = -Math.PI / 2;
    this.pulseRingOuter.visible = false;
    this.scene.add(this.pulseRingOuter);

    this.buildInteractiveStageProps();
    this.bindEvents();

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(container);

    this.tick();
  }

  private setupLighting(): void {
    const hemi = new THREE.HemisphereLight(0xe0f2fe, 0x3b82f6, 1.0);
    this.scene.add(hemi);

    const sun = new THREE.DirectionalLight(0xfffbeb, 1.55);
    sun.position.set(28, 38, 22);
    if (!this.isSoftwareGl) {
      sun.castShadow = true;
      sun.shadow.mapSize.width = 2048;
      sun.shadow.mapSize.height = 2048;
      const d = 36;
      sun.shadow.camera.left = -d;
      sun.shadow.camera.right = d;
      sun.shadow.camera.top = d;
      sun.shadow.camera.bottom = -d;
      sun.shadow.camera.near = 5;
      sun.shadow.camera.far = 110;
      sun.shadow.bias = -0.0005;
      sun.shadow.normalBias = 0.02;
    }
    this.scene.add(sun);

    // Colorful violet/pink rim light for magical crystal highlights
    const rim = new THREE.DirectionalLight(0xf472b6, 0.55);
    rim.position.set(-25, 16, -24);
    this.scene.add(rim);
  }

  private buildWorldEnvironment(): void {
    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();

    // Sparkling turquoise sea
    const seaGeo = new THREE.PlaneGeometry(260, 260);
    const seaMat = new THREE.MeshStandardMaterial({
      color: 0x0284c7,
      roughness: 0.2,
      metalness: 0.45,
    });
    const sea = new THREE.Mesh(seaGeo, seaMat);
    sea.rotation.x = -Math.PI / 2;
    sea.position.y = -0.6;
    sea.receiveShadow = true;
    this.scene.add(sea);

    // Sandy golden island rim terrace
    const beachRim = new THREE.Mesh(
      new THREE.CylinderGeometry(34.5, 36.2, 0.9, 48),
      new THREE.MeshStandardMaterial({ color: 0xfde68a, roughness: 0.85, metalness: 0.02 })
    );
    beachRim.position.y = -0.75;
    beachRim.receiveShadow = true;
    this.scene.add(beachRim);

    // Main Science Archipelago Meadow Island
    const groundTex = createGroundGridTexture(maxAniso);
    const islandGeo = new THREE.CylinderGeometry(33, 34.2, 1.2, 48);
    const islandMat = new THREE.MeshStandardMaterial({
      map: groundTex,
      roughness: 0.78,
      metalness: 0.05,
    });
    const island = new THREE.Mesh(islandGeo, islandMat);
    island.position.y = -0.6;
    island.receiveShadow = true;
    this.scene.add(island);

    // Central Science Plaza (Indigo-white clean observatory floor)
    const plazaMat = new THREE.MeshStandardMaterial({
      color: 0xe2e8f0,
      roughness: 0.5,
      metalness: 0.15,
    });
    const plaza = new THREE.Mesh(new THREE.CylinderGeometry(5.5, 5.9, 0.18, 36), plazaMat);
    plaza.position.y = 0.02;
    plaza.receiveShadow = true;
    this.scene.add(plaza);

    const plazaRing = new THREE.Mesh(
      new THREE.TorusGeometry(5.5, 0.12, 10, 48),
      new THREE.MeshStandardMaterial({
        color: 0x38bdf8,
        emissive: 0x0ea5e9,
        emissiveIntensity: 0.6,
        roughness: 0.2,
      })
    );
    plazaRing.rotation.x = Math.PI / 2;
    plazaRing.position.y = 0.12;
    this.scene.add(plazaRing);

    // Central Giant Floating Bar Magnet Monument
    const centerPedestal = new THREE.Mesh(
      new THREE.CylinderGeometry(2.1, 2.5, 0.75, 24),
      new THREE.MeshStandardMaterial({ color: 0x312e81, roughness: 0.4, metalness: 0.45 })
    );
    centerPedestal.position.set(0, 0.35, -2.5);
    centerPedestal.castShadow = true;
    centerPedestal.receiveShadow = true;
    this.scene.add(centerPedestal);

    const heroMagnet = createBarMagnet3D(3.8, 0.95, 1.0, maxAniso);
    heroMagnet.position.set(0, 1.65, -2.5);
    heroMagnet.rotation.y = Math.PI / 6;
    heroMagnet.name = 'heroFloatingMagnet';
    this.scene.add(heroMagnet);

    // Glowing Energy Rings orbiting Central Monument
    const heroRing = new THREE.Mesh(
      new THREE.TorusGeometry(2.45, 0.07, 10, 36),
      new THREE.MeshBasicMaterial({ color: 0xfde047, transparent: true, opacity: 0.75 })
    );
    heroRing.position.set(0, 1.65, -2.5);
    heroRing.rotation.x = Math.PI / 2.6;
    this.scene.add(heroRing);
    this.energyRings.push(heroRing);

    // 2 Outdoor Science Lab Dome Pods overlooking the island
    const labPod1 = createScienceLabPod(0x38bdf8, 1.05);
    labPod1.position.set(-7.5, 0, -20);
    labPod1.rotation.y = 0.4;
    this.scene.add(labPod1);

    const labPod2 = createScienceLabPod(0xf472b6, 1.05);
    labPod2.position.set(8, 0, 20);
    labPod2.rotation.y = Math.PI - 0.35;
    this.scene.add(labPod2);

    // Colorful Stone Walkways connecting central hub to the 4 Mission Zones
    const pathMat = new THREE.MeshStandardMaterial({
      color: 0xfef3c7,
      roughness: 0.75,
      metalness: 0.05,
    });
    for (const stage of MISSION_STAGES) {
      const start = new THREE.Vector3(0, 0, 0);
      const end = new THREE.Vector3(...stage.landmarkPosition);
      const dist = start.distanceTo(end);
      const mid = start.clone().add(end).multiplyScalar(0.5);
      const angle = Math.atan2(end.x - start.x, end.z - start.z);

      const pathStrip = new THREE.Mesh(new THREE.BoxGeometry(2.3, 0.07, dist - 4), pathMat);
      pathStrip.position.set(mid.x, 0.015, mid.z);
      pathStrip.rotation.y = angle;
      pathStrip.receiveShadow = true;
      this.scene.add(pathStrip);
    }

    // Perimeter Crystal Mountains (Violet, Sky, Pink, Mint, Amber)
    const crystalColors = [0xa855f7, 0x38bdf8, 0xf472b6, 0x34d399, 0xfbbf24];
    const crystalAngles = [0.35, 1.15, 1.85, 2.65, 3.45, 4.15, 4.95, 5.75];
    crystalAngles.forEach((ang, idx) => {
      const r = 27 + (idx % 2) * 2.2;
      const cluster = createCrystalCluster(
        crystalColors[idx % crystalColors.length],
        1.15 + (idx % 3) * 0.35
      );
      cluster.position.set(Math.cos(ang) * r, 0, Math.sin(ang) * r);
      cluster.rotation.y = ang * 1.3;
      this.scene.add(cluster);
    });

    // Vibrant Stylized Pine Trees & Rock Outcrops
    const treeColors = [0x22c55e, 0x10b981, 0x14b8a6, 0x4ade80];
    const treeAngles = [0.1, 0.7, 1.45, 2.2, 2.95, 3.7, 4.5, 5.3, 6.0];
    treeAngles.forEach((ang, idx) => {
      const r = 26.8 + (idx % 3) * 1.4;
      const tree = createPineTreeGroup(
        0.9 + (idx % 3) * 0.18,
        treeColors[idx % treeColors.length]
      );
      tree.position.set(Math.cos(ang) * r, 0, Math.sin(ang) * r);
      this.scene.add(tree);
    });

    const rockAngles = [0.0, 0.9, 1.65, 2.45, 3.25, 4.75, 5.55];
    rockAngles.forEach((ang, idx) => {
      const r = 29.5 + (idx % 2) * 1.2;
      const rock = createRockCluster(1.0 + (idx % 2) * 0.35);
      rock.position.set(Math.cos(ang) * r, 0, Math.sin(ang) * r);
      rock.rotation.y = ang;
      this.scene.add(rock);
    });
  }

  private buildAmbientParticles(): void {
    const count = 110;
    const positions = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    this.ambientBaseY = new Float32Array(count);

    const palette = [
      new THREE.Color(0xfde047), // sunny yellow
      new THREE.Color(0x5eead4), // mint
      new THREE.Color(0xf472b6), // pink
      new THREE.Color(0xc084fc), // violet
      new THREE.Color(0x38bdf8), // sky
    ];

    for (let i = 0; i < count; i += 1) {
      const angle = (i / count) * Math.PI * 2 * 3.7;
      const radius = 3 + ((i * 19.3) % 24);
      const y = 0.8 + ((i * 7.1) % 5.5);
      positions[i * 3] = Math.cos(angle) * radius;
      positions[i * 3 + 1] = y;
      positions[i * 3 + 2] = Math.sin(angle) * radius;
      this.ambientBaseY[i] = y;

      const c = palette[i % palette.length];
      colors[i * 3] = c.r;
      colors[i * 3 + 1] = c.g;
      colors[i * 3 + 2] = c.b;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));

    const mat = new THREE.PointsMaterial({
      size: 0.55,
      map: createParticleSpriteTexture(),
      vertexColors: true,
      transparent: true,
      opacity: 0.88,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });

    this.ambientParticles = new THREE.Points(geo, mat);
    this.scene.add(this.ambientParticles);
  }

  private buildHomeFantasyDecor(): void {
    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();

    // High-saturation Neon Pop Science sky gradient dome (Electric Blue -> Vivid Purple -> Cyan/Magenta)
    const skyCanvas = document.createElement('canvas');
    skyCanvas.width = 32;
    skyCanvas.height = 256;
    const sCtx = skyCanvas.getContext('2d')!;
    const grad = sCtx.createLinearGradient(0, 0, 0, 256);
    grad.addColorStop(0.0, '#0f172a');
    grad.addColorStop(0.28, '#1d4ed8');
    grad.addColorStop(0.55, '#6d28d9');
    grad.addColorStop(0.78, '#db2777');
    grad.addColorStop(1.0, '#06b6d4');
    sCtx.fillStyle = grad;
    sCtx.fillRect(0, 0, 32, 256);
    const skyTex = new THREE.CanvasTexture(skyCanvas);
    skyTex.colorSpace = THREE.SRGBColorSpace;

    this.homeSkyDome = new THREE.Mesh(
      new THREE.SphereGeometry(125, 24, 16),
      new THREE.MeshBasicMaterial({ map: skyTex, side: THREE.BackSide, fog: false })
    );
    this.homeFantasyGroup.add(this.homeSkyDome);

    // Vivid Neon Magnetic Field Energy Arcs across the sky
    const neonArcColors = [0x22d3ee, 0xec4899, 0xfacc15, 0x4ade80, 0xa855f7, 0xf97316];
    neonArcColors.forEach((hex, idx) => {
      const arc = new THREE.Mesh(
        new THREE.TorusGeometry(39 - idx * 1.4, 0.42, 10, 56, Math.PI),
        new THREE.MeshBasicMaterial({
          color: hex,
          transparent: true,
          opacity: 0.92,
        })
      );
      arc.position.set(0, -1.5, -24);
      arc.rotation.y = 0.12;
      this.homeFantasyGroup.add(arc);
    });

    // Orbiting Giant Neon Magnetic Rings around the archipelago
    const ringColors = [0x22d3ee, 0xec4899, 0xfacc15];
    ringColors.forEach((hex, idx) => {
      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(13.5 + idx * 3.2, 0.16, 10, 64),
        new THREE.MeshBasicMaterial({
          color: hex,
          transparent: true,
          opacity: 0.78,
        })
      );
      ring.position.set(0, 5.2 + idx * 0.9, -2);
      ring.rotation.x = Math.PI / 2.3 + idx * 0.22;
      ring.rotation.y = idx * 0.45;
      this.homeFantasyGroup.add(ring);
      this.energyRings.push(ring);
    });

    // Stylized glowing neon sky clouds (vivid cyan/violet/magenta rim)
    const cloudTints = [0x38bdf8, 0xf472b6, 0xa855f7, 0x22d3ee];
    for (let i = 0; i < 8; i += 1) {
      const cloud = createPastelCloud3D(1.4 + (i % 3) * 0.45, cloudTints[i % cloudTints.length]);
      const baseAngle = (i / 8) * Math.PI * 2;
      const radius = 25 + (i % 3) * 7;
      const y = 11.5 + (i % 4) * 2.0;
      cloud.position.set(Math.cos(baseAngle) * radius, y, Math.sin(baseAngle) * radius);
      cloud.lookAt(0, y, 0);
      this.homeFantasyGroup.add(cloud);
      this.homeClouds.push({
        group: cloud,
        baseAngle,
        radius,
        y,
        speed: 0.03 + (i % 3) * 0.01,
      });
    }

    // Vivid Saturated Floating Magnetic Sky Islands
    const skyIslandConfigs: { pos: [number, number, number]; top: number; crys: number; scale: number }[] = [
      { pos: [-19, 7.2, -13], top: 0x22c55e, crys: 0x22d3ee, scale: 1.08 },
      { pos: [20, 8.4, -12], top: 0x2563eb, crys: 0xec4899, scale: 0.98 },
      { pos: [-18, 6.4, 13], top: 0xf97316, crys: 0xfacc15, scale: 0.94 },
      { pos: [19, 7.6, 12], top: 0xd946ef, crys: 0x4ade80, scale: 1.02 },
    ];
    skyIslandConfigs.forEach((cfg, idx) => {
      const island = createFloatingSkyIsland3D(cfg.top, cfg.crys, cfg.scale);
      const basePos = new THREE.Vector3(...cfg.pos);
      island.position.copy(basePos);
      this.homeFantasyGroup.add(island);
      this.homeFloatingIslands.push({ group: island, basePos, phase: idx * 1.4 });
    });

    // High-Saturation Floating Science Props (Horseshoe Magnet, Earth Globe, Molecules)
    const horseshoe = createHorseshoeMagnet3D(1.45, maxAniso);
    const globe = createPastelGlobe3D(1.0);
    const mol1 = createMoleculeCluster3D(1.05);
    const mol2 = createMoleculeCluster3D(0.9);

    const propConfigs: { group: THREE.Group; pos: [number, number, number]; spin: number }[] = [
      { group: horseshoe, pos: [-8.5, 5.4, 4.5], spin: 0.85 },
      { group: globe, pos: [8.8, 5.8, 4.0], spin: 0.65 },
      { group: mol1, pos: [-9.2, 6.2, -7.5], spin: 0.75 },
      { group: mol2, pos: [9.5, 6.4, -6.8], spin: -0.6 },
    ];
    propConfigs.forEach((p, idx) => {
      const basePos = new THREE.Vector3(...p.pos);
      p.group.position.copy(basePos);
      this.homeFantasyGroup.add(p.group);
      this.homeOrbitProps.push({ group: p.group, basePos, phase: idx * 1.6, spin: p.spin });
    });

    // Bright Glowing Neon Energy Orbs rising smoothly
    const orbColors = [0x22d3ee, 0xec4899, 0xfacc15, 0x4ade80, 0xf97316, 0xa855f7];
    const orbGeo = new THREE.SphereGeometry(0.36, 14, 12);
    for (let i = 0; i < 22; i += 1) {
      const hex = orbColors[i % orbColors.length];
      const oMat = new THREE.MeshBasicMaterial({
        color: hex,
        transparent: true,
        opacity: 0.88,
      });
      const mesh = new THREE.Mesh(orbGeo, oMat);
      const s = 0.55 + (i % 4) * 0.25;
      mesh.scale.setScalar(s);
      const ang = (i / 22) * Math.PI * 2;
      const rad = 5.5 + (i % 5) * 3.5;
      const baseX = Math.cos(ang) * rad;
      const baseZ = Math.sin(ang) * rad;
      mesh.position.set(baseX, 2 + (i % 6), baseZ);
      this.homeFantasyGroup.add(mesh);
      this.homeBubbles.push({
        mesh,
        baseX,
        baseZ,
        minY: 1.5,
        spanY: 10.5,
        speed: 0.55 + (i % 4) * 0.16,
        phase: i * 0.55,
      });
    }

    // Vibrant Neon Shooting Stars across the Electric Sky
    const starColors = [0xfacc15, 0x22d3ee, 0xec4899];
    for (let i = 0; i < 3; i += 1) {
      const streakGroup = new THREE.Group();
      const head = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.32, 0),
        new THREE.MeshBasicMaterial({ color: 0xffffff })
      );
      const tail = new THREE.Mesh(
        new THREE.ConeGeometry(0.18, 4.0, 8),
        new THREE.MeshBasicMaterial({
          color: starColors[i],
          transparent: true,
          opacity: 0.9,
        })
      );
      tail.rotation.z = Math.PI / 2;
      tail.position.x = -2.0;
      streakGroup.add(head, tail);
      streakGroup.rotation.z = -0.26;
      this.homeFantasyGroup.add(streakGroup);
      this.homeShootingStars.push({
        group: streakGroup,
        phase: i * 2.8,
        speed: 16 + i * 2.5,
        y: 16 + i * 2.4,
        z: -22 - i * 5,
      });
    }

    this.scene.add(this.homeFantasyGroup);
  }

  private applyHomeBackdropMode(isHome: boolean): void {
    this.homeFantasyGroup.visible = isHome;
    if (isHome) {
      this.scene.background = new THREE.Color(0x1d4ed8);
      this.scene.fog = new THREE.FogExp2(0x312e81, 0.005);
    } else {
      this.scene.background = new THREE.Color(0x38bdf8);
      this.scene.fog = new THREE.FogExp2(0x7dd3fc, 0.0085);
    }
  }

  private buildInteractiveStageProps(): void {
    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();

    // Mission Zone Beacons (Glowing Crystal Landmarks + Floating Energy Ring)
    for (const stage of MISSION_STAGES) {
      const [lx, , lz] = stage.landmarkPosition;
      const pad = new THREE.Mesh(
        new THREE.CylinderGeometry(3.6, 4.0, 0.22, 28),
        new THREE.MeshStandardMaterial({ color: 0x1e1b4b, roughness: 0.45, metalness: 0.35 })
      );
      pad.position.set(lx, 0.11, lz);
      pad.receiveShadow = true;
      this.scene.add(pad);

      const colorNum = parseInt(stage.accentHex.replace('#', ''), 16);
      const padRing = new THREE.Mesh(
        new THREE.TorusGeometry(3.6, 0.08, 8, 36),
        new THREE.MeshBasicMaterial({ color: colorNum })
      );
      padRing.rotation.x = Math.PI / 2;
      padRing.position.set(lx, 0.22, lz);
      this.scene.add(padRing);

      const crystal = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.75, 0),
        new THREE.MeshStandardMaterial({
          color: colorNum,
          emissive: colorNum,
          emissiveIntensity: 0.55,
          roughness: 0.15,
          metalness: 0.3,
        })
      );
      crystal.position.set(lx, 3.8, lz);
      crystal.castShadow = true;
      this.scene.add(crystal);

      const orbRing = new THREE.Mesh(
        new THREE.TorusGeometry(1.15, 0.045, 8, 28),
        new THREE.MeshBasicMaterial({ color: colorNum, transparent: true, opacity: 0.8 })
      );
      orbRing.position.set(lx, 3.8, lz);
      orbRing.rotation.x = Math.PI / 3;
      this.scene.add(orbRing);
      this.energyRings.push(orbRing);

      this.zoneBeacons.push({
        stageId: stage.id,
        pos: new THREE.Vector3(lx, 0, lz),
        crystal,
      });
    }

    // STAGE 1: 8 Interactive Magnetic & Non-Magnetic 3D Objects
    for (const item of MAGNETIC_OBJECTS) {
      const propGroup = createMagneticProp3D(item);
      propGroup.position.set(...item.position);
      propGroup.userData.objectId = item.id;
      this.scene.add(propGroup);

      const proxy = new THREE.Mesh(
        new THREE.SphereGeometry(0.95, 8, 8),
        new THREE.MeshBasicMaterial({ visible: false })
      );
      proxy.position.set(0, 0.45, 0);
      proxy.userData.objectId = item.id;
      propGroup.add(proxy);
      this.clickableTargets.push(proxy);

      this.propMeshes.set(item.id, {
        group: propGroup,
        data: item,
        basePos: new THREE.Vector3(...item.position),
        pulled: false,
      });
    }

    // STAGE 2: Bridge & Boulder Pole Puzzles (at [18, 0, -14])
    const s2Base = new THREE.Group();
    s2Base.position.set(18, 0.22, -14);
    this.scene.add(s2Base);

    const rail = new THREE.Mesh(
      new THREE.BoxGeometry(6.8, 0.18, 1.4),
      new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.45, metalness: 0.55 })
    );
    rail.position.y = 0.09;
    s2Base.add(rail);

    const fixedMag = createBarMagnet3D(1.8, 0.7, 0.8, maxAniso);
    fixedMag.position.set(-2.2, 0.65, 0);
    s2Base.add(fixedMag);

    this.stage2BridgeCart = createBarMagnet3D(1.8, 0.7, 0.8, maxAniso);
    this.stage2BridgeCart.position.set(1.4, 0.65, 0);
    s2Base.add(this.stage2BridgeCart);

    this.stage2BoulderCart = createBarMagnet3D(1.4, 0.6, 0.7, maxAniso);
    this.stage2BoulderCart.position.set(1.4, 0.65, 2.2);
    s2Base.add(this.stage2BoulderCart);

    // STAGE 3: Glass Chamber & 3D Magnetic Field Lines (at [-18, 0, 15])
    const s3Base = new THREE.Group();
    s3Base.position.set(-18, 0.22, 15);
    this.scene.add(s3Base);

    const s3Magnet = createBarMagnet3D(2.6, 0.75, 0.85, maxAniso);
    s3Magnet.position.set(0, 0.65, -1.2);
    s3Base.add(s3Magnet);

    this.stage3FieldLinesGroup = new THREE.Group();
    this.stage3FieldLinesGroup.position.set(0, 0.65, -1.2);
    const fieldLineMat = new THREE.MeshBasicMaterial({
      color: 0x5eead4,
      transparent: true,
      opacity: 0.85,
    });
    const arcRadii = [1.4, 2.1, 2.8];
    for (const r of arcRadii) {
      for (const side of [-1, 1]) {
        const curve = new THREE.QuadraticBezierCurve3(
          new THREE.Vector3(1.15, 0, 0),
          new THREE.Vector3(0, r * 0.75, side * r),
          new THREE.Vector3(-1.15, 0, 0)
        );
        const tube = new THREE.Mesh(
          new THREE.TubeGeometry(curve, 24, 0.04, 6, false),
          fieldLineMat
        );
        this.stage3FieldLinesGroup.add(tube);
      }
      const topCurve = new THREE.QuadraticBezierCurve3(
        new THREE.Vector3(1.15, 0, 0),
        new THREE.Vector3(0, r * 1.1, 0),
        new THREE.Vector3(-1.15, 0, 0)
      );
      this.stage3FieldLinesGroup.add(
        new THREE.Mesh(new THREE.TubeGeometry(topCurve, 24, 0.04, 6, false), fieldLineMat)
      );
    }
    this.stage3FieldLinesGroup.visible = false;
    s3Base.add(this.stage3FieldLinesGroup);

    const glassBox = new THREE.Mesh(
      new THREE.BoxGeometry(2.8, 1.2, 1.4),
      new THREE.MeshStandardMaterial({
        color: 0xbae6fd,
        transparent: true,
        opacity: 0.34,
        roughness: 0.1,
        metalness: 0.1,
        depthWrite: false,
      })
    );
    glassBox.position.set(0, 0.65, 1.2);
    s3Base.add(glassBox);

    this.stage3CoreMesh = new THREE.Mesh(
      new THREE.SphereGeometry(0.42, 20, 16),
      new THREE.MeshStandardMaterial({
        color: 0x34d399,
        emissive: 0x10b981,
        emissiveIntensity: 0.65,
        roughness: 0.18,
        metalness: 0.85,
      })
    );
    this.stage3CoreMesh.position.copy(this.stage3CorePos);
    this.stage3CoreMesh.castShadow = true;
    this.scene.add(this.stage3CoreMesh);

    // STAGE 4: Giant Compass Monument (at [18, 0, 15])
    const s4Base = new THREE.Group();
    s4Base.position.set(18, 0.22, 15);
    this.scene.add(s4Base);

    const dialTex = createCompassDialTexture(maxAniso);
    const dialDisk = new THREE.Mesh(
      new THREE.CylinderGeometry(2.6, 2.75, 0.24, 36),
      [
        new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.3, metalness: 0.8 }),
        new THREE.MeshStandardMaterial({ map: dialTex, roughness: 0.35, metalness: 0.2 }),
        new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.8 }),
      ]
    );
    dialDisk.position.y = 0.12;
    dialDisk.receiveShadow = true;
    s4Base.add(dialDisk);

    this.compassNeedleGroup = new THREE.Group();
    this.compassNeedleGroup.position.set(0, 0.36, 0);

    const northTip = new THREE.Mesh(
      new THREE.ConeGeometry(0.28, 1.8, 6),
      new THREE.MeshStandardMaterial({ color: 0xef4444, roughness: 0.25, metalness: 0.4 })
    );
    northTip.rotation.x = -Math.PI / 2;
    northTip.position.z = -0.9;

    const southTip = new THREE.Mesh(
      new THREE.ConeGeometry(0.28, 1.8, 6),
      new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.25, metalness: 0.6 })
    );
    southTip.rotation.x = Math.PI / 2;
    southTip.position.z = 0.9;

    const centerPin = new THREE.Mesh(
      new THREE.CylinderGeometry(0.22, 0.22, 0.22, 16),
      new THREE.MeshStandardMaterial({ color: 0xfbbf24, roughness: 0.2, metalness: 0.9 })
    );

    this.compassNeedleGroup.add(northTip, southTip, centerPin);
    s4Base.add(this.compassNeedleGroup);
  }

  private bindEvents(): void {
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    this.renderer.domElement.addEventListener('pointerdown', this.onPointerDown);
    this.renderer.domElement.addEventListener('pointermove', this.onPointerMove);
    this.renderer.domElement.addEventListener('webglcontextlost', this.onContextLost);
  }

  private onContextLost = (e: Event): void => {
    e.preventDefault();
  };

  private onKeyDown = (e: KeyboardEvent): void => {
    this.keys[e.code] = true;
    if (e.code === 'Space' && this.state.isPlaying) {
      const tag = (document.activeElement?.tagName ?? '').toLowerCase();
      if (tag !== 'input' && tag !== 'textarea' && tag !== 'button') {
        e.preventDefault();
        this.triggerMagnetPulse();
      }
    }
  };

  private onKeyUp = (e: KeyboardEvent): void => {
    this.keys[e.code] = false;
  };

  private updateRayMouse(clientX: number, clientY: number): void {
    const rect = this.renderer.domElement.getBoundingClientRect();
    _rayMouse.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    _rayMouse.y = -((clientY - rect.top) / rect.height) * 2 + 1;
  }

  private onPointerMove = (e: PointerEvent): void => {
    if (!this.state.isPlaying) return;
    this.updateRayMouse(e.clientX, e.clientY);
    this.raycaster.setFromCamera(_rayMouse, this.camera);
    const hits = this.raycaster.intersectObjects(this.clickableTargets, false);
    this.renderer.domElement.style.cursor = hits.length > 0 ? 'pointer' : 'default';
  };

  private onPointerDown = (e: PointerEvent): void => {
    if (!this.state.isPlaying) return;
    this.updateRayMouse(e.clientX, e.clientY);
    this.raycaster.setFromCamera(_rayMouse, this.camera);

    const objHits = this.raycaster.intersectObjects(this.clickableTargets, false);
    if (objHits.length > 0) {
      const objectId = objHits[0].object.userData.objectId as string | undefined;
      if (objectId) {
        const entry = this.propMeshes.get(objectId);
        if (entry) {
          const dist = this.explorerRig.group.position.distanceTo(entry.group.position);
          if (dist <= 6.0) {
            this.testSpecificObject(entry.data.id);
          } else {
            this.clickTarget = entry.group.position.clone();
            this.targetMarker.position.set(this.clickTarget.x, 0.05, this.clickTarget.z);
            this.targetMarker.visible = true;
          }
          return;
        }
      }
    }

    if (this.raycaster.ray.intersectPlane(_groundPlane, _planeHit)) {
      const r = Math.hypot(_planeHit.x, _planeHit.z);
      if (r < 28.5) {
        this.clickTarget = _planeHit.clone();
        this.clickTarget.y = 0;
        this.targetMarker.position.set(this.clickTarget.x, 0.05, this.clickTarget.z);
        this.targetMarker.visible = true;
      }
    }
  };

  public setDpadInput(x: number, z: number): void {
    this.dpadVec.x = x;
    this.dpadVec.z = z;
  }

  public teleportToStage(stageId: MissionId): void {
    const stage = MISSION_STAGES.find((s) => s.id === stageId);
    if (!stage) return;
    this.clickTarget = null;
    this.targetMarker.visible = false;
    this.explorerRig.group.position.set(...stage.spawnPosition);
    const [lx, , lz] = stage.landmarkPosition;
    this.explorerRig.group.lookAt(lx, 0, lz);
  }

  public syncState(next: Partial<EngineExternalState>): void {
    const prevAvatar = this.state.avatar;
    const prevPlaying = this.state.isPlaying;
    this.state = { ...this.state, ...next };

    if (next.isPlaying !== undefined && next.isPlaying !== prevPlaying) {
      this.applyHomeBackdropMode(!next.isPlaying);
    }

    if (next.avatar && next.avatar !== prevAvatar) {
      const pos = this.explorerRig.group.position.clone();
      const rot = this.explorerRig.group.rotation.y;
      this.scene.remove(this.explorerRig.group);
      this.explorerRig = createExplorerCharacter(
        next.avatar === 'nat' ? 0x0ea5e9 : 0xec4899
      );
      this.explorerRig.group.position.copy(pos);
      this.explorerRig.group.rotation.y = rot;
      this.scene.add(this.explorerRig.group);
    }

    if (this.stage3FieldLinesGroup) {
      this.stage3FieldLinesGroup.visible = this.state.stage3ShowFieldLines;
    }

    for (const [id, entry] of this.propMeshes.entries()) {
      const discovered = this.state.discoveredObjectIds.includes(id);
      const ring = entry.group.getObjectByName('indicatorRing') as THREE.Mesh | undefined;
      if (ring && ring.material instanceof THREE.MeshBasicMaterial) {
        ring.material.color.setHex(
          discovered ? (entry.data.isMagnetic ? 0x34d399 : 0xf472b6) : 0xfef08a
        );
        ring.material.opacity = discovered ? 0.55 : 0.85;
      }
    }
  }

  public triggerMagnetPulse(): void {
    this.pulseTime = 0;
    this.pulseRing.visible = true;
    this.pulseRingOuter.visible = true;
    this.pulseRing.position.set(
      this.explorerRig.group.position.x,
      0.14,
      this.explorerRig.group.position.z
    );
    this.pulseRingOuter.position.copy(this.pulseRing.position);

    let closest: { id: string; dist: number } | null = null;
    for (const [id, entry] of this.propMeshes.entries()) {
      const dist = this.explorerRig.group.position.distanceTo(entry.group.position);
      if (dist <= 5.5 && (!closest || dist < closest.dist)) {
        closest = { id, dist };
      }
    }

    if (closest) {
      this.testSpecificObject(closest.id);
    }
  }

  private testSpecificObject(objectId: string): void {
    const entry = this.propMeshes.get(objectId);
    if (!entry) return;
    if (entry.data.isMagnetic) {
      entry.pulled = true;
    }
    this.callbacks.onObjectTested(entry.data);
  }

  private handleResize(): void {
    if (this.disposed) return;
    const w = Math.max(this.container.clientWidth, 320);
    const h = Math.max(this.container.clientHeight, 240);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  }

  private updateSimulation(delta: number, elapsed: number): void {
    const dt = Math.min(delta, 0.08);

    // Animate central floating magnet
    const heroMag = this.scene.getObjectByName('heroFloatingMagnet');
    if (heroMag) {
      heroMag.rotation.y = elapsed * 0.55;
      heroMag.position.y = 1.65 + Math.sin(elapsed * 2.1) * 0.16;
    }

    // Spin floating magnetic energy rings
    for (let i = 0; i < this.energyRings.length; i += 1) {
      this.energyRings[i].rotation.z = elapsed * (0.9 + i * 0.15);
      this.energyRings[i].rotation.y = elapsed * 0.4;
    }

    // Float ambient science particles gently
    if (this.ambientParticles) {
      const posAttr = this.ambientParticles.geometry.getAttribute(
        'position'
      ) as THREE.BufferAttribute;
      for (let i = 0; i < this.ambientBaseY.length; i += 1) {
        posAttr.setY(i, this.ambientBaseY[i] + Math.sin(elapsed * 1.4 + i) * 0.35);
      }
      posAttr.needsUpdate = true;
      this.ambientParticles.rotation.y = elapsed * 0.04;
    }

    // Spin cute explorer backpack energy core
    if (this.explorerRig.backpackCore) {
      this.explorerRig.backpackCore.rotation.y = elapsed * 2.5;
      this.explorerRig.backpackCore.rotation.x = elapsed * 1.2;
    }

    // Rotate zone crystals
    for (const b of this.zoneBeacons) {
      b.crystal.rotation.y = elapsed * 0.9 + b.stageId;
      b.crystal.position.y = 3.75 + Math.sin(elapsed * 2.2 + b.stageId) * 0.2;
    }

    // Stage 2 Cart & Boulder physical sliding
    if (this.stage2BridgeCart) {
      const targetBridgeX = this.state.stage2MovablePole === 'S' ? -0.45 : 2.15;
      const targetRotY = this.state.stage2MovablePole === 'S' ? 0 : Math.PI;
      this.stage2BridgeCart.position.x = THREE.MathUtils.damp(
        this.stage2BridgeCart.position.x,
        targetBridgeX,
        6,
        dt
      );
      this.stage2BridgeCart.rotation.y = THREE.MathUtils.damp(
        this.stage2BridgeCart.rotation.y,
        targetRotY,
        8,
        dt
      );
    }

    if (this.stage2BoulderCart) {
      const targetBoulderX = this.state.stage2BoulderPole === 'N' ? 2.45 : 0.4;
      const targetRotY = this.state.stage2BoulderPole === 'N' ? Math.PI : 0;
      this.stage2BoulderCart.position.x = THREE.MathUtils.damp(
        this.stage2BoulderCart.position.x,
        targetBoulderX,
        6,
        dt
      );
      this.stage2BoulderCart.rotation.y = THREE.MathUtils.damp(
        this.stage2BoulderCart.rotation.y,
        targetRotY,
        8,
        dt
      );
    }

    // Stage 3 Core Sphere magnetic pull through glass
    if (this.stage3CoreMesh) {
      const targetZ = this.state.stage3CoreRescued
        ? 14.3
        : 16.2 - (this.state.stage3MagnetPower / 100) * 1.65;
      this.stage3CoreMesh.position.z = THREE.MathUtils.damp(
        this.stage3CoreMesh.position.z,
        targetZ,
        5,
        dt
      );
      this.stage3CoreMesh.rotation.y = elapsed * 1.4;
    }

    // Stage 4 Giant Compass Needle alignment
    if (this.compassNeedleGroup) {
      const targetRad = THREE.MathUtils.degToRad(this.state.compassAngleDeg);
      this.compassNeedleGroup.rotation.y = THREE.MathUtils.damp(
        this.compassNeedleGroup.rotation.y,
        targetRad,
        7,
        dt
      );
    }

    // Dual Magnet Pulse Shockwave Rings
    if (this.pulseTime >= 0) {
      this.pulseTime += dt * 2.1;
      if (this.pulseTime >= 1) {
        this.pulseTime = -1;
        this.pulseRing.visible = false;
        this.pulseRingOuter.visible = false;
      } else {
        const s1 = 1 + this.pulseTime * 7.5;
        const s2 = 1 + this.pulseTime * 4.8;
        this.pulseRing.scale.set(s1, s1, 1);
        this.pulseRingOuter.scale.set(s2, s2, 1);
        (this.pulseRing.material as THREE.MeshBasicMaterial).opacity =
          (1 - this.pulseTime) * 0.9;
        (this.pulseRingOuter.material as THREE.MeshBasicMaterial).opacity =
          (1 - this.pulseTime) * 0.85;
      }
    }

    // Magnetic Props pulling animation toward player
    for (const entry of this.propMeshes.values()) {
      if (entry.pulled) {
        const playerPos = this.explorerRig.group.position;
        const dist = entry.group.position.distanceTo(playerPos);
        if (dist > 1.35) {
          entry.group.position.x = THREE.MathUtils.damp(entry.group.position.x, playerPos.x, 7, dt);
          entry.group.position.z = THREE.MathUtils.damp(entry.group.position.z, playerPos.z, 7, dt);
          entry.group.position.y = THREE.MathUtils.damp(entry.group.position.y, 0.55, 7, dt);
        } else {
          entry.pulled = false;
        }
      } else {
        entry.group.position.x = THREE.MathUtils.damp(entry.group.position.x, entry.basePos.x, 2, dt);
        entry.group.position.z = THREE.MathUtils.damp(entry.group.position.z, entry.basePos.z, 2, dt);
        entry.group.position.y = THREE.MathUtils.damp(entry.group.position.y, 0, 5, dt);
      }
    }

    if (!this.state.isPlaying) {
      // Animate Home Screen Pastel Fantasy Science elements
      for (const c of this.homeClouds) {
        const a = c.baseAngle + elapsed * c.speed;
        c.group.position.set(
          Math.cos(a) * c.radius,
          c.y + Math.sin(elapsed * 0.8 + c.baseAngle) * 0.28,
          Math.sin(a) * c.radius
        );
        c.group.lookAt(0, c.y, 0);
      }

      for (const isl of this.homeFloatingIslands) {
        isl.group.position.y = isl.basePos.y + Math.sin(elapsed * 1.1 + isl.phase) * 0.42;
        isl.group.rotation.y = elapsed * 0.14 + isl.phase;
      }

      for (const p of this.homeOrbitProps) {
        p.group.position.y = p.basePos.y + Math.sin(elapsed * 1.6 + p.phase) * 0.35;
        p.group.rotation.y = elapsed * p.spin;
      }

      for (const b of this.homeBubbles) {
        const yProgress = ((elapsed * b.speed + b.phase) % b.spanY);
        b.mesh.position.y = b.minY + yProgress;
        b.mesh.position.x = b.baseX + Math.sin(elapsed * 1.3 + b.phase) * 0.35;
      }

      for (const st of this.homeShootingStars) {
        const cycle = ((elapsed * st.speed + st.phase * 12) % 95) - 47.5;
        st.group.position.set(cycle, st.y - cycle * 0.25, st.z);
        st.group.visible = cycle > -32 && cycle < 32;
      }

      const orbitAngle = elapsed * 0.18;
      this.camera.position.set(
        Math.sin(orbitAngle) * 21.5,
        8.8,
        Math.cos(orbitAngle) * 21.5
      );
      this.camera.lookAt(0, 2.8, -3);
      return;
    }

    // Player Movement (Keyboard + D-Pad + Click-to-walk)
    _moveDir.set(0, 0, 0);
    if (this.keys['KeyW'] || this.keys['ArrowUp']) _moveDir.z -= 1;
    if (this.keys['KeyS'] || this.keys['ArrowDown']) _moveDir.z += 1;
    if (this.keys['KeyA'] || this.keys['ArrowLeft']) _moveDir.x -= 1;
    if (this.keys['KeyD'] || this.keys['ArrowRight']) _moveDir.x += 1;
    _moveDir.x += this.dpadVec.x;
    _moveDir.z += this.dpadVec.z;

    let moving = false;
    if (_moveDir.lengthSq() > 0.01) {
      this.clickTarget = null;
      this.targetMarker.visible = false;
      _moveDir.normalize();
      moving = true;
    } else if (this.clickTarget) {
      const dx = this.clickTarget.x - this.explorerRig.group.position.x;
      const dz = this.clickTarget.z - this.explorerRig.group.position.z;
      const dist = Math.hypot(dx, dz);
      if (dist > 0.35) {
        _moveDir.set(dx / dist, 0, dz / dist);
        moving = true;
      } else {
        this.clickTarget = null;
        this.targetMarker.visible = false;
      }
    }

    if (moving) {
      const speed = 8.2;
      const nextX = this.explorerRig.group.position.x + _moveDir.x * speed * dt;
      const nextZ = this.explorerRig.group.position.z + _moveDir.z * speed * dt;
      const radial = Math.hypot(nextX, nextZ);
      if (radial < 27.2) {
        this.explorerRig.group.position.x = nextX;
        this.explorerRig.group.position.z = nextZ;
      }
      const targetYaw = Math.atan2(_moveDir.x, _moveDir.z);
      const currentYaw = this.explorerRig.group.rotation.y;
      let diff = targetYaw - currentYaw;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      this.explorerRig.group.rotation.y = currentYaw + diff * Math.min(1, dt * 12);

      this.walkTime += dt * 10;
      const swing = Math.sin(this.walkTime) * 0.55;
      this.explorerRig.leftLeg.rotation.x = swing;
      this.explorerRig.rightLeg.rotation.x = -swing;
      this.explorerRig.leftArm.rotation.x = -swing * 0.7;
      this.explorerRig.rightArm.rotation.x = swing * 0.45 - 0.35;
    } else {
      this.explorerRig.leftLeg.rotation.x = THREE.MathUtils.damp(
        this.explorerRig.leftLeg.rotation.x,
        0,
        10,
        dt
      );
      this.explorerRig.rightLeg.rotation.x = THREE.MathUtils.damp(
        this.explorerRig.rightLeg.rotation.x,
        0,
        10,
        dt
      );
      this.explorerRig.leftArm.rotation.x = THREE.MathUtils.damp(
        this.explorerRig.leftArm.rotation.x,
        0,
        10,
        dt
      );
      this.explorerRig.rightArm.rotation.x = THREE.MathUtils.damp(
        this.explorerRig.rightArm.rotation.x,
        -0.3,
        10,
        dt
      );
    }

    const pPos = this.explorerRig.group.position;
    this.camera.position.x = THREE.MathUtils.damp(
      this.camera.position.x,
      pPos.x + _camOffset.x,
      5.5,
      dt
    );
    this.camera.position.y = THREE.MathUtils.damp(
      this.camera.position.y,
      pPos.y + _camOffset.y,
      5.5,
      dt
    );
    this.camera.position.z = THREE.MathUtils.damp(
      this.camera.position.z,
      pPos.z + _camOffset.z,
      5.5,
      dt
    );
    _camTarget.set(pPos.x, pPos.y + 1.1, pPos.z - 0.6);
    this.camera.lookAt(_camTarget);

    let nearestZone: MissionId | null = null;
    let nearestZoneDist = 9.5;
    for (const b of this.zoneBeacons) {
      const d = pPos.distanceTo(b.pos);
      if (d < nearestZoneDist) {
        nearestZoneDist = d;
        nearestZone = b.stageId;
      }
    }
    if (nearestZone !== this.lastNearZone) {
      this.lastNearZone = nearestZone;
      this.callbacks.onNearZoneChanged(nearestZone);
    }

    let nearestObj: MagneticObjectData | null = null;
    let nearestObjDist = 4.6;
    for (const entry of this.propMeshes.values()) {
      const d = pPos.distanceTo(entry.group.position);
      if (d < nearestObjDist) {
        nearestObjDist = d;
        nearestObj = entry.data;
      }
    }
    const nextObjId = nearestObj?.id ?? null;
    if (nextObjId !== this.lastNearObjectId) {
      this.lastNearObjectId = nextObjId;
      this.callbacks.onNearObjectChanged(nearestObj);
    }
  }

  private afterDraw(cb: () => void): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    if (typeof gl.fenceSync === 'function') {
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (this.disposed) return;
        const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          this.frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          this.frameId = window.setTimeout(cb, 80);
        }
      };
      this.frameId = window.setTimeout(poll, 5);
    } else {
      this.frameId = window.setTimeout(cb, 80);
    }
  }

  private tick = (): void => {
    if (this.disposed) return;
    const delta = this.clock.getDelta();
    const elapsed = this.clock.getElapsedTime();
    this.updateSimulation(delta, elapsed);
    this.renderer.render(this.scene, this.camera);

    if (this.isSoftwareGl) {
      this.afterDraw(this.tick);
    } else {
      this.frameId = requestAnimationFrame(this.tick);
    }
  };

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);
    this.resizeObserver.disconnect();
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    this.renderer.domElement.removeEventListener('pointerdown', this.onPointerDown);
    this.renderer.domElement.removeEventListener('pointermove', this.onPointerMove);
    this.renderer.domElement.removeEventListener('webglcontextlost', this.onContextLost);
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
