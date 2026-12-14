import * as THREE from 'three';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { createGltfLoader } from '@/lib/render/gltf-loader';
import { assetProgress, type AssetTaskId } from '@/lib/loading/asset-progress';
import { withBasePath } from '@/lib/base-path';
import type { CarTelemetry, LiveryConfig, TireCompound } from '@/types/f1';
import type { SimCarRig } from '@/lib/car-builder-2026';
import type { Lc26ModelInstance } from '@/lib/lc26-car-model';
import { disableCarCastShadow } from '@/lib/render/car-shadow-proxy';
import { moveToDriverHeadLayer } from '@/lib/render/layers';
import { whenNodePatchesStart } from '@/lib/render/node-patches';
import type { WheelSeating } from '@/lib/render/corner-rig';

export const MOTOGP_S1000RR_MODEL_URL = '/bikes/bike.glb';
export const MOTOGP_ZX10R_MODEL_URL = '/bikes/zx10r.glb';
export const MOTOGP_MT09_MODEL_URL = '/bikes/mt09.glb';
export const MOTOGP_RIDER_MODEL_URL = '/bikes/rider.glb';

interface PreparedBikeTemplate {
  scene: THREE.Group;
  isZx10r: boolean;
  isMt09: boolean;
}

const templateCache = new Map<string, Promise<PreparedBikeTemplate | null>>();
const settledTemplates = new Set<string>();
let riderTemplateCache: Promise<THREE.Group | null> | null = null;

whenNodePatchesStart(() => {
  for (const url of settledTemplates) templateCache.delete(url);
  settledTemplates.clear();
  riderTemplateCache = null;
});

const FRONT_WHEEL_RE = /(?:fronttyre|f_tyre|f_rim|frontbrake|front_?wheel|tyre_f|fwheel|disc_f|wheel_lf|wheelmeshbk_f|bikedisc_f)/i;
const REAR_WHEEL_RE = /(?:backtyre|b_tyre|b_rim|backbrake|rear_?wheel|tyre_r|rwheel|disc_r|sprocket|wheel_lr|wheelmeshbk_r|bikedisc_r)/i;
const STEER_ASSEMBLY_RE = /(?:fork|handlebar|hbgrip|headlight|dial|fender|mudguard)/i;
const MT09_PAINT_PRIMARY_RE = /\[PRIMARY\]|^blue$|^oil$|bodyshell|petroltank/i;
const MT09_PAINT_ACCENT_RE = /\[SECONDARY\]|Material\.018|^rim$/i;
const FAIRING_PAINT_RE = /(?:paint|fairing|tank|cowl|body)/i;

function isBakedGroundShadow(mesh: THREE.Mesh, rootMinY: number): boolean {
  mesh.geometry.computeBoundingBox();
  const bb = mesh.geometry.boundingBox;
  if (!bb) return false;
  const worldBox = new THREE.Box3().copy(bb).applyMatrix4(mesh.matrixWorld);
  const size = new THREE.Vector3();
  worldBox.getSize(size);
  const name = (mesh.name || '').toLowerCase();
  if (/\.col$|_l[12]$|_ng$/i.test(mesh.name || '')) return true;
  if (/(?:shadow|plane|ground|floor|studio)/.test(name) && size.y < 0.08) return true;
  if (size.y < 0.03 && worldBox.max.y < rootMinY + 0.05 && (size.x > 0.6 || size.z > 0.6)) return true;
  return false;
}

function collectWheelPart(obj: THREE.Object3D): 'front' | 'rear' | null {
  const matName =
    obj instanceof THREE.Mesh
      ? (Array.isArray(obj.material) ? obj.material.map((m) => m.name).join(' ') : obj.material?.name || '')
      : '';
  const tag = `${obj.name || ''} ${obj.parent?.name || ''} ${matName}`;
  if (FRONT_WHEEL_RE.test(tag)) return 'front';
  if (REAR_WHEEL_RE.test(tag)) return 'rear';
  return null;
}

function buildPivotForMeshes(meshes: THREE.Mesh[], targetParent: THREE.Group, pivotPos?: THREE.Vector3): THREE.Group {
  targetParent.updateMatrixWorld(true);
  const box = new THREE.Box3();
  for (const m of meshes) {
    m.updateWorldMatrix(true, false);
    box.expandByObject(m);
  }
  const worldCenter = new THREE.Vector3();
  box.getCenter(worldCenter);
  const localPos = pivotPos ? pivotPos.clone() : targetParent.worldToLocal(worldCenter.clone());
  const pivot = new THREE.Group();
  pivot.position.copy(localPos);
  targetParent.add(pivot);
  pivot.updateMatrixWorld(true);
  for (const m of meshes) {
    pivot.attach(m);
  }
  return pivot;
}

function bakeSkinnedMeshesToStatic(sceneRoot: THREE.Object3D): void {
  const skinned: THREE.SkinnedMesh[] = [];
  sceneRoot.traverse((o) => {
    if ((o as THREE.SkinnedMesh).isSkinnedMesh) skinned.push(o as THREE.SkinnedMesh);
  });
  for (const sm of skinned) {
    const geom = sm.geometry.clone();
    if (geom.hasAttribute('color')) geom.deleteAttribute('color');
    const mat = Array.isArray(sm.material)
      ? sm.material.map((m) => {
          const c = m.clone();
          c.vertexColors = false;
          c.needsUpdate = true;
          return c;
        })
      : (() => {
          const c = sm.material.clone();
          c.vertexColors = false;
          c.needsUpdate = true;
          return c;
        })();
    const staticMesh = new THREE.Mesh(geom, mat);
    staticMesh.name = sm.name;
    staticMesh.position.copy(sm.position);
    staticMesh.quaternion.copy(sm.quaternion);
    staticMesh.scale.copy(sm.scale);
    staticMesh.castShadow = sm.castShadow;
    staticMesh.receiveShadow = sm.receiveShadow;
    if (sm.parent) {
      const idx = sm.parent.children.indexOf(sm);
      sm.parent.add(staticMesh);
      if (idx >= 0) {
        sm.parent.children.pop();
        sm.parent.children.splice(idx, 0, staticMesh);
      }
      sm.parent.remove(sm);
    }
  }
}

function normalizeBikeTemplate(rawScene: THREE.Group, isZx10r: boolean, isMt09: boolean): PreparedBikeTemplate {
  const holder = new THREE.Group();
  holder.name = 'MotoGpBikeNormalized';

  const inner = new THREE.Group();
  inner.add(rawScene);
  bakeSkinnedMeshesToStatic(rawScene);

  // Align every bike to face +Z forward: MT-09 faces -Z (rotate PI), S1000RR & ZX-10R face +X (rotate -PI/2).
  inner.rotation.y = isMt09 ? Math.PI : -Math.PI / 2;
  inner.updateMatrixWorld(true);

  const initialBox = new THREE.Box3().setFromObject(inner);
  const removeList: THREE.Mesh[] = [];
  inner.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    if (isBakedGroundShadow(o, initialBox.min.y)) {
      removeList.push(o);
      return;
    }
    if (isZx10r && o.geometry.hasAttribute('color')) {
      o.geometry.deleteAttribute('color');
    }
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    for (const m of mats) {
      if (!m) continue;
      if (isZx10r) m.vertexColors = false;
      m.needsUpdate = true;
    }
    o.castShadow = true;
    o.receiveShadow = true;
  });
  for (const r of removeList) r.removeFromParent();

  inner.updateMatrixWorld(true);
  const cleanBox = new THREE.Box3().setFromObject(inner);
  const size = new THREE.Vector3();
  const center = new THREE.Vector3();
  cleanBox.getSize(size);
  cleanBox.getCenter(center);

  // Target realistic motorcycle length ~2.08 m along +Z
  const lengthZ = Math.max(0.2, size.z);
  const scaleFactor = 2.08 / lengthZ;
  inner.scale.multiplyScalar(scaleFactor);
  inner.updateMatrixWorld(true);

  const scaledBox = new THREE.Box3().setFromObject(inner);
  scaledBox.getCenter(center);
  inner.position.set(-center.x, -scaledBox.min.y, -center.z);
  inner.updateMatrixWorld(true);

  holder.add(inner);
  holder.updateMatrixWorld(true);

  const frontWheelMeshes: THREE.Mesh[] = [];
  const rearWheelMeshes: THREE.Mesh[] = [];
  const steerAssemblyMeshes: THREE.Mesh[] = [];
  holder.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    const part = collectWheelPart(o);
    if (part === 'front') frontWheelMeshes.push(o);
    else if (part === 'rear') rearWheelMeshes.push(o);
    else if (STEER_ASSEMBLY_RE.test(`${o.name || ''} ${o.parent?.name || ''}`)) {
      steerAssemblyMeshes.push(o);
    }
  });

  // Build front steering-head pivot at steering stem (z ~ +0.52m, y ~ 0.72m) holding handlebars + forks + front wheel
  const steerHead = new THREE.Group();
  steerHead.name = 'MOTO_STEER_HEAD';
  steerHead.position.set(0, 0.72, 0.52);
  holder.add(steerHead);
  holder.updateMatrixWorld(true);
  for (const m of steerAssemblyMeshes) {
    steerHead.attach(m);
  }
  if (frontWheelMeshes.length) {
    const pF = buildPivotForMeshes(frontWheelMeshes, steerHead);
    pF.name = 'MOTO_FRONT_WHEEL';
  }
  if (rearWheelMeshes.length) {
    const pR = buildPivotForMeshes(rearWheelMeshes, holder);
    pR.name = 'MOTO_REAR_WHEEL';
  }

  return { scene: holder, isZx10r, isMt09 };
}

export function loadRiderTemplate(): Promise<THREE.Group | null> {
  if (!riderTemplateCache) {
    if (typeof window === 'undefined') return Promise.resolve(null);
    riderTemplateCache = createGltfLoader()
      .loadAsync(withBasePath(MOTOGP_RIDER_MODEL_URL))
      .then((gltf) => {
        gltf.scene.traverse((o) => {
          if (o instanceof THREE.Mesh) {
            o.castShadow = true;
            o.receiveShadow = true;
            o.frustumCulled = false;
          }
        });
        return gltf.scene;
      })
      .catch((err) => {
        console.warn(`Failed to load 3D rider model ${MOTOGP_RIDER_MODEL_URL}`, err);
        return null;
      });
  }
  return riderTemplateCache;
}

export function loadMotoGpTemplate(url: string, progressTask?: AssetTaskId): Promise<PreparedBikeTemplate | null> {
  let job = templateCache.get(url);
  if (!job) {
    if (typeof window === 'undefined') return Promise.resolve(null);
    if (progressTask) assetProgress.begin(progressTask);
    const isZx10r = /zx10r/i.test(url);
    const isMt09 = /mt09/i.test(url);
    job = Promise.all([
      createGltfLoader().loadAsync(withBasePath(url), (event) => {
        if (progressTask) assetProgress.progress(progressTask, event);
      }),
      loadRiderTemplate(),
    ])
      .then(([gltf]) => {
        settledTemplates.add(url);
        if (progressTask) assetProgress.done(progressTask);
        return normalizeBikeTemplate(gltf.scene, isZx10r, isMt09);
      })
      .catch((err) => {
        console.warn(`Failed to load MotoGP bike model ${url}`, err);
        if (progressTask) assetProgress.fail(progressTask);
        return null;
      });
    templateCache.set(url, job);
  }
  return job;
}

interface SkinnedRiderInstance {
  scene: THREE.Group;
  hips: THREE.Object3D | null;
  hipsBasePos: THREE.Vector3;
  spine: THREE.Object3D | null;
  spineBaseQ: THREE.Quaternion;
  spine1: THREE.Object3D | null;
  spine1BaseQ: THREE.Quaternion;
  spine2: THREE.Object3D | null;
  spine2BaseQ: THREE.Quaternion;
  head: THREE.Object3D | null;
  headBaseQ: THREE.Quaternion;
  leftUpLeg: THREE.Object3D | null;
  leftUpLegBaseQ: THREE.Quaternion;
  rightUpLeg: THREE.Object3D | null;
  rightUpLegBaseQ: THREE.Quaternion;
}

function aimBoneAlongWorldDir(root: THREE.Object3D, boneName: string, targetDirWorld: readonly [number, number, number]): void {
  const bone = root.getObjectByName(boneName);
  if (!bone || !bone.parent) return;
  root.updateMatrixWorld(true);
  const parentWorldQ = new THREE.Quaternion();
  const boneWorldQ = new THREE.Quaternion();
  bone.parent.getWorldQuaternion(parentWorldQ);
  bone.getWorldQuaternion(boneWorldQ);
  const curY = new THREE.Vector3(0, 1, 0).applyQuaternion(boneWorldQ).normalize();
  const tgt = new THREE.Vector3(targetDirWorld[0], targetDirWorld[1], targetDirWorld[2]).normalize();
  const deltaWorld = new THREE.Quaternion().setFromUnitVectors(curY, tgt);
  bone.quaternion.copy(parentWorldQ.invert().multiply(deltaWorld.multiply(boneWorldQ)));
}

function mountAndPose3DRider(tpl: THREE.Group, isOpponent: boolean): SkinnedRiderInstance {
  const scene = cloneSkinned(tpl) as THREE.Group;
  scene.name = 'MotoGpRealRider3D';
  scene.scale.setScalar(0.92);

  if (!isOpponent) {
    for (const headPart of ['EyeLeft', 'EyeRight', 'Wolf3D_Head', 'Wolf3D_Teeth', 'Wolf3D_Headwear']) {
      const obj = scene.getObjectByName(headPart);
      if (obj) moveToDriverHeadLayer(obj);
    }
  }
  scene.traverse((o) => {
    if (o instanceof THREE.Mesh) {
      o.castShadow = !isOpponent;
      o.receiveShadow = true;
      o.frustumCulled = false;
    }
  });

  const hips = scene.getObjectByName('Hips') ?? null;
  if (hips) hips.position.set(0, 0.8, -0.2);

  for (const [name, dx] of [
    ['Spine', 0.28],
    ['Spine1', 0.28],
    ['Spine2', 0.28],
    ['Neck', -0.25],
    ['Head', -0.5],
  ] as const) {
    const b = scene.getObjectByName(name);
    if (b) b.rotation.x += dx;
  }

  aimBoneAlongWorldDir(scene, 'LeftUpLeg', [0.22, -0.05, 0.97]);
  aimBoneAlongWorldDir(scene, 'LeftLeg', [-0.04, -0.78, -0.62]);
  aimBoneAlongWorldDir(scene, 'LeftFoot', [0.05, -0.25, 0.97]);
  aimBoneAlongWorldDir(scene, 'RightUpLeg', [-0.22, -0.05, 0.97]);
  aimBoneAlongWorldDir(scene, 'RightLeg', [0.04, -0.78, -0.62]);
  aimBoneAlongWorldDir(scene, 'RightFoot', [-0.05, -0.25, 0.97]);
  aimBoneAlongWorldDir(scene, 'LeftArm', [0.14, -0.45, 0.88]);
  aimBoneAlongWorldDir(scene, 'LeftForeArm', [0.04, -0.15, 0.98]);
  aimBoneAlongWorldDir(scene, 'RightArm', [-0.14, -0.45, 0.88]);
  aimBoneAlongWorldDir(scene, 'RightForeArm', [-0.04, -0.15, 0.98]);
  scene.updateMatrixWorld(true);

  const spine = scene.getObjectByName('Spine') ?? null;
  const spine1 = scene.getObjectByName('Spine1') ?? null;
  const spine2 = scene.getObjectByName('Spine2') ?? null;
  const head = scene.getObjectByName('Head') ?? null;
  const leftUpLeg = scene.getObjectByName('LeftUpLeg') ?? null;
  const rightUpLeg = scene.getObjectByName('RightUpLeg') ?? null;

  return {
    scene,
    hips,
    hipsBasePos: hips ? hips.position.clone() : new THREE.Vector3(0, 0.8, -0.2),
    spine,
    spineBaseQ: spine ? spine.quaternion.clone() : new THREE.Quaternion(),
    spine1,
    spine1BaseQ: spine1 ? spine1.quaternion.clone() : new THREE.Quaternion(),
    spine2,
    spine2BaseQ: spine2 ? spine2.quaternion.clone() : new THREE.Quaternion(),
    head,
    headBaseQ: head ? head.quaternion.clone() : new THREE.Quaternion(),
    leftUpLeg,
    leftUpLegBaseQ: leftUpLeg ? leftUpLeg.quaternion.clone() : new THREE.Quaternion(),
    rightUpLeg,
    rightUpLegBaseQ: rightUpLeg ? rightUpLeg.quaternion.clone() : new THREE.Quaternion(),
  };
}

function buildMotoGpCameraAnchors(): Lc26ModelInstance['cameraAnchors'] {
  return {
    cockpit: {
      pos: new THREE.Vector3(0, 1.07, 0.27),
      pitchRad: -0.07,
      fovDeg: 74,
    },
    shoulder: {
      pos: new THREE.Vector3(0, 1.24, -0.26),
      pitchRad: -0.09,
      fovDeg: 72,
    },
    tcam: {
      pos: new THREE.Vector3(0, 1.22, -0.92),
      pitchRad: -0.14,
      fovDeg: 74,
    },
    dash: {
      pos: new THREE.Vector3(0, 0.96, 0.39),
      pitchRad: -0.1,
      fovDeg: 68,
    },
    bumper: {
      pos: new THREE.Vector3(0, 0.66, 0.96),
      pitchRad: -0.04,
      fovDeg: 76,
    },
    nearChase: {
      pos: new THREE.Vector3(0, 1.48, -3.45),
      pitchRad: -0.12,
      fovDeg: 66,
    },
    farChase: {
      pos: new THREE.Vector3(0, 1.85, -5.0),
      pitchRad: -0.14,
      fovDeg: 66,
    },
  };
}

export interface MotoGpBikeRigOptions {
  url?: string;
  initialLivery?: LiveryConfig;
  opponent?: boolean;
}

export function createMotoGpBikeRig(options: MotoGpBikeRigOptions = {}): SimCarRig {
  const url = options.url ?? MOTOGP_S1000RR_MODEL_URL;
  const isOpponent = Boolean(options.opponent);
  const initialLivery: LiveryConfig = options.initialLivery ?? {
    id: 'librecorsa',
    name: 'Factory',
    team: 'Factory MotoGP',
    number: '46',
    category: 'house',
    primary: '#1b202b',
    secondary: '#d81b28',
    accent: '#00e5ff',
  };

  const root = new THREE.Group();
  root.name = 'MotoGpBikeRig';
  const chassisGroup = new THREE.Group();
  chassisGroup.name = 'ChassisGroup';
  root.add(chassisGroup);

  const leanPivot = new THREE.Group();
  leanPivot.name = 'BikeLeanPivot';
  chassisGroup.add(leanPivot);

  const pitchPivot = new THREE.Group();
  pitchPivot.name = 'BikePitchPivot';
  leanPivot.add(pitchPivot);

  const helmetGroup = new THREE.Group();
  helmetGroup.name = 'HelmetAnchor';
  pitchPivot.add(helmetGroup);

  // Exhaust backfire flame cone + titanium knee/crash sparks
  const flameMat = new THREE.MeshBasicMaterial({
    color: 0x38bdf8,
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const flameMesh = new THREE.Mesh(new THREE.ConeGeometry(0.055, 0.34, 8), flameMat);
  flameMesh.rotation.x = -Math.PI * 0.5;
  flameMesh.position.set(0.14, 0.43, -0.82);
  flameMesh.visible = false;
  pitchPivot.add(flameMesh);

  const sparkGeom = new THREE.BoxGeometry(0.018, 0.018, 0.14);
  const sparkMat = new THREE.MeshBasicMaterial({
    color: 0xffaa33,
    transparent: true,
    opacity: 0.9,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const sparkPool: { mesh: THREE.Mesh; vel: THREE.Vector3; life: number }[] = [];
  for (let i = 0; i < 14; i++) {
    const sm = new THREE.Mesh(sparkGeom, sparkMat);
    sm.visible = false;
    root.add(sm);
    sparkPool.push({ mesh: sm, vel: new THREE.Vector3(), life: 0 });
  }

  let bikeModel: THREE.Group | null = null;
  let steerHeadPivot: THREE.Object3D | null = null;
  let frontWheelPivot: THREE.Object3D | null = null;
  let rearWheelPivot: THREE.Object3D | null = null;
  let rider3d: SkinnedRiderInstance | null = null;
  let paintPrimaryMats: { mat: THREE.MeshStandardMaterial; origHex: number }[] = [];
  let paintAccentMats: { mat: THREE.MeshStandardMaterial; origHex: number }[] = [];
  let currentLivery = initialLivery;
  let disposed = false;

  const paintFromLivery = (liv: LiveryConfig) => {
    currentLivery = liv;
    const isFactoryHouse = liv.id === 'librecorsa';
    const priHex = liv.primary || '#181b24';
    const accHex = liv.accent || liv.secondary || '#ff2a3c';
    for (const p of paintPrimaryMats) {
      if (isFactoryHouse) p.mat.color.setHex(p.origHex);
      else p.mat.color.set(priHex);
    }
    for (const a of paintAccentMats) {
      if (isFactoryHouse) a.mat.color.setHex(a.origHex);
      else a.mat.color.set(accHex);
    }
  };

  const anchors = buildMotoGpCameraAnchors();

  void Promise.all([loadMotoGpTemplate(url, isOpponent ? undefined : 'car'), loadRiderTemplate()]).then(
    ([tpl, riderTpl]) => {
      if (disposed) return;
      if (tpl) {
        const cloned = cloneSkinned(tpl.scene) as THREE.Group;
        steerHeadPivot = cloned.getObjectByName('MOTO_STEER_HEAD') ?? null;
        frontWheelPivot = cloned.getObjectByName('MOTO_FRONT_WHEEL') ?? null;
        rearWheelPivot = cloned.getObjectByName('MOTO_REAR_WHEEL') ?? null;
        const pList: { mat: THREE.MeshStandardMaterial; origHex: number }[] = [];
        const aList: { mat: THREE.MeshStandardMaterial; origHex: number }[] = [];
        cloned.traverse((obj) => {
          if (!(obj instanceof THREE.Mesh)) return;
          obj.castShadow = !isOpponent;
          obj.receiveShadow = true;
          const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
          const clonedMats = mats.map((m) => {
            if (!(m instanceof THREE.MeshStandardMaterial)) return m;
            const nm = `${m.name || ''} ${obj.name || ''}`;
            const isPrimary = tpl.isMt09 ? MT09_PAINT_PRIMARY_RE.test(nm) : FAIRING_PAINT_RE.test(nm);
            const isAccent = tpl.isMt09 && MT09_PAINT_ACCENT_RE.test(nm);
            if (!isPrimary && !isAccent) return m;
            const mc = m.clone();
            const entry = { mat: mc, origHex: mc.color.getHex() };
            if (isAccent) aList.push(entry);
            else pList.push(entry);
            return mc;
          });
          obj.material = Array.isArray(obj.material) ? clonedMats : clonedMats[0];
        });
        paintPrimaryMats = pList;
        paintAccentMats = aList;
        if (isOpponent) disableCarCastShadow(cloned);
        bikeModel = cloned;
        pitchPivot.add(cloned);
        paintFromLivery(currentLivery);
      }
      if (riderTpl) {
        rider3d = mountAndPose3DRider(riderTpl, isOpponent);
        pitchPivot.add(rider3d.scene);
      }
    }
  );

  let smoothLeanRad = 0;
  let smoothPitchRad = 0;
  let smoothTuck = 0;
  let smoothChassisY = 0;
  let crashSideSign = 1;
  let prevGear = 0;
  let prevThrottle = 0;
  let backfireS = 0;
  const qSpine = new THREE.Quaternion();
  const qHead = new THREE.Quaternion();
  const qLeg = new THREE.Quaternion();
  const eul = new THREE.Euler();

  return {
    root,
    chassisGroup,
    helmetGroup,
    setLivery: paintFromLivery,
    setTireCompound: (_compound: TireCompound) => {},
    getCameraAnchors: () => anchors,
    getLc26Body: () => null,
    updateFromTelemetry: (
      telemetry: CarTelemetry,
      _physicsPitchRad: number,
      _physicsRollRad: number,
      wheelRotationRad: number,
      dtSeconds = 1 / 60,
      _wheels?: WheelSeating
    ) => {
      const dt = dtSeconds > 0 && dtSeconds < 0.25 ? dtSeconds : 1 / 60;
      const mp = telemetry.motoPhysics;
      const steer = Number.isFinite(telemetry.steering) ? telemetry.steering : 0;
      const speedMs = Number.isFinite(telemetry.speedMs) ? telemetry.speedMs : telemetry.speedKmh / 3.6;

      // Smooth out high-frequency road-mesh vertical bounce at high speed without hiding real suspension pitch
      const rawChY = chassisGroup.position.y;
      smoothChassisY += (rawChY - smoothChassisY) * (1 - Math.exp(-dt * 10));
      const buzzCancel = THREE.MathUtils.clamp(-(rawChY - smoothChassisY), -0.08, 0.08);

      const isCrashed = Boolean(mp?.crashed || telemetry.practiceDamage?.terminal || telemetry.race?.damage?.terminal);
      if (!isCrashed) {
        const refSign = mp ? mp.leanRad || steer || 1 : smoothLeanRad || steer || 1;
        crashSideSign = refSign >= 0 ? 1 : -1;
      }

      if (mp) {
        // Real 500 Hz motorcycle solver drives exact lean, pitch, fork steer/countersteer & crash laydown
        smoothLeanRad += (mp.leanRad - smoothLeanRad) * (1 - Math.exp(-dt * 42));
        leanPivot.rotation.z = smoothLeanRad;
        leanPivot.position.y = (isCrashed ? -0.06 : 0) + buzzCancel;

        // Combine wheelie/stoppie pitch with physical front-minus-rear suspension travel pitch (~1.45m wheelbase)
        const frontCompM = 0.001 * (telemetry.suspensionTravelMm?.[0] ?? 0);
        const rearCompM = 0.001 * (telemetry.suspensionTravelMm?.[2] ?? 0);
        const suspPitchRad = THREE.MathUtils.clamp((frontCompM - rearCompM) / 1.45, -0.08, 0.09);
        const targetPitch = -mp.wheelieRad + mp.stoppieRad + suspPitchRad;
        smoothPitchRad += (targetPitch - smoothPitchRad) * (1 - Math.exp(-dt * 36));
        pitchPivot.rotation.x = smoothPitchRad;

        if (steerHeadPivot) {
          steerHeadPivot.rotation.y = -mp.steerForkRad;
        }
      } else {
        // Fallback when inspecting preview without live 500 Hz MotoGP physics
        const leanGate = THREE.MathUtils.smoothstep(speedMs, 6.5, 13.5);
        const handleTurnFactor = 1 - THREE.MathUtils.smoothstep(speedMs, 2.5, 10.5);
        const latG = Number.isFinite(telemetry.lateralG) ? telemetry.lateralG : 0;
        const rideLean =
          Math.abs(steer) < 0.03 && Math.abs(latG) < 0.1
            ? 0
            : THREE.MathUtils.clamp(Math.atan(latG * 0.9) * leanGate + steer * 0.14 * leanGate, -0.98, 0.98);
        const targetLean = isCrashed ? crashSideSign * 1.4 : rideLean;
        smoothLeanRad += (targetLean - smoothLeanRad) * (1 - Math.exp(-dt * (isCrashed ? 7.5 : 9.5)));
        leanPivot.rotation.z = smoothLeanRad;
        leanPivot.position.y = (isCrashed ? -0.05 : 0) + buzzCancel;
        smoothPitchRad += (-0 - smoothPitchRad) * (1 - Math.exp(-dt * 9.5));
        pitchPivot.rotation.x = smoothPitchRad;
        if (steerHeadPivot) {
          steerHeadPivot.rotation.y = isCrashed ? crashSideSign * 0.52 : -steer * 0.44 * handleTurnFactor;
        }
      }
      if (frontWheelPivot) frontWheelPivot.rotation.x = wheelRotationRad;
      if (rearWheelPivot) rearWheelPivot.rotation.x = wheelRotationRad;

      // Exhaust backfire pop flame on downshift or high-RPM throttle cut
      if ((prevGear > 0 && telemetry.gear < prevGear) || (prevThrottle > 0.75 && telemetry.throttle < 0.15 && telemetry.rpm > 11000)) {
        backfireS = 0.16;
      }
      prevGear = telemetry.gear;
      prevThrottle = telemetry.throttle;
      if (backfireS > 0) {
        backfireS = Math.max(0, backfireS - dt);
        flameMesh.visible = true;
        const flicker = 0.7 + 0.5 * Math.sin(wheelRotationRad * 3.7);
        flameMesh.scale.set(flicker, backfireS * 9 * flicker, flicker);
        flameMat.opacity = Math.min(0.95, backfireS * 8);
      } else {
        flameMesh.visible = false;
      }

      // Knee-slider / crash sparks at >48 deg lean or tarmac laydown
      const emitSparks = isCrashed ? speedMs > 2.5 : Math.abs(smoothLeanRad) > 0.84 && speedMs > 18;
      for (let i = 0; i < sparkPool.length; i++) {
        const sp = sparkPool[i];
        if (sp.life > 0) {
          sp.life -= dt;
          sp.vel.y -= 9.8 * dt;
          sp.mesh.position.addScaledVector(sp.vel, dt);
          if (sp.mesh.position.y < 0.01) {
            sp.mesh.position.y = 0.01;
            sp.vel.y *= -0.4;
          }
          sp.mesh.visible = sp.life > 0;
        } else if (emitSparks && Math.random() < 0.35) {
          sp.life = 0.18 + Math.random() * 0.22;
          const sSide = smoothLeanRad >= 0 ? -1 : 1;
          sp.mesh.position.set(sSide * (isCrashed ? 0.25 : 0.42), 0.06, -0.15 + Math.random() * 0.4);
          sp.vel.set(sSide * (1.2 + Math.random() * 2.5), 1.4 + Math.random() * 2.4, -Math.max(4, speedMs * 0.35));
          sp.mesh.visible = true;
        } else {
          sp.mesh.visible = false;
        }
      }

      // Dynamic 3D Rider Skeleton: physically coupled hang-off, inside knee-out, aero tuck & braking sit-up
      if (rider3d) {
        const leanNorm = mp
          ? THREE.MathUtils.clamp(mp.riderShift, -1, 1)
          : THREE.MathUtils.clamp(smoothLeanRad / 0.94, -1, 1);
        const absLean = Math.abs(leanNorm);
        const pitchInput = mp
          ? mp.riderPitchShift
          : isCrashed || telemetry.brake > 0.22
            ? -THREE.MathUtils.clamp(telemetry.brake * 1.1, 0, 1)
            : THREE.MathUtils.clamp((speedMs - 28) / 36, 0, 1) * (1 - absLean * 0.55);
        smoothTuck += (pitchInput - smoothTuck) * (1 - Math.exp(-dt * 12));

        if (rider3d.hips) {
          rider3d.hips.position.set(
            rider3d.hipsBasePos.x - leanNorm * 0.145,
            rider3d.hipsBasePos.y - absLean * 0.065 - Math.max(0, smoothTuck) * 0.025,
            rider3d.hipsBasePos.z - (mp?.wheelieRad ?? 0) * 0.05
          );
        }
        const tuckPitch =
          (smoothTuck >= 0 ? smoothTuck * 0.24 : smoothTuck * 0.18) -
          (mp ? mp.wheelieRad * 0.35 : 0);
        if (rider3d.spine) {
          eul.set(tuckPitch * 0.45, 0, -leanNorm * 0.14, 'XYZ');
          qSpine.setFromEuler(eul);
          rider3d.spine.quaternion.copy(rider3d.spineBaseQ).multiply(qSpine);
        }
        if (rider3d.spine2) {
          eul.set(tuckPitch * 0.55, 0, -leanNorm * 0.12, 'XYZ');
          qSpine.setFromEuler(eul);
          rider3d.spine2.quaternion.copy(rider3d.spine2BaseQ).multiply(qSpine);
        }
        if (rider3d.head) {
          eul.set(-tuckPitch * 0.72, 0, leanNorm * 0.22, 'XYZ');
          qHead.setFromEuler(eul);
          rider3d.head.quaternion.copy(rider3d.headBaseQ).multiply(qHead);
        }
        const kneeR = !isCrashed && leanNorm > 0.06 ? absLean * 0.5 : 0;
        const kneeL = !isCrashed && leanNorm < -0.06 ? absLean * 0.5 : 0;
        if (rider3d.rightUpLeg) {
          eul.set(0, -kneeR * 0.45, -kneeR, 'XYZ');
          qLeg.setFromEuler(eul);
          rider3d.rightUpLeg.quaternion.copy(rider3d.rightUpLegBaseQ).multiply(qLeg);
        }
        if (rider3d.leftUpLeg) {
          eul.set(0, kneeL * 0.45, kneeL, 'XYZ');
          qLeg.setFromEuler(eul);
          rider3d.leftUpLeg.quaternion.copy(rider3d.leftUpLegBaseQ).multiply(qLeg);
        }
      }
    },
    dispose: () => {
      disposed = true;
      flameMat.dispose();
      sparkGeom.dispose();
      sparkMat.dispose();
      for (const p of paintPrimaryMats) p.mat.dispose();
      for (const a of paintAccentMats) a.mat.dispose();
      if (bikeModel) bikeModel.removeFromParent();
      if (rider3d) rider3d.scene.removeFromParent();
      root.removeFromParent();
    },
  };
}
