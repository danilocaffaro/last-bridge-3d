import * as THREE from 'three';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';
import type { GameAssets } from './assets';
import { tintAndRimScene } from './assets';
import {
  MAX_BULLETS,
  MAX_DECALS,
  MAX_PARTICLES,
  MAX_SHELLS,
  MAX_SHOCKWAVES,
  MAX_VISIBLE_SOLDIERS,
  MAX_ZOMBIES,
  UNIT_CLASSES,
} from './config';
import {
  createBomberPackMesh,
  createDecalTexture,
  createGrenadeProjectileGeometry,
  createMortarProjectileGeometry,
  createRiotShieldMesh,
  createRocketProjectileGeometry,
  createShadowTexture,
  createSoldierWeaponMesh,
} from './models';
import {
  createBossWarningMaterial,
  createGateEnergyMaterial,
  type BossWarningMaterial,
  type GateEnergyMaterial,
} from './shaders';
import { BarrelLabelCanvas, GateLabelCanvas } from './textures';
import type {
  BarrelRewardKind,
  BulletStyle,
  GateKind,
  SquadRoster,
  UnitClass,
  WeaponId,
  ZombieVariant,
} from './types';

const _dummy = new THREE.Object3D();
const _color = new THREE.Color();
const _cA = new THREE.Color();
const _cB = new THREE.Color();
const _tmpVec = new THREE.Vector3();
const _tmpTarget = new THREE.Vector3();

/* ==================== MULTI-CLASS TACTICAL SQUAD + GLB WEAPONS + LASER SIGHTS + CASUALTIES ==================== */
interface RealisticSoldierSlot {
  group: THREE.Group;
  modelPivot: THREE.Group;
  mixer: THREE.AnimationMixer;
  idleAction?: THREE.AnimationAction;
  walkAction?: THREE.AnimationAction;
  visorMats: THREE.MeshStandardMaterial[];
  bodyMats: THREE.MeshStandardMaterial[];
  weaponMount: THREE.Group;
  weaponObj: THREE.Group;
  muzzleFlash: THREE.Mesh;
  laserSight: THREE.Mesh;
  unitClass: UnitClass;
  activeWeapon: WeaponId;
  localX: number;
  localZ: number;
  targetX: number;
  targetZ: number;
  recoil: number;
  flashTimer: number;
  spawnPop: number;
  hitFlash: number;
  isMoving: boolean;
  isCommander: boolean;
}

interface CasualtyGhost {
  group: THREE.Group;
  mats: THREE.MeshStandardMaterial[];
  timer: number;
  maxTimer: number;
  x: number;
  z: number;
  vx: number;
  vz: number;
}

export class SquadVisuals {
  public readonly root = new THREE.Group();
  private readonly assets: GameAssets;
  private readonly soldiers: RealisticSoldierSlot[] = [];
  private readonly casualties: CasualtyGhost[] = [];
  private readonly tankRoot: THREE.Group;
  private readonly tankPivot: THREE.Group;
  private readonly tankMixer?: THREE.AnimationMixer;
  private readonly tankFlash: THREE.Mesh;
  private readonly muzzleLight: THREE.PointLight;
  private muzzleLightTimer = 0;
  private tankRecoil = 0;
  private tankFlashTimer = 0;
  private visibleCount = 0;
  private activeTank = false;
  private currentWeapon: WeaponId = 'pistol';
  private lastRosterKey = '';

  constructor(scene: THREE.Scene, assets: GameAssets) {
    this.assets = assets;
    const shadowTex = createShadowTexture();
    const shadowMat = new THREE.MeshBasicMaterial({
      map: shadowTex,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
    });
    const flashMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(2.9, 2.1, 0.9),
      transparent: true,
      opacity: 0.96,
      depthWrite: false,
    });
    const flashGeo = new THREE.OctahedronGeometry(0.18, 0);
    const shadowGeo = new THREE.PlaneGeometry(1.35, 1.35);

    const laserGeo = new THREE.CylinderGeometry(0.018, 0.018, 1.0, 4);
    laserGeo.rotateX(Math.PI / 2);
    laserGeo.translate(0, 0, -0.5);

    const idleClip =
      assets.soldier.animations.find((a) => a.name.toLowerCase() === 'idle') ||
      assets.soldier.animations[0];
    const walkClip =
      assets.soldier.animations.find((a) => a.name.toLowerCase() === 'run') ||
      assets.soldier.animations.find((a) => a.name.toLowerCase() === 'walk') ||
      idleClip;

    for (let i = 0; i < MAX_VISIBLE_SOLDIERS; i++) {
      const isCommander = i === 0;
      const group = new THREE.Group();

      const shadow = new THREE.Mesh(shadowGeo, shadowMat);
      shadow.rotation.x = -Math.PI / 2;
      shadow.position.y = 0.03;
      group.add(shadow);

      const clone = SkeletonUtils.clone(assets.soldier.scene) as THREE.Group;
      const visorMats: THREE.MeshStandardMaterial[] = [];
      const bodyMats: THREE.MeshStandardMaterial[] = [];

      tintAndRimScene(
        clone,
        isCommander ? 0xffcf70 : 0x8ec5ff,
        isCommander ? 0.34 : 0.24,
        (name, mat) => {
          const n = name.toLowerCase();
          if (n.includes('visor')) {
            mat.emissive.setHex(isCommander ? 0xf59e0b : 0x0ea5e9);
            mat.emissiveIntensity = 1.2;
            mat.metalness = 0.92;
            mat.roughness = 0.12;
            visorMats.push(mat);
          } else {
            mat.metalness = 0.42;
            mat.roughness = 0.44;
            bodyMats.push(mat);
          }
        }
      );

      const modelPivot = new THREE.Group();
      modelPivot.add(clone);
      group.add(modelPivot);

      const mixer = new THREE.AnimationMixer(clone);
      const idleAction = idleClip ? mixer.clipAction(idleClip) : undefined;
      const walkAction = walkClip ? mixer.clipAction(walkClip) : undefined;
      if (idleAction) {
        idleAction.time = Math.random() * 1.5;
        idleAction.play();
      }
      if (walkAction) walkAction.time = Math.random() * 0.8;

      const weaponMount = new THREE.Group();
      weaponMount.position.set(0.28, 1.15, -0.32);
      group.add(weaponMount);

      const weaponObj = this.buildWeaponVisual('soldier', this.currentWeapon);
      weaponMount.add(weaponObj);

      const muzzleFlash = new THREE.Mesh(flashGeo, flashMat);
      muzzleFlash.position.set(0, 0.05, -0.82);
      muzzleFlash.scale.set(0.85, 0.85, 1.55);
      muzzleFlash.visible = false;
      weaponMount.add(muzzleFlash);

      const laserMat = new THREE.MeshBasicMaterial({
        color: new THREE.Color(0.25, 2.2, 2.4),
        transparent: true,
        opacity: 0.42,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const laserSight = new THREE.Mesh(laserGeo, laserMat);
      laserSight.position.set(0.02, 0.08, -0.58);
      laserSight.visible = false;
      weaponMount.add(laserSight);

      group.visible = false;
      this.root.add(group);

      this.soldiers.push({
        group,
        modelPivot,
        mixer,
        idleAction,
        walkAction,
        visorMats,
        bodyMats,
        weaponMount,
        weaponObj,
        muzzleFlash,
        laserSight,
        unitClass: 'soldier',
        activeWeapon: this.currentWeapon,
        localX: 0,
        localZ: 0,
        targetX: 0,
        targetZ: 0,
        recoil: 0,
        flashTimer: 0,
        spawnPop: 0,
        hitFlash: 0,
        isMoving: false,
        isCommander,
      });
    }

    // Casualty topple-back pool (world-space so fallen soldiers stay where they died!)
    for (let i = 0; i < 6; i++) {
      const g = new THREE.Group();
      const clone = SkeletonUtils.clone(assets.soldier.scene) as THREE.Group;
      const mats: THREE.MeshStandardMaterial[] = [];
      tintAndRimScene(clone, 0xff2e4c, 0.55, (_name, mat) => {
        mat.emissive.setHex(0xdc2626);
        mat.emissiveIntensity = 0.85;
        mats.push(mat);
      });
      g.add(clone);
      g.visible = false;
      scene.add(g);
      this.casualties.push({ group: g, mats, timer: 0, maxTimer: 0.65, x: 0, z: 0, vx: 0, vz: 0 });
    }

    // Olive-drab M1 Abrams Tank
    this.tankRoot = new THREE.Group();
    const tankShadow = new THREE.Mesh(
      new THREE.PlaneGeometry(3.5, 4.0),
      new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, opacity: 0.78, depthWrite: false })
    );
    tankShadow.rotation.x = -Math.PI / 2;
    tankShadow.position.y = 0.03;
    this.tankRoot.add(tankShadow);

    this.tankPivot = new THREE.Group();
    const tankClone = SkeletonUtils.clone(assets.tank.scene) as THREE.Group;
    tankClone.scale.setScalar(0.84);
    tankClone.rotation.y = -Math.PI / 2;
    tintAndRimScene(tankClone, 0xcad6c3, 0.2, (name, mat) => {
      const n = name.toLowerCase();
      if (n.includes('wheels')) {
        mat.color.setHex(0x1b1e1c);
        mat.roughness = 0.88;
        mat.metalness = 0.15;
      } else if (n.includes('main_light')) {
        mat.color.setHex(0x636e5c);
        mat.roughness = 0.56;
        mat.metalness = 0.42;
      } else if (n.includes('main_dark')) {
        mat.color.setHex(0x2c332a);
        mat.roughness = 0.58;
        mat.metalness = 0.48;
      } else if (n.includes('main_details')) {
        mat.color.setHex(0x9a8c58);
        mat.roughness = 0.45;
        mat.metalness = 0.55;
      } else if (n === 'main') {
        mat.color.setHex(0x4b5645);
        mat.roughness = 0.55;
        mat.metalness = 0.44;
      }
    });
    this.tankPivot.add(tankClone);
    this.tankRoot.add(this.tankPivot);

    if (assets.tank.animations.length > 0) {
      this.tankMixer = new THREE.AnimationMixer(tankClone);
      const fwd =
        assets.tank.animations.find((a) => a.name.toLowerCase().includes('forward')) ||
        assets.tank.animations[0];
      this.tankMixer.clipAction(fwd).play();
    }

    this.tankFlash = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.45, 0),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(2.9, 1.9, 0.6), transparent: true, opacity: 0.96 })
    );
    this.tankFlash.position.set(0, 1.48, -2.4);
    this.tankFlash.visible = false;
    this.tankPivot.add(this.tankFlash);

    this.tankRoot.position.set(0, 0, -2.35);
    this.tankRoot.visible = false;
    this.root.add(this.tankRoot);

    this.muzzleLight = new THREE.PointLight(0xffcf80, 0, 20, 1.5);
    this.muzzleLight.position.set(0, 1.6, -1.6);
    this.root.add(this.muzzleLight);

    scene.add(this.root);
  }

  private buildWeaponVisual(unitClass: UnitClass, weapon: WeaponId): THREE.Group {
    // Use real sculpted GLB weapons for unit classes & standard rifles; procedural detail for special VFX weapons
    if (unitClass === 'sniper') {
      if (weapon === 'railgun' || weapon === 'burst_sniper') {
        return createSoldierWeaponMesh(weapon);
      }
      const w = this.assets.gunSniper.scene.clone(true);
      this.tintGunMesh(w, 0x22d3ee, 0x1e2c2a);
      return w;
    }
    if (unitClass === 'heavy') {
      if (weapon === 'mortar' || weapon === 'missile' || weapon === 'grenade') {
        return createSoldierWeaponMesh(weapon);
      }
      const w = this.assets.gunHeavy.scene.clone(true);
      this.tintGunMesh(w, 0xfbbf24, 0x3b3524);
      return w;
    }
    if (unitClass === 'elite' && weapon !== 'flamethrower' && weapon !== 'napalm' && weapon !== 'auto_shotgun' && weapon !== 'saw_shotgun') {
      const w = this.assets.gunSmg.scene.clone(true);
      this.tintGunMesh(w, 0xf97316, 0x3a231c);
      return w;
    }
    if (weapon === 'pistol') {
      const w = this.assets.gunAr.scene.clone(true);
      this.tintGunMesh(w, 0x38bdf8, 0x253140);
      return w;
    }
    if (weapon === 'smg') {
      const w = this.assets.gunSmg.scene.clone(true);
      this.tintGunMesh(w, 0xfbbf24, 0x232b34);
      return w;
    }
    return createSoldierWeaponMesh(weapon);
  }

  private tintGunMesh(root: THREE.Object3D, accentHex: number, darkHex: number): void {
    root.traverse((child) => {
      if (!(child as THREE.Mesh).isMesh) return;
      const m = child as THREE.Mesh;
      const raw = Array.isArray(m.material) ? m.material[0] : m.material;
      const mat = (raw as THREE.MeshStandardMaterial).clone();
      const n = (mat.name || '').toLowerCase();
      if (n.includes('main')) {
        mat.color.setHex(accentHex).lerp(new THREE.Color(0x4a5568), 0.35);
        mat.metalness = 0.72;
        mat.roughness = 0.3;
      } else if (n.includes('black') || n.includes('grey')) {
        mat.color.setHex(darkHex);
        mat.metalness = 0.85;
        mat.roughness = 0.25;
      }
      m.material = mat;
    });
  }

  private applySlotClassVisual(slot: RealisticSoldierSlot, cls: UnitClass, weapon: WeaponId): void {
    const def = UNIT_CLASSES[cls];
    const changed = slot.unitClass !== cls || slot.activeWeapon !== weapon;
    slot.unitClass = cls;
    slot.activeWeapon = weapon;

    // Distinct body/visor colors & silhouette scale per class
    const targetScale =
      cls === 'heavy' ? 1.14 : cls === 'elite' ? 1.07 : cls === 'sniper' ? 0.98 : slot.isCommander ? 1.08 : 1.0;
    slot.modelPivot.scale.setScalar(targetScale);

    const tint = new THREE.Color(slot.isCommander && cls === 'soldier' ? 0x9b7a3c : def.armorTint);
    for (const mat of slot.bodyMats) {
      mat.color.copy(tint).lerp(new THREE.Color(0xffffff), 0.32);
    }
    const visorHex = slot.isCommander && cls === 'soldier' ? 0xfbbf24 : def.accentColor;
    for (const mat of slot.visorMats) {
      mat.emissive.setHex(visorHex);
      mat.emissiveIntensity = cls === 'sniper' ? 1.9 : 1.3;
    }

    if (changed) {
      slot.weaponMount.remove(slot.weaponObj);
      slot.weaponObj = this.buildWeaponVisual(cls, weapon);
      slot.weaponMount.add(slot.weaponObj);
      slot.muzzleFlash.position.z =
        cls === 'sniper' || weapon === 'sniper' || weapon === 'railgun'
          ? -1.24
          : weapon === 'burst_sniper'
          ? -1.04
          : cls === 'heavy' || weapon === 'rocket' || weapon === 'missile'
          ? -0.96
          : weapon === 'mortar'
          ? -0.68
          : -0.82;
      slot.muzzleFlash.position.y = weapon === 'mortar' ? 0.45 : 0.05;
    }

    const usesLaser =
      cls === 'sniper' ||
      (cls === 'soldier' && (weapon === 'sniper' || weapon === 'burst_sniper' || weapon === 'railgun'));
    slot.laserSight.visible = usesLaser && slot.group.visible;
    if (usesLaser) {
      const lm = slot.laserSight.material as THREE.MeshBasicMaterial;
      if (weapon === 'railgun') lm.color.setRGB(0.35, 2.4, 3.0);
      else if (weapon === 'burst_sniper') lm.color.setRGB(0.3, 2.2, 1.3);
      else lm.color.setRGB(0.25, 2.2, 2.4);
    }
  }

  public setWeapon(weapon: WeaponId): void {
    if (this.currentWeapon === weapon) return;
    this.currentWeapon = weapon;
    for (const s of this.soldiers) {
      this.applySlotClassVisual(s, s.unitClass, weapon);
    }
    this.muzzleLight.color.setHex(
      weapon === 'laser' || weapon === 'railgun'
        ? 0x38f8ff
        : weapon === 'burst_sniper'
        ? 0x34d399
        : weapon === 'flamethrower' || weapon === 'napalm'
        ? 0xff5a1f
        : weapon === 'mortar' || weapon === 'grenade'
        ? 0xffb703
        : weapon === 'missile'
        ? 0xff4b3e
        : 0xffcf80
    );
  }

  public setRosterState(
    x: number,
    z: number,
    roster: SquadRoster,
    hasTank: boolean,
    tilt: number
  ): void {
    this.root.position.set(x, 0, z);
    this.root.rotation.z = tilt;

    const total = roster.soldier + roster.elite + roster.sniper + roster.heavy;
    const key = `${roster.soldier}|${roster.elite}|${roster.sniper}|${roster.heavy}|${this.currentWeapon}`;
    if (key !== this.lastRosterKey) {
      this.lastRosterKey = key;

      // Guarantee at least 1 visible soldier per non-zero class (up to MAX_VISIBLE_SOLDIERS = 24)
      const classes: UnitClass[] = ['elite', 'soldier', 'sniper', 'heavy'];
      const visCounts: Record<UnitClass, number> = { elite: 0, soldier: 0, sniper: 0, heavy: 0 };

      if (total > 0) {
        if (total <= MAX_VISIBLE_SOLDIERS) {
          for (const c of classes) visCounts[c] = roster[c];
        } else {
          let reserved = 0;
          for (const c of classes) {
            if (roster[c] > 0) {
              visCounts[c] = 1;
              reserved++;
            }
          }
          const remaining = MAX_VISIBLE_SOLDIERS - reserved;
          let added = 0;
          for (const c of classes) {
            const share = Math.floor(((roster[c] - visCounts[c]) / Math.max(1, total - reserved)) * remaining);
            visCounts[c] += Math.max(0, share);
            added += Math.max(0, share);
          }
          while (reserved + added < MAX_VISIBLE_SOLDIERS) {
            visCounts.soldier++;
            added++;
          }
        }
      }

      // Build ordered list & assign tactical formation rows!
      // Front row (z ~ -1.05): Elites | Mid rows (z ~ -0.1..0.75): Soldados | Back/flank (z ~ 1.35..2.05): Snipers & Heavies
      const prevVis = this.visibleCount;
      let slotIdx = 0;

      const placeRow = (cls: UnitClass, count: number, rowZBase: number, maxPerRow: number, colSpacing: number) => {
        for (let k = 0; k < count && slotIdx < MAX_VISIBLE_SOLDIERS; k++) {
          const row = Math.floor(k / maxPerRow);
          const colIdx = k % maxPerRow;
          const itemsInThisRow = Math.min(maxPerRow, count - row * maxPerRow);
          const tx = (colIdx - (itemsInThisRow - 1) * 0.5) * colSpacing;
          const tz = rowZBase + row * 0.88;

          const s = this.soldiers[slotIdx];
          const wasHidden = !s.group.visible;
          s.group.visible = true;
          s.targetX = Math.max(-3.15, Math.min(3.15, tx));
          s.targetZ = tz;
          if (wasHidden) {
            s.localX = s.targetX;
            s.localZ = s.targetZ;
            s.group.position.set(s.localX, 0, s.localZ);
            if (slotIdx >= prevVis) s.spawnPop = 1.0;
          }
          this.applySlotClassVisual(s, cls, this.currentWeapon);
          slotIdx++;
        }
      };

      placeRow('elite', visCounts.elite, -1.05, 6, 0.92);
      placeRow('soldier', visCounts.soldier, 0.05, 6, 0.88);
      // Put snipers and heavies flanking/backline with clear laser sightlines!
      placeRow('sniper', visCounts.sniper, 1.38, 6, 1.08);
      placeRow('heavy', visCounts.heavy, 2.02, 5, 1.15);

      for (let i = slotIdx; i < MAX_VISIBLE_SOLDIERS; i++) {
        this.soldiers[i].group.visible = false;
        this.soldiers[i].laserSight.visible = false;
      }
      this.visibleCount = slotIdx;
    }

    if (hasTank !== this.activeTank) {
      this.activeTank = hasTank;
      this.tankRoot.visible = hasTank;
    }
  }

  public triggerCasualty(worldX: number, worldZ: number, count = 1): void {
    const spawns = Math.min(3, Math.max(1, count));
    for (let k = 0; k < spawns; k++) {
      const ghost = this.casualties.find((c) => c.timer <= 0);
      if (!ghost) break;
      ghost.timer = ghost.maxTimer;
      ghost.x = worldX + (Math.random() - 0.5) * 2.2;
      ghost.z = worldZ + (Math.random() - 0.5) * 1.4;
      ghost.vx = (Math.random() - 0.5) * 2.4;
      ghost.vz = 3.2 + Math.random() * 2.0;
      ghost.group.position.set(ghost.x, 0, ghost.z);
      ghost.group.rotation.set(0, 0, 0);
      ghost.group.scale.setScalar(1);
      ghost.group.visible = true;
    }
    for (let i = 0; i < Math.min(4, this.visibleCount); i++) {
      this.soldiers[i].hitFlash = 0.16;
    }
  }

  public triggerClassRecoil(unitClass: UnitClass, flashProb = 0.65): void {
    for (let i = 0; i < this.visibleCount; i++) {
      const s = this.soldiers[i];
      if (s.unitClass !== unitClass) continue;
      s.recoil = 1;
      if (Math.random() < flashProb) {
        s.flashTimer = 0.055;
        s.muzzleFlash.visible = true;
        s.muzzleFlash.rotation.z = Math.random() * Math.PI;
      }
    }
    this.muzzleLight.intensity = unitClass === 'heavy' ? 12 : unitClass === 'sniper' ? 8.5 : 9.5;
    this.muzzleLightTimer = 0.07;
  }

  public triggerTankRecoil(): void {
    this.tankRecoil = 1;
    this.tankFlashTimer = 0.095;
    this.tankFlash.visible = true;
    this.tankFlash.rotation.z = Math.random() * Math.PI;
    this.muzzleLight.intensity = 13;
    this.muzzleLightTimer = 0.085;
  }

  public getMuzzleWorldPositionsByClass(
    unitClass: UnitClass,
    squadX: number,
    squadZ: number,
    maxSamples: number
  ): Array<{ x: number; y: number; z: number; slotIdx: number }> {
    const matching: number[] = [];
    for (let i = 0; i < this.visibleCount; i++) {
      if (this.soldiers[i].unitClass === unitClass) matching.push(i);
    }
    if (matching.length === 0) return [];
    const vis = Math.min(matching.length, maxSamples);
    const out: Array<{ x: number; y: number; z: number; slotIdx: number }> = [];
    const stride = matching.length > maxSamples ? matching.length / maxSamples : 1;
    for (let i = 0; i < vis; i++) {
      const idx = matching[Math.min(matching.length - 1, Math.floor(i * stride))];
      const s = this.soldiers[idx];
      const muzzleZOff = unitClass === 'sniper' ? -1.4 : unitClass === 'heavy' ? -1.15 : -0.95;
      out.push({
        x: squadX + s.localX + 0.28,
        y: unitClass === 'sniper' ? 1.24 : 1.16,
        z: squadZ + s.localZ + muzzleZOff,
        slotIdx: idx,
      });
    }
    return out;
  }

  public updateSniperLasers(
    targetWorldPos: { x: number; y: number; z: number } | null
  ): void {
    const squadHasSniperWeapon =
      this.currentWeapon === 'sniper' ||
      this.currentWeapon === 'burst_sniper' ||
      this.currentWeapon === 'railgun';
    for (let i = 0; i < this.visibleCount; i++) {
      const s = this.soldiers[i];
      const usesLaser = s.unitClass === 'sniper' || (s.unitClass === 'soldier' && squadHasSniperWeapon);
      if (!usesLaser) {
        s.laserSight.visible = false;
        continue;
      }
      if (!targetWorldPos) {
        s.laserSight.visible = false;
        continue;
      }
      s.laserSight.visible = true;
      s.laserSight.getWorldPosition(_tmpVec);
      _tmpTarget.set(targetWorldPos.x, targetWorldPos.y, targetWorldPos.z);
      const dist = _tmpVec.distanceTo(_tmpTarget);
      s.laserSight.lookAt(_tmpTarget);
      // lookAt orients +Z toward target; laser geometry extends toward -Z, so rotate Y PI
      s.laserSight.rotateY(Math.PI);
      s.laserSight.scale.set(1, 1, Math.min(95, Math.max(1, dist)));
    }
  }

  public update(dt: number, strafeSpeed: number): void {
    const strafing = Math.abs(strafeSpeed) > 0.45;

    if (this.muzzleLightTimer > 0) {
      this.muzzleLightTimer -= dt;
      this.muzzleLight.intensity = Math.max(0, (this.muzzleLightTimer / 0.07) * 9.5);
    }

    for (let i = 0; i < this.visibleCount; i++) {
      const s = this.soldiers[i];

      // Smoothly glide soldiers into updated tactical slots when gaining/losing squad members
      s.localX += (s.targetX - s.localX) * Math.min(1, dt * 11);
      s.localZ += (s.targetZ - s.localZ) * Math.min(1, dt * 11);
      let popScale = 1.0;
      if (s.spawnPop > 0) {
        s.spawnPop = Math.max(0, s.spawnPop - dt * 4.5);
        popScale = 1 + Math.sin(s.spawnPop * Math.PI) * 0.34;
      }
      s.group.position.set(s.localX, 0, s.localZ);
      s.group.scale.setScalar(popScale);

      if (s.hitFlash > 0) {
        s.hitFlash = Math.max(0, s.hitFlash - dt);
        for (const m of s.bodyMats) {
          m.emissive.setHex(0xff2e4c);
          m.emissiveIntensity = s.hitFlash * 4.5;
        }
      } else {
        for (const m of s.bodyMats) m.emissiveIntensity = 0;
      }

      if (strafing !== s.isMoving) {
        s.isMoving = strafing;
        if (s.walkAction && s.idleAction) {
          if (strafing) {
            s.walkAction.reset().fadeIn(0.16).play();
            s.idleAction.fadeOut(0.16);
          } else {
            s.idleAction.reset().fadeIn(0.2).play();
            s.walkAction.fadeOut(0.2);
          }
        }
      }
      s.mixer.update(dt * (strafing ? 1.15 : 1.0));

      if (s.unitClass === 'soldier' && this.currentWeapon === 'minigun') {
        const spinner = s.weaponObj.getObjectByName('spinner');
        if (spinner) spinner.rotation.z += dt * 20;
      }

      if (s.recoil > 0) {
        s.recoil = Math.max(0, s.recoil - dt * (s.unitClass === 'sniper' ? 5.5 : 11));
        s.weaponMount.position.z = -0.32 + s.recoil * (s.unitClass === 'sniper' || s.unitClass === 'heavy' ? 0.24 : 0.14);
      }

      if (s.flashTimer > 0) {
        s.flashTimer -= dt;
        if (s.flashTimer <= 0) s.muzzleFlash.visible = false;
      }
    }

    // Update toppling casualty ghosts
    for (const c of this.casualties) {
      if (c.timer <= 0) continue;
      c.timer -= dt;
      if (c.timer <= 0) {
        c.group.visible = false;
        continue;
      }
      const p = 1 - c.timer / c.maxTimer;
      c.x += c.vx * dt;
      c.z += c.vz * dt;
      c.group.position.set(c.x, Math.max(0, Math.sin(p * Math.PI) * 0.4), c.z);
      c.group.rotation.x = p * Math.PI * 0.48; // topple backward onto deck
      if (p > 0.65) {
        c.group.scale.setScalar(Math.max(0.05, 1 - (p - 0.65) / 0.35));
      }
    }

    if (this.activeTank) {
      if (this.tankMixer) this.tankMixer.update(dt * 0.18);
      if (this.tankRecoil > 0) {
        this.tankRecoil = Math.max(0, this.tankRecoil - dt * 6);
        this.tankPivot.position.z = this.tankRecoil * 0.28;
      }
      if (this.tankFlashTimer > 0) {
        this.tankFlashTimer -= dt;
        if (this.tankFlashTimer <= 0) this.tankFlash.visible = false;
      }
    }
  }
}

/* ==================== SCULPTED RIGGED 3D VILLAIN POOL (RAIDER / BRUTE / DRONE GLBs) ==================== */
export interface ZombieEntity {
  state: 0 | 1 | 2;
  dieTimer: number;
  x: number;
  y: number;
  z: number;
  hp: number;
  maxHp: number;
  shieldHp: number;
  speed: number;
  scale: number;
  variant: ZombieVariant;
  hitFlash: number;
  knockbackZ: number;
  phase: number;
  baseColor: number;
  radius: number;
}

interface EnemySlotVisual {
  archetype: 'raider' | 'drone' | 'brute';
  group: THREE.Group;
  modelPivot: THREE.Group;
  shadow: THREE.Mesh;
  mixer: THREE.AnimationMixer;
  moveAction?: THREE.AnimationAction;
  deathAction?: THREE.AnimationAction;
  mats: THREE.MeshStandardMaterial[];
  shieldObj?: THREE.Group;
  bomberObj?: THREE.Group;
  hpBarGroup: THREE.Group;
  hpBarFill: THREE.Mesh;
}

const RAIDER_SLOTS = 28;
const DRONE_SLOTS = 8;

export class ZombiePool {
  public readonly items: ZombieEntity[] = [];
  private readonly slots: EnemySlotVisual[] = [];
  private animTime = 0;

  constructor(scene: THREE.Scene, assets: GameAssets) {
    const shadowTex = createShadowTexture();
    const shadowMat = new THREE.MeshBasicMaterial({
      map: shadowTex,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
    });
    const shadowGeo = new THREE.PlaneGeometry(1.5, 1.5);
    const hpBgGeo = new THREE.PlaneGeometry(1.2, 0.14);
    const hpBgMat = new THREE.MeshBasicMaterial({ color: 0x0f172a, side: THREE.DoubleSide });
    const hpFillGeo = new THREE.PlaneGeometry(1.12, 0.085);
    hpFillGeo.translate(0.56, 0, 0);

    for (let i = 0; i < MAX_ZOMBIES; i++) {
      const archetype: 'raider' | 'drone' | 'brute' =
        i < RAIDER_SLOTS ? 'raider' : i < RAIDER_SLOTS + DRONE_SLOTS ? 'drone' : 'brute';

      const group = new THREE.Group();
      const shadow = new THREE.Mesh(shadowGeo, shadowMat);
      shadow.rotation.x = -Math.PI / 2;
      shadow.position.y = 0.03;
      group.add(shadow);

      const src =
        archetype === 'raider'
          ? assets.enemyRaider
          : archetype === 'drone'
          ? assets.enemyDrone
          : assets.enemyBrute;

      const clone = SkeletonUtils.clone(src.scene) as THREE.Group;
      const mats: THREE.MeshStandardMaterial[] = [];
      const rimHex = archetype === 'drone' ? 0xff4d6d : archetype === 'brute' ? 0xff8a3d : 0xd6b08c;
      tintAndRimScene(clone, rimHex, archetype === 'brute' ? 0.34 : 0.24, (name, mat) => {
        const n = name.toLowerCase();
        if (n.includes('eye')) {
          mat.emissive.setHex(0xff2a1f);
          mat.emissiveIntensity = 2.0;
        } else {
          mat.metalness = archetype === 'raider' ? 0.52 : 0.7;
          mat.roughness = archetype === 'raider' ? 0.48 : 0.34;
        }
        mats.push(mat);
      });

      const modelPivot = new THREE.Group();
      // Quaternius cyberpunk enemies face +Z toward player natively!
      modelPivot.add(clone);
      group.add(modelPivot);

      let shieldObj: THREE.Group | undefined;
      let bomberObj: THREE.Group | undefined;
      if (archetype === 'raider') {
        shieldObj = createRiotShieldMesh();
        shieldObj.position.set(0, 0.92, 0.62);
        shieldObj.visible = false;
        group.add(shieldObj);

        bomberObj = createBomberPackMesh();
        bomberObj.position.set(0, 1.05, 0.48);
        bomberObj.visible = false;
        group.add(bomberObj);
      }

      // Floating mini 3D HP bar for elites/drones/brutes/shields/bombers
      const hpBarGroup = new THREE.Group();
      const bg = new THREE.Mesh(hpBgGeo, hpBgMat);
      hpBarGroup.add(bg);
      const hpBarFill = new THREE.Mesh(
        hpFillGeo,
        new THREE.MeshBasicMaterial({ color: 0xff4b63, side: THREE.DoubleSide })
      );
      hpBarFill.position.set(-0.56, 0, 0.01);
      hpBarGroup.add(hpBarFill);
      hpBarGroup.position.y = archetype === 'brute' ? 3.55 : archetype === 'drone' ? 1.05 : 2.35;
      hpBarGroup.visible = false;
      group.add(hpBarGroup);

      const mixer = new THREE.AnimationMixer(clone);
      const clips = src.animations;
      const moveClip =
        clips.find((a) => a.name.toLowerCase().includes('run')) ||
        clips.find((a) => a.name.toLowerCase().includes('walk')) ||
        clips[0];
      const deathClip =
        clips.find((a) => a.name.toLowerCase().includes('death')) ||
        clips.find((a) => a.name.toLowerCase().includes('dead'));

      const moveAction = moveClip ? mixer.clipAction(moveClip) : undefined;
      const deathAction = deathClip ? mixer.clipAction(deathClip) : undefined;
      if (moveAction) {
        moveAction.time = Math.random() * 1.2;
        moveAction.play();
      }
      if (deathAction) {
        deathAction.setLoop(THREE.LoopOnce, 1);
        deathAction.clampWhenFinished = true;
      }

      group.visible = false;
      scene.add(group);

      this.slots.push({
        archetype,
        group,
        modelPivot,
        shadow,
        mixer,
        moveAction,
        deathAction,
        mats,
        shieldObj,
        bomberObj,
        hpBarGroup,
        hpBarFill,
      });

      this.items.push({
        state: 0,
        dieTimer: 0,
        x: 0,
        y: 0,
        z: 0,
        hp: 0,
        maxHp: 1,
        shieldHp: 0,
        speed: 8.5,
        scale: 1,
        variant: 'standard',
        hitFlash: 0,
        knockbackZ: 0,
        phase: Math.random() * Math.PI * 2,
        baseColor: 0x4b5563,
        radius: 0.56,
      });
    }
  }

  private applyVariantAppearance(slotIdx: number, variant: ZombieVariant): void {
    const sv = this.slots[slotIdx];
    const tint =
      variant === 'brute'
        ? 0x4a3832
        : variant === 'drone'
        ? 0x3b4252
        : variant === 'shield'
        ? 0x334155
        : variant === 'bomber'
        ? 0x6b2c1d
        : variant === 'runner'
        ? 0x4f4638
        : 0x4b544c;

    const accent =
      variant === 'brute'
        ? 0xf97316
        : variant === 'drone'
        ? 0xf43f5e
        : variant === 'shield'
        ? 0x38bdf8
        : variant === 'bomber'
        ? 0xff7b24
        : variant === 'runner'
        ? 0xeab308
        : 0x94a3b8;

    for (const mat of sv.mats) {
      const n = (mat.name || '').toLowerCase();
      if (n.includes('eye')) {
        mat.emissive.setHex(accent);
        mat.emissiveIntensity = 2.2;
      } else if (n.includes('main2') || n.includes('edge')) {
        mat.color.setHex(accent).lerp(new THREE.Color(0x334155), 0.48);
      } else if (n.includes('dark')) {
        mat.color.setHex(0x1f242c);
      } else {
        mat.color.setHex(tint).lerp(new THREE.Color(0x6b7280), 0.25);
      }
      mat.emissiveIntensity = n.includes('eye') ? 2.2 : 0;
    }

    if (sv.shieldObj) sv.shieldObj.visible = variant === 'shield';
    if (sv.bomberObj) sv.bomberObj.visible = variant === 'bomber';
  }

  public spawn(x: number, z: number, hp: number, speed: number, variant: ZombieVariant): boolean {
    const start = variant === 'drone' ? RAIDER_SLOTS : variant === 'brute' ? RAIDER_SLOTS + DRONE_SLOTS : 0;
    const end =
      variant === 'drone'
        ? RAIDER_SLOTS + DRONE_SLOTS
        : variant === 'brute'
        ? MAX_ZOMBIES
        : RAIDER_SLOTS;

    for (let i = start; i < end; i++) {
      const zom = this.items[i];
      if (zom.state !== 0) continue;

      zom.state = 1;
      zom.dieTimer = 0;
      zom.x = x;
      zom.z = z;
      zom.hp = hp;
      zom.maxHp = hp;
      zom.shieldHp = variant === 'shield' ? hp * 1.25 : 0;
      zom.speed = speed;
      zom.variant = variant;
      zom.hitFlash = 0;
      zom.knockbackZ = 0;
      zom.phase = Math.random() * Math.PI * 2;

      if (variant === 'brute') {
        zom.scale = 1.38;
        zom.y = 0;
        zom.baseColor = 0xf97316;
        zom.radius = 1.05;
      } else if (variant === 'drone') {
        zom.scale = 1.05;
        zom.y = 2.05;
        zom.baseColor = 0xf43f5e;
        zom.radius = 0.72;
      } else if (variant === 'shield') {
        zom.scale = 1.08;
        zom.y = 0;
        zom.baseColor = 0x38bdf8;
        zom.radius = 0.68;
      } else if (variant === 'bomber') {
        zom.scale = 1.02;
        zom.y = 0;
        zom.baseColor = 0xff7b24;
        zom.radius = 0.6;
      } else if (variant === 'runner') {
        zom.scale = 0.94;
        zom.y = 0;
        zom.baseColor = 0xeab308;
        zom.radius = 0.54;
      } else {
        zom.scale = 1.02;
        zom.y = 0;
        zom.baseColor = 0x94a3b8;
        zom.radius = 0.58;
      }

      const sv = this.slots[i];
      sv.group.visible = true;
      sv.group.position.set(zom.x, zom.y, zom.z);
      sv.group.scale.setScalar(zom.scale);
      sv.shadow.position.y = zom.y > 0 ? -zom.y + 0.04 : 0.03;
      sv.shadow.scale.setScalar(variant === 'brute' ? 1.65 : variant === 'drone' ? 0.95 : 1.05);
      sv.hpBarGroup.visible = false;

      if (sv.deathAction) sv.deathAction.stop();
      if (sv.moveAction) {
        sv.moveAction.reset().play();
      }
      this.applyVariantAppearance(i, variant);
      return true;
    }
    return false;
  }

  public startDying(i: number): void {
    const z = this.items[i];
    if (z.state !== 1) return;
    z.state = 2;
    z.dieTimer = 0.68;
    z.hitFlash = 0.09;
    const sv = this.slots[i];
    sv.hpBarGroup.visible = false;
    if (sv.shieldObj) sv.shieldObj.visible = false;
    if (sv.bomberObj) sv.bomberObj.visible = false;
    if (sv.moveAction) sv.moveAction.stop();
    if (sv.deathAction) {
      sv.deathAction.reset().play();
    }
  }

  public deactivate(i: number): void {
    this.items[i].state = 0;
    this.slots[i].group.visible = false;
  }

  public clear(): void {
    for (let i = 0; i < MAX_ZOMBIES; i++) {
      this.items[i].state = 0;
      this.slots[i].group.visible = false;
    }
  }

  public updateVisuals(dt: number): void {
    this.animTime += dt * 7.2;
    for (let i = 0; i < MAX_ZOMBIES; i++) {
      const z = this.items[i];
      if (z.state === 0) continue;
      const sv = this.slots[i];

      if (z.hitFlash > 0) {
        z.hitFlash = Math.max(0, z.hitFlash - dt);
        for (const m of sv.mats) {
          m.emissive.setHex(0xffffff);
          m.emissiveIntensity = 0.85;
        }
      } else {
        for (const m of sv.mats) {
          const n = (m.name || '').toLowerCase();
          if (!n.includes('eye')) m.emissiveIntensity = 0;
          else {
            m.emissive.setHex(z.baseColor);
            m.emissiveIntensity = 2.2;
          }
        }
      }

      if (z.knockbackZ > 0) z.knockbackZ = Math.max(0, z.knockbackZ - dt * 5.2);

      let s = z.scale;
      let yPos = z.y;
      if (z.state === 1 && z.variant === 'drone') {
        yPos = 2.05 + Math.sin(this.animTime * 0.9 + z.phase) * 0.24;
        sv.modelPivot.rotation.x = 0.14;
      } else {
        sv.modelPivot.rotation.x = z.state === 1 ? -z.knockbackZ * 0.35 : 0;
      }

      if (z.state === 2) {
        z.dieTimer -= dt;
        z.z -= 2.2 * dt;
        if (z.dieTimer <= 0) {
          this.deactivate(i);
          continue;
        }
        const p = 1 - z.dieTimer / 0.68;
        if (!sv.deathAction) {
          sv.modelPivot.rotation.x = -p * Math.PI * 0.48;
        }
        if (p > 0.7) s *= Math.max(0.05, 1 - (p - 0.7) / 0.3);
      }

      sv.group.position.set(z.x, yPos, z.z);
      sv.group.scale.setScalar(s);
      if (z.variant === 'drone') {
        sv.shadow.position.y = -yPos + 0.04;
      }

      // Update floating shield / bomber accessories
      if (sv.shieldObj && z.state === 1 && z.variant === 'shield') {
        sv.shieldObj.visible = z.shieldHp > 0;
      }
      if (sv.bomberObj && z.state === 1 && z.variant === 'bomber') {
        const core = sv.bomberObj.getObjectByName('bomberCore');
        if (core) {
          const bp = 0.9 + Math.sin(this.animTime * 2.8 + z.phase) * 0.28;
          core.scale.setScalar(bp);
        }
      }

      // Show clean HP bar on tougher villains or damaged targets
      const showHp =
        z.state === 1 &&
        (z.variant === 'brute' || z.variant === 'drone' || z.variant === 'shield' || z.hp < z.maxHp * 0.99);
      sv.hpBarGroup.visible = showHp;
      if (showHp) {
        const ratio = Math.max(0.02, Math.min(1, z.hp / Math.max(1, z.maxHp)));
        sv.hpBarFill.scale.x = ratio;
        (sv.hpBarFill.material as THREE.MeshBasicMaterial).color.setHex(
          z.variant === 'brute' ? 0xf97316 : z.variant === 'drone' ? 0xf43f5e : ratio < 0.35 ? 0xfacc15 : 0x22c55e
        );
      }

      const animSpeed = z.state === 2 ? 1.35 : z.variant === 'runner' ? 1.45 : z.variant === 'brute' ? 0.85 : 1.08;
      sv.mixer.update(dt * animSpeed);
    }
  }
}

/* ==================== MULTI-STYLE REALISTIC BALLISTIC PROJECTILE POOL ==================== */
export interface BulletEntity {
  active: boolean;
  style: BulletStyle;
  x: number;
  y: number;
  z: number;
  prevZ: number;
  vx: number;
  vy: number;
  vz: number;
  gravity: number;
  homingTurnRate: number;
  knockback: number;
  markerIdx: number;
  damage: number;
  color: number;
  scaleX: number;
  scaleY: number;
  scaleZ: number;
  pierceLeft: number;
  aoeRadius: number;
  ignoresShield: boolean;
  isCrit: boolean;
  hitIds: Set<number>;
  life: number;
  maxLife: number;
  smokeTimer: number;
}

const MAX_IMPACT_MARKERS = 16;

export class ImpactMarkerPool {
  private readonly meshes: THREE.Mesh[] = [];
  private readonly activeFlags: boolean[] = [];
  private readonly radii: number[] = [];

  constructor(scene: THREE.Scene) {
    const ringGeo = new THREE.RingGeometry(0.72, 1.0, 28);
    ringGeo.rotateX(-Math.PI / 2);
    const fillGeo = new THREE.CircleGeometry(0.72, 24);
    fillGeo.rotateX(-Math.PI / 2);
    for (let i = 0; i < MAX_IMPACT_MARKERS; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: new THREE.Color(2.4, 0.9, 0.15),
        transparent: true,
        opacity: 0.78,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      const ring = new THREE.Mesh(ringGeo, mat);
      const fill = new THREE.Mesh(
        fillGeo,
        new THREE.MeshBasicMaterial({
          color: 0xff4b1f,
          transparent: true,
          opacity: 0.16,
          side: THREE.DoubleSide,
          depthWrite: false,
        })
      );
      fill.position.y = -0.01;
      ring.add(fill);
      ring.visible = false;
      scene.add(ring);
      this.meshes.push(ring);
      this.activeFlags.push(false);
      this.radii.push(4);
    }
  }

  public alloc(x: number, z: number, radius: number, colorHex: number): number {
    for (let i = 0; i < MAX_IMPACT_MARKERS; i++) {
      if (!this.activeFlags[i]) {
        this.activeFlags[i] = true;
        this.radii[i] = radius;
        const m = this.meshes[i];
        m.visible = true;
        m.position.set(x, 0.08, z);
        m.scale.set(radius, 1, radius);
        (m.material as THREE.MeshBasicMaterial).color.setHex(colorHex).multiplyScalar(1.8);
        return i;
      }
    }
    return -1;
  }

  public release(idx: number): void {
    if (idx < 0 || idx >= MAX_IMPACT_MARKERS) return;
    this.activeFlags[idx] = false;
    this.meshes[idx].visible = false;
  }

  public update(nowSec: number): void {
    for (let i = 0; i < MAX_IMPACT_MARKERS; i++) {
      if (!this.activeFlags[i]) continue;
      const pulse = 0.92 + Math.sin(nowSec * 18 + i) * 0.1;
      const r = this.radii[i] * pulse;
      this.meshes[i].scale.set(r, 1, r);
    }
  }

  public clear(): void {
    for (let i = 0; i < MAX_IMPACT_MARKERS; i++) {
      this.activeFlags[i] = false;
      this.meshes[i].visible = false;
    }
  }
}

export class BulletPool {
  public readonly items: BulletEntity[] = [];
  private readonly tracerMesh: THREE.InstancedMesh;
  private readonly beamMesh: THREE.InstancedMesh;
  private readonly flameMesh: THREE.InstancedMesh;
  private readonly rocketMesh: THREE.InstancedMesh;
  private readonly grenadeMesh: THREE.InstancedMesh;
  private readonly mortarMesh: THREE.InstancedMesh;

  constructor(scene: THREE.Scene) {
    // 1. High-velocity incandescent tracer streaks (Rifle / SMG / Shotguns / Minigun)
    const tracerGeo = new THREE.CapsuleGeometry(0.32, 0.9, 4, 6);
    tracerGeo.rotateX(Math.PI / 2);
    this.tracerMesh = new THREE.InstancedMesh(
      tracerGeo,
      new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false }),
      MAX_BULLETS
    );

    // 2. Piercing additive rail/plasma/sniper beams
    const beamGeo = new THREE.CylinderGeometry(0.36, 0.36, 1.0, 6);
    beamGeo.rotateX(Math.PI / 2);
    this.beamMesh = new THREE.InstancedMesh(
      beamGeo,
      new THREE.MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0.92,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
      }),
      MAX_BULLETS
    );

    // 3. Expanding volumetric flame puffs (Flamethrower / Napalm)
    const flameGeo = new THREE.IcosahedronGeometry(0.62, 1);
    this.flameMesh = new THREE.InstancedMesh(
      flameGeo,
      new THREE.MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0.8,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
      }),
      MAX_BULLETS
    );

    // 4. Sculpted warhead rockets & homing missiles with fins
    const rocketGeo = createRocketProjectileGeometry();
    this.rocketMesh = new THREE.InstancedMesh(
      rocketGeo,
      new THREE.MeshStandardMaterial({
        color: 0x3f4750,
        metalness: 0.72,
        roughness: 0.3,
        emissive: 0xff5a1f,
        emissiveIntensity: 0.9,
      }),
      MAX_BULLETS
    );

    // 5. Parabolic tumbling grenades (MGL)
    const grenadeGeo = createGrenadeProjectileGeometry();
    this.grenadeMesh = new THREE.InstancedMesh(
      grenadeGeo,
      new THREE.MeshStandardMaterial({
        color: 0x3f4d2e,
        metalness: 0.45,
        roughness: 0.5,
        emissive: 0xff8c1a,
        emissiveIntensity: 0.75,
      }),
      MAX_BULLETS
    );

    // 6. Heavy finned mortar shells (81mm)
    const mortarGeo = createMortarProjectileGeometry();
    this.mortarMesh = new THREE.InstancedMesh(
      mortarGeo,
      new THREE.MeshStandardMaterial({
        color: 0x4b4632,
        metalness: 0.68,
        roughness: 0.34,
        emissive: 0xffb703,
        emissiveIntensity: 0.85,
      }),
      MAX_BULLETS
    );

    const init = new THREE.Color(0xffe04a).multiplyScalar(1.3);
    for (const m of [
      this.tracerMesh,
      this.beamMesh,
      this.flameMesh,
      this.rocketMesh,
      this.grenadeMesh,
      this.mortarMesh,
    ]) {
      m.frustumCulled = false;
      m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      for (let i = 0; i < MAX_BULLETS; i++) {
        m.setColorAt(i, init);
      }
      scene.add(m);
    }

    for (let i = 0; i < MAX_BULLETS; i++) {
      this.items.push({
        active: false,
        style: 'tracer',
        x: 0,
        y: 1.1,
        z: 0,
        prevZ: 0,
        vx: 0,
        vy: 0,
        vz: -76,
        gravity: 0,
        homingTurnRate: 0,
        knockback: 0.36,
        markerIdx: -1,
        damage: 10,
        color: 0xffe48a,
        scaleX: 0.09,
        scaleY: 0.09,
        scaleZ: 1.35,
        pierceLeft: 0,
        aoeRadius: 0,
        ignoresShield: false,
        isCrit: false,
        hitIds: new Set<number>(),
        life: 0,
        maxLife: 1.0,
        smokeTimer: 0,
      });
    }
    this.clear();
  }

  public spawn(opts: {
    style: BulletStyle;
    x: number;
    y: number;
    z: number;
    vx: number;
    vy?: number;
    vz: number;
    gravity?: number;
    homingTurnRate?: number;
    knockback?: number;
    markerIdx?: number;
    damage: number;
    color: number;
    scale: [number, number, number];
    pierceLeft: number;
    aoeRadius: number;
    maxLife: number;
    ignoresShield: boolean;
    isCrit?: boolean;
  }): void {
    for (let i = 0; i < MAX_BULLETS; i++) {
      const b = this.items[i];
      if (!b.active) {
        b.active = true;
        b.style = opts.style;
        b.x = opts.x;
        b.y = opts.y;
        b.z = opts.z;
        b.prevZ = opts.z;
        b.vx = opts.vx;
        b.vy = opts.vy ?? 0;
        b.vz = opts.vz;
        b.gravity = opts.gravity ?? 0;
        b.homingTurnRate = opts.homingTurnRate ?? 0;
        b.knockback = opts.knockback ?? (opts.style === 'beam' || opts.style === 'rail' ? 0.6 : 0.36);
        b.markerIdx = opts.markerIdx ?? -1;
        b.damage = opts.damage;
        b.color = opts.color;
        b.scaleX = opts.scale[0];
        b.scaleY = opts.scale[1];
        b.scaleZ = opts.scale[2];
        b.pierceLeft = opts.pierceLeft;
        b.aoeRadius = opts.aoeRadius;
        b.ignoresShield = opts.ignoresShield;
        b.isCrit = Boolean(opts.isCrit);
        b.hitIds.clear();
        b.life = opts.maxLife;
        b.maxLife = opts.maxLife;
        b.smokeTimer = 0.02;
        return;
      }
    }
  }

  public deactivate(i: number): void {
    this.items[i].active = false;
  }

  public clear(): void {
    for (let i = 0; i < MAX_BULLETS; i++) {
      this.items[i].active = false;
      this.items[i].markerIdx = -1;
    }
    this.updateVisuals();
  }

  public updateVisuals(): void {
    let nTracer = 0;
    let nBeam = 0;
    let nFlame = 0;
    let nRocket = 0;
    let nGrenade = 0;
    let nMortar = 0;

    for (let i = 0; i < MAX_BULLETS; i++) {
      const b = this.items[i];
      if (!b.active) continue;
      const horiz = Math.hypot(b.vx, b.vz) || 0.001;
      const yaw = Math.atan2(b.vx, b.vz);
      const pitch = Math.atan2(b.vy, horiz);
      const lifeRatio = 1 - b.life / Math.max(0.01, b.maxLife);

      if (b.style === 'tracer') {
        _dummy.position.set(b.x, b.y, b.z);
        _dummy.rotation.order = 'YXZ';
        _dummy.rotation.set(pitch, yaw, 0);
        _dummy.scale.set(b.scaleX, b.scaleY, b.scaleZ);
        _dummy.updateMatrix();
        this.tracerMesh.setMatrixAt(nTracer, _dummy.matrix);
        _color.setHex(b.isCrit ? 0xfff3a1 : b.color).multiplyScalar(b.isCrit ? 2.1 : 1.55);
        this.tracerMesh.setColorAt(nTracer, _color);
        nTracer++;
      } else if (b.style === 'beam' || b.style === 'rail') {
        _dummy.position.set(b.x, b.y, b.z);
        _dummy.rotation.order = 'YXZ';
        _dummy.rotation.set(pitch, yaw, 0);
        const thickBase = b.style === 'rail' ? b.scaleX * 1.45 : b.scaleX;
        const thick = b.isCrit ? thickBase * 1.55 : thickBase;
        _dummy.scale.set(thick, thick, b.scaleZ);
        _dummy.updateMatrix();
        this.beamMesh.setMatrixAt(nBeam, _dummy.matrix);
        const beamHex = b.style === 'rail' ? (b.isCrit ? 0xffffff : 0x67e8f9) : (b.isCrit ? 0xa5f3fc : b.color);
        _color.setHex(beamHex).multiplyScalar(b.style === 'rail' ? 2.9 : b.isCrit ? 2.6 : 2.1);
        this.beamMesh.setColorAt(nBeam, _color);
        nBeam++;
      } else if (b.style === 'flame' || b.style === 'napalm') {
        const isNapalm = b.style === 'napalm';
        const grow = isNapalm ? 0.65 + lifeRatio * 2.25 : 0.55 + lifeRatio * 1.9;
        _dummy.position.set(b.x, b.y + lifeRatio * (isNapalm ? 0.48 : 0.35), b.z);
        _dummy.rotation.set(lifeRatio * 5, yaw + lifeRatio * 3, 0);
        _dummy.scale.set(b.scaleX * grow, b.scaleY * grow, b.scaleZ * grow);
        _dummy.updateMatrix();
        this.flameMesh.setMatrixAt(nFlame, _dummy.matrix);
        _cA.setHex(isNapalm ? 0xffd166 : 0xfff08a);
        _cB.setHex(isNapalm ? 0x991b1b : 0xdc2626);
        _color.copy(_cA).lerp(_cB, Math.min(1, lifeRatio * 1.35)).multiplyScalar(isNapalm ? 1.9 - lifeRatio * 0.75 : 1.6 - lifeRatio * 0.85);
        this.flameMesh.setColorAt(nFlame, _color);
        nFlame++;
      } else if (b.style === 'grenade') {
        _dummy.position.set(b.x, b.y, b.z);
        _dummy.rotation.order = 'YXZ';
        _dummy.rotation.set(lifeRatio * 18, yaw, lifeRatio * 11);
        _dummy.scale.set(b.scaleX, b.scaleY, b.scaleZ);
        _dummy.updateMatrix();
        this.grenadeMesh.setMatrixAt(nGrenade, _dummy.matrix);
        _color.setHex(0xf59e0b);
        this.grenadeMesh.setColorAt(nGrenade, _color);
        nGrenade++;
      } else if (b.style === 'mortar') {
        _dummy.position.set(b.x, b.y, b.z);
        _dummy.rotation.order = 'YXZ';
        // Geometry points along -Z, so yaw + Math.PI aligns +Z nose with velocity dir, then -pitch matches climbing/diving
        _dummy.rotation.set(-pitch, yaw + Math.PI, 0);
        _dummy.scale.set(b.scaleX, b.scaleY, b.scaleZ);
        _dummy.updateMatrix();
        this.mortarMesh.setMatrixAt(nMortar, _dummy.matrix);
        _color.setHex(0xffd166);
        this.mortarMesh.setColorAt(nMortar, _color);
        nMortar++;
      } else {
        // rocket or missile
        _dummy.position.set(b.x, b.y, b.z);
        _dummy.rotation.order = 'YXZ';
        _dummy.rotation.set(-pitch, yaw + Math.PI, b.style === 'missile' ? Math.sin(lifeRatio * 24) * 0.25 : 0);
        _dummy.scale.set(b.scaleX, b.scaleY, b.scaleZ);
        _dummy.updateMatrix();
        this.rocketMesh.setMatrixAt(nRocket, _dummy.matrix);
        _color.setHex(b.style === 'missile' ? 0xff9b85 : 0xffffff);
        this.rocketMesh.setColorAt(nRocket, _color);
        nRocket++;
      }
    }

    this.tracerMesh.count = nTracer;
    this.beamMesh.count = nBeam;
    this.flameMesh.count = nFlame;
    this.rocketMesh.count = nRocket;
    this.grenadeMesh.count = nGrenade;
    this.mortarMesh.count = nMortar;

    for (const m of [
      this.tracerMesh,
      this.beamMesh,
      this.flameMesh,
      this.rocketMesh,
      this.grenadeMesh,
      this.mortarMesh,
    ]) {
      m.instanceMatrix.needsUpdate = true;
      if (m.instanceColor) m.instanceColor.needsUpdate = true;
    }
  }
}

/* ==================== CINEMATIC FIREBALL & BILLOWING SMOKE CLOUDS ==================== */
interface PuffEntity {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  startScale: number;
  endScale: number;
  life: number;
  maxLife: number;
  colorStart: number;
  colorEnd: number;
}

export class ExplosionCloudPool {
  private readonly items: PuffEntity[] = [];
  private readonly mesh: THREE.InstancedMesh;

  constructor(scene: THREE.Scene) {
    const geo = new THREE.IcosahedronGeometry(1.0, 2);
    const mat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.78 });
    this.mesh = new THREE.InstancedMesh(geo, mat, 160);
    this.mesh.frustumCulled = false;
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    scene.add(this.mesh);

    const white = new THREE.Color(0xffffff);
    for (let i = 0; i < 160; i++) {
      this.mesh.setColorAt(i, white);
      this.items.push({
        active: false,
        x: 0,
        y: -100,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        startScale: 0.2,
        endScale: 1,
        life: 0,
        maxLife: 1,
        colorStart: 0xfff3a8,
        colorEnd: 0x1e242b,
      });
      this.hideSlot(i);
    }
    this.flush();
  }

  private hideSlot(i: number): void {
    _dummy.position.set(0, -100, 0);
    _dummy.scale.set(0.001, 0.001, 0.001);
    _dummy.updateMatrix();
    this.mesh.setMatrixAt(i, _dummy.matrix);
  }

  public burst(x: number, y: number, z: number, scale = 1.0): void {
    this.spawnOne(x, y, z, 0, 1.1, 0, 0.45 * scale, 1.4 * scale, 0.22, 0xffffff, 0xffb324);
    for (let k = 0; k < 5; k++) {
      const a = (k / 5) * Math.PI * 2 + Math.random() * 0.45;
      const spd = (1.4 + Math.random() * 2.0) * scale;
      this.spawnOne(
        x + Math.cos(a) * 0.3 * scale,
        y + Math.random() * 0.4 * scale,
        z + Math.sin(a) * 0.3 * scale,
        Math.cos(a) * spd,
        2.2 + Math.random() * 2.2,
        Math.sin(a) * spd,
        0.3 * scale,
        1.1 * scale,
        0.46 + Math.random() * 0.22,
        0xff6b1a,
        0x262b33
      );
    }
  }

  public smokeTrail(x: number, y: number, z: number, scale = 0.45): void {
    this.spawnOne(
      x + (Math.random() - 0.5) * 0.14,
      y + (Math.random() - 0.5) * 0.14,
      z + 0.35,
      (Math.random() - 0.5) * 0.4,
      0.55,
      1.2,
      0.18 * scale,
      0.72 * scale,
      0.34,
      0xffb36b,
      0x475569
    );
  }

  private spawnOne(
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    startScale: number,
    endScale: number,
    life: number,
    colorStart: number,
    colorEnd: number
  ): void {
    for (let i = 0; i < this.items.length; i++) {
      const p = this.items[i];
      if (!p.active) {
        p.active = true;
        p.x = x;
        p.y = y;
        p.z = z;
        p.vx = vx;
        p.vy = vy;
        p.vz = vz;
        p.startScale = startScale;
        p.endScale = endScale;
        p.life = life;
        p.maxLife = life;
        p.colorStart = colorStart;
        p.colorEnd = colorEnd;
        return;
      }
    }
  }

  public update(dt: number): void {
    for (let i = 0; i < this.items.length; i++) {
      const p = this.items[i];
      if (!p.active) continue;
      p.life -= dt;
      if (p.life <= 0) {
        p.active = false;
        this.hideSlot(i);
        continue;
      }
      const t = 1 - p.life / p.maxLife;
      p.x += p.vx * dt * (1 - t * 0.6);
      p.y += p.vy * dt * (1 - t * 0.5);
      p.z += p.vz * dt * (1 - t * 0.6);

      const s =
        t < 0.72
          ? THREE.MathUtils.lerp(p.startScale, p.endScale, t / 0.72)
          : p.endScale * Math.max(0.05, 1 - (t - 0.72) / 0.28);

      _dummy.position.set(p.x, p.y, p.z);
      _dummy.rotation.set(t * 2, t * 3, 0);
      _dummy.scale.set(s, s, s);
      _dummy.updateMatrix();
      this.mesh.setMatrixAt(i, _dummy.matrix);

      _cA.setHex(p.colorStart);
      _cB.setHex(p.colorEnd);
      _color.copy(_cA).lerp(_cB, Math.min(1, t * 1.15));
      this.mesh.setColorAt(i, _color);
    }
    this.flush();
  }

  public clear(): void {
    for (let i = 0; i < this.items.length; i++) {
      this.items[i].active = false;
      this.hideSlot(i);
    }
    this.flush();
  }

  private flush(): void {
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }
}

/* ==================== BRASS SHELL CASINGS POOL ==================== */
interface ShellEntity {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  rot: number;
  life: number;
}

export class ShellPool {
  private readonly items: ShellEntity[] = [];
  private readonly mesh: THREE.InstancedMesh;

  constructor(scene: THREE.Scene) {
    const geo = new THREE.CylinderGeometry(0.036, 0.036, 0.13, 5);
    const mat = new THREE.MeshStandardMaterial({ color: 0xe8b948, metalness: 0.9, roughness: 0.2 });
    this.mesh = new THREE.InstancedMesh(geo, mat, MAX_SHELLS);
    this.mesh.frustumCulled = false;
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    scene.add(this.mesh);

    for (let i = 0; i < MAX_SHELLS; i++) {
      this.items.push({ active: false, x: 0, y: -100, z: 0, vx: 0, vy: 0, vz: 0, rot: 0, life: 0 });
      this.hideSlot(i);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  private hideSlot(i: number): void {
    _dummy.position.set(0, -100, 0);
    _dummy.scale.set(0.001, 0.001, 0.001);
    _dummy.updateMatrix();
    this.mesh.setMatrixAt(i, _dummy.matrix);
  }

  public spawn(x: number, y: number, z: number): void {
    for (let i = 0; i < MAX_SHELLS; i++) {
      const s = this.items[i];
      if (!s.active) {
        s.active = true;
        s.x = x;
        s.y = y;
        s.z = z;
        s.vx = 1.8 + Math.random() * 2.2;
        s.vy = 2.6 + Math.random() * 1.8;
        s.vz = 0.8 + Math.random() * 1.6;
        s.rot = Math.random() * Math.PI;
        s.life = 0.72 + Math.random() * 0.25;
        return;
      }
    }
  }

  public update(dt: number): void {
    for (let i = 0; i < MAX_SHELLS; i++) {
      const s = this.items[i];
      if (!s.active) continue;
      s.life -= dt;
      if (s.life <= 0) {
        s.active = false;
        this.hideSlot(i);
        continue;
      }
      s.vy -= 14 * dt;
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.z += s.vz * dt;
      s.rot += dt * 16;
      if (s.y < 0.05) {
        s.y = 0.05;
        s.vy *= -0.4;
        s.vx *= 0.6;
        s.vz *= 0.6;
      }
      _dummy.position.set(s.x, s.y, s.z);
      _dummy.rotation.set(s.rot, s.rot * 0.6, Math.PI / 2);
      _dummy.scale.set(1, 1, 1);
      _dummy.updateMatrix();
      this.mesh.setMatrixAt(i, _dummy.matrix);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  public clear(): void {
    for (let i = 0; i < MAX_SHELLS; i++) {
      this.items[i].active = false;
      this.hideSlot(i);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}

/* ==================== GROUND SCORCH & SPLAT DECALS ==================== */
interface DecalEntity {
  active: boolean;
  life: number;
  maxLife: number;
  size: number;
}

export class DecalPool {
  private readonly items: DecalEntity[] = [];
  private readonly meshes: THREE.Mesh[] = [];
  private cursor = 0;

  constructor(scene: THREE.Scene) {
    const tex = createDecalTexture();
    const geo = new THREE.PlaneGeometry(1, 1);
    geo.rotateX(-Math.PI / 2);
    for (let i = 0; i < MAX_DECALS; i++) {
      const mat = new THREE.MeshBasicMaterial({
        map: tex,
        color: 0x111111,
        transparent: true,
        opacity: 0,
        depthWrite: false,
      });
      const m = new THREE.Mesh(geo, mat);
      m.visible = false;
      scene.add(m);
      this.meshes.push(m);
      this.items.push({ active: false, life: 0, maxLife: 4, size: 1 });
    }
  }

  public spawn(x: number, z: number, size: number, colorHex: number, duration = 4.8): void {
    const i = this.cursor;
    this.cursor = (this.cursor + 1) % MAX_DECALS;
    const d = this.items[i];
    d.active = true;
    d.life = duration;
    d.maxLife = duration;
    d.size = size;

    const m = this.meshes[i];
    m.visible = true;
    m.position.set(x, 0.032 + i * 0.0001, z);
    m.scale.set(size, 1, size);
    const mat = m.material as THREE.MeshBasicMaterial;
    mat.color.setHex(colorHex);
    mat.opacity = 0.62;
  }

  public update(dt: number): void {
    for (let i = 0; i < MAX_DECALS; i++) {
      const d = this.items[i];
      if (!d.active) continue;
      d.life -= dt;
      if (d.life <= 0) {
        d.active = false;
        this.meshes[i].visible = false;
        continue;
      }
      const p = d.life / d.maxLife;
      (this.meshes[i].material as THREE.MeshBasicMaterial).opacity = Math.min(0.62, p * 0.85);
    }
  }

  public clear(): void {
    for (let i = 0; i < MAX_DECALS; i++) {
      this.items[i].active = false;
      this.meshes[i].visible = false;
    }
  }
}

/* ==================== STEALTH CHARCOAL AIRSTRIKE JET FLYOVER ==================== */
interface BombStrike {
  x: number;
  z: number;
  triggerZ: number;
  detonated: boolean;
  marker: THREE.Mesh;
}

export class AirstrikeVisual {
  private readonly jet: THREE.Group;
  private readonly strikes: BombStrike[] = [];
  private active = false;
  private jetZ = 34;

  constructor(scene: THREE.Scene, assets: GameAssets) {
    this.jet = new THREE.Group();
    const clone = assets.jet.scene.clone(true);
    clone.scale.setScalar(1.85);
    clone.rotation.y = Math.PI;
    tintAndRimScene(clone, 0xffd1a8, 0.34, (_name, mat) => {
      mat.color.setHex(0x363f4a);
      mat.metalness = 0.78;
      mat.roughness = 0.32;
    });
    this.jet.add(clone);

    const burnMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.8, 1.35, 0.3) });
    for (const sx of [-0.65, 0.65]) {
      const flame = new THREE.Mesh(new THREE.ConeGeometry(0.32, 3.0, 8), burnMat);
      flame.rotation.x = Math.PI / 2;
      flame.position.set(sx, 1.75, 4.4);
      this.jet.add(flame);
    }
    this.jet.position.set(0, 12.2, 40);
    this.jet.visible = false;
    scene.add(this.jet);

    const markerGeo = new THREE.RingGeometry(1.4, 2.2, 24);
    markerGeo.rotateX(-Math.PI / 2);
    for (let i = 0; i < 6; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: new THREE.Color(2.4, 0.32, 0.2),
        transparent: true,
        opacity: 0.75,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      const marker = new THREE.Mesh(markerGeo, mat);
      marker.visible = false;
      scene.add(marker);
      this.strikes.push({ x: 0, z: 0, triggerZ: 0, detonated: true, marker });
    }
  }

  public launch(): void {
    this.active = true;
    this.jetZ = 32;
    this.jet.position.set(0, 12.2, this.jetZ);
    this.jet.visible = true;

    const zList = [-6, -18, -30, -42, -54, -66];
    for (let i = 0; i < this.strikes.length; i++) {
      const s = this.strikes[i];
      s.x = (i % 2 === 0 ? -1.8 : 1.8) + (Math.random() - 0.5) * 1.4;
      s.z = zList[i];
      s.triggerZ = s.z + 6;
      s.detonated = false;
      s.marker.position.set(s.x, 0.08, s.z);
      s.marker.visible = true;
    }
  }

  public update(dt: number, onBomb: (x: number, z: number) => void): void {
    if (!this.active) return;
    this.jetZ -= 74 * dt;
    this.jet.position.set(Math.sin(this.jetZ * 0.04) * 1.4, 12.2, this.jetZ);
    this.jet.rotation.z = Math.cos(this.jetZ * 0.04) * 0.14;

    for (const s of this.strikes) {
      if (!s.detonated) {
        const pulse = 1 + Math.sin(performance.now() * 0.025) * 0.12;
        s.marker.scale.set(pulse, 1, pulse);
        if (this.jetZ <= s.triggerZ) {
          s.detonated = true;
          s.marker.visible = false;
          onBomb(s.x, s.z);
        }
      }
    }

    if (this.jetZ < -118) {
      this.active = false;
      this.jet.visible = false;
    }
  }

  public clear(): void {
    this.active = false;
    this.jet.visible = false;
    for (const s of this.strikes) {
      s.detonated = true;
      s.marker.visible = false;
    }
  }
}

/* ==================== EXPANDING SHOCKWAVE RINGS ==================== */
interface ShockwaveEntity {
  active: boolean;
  x: number;
  y: number;
  z: number;
  radius: number;
  maxRadius: number;
  life: number;
  maxLife: number;
  color: number;
}

export class ShockwavePool {
  private readonly items: ShockwaveEntity[] = [];
  private readonly meshes: THREE.Mesh[] = [];

  constructor(scene: THREE.Scene) {
    const geo = new THREE.RingGeometry(0.76, 1.0, 32);
    geo.rotateX(-Math.PI / 2);
    for (let i = 0; i < MAX_SHOCKWAVES; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0xffaa33,
        transparent: true,
        opacity: 0,
        side: THREE.DoubleSide,
        depthWrite: false,
        toneMapped: false,
      });
      const m = new THREE.Mesh(geo, mat);
      m.visible = false;
      scene.add(m);
      this.meshes.push(m);
      this.items.push({
        active: false,
        x: 0,
        y: 0.12,
        z: 0,
        radius: 0.5,
        maxRadius: 6,
        life: 0,
        maxLife: 0.4,
        color: 0xffaa33,
      });
    }
  }

  public spawn(x: number, z: number, maxRadius: number, color: number, duration = 0.45): void {
    for (let i = 0; i < MAX_SHOCKWAVES; i++) {
      const sw = this.items[i];
      if (!sw.active) {
        sw.active = true;
        sw.x = x;
        sw.y = 0.14;
        sw.z = z;
        sw.radius = 0.5;
        sw.maxRadius = maxRadius;
        sw.life = duration;
        sw.maxLife = duration;
        sw.color = color;
        const m = this.meshes[i];
        m.visible = true;
        m.position.set(x, sw.y, z);
        (m.material as THREE.MeshBasicMaterial).color.setHex(color).multiplyScalar(1.4);
        return;
      }
    }
  }

  public update(dt: number): void {
    for (let i = 0; i < MAX_SHOCKWAVES; i++) {
      const sw = this.items[i];
      if (!sw.active) continue;
      sw.life -= dt;
      if (sw.life <= 0) {
        sw.active = false;
        this.meshes[i].visible = false;
        continue;
      }
      const p = 1 - sw.life / sw.maxLife;
      const eased = 1 - Math.pow(1 - p, 3);
      const r = 0.5 + (sw.maxRadius - 0.5) * eased;
      const m = this.meshes[i];
      m.scale.set(r, 1, r);
      (m.material as THREE.MeshBasicMaterial).opacity = (1 - p) * 0.85;
    }
  }

  public clear(): void {
    for (let i = 0; i < MAX_SHOCKWAVES; i++) {
      this.items[i].active = false;
      this.meshes[i].visible = false;
    }
  }
}

/* ==================== PARTICLE POOL ==================== */
interface ParticleEntity {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  size: number;
  life: number;
  maxLife: number;
  gravity: number;
  color: number;
}

export class ParticlePool {
  private readonly items: ParticleEntity[] = [];
  private readonly mesh: THREE.InstancedMesh;

  constructor(scene: THREE.Scene) {
    const geo = new THREE.OctahedronGeometry(0.65, 0);
    const mat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    this.mesh = new THREE.InstancedMesh(geo, mat, MAX_PARTICLES);
    this.mesh.frustumCulled = false;
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    scene.add(this.mesh);

    const white = new THREE.Color(0xffffff);
    for (let i = 0; i < MAX_PARTICLES; i++) {
      this.mesh.setColorAt(i, white);
      this.items.push({
        active: false,
        x: 0,
        y: -100,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        size: 0.2,
        life: 0,
        maxLife: 1,
        gravity: 16,
        color: 0xffffff,
      });
      this.hideSlot(i);
    }
    this.flush();
  }

  private hideSlot(i: number): void {
    _dummy.position.set(0, -100, 0);
    _dummy.scale.set(0.001, 0.001, 0.001);
    _dummy.updateMatrix();
    this.mesh.setMatrixAt(i, _dummy.matrix);
  }

  public burst(
    x: number,
    y: number,
    z: number,
    count: number,
    color: number,
    speed = 8,
    size = 0.24,
    life = 0.52,
    gravity = 16
  ): void {
    let spawned = 0;
    for (let i = 0; i < MAX_PARTICLES && spawned < count; i++) {
      const p = this.items[i];
      if (!p.active) {
        const ang = Math.random() * Math.PI * 2;
        const elev = (Math.random() - 0.1) * speed;
        const spd = (0.35 + Math.random() * 0.9) * speed;
        p.active = true;
        p.x = x;
        p.y = y;
        p.z = z;
        p.vx = Math.cos(ang) * spd;
        p.vy = Math.abs(elev) + 2.0;
        p.vz = Math.sin(ang) * spd;
        p.size = size * (0.65 + Math.random() * 0.75);
        p.life = life * (0.6 + Math.random() * 0.55);
        p.maxLife = p.life;
        p.gravity = gravity;
        p.color = color;
        spawned++;
      }
    }
  }

  public update(dt: number): void {
    for (let i = 0; i < MAX_PARTICLES; i++) {
      const p = this.items[i];
      if (!p.active) continue;
      p.life -= dt;
      if (p.life <= 0) {
        p.active = false;
        this.hideSlot(i);
        continue;
      }
      p.vy -= p.gravity * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      if (p.y < 0.08) {
        p.y = 0.08;
        p.vy *= -0.35;
      }
      const s = p.size * (p.life / p.maxLife);
      _dummy.position.set(p.x, p.y, p.z);
      _dummy.rotation.set(p.life * 8, p.life * 6, 0);
      _dummy.scale.set(s, s, s);
      _dummy.updateMatrix();
      this.mesh.setMatrixAt(i, _dummy.matrix);
      _color.setHex(p.color);
      this.mesh.setColorAt(i, _color);
    }
    this.flush();
  }

  public clear(): void {
    for (let i = 0; i < MAX_PARTICLES; i++) {
      this.items[i].active = false;
      this.hideSlot(i);
    }
    this.flush();
  }

  private flush(): void {
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }
}

/* ==================== MILITARY AR COUNTDOWN PRIZE CARD ==================== */
export class GateEntity {
  public readonly group = new THREE.Group();
  public x: number;
  public z: number;
  public readonly halfWidth = 2.65;
  public readonly kind: GateKind;
  public readonly rewardLabel: string;
  public readonly rewardValue: number;
  public readonly weaponReward?: WeaponId;
  public hp: number;
  public readonly maxHp: number;
  public broken = false;
  public resolved = false;

  private readonly energyMat: GateEnergyMaterial;
  private readonly trimMat: THREE.MeshStandardMaterial;
  private readonly labelCanvas: GateLabelCanvas;
  private punch = 0;
  private time = Math.random() * 10;

  constructor(
    scene: THREE.Scene,
    x: number,
    z: number,
    kind: GateKind,
    hp: number,
    rewardLabel: string,
    rewardValue: number,
    weaponReward?: WeaponId
  ) {
    this.x = x;
    this.z = z;
    this.kind = kind;
    this.hp = Math.max(1, Math.round(hp));
    this.maxHp = this.hp;
    this.rewardLabel = rewardLabel;
    this.rewardValue = rewardValue;
    this.weaponReward = weaponReward;

    const colors = this.getCardColors();
    this.energyMat = createGateEnergyMaterial(kind !== 'hazard');
    this.energyMat.uniforms.uColor.value.setHex(colors.main);
    this.energyMat.uniforms.uAccentColor.value.setHex(colors.accent);

    const frameMat = new THREE.MeshStandardMaterial({
      color: 0x1e252e,
      metalness: 0.85,
      roughness: 0.25,
    });
    this.trimMat = new THREE.MeshStandardMaterial({
      color: colors.trim,
      emissive: colors.main,
      emissiveIntensity: 0.85,
      metalness: 0.5,
      roughness: 0.25,
    });

    const panel = new THREE.Mesh(new THREE.PlaneGeometry(5.05, 3.25), this.energyMat);
    panel.position.y = 1.72;
    this.group.add(panel);

    const pylonGeo = new THREE.CylinderGeometry(0.16, 0.22, 3.55, 8);
    for (const sx of [-2.68, 2.68]) {
      const pylon = new THREE.Mesh(pylonGeo, frameMat);
      pylon.position.set(sx, 1.78, 0);
      this.group.add(pylon);
      const top = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.34, 0.42), this.trimMat);
      top.position.set(sx, 3.45, 0);
      this.group.add(top);
    }

    const topBar = new THREE.Mesh(new THREE.BoxGeometry(5.55, 0.26, 0.34), frameMat);
    topBar.position.set(0, 3.48, 0);
    this.group.add(topBar);

    const glowBar = new THREE.Mesh(new THREE.BoxGeometry(5.0, 0.1, 0.38), this.trimMat);
    glowBar.position.set(0, 3.46, 0);
    this.group.add(glowBar);

    this.labelCanvas = new GateLabelCanvas();
    const labelPlane = new THREE.Mesh(
      new THREE.PlaneGeometry(4.55, 3.35),
      new THREE.MeshBasicMaterial({
        map: this.labelCanvas.texture,
        transparent: true,
        depthWrite: false,
      })
    );
    labelPlane.position.set(0, 1.82, 0.09);
    this.group.add(labelPlane);

    this.group.position.set(x, 0, z);
    this.refreshVisuals();
    scene.add(this.group);
  }

  public getCardColors(): { main: number; accent: number; trim: number } {
    switch (this.kind) {
      case 'squad':
        return { main: 0x0b6ec7, accent: 0x7dd3fc, trim: 0x38bdf8 };
      case 'elite':
        return { main: 0xea580c, accent: 0xfed7aa, trim: 0xf97316 };
      case 'sniper':
        return { main: 0x0d9488, accent: 0x99f6e4, trim: 0x2dd4bf };
      case 'heavy':
        return { main: 0xca8a04, accent: 0xfef08a, trim: 0xfacc15 };
      case 'mul':
        return { main: 0x6d28d9, accent: 0xc4b5fd, trim: 0xa78bfa };
      case 'weapon':
        return { main: 0xd97706, accent: 0xfde68a, trim: 0xfbbf24 };
      case 'fireRate':
        return { main: 0x7e22ce, accent: 0xf0abfc, trim: 0xc084fc };
      case 'damage':
        return { main: 0xc2410c, accent: 0xfed7aa, trim: 0xfb923c };
      case 'tank':
        return { main: 0x0e7490, accent: 0xa5f3fc, trim: 0x22d3ee };
      case 'hazard':
        return { main: 0xbe123c, accent: 0xfda4af, trim: 0xf43f5e };
    }
  }

  public hit(dmg: number): boolean {
    if (this.broken) return false;
    this.hp -= dmg;
    this.punch = 1;
    this.refreshVisuals();
    if (this.hp <= 0) {
      this.hp = 0;
      this.broken = true;
      this.resolved = true;
      return true;
    }
    return false;
  }

  public refreshVisuals(): void {
    this.labelCanvas.update(this.hp, this.maxHp, this.rewardLabel, this.kind);
  }

  public update(dt: number, advanceSpeed: number): void {
    this.time += dt;
    this.z += advanceSpeed * dt;
    this.group.position.z = this.z;
    this.energyMat.uniforms.uTime.value = this.time;

    if (this.punch > 0) {
      this.punch = Math.max(0, this.punch - dt * 10);
      const s = 1 + this.punch * 0.055;
      this.group.scale.set(s, s, 1);
      this.energyMat.uniforms.uPunch.value = this.punch;
    } else {
      this.energyMat.uniforms.uPunch.value = 0;
    }
  }

  public dispose(scene: THREE.Scene): void {
    scene.remove(this.group);
    this.labelCanvas.dispose();
    this.energyMat.dispose();
  }
}

/* ==================== WEATHERED INDUSTRIAL ROLLING BARREL ==================== */
export class BarrelEntity {
  public readonly group = new THREE.Group();
  public x: number;
  public z: number;
  public readonly radius = 0.98;
  public hp: number;
  public readonly maxHp: number;
  public readonly rewardKind: BarrelRewardKind;
  public readonly rewardLabel: string;
  public readonly rewardValue: number;
  public readonly weaponReward?: WeaponId;
  public readonly speedBonus: number;
  public broken = false;

  private readonly drum: THREE.Group;
  private readonly tintMats: THREE.MeshStandardMaterial[] = [];
  private readonly labelPlane: THREE.Mesh;
  private readonly labelCanvas: BarrelLabelCanvas;
  private shake = 0;
  private dustAccum = 0;

  constructor(
    scene: THREE.Scene,
    barrelAsset: THREE.Group,
    x: number,
    z: number,
    hp: number,
    rewardKind: BarrelRewardKind,
    rewardLabel: string,
    rewardValue: number,
    speedBonus: number,
    weaponReward?: WeaponId
  ) {
    this.x = x;
    this.z = z;
    this.hp = hp;
    this.maxHp = hp;
    this.rewardKind = rewardKind;
    this.rewardLabel = rewardLabel;
    this.rewardValue = rewardValue;
    this.speedBonus = speedBonus;
    this.weaponReward = weaponReward;

    const palette: Record<BarrelRewardKind, [number, number]> = {
      explosive: [0x9f1d28, 0xfbbf24],
      weapon: [0xa66c22, 0xfde68a],
      tank: [0x295670, 0x7dd3fc],
      fireRate: [0x593778, 0xddd6fe],
      squad: [0x2f684e, 0x6ee7b7],
      elite: [0x9a3412, 0xfed7aa],
      sniper: [0x115e59, 0x99f6e4],
      heavy: [0x854d0e, 0xfef08a],
    };
    const [tintHex, rimHex] = palette[rewardKind];

    this.drum = new THREE.Group();
    const clone = barrelAsset.clone(true);
    clone.position.y = -1.02;
    clone.rotation.z = Math.PI / 2;
    clone.position.x = 1.02;
    tintAndRimScene(clone, rimHex, 0.25, (name, mat) => {
      if (name.toLowerCase().includes('wood')) {
        mat.color.setHex(tintHex);
        mat.roughness = 0.58;
        mat.metalness = 0.28;
      } else {
        mat.metalness = 0.78;
        mat.roughness = 0.35;
      }
      this.tintMats.push(mat);
    });
    this.drum.add(clone);
    this.drum.position.y = 0.96;
    this.group.add(this.drum);

    const shadow = new THREE.Mesh(
      new THREE.PlaneGeometry(2.6, 2.3),
      new THREE.MeshBasicMaterial({
        map: createShadowTexture(),
        transparent: true,
        opacity: 0.74,
        depthWrite: false,
      })
    );
    shadow.rotation.x = -Math.PI / 2;
    shadow.position.y = 0.03;
    this.group.add(shadow);

    this.labelCanvas = new BarrelLabelCanvas();
    this.labelPlane = new THREE.Mesh(
      new THREE.PlaneGeometry(2.65, 2.0),
      new THREE.MeshBasicMaterial({
        map: this.labelCanvas.texture,
        transparent: true,
        depthWrite: false,
      })
    );
    this.labelPlane.position.set(0, 3.05, 0.15);
    this.group.add(this.labelPlane);

    this.group.position.set(x, 0, z);
    this.labelCanvas.update(this.hp, this.rewardLabel, this.rewardKind);
    scene.add(this.group);
  }

  public hit(dmg: number): boolean {
    this.hp -= dmg;
    this.shake = 1;
    this.labelCanvas.update(this.hp, this.rewardLabel, this.rewardKind);
    if (this.hp <= 0) {
      this.broken = true;
      return true;
    }
    return false;
  }

  public update(dt: number, baseSpeed: number, particles?: ParticlePool): void {
    const moveSpeed = baseSpeed + this.speedBonus;
    this.z += moveSpeed * dt;
    this.group.position.z = this.z;
    this.drum.rotation.x += (moveSpeed / this.radius) * dt;

    if (particles && moveSpeed > 0.5) {
      this.dustAccum += dt;
      if (this.dustAccum > 0.16) {
        this.dustAccum = 0;
        particles.burst(this.x + (Math.random() - 0.5) * 1.4, 0.15, this.z - 0.7, 1, 0x9ca3af, 1.5, 0.24, 0.35, 0.2);
      }
    }

    if (this.shake > 0) {
      this.shake = Math.max(0, this.shake - dt * 11);
      const s = 1 + this.shake * 0.1;
      this.drum.scale.set(s, s, s);
      for (const m of this.tintMats) {
        m.emissive.setHex(0xffffff);
        m.emissiveIntensity = this.shake * 0.65;
      }
    } else {
      this.drum.scale.set(1, 1, 1);
      for (const m of this.tintMats) {
        m.emissiveIntensity = 0;
      }
    }
  }

  public dispose(scene: THREE.Scene): void {
    scene.remove(this.group);
    this.labelCanvas.dispose();
  }
}

/* ==================== WEATHERED GUNMETAL WAR JUGGERNAUT BOSS ==================== */
export class BossVisual {
  public readonly group = new THREE.Group();
  public readonly warningMesh: THREE.Mesh;
  public x = 0;
  public z = -22;
  public active = false;
  public hp = 1000;
  public maxHp = 1000;

  private readonly mixer?: THREE.AnimationMixer;
  private readonly walkAction?: THREE.AnimationAction;
  private readonly punchAction?: THREE.AnimationAction;
  private readonly bossMats: THREE.MeshStandardMaterial[] = [];
  private readonly warningMat: BossWarningMaterial;
  private hitFlash = 0;
  private animTime = 0;

  constructor(scene: THREE.Scene, assets: GameAssets) {
    const shadow = new THREE.Mesh(
      new THREE.PlaneGeometry(7.8, 5.6),
      new THREE.MeshBasicMaterial({
        map: createShadowTexture(),
        transparent: true,
        opacity: 0.82,
        depthWrite: false,
      })
    );
    shadow.rotation.x = -Math.PI / 2;
    shadow.position.y = 0.04;
    this.group.add(shadow);

    const clone = SkeletonUtils.clone(assets.boss.scene) as THREE.Group;
    tintAndRimScene(clone, 0xff8a5c, 0.36, (_name, mat) => {
      mat.metalness = 0.62;
      mat.roughness = 0.38;
      this.bossMats.push(mat);
    });
    this.group.add(clone);

    if (assets.boss.animations.length > 0) {
      this.mixer = new THREE.AnimationMixer(clone);
      const walkClip =
        assets.boss.animations.find((a) => a.name.toLowerCase() === 'walk') ||
        assets.boss.animations[0];
      const punchClip =
        assets.boss.animations.find((a) => a.name.toLowerCase() === 'punch') || walkClip;
      this.walkAction = this.mixer.clipAction(walkClip);
      this.punchAction = this.mixer.clipAction(punchClip);
      this.walkAction.play();
    }

    this.group.visible = false;
    scene.add(this.group);

    this.warningMat = createBossWarningMaterial();
    this.warningMesh = new THREE.Mesh(new THREE.PlaneGeometry(4.5, 25), this.warningMat);
    this.warningMesh.rotation.x = -Math.PI / 2;
    this.warningMesh.position.set(0, 0.08, -2.2);
    this.warningMesh.visible = false;
    scene.add(this.warningMesh);
  }

  public spawn(hp: number, bodyColor: number, accentColor: number): void {
    this.active = true;
    this.hp = hp;
    this.maxHp = hp;
    this.x = 0;
    this.z = -56;
    for (const m of this.bossMats) {
      m.color.setHex(bodyColor).lerp(new THREE.Color(0x889098), 0.25);
    }
    this.warningMat.uniforms.uColor.value.setHex(accentColor);
    this.group.position.set(this.x, 0, this.z);
    this.group.visible = true;
    this.warningMesh.visible = false;
  }

  public hide(): void {
    this.active = false;
    this.group.visible = false;
    this.warningMesh.visible = false;
  }

  public flashHit(): void {
    this.hitFlash = 0.085;
  }

  public setWarning(laneX: number, progress: number): void {
    if (progress <= 0) {
      this.warningMesh.visible = false;
      return;
    }
    this.warningMesh.visible = true;
    this.warningMesh.position.x = laneX;
    this.warningMat.uniforms.uProgress.value = progress;
  }

  public update(dt: number, slamming: boolean): void {
    if (!this.active) return;
    this.animTime += dt * (slamming ? 12 : 4.2);
    this.warningMat.uniforms.uTime.value = this.animTime;
    this.group.position.set(this.x, 0, this.z);

    if (this.mixer) {
      if (slamming && this.punchAction && !this.punchAction.isRunning()) {
        this.walkAction?.stop();
        this.punchAction.reset().play();
      } else if (!slamming && this.walkAction && !this.walkAction.isRunning()) {
        this.punchAction?.stop();
        this.walkAction.reset().play();
      }
      this.mixer.update(dt * (slamming ? 1.5 : 1.0));
    }

    if (this.hitFlash > 0) {
      this.hitFlash = Math.max(0, this.hitFlash - dt);
      for (const m of this.bossMats) {
        m.emissive.setHex(0xffffff);
        m.emissiveIntensity = 0.65;
      }
    } else {
      for (const m of this.bossMats) {
        m.emissiveIntensity = 0;
      }
    }
  }
}
