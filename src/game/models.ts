import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { applyStylizedRimShader } from './shaders';
import type { WeaponId } from './types';

function normalizeForMerge(geo: THREE.BufferGeometry): THREE.BufferGeometry {
  const g = geo.index ? geo.toNonIndexed() : geo.clone();
  if (!g.getAttribute('normal')) g.computeVertexNormals();
  if (!g.getAttribute('uv')) {
    const count = g.getAttribute('position').count;
    g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(count * 2), 2));
  }
  for (const key of Object.keys(g.attributes)) {
    if (key !== 'position' && key !== 'normal' && key !== 'uv') {
      g.deleteAttribute(key);
    }
  }
  return g;
}

export function safeMerge(geos: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const normalized = geos.map(normalizeForMerge);
  const merged = mergeGeometries(normalized, false);
  for (const g of normalized) g.dispose();
  if (!merged) throw new Error('Failed to merge geometries');
  return merged;
}

export function createShadowTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(32, 32, 4, 32, 32, 30);
  grad.addColorStop(0, 'rgba(6, 10, 18, 0.65)');
  grad.addColorStop(0.55, 'rgba(6, 10, 18, 0.28)');
  grad.addColorStop(1, 'rgba(6, 10, 18, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createDecalTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(64, 64, 10, 64, 64, 60);
  grad.addColorStop(0, 'rgba(255, 255, 255, 0.92)');
  grad.addColorStop(0.45, 'rgba(210, 210, 210, 0.62)');
  grad.addColorStop(0.75, 'rgba(170, 170, 170, 0.2)');
  grad.addColorStop(1, 'rgba(110, 110, 110, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export interface SkyscraperPBR {
  map: THREE.CanvasTexture;
  emissiveMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
}

export function createSkyscraperPBR(): SkyscraperPBR {
  const w = 256;
  const h = 512;

  const diffC = document.createElement('canvas');
  diffC.width = w; diffC.height = h;
  const dctx = diffC.getContext('2d')!;

  const emC = document.createElement('canvas');
  emC.width = w; emC.height = h;
  const ectx = emC.getContext('2d')!;

  const rC = document.createElement('canvas');
  rC.width = w; rC.height = h;
  const rctx = rC.getContext('2d')!;

  // Dark anodized steel/concrete curtain wall frame
  dctx.fillStyle = '#24303f';
  dctx.fillRect(0, 0, w, h);
  ectx.fillStyle = '#000000';
  ectx.fillRect(0, 0, w, h);
  rctx.fillStyle = '#b8b8b8'; // matte mullions
  rctx.fillRect(0, 0, w, h);

  // Horizontal architectural floor slabs
  for (let y = 0; y < h; y += 20) {
    dctx.fillStyle = '#19222e';
    dctx.fillRect(0, y, w, 5);
  }

  // Glossy reflective curtain-wall glass windows + realistic office floor clusters
  for (let y = 5; y < h; y += 20) {
    const floorLitBias = Math.random() < 0.28 ? 0.65 : 0.14;
    for (let x = 4; x < w - 4; x += 18) {
      // Glossy glass roughness
      rctx.fillStyle = '#1c1c1c';
      rctx.fillRect(x, y + 1, 14, 13);

      // Glass blue-grey base tint with subtle variation
      const shade = 42 + Math.floor(Math.random() * 26);
      dctx.fillStyle = `rgb(${shade}, ${shade + 14}, ${shade + 32})`;
      dctx.fillRect(x, y + 1, 14, 13);

      if (Math.random() < floorLitBias) {
        const warm = Math.random() < 0.78;
        const glowCol = warm ? '#ffcf86' : '#cbe8ff';
        ectx.fillStyle = glowCol;
        ectx.fillRect(x + 1, y + 2, 12, 11);
        dctx.fillStyle = glowCol;
        dctx.fillRect(x + 1, y + 2, 12, 11);
      }
    }
  }

  const map = new THREE.CanvasTexture(diffC);
  const emissiveMap = new THREE.CanvasTexture(emC);
  const roughnessMap = new THREE.CanvasTexture(rC);
  map.colorSpace = THREE.SRGBColorSpace;
  emissiveMap.colorSpace = THREE.SRGBColorSpace;
  for (const t of [map, emissiveMap, roughnessMap]) {
    t.wrapS = THREE.RepeatWrapping;
    t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = 4;
  }
  return { map, emissiveMap, roughnessMap };
}

export interface BridgePBRTextures {
  map: THREE.CanvasTexture;
  normalMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
}

/**
 * Generates high-resolution 1024x1024 weathered wet-sheen asphalt PBR maps:
 * diffuse albedo, true Sobel-filtered tangent-space normalMap, and wet-puddle roughnessMap.
 */
export function createBridgePBRTextures(): BridgePBRTextures {
  const size = 512;

  const diffC = document.createElement('canvas');
  diffC.width = size; diffC.height = size;
  const dctx = diffC.getContext('2d')!;

  const roughC = document.createElement('canvas');
  roughC.width = size; roughC.height = size;
  const rctx = roughC.getContext('2d')!;

  // Height buffer for crisp Sobel normal map calculation
  const height = new Float32Array(size * size);

  dctx.fillStyle = '#38404a';
  dctx.fillRect(0, 0, size, size);
  rctx.fillStyle = '#dcdcdc';
  rctx.fillRect(0, 0, size, size);

  // Subtle darkened tire wear grooves along left & right lanes
  const wear = (cx: number) => {
    const g = dctx.createLinearGradient(cx - 52, 0, cx + 52, 0);
    g.addColorStop(0, 'rgba(12, 16, 20, 0)');
    g.addColorStop(0.5, 'rgba(12, 16, 20, 0.34)');
    g.addColorStop(1, 'rgba(12, 16, 20, 0)');
    dctx.fillStyle = g;
    dctx.fillRect(cx - 52, 0, 104, size);

    const rg = rctx.createLinearGradient(cx - 52, 0, cx + 52, 0);
    rg.addColorStop(0, 'rgba(90, 90, 90, 0)');
    rg.addColorStop(0.5, 'rgba(100, 100, 100, 0.55)');
    rg.addColorStop(1, 'rgba(90, 90, 90, 0)');
    rctx.fillStyle = rg;
    rctx.fillRect(cx - 52, 0, 104, size);
  };
  wear(136);
  wear(376);

  // Coarse asphalt mineral aggregate + heightfield noise
  const dImg = dctx.getImageData(0, 0, size, size);
  const rImg = rctx.getImageData(0, 0, size, size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const idx = y * size + x;
      const n = (Math.sin(x * 12.9898 + y * 78.233) * 43758.5453) % 1;
      const grain = (n - Math.floor(n)) - 0.5;
      height[idx] = grain * 0.65;

      const p = idx * 4;
      dImg.data[p] = Math.max(0, Math.min(255, dImg.data[p] + grain * 26));
      dImg.data[p + 1] = Math.max(0, Math.min(255, dImg.data[p + 1] + grain * 26));
      dImg.data[p + 2] = Math.max(0, Math.min(255, dImg.data[p + 2] + grain * 26));
      rImg.data[p] = rImg.data[p + 1] = rImg.data[p + 2] = Math.max(
        30,
        Math.min(248, rImg.data[p] + grain * 34)
      );
    }
  }
  dctx.putImageData(dImg, 0, 0);
  rctx.putImageData(rImg, 0, 0);

  // Glossy damp rain puddles (low roughness 0.12 -> real sky/tower/flash reflections!)
  const puddles: Array<[number, number, number, number]> = [
    [160, 118, 66, 38],
    [340, 290, 74, 46],
    [180, 412, 54, 34],
    [358, 92, 48, 30],
  ];
  for (const [px, py, rx, ry] of puddles) {
    const pg = rctx.createRadialGradient(px, py, rx * 0.15, px, py, Math.max(rx, ry));
    pg.addColorStop(0, 'rgba(18, 18, 18, 0.92)');
    pg.addColorStop(0.65, 'rgba(32, 32, 32, 0.72)');
    pg.addColorStop(1, 'rgba(200, 200, 200, 0)');
    rctx.save();
    rctx.translate(px, py);
    rctx.scale(1, ry / rx);
    rctx.fillStyle = pg;
    rctx.beginPath();
    rctx.arc(0, 0, rx, 0, Math.PI * 2);
    rctx.fill();
    rctx.restore();

    // Slightly darker damp asphalt albedo in puddles
    const dg = dctx.createRadialGradient(px, py, rx * 0.15, px, py, Math.max(rx, ry));
    dg.addColorStop(0, 'rgba(14, 18, 26, 0.36)');
    dg.addColorStop(1, 'rgba(14, 18, 26, 0)');
    dctx.save();
    dctx.translate(px, py);
    dctx.scale(1, ry / rx);
    dctx.fillStyle = dg;
    dctx.beginPath();
    dctx.arc(0, 0, rx, 0, Math.PI * 2);
    dctx.fill();
    dctx.restore();
  }

  // Concrete steel expansion joints across bridge deck
  for (const y of [0, 256]) {
    dctx.fillStyle = '#222831';
    dctx.fillRect(0, y, size, 7);
    rctx.fillStyle = '#707070';
    rctx.fillRect(0, y, size, 7);
    for (let x = 0; x < size; x++) {
      for (let dy = 0; dy < 6; dy++) {
        const yy = (y + dy) % size;
        height[yy * size + x] = -1.6;
      }
    }
  }

  // Shoulders + weathered white edge markings + subtle distressed dashed center divider
  dctx.fillStyle = '#4e5866';
  dctx.fillRect(0, 0, 28, size);
  dctx.fillRect(size - 28, 0, 28, size);

  dctx.fillStyle = '#d9dfe6';
  dctx.fillRect(36, 0, 12, size);
  dctx.fillRect(size - 48, 0, 12, size);

  dctx.fillStyle = '#e6c153';
  for (let i = 0; i < 4; i++) {
    dctx.fillRect(249, i * 128 + 20, 14, 74);
  }

  // Slight weathered abrasion across painted lines
  for (let i = 0; i < 650; i++) {
    const x = Math.random() < 0.5 ? 36 + Math.random() * 12 : Math.random() < 0.5 ? size - 48 + Math.random() * 12 : 249 + Math.random() * 14;
    const y = Math.random() * size;
    dctx.fillStyle = 'rgba(56, 64, 74, 0.42)';
    dctx.fillRect(x, y, 2, 3);
  }

  // Build true tangent-space Sobel normal map from heightfield
  const normC = document.createElement('canvas');
  normC.width = size; normC.height = size;
  const nctx = normC.getContext('2d')!;
  const nImg = nctx.createImageData(size, size);
  const strength = 2.6;
  const hAt = (x: number, y: number) => height[((y + size) % size) * size + ((x + size) % size)];
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = (hAt(x + 1, y - 1) + 2 * hAt(x + 1, y) + hAt(x + 1, y + 1)) -
                 (hAt(x - 1, y - 1) + 2 * hAt(x - 1, y) + hAt(x - 1, y + 1));
      const dy = (hAt(x - 1, y + 1) + 2 * hAt(x, y + 1) + hAt(x + 1, y + 1)) -
                 (hAt(x - 1, y - 1) + 2 * hAt(x, y - 1) + hAt(x + 1, y - 1));
      let nx = -dx * strength;
      let ny = -dy * strength;
      let nz = 1.0;
      const len = Math.sqrt(nx * nx + ny * ny + nz * nz);
      nx /= len; ny /= len; nz /= len;
      const p = (y * size + x) * 4;
      nImg.data[p] = Math.round((nx * 0.5 + 0.5) * 255);
      nImg.data[p + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      nImg.data[p + 2] = Math.round((nz * 0.5 + 0.5) * 255);
      nImg.data[p + 3] = 255;
    }
  }
  nctx.putImageData(nImg, 0, 0);

  const map = new THREE.CanvasTexture(diffC);
  const normalMap = new THREE.CanvasTexture(normC);
  const roughnessMap = new THREE.CanvasTexture(roughC);
  for (const t of [map, normalMap, roughnessMap]) {
    t.wrapS = THREE.RepeatWrapping;
    t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(1, 9);
    t.anisotropy = 8;
  }
  map.colorSpace = THREE.SRGBColorSpace;
  return { map, normalMap, roughnessMap };
}

export function createSoldierWeaponMesh(weapon: WeaponId): THREE.Group {
  const g = new THREE.Group();
  const metalDark = new THREE.MeshStandardMaterial({ color: 0x1b222c, metalness: 0.82, roughness: 0.28 });
  const metalLight = new THREE.MeshStandardMaterial({ color: 0x525f70, metalness: 0.86, roughness: 0.22 });

  if (weapon === 'pistol') {
    const slide = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.1, 0.34), metalDark);
    slide.position.set(0, 0.04, -0.14);
    g.add(slide);
    const grip = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.13, 0.09), metalLight);
    grip.position.set(0, -0.05, -0.04);
    grip.rotation.x = 0.25;
    g.add(grip);
  } else if (weapon === 'smg') {
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.13, 0.44), metalDark);
    body.position.set(0, 0.03, -0.16);
    g.add(body);
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 0.28, 8), metalLight);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, 0.05, -0.44);
    g.add(barrel);
    const mag = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.16, 0.065), metalLight);
    mag.position.set(0, -0.08, -0.18);
    g.add(mag);
  } else if (weapon === 'shotgun') {
    const stockMat = new THREE.MeshStandardMaterial({ color: 0x5a3a22, roughness: 0.65 });
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.13, 0.5), metalDark);
    body.position.set(0, 0.03, -0.18);
    g.add(body);
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.038, 0.44, 8), metalLight);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, 0.06, -0.52);
    g.add(barrel);
    const pump = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.09, 0.18), stockMat);
    pump.position.set(0, -0.02, -0.34);
    g.add(pump);
  } else if (weapon === 'auto_shotgun') {
    const orangeMat = new THREE.MeshStandardMaterial({ color: 0x9a3412, metalness: 0.45, roughness: 0.42 });
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.16, 0.56), metalDark);
    body.position.set(0, 0.04, -0.2);
    g.add(body);
    const shroud = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.11, 0.34), orangeMat);
    shroud.position.set(0, 0.05, -0.48);
    g.add(shroud);
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.042, 0.4, 8), metalLight);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, 0.06, -0.58);
    g.add(barrel);
    const drum = new THREE.Mesh(new THREE.CylinderGeometry(0.115, 0.115, 0.09, 12), metalLight);
    drum.rotation.x = Math.PI / 2;
    drum.position.set(0, -0.1, -0.22);
    g.add(drum);
  } else if (weapon === 'saw_shotgun') {
    const woodMat = new THREE.MeshStandardMaterial({ color: 0x4a2915, roughness: 0.72 });
    const stock = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.12, 0.24), woodMat);
    stock.position.set(0, 0.01, -0.06);
    stock.rotation.x = 0.25;
    g.add(stock);
    for (const sx of [-0.042, 0.042]) {
      const b = new THREE.Mesh(new THREE.CylinderGeometry(0.038, 0.04, 0.42, 8), metalLight);
      b.rotation.x = Math.PI / 2;
      b.position.set(sx, 0.06, -0.34);
      g.add(b);
    }
    const clamp = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.09, 0.16), metalDark);
    clamp.position.set(0, 0.05, -0.26);
    g.add(clamp);
  } else if (weapon === 'flamethrower') {
    const tankMat = new THREE.MeshStandardMaterial({ color: 0xc2410c, metalness: 0.52, roughness: 0.35 });
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.14, 0.44), metalDark);
    body.position.set(0, 0.03, -0.16);
    g.add(body);
    const nozzle = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.045, 0.42, 10), metalLight);
    nozzle.rotation.x = Math.PI / 2;
    nozzle.position.set(0, 0.05, -0.48);
    g.add(nozzle);
    const tank = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.085, 0.32, 10), tankMat);
    tank.position.set(-0.13, -0.03, -0.18);
    g.add(tank);
    const pilot = new THREE.Mesh(
      new THREE.SphereGeometry(0.05, 8, 8),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(2.4, 1.35, 0.25) })
    );
    pilot.position.set(0, 0.05, -0.7);
    g.add(pilot);
  } else if (weapon === 'napalm') {
    const tankMat = new THREE.MeshStandardMaterial({ color: 0xb91c1c, metalness: 0.48, roughness: 0.3 });
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.16, 0.5), metalDark);
    body.position.set(0, 0.04, -0.18);
    g.add(body);
    const nozzle = new THREE.Mesh(new THREE.CylinderGeometry(0.098, 0.058, 0.52, 10), metalLight);
    nozzle.rotation.x = Math.PI / 2;
    nozzle.position.set(0, 0.05, -0.56);
    g.add(nozzle);
    for (const sx of [-0.14, 0.14]) {
      const tank = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, 0.38, 10), tankMat);
      tank.position.set(sx, -0.02, -0.18);
      g.add(tank);
    }
    const pilot = new THREE.Mesh(
      new THREE.SphereGeometry(0.07, 8, 8),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(2.8, 0.85, 0.15) })
    );
    pilot.position.set(0, 0.05, -0.84);
    g.add(pilot);
  } else if (weapon === 'laser') {
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.14, 0.58), metalDark);
    body.position.set(0, 0.03, -0.2);
    g.add(body);
    const glowMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.3, 1.9, 2.2) });
    const core = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.58, 10), glowMat);
    core.rotation.x = Math.PI / 2;
    core.position.set(0, 0.05, -0.4);
    g.add(core);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.068, 0.015, 6, 12), glowMat);
    ring.position.set(0, 0.05, -0.66);
    g.add(ring);
  } else if (weapon === 'sniper') {
    const oliveMat = new THREE.MeshStandardMaterial({ color: 0x1e3a38, metalness: 0.55, roughness: 0.38 });
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.14, 0.62), oliveMat);
    body.position.set(0, 0.03, -0.2);
    g.add(body);
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.032, 0.92, 8), metalLight);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, 0.055, -0.78);
    g.add(barrel);
    const brake = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.06, 0.12), metalDark);
    brake.position.set(0, 0.055, -1.24);
    g.add(brake);
    const scope = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.034, 0.36, 10), metalDark);
    scope.rotation.x = Math.PI / 2;
    scope.position.set(0, 0.15, -0.24);
    g.add(scope);
    const lens = new THREE.Mesh(
      new THREE.CircleGeometry(0.035, 8),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(0.3, 2.2, 2.4) })
    );
    lens.position.set(0, 0.15, -0.43);
    lens.rotation.y = Math.PI;
    g.add(lens);
  } else if (weapon === 'burst_sniper') {
    const dmrMat = new THREE.MeshStandardMaterial({ color: 0x134e4a, metalness: 0.58, roughness: 0.35 });
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.13, 0.56), dmrMat);
    body.position.set(0, 0.03, -0.2);
    g.add(body);
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.03, 0.68, 8), metalLight);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, 0.055, -0.66);
    g.add(barrel);
    const mag = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.17, 0.08), metalDark);
    mag.position.set(0, -0.09, -0.2);
    mag.rotation.x = 0.22;
    g.add(mag);
    const scope = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.032, 0.28, 8), metalDark);
    scope.rotation.x = Math.PI / 2;
    scope.position.set(0, 0.135, -0.22);
    g.add(scope);
  } else if (weapon === 'railgun') {
    const railGlow = new THREE.MeshBasicMaterial({
      color: new THREE.Color(0.4, 2.4, 3.0),
      toneMapped: false,
    });
    const chassis = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.16, 0.54), metalDark);
    chassis.position.set(0, 0.04, -0.18);
    g.add(chassis);
    for (const sy of [-0.048, 0.058]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.036, 0.92), metalLight);
      rail.position.set(0, 0.05 + sy, -0.78);
      g.add(rail);
    }
    const core = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.042, 0.86), railGlow);
    core.position.set(0, 0.055, -0.76);
    g.add(core);
    for (let k = 0; k < 3; k++) {
      const coil = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.14, 0.045), metalDark);
      coil.position.set(0, 0.055, -0.52 - k * 0.24);
      g.add(coil);
    }
  } else if (weapon === 'minigun') {
    const housing = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.12, 0.34, 10), metalDark);
    housing.rotation.x = Math.PI / 2;
    housing.position.set(0, 0.02, -0.14);
    g.add(housing);
    const barrels = new THREE.Group();
    barrels.name = 'spinner';
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const b = new THREE.Mesh(new THREE.CylinderGeometry(0.019, 0.019, 0.58, 6), metalLight);
      b.rotation.x = Math.PI / 2;
      b.position.set(Math.cos(a) * 0.062, Math.sin(a) * 0.062, -0.52);
      barrels.add(b);
    }
    barrels.position.y = 0.02;
    g.add(barrels);
    const drum = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.13, 10), metalDark);
    drum.rotation.z = Math.PI / 2;
    drum.position.set(-0.13, -0.06, -0.12);
    g.add(drum);
  } else if (weapon === 'grenade') {
    // MGL rotary 6-shot grenade launcher
    const oliveMat = new THREE.MeshStandardMaterial({ color: 0x3f4d2e, metalness: 0.48, roughness: 0.46 });
    const drum = new THREE.Mesh(new THREE.CylinderGeometry(0.135, 0.135, 0.2, 8), oliveMat);
    drum.rotation.x = Math.PI / 2;
    drum.position.set(0, 0.04, -0.2);
    g.add(drum);
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.068, 0.42, 10), metalDark);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, 0.07, -0.46);
    g.add(barrel);
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(0.068, 0.014, 6, 10),
      new THREE.MeshStandardMaterial({ color: 0xf59e0b, metalness: 0.6, roughness: 0.3 })
    );
    ring.position.set(0, 0.07, -0.66);
    g.add(ring);
  } else if (weapon === 'mortar') {
    // Heavy shoulder-carried angled mortar tube with brass collar & bipod nubs
    const tubeMat = new THREE.MeshStandardMaterial({ color: 0x4b4632, metalness: 0.56, roughness: 0.42 });
    const brassMat = new THREE.MeshStandardMaterial({ color: 0xd9a036, metalness: 0.78, roughness: 0.28 });
    const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.115, 0.13, 0.88, 12), tubeMat);
    tube.rotation.x = Math.PI / 2 - 0.58; // tilted sharply upward!
    tube.position.set(0.02, 0.26, -0.28);
    g.add(tube);
    const collar = new THREE.Mesh(new THREE.TorusGeometry(0.125, 0.022, 6, 12), brassMat);
    collar.rotation.x = -0.58;
    collar.position.set(0.02, 0.42, -0.52);
    g.add(collar);
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.18, 0.08, 10), metalDark);
    base.position.set(0.02, -0.02, -0.02);
    g.add(base);
  } else if (weapon === 'missile') {
    // Quad/twin guided missile pod launcher
    const podMat = new THREE.MeshStandardMaterial({ color: 0x443232, metalness: 0.55, roughness: 0.38 });
    const pod = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.24, 0.78), podMat);
    pod.position.set(0, 0.14, -0.22);
    g.add(pod);
    const tipMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.4, 0.35, 0.25) });
    for (const sx of [-0.068, 0.068]) {
      for (const sy of [0.09, 0.19]) {
        const tip = new THREE.Mesh(new THREE.ConeGeometry(0.048, 0.12, 8), tipMat);
        tip.rotation.x = -Math.PI / 2;
        tip.position.set(sx, sy, -0.64);
        g.add(tip);
      }
    }
    const optic = new THREE.Mesh(
      new THREE.BoxGeometry(0.08, 0.07, 0.16),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(0.3, 2.0, 2.2) })
    );
    optic.position.set(-0.14, 0.25, -0.45);
    g.add(optic);
  } else {
    // rocket
    const tubeMat = new THREE.MeshStandardMaterial({ color: 0x3b4436, metalness: 0.45, roughness: 0.4 });
    const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.1, 0.96, 10), tubeMat);
    tube.rotation.x = Math.PI / 2;
    tube.position.set(0, 0.14, -0.2);
    g.add(tube);
    const tip = new THREE.Mesh(
      new THREE.ConeGeometry(0.085, 0.2, 8),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(2.0, 0.65, 0.2) })
    );
    tip.rotation.x = -Math.PI / 2;
    tip.position.set(0, 0.14, -0.74);
    g.add(tip);
  }
  return g;
}

export function createRoadsideCarMesh(colorHex: number): THREE.Group {
  const g = new THREE.Group();
  const bodyMat = new THREE.MeshStandardMaterial({ color: colorHex, roughness: 0.42, metalness: 0.58 });
  const glassMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.1, metalness: 0.92 });
  const wheelMat = new THREE.MeshStandardMaterial({ color: 0x16181c, roughness: 0.88 });

  const base = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.68, 3.55), bodyMat);
  base.position.y = 0.56;
  base.castShadow = true;
  g.add(base);

  const cab = new THREE.Mesh(new THREE.BoxGeometry(1.52, 0.58, 1.85), bodyMat);
  cab.position.set(0, 1.15, -0.15);
  cab.castShadow = true;
  g.add(cab);

  const windows = new THREE.Mesh(new THREE.BoxGeometry(1.56, 0.4, 1.62), glassMat);
  windows.position.set(0, 1.15, -0.15);
  g.add(windows);

  const wGeo = new THREE.CylinderGeometry(0.32, 0.32, 0.22, 10);
  for (const wx of [-0.88, 0.88]) {
    for (const wz of [-1.05, 1.05]) {
      const w = new THREE.Mesh(wGeo, wheelMat);
      w.rotation.z = Math.PI / 2;
      w.position.set(wx, 0.32, wz);
      g.add(w);
    }
  }
  return g;
}

export function createRocketProjectileGeometry(): THREE.BufferGeometry {
  // Streamlined warhead pointing along -Z
  const nose = new THREE.ConeGeometry(0.32, 0.75, 8);
  nose.rotateX(-Math.PI / 2);
  nose.translate(0, 0, -0.78);

  const body = new THREE.CylinderGeometry(0.32, 0.3, 0.95, 8);
  body.rotateX(Math.PI / 2);
  body.translate(0, 0, 0.05);

  const finA = new THREE.BoxGeometry(1.15, 0.08, 0.38);
  finA.translate(0, 0, 0.45);

  const finB = new THREE.BoxGeometry(0.08, 1.15, 0.38);
  finB.translate(0, 0, 0.45);

  const nozzle = new THREE.CylinderGeometry(0.24, 0.36, 0.25, 8);
  nozzle.rotateX(Math.PI / 2);
  nozzle.translate(0, 0, 0.62);

  const merged = safeMerge([nose, body, finA, finB, nozzle]);
  nose.dispose();
  body.dispose();
  finA.dispose();
  finB.dispose();
  nozzle.dispose();
  return merged;
}

export function createGrenadeProjectileGeometry(): THREE.BufferGeometry {
  const core = new THREE.SphereGeometry(0.55, 8, 8);
  core.scale(0.92, 1.15, 0.92);
  const cap = new THREE.CylinderGeometry(0.26, 0.32, 0.32, 8);
  cap.translate(0, 0.52, 0);
  const band = new THREE.TorusGeometry(0.52, 0.09, 6, 10);
  band.rotateX(Math.PI / 2);
  const merged = safeMerge([core, cap, band]);
  core.dispose();
  cap.dispose();
  band.dispose();
  return merged;
}

export function createMortarProjectileGeometry(): THREE.BufferGeometry {
  // Teardrop heavy mortar shell pointing along -Z
  const nose = new THREE.SphereGeometry(0.42, 10, 8);
  nose.scale(1, 1, 1.65);
  nose.translate(0, 0, -0.35);

  const tail = new THREE.CylinderGeometry(0.32, 0.16, 0.65, 8);
  tail.rotateX(Math.PI / 2);
  tail.translate(0, 0, 0.32);

  const finA = new THREE.BoxGeometry(0.95, 0.08, 0.34);
  finA.translate(0, 0, 0.55);

  const finB = new THREE.BoxGeometry(0.08, 0.95, 0.34);
  finB.translate(0, 0, 0.55);

  const merged = safeMerge([nose, tail, finA, finB]);
  nose.dispose();
  tail.dispose();
  finA.dispose();
  finB.dispose();
  return merged;
}

export function createRiotShieldMesh(): THREE.Group {
  const g = new THREE.Group();
  const plateMat = new THREE.MeshStandardMaterial({
    color: 0x2a3748,
    metalness: 0.85,
    roughness: 0.28,
  });
  applyStylizedRimShader(plateMat, 0x38bdf8, 0.45, 2.4);

  const trimMat = new THREE.MeshStandardMaterial({
    color: 0x526174,
    metalness: 0.9,
    roughness: 0.22,
  });

  const visorMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(0.25, 1.6, 2.1),
  });

  const plate = new THREE.Mesh(new THREE.BoxGeometry(1.02, 1.48, 0.1), plateMat);
  g.add(plate);

  for (const sy of [-0.66, 0.66]) {
    const rim = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.14, 0.16), trimMat);
    rim.position.y = sy;
    g.add(rim);
  }

  const visor = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.16, 0.13), visorMat);
  visor.position.y = 0.34;
  g.add(visor);

  return g;
}

export function createBomberPackMesh(): THREE.Group {
  const g = new THREE.Group();
  const coreMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(2.8, 0.85, 0.18),
    toneMapped: false,
  });
  const cageMat = new THREE.MeshStandardMaterial({
    color: 0x22262c,
    metalness: 0.82,
    roughness: 0.35,
  });

  const core = new THREE.Mesh(new THREE.OctahedronGeometry(0.32, 1), coreMat);
  core.name = 'bomberCore';
  g.add(core);

  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.34, 0.055, 6, 12), cageMat);
  g.add(ring);

  return g;
}

export function applyMetallicRim(mat: THREE.MeshStandardMaterial, color: number, s = 0.25): void {
  applyStylizedRimShader(mat, color, s, 2.8);
}
