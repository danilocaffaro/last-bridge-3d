import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { applyStylizedRimShader } from './shaders';

export interface LoadedGLB {
  scene: THREE.Group;
  animations: THREE.AnimationClip[];
}

export interface GameAssets {
  soldier: LoadedGLB;
  tank: LoadedGLB;
  boss: LoadedGLB;
  jet: LoadedGLB;
  barrel: LoadedGLB;
  enemyRaider: LoadedGLB;
  enemyBrute: LoadedGLB;
  enemyDrone: LoadedGLB;
  gunAr: LoadedGLB;
  gunSmg: LoadedGLB;
  gunSniper: LoadedGLB;
  gunHeavy: LoadedGLB;
  waterNormals: THREE.Texture;
}

const loader = new GLTFLoader();
const texLoader = new THREE.TextureLoader();

function loadOne(url: string): Promise<GLTF> {
  return new Promise((resolve, reject) => {
    loader.load(url, resolve, undefined, reject);
  });
}

function loadTex(url: string): Promise<THREE.Texture> {
  return new Promise((resolve, reject) => {
    texLoader.load(url, resolve, undefined, reject);
  });
}

function measureAndNormalize(
  gltf: GLTF,
  targetHeight: number,
  centerGround = true,
  castShadow = true
): LoadedGLB {
  const wrapper = new THREE.Group();
  const root = gltf.scene;
  root.updateMatrixWorld(true);

  const box = new THREE.Box3().setFromObject(root);
  const size = new THREE.Vector3();
  box.getSize(size);

  const maxDim = Math.max(size.y, 0.0001);
  const scale = targetHeight / maxDim;
  root.scale.multiplyScalar(scale);
  root.updateMatrixWorld(true);

  if (centerGround) {
    const scaledBox = new THREE.Box3().setFromObject(root);
    const scaledCenter = new THREE.Vector3();
    scaledBox.getCenter(scaledCenter);
    root.position.x -= scaledCenter.x;
    root.position.z -= scaledCenter.z;
    root.position.y -= scaledBox.min.y;
  }

  root.traverse((child) => {
    if ((child as THREE.Mesh).isMesh) {
      const m = child as THREE.Mesh;
      m.castShadow = castShadow;
      m.receiveShadow = true;
    }
  });

  wrapper.add(root);
  return { scene: wrapper, animations: gltf.animations || [] };
}

/**
 * Normalizes a weapon GLB so its longest horizontal axis points straight downrange (-Z),
 * centered vertically and laterally at its grip/origin.
 */
function normalizeWeapon(gltf: GLTF, targetLength: number): LoadedGLB {
  const wrapper = new THREE.Group();
  const root = gltf.scene;
  root.updateMatrixWorld(true);

  const box = new THREE.Box3().setFromObject(root);
  const size = new THREE.Vector3();
  box.getSize(size);

  // Align longest horizontal axis onto Z (pointing -Z)
  if (size.x > size.z * 1.15) {
    root.rotation.y = Math.PI / 2;
    root.updateMatrixWorld(true);
  }

  const alignedBox = new THREE.Box3().setFromObject(root);
  const alignedSize = new THREE.Vector3();
  alignedBox.getSize(alignedSize);
  const length = Math.max(alignedSize.z, alignedSize.x, 0.0001);
  root.scale.multiplyScalar(targetLength / length);
  root.updateMatrixWorld(true);

  const finalBox = new THREE.Box3().setFromObject(root);
  const finalCenter = new THREE.Vector3();
  finalBox.getCenter(finalCenter);
  root.position.x -= finalCenter.x;
  root.position.y -= finalCenter.y;
  root.position.z -= finalCenter.z + targetLength * 0.22;

  root.traverse((child) => {
    if ((child as THREE.Mesh).isMesh) {
      const m = child as THREE.Mesh;
      m.castShadow = false;
      m.receiveShadow = false;
    }
  });

  wrapper.add(root);
  return { scene: wrapper, animations: [] };
}

export function tintAndRimScene(
  root: THREE.Object3D,
  rimHex: number,
  rimStrength = 0.25,
  tintFn?: (matName: string, mat: THREE.MeshStandardMaterial) => void
): void {
  root.traverse((child) => {
    if (!(child as THREE.Mesh).isMesh) return;
    const mesh = child as THREE.Mesh;
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    const cloned = mats.map((raw) => {
      const mat = raw.clone() as THREE.MeshStandardMaterial;
      if (mat.isMeshStandardMaterial) {
        if (tintFn) tintFn(mat.name || '', mat);
        applyStylizedRimShader(mat, rimHex, rimStrength, 2.8);
      }
      return mat;
    });
    mesh.material = Array.isArray(mesh.material) ? cloned : cloned[0];
  });
}

export async function loadGameAssets(onProgress?: (label: string) => void): Promise<GameAssets> {
  onProgress?.('Carregando soldados, vilões e arsenal 3D...');
  const [
    soldierG,
    tankG,
    bossG,
    jetG,
    barrelG,
    enemyRaiderG,
    enemyBruteG,
    enemyDroneG,
    gunArG,
    gunSmgG,
    gunSniperG,
    gunHeavyG,
    waterNormals,
  ] = await Promise.all([
    loadOne('./models/soldier_realistic.glb'),
    loadOne('./models/tank.glb'),
    loadOne('./models/boss.glb'),
    loadOne('./models/jet.glb'),
    loadOne('./models/barrel.glb'),
    loadOne('./models/enemy_raider.glb'),
    loadOne('./models/enemy_brute.glb'),
    loadOne('./models/enemy_drone.glb'),
    loadOne('./models/gun_ar.glb'),
    loadOne('./models/gun_smg.glb'),
    loadOne('./models/gun_sniper.glb'),
    loadOne('./models/gun_heavy.glb'),
    loadTex('./textures/waternormals.jpg'),
  ]);

  waterNormals.wrapS = THREE.RepeatWrapping;
  waterNormals.wrapT = THREE.RepeatWrapping;

  return {
    soldier: measureAndNormalize(soldierG, 1.72, true, true),
    tank: measureAndNormalize(tankG, 2.25, true, true),
    boss: measureAndNormalize(bossG, 6.8, true, true),
    jet: measureAndNormalize(jetG, 2.2, true, true),
    barrel: measureAndNormalize(barrelG, 2.05, true, true),
    enemyRaider: measureAndNormalize(enemyRaiderG, 1.85, true, false),
    enemyBrute: measureAndNormalize(enemyBruteG, 2.55, true, true),
    enemyDrone: measureAndNormalize(enemyDroneG, 1.15, true, false),
    gunAr: normalizeWeapon(gunArG, 0.78),
    gunSmg: normalizeWeapon(gunSmgG, 0.62),
    gunSniper: normalizeWeapon(gunSniperG, 1.18),
    gunHeavy: normalizeWeapon(gunHeavyG, 0.92),
    waterNormals,
  };
}
