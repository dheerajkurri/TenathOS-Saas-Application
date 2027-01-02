import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { ChevronDown, ChevronUp, Layers, RotateCcw } from 'lucide-react';

interface TenantNodeMeta {
  id: string;
  name: string;
  plan: string;
  partitionKey: string;
  region: string;
  accentHex: number;
  accentCss: string;
  position: [number, number, number];
}

const TENANT_NODES: TenantNodeMeta[] = [
  {
    id: 'meridian',
    name: 'Meridian Systems',
    plan: 'Enterprise · 412 seats',
    partitionKey: 'tenantId: 67a1...c901',
    region: 'us-east-1',
    accentHex: 0x1d4ed8,
    accentCss: '#1D4ED8',
    position: [-3.4, 0, -2.5],
  },
  {
    id: 'kestrel',
    name: 'Kestrel Biotech',
    plan: 'Professional · 96 seats',
    partitionKey: 'tenantId: 67a1...f312',
    region: 'eu-central-1',
    accentHex: 0x0f766e,
    accentCss: '#0F766E',
    position: [3.4, 0, -2.5],
  },
  {
    id: 'northstar',
    name: 'Northstar Logistics',
    plan: 'Starter · 22 seats',
    partitionKey: 'tenantId: 67a1...a488',
    region: 'us-west-2',
    accentHex: 0xb45309,
    accentCss: '#B45309',
    position: [-3.4, 0, 2.5],
  },
  {
    id: 'helix',
    name: 'Helix Analytics',
    plan: 'Enterprise · 184 seats',
    partitionKey: 'tenantId: 67a1...d720',
    region: 'ap-southeast-1',
    accentHex: 0x4338ca,
    accentCss: '#4338CA',
    position: [3.4, 0, 2.5],
  },
];

type CameraPreset = 'overview' | 'isolation' | 'exploded';

const CAMERA_PRESETS: Record<CameraPreset, { pos: [number, number, number]; target: [number, number, number] }> = {
  overview: { pos: [8.4, 6.2, 9.2], target: [0, 0.9, 0] },
  isolation: { pos: [5.4, 2.8, 5.8], target: [-1.4, 1.0, -1.0] },
  exploded: { pos: [9.2, 5.2, 8.6], target: [0, 1.6, 0] },
};

const _vec3 = new THREE.Vector3();
const _targetVec = new THREE.Vector3();

function createArchitecturalGridTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#EEF2F7';
  ctx.fillRect(0, 0, 512, 512);

  // Minor grid
  ctx.strokeStyle = 'rgba(15, 23, 42, 0.045)';
  ctx.lineWidth = 1;
  for (let i = 0; i <= 512; i += 32) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i, 512);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, i);
    ctx.lineTo(512, i);
    ctx.stroke();
  }

  // Major structural lines
  ctx.strokeStyle = 'rgba(15, 23, 42, 0.11)';
  ctx.lineWidth = 1.5;
  for (let i = 0; i <= 512; i += 128) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i, 512);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, i);
    ctx.lineTo(512, i);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(10, 10);
  tex.anisotropy = maxAnisotropy;
  return tex;
}

function createContactShadowTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(64, 64, 10, 64, 64, 60);
  grad.addColorStop(0, 'rgba(15, 23, 42, 0.32)');
  grad.addColorStop(0.6, 'rgba(15, 23, 42, 0.12)');
  grad.addColorStop(1, 'rgba(15, 23, 42, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createBeveledRectShape(w: number, h: number, r: number): THREE.Shape {
  const s = new THREE.Shape();
  const hw = w / 2;
  const hh = h / 2;
  s.moveTo(-hw + r, -hh);
  s.lineTo(hw - r, -hh);
  s.quadraticCurveTo(hw, -hh, hw, -hh + r);
  s.lineTo(hw, hh - r);
  s.quadraticCurveTo(hw, hh, hw - r, hh);
  s.lineTo(-hw + r, hh);
  s.quadraticCurveTo(-hw, hh, -hw, hh - r);
  s.lineTo(-hw, -hh + r);
  s.quadraticCurveTo(-hw, -hh, -hw + r, -hh);
  return s;
}

export function TenantArchitecture3D() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [preset, setPreset] = useState<CameraPreset>('overview');
  const [explode, setExplode] = useState(0.25);
  const [selectedTenant, setSelectedTenant] = useState<TenantNodeMeta>(TENANT_NODES[0]);
  const [dockCollapsed, setDockCollapsed] = useState(false);

  const explodeTargetRef = useRef(0.25);
  const presetTargetRef = useRef<CameraPreset | null>(null);
  const selectedIdRef = useRef<string>(TENANT_NODES[0].id);

  useEffect(() => {
    explodeTargetRef.current = explode;
  }, [explode]);

  useEffect(() => {
    selectedIdRef.current = selectedTenant.id;
  }, [selectedTenant]);

  const handleSelectPreset = (next: CameraPreset) => {
    setPreset(next);
    presetTargetRef.current = next;
    if (next === 'exploded') {
      setExplode(0.95);
      explodeTargetRef.current = 0.95;
    } else if (next === 'overview') {
      setExplode(0.25);
      explodeTargetRef.current = 0.25;
    } else {
      setExplode(0.5);
      explodeTargetRef.current = 0.5;
    }
  };

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    // Software WebGL detection from GPU renderer string
    const isSoftwareGl = (() => {
      const probe = document.createElement('canvas').getContext('webgl2');
      if (!probe) return true;
      const ext = probe.getExtension('WEBGL_debug_renderer_info');
      const param = ext ? ext.UNMASKED_RENDERER_WEBGL : probe.RENDERER;
      const gpu = String(probe.getParameter(param));
      probe.getExtension('WEBGL_lose_context')?.loseContext();
      return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
    })();

    const width = container.clientWidth || 720;
    const height = container.clientHeight || 480;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0xeef2f7);
    scene.fog = new THREE.Fog(0xeef2f7, 16, 36);

    const camera = new THREE.PerspectiveCamera(40, width / height, 0.1, 100);
    camera.position.set(...CAMERA_PRESETS.overview.pos);

    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      powerPreference: 'high-performance',
    });
    renderer.setSize(width, height);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(renderer.domElement);

    // Mandatory RoomEnvironment studio reflections
    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const envRT = pmremGenerator.fromScene(new RoomEnvironment(), 0.04);
    scene.environment = envRT.texture;
    pmremGenerator.dispose();

    // Balanced warm/cool 3-point studio lighting rig
    const hemiLight = new THREE.HemisphereLight(0xdbeafe, 0xcbd5e1, 0.9);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xfff7ed, 1.9);
    keyLight.position.set(8, 13, 9);
    keyLight.castShadow = !isSoftwareGl;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.camera.left = -10;
    keyLight.shadow.camera.right = 10;
    keyLight.shadow.camera.top = 10;
    keyLight.shadow.camera.bottom = -10;
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.02;
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x93c5fd, 0.75);
    rimLight.position.set(-9, 6, -8);
    scene.add(rimLight);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.06;
    controls.enablePan = false;
    controls.minDistance = 6.5;
    controls.maxDistance = 19;
    controls.maxPolarAngle = Math.PI / 2 - 0.08;
    controls.target.set(...CAMERA_PRESETS.overview.target);
    controls.update();

    controls.addEventListener('start', () => {
      presetTargetRef.current = null;
    });

    // Architectural studio ground plane
    const gridTexture = createArchitecturalGridTexture(renderer.capabilities.getMaxAnisotropy());
    const floorGeo = new THREE.PlaneGeometry(52, 52);
    const floorMat = new THREE.MeshStandardMaterial({
      map: gridTexture,
      roughness: 0.92,
      metalness: 0.04,
      polygonOffset: true,
      polygonOffsetFactor: 1,
      polygonOffsetUnits: 1,
    });
    const floor = new THREE.Mesh(floorGeo, floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = 0;
    floor.receiveShadow = true;
    scene.add(floor);

    const shadowTexture = createContactShadowTexture();

    // Shared PBR materials (varied roughness/metalness per skill standard)
    const darkMetalMat = new THREE.MeshStandardMaterial({
      color: 0x0f172a,
      roughness: 0.42,
      metalness: 0.78,
    });
    const brushedAluminumMat = new THREE.MeshPhysicalMaterial({
      color: 0xe2e8f0,
      roughness: 0.18,
      metalness: 0.88,
      clearcoat: 0.4,
    });
    const mattePlateMat = new THREE.MeshStandardMaterial({
      color: 0xf8fafc,
      roughness: 0.68,
      metalness: 0.08,
    });
    const coreAccentMat = new THREE.MeshStandardMaterial({
      color: 0x1d4ed8,
      emissive: 0x1d4ed8,
      emissiveIntensity: 0.45,
      roughness: 0.25,
      metalness: 0.4,
    });

    // 1. CENTRAL GATEWAY CORE (Composite 6-part procedural assembly pivoted at y=0)
    const gatewayGroup = new THREE.Group();
    const gwShadow = new THREE.Mesh(
      new THREE.PlaneGeometry(3.6, 3.6),
      new THREE.MeshBasicMaterial({ map: shadowTexture, transparent: true, depthWrite: false, opacity: 0.45 })
    );
    gwShadow.rotation.x = -Math.PI / 2;
    gwShadow.position.y = 0.02;
    gatewayGroup.add(gwShadow);

    const gwBase = new THREE.Mesh(new THREE.CylinderGeometry(1.15, 1.32, 0.28, 8), darkMetalMat);
    gwBase.position.y = 0.14;
    gwBase.castShadow = true;
    gwBase.receiveShadow = true;
    gatewayGroup.add(gwBase);

    const gwCollar = new THREE.Mesh(new THREE.CylinderGeometry(0.92, 1.0, 0.18, 8), brushedAluminumMat);
    gwCollar.position.y = 0.37;
    gwCollar.castShadow = true;
    gatewayGroup.add(gwCollar);

    const gwSpindle = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.34, 1.55, 16), darkMetalMat);
    gwSpindle.position.y = 1.15;
    gwSpindle.castShadow = true;
    gatewayGroup.add(gwSpindle);

    const gwHalo = new THREE.Mesh(new THREE.TorusGeometry(0.76, 0.045, 12, 32), coreAccentMat);
    gwHalo.rotation.x = Math.PI / 2;
    gwHalo.position.y = 1.25;
    gatewayGroup.add(gwHalo);

    const gwCrown = new THREE.Mesh(new THREE.OctahedronGeometry(0.42, 0), brushedAluminumMat);
    gwCrown.position.y = 2.15;
    gwCrown.castShadow = true;
    gatewayGroup.add(gwCrown);

    scene.add(gatewayGroup);

    // 2. FOUR ISOLATED TENANT VAULTS (Composite multi-part groups with exploded internal layers)
    interface VaultRig {
      meta: TenantNodeMeta;
      group: THREE.Group;
      layers: THREE.Mesh[];
      glassCanopy: THREE.Mesh;
      topCap: THREE.Mesh;
      ringMat: THREE.MeshStandardMaterial;
      pulseMesh: THREE.Mesh;
      conduitCurve: THREE.CatmullRomCurve3;
      pulseOffset: number;
    }

    const vaultRigs: VaultRig[] = [];
    const pickTargets: THREE.Object3D[] = [];

    const plinthShape = createBeveledRectShape(2.1, 2.1, 0.16);
    const plinthGeo = new THREE.ExtrudeGeometry(plinthShape, {
      depth: 0.22,
      bevelEnabled: true,
      bevelThickness: 0.04,
      bevelSize: 0.04,
      bevelSegments: 2,
    });
    plinthGeo.rotateX(Math.PI / 2);

    const layerShape = createBeveledRectShape(1.42, 1.42, 0.1);
    const layerGeo = new THREE.ExtrudeGeometry(layerShape, {
      depth: 0.16,
      bevelEnabled: true,
      bevelThickness: 0.025,
      bevelSize: 0.025,
      bevelSegments: 2,
    });
    layerGeo.rotateX(Math.PI / 2);

    const glassCanopyGeo = new THREE.BoxGeometry(1.94, 1.56, 1.94);
    const mullionGeo = new THREE.BoxGeometry(0.055, 1.62, 0.055);

    TENANT_NODES.forEach((meta, idx) => {
      const group = new THREE.Group();
      group.position.set(meta.position[0], 0, meta.position[2]);

      // Contact shadow
      const shadow = new THREE.Mesh(
        new THREE.PlaneGeometry(3.2, 3.2),
        new THREE.MeshBasicMaterial({ map: shadowTexture, transparent: true, depthWrite: false, opacity: 0.42 })
      );
      shadow.rotation.x = -Math.PI / 2;
      shadow.position.y = 0.02;
      group.add(shadow);

      // Base plinth (bottom flush at y=0)
      const base = new THREE.Mesh(plinthGeo, darkMetalMat);
      base.position.y = 0.26;
      base.castShadow = true;
      base.receiveShadow = true;
      group.add(base);

      // Tenant Accent Perimeter Trim
      const ringMat = new THREE.MeshStandardMaterial({
        color: meta.accentHex,
        emissive: meta.accentHex,
        emissiveIntensity: 0.28,
        roughness: 0.28,
        metalness: 0.55,
      });
      const trim = new THREE.Mesh(new THREE.BoxGeometry(2.14, 0.055, 2.14), ringMat);
      trim.position.y = 0.3;
      group.add(trim);

      // 3 Internal Architectural Strata (MongoDB Scoped Partition, RBAC Guard, Socket Room)
      const layerColors = [0xffffff, 0xe2e8f0, meta.accentHex];
      const layers: THREE.Mesh[] = [];
      for (let i = 0; i < 3; i++) {
        const lMat =
          i === 2
            ? new THREE.MeshStandardMaterial({
                color: layerColors[i],
                roughness: 0.32,
                metalness: 0.45,
              })
            : mattePlateMat;
        const plate = new THREE.Mesh(layerGeo, lMat);
        plate.position.y = 0.58 + i * 0.36;
        plate.castShadow = true;
        group.add(plate);
        layers.push(plate);
      }

      // Corner metallic mullions (4 structural columns)
      const offsets: [number, number][] = [
        [-0.95, -0.95],
        [0.95, -0.95],
        [-0.95, 0.95],
        [0.95, 0.95],
      ];
      offsets.forEach(([ox, oz]) => {
        const mullion = new THREE.Mesh(mullionGeo, brushedAluminumMat);
        mullion.position.set(ox, 1.14, oz);
        group.add(mullion);
      });

      // Outer Isolation Glass Canopy
      const glassMat = new THREE.MeshPhysicalMaterial({
        color: 0xffffff,
        roughness: 0.08,
        metalness: 0.02,
        transmission: isSoftwareGl ? 0 : 0.72,
        transparent: true,
        opacity: isSoftwareGl ? 0.26 : 0.95,
        ior: 1.48,
        thickness: 0.35,
        clearcoat: 1.0,
        depthWrite: false,
      });
      const glassCanopy = new THREE.Mesh(glassCanopyGeo, glassMat);
      glassCanopy.position.y = 1.14;
      glassCanopy.renderOrder = 5;
      group.add(glassCanopy);

      // Top Architectural Cap
      const topCap = new THREE.Mesh(new THREE.BoxGeometry(2.04, 0.09, 2.04), brushedAluminumMat);
      topCap.position.y = 1.98;
      topCap.castShadow = true;
      group.add(topCap);

      // Raycast proxy box on layer 1
      const proxy = new THREE.Mesh(
        new THREE.BoxGeometry(2.2, 2.4, 2.2),
        new THREE.MeshBasicMaterial({ visible: false })
      );
      proxy.position.y = 1.2;
      proxy.userData = { tenantId: meta.id };
      proxy.layers.enable(1);
      group.add(proxy);
      pickTargets.push(proxy);

      // Encrypted conduit from central Gateway -> THIS Tenant Vault (never Vault <-> Vault!)
      const startPt = new THREE.Vector3(0, 0.42, 0);
      const midPt = new THREE.Vector3(meta.position[0] * 0.5, 0.18, meta.position[2] * 0.5);
      const endPt = new THREE.Vector3(meta.position[0] * 0.72, 0.3, meta.position[2] * 0.72);
      const conduitCurve = new THREE.CatmullRomCurve3([startPt, midPt, endPt]);
      const conduitGeo = new THREE.TubeGeometry(conduitCurve, 24, 0.04, 8, false);
      const conduitMesh = new THREE.Mesh(conduitGeo, brushedAluminumMat);
      scene.add(conduitMesh);

      const pulseMesh = new THREE.Mesh(
        new THREE.SphereGeometry(0.085, 12, 12),
        new THREE.MeshStandardMaterial({
          color: meta.accentHex,
          emissive: meta.accentHex,
          emissiveIntensity: 1.1,
          roughness: 0.2,
        })
      );
      scene.add(pulseMesh);

      scene.add(group);
      vaultRigs.push({
        meta,
        group,
        layers,
        glassCanopy,
        topCap,
        ringMat,
        pulseMesh,
        conduitCurve,
        pulseOffset: idx * 0.25,
      });
    });

    // Raycaster for vault selection
    const raycaster = new THREE.Raycaster();
    raycaster.layers.set(1);
    const pointer = new THREE.Vector2();

    const handlePointerDown = (ev: PointerEvent) => {
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((ev.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointer, camera);
      const hits = raycaster.intersectObjects(pickTargets, false);
      if (hits.length > 0) {
        const hitId = hits[0].object.userData?.tenantId;
        const found = TENANT_NODES.find((n) => n.id === hitId);
        if (found) {
          setSelectedTenant(found);
        }
      }
    };
    renderer.domElement.addEventListener('pointerdown', handlePointerDown);

    // Resize observer
    const handleResize = () => {
      if (!container) return;
      const w = container.clientWidth || 720;
      const h = container.clientHeight || 480;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    const resizeObserver = new ResizeObserver(handleResize);
    resizeObserver.observe(container);

    // Pre-warm shaders on GPU devices
    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    // Software WebGL compliant render loop
    let disposed = false;
    let frameId = 0;
    let currentExplode = explodeTargetRef.current;
    const clock = new THREE.Clock();

    function afterDraw(cb: () => void) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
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
    }

    function tick() {
      if (disposed) return;
      const dt = Math.min(clock.getDelta(), 0.05);
      const elapsed = clock.getElapsedTime();

      // Smoothly damp exploded strata height
      currentExplode = THREE.MathUtils.damp(currentExplode, explodeTargetRef.current, 6, dt);

      // Animate central crown & halo
      gwCrown.rotation.y = elapsed * 0.55;
      gwCrown.position.y = 2.15 + Math.sin(elapsed * 1.6) * 0.08;
      gwHalo.rotation.z = elapsed * 0.35;

      // Update tenant vault strata & encrypted gateway pulses
      vaultRigs.forEach((rig) => {
        const isSelected = rig.meta.id === selectedIdRef.current;
        rig.ringMat.emissiveIntensity = THREE.MathUtils.damp(
          rig.ringMat.emissiveIntensity,
          isSelected ? 0.85 : 0.22,
          8,
          dt
        );

        rig.layers.forEach((plate, i) => {
          const baseY = 0.56 + i * 0.34;
          const expandedY = baseY + i * currentExplode * 0.58;
          plate.position.y = expandedY;
        });

        rig.topCap.position.y = 1.98 + currentExplode * 1.22;
        rig.glassCanopy.position.y = 1.14 + currentExplode * 0.55;

        const t = (elapsed * 0.34 + rig.pulseOffset) % 1;
        rig.conduitCurve.getPointAt(t, rig.pulseMesh.position);
      });

      // Smooth camera preset transitions
      const activePreset = presetTargetRef.current;
      if (activePreset) {
        const cfg = CAMERA_PRESETS[activePreset];
        _vec3.set(...cfg.pos);
        _targetVec.set(...cfg.target);
        camera.position.lerp(_vec3, 1 - Math.exp(-5 * dt));
        controls.target.lerp(_targetVec, 1 - Math.exp(-5 * dt));
        if (camera.position.distanceTo(_vec3) < 0.06) {
          presetTargetRef.current = null;
        }
      }

      controls.update();
      renderer.render(scene, camera);

      if (isSoftwareGl) {
        afterDraw(tick);
      } else {
        frameId = requestAnimationFrame(tick);
      }
    }

    tick();

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      resizeObserver.disconnect();
      renderer.domElement.removeEventListener('pointerdown', handlePointerDown);
      controls.dispose();
      envRT.dispose();
      gridTexture.dispose();
      shadowTexture.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  return (
    <div className="relative w-full h-[500px] lg:h-[560px] rounded-xl overflow-hidden border border-slate-200 bg-[#EEF2F7]">
      {/* Isolated WebGL canvas mount */}
      <div ref={mountRef} className="w-full h-full cursor-grab active:cursor-grabbing" />

      {/* Minimal Top-Left Selected Tenant Readout (solid opaque surface, zero backdrop-blur) */}
      <div className="pointer-events-none absolute top-4 left-4 bg-white/95 border border-slate-200 rounded-lg px-3.5 py-2.5 max-w-xs">
        <div className="flex items-center gap-2 text-xs text-slate-500">
          <span
            className="inline-block w-2 h-2 rounded-xs shrink-0"
            style={{ backgroundColor: selectedTenant.accentCss }}
          />
          <span className="font-medium text-slate-900">{selectedTenant.name}</span>
          <span aria-hidden="true">·</span>
          <span className="font-mono">{selectedTenant.region}</span>
        </div>
        <div className="mt-1 flex items-center gap-2 text-xs text-slate-600 tabular-nums">
          <span>{selectedTenant.plan}</span>
          <span aria-hidden="true">/</span>
          <span className="font-mono text-[11px] text-slate-500">{selectedTenant.partitionKey}</span>
        </div>
      </div>

      {/* Unified Collapsible Bottom Control Dock (zero viewport center occlusion) */}
      <div className="absolute bottom-3 left-1/2 -translate-x-1/2 flex flex-col items-center max-w-[94%]">
        <button
          type="button"
          onClick={() => setDockCollapsed((v) => !v)}
          className="mb-1.5 inline-flex items-center gap-1.5 px-3 py-1 rounded-md bg-white border border-slate-200 text-xs font-medium text-slate-700 hover:text-slate-900 transition-colors whitespace-nowrap shrink-0"
        >
          {dockCollapsed ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
          {dockCollapsed ? 'Show Controls' : 'Hide Controls'}
        </button>

        {!dockCollapsed && (
          <div className="flex flex-wrap items-center justify-center gap-3 px-4 py-2.5 rounded-lg bg-white border border-slate-200 shadow-sm">
            {/* Camera Viewpoint Segmented Controls */}
            <div className="flex items-center gap-1 p-0.5 bg-slate-100 rounded-md">
              {(
                [
                  { id: 'overview', label: 'Overview' },
                  { id: 'isolation', label: 'Isolation Vault' },
                  { id: 'exploded', label: 'Exploded Stack' },
                ] as const
              ).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleSelectPreset(item.id)}
                  className={`px-2.5 py-1 text-xs font-medium rounded-sm transition-colors whitespace-nowrap shrink-0 ${
                    preset === item.id
                      ? 'bg-slate-900 text-white'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>

            <div className="h-4 w-px bg-slate-200 hidden sm:block" />

            {/* Exploded Stack Slider */}
            <label className="flex items-center gap-2 text-xs text-slate-600 whitespace-nowrap shrink-0">
              <Layers className="w-3.5 h-3.5 text-slate-500" />
              <span>Layers</span>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={explode}
                onChange={(e) => setExplode(parseFloat(e.target.value))}
                className="w-24 accent-[#1D4ED8] cursor-pointer"
                aria-label="Layer separation"
              />
            </label>

            <button
              type="button"
              onClick={() => handleSelectPreset('overview')}
              className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium text-slate-600 hover:text-slate-900 rounded-sm transition-colors whitespace-nowrap shrink-0"
              title="Reset view"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reset</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
