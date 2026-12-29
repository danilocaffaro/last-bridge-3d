import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import type { GameAssets } from './assets';
import { SoundEngine } from './audio';
import {
  AIRSTRIKE_CHARGE_KILLS,
  DESPAWN_Z,
  getAutoUpgradesForStage,
  getNewlyUnlockedSummary,
  getStageConfig,
  MAX_BULLETS,
  MAX_SQUAD_COUNT,
  MAX_ZOMBIES,
  pickWeaponOffer,
  SPAWN_Z,
  SQUAD_CLAMP_X,
  SQUAD_Z,
  sumRoster,
  UNIT_CLASS_ORDER,
  UNIT_CLASSES,
  WEAPON_CATEGORIES,
  WEAPONS,
} from './config';
import {
  AirstrikeVisual,
  BarrelEntity,
  BossVisual,
  BulletPool,
  DecalPool,
  ExplosionCloudPool,
  GateEntity,
  ImpactMarkerPool,
  ParticlePool,
  ShellPool,
  ShockwavePool,
  SquadVisuals,
  ZombiePool,
} from './entities';
import { CinematicGradeShader } from './shaders';
import type { GamePhase, SquadRoster, StageConfig, UnitClass, WeaponId, ZombieVariant } from './types';
import { GameWorld } from './world';

const STORAGE_KEY = 'last_bridge_swarm_stage_v1';

interface UIElements {
  canvas: HTMLCanvasElement;
  hud: HTMLElement;
  hudSquad: HTMLElement;
  hudWeaponPill: HTMLElement;
  hudWeaponCat: HTMLElement;
  hudWeapon: HTMLElement;
  hudDps: HTMLElement;
  hudTier: HTMLElement;
  hudStageName: HTMLElement;
  hudProgressFill: HTMLElement;
  damageVignette: HTMLElement;
  squadRosterBar: HTMLElement;
  classChips: Record<UnitClass, HTMLElement>;
  classCounts: Record<UnitClass, HTMLElement>;
  comboBadge: HTMLElement;
  comboCount: HTMLElement;
  btnAirstrike: HTMLButtonElement;
  airstrikeFill: HTMLElement;
  airstrikeStatus: HTMLElement;
  btnMute: HTMLButtonElement;
  btnPause: HTMLButtonElement;
  bossHud: HTMLElement;
  bossName: HTMLElement;
  bossHpText: HTMLElement;
  bossHpFill: HTMLElement;
  eventBanner: HTMLElement;
  popups: HTMLElement;
  squadBadge: HTMLElement;
  squadBadgeCount: HTMLElement;
  startScreen: HTMLElement;
  startStageName: HTMLElement;
  startUpgrades: HTMLElement;
  btnPlay: HTMLButtonElement;
  btnReset: HTMLButtonElement;
  pauseScreen: HTMLElement;
  btnResume: HTMLButtonElement;
  btnRestartPause: HTMLButtonElement;
  victoryScreen: HTMLElement;
  victoryTitle: HTMLElement;
  statKills: HTMLElement;
  statMaxSquad: HTMLElement;
  victoryUpgradesList: HTMLElement;
  btnNextStage: HTMLButtonElement;
  defeatScreen: HTMLElement;
  defeatProgress: HTMLElement;
  defeatKills: HTMLElement;
  btnRetry: HTMLButtonElement;
}

interface SniperTarget {
  x: number;
  y: number;
  z: number;
}

export class GameEngine {
  private readonly ui: UIElements;
  private readonly assets: GameAssets;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly composer: EffectComposer;
  private readonly bloomPass: UnrealBloomPass;
  private readonly pmrem: THREE.PMREMGenerator;
  private envRT: THREE.WebGLRenderTarget | null = null;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly world: GameWorld;
  private readonly squadVisuals: SquadVisuals;
  private readonly zombies: ZombiePool;
  private readonly bullets: BulletPool;
  private readonly impactMarkers: ImpactMarkerPool;
  private readonly shells: ShellPool;
  private readonly decals: DecalPool;
  private readonly particles: ParticlePool;
  private readonly clouds: ExplosionCloudPool;
  private readonly shockwaves: ShockwavePool;
  private readonly airstrike: AirstrikeVisual;
  private readonly boss: BossVisual;
  private readonly audio = new SoundEngine();

  private gates: GateEntity[] = [];
  private barrels: BarrelEntity[] = [];

  private phase: GamePhase = 'menu';
  private phaseBeforePause: GamePhase = 'playing';
  private currentStage = 1;
  private stageCfg: StageConfig;

  private squadX = 0;
  private targetSquadX = 0;
  private roster: SquadRoster = { soldier: 3, elite: 1, sniper: 1, heavy: 0 };
  private prevRoster: SquadRoster = { soldier: 3, elite: 1, sniper: 1, heavy: 0 };
  private frontToughnessBuffer = 0;
  private maxSquadReached = 5;
  private weapon: WeaponId = 'pistol';
  private hasTank = false;
  private runFireRateBuff = 1;
  private runDamageBuff = 1;

  private kills = 0;
  private combo = 0;
  private comboTimer = 0;
  private airstrikeCharge = 0;
  private elapsed = 0;
  private spawnTimer = 0.6;
  private spawnStep = 0;
  private shootTimers: Record<UnitClass, number> = {
    soldier: 0.08,
    elite: 0.16,
    sniper: 0.32,
    heavy: 0.45,
  };
  private soldierBurstLeft = 0;
  private soldierBurstTimer = 0;
  private tankShootTimer = 0.55;
  private shake = 0;
  private fovPunch = 0;
  private baseFov = 48;
  private hitstopTimer = 0;
  private slowMoTimer = 0;
  private lastDmgPopupAt = 0;
  private vignetteTimer = 0;
  private chipPulseTimeouts: Partial<Record<UnitClass, number>> = {};

  // Boss AI state
  private bossSlamTimer = 3.2;
  private bossSlamWarn = 0;
  private bossSlamLaneX = 0;
  private bossMinionTimer = 5.5;
  private bossBarrelTimer = 7.0;

  // Input state
  private pointerDown = false;
  private lastPointerX = 0;
  private keysLeft = false;
  private keysRight = false;

  private rafId = 0;
  private lastFrameTime = 0;
  private bannerTimeout = 0;
  private badgeBumpTimeout = 0;
  private readonly _projVec = new THREE.Vector3();

  private get squadCount(): number {
    return sumRoster(this.roster);
  }

  constructor(ui: UIElements, assets: GameAssets) {
    this.ui = ui;
    this.assets = assets;
    this.currentStage = this.loadSavedStage();
    this.stageCfg = getStageConfig(this.currentStage);

    const w = window.innerWidth;
    const h = Math.max(1, window.innerHeight);
    this.baseFov = w < 640 ? 60 : 48;

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(this.baseFov, w / h, 0.5, 240);
    this.camera.position.set(0, 10.6, 20.6);
    this.camera.lookAt(0, 1.25, -10);

    this.renderer = new THREE.WebGLRenderer({
      canvas: ui.canvas,
      antialias: true,
      powerPreference: 'high-performance',
    });
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(w, h);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.96;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;

    this.pmrem = new THREE.PMREMGenerator(this.renderer);
    this.pmrem.compileEquirectangularShader();

    this.composer = new EffectComposer(this.renderer);
    this.composer.setPixelRatio(dpr);
    this.composer.setSize(w, h);
    this.composer.addPass(new RenderPass(this.scene, this.camera));

    this.bloomPass = new UnrealBloomPass(new THREE.Vector2(w, h), 0.22, 0.38, 1.05);
    this.composer.addPass(this.bloomPass);
    this.composer.addPass(new ShaderPass(CinematicGradeShader));
    this.composer.addPass(new OutputPass());

    this.world = new GameWorld(this.scene, assets.waterNormals);
    this.squadVisuals = new SquadVisuals(this.scene, assets);
    this.zombies = new ZombiePool(this.scene, assets);
    this.bullets = new BulletPool(this.scene);
    this.impactMarkers = new ImpactMarkerPool(this.scene);
    this.shells = new ShellPool(this.scene);
    this.decals = new DecalPool(this.scene);
    this.particles = new ParticlePool(this.scene);
    this.clouds = new ExplosionCloudPool(this.scene);
    this.shockwaves = new ShockwavePool(this.scene);
    this.airstrike = new AirstrikeVisual(this.scene, assets);
    this.boss = new BossVisual(this.scene, assets);

    this.applyStageEnvironment(this.stageCfg);
    this.setupMenuShowcase();
    this.bindEvents();
    this.updateStartScreenUI();

    this.lastFrameTime = performance.now();
    this.loop(this.lastFrameTime);
  }

  private loadSavedStage(): number {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      const parsed = raw ? Number(raw) : 1;
      if (Number.isFinite(parsed) && parsed >= 1) return Math.floor(parsed);
    } catch {
      // ignore storage errors
    }
    return 1;
  }

  private saveStage(stage: number): void {
    try {
      localStorage.setItem(STORAGE_KEY, String(stage));
    } catch {
      // ignore storage errors
    }
  }

  private computeSquadDPS(): number {
    const upg = getAutoUpgradesForStage(this.currentStage);
    const dmgMult = upg.damageMultiplier * this.runDamageBuff;
    const frMult = upg.fireRateMultiplier * this.runFireRateBuff;

    let dps = 0;

    // Soldados use active weapon
    if (this.roster.soldier > 0) {
      const wDef = WEAPONS[this.weapon];
      const crit = Math.min(0.9, UNIT_CLASSES.soldier.critChance + wDef.critBonus + upg.critBonus);
      const critFactor = 1 + crit * (UNIT_CLASSES.soldier.critMultiplier - 1);
      const effCount = Math.min(36, this.roster.soldier);
      const scaling = 1 + Math.max(0, this.roster.soldier - 36) * 0.018;
      const burst = wDef.burstCount ?? 1;
      dps +=
        effCount *
        wDef.projectilesPerShot *
        burst *
        wDef.damage *
        dmgMult *
        scaling *
        wDef.fireRate *
        frMult *
        critFactor;
    }

    // Especialistas: Elite, Sniper, Heavy
    for (const cls of ['elite', 'sniper', 'heavy'] as const) {
      const count = this.roster[cls];
      if (count <= 0) continue;
      const def = UNIT_CLASSES[cls];
      const crit = Math.min(0.95, def.critChance + upg.critBonus);
      const critFactor = 1 + crit * (def.critMultiplier - 1);
      const effCount = Math.min(20, count);
      const scaling = 1 + Math.max(0, count - 20) * 0.025;
      dps += effCount * def.projectilesPerShot * def.baseDamage * dmgMult * scaling * def.fireRate * frMult * critFactor;
    }

    if (this.hasTank) {
      dps += (55 + this.currentStage * 14) * dmgMult * Math.max(1, frMult * 0.85);
    }

    return dps;
  }

  private computeDynamicCardHp(multiplier: number): number {
    const dps = this.computeSquadDPS();
    const hpFromDps = dps * 0.36 * multiplier;
    return Math.max(
      Math.round(this.stageCfg.cardBaseHp * 0.72),
      Math.round(Math.max(this.stageCfg.cardBaseHp * multiplier, hpFromDps))
    );
  }

  private setupMenuShowcase(): void {
    this.clearEntities();
    const upg = getAutoUpgradesForStage(this.currentStage);
    this.squadX = 0;
    this.targetSquadX = 0;
    this.roster = {
      soldier: Math.max(3, upg.startingRoster.soldier),
      elite: Math.max(1, upg.startingRoster.elite),
      sniper: Math.max(1, upg.startingRoster.sniper),
      heavy: Math.max(1, upg.startingRoster.heavy),
    };
    this.prevRoster = { ...this.roster };
    this.weapon = upg.startingWeapon;
    this.hasTank = upg.autoTank;
    this.squadVisuals.setWeapon(this.weapon);
    this.squadVisuals.setRosterState(0, SQUAD_Z, this.roster, this.hasTank, 0);

    const baseHp = this.stageCfg.cardBaseHp;
    const nextW = pickWeaponOffer(this.weapon, this.currentStage, 'long');
    this.gates.push(new GateEntity(this.scene, -3.0, -20, 'elite', baseHp, '🔥 +2 ELITE', 2));
    this.gates.push(
      new GateEntity(
        this.scene,
        3.0,
        -34,
        'sniper',
        Math.round(baseHp * 1.25),
        '🎯 +2 SNIPERS',
        2
      )
    );
    this.barrels.push(
      new BarrelEntity(
        this.scene,
        this.assets.barrel.scene,
        2.9,
        -11.5,
        Math.round(this.stageCfg.barrelBaseHp * 0.8),
        'weapon',
        WEAPONS[nextW].label,
        1,
        0,
        nextW
      )
    );
    this.barrels.push(
      new BarrelEntity(this.scene, this.assets.barrel.scene, -2.9, -40, 30, 'explosive', 'EXPLOSÃO 💥', 0, 0)
    );

    // Showcase all 3 rigged GLB enemy archetypes + shields/bombers
    for (let i = 0; i < 20; i++) {
      const v: ZombieVariant =
        i % 7 === 0
          ? 'brute'
          : i % 5 === 0
          ? 'drone'
          : i % 4 === 0
          ? 'shield'
          : i % 6 === 0
          ? 'bomber'
          : i % 3 === 0
          ? 'runner'
          : 'standard';
      this.zombies.spawn((Math.random() - 0.5) * 9.0, -30 - Math.random() * 28, 120, 0, v);
    }
    this.squadVisuals.updateSniperLasers({ x: 0, y: 1.6, z: -32 });
  }

  private bindEvents(): void {
    window.addEventListener('resize', this.handleResize);
    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);

    const canvas = this.ui.canvas;
    canvas.addEventListener('pointerdown', this.handlePointerDown);
    window.addEventListener('pointermove', this.handlePointerMove);
    window.addEventListener('pointerup', this.handlePointerUp);
    window.addEventListener('pointercancel', this.handlePointerUp);

    this.ui.btnPlay.addEventListener('click', () => {
      this.audio.unlock();
      this.startStage(this.currentStage);
    });
    this.ui.btnReset.addEventListener('click', () => {
      this.currentStage = 1;
      this.saveStage(1);
      this.stageCfg = getStageConfig(1);
      this.applyStageEnvironment(this.stageCfg);
      this.setupMenuShowcase();
      this.updateStartScreenUI();
    });
    this.ui.btnAirstrike.addEventListener('click', () => {
      this.audio.unlock();
      this.triggerAirstrike();
    });
    this.ui.btnMute.addEventListener('click', () => {
      this.audio.unlock();
      const muted = this.audio.toggleMute();
      this.ui.btnMute.textContent = muted ? '🔇' : '🔊';
    });
    this.ui.btnPause.addEventListener('click', () => this.togglePause());
    this.ui.btnResume.addEventListener('click', () => this.togglePause());
    this.ui.btnRestartPause.addEventListener('click', () => this.startStage(this.currentStage));
    this.ui.btnNextStage.addEventListener('click', () => {
      this.audio.unlock();
      this.startStage(this.currentStage);
    });
    this.ui.btnRetry.addEventListener('click', () => {
      this.audio.unlock();
      this.startStage(this.currentStage);
    });
  }

  private handleResize = (): void => {
    const w = window.innerWidth;
    const h = Math.max(1, window.innerHeight);
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.baseFov = w < 640 ? 60 : 48;
    this.camera.aspect = w / h;
    this.camera.fov = this.baseFov;
    this.camera.updateProjectionMatrix();
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(w, h);
    this.composer.setPixelRatio(dpr);
    this.composer.setSize(w, h);
    this.bloomPass.setSize(w, h);
  };

  private handleKeyDown = (e: KeyboardEvent): void => {
    if (e.code === 'ArrowLeft' || e.code === 'KeyA') this.keysLeft = true;
    if (e.code === 'ArrowRight' || e.code === 'KeyD') this.keysRight = true;
    if (e.code === 'Space') {
      if (this.phase === 'playing' || this.phase === 'boss') {
        e.preventDefault();
        this.triggerAirstrike();
      }
    }
    if (e.code === 'KeyP' || e.code === 'Escape') {
      if (this.phase === 'playing' || this.phase === 'boss' || this.phase === 'paused') {
        this.togglePause();
      }
    }
  };

  private handleKeyUp = (e: KeyboardEvent): void => {
    if (e.code === 'ArrowLeft' || e.code === 'KeyA') this.keysLeft = false;
    if (e.code === 'ArrowRight' || e.code === 'KeyD') this.keysRight = false;
  };

  private handlePointerDown = (e: PointerEvent): void => {
    this.audio.unlock();
    if (this.phase !== 'playing' && this.phase !== 'boss') return;
    this.pointerDown = true;
    this.lastPointerX = e.clientX;
  };

  private handlePointerMove = (e: PointerEvent): void => {
    if (!this.pointerDown) return;
    if (this.phase !== 'playing' && this.phase !== 'boss') return;
    const dx = e.clientX - this.lastPointerX;
    this.lastPointerX = e.clientX;
    const sensitivity = (SQUAD_CLAMP_X * 2.55) / Math.max(300, window.innerWidth * 0.65);
    this.targetSquadX = Math.max(
      -SQUAD_CLAMP_X,
      Math.min(SQUAD_CLAMP_X, this.targetSquadX + dx * sensitivity)
    );
  };

  private handlePointerUp = (): void => {
    this.pointerDown = false;
  };

  private togglePause(): void {
    if (this.phase === 'playing' || this.phase === 'boss') {
      this.phaseBeforePause = this.phase;
      this.phase = 'paused';
      this.ui.pauseScreen.classList.remove('hidden');
    } else if (this.phase === 'paused') {
      this.phase = this.phaseBeforePause;
      this.ui.pauseScreen.classList.add('hidden');
      this.lastFrameTime = performance.now();
    }
  }

  private clearEntities(): void {
    for (const g of this.gates) g.dispose(this.scene);
    this.gates = [];
    for (const b of this.barrels) b.dispose(this.scene);
    this.barrels = [];
    this.zombies.clear();
    this.bullets.clear();
    this.impactMarkers.clear();
    this.shells.clear();
    this.decals.clear();
    this.particles.clear();
    this.clouds.clear();
    this.shockwaves.clear();
    this.airstrike.clear();
    this.boss.hide();
    this.soldierBurstLeft = 0;
    this.soldierBurstTimer = 0;
    this.squadVisuals.updateSniperLasers(null);
    this.ui.popups.innerHTML = '';
    this.ui.damageVignette.classList.remove('active');
    this.vignetteTimer = 0;
  }

  private applyStageEnvironment(cfg: StageConfig): void {
    const nextRT = this.world.applyStageTheme(cfg, this.pmrem);
    if (nextRT) {
      if (this.envRT) this.envRT.dispose();
      this.envRT = nextRT;
    }
  }

  private startStage(stage: number): void {
    this.currentStage = stage;
    this.stageCfg = getStageConfig(stage);
    this.applyStageEnvironment(this.stageCfg);
    this.clearEntities();

    const upg = getAutoUpgradesForStage(stage);
    this.squadX = 0;
    this.targetSquadX = 0;
    this.roster = { ...upg.startingRoster };
    this.prevRoster = { ...this.roster };
    this.frontToughnessBuffer = 0;
    this.maxSquadReached = this.squadCount;
    this.weapon = upg.startingWeapon;
    this.hasTank = upg.autoTank;
    this.runFireRateBuff = 1;
    this.runDamageBuff = 1;
    this.kills = 0;
    this.combo = 0;
    this.comboTimer = 0;
    this.airstrikeCharge = 0;
    this.elapsed = 0;
    this.spawnTimer = 1.0;
    this.spawnStep = 0;
    this.shootTimers = { soldier: 0.08, elite: 0.16, sniper: 0.25, heavy: 0.35 };
    this.tankShootTimer = 0.55;
    this.shake = 0;
    this.fovPunch = 0;
    this.hitstopTimer = 0;
    this.slowMoTimer = 0;

    this.squadVisuals.setWeapon(this.weapon);
    this.squadVisuals.setRosterState(0, SQUAD_Z, this.roster, this.hasTank, 0);

    // Balanced opening staggered countdown cards + immediate rigged enemy wave (raiders + drone + brute)
    this.spawnCardEvent(-26, true);
    this.spawnZombiePack(-48, 12, 0);
    const openingW = pickWeaponOffer(this.weapon, stage);
    const openingCat = WEAPON_CATEGORIES[WEAPONS[openingW].category];
    this.barrels.push(
      new BarrelEntity(
        this.scene,
        this.assets.barrel.scene,
        Math.random() < 0.5 ? -2.9 : 2.9,
        -60,
        this.computeDynamicCardHp(0.92),
        'weapon',
        `${openingCat.icon} ${WEAPONS[openingW].label}`,
        1,
        0.5,
        openingW
      )
    );

    this.phase = 'playing';
    this.ui.startScreen.classList.add('hidden');
    this.ui.pauseScreen.classList.add('hidden');
    this.ui.victoryScreen.classList.add('hidden');
    this.ui.defeatScreen.classList.add('hidden');
    this.ui.bossHud.classList.add('hidden');
    this.ui.hud.classList.remove('hidden');
    this.ui.squadBadge.classList.remove('hidden');
    this.ui.squadRosterBar.classList.remove('hidden');
    this.ui.btnAirstrike.classList.remove('hidden');

    this.updateHUD();
    this.showBanner(`FASE ${stage} — ${this.stageCfg.name.toUpperCase()}`, '');
  }

  private updateStartScreenUI(): void {
    const cfg = getStageConfig(this.currentStage);
    const upg = getAutoUpgradesForStage(this.currentStage);
    this.ui.startStageName.textContent = `FASE ${cfg.stage} — ${cfg.name}`;

    this.ui.startUpgrades.innerHTML = '';
    const chips: Array<{ text: string; gold?: boolean }> = [];
    for (const cls of UNIT_CLASS_ORDER) {
      const count = upg.startingRoster[cls];
      if (count > 0) {
        const def = UNIT_CLASSES[cls];
        chips.push({ text: `${def.icon} ${count} ${def.shortLabel}`, gold: cls === 'heavy' || cls === 'sniper' });
      }
    }
    const startW = WEAPONS[upg.startingWeapon];
    chips.push({
      text: `${WEAPON_CATEGORIES[startW.category].icon} ${startW.label}`,
      gold: upg.startingWeapon !== 'pistol',
    });
    chips.push({ text: `⚔️ +${Math.round((upg.damageMultiplier - 1) * 100)}% Dano` });
    chips.push({ text: `⚡ +${Math.round((upg.fireRateMultiplier - 1) * 100)}% Cadência` });
    if (upg.autoTank) chips.push({ text: '🛡 Veículo Blindado', gold: true });

    for (const c of chips) {
      const span = document.createElement('span');
      span.className = `chip${c.gold ? ' gold' : ''}`;
      span.textContent = c.text;
      this.ui.startUpgrades.appendChild(span);
    }
    this.ui.btnReset.classList.toggle('hidden', this.currentStage <= 1);
  }

  private pulseClassChip(cls: UnitClass, kind: 'gain' | 'loss'): void {
    const chip = this.ui.classChips[cls];
    if (!chip) return;
    chip.classList.remove('gain', 'loss');
    void chip.offsetWidth;
    chip.classList.add(kind);
    window.clearTimeout(this.chipPulseTimeouts[cls]);
    this.chipPulseTimeouts[cls] = window.setTimeout(() => {
      chip.classList.remove('gain', 'loss');
    }, 360);
  }

  private updateHUD(): void {
    this.ui.hudSquad.textContent = String(this.squadCount);
    this.ui.squadBadgeCount.textContent = String(this.squadCount);
    const wDef = WEAPONS[this.weapon];
    const wCat = WEAPON_CATEGORIES[wDef.category];
    this.ui.hudWeapon.textContent = wDef.label;
    this.ui.hudWeaponCat.textContent = wCat.shortLabel;
    this.ui.hudWeaponCat.className = `weapon-cat-tag cat-${wDef.category}`;
    this.ui.hudWeaponPill.title = `${wCat.label}: ${wDef.description}`;
    this.ui.hudDps.textContent = `⚡ ${Math.round(this.computeSquadDPS())} DPS`;
    this.ui.hudTier.textContent = `Nv. ${this.currentStage}`;
    this.ui.hudStageName.textContent = `FASE ${this.stageCfg.stage} — ${this.stageCfg.name}`;

    for (const cls of UNIT_CLASS_ORDER) {
      const count = this.roster[cls];
      this.ui.classCounts[cls].textContent = String(count);
      this.ui.classChips[cls].classList.toggle('zero', count <= 0);
      if (count > this.prevRoster[cls]) this.pulseClassChip(cls, 'gain');
      else if (count < this.prevRoster[cls]) this.pulseClassChip(cls, 'loss');
      this.prevRoster[cls] = count;
    }

    const pct = Math.min(100, (this.elapsed / this.stageCfg.durationSeconds) * 100);
    this.ui.hudProgressFill.style.width = `${pct.toFixed(1)}%`;

    if (this.combo >= 3) {
      this.ui.comboBadge.classList.remove('hidden');
      this.ui.comboCount.textContent = `${this.combo}×`;
    } else {
      this.ui.comboBadge.classList.add('hidden');
    }

    const airPct = Math.min(100, Math.round((this.airstrikeCharge / AIRSTRIKE_CHARGE_KILLS) * 100));
    this.ui.airstrikeFill.style.width = `${airPct}%`;
    const airReady = airPct >= 100;
    this.ui.btnAirstrike.disabled = !airReady;
    this.ui.btnAirstrike.classList.toggle('ready', airReady);
    this.ui.airstrikeStatus.textContent = airReady ? 'PRONTO! [ESPAÇO]' : `${airPct}%`;

    if (this.phase === 'boss' && this.boss.active) {
      const ratio = Math.max(0, this.boss.hp / this.boss.maxHp);
      this.ui.bossHpFill.style.width = `${(ratio * 100).toFixed(1)}%`;
      this.ui.bossHpText.textContent = `${Math.max(0, Math.ceil(this.boss.hp))} / ${this.boss.maxHp}`;
    }
  }

  private triggerAirstrike(): void {
    if (this.phase !== 'playing' && this.phase !== 'boss') return;
    if (this.airstrikeCharge < AIRSTRIKE_CHARGE_KILLS) return;
    this.airstrikeCharge = 0;
    this.airstrike.launch();
    this.audio.playAirstrike();
    this.fovPunch = Math.min(8, this.fovPunch + 5.5);
    this.shake = Math.min(1.0, this.shake + 0.55);
    this.showBanner('✈️ ATAQUE AÉREO A CAMINHO!', 'gold');
    this.updateHUD();
  }

  private showBanner(text: string, variant: '' | 'warn' | 'gold'): void {
    this.ui.eventBanner.textContent = text;
    this.ui.eventBanner.className = variant;
    this.ui.eventBanner.classList.remove('hidden');
    void this.ui.eventBanner.offsetWidth;
    window.clearTimeout(this.bannerTimeout);
    this.bannerTimeout = window.setTimeout(() => {
      this.ui.eventBanner.classList.add('hidden');
    }, 2000);
  }

  private spawnPopup(
    worldX: number,
    worldY: number,
    worldZ: number,
    text: string,
    style: 'pos' | 'neg' | 'gold' | 'cyan'
  ): void {
    this._projVec.set(worldX, worldY, worldZ).project(this.camera);
    const sx = (this._projVec.x * 0.5 + 0.5) * window.innerWidth;
    const sy = (-this._projVec.y * 0.5 + 0.5) * window.innerHeight;
    const el = document.createElement('div');
    el.className = `floating-popup ${style}`;
    el.textContent = text;
    el.style.left = `${Math.max(60, Math.min(window.innerWidth - 60, sx))}px`;
    el.style.top = `${Math.max(80, Math.min(window.innerHeight - 60, sy))}px`;
    this.ui.popups.appendChild(el);
    window.setTimeout(() => el.remove(), 950);
  }

  private spawnDamagePopup(x: number, y: number, z: number, dmg: number, crit = false): void {
    const now = performance.now();
    if (!crit && now - this.lastDmgPopupAt < 130) return;
    this.lastDmgPopupAt = now;
    this.spawnPopup(x, y, z, crit ? `CRÍTICO! -${Math.round(dmg)}` : `-${Math.round(dmg)}`, crit ? 'gold' : 'cyan');
  }

  private bumpSquadBadge(): void {
    this.ui.squadBadge.classList.add('bump');
    window.clearTimeout(this.badgeBumpTimeout);
    this.badgeBumpTimeout = window.setTimeout(() => {
      this.ui.squadBadge.classList.remove('bump');
    }, 120);
  }

  private updateSquadBadgePosition(): void {
    this._projVec.set(this.squadX, 2.35, SQUAD_Z).project(this.camera);
    const sx = (this._projVec.x * 0.5 + 0.5) * window.innerWidth;
    const sy = (-this._projVec.y * 0.5 + 0.5) * window.innerHeight;
    this.ui.squadBadge.style.left = `${sx}px`;
    this.ui.squadBadge.style.top = `${sy}px`;
  }

  /* ==================== WAVE SPAWNER ==================== */
  private runStageSpawner(): void {
    this.spawnStep++;
    const step = this.spawnStep;

    if (step % 4 === 1) {
      this.spawnCardEvent(SPAWN_Z, false);
    } else if (step % 4 === 2) {
      const count = 14 + Math.min(20, this.currentStage * 3 + Math.floor(step * 1.1));
      this.spawnZombiePack(SPAWN_Z, count, (Math.random() - 0.5) * 3.0);
      if (Math.random() < 0.78) {
        const expX = (Math.random() - 0.5) * 5.0;
        this.barrels.push(
          new BarrelEntity(
            this.scene,
            this.assets.barrel.scene,
            expX,
            SPAWN_Z + 5,
            Math.max(22, Math.round(this.stageCfg.barrelBaseHp * 0.45)),
            'explosive',
            'EXPLOSÃO 💥',
            0,
            1.4
          )
        );
      }
    } else if (step % 4 === 3) {
      this.spawnBarrelAndDilemma(SPAWN_Z);
    } else {
      this.spawnZombiePack(SPAWN_Z - 4, 16 + Math.min(18, this.currentStage * 3), 0);
      this.spawnCardEvent(SPAWN_Z + 8, false);
    }
  }

  private createPrizeCard(
    x: number,
    z: number,
    slot: 'squad' | 'elite' | 'sniper' | 'heavy' | 'weapon' | 'buff' | 'hazard' | 'big' | 'tank'
  ): GateEntity {
    if (slot === 'elite') {
      const addVal = 1 + Math.min(3, Math.floor((this.currentStage + 1) / 2));
      return new GateEntity(this.scene, x, z, 'elite', this.computeDynamicCardHp(1.05), `🔥 +${addVal} ELITE`, addVal);
    }
    if (slot === 'sniper') {
      const addVal = 1 + (this.currentStage >= 3 ? 1 : 0);
      return new GateEntity(
        this.scene,
        x,
        z,
        'sniper',
        this.computeDynamicCardHp(1.18),
        `🎯 +${addVal} SNIPER${addVal > 1 ? 'S' : ''}`,
        addVal
      );
    }
    if (slot === 'heavy') {
      const addVal = 1 + (this.currentStage >= 4 ? 1 : 0);
      return new GateEntity(
        this.scene,
        x,
        z,
        'heavy',
        this.computeDynamicCardHp(1.32),
        `🚀 +${addVal} ARTILH.`,
        addVal
      );
    }
    if (slot === 'weapon') {
      const nextW = pickWeaponOffer(this.weapon, this.currentStage);
      const wDef = WEAPONS[nextW];
      const wCat = WEAPON_CATEGORIES[wDef.category];
      return new GateEntity(
        this.scene,
        x,
        z,
        'weapon',
        this.computeDynamicCardHp(1.24),
        `${wCat.icon} ${wDef.label}`,
        1,
        nextW
      );
    }
    if (slot === 'tank' && !this.hasTank) {
      return new GateEntity(this.scene, x, z, 'tank', this.computeDynamicCardHp(1.52), '🛡 BLINDADO', 1);
    }
    if (slot === 'big') {
      return new GateEntity(this.scene, x, z, 'mul', this.computeDynamicCardHp(1.72), '👥 ×2 EXÉRCITO', 2);
    }
    if (slot === 'buff') {
      const isFire = Math.random() < 0.5;
      return new GateEntity(
        this.scene,
        x,
        z,
        isFire ? 'fireRate' : 'damage',
        this.computeDynamicCardHp(isFire ? 1.02 : 1.12),
        isFire ? '⚡ +25% TIRO' : '🔥 +30% DANO',
        isFire ? 25 : 30
      );
    }
    if (slot === 'hazard') {
      const lossVal = 3 + this.currentStage;
      return new GateEntity(this.scene, x, z, 'hazard', this.computeDynamicCardHp(0.9), `💀 PERIGO -${lossVal}`, lossVal);
    }
    const addVal = 5 + this.currentStage;
    return new GateEntity(this.scene, x, z, 'squad', this.computeDynamicCardHp(0.92), `👥 +${addVal} SOLD.`, addVal);
  }

  private pickUnitCardSlot(): 'squad' | 'elite' | 'sniper' | 'heavy' {
    const r = Math.random();
    if (r < 0.34) return 'squad';
    if (r < 0.58) return 'elite';
    if (r < 0.80) return 'sniper';
    return 'heavy';
  }

  private spawnCardEvent(z: number, friendlyOpening: boolean): void {
    const leftFirst = Math.random() < 0.5;
    const xA = leftFirst ? -3.0 : 3.0;
    const xB = leftFirst ? 3.0 : -3.0;

    if (friendlyOpening) {
      // Varied opening: immediate unit card ahead, staggered weapon card behind!
      this.gates.push(this.createPrizeCard(xA, z, Math.random() < 0.5 ? 'elite' : 'squad'));
      this.gates.push(this.createPrizeCard(xB, z - 18, 'weapon'));
      return;
    }

    const patternRoll = Math.random();

    if (patternRoll < 0.30) {
      // Single card on one lane + enemy pack / explosive barrel on opposite lane
      const slotRoll = Math.random();
      const slot =
        slotRoll < 0.40
          ? this.pickUnitCardSlot()
          : slotRoll < 0.72
          ? 'weapon'
          : slotRoll < 0.86
          ? 'buff'
          : !this.hasTank
          ? 'tank'
          : 'big';
      this.gates.push(this.createPrizeCard(xA, z, slot));
      this.spawnZombiePack(z - 3, 8 + this.currentStage * 2, xB, 3.8);
      if (Math.random() < 0.45) {
        this.barrels.push(
          new BarrelEntity(
            this.scene,
            this.assets.barrel.scene,
            xB,
            z - 8,
            Math.max(24, Math.round(this.stageCfg.barrelBaseHp * 0.5)),
            'explosive',
            'EXPLOSÃO 💥',
            0,
            1.2
          )
        );
      }
    } else if (patternRoll < 0.65) {
      // Staggered / diagonal cards arriving at different timings
      const stagger = 15 + Math.random() * 8;
      const firstIsHazard = Math.random() < 0.25;
      this.gates.push(this.createPrizeCard(xA, z, firstIsHazard ? 'hazard' : this.pickUnitCardSlot()));
      const secondSlot =
        Math.random() < 0.46
          ? 'weapon'
          : !this.hasTank && Math.random() < 0.3
          ? 'tank'
          : Math.random() < 0.58
          ? this.pickUnitCardSlot()
          : 'big';
      this.gates.push(this.createPrizeCard(xB, z - stagger, secondSlot));

      if (Math.random() < 0.62) {
        this.spawnZombiePack(z - stagger * 0.5, 6 + this.currentStage, xA, 3.2);
      }
    } else if (patternRoll < 0.82) {
      // Solo CENTER spotlight high-value card with flanking enemies
      const centerSlot =
        Math.random() < 0.48
          ? 'weapon'
          : !this.hasTank && Math.random() < 0.38
          ? 'tank'
          : Math.random() < 0.5
          ? 'heavy'
          : 'big';
      this.gates.push(this.createPrizeCard(0, z, centerSlot));
      this.spawnZombiePack(z - 12, 6 + this.currentStage, -3.5, 2.2);
      this.spawnZombiePack(z - 12, 6 + this.currentStage, 3.5, 2.2);
    } else {
      // Occasional side-by-side dilemma pair (~18%) — sometimes two distinct weapon categories!
      const pairRoll = Math.random();
      if (pairRoll < 0.36) {
        const w1 = pickWeaponOffer(this.weapon, this.currentStage, 'long');
        const w2 = pickWeaponOffer(w1, this.currentStage, Math.random() < 0.5 ? 'sniper' : 'short');
        const c1 = WEAPON_CATEGORIES[WEAPONS[w1].category];
        const c2 = WEAPON_CATEGORIES[WEAPONS[w2].category];
        this.gates.push(
          new GateEntity(
            this.scene,
            xA,
            z,
            'weapon',
            this.computeDynamicCardHp(1.22),
            `${c1.icon} ${WEAPONS[w1].label}`,
            1,
            w1
          )
        );
        this.gates.push(
          new GateEntity(
            this.scene,
            xB,
            z,
            'weapon',
            this.computeDynamicCardHp(1.22),
            `${c2.icon} ${WEAPONS[w2].label}`,
            1,
            w2
          )
        );
      } else if (pairRoll < 0.62) {
        this.gates.push(this.createPrizeCard(xA, z, 'elite'));
        this.gates.push(this.createPrizeCard(xB, z, 'sniper'));
      } else if (pairRoll < 0.84) {
        this.gates.push(this.createPrizeCard(xA, z, 'hazard'));
        this.gates.push(this.createPrizeCard(xB, z, !this.hasTank ? 'tank' : 'heavy'));
      } else {
        this.gates.push(this.createPrizeCard(xA, z, 'buff'));
        this.gates.push(this.createPrizeCard(xB, z, 'big'));
      }
    }
  }

  private spawnBarrelAndDilemma(z: number): void {
    const leftSide = Math.random() < 0.5;
    const bx = leftSide ? -2.9 : 2.9;
    const ox = leftSide ? 2.9 : -2.9;

    const r = Math.random();
    if (r < 0.40) {
      const nextW = pickWeaponOffer(this.weapon, this.currentStage);
      const wCat = WEAPON_CATEGORIES[WEAPONS[nextW].category];
      this.barrels.push(
        new BarrelEntity(
          this.scene,
          this.assets.barrel.scene,
          bx,
          z,
          this.computeDynamicCardHp(1.08),
          'weapon',
          `${wCat.icon} ${WEAPONS[nextW].label}`,
          1,
          0.6,
          nextW
        )
      );
    } else if (r < 0.54 && !this.hasTank) {
      this.barrels.push(
        new BarrelEntity(this.scene, this.assets.barrel.scene, bx, z, this.computeDynamicCardHp(1.32), 'tank', 'BLINDADO 🛡', 1, 0.4)
      );
    } else if (r < 0.67) {
      this.barrels.push(
        new BarrelEntity(this.scene, this.assets.barrel.scene, bx, z, this.computeDynamicCardHp(1.0), 'sniper', '+1 SNIPER', 1, 0.7)
      );
    } else if (r < 0.80) {
      this.barrels.push(
        new BarrelEntity(this.scene, this.assets.barrel.scene, bx, z, this.computeDynamicCardHp(1.08), 'heavy', '+1 ARTILH.', 1, 0.6)
      );
    } else if (r < 0.90) {
      this.barrels.push(
        new BarrelEntity(this.scene, this.assets.barrel.scene, bx, z, this.computeDynamicCardHp(0.95), 'elite', '+2 ELITE', 2, 0.8)
      );
    } else {
      this.barrels.push(
        new BarrelEntity(this.scene, this.assets.barrel.scene, bx, z, this.computeDynamicCardHp(0.98), 'fireRate', '+25% TIRO', 25, 0.7)
      );
    }

    this.spawnZombiePack(z - 2, 9 + this.currentStage * 2, ox, 3.6);
  }

  private spawnZombiePack(centerZ: number, count: number, centerX: number, spreadX = 8.4): void {
    const progressScale = 1 + (this.elapsed / Math.max(1, this.stageCfg.durationSeconds)) * 0.45;
    for (let i = 0; i < count; i++) {
      const x = Math.max(-4.8, Math.min(4.8, centerX + (Math.random() - 0.5) * spreadX));
      const z = centerZ + (Math.random() - 0.5) * 10;
      const roll = Math.random();
      let variant: ZombieVariant = 'standard';
      let hp = this.stageCfg.zombieBaseHp * progressScale;
      let speed = this.stageCfg.zombieBaseSpeed + (Math.random() - 0.5) * 2.1;

      const cBrute = this.stageCfg.bruteChance;
      const cDrone = cBrute + this.stageCfg.droneChance;
      const cShield = cDrone + this.stageCfg.shieldChance;
      const cBomber = cShield + this.stageCfg.bomberChance;
      const cRunner = cBomber + this.stageCfg.runnerChance;

      if (roll < cBrute) {
        variant = 'brute';
        hp *= 3.8;
        speed *= 0.72;
      } else if (roll < cDrone) {
        variant = 'drone';
        hp *= 1.35;
        speed *= 1.15;
      } else if (roll < cShield) {
        variant = 'shield';
        hp *= 1.35;
        speed *= 0.86;
      } else if (roll < cBomber) {
        variant = 'bomber';
        hp *= 0.85;
        speed *= 1.24;
      } else if (roll < cRunner) {
        variant = 'runner';
        hp *= 0.65;
        speed *= 1.38;
      }
      this.zombies.spawn(x, z, hp, speed, variant);
    }
  }

  /* ==================== BOSS LOGIC ==================== */
  private enterBossPhase(): void {
    this.phase = 'boss';
    this.boss.spawn(this.stageCfg.bossHp, this.stageCfg.bossColor, this.stageCfg.bossAccent);
    this.bossSlamTimer = 3.0;
    this.bossSlamWarn = 0;
    this.bossMinionTimer = 4.6;
    this.bossBarrelTimer = 6.5;

    this.audio.playBossAlert();
    this.shake = 0.68;
    this.fovPunch = 4.0;
    this.shockwaves.spawn(0, -18, 12, this.stageCfg.bossAccent, 0.7);
    this.ui.bossName.textContent = this.stageCfg.bossName;
    this.ui.bossHud.classList.remove('hidden');
    this.showBanner('⚠️ CHEFÃO DETECTADO!', 'warn');
  }

  private updateBoss(dt: number): void {
    if (!this.boss.active) return;

    if (this.boss.z < -16) {
      this.boss.z += 12 * dt;
    } else {
      const targetX = Math.sin(this.elapsed * 0.95) * 2.7;
      this.boss.x += (targetX - this.boss.x) * Math.min(1, dt * 2.4);
    }

    if (this.bossSlamWarn > 0) {
      this.bossSlamWarn -= dt;
      const pct = 1 - Math.max(0, this.bossSlamWarn / 1.45);
      this.boss.setWarning(this.bossSlamLaneX, pct);
      if (this.bossSlamWarn <= 0) {
        this.boss.setWarning(0, 0);
        this.audio.playBossSlam();
        this.shake = 0.95;
        this.hitstopTimer = 0.04;
        this.fovPunch = 5.0;
        this.decals.spawn(this.bossSlamLaneX, SQUAD_Z - 1, 5.2, 0x111111, 6.0);
        this.shockwaves.spawn(this.bossSlamLaneX, SQUAD_Z - 1, 7.5, this.stageCfg.bossAccent, 0.55);
        this.particles.burst(this.bossSlamLaneX, 0.45, SQUAD_Z - 1, 32, this.stageCfg.bossAccent, 12.5, 0.36, 0.65);

        if (Math.abs(this.squadX - this.bossSlamLaneX) < 2.55) {
          const loss = Math.max(2, Math.floor(this.squadCount * 0.24));
          this.applySquadLoss(loss, this.squadX, SQUAD_Z);
          this.showBanner('IMPACTO DO CHEFÃO!', 'warn');
        }
        this.bossSlamTimer = Math.max(2.6, 4.3 - this.currentStage * 0.22);
      }
    } else {
      this.bossSlamTimer -= dt;
      if (this.bossSlamTimer <= 0 && this.boss.z >= -16) {
        this.bossSlamLaneX = Math.max(-2.9, Math.min(2.9, this.squadX));
        this.bossSlamWarn = 1.45;
      }
    }

    this.bossMinionTimer -= dt;
    if (this.bossMinionTimer <= 0) {
      this.spawnZombiePack(-28, 7 + this.currentStage, (Math.random() - 0.5) * 4, 7.4);
      this.bossMinionTimer = Math.max(3.8, 6.2 - this.currentStage * 0.25);
    }

    this.bossBarrelTimer -= dt;
    if (this.bossBarrelTimer <= 0) {
      const bx = this.bossSlamLaneX > 0 ? -2.9 : 2.9;
      const r = Math.random();
      const offeredW = pickWeaponOffer(this.weapon, this.currentStage);
      const offeredCat = WEAPON_CATEGORIES[WEAPONS[offeredW].category];
      const rewardKind =
        r < 0.38
          ? 'weapon'
          : r < 0.60
          ? 'heavy'
          : r < 0.80
          ? 'sniper'
          : 'elite';
      this.barrels.push(
        new BarrelEntity(
          this.scene,
          this.assets.barrel.scene,
          bx,
          -34,
          this.computeDynamicCardHp(0.95),
          rewardKind,
          rewardKind === 'weapon'
            ? `${offeredCat.icon} ${WEAPONS[offeredW].label}`
            : rewardKind === 'heavy'
            ? '+1 ARTILH.'
            : rewardKind === 'sniper'
            ? '+1 SNIPER'
            : '+2 ELITE',
          rewardKind === 'elite' ? 2 : 1,
          0.5,
          offeredW
        )
      );
      this.bossBarrelTimer = 8.2;
    }

    this.boss.update(dt, this.bossSlamWarn > 0 && this.bossSlamWarn < 0.45);
  }

  /* ==================== PER-CLASS TARGETING & SHOOTING ==================== */
  private hasTargetInRange(maxRange: number): boolean {
    const minZ = SQUAD_Z - maxRange;
    if (this.boss.active && this.boss.z >= minZ && this.boss.z <= SQUAD_Z + 1) return true;
    for (let i = 0; i < MAX_ZOMBIES; i++) {
      const z = this.zombies.items[i];
      if (z.state === 1 && z.z >= minZ && z.z <= SQUAD_Z + 1.5) return true;
    }
    for (const g of this.gates) {
      if (!g.broken && !g.resolved && g.z >= minZ && g.z <= SQUAD_Z + 0.5) return true;
    }
    for (const b of this.barrels) {
      if (!b.broken && b.z >= minZ && b.z <= SQUAD_Z + 1) return true;
    }
    return false;
  }

  private findSniperTarget(maxRange: number): SniperTarget | null {
    const minZ = SQUAD_Z - maxRange;
    if (this.boss.active && this.boss.z >= minZ && this.boss.z <= SQUAD_Z) {
      return { x: this.boss.x, y: 2.3, z: this.boss.z };
    }

    // Priority: brute > bomber > drone > shield > closest runner/standard
    let bestScore = -1;
    let best: SniperTarget | null = null;
    for (let i = 0; i < MAX_ZOMBIES; i++) {
      const z = this.zombies.items[i];
      if (z.state !== 1 || z.z < minZ || z.z > SQUAD_Z + 1) continue;
      const prio =
        z.variant === 'brute'
          ? 500
          : z.variant === 'bomber'
          ? 420
          : z.variant === 'drone'
          ? 360
          : z.variant === 'shield'
          ? 280
          : 150;
      const score = prio + z.z;
      if (score > bestScore) {
        bestScore = score;
        best = { x: z.x, y: z.variant === 'drone' ? z.y : z.variant === 'brute' ? 1.8 : 1.15, z: z.z };
      }
    }
    if (best) return best;

    let closestZ = -9999;
    for (const g of this.gates) {
      if (!g.broken && !g.resolved && g.z >= minZ && g.z <= SQUAD_Z && g.z > closestZ) {
        closestZ = g.z;
        best = { x: g.x, y: 1.5, z: g.z };
      }
    }
    for (const b of this.barrels) {
      if (!b.broken && b.z >= minZ && b.z <= SQUAD_Z && b.z > closestZ) {
        closestZ = b.z;
        best = { x: b.x, y: 1.1, z: b.z };
      }
    }
    return best;
  }

  private findArtilleryTarget(maxRange: number): SniperTarget | null {
    const minZ = SQUAD_Z - maxRange;
    if (this.boss.active && this.boss.z >= minZ && this.boss.z <= SQUAD_Z - 3) {
      return { x: this.boss.x, y: 0.2, z: this.boss.z };
    }

    // Find densest enemy cluster within range
    let bestScore = -1;
    let best: SniperTarget | null = null;
    for (let i = 0; i < MAX_ZOMBIES; i++) {
      const z = this.zombies.items[i];
      if (z.state !== 1 || z.z < minZ || z.z > SQUAD_Z - 4) continue;
      let neighbors = 0;
      for (let j = 0; j < MAX_ZOMBIES; j++) {
        const o = this.zombies.items[j];
        if (o.state !== 1) continue;
        const dx = o.x - z.x;
        const dz = o.z - z.z;
        if (dx * dx + dz * dz < 36) neighbors++;
      }
      const score = neighbors * 12 + (z.variant === 'brute' ? 18 : 0) + z.z * 0.25;
      if (score > bestScore) {
        bestScore = score;
        best = { x: z.x, y: 0.15, z: z.z };
      }
    }
    if (best) return best;

    // Fallback to nearest prize card or barrel
    let closestZ = -9999;
    for (const g of this.gates) {
      if (!g.broken && !g.resolved && g.z >= minZ && g.z <= SQUAD_Z - 3 && g.z > closestZ) {
        closestZ = g.z;
        best = { x: g.x, y: 0.2, z: g.z };
      }
    }
    for (const b of this.barrels) {
      if (!b.broken && b.z >= minZ && b.z <= SQUAD_Z - 3 && b.z > closestZ) {
        closestZ = b.z;
        best = { x: b.x, y: 0.2, z: b.z };
      }
    }
    return best;
  }

  private findHomingTarget(fromX: number, fromZ: number, maxRange: number): SniperTarget | null {
    const minZ = SQUAD_Z - maxRange;
    if (this.boss.active && this.boss.z < fromZ + 2 && this.boss.z >= minZ) {
      return { x: this.boss.x, y: 2.2, z: this.boss.z };
    }
    let bestScore = -9999;
    let best: SniperTarget | null = null;
    for (let i = 0; i < MAX_ZOMBIES; i++) {
      const z = this.zombies.items[i];
      if (z.state !== 1 || z.z > fromZ + 1.5 || z.z < minZ) continue;
      const d = Math.hypot(z.x - fromX, z.z - fromZ);
      const prio = z.variant === 'brute' ? 35 : z.variant === 'drone' ? 28 : z.variant === 'bomber' ? 20 : 0;
      const score = prio - d;
      if (score > bestScore) {
        bestScore = score;
        best = { x: z.x, y: z.variant === 'drone' ? z.y : 1.15, z: z.z };
      }
    }
    return best;
  }

  private fireSoldierWeaponVolley(isBurstFollowup = false): void {
    const count = this.roster.soldier;
    if (count <= 0) return;
    const upg = getAutoUpgradesForStage(this.currentStage);
    const dmgMult = upg.damageMultiplier * this.runDamageBuff;
    const wDef = WEAPONS[this.weapon];

    if (!this.hasTargetInRange(wDef.maxRange)) return;

    const maxOrigins =
      this.weapon === 'mortar'
        ? 2
        : this.weapon === 'rocket' || this.weapon === 'missile' || this.weapon === 'grenade'
        ? 3
        : this.weapon === 'railgun' || this.weapon === 'sniper'
        ? 4
        : this.weapon === 'flamethrower' || this.weapon === 'napalm'
        ? 5
        : 8;

    const origins = this.squadVisuals.getMuzzleWorldPositionsByClass('soldier', this.squadX, SQUAD_Z, maxOrigins);
    if (origins.length === 0) return;

    const scalePerOrigin = Math.min(4.8, count / origins.length);
    const baseDmg = wDef.damage * dmgMult * scalePerOrigin;
    const critChance = Math.min(0.95, UNIT_CLASSES.soldier.critChance + wDef.critBonus + upg.critBonus);
    const pierceCnt = wDef.pierceCount ?? (wDef.pierce ? 3 : 0);

    if (!isBurstFollowup && wDef.burstCount && wDef.burstCount > 1) {
      this.soldierBurstLeft = wDef.burstCount - 1;
      this.soldierBurstTimer = wDef.burstInterval ?? 0.08;
    }

    const isParabolic = wDef.bulletStyle === 'grenade' || wDef.bulletStyle === 'mortar';
    const isSniper = wDef.category === 'sniper';
    const artTarget = isParabolic ? this.findArtilleryTarget(wDef.maxRange) : null;
    const sniperTarget = isSniper ? this.findSniperTarget(wDef.maxRange) : null;

    for (const o of origins) {
      if (wDef.bulletStyle === 'tracer' && Math.random() < 0.45) {
        this.shells.spawn(o.x + 0.14, o.y, o.z + 0.4);
      }

      if (isParabolic) {
        // Compute ballistic velocity so shell arcs cleanly to target zone with ground warning ring!
        const gravity = wDef.gravity ?? 28;
        const arcH = wDef.arcHeight ?? 8;
        const tx = (artTarget ? artTarget.x : o.x) + (Math.random() - 0.5) * (this.weapon === 'mortar' ? 2.6 : 1.8);
        const tz = Math.min(
          SQUAD_Z - 6,
          Math.max(SPAWN_Z + 4, (artTarget ? artTarget.z : SQUAD_Z - 28) + (Math.random() - 0.5) * 2.4)
        );
        const launchY = this.weapon === 'mortar' ? o.y + 0.5 : o.y + 0.1;
        const peakY = Math.max(launchY + 2.5, launchY + arcH);
        const vy = Math.sqrt(2 * gravity * (peakY - launchY));
        const tUp = vy / gravity;
        const tDown = Math.sqrt((2 * Math.max(0.5, peakY - 0.1)) / gravity);
        const flightT = Math.max(0.45, tUp + tDown);
        const vx = (tx - o.x) / flightT;
        const vz = (tz - o.z) / flightT;
        const isCrit = Math.random() < critChance;
        const markerIdx = this.impactMarkers.alloc(
          tx,
          tz,
          wDef.aoeRadius * 0.9,
          this.weapon === 'mortar' ? 0xffb703 : 0xf97316
        );

        this.bullets.spawn({
          style: wDef.bulletStyle,
          x: o.x,
          y: launchY,
          z: o.z,
          vx,
          vy,
          vz,
          gravity,
          knockback: wDef.knockback ?? 0.9,
          markerIdx,
          damage: isCrit ? baseDmg * UNIT_CLASSES.soldier.critMultiplier : baseDmg,
          color: wDef.bulletColor,
          scale: wDef.bulletScale,
          pierceLeft: 0,
          aoeRadius: wDef.aoeRadius,
          maxLife: flightT + 1.2,
          ignoresShield: true,
          isCrit,
        });
        continue;
      }

      if (isSniper && sniperTarget) {
        const dx = sniperTarget.x - o.x;
        const dz = sniperTarget.z - o.z;
        const dist = Math.hypot(dx, dz) || 1;
        const jitter = (Math.random() - 0.5) * wDef.spreadAngle;
        const cosJ = Math.cos(jitter);
        const sinJ = Math.sin(jitter);
        const nx = (dx / dist) * cosJ - (dz / dist) * sinJ;
        const nz = (dx / dist) * sinJ + (dz / dist) * cosJ;
        const isCrit = Math.random() < critChance;
        this.bullets.spawn({
          style: wDef.bulletStyle,
          x: o.x,
          y: sniperTarget.y > 1.6 ? 1.55 : o.y,
          z: o.z,
          vx: nx * wDef.bulletSpeed,
          vz: nz * wDef.bulletSpeed,
          knockback: wDef.knockback ?? 0.7,
          damage: isCrit ? baseDmg * (wDef.id === 'railgun' ? 2.4 : 2.15) : baseDmg,
          color: wDef.bulletColor,
          scale: wDef.bulletScale,
          pierceLeft: pierceCnt,
          aoeRadius: wDef.aoeRadius,
          maxLife: wDef.maxLife,
          ignoresShield: true,
          isCrit,
        });
        continue;
      }

      for (let p = 0; p < wDef.projectilesPerShot; p++) {
        const spread =
          wDef.projectilesPerShot === 1
            ? (Math.random() - 0.5) * wDef.spreadAngle
            : (p / (wDef.projectilesPerShot - 1) - 0.5) * wDef.spreadAngle * 2;
        const isCrit = Math.random() < critChance;
        this.bullets.spawn({
          style: wDef.bulletStyle,
          x: o.x,
          y: wDef.bulletStyle === 'missile' ? o.y + 0.16 : o.y,
          z: o.z,
          vx: Math.sin(spread) * wDef.bulletSpeed,
          vy: wDef.bulletStyle === 'missile' ? 2.2 + Math.random() * 1.4 : 0,
          vz: -Math.cos(spread) * wDef.bulletSpeed,
          homingTurnRate: wDef.homingTurnRate ?? 0,
          knockback: wDef.knockback ?? 0.36,
          damage: isCrit ? baseDmg * UNIT_CLASSES.soldier.critMultiplier : baseDmg,
          color: wDef.bulletColor,
          scale: wDef.bulletScale,
          pierceLeft: pierceCnt,
          aoeRadius: wDef.aoeRadius,
          maxLife: wDef.maxLife,
          ignoresShield: wDef.ignoresShield,
          isCrit,
        });
      }
    }

    this.squadVisuals.triggerClassRecoil('soldier', isSniper ? 0.95 : 0.65);
    this.audio.playShot(this.weapon);
  }

  private fireClassVolley(cls: UnitClass): void {
    const count = this.roster[cls];
    if (count <= 0) return;
    const upg = getAutoUpgradesForStage(this.currentStage);
    const dmgMult = upg.damageMultiplier * this.runDamageBuff;

    if (cls === 'soldier') {
      this.fireSoldierWeaponVolley(false);
      return;
    }

    const def = UNIT_CLASSES[cls];

    if (cls === 'elite') {
      if (!this.hasTargetInRange(def.maxRange)) return;
      const origins = this.squadVisuals.getMuzzleWorldPositionsByClass('elite', this.squadX, SQUAD_Z, 4);
      if (origins.length === 0) return;
      const scalePerOrigin = Math.min(4.0, count / origins.length);
      const baseDmg = def.baseDamage * dmgMult * scalePerOrigin;
      const critChance = Math.min(0.9, def.critChance + upg.critBonus);
      const useFlame = this.weapon === 'flamethrower';

      for (const o of origins) {
        for (let p = 0; p < def.projectilesPerShot; p++) {
          const spread = (p / (def.projectilesPerShot - 1) - 0.5) * def.spreadAngle * 2;
          const isCrit = Math.random() < critChance;
          this.bullets.spawn({
            style: useFlame ? 'flame' : 'tracer',
            x: o.x,
            y: o.y,
            z: o.z,
            vx: Math.sin(spread) * (useFlame ? 38 : def.bulletSpeed),
            vz: -Math.cos(spread) * (useFlame ? 38 : def.bulletSpeed),
            damage: isCrit ? baseDmg * def.critMultiplier : baseDmg,
            color: def.bulletColor,
            scale: useFlame ? [0.5, 0.5, 0.55] : def.bulletScale,
            pierceLeft: useFlame ? 2 : 0,
            aoeRadius: 0,
            maxLife: useFlame ? 0.85 : 0.7,
            ignoresShield: useFlame,
            isCrit,
          });
        }
      }
      this.squadVisuals.triggerClassRecoil('elite', 0.8);
      this.audio.playShot(useFlame ? 'flamethrower' : 'shotgun');
      return;
    }

    if (cls === 'sniper') {
      const target = this.findSniperTarget(def.maxRange);
      if (!target) return;
      const origins = this.squadVisuals.getMuzzleWorldPositionsByClass('sniper', this.squadX, SQUAD_Z, 4);
      if (origins.length === 0) return;
      const scalePerOrigin = Math.min(4.0, count / origins.length);
      const baseDmg = def.baseDamage * dmgMult * scalePerOrigin;
      const critChance = Math.min(0.95, def.critChance + upg.critBonus);

      for (const o of origins) {
        const dx = target.x - o.x;
        const dz = target.z - o.z;
        const dist = Math.hypot(dx, dz) || 1;
        const isCrit = Math.random() < critChance;
        this.bullets.spawn({
          style: 'beam',
          x: o.x,
          y: target.y > 1.6 ? 1.55 : o.y,
          z: o.z,
          vx: (dx / dist) * def.bulletSpeed,
          vz: (dz / dist) * def.bulletSpeed,
          damage: isCrit ? baseDmg * def.critMultiplier : baseDmg,
          color: def.bulletColor,
          scale: def.bulletScale,
          pierceLeft: def.pierceCount,
          aoeRadius: 0,
          maxLife: 0.75,
          ignoresShield: true,
          isCrit,
        });
      }
      this.squadVisuals.triggerClassRecoil('sniper', 1.0);
      this.audio.playSniperShot();
      return;
    }

    if (cls === 'heavy') {
      if (!this.hasTargetInRange(def.maxRange)) return;
      const origins = this.squadVisuals.getMuzzleWorldPositionsByClass('heavy', this.squadX, SQUAD_Z, 3);
      if (origins.length === 0) return;
      const scalePerOrigin = Math.min(4.0, count / origins.length);
      const baseDmg = def.baseDamage * dmgMult * scalePerOrigin;
      const critChance = Math.min(0.85, def.critChance + upg.critBonus);

      for (const o of origins) {
        const spread = (Math.random() - 0.5) * def.spreadAngle;
        const isCrit = Math.random() < critChance;
        this.bullets.spawn({
          style: 'rocket',
          x: o.x,
          y: o.y + 0.08,
          z: o.z,
          vx: Math.sin(spread) * def.bulletSpeed,
          vz: -Math.cos(spread) * def.bulletSpeed,
          damage: isCrit ? baseDmg * def.critMultiplier : baseDmg,
          color: def.bulletColor,
          scale: def.bulletScale,
          pierceLeft: 0,
          aoeRadius: def.aoeRadius,
          maxLife: 1.55,
          ignoresShield: true,
          isCrit,
        });
      }
      this.squadVisuals.triggerClassRecoil('heavy', 0.95);
      this.audio.playHeavyShot();
    }
  }

  private fireTankCannon(): void {
    if (!this.hasTank || this.squadCount <= 0) return;
    if (!this.hasTargetInRange(88)) return;
    const upg = getAutoUpgradesForStage(this.currentStage);
    const dmg = (55 + this.currentStage * 14) * upg.damageMultiplier * this.runDamageBuff;
    this.bullets.spawn({
      style: 'rocket',
      x: this.squadX,
      y: 1.42,
      z: SQUAD_Z - 3.3,
      vx: 0,
      vz: -60,
      damage: dmg,
      color: 0xffd447,
      scale: [0.42, 0.42, 1.42],
      pierceLeft: 0,
      aoeRadius: 3.8,
      maxLife: 2.0,
      ignoresShield: true,
      isCrit: false,
    });
    this.squadVisuals.triggerTankRecoil();
    this.audio.playHeavyShot();
  }

  private triggerAoE(
    x: number,
    z: number,
    radius: number,
    damage: number,
    color: number,
    bigHitstop = false
  ): void {
    this.shockwaves.spawn(x, z, radius * 1.15, color, 0.5);
    this.decals.spawn(x, z, radius * 0.92, 0x161616, 5.5);
    this.clouds.burst(x, 0.85, z, bigHitstop ? 1.55 : 0.95);
    this.particles.burst(x, 0.9, z, 18, color, 10.5, 0.28, 0.52);
    this.shake = Math.min(1.0, this.shake + (bigHitstop ? 0.55 : 0.36));
    if (bigHitstop) {
      this.hitstopTimer = Math.max(this.hitstopTimer, 0.036);
      this.fovPunch = Math.min(8, this.fovPunch + 3.2);
    }

    const rSq = radius * radius;
    for (let j = 0; j < MAX_ZOMBIES; j++) {
      const zom = this.zombies.items[j];
      if (zom.state !== 1) continue;
      const dx = zom.x - x;
      const dz = zom.z - z;
      if (dx * dx + dz * dz <= rSq) {
        zom.hp -= damage;
        zom.shieldHp = 0;
        zom.hitFlash = 0.09;
        zom.knockbackZ = 1.0;
        if (zom.hp <= 0) {
          this.killZombie(j);
        }
      }
    }

    if (this.boss.active) {
      const bdx = this.boss.x - x;
      const bdz = this.boss.z - z;
      if (bdx * bdx + bdz * bdz <= (radius + 2.8) * (radius + 2.8)) {
        this.boss.hp -= damage * 0.65;
        this.boss.flashHit();
        if (this.boss.hp <= 0) this.triggerVictory();
      }
    }
  }

  private killZombie(index: number): void {
    const zom = this.zombies.items[index];
    if (zom.state !== 1) return;

    this.kills++;
    this.combo++;
    this.comboTimer = 2.6;
    if (this.combo % 25 === 0) {
      this.audio.playComboChime(this.combo);
      this.showBanner(`🔥 COMBO ${this.combo}×!`, 'gold');
    }

    if (this.airstrikeCharge < AIRSTRIKE_CHARGE_KILLS) {
      this.airstrikeCharge = Math.min(AIRSTRIKE_CHARGE_KILLS, this.airstrikeCharge + 1);
      if (this.airstrikeCharge === AIRSTRIKE_CHARGE_KILLS) {
        this.showBanner('✈️ ATAQUE AÉREO PRONTO!', 'gold');
        this.audio.playGateFlipBlue();
      }
    }

    const hitY = zom.variant === 'drone' ? zom.y || 2.05 : 0.72 * zom.scale;
    if (zom.variant !== 'drone') {
      this.decals.spawn(zom.x, zom.z, 1.05 * zom.scale, zom.variant === 'brute' ? 0x3b0764 : 0x166534, 3.6);
    }
    this.particles.burst(
      zom.x,
      hitY,
      zom.z,
      zom.variant === 'brute' ? 14 : zom.variant === 'drone' ? 10 : 6,
      zom.baseColor,
      7.5,
      0.24 * zom.scale,
      0.44
    );

    if (zom.variant === 'bomber') {
      this.zombies.deactivate(index);
      this.audio.playExplosion();
      this.triggerAoE(zom.x, zom.z, 5.2, this.stageCfg.zombieBaseHp * 5.5, 0xff5a1f, true);
      this.spawnPopup(zom.x, 2.0, zom.z, 'KABOOM!', 'gold');
    } else if (zom.variant === 'drone') {
      this.clouds.burst(zom.x, hitY, zom.z, 0.7);
      this.zombies.startDying(index);
    } else {
      this.zombies.startDying(index);
    }
  }

  private addUnits(unitClass: UnitClass, delta: number, worldX: number, worldZ: number): void {
    const room = Math.max(0, MAX_SQUAD_COUNT - this.squadCount);
    const actual = Math.min(room, Math.max(0, Math.round(delta)));
    if (actual <= 0) return;

    this.roster[unitClass] += actual;
    if (this.squadCount > this.maxSquadReached) this.maxSquadReached = this.squadCount;
    const def = UNIT_CLASSES[unitClass];
    const plural =
      unitClass === 'soldier'
        ? actual === 1
          ? 'SOLDADO'
          : 'SOLDADOS'
        : unitClass === 'elite'
        ? 'ELITE'
        : unitClass === 'sniper'
        ? actual === 1
          ? 'SNIPER'
          : 'SNIPERS'
        : actual === 1
        ? 'ARTILHEIRO'
        : 'ARTILHEIROS';

    this.audio.playUnitRecruit();
    this.shockwaves.spawn(this.squadX, SQUAD_Z, 4.4, def.accentColor, 0.42);
    this.particles.burst(this.squadX, 1.1, SQUAD_Z, 12, def.accentColor, 7.5, 0.22, 0.45);
    this.spawnPopup(worldX, 2.6, worldZ, `+${actual} ${plural}!`, unitClass === 'heavy' ? 'gold' : unitClass === 'sniper' ? 'cyan' : 'pos');
    this.bumpSquadBadge();
    this.pulseClassChip(unitClass, 'gain');
  }

  private applySquadLoss(amount: number, worldX: number, worldZ: number): void {
    if (this.squadCount <= 0) return;

    // Frontline order: Elite (toughness 2) -> Soldier (1) -> Heavy (2) -> Sniper (1)
    const lossOrder: UnitClass[] = ['elite', 'soldier', 'heavy', 'sniper'];
    const lostByClass: Record<UnitClass, number> = { soldier: 0, elite: 0, sniper: 0, heavy: 0 };
    let damageLeft = Math.max(1, Math.round(amount));
    let totalLost = 0;

    while (damageLeft > 0 && this.squadCount > 0) {
      const frontCls = lossOrder.find((c) => this.roster[c] > 0);
      if (!frontCls) break;
      const toughness = UNIT_CLASSES[frontCls].toughness;
      this.frontToughnessBuffer += damageLeft;
      if (this.frontToughnessBuffer >= toughness) {
        const unitsLost = Math.min(this.roster[frontCls], Math.floor(this.frontToughnessBuffer / toughness));
        this.frontToughnessBuffer -= unitsLost * toughness;
        damageLeft = 0;
        this.roster[frontCls] -= unitsLost;
        lostByClass[frontCls] += unitsLost;
        totalLost += unitsLost;
        this.pulseClassChip(frontCls, 'loss');
      } else {
        damageLeft = 0;
      }
    }

    if (totalLost > 0) {
      this.squadVisuals.triggerCasualty(this.squadX, SQUAD_Z, totalLost);
      this.audio.playSoldierLost();
      this.vignetteTimer = 0.42;
      this.ui.damageVignette.classList.add('active');
      this.shake = Math.min(0.95, this.shake + 0.35);
      this.bumpSquadBadge();

      const parts: string[] = [];
      for (const c of UNIT_CLASS_ORDER) {
        if (lostByClass[c] > 0) parts.push(`-${lostByClass[c]} ${UNIT_CLASSES[c].shortLabel}`);
      }
      this.spawnPopup(worldX, 2.55, worldZ, parts.join(' '), 'neg');
      this.particles.burst(this.squadX, 0.9, SQUAD_Z, Math.min(18, totalLost * 4), 0xff4f6d, 6.5, 0.22, 0.45);
    } else {
      // Elite armor absorbed the hit!
      this.spawnPopup(worldX, 2.4, worldZ, 'BLINDADO!', 'cyan');
      this.particles.burst(this.squadX, 1.1, SQUAD_Z, 8, 0xf97316, 5.5, 0.18, 0.32);
    }

    if (this.squadCount <= 0 && (this.phase === 'playing' || this.phase === 'boss')) {
      this.triggerDefeat();
    }
  }

  private breakBarrel(barrel: BarrelEntity): void {
    if (barrel.rewardKind === 'explosive') {
      this.audio.playExplosion();
      const blastDmg = this.stageCfg.zombieBaseHp * 9 + 180;
      this.triggerAoE(barrel.x, barrel.z, 8.2, blastDmg, 0xff5a1f, true);
      this.spawnPopup(barrel.x, 2.3, barrel.z, 'BOOM!', 'gold');
      this.showBanner('EXPLOSÃO EM CADEIA!', 'gold');
    } else if (barrel.rewardKind === 'weapon' && barrel.weaponReward) {
      this.audio.playBarrelBreak();
      this.shockwaves.spawn(barrel.x, barrel.z, 4.2, 0xffd447, 0.38);
      this.particles.burst(barrel.x, 1.2, barrel.z, 22, 0xffd447, 9.5, 0.28, 0.55);
      this.weapon = barrel.weaponReward;
      this.soldierBurstLeft = 0;
      this.soldierBurstTimer = 0;
      this.squadVisuals.setWeapon(this.weapon);
      const wDef = WEAPONS[this.weapon];
      const wCat = WEAPON_CATEGORIES[wDef.category];
      this.spawnPopup(barrel.x, 2.3, barrel.z, `${wCat.icon} ${wDef.label}!`, 'gold');
      this.showBanner(`${wCat.shortLabel} • ${wDef.label} EQUIPADA!`, 'gold');
    } else if (barrel.rewardKind === 'tank') {
      this.audio.playBarrelBreak();
      this.shockwaves.spawn(barrel.x, barrel.z, 5.2, 0x38bdf8, 0.45);
      this.particles.burst(barrel.x, 1.2, barrel.z, 26, 0x38bdf8, 10.5, 0.3, 0.6);
      this.hasTank = true;
      this.spawnPopup(barrel.x, 2.4, barrel.z, 'BLINDADO!', 'cyan');
      this.showBanner('VEÍCULO BLINDADO ATIVO!', 'gold');
    } else if (barrel.rewardKind === 'fireRate') {
      this.audio.playBarrelBreak();
      this.shockwaves.spawn(barrel.x, barrel.z, 4.0, 0xa855f7, 0.36);
      this.particles.burst(barrel.x, 1.2, barrel.z, 18, 0xa855f7, 8, 0.26, 0.5);
      this.runFireRateBuff = Math.min(2.6, this.runFireRateBuff + barrel.rewardValue / 100);
      this.spawnPopup(barrel.x, 2.3, barrel.z, `+${barrel.rewardValue}% TIRO!`, 'cyan');
    } else if (barrel.rewardKind === 'elite' || barrel.rewardKind === 'sniper' || barrel.rewardKind === 'heavy') {
      this.audio.playBarrelBreak();
      this.addUnits(barrel.rewardKind, barrel.rewardValue, barrel.x, barrel.z);
    } else {
      this.audio.playBarrelBreak();
      this.addUnits('soldier', barrel.rewardValue, barrel.x, barrel.z);
    }
  }

  private claimCardReward(card: GateEntity): void {
    const colors = card.getCardColors();
    this.shockwaves.spawn(card.x, card.z, 5.8, colors.trim, 0.48);
    this.particles.burst(card.x, 1.9, card.z, 28, colors.trim, 11, 0.32, 0.6);
    this.fovPunch = Math.min(7, this.fovPunch + 2.2);

    if (card.kind === 'hazard') {
      this.audio.playGateFlipBlue();
      this.addUnits('soldier', 3, card.x, card.z);
      this.showBanner('PERIGO DESTRUÍDO! +3 SOLD.', '');
    } else if (card.kind === 'squad') {
      this.addUnits('soldier', card.rewardValue, card.x, card.z);
    } else if (card.kind === 'elite' || card.kind === 'sniper' || card.kind === 'heavy') {
      this.addUnits(card.kind, card.rewardValue, card.x, card.z);
      this.showBanner(`${UNIT_CLASSES[card.kind].icon} +${card.rewardValue} ${UNIT_CLASSES[card.kind].label}!`, card.kind === 'heavy' ? 'gold' : '');
    } else if (card.kind === 'mul') {
      this.audio.playGateFlipBlue();
      // Multiply each class proportionally up to MAX_SQUAD_COUNT
      let addedAny = false;
      for (const cls of UNIT_CLASS_ORDER) {
        const extra = this.roster[cls] * (card.rewardValue - 1);
        if (extra > 0) {
          this.addUnits(cls, extra, card.x, card.z);
          addedAny = true;
        }
      }
      if (addedAny) this.showBanner(`EXÉRCITO ×${card.rewardValue}!`, 'gold');
    } else if (card.kind === 'weapon' && card.weaponReward) {
      this.audio.playBarrelBreak();
      this.weapon = card.weaponReward;
      this.soldierBurstLeft = 0;
      this.soldierBurstTimer = 0;
      this.squadVisuals.setWeapon(this.weapon);
      const wDef = WEAPONS[this.weapon];
      const wCat = WEAPON_CATEGORIES[wDef.category];
      this.spawnPopup(card.x, 2.5, card.z, `${wCat.icon} ${wDef.label}!`, 'gold');
      this.showBanner(`${wCat.shortLabel} • ${wDef.label} EQUIPADA!`, 'gold');
    } else if (card.kind === 'tank') {
      this.audio.playBarrelBreak();
      this.hasTank = true;
      this.spawnPopup(card.x, 2.5, card.z, 'BLINDADO!', 'cyan');
      this.showBanner('VEÍCULO BLINDADO ATIVO!', 'gold');
    } else if (card.kind === 'fireRate') {
      this.audio.playBarrelBreak();
      this.runFireRateBuff = Math.min(2.6, this.runFireRateBuff + card.rewardValue / 100);
      this.spawnPopup(card.x, 2.5, card.z, `+${card.rewardValue}% TIRO!`, 'cyan');
      this.showBanner(`+${card.rewardValue}% CADÊNCIA!`, '');
    } else if (card.kind === 'damage') {
      this.audio.playBarrelBreak();
      this.runDamageBuff = Math.min(3.5, this.runDamageBuff + card.rewardValue / 100);
      this.spawnPopup(card.x, 2.5, card.z, `+${card.rewardValue}% DANO!`, 'gold');
      this.showBanner(`+${card.rewardValue}% DANO!`, 'gold');
    }
  }

  private handleUnbrokenCardArrival(card: GateEntity): void {
    if (card.resolved || card.broken) return;
    card.resolved = true;

    const overlapsSquad = Math.abs(this.squadX - card.x) < card.halfWidth + 0.9;
    if (card.kind === 'hazard') {
      if (overlapsSquad) {
        this.audio.playGatePass(false);
        this.shockwaves.spawn(card.x, card.z, 5.2, 0xff2e4c, 0.45);
        this.particles.burst(card.x, 1.6, card.z, 24, 0xff2e4c, 10, 0.3, 0.55);
        this.applySquadLoss(card.rewardValue, card.x, card.z);
        this.shake = Math.min(0.85, this.shake + 0.42);
      }
    } else if (overlapsSquad) {
      this.spawnPopup(card.x, 2.4, card.z, 'PERDEU!', 'neg');
      this.particles.burst(card.x, 1.5, card.z, 10, 0x94a3b8, 6, 0.2, 0.4);
    }
  }

  private triggerVictory(): void {
    this.phase = 'victory';
    this.audio.playVictory();
    this.audio.playExplosion();
    this.hitstopTimer = 0.06;
    this.fovPunch = 6.5;
    this.shockwaves.spawn(this.boss.x, this.boss.z, 14, 0xffbe0b, 0.85);
    this.particles.burst(this.boss.x, 3.2, this.boss.z, 60, 0xffbe0b, 16, 0.48, 0.95);
    this.particles.burst(this.boss.x, 2.4, this.boss.z, 45, 0xff4b3e, 14, 0.42, 0.85);
    this.boss.hide();
    this.squadVisuals.updateSniperLasers(null);
    this.ui.bossHud.classList.add('hidden');
    this.ui.squadBadge.classList.add('hidden');
    this.ui.squadRosterBar.classList.add('hidden');
    this.ui.btnAirstrike.classList.add('hidden');

    const completedStage = this.currentStage;
    const unlockedItems = getNewlyUnlockedSummary(completedStage);

    this.currentStage = completedStage + 1;
    this.saveStage(this.currentStage);

    this.ui.victoryTitle.textContent = `FASE ${completedStage} CONCLUÍDA!`;
    this.ui.statKills.textContent = String(this.kills);
    this.ui.statMaxSquad.textContent = String(this.maxSquadReached);
    this.ui.victoryUpgradesList.innerHTML = '';
    for (const item of unlockedItems) {
      const li = document.createElement('li');
      li.textContent = item;
      this.ui.victoryUpgradesList.appendChild(li);
    }
    this.ui.victoryScreen.classList.remove('hidden');
  }

  private triggerDefeat(): void {
    this.phase = 'defeat';
    this.audio.playDefeat();
    this.squadVisuals.updateSniperLasers(null);
    this.ui.bossHud.classList.add('hidden');
    this.ui.squadBadge.classList.add('hidden');
    this.ui.squadRosterBar.classList.add('hidden');
    this.ui.btnAirstrike.classList.add('hidden');

    const pct = Math.min(100, Math.round((this.elapsed / this.stageCfg.durationSeconds) * 100));
    this.ui.defeatProgress.textContent = `${pct}%`;
    this.ui.defeatKills.textContent = String(this.kills);
    this.ui.defeatScreen.classList.remove('hidden');
  }

  /* ==================== MAIN UPDATE LOOP ==================== */
  private loop = (now: number): void => {
    this.rafId = requestAnimationFrame(this.loop);
    const rawDt = (now - this.lastFrameTime) / 1000;
    this.lastFrameTime = now;
    const dt = Math.min(0.05, Math.max(0.001, rawDt));

    if (this.phase === 'paused') {
      this.composer.render();
      return;
    }

    if (this.hitstopTimer > 0) {
      this.hitstopTimer = Math.max(0, this.hitstopTimer - dt);
      this.composer.render();
      return;
    }

    const timeScale = this.slowMoTimer > 0 ? 0.35 : 1;
    if (this.slowMoTimer > 0) this.slowMoTimer = Math.max(0, this.slowMoTimer - dt);
    const simDt = dt * timeScale;

    this.world.update(dt);

    if (this.phase === 'menu') {
      this.squadVisuals.update(dt, 0);
      this.zombies.updateVisuals(dt * 0.45);
      for (const g of this.gates) g.update(dt, 0);
      this.camera.position.set(Math.sin(now * 0.00038) * 1.4, 10.6, 20.6);
      this.camera.lookAt(0, 1.25, -10);
      this.composer.render();
      return;
    }

    if (this.phase === 'victory' || this.phase === 'defeat') {
      this.particles.update(dt);
      this.clouds.update(dt);
      this.shockwaves.update(dt);
      this.shells.update(dt);
      this.decals.update(dt);
      this.squadVisuals.update(dt, 0);
      this.composer.render();
      return;
    }

    if (this.vignetteTimer > 0) {
      this.vignetteTimer -= dt;
      if (this.vignetteTimer <= 0) this.ui.damageVignette.classList.remove('active');
    }

    if (this.comboTimer > 0) {
      this.comboTimer -= dt;
      if (this.comboTimer <= 0) this.combo = 0;
    }

    const keyDir = (this.keysRight ? 1 : 0) - (this.keysLeft ? 1 : 0);
    if (keyDir !== 0) {
      this.targetSquadX = Math.max(
        -SQUAD_CLAMP_X,
        Math.min(SQUAD_CLAMP_X, this.targetSquadX + keyDir * 9.8 * dt)
      );
    }

    const prevX = this.squadX;
    this.squadX += (this.targetSquadX - this.squadX) * Math.min(1, dt * 16);
    const strafeVel = (this.squadX - prevX) / Math.max(0.001, dt);
    const tilt = Math.max(-0.1, Math.min(0.1, -strafeVel * 0.009));

    this.squadVisuals.setRosterState(this.squadX, SQUAD_Z, this.roster, this.hasTank, tilt);
    this.squadVisuals.update(simDt, strafeVel);

    // Update sniper laser sight lock-on every frame (also for soldiers carrying sniper weapons)
    const squadHasSniperW = WEAPONS[this.weapon].category === 'sniper';
    const sniperRange = squadHasSniperW
      ? Math.max(UNIT_CLASSES.sniper.maxRange, WEAPONS[this.weapon].maxRange)
      : UNIT_CLASSES.sniper.maxRange;
    const sniperTarget =
      this.roster.sniper > 0 || (this.roster.soldier > 0 && squadHasSniperW)
        ? this.findSniperTarget(sniperRange)
        : null;
    this.squadVisuals.updateSniperLasers(sniperTarget);

    if (this.phase === 'playing') {
      this.elapsed += simDt;
      this.spawnTimer -= simDt;
      if (this.spawnTimer <= 0 && this.elapsed < this.stageCfg.durationSeconds - 2.0) {
        this.runStageSpawner();
        this.spawnTimer = this.stageCfg.spawnInterval;
      }
      if (this.elapsed >= this.stageCfg.durationSeconds) {
        this.enterBossPhase();
      }
    } else if (this.phase === 'boss') {
      this.elapsed += simDt;
      this.updateBoss(simDt);
    }

    // Independent auto-fire cadence per unit class!
    const upg = getAutoUpgradesForStage(this.currentStage);
    const frMult = upg.fireRateMultiplier * this.runFireRateBuff;

    if (this.soldierBurstLeft > 0 && this.roster.soldier > 0) {
      this.soldierBurstTimer -= simDt;
      if (this.soldierBurstTimer <= 0) {
        this.soldierBurstLeft--;
        this.fireSoldierWeaponVolley(true);
        this.soldierBurstTimer = WEAPONS[this.weapon].burstInterval ?? 0.08;
      }
    }

    for (const cls of UNIT_CLASS_ORDER) {
      if (this.roster[cls] <= 0) continue;
      this.shootTimers[cls] -= simDt;
      if (this.shootTimers[cls] <= 0) {
        const baseRate = cls === 'soldier' ? WEAPONS[this.weapon].fireRate : UNIT_CLASSES[cls].fireRate;
        this.fireClassVolley(cls);
        this.shootTimers[cls] = 1 / Math.max(0.4, baseRate * frMult);
      }
    }

    if (this.hasTank) {
      this.tankShootTimer -= simDt;
      if (this.tankShootTimer <= 0) {
        this.fireTankCannon();
        this.tankShootTimer = 0.88 / Math.max(1, frMult * 0.85);
      }
    }

    this.airstrike.update(simDt, (bx, bz) => {
      this.audio.playExplosion();
      this.triggerAoE(bx, bz, 8.8, this.stageCfg.zombieBaseHp * 16 + 320, 0xff5a1f, true);
    });

    this.updateBullets(simDt);
    this.impactMarkers.update(now * 0.001);

    for (let i = this.gates.length - 1; i >= 0; i--) {
      const g = this.gates[i];
      g.update(simDt, this.stageCfg.gateSpeed);
      if (!g.resolved && !g.broken && g.z >= SQUAD_Z - 1.0) {
        this.handleUnbrokenCardArrival(g);
      }
      if (g.broken || g.resolved || g.z > DESPAWN_Z) {
        g.dispose(this.scene);
        this.gates.splice(i, 1);
      }
    }

    for (let i = this.barrels.length - 1; i >= 0; i--) {
      const b = this.barrels[i];
      b.update(simDt, this.stageCfg.barrelSpeed, this.particles);
      if (!b.broken && Math.abs(b.z - SQUAD_Z) < 1.65 && Math.abs(b.x - this.squadX) < 1.95) {
        b.broken = true;
        if (b.rewardKind === 'explosive') {
          this.audio.playExplosion();
          this.triggerAoE(b.x, b.z, 6.5, this.stageCfg.zombieBaseHp * 7, 0xff5a1f, true);
          this.applySquadLoss(Math.max(2, Math.floor(this.squadCount * 0.22)), b.x, b.z);
        } else {
          this.applySquadLoss(Math.max(1, Math.floor(this.squadCount * 0.14)), b.x, b.z);
        }
        this.shake = Math.min(0.85, this.shake + 0.45);
      }
      if (b.broken || b.z > DESPAWN_Z) {
        b.dispose(this.scene);
        this.barrels.splice(i, 1);
      }
    }

    for (let i = 0; i < MAX_ZOMBIES; i++) {
      const z = this.zombies.items[i];
      if (z.state !== 1) continue;
      z.z += (z.speed - z.knockbackZ * 6.5) * simDt;

      const dz = SQUAD_Z - z.z;
      if (dz < 16 && dz > -2) {
        const dx = this.squadX - z.x;
        z.x += Math.sign(dx) * Math.min(Math.abs(dx), 2.5 * simDt);
      }

      if (z.z >= SQUAD_Z - 1.1 && z.z <= SQUAD_Z + 1.4 && Math.abs(z.x - this.squadX) < 1.75 + z.radius) {
        if (z.variant === 'bomber') {
          this.zombies.deactivate(i);
          this.audio.playExplosion();
          this.triggerAoE(z.x, z.z, 4.5, this.stageCfg.zombieBaseHp * 4, 0xff4500, true);
          this.applySquadLoss(Math.max(2, Math.floor(this.squadCount * 0.18)), z.x, z.z);
        } else {
          const loss = z.variant === 'brute' ? 3 : z.variant === 'shield' ? 2 : z.variant === 'drone' ? 2 : 1;
          this.zombies.deactivate(i);
          this.applySquadLoss(loss, z.x, z.z);
        }
        continue;
      }

      if (z.z > DESPAWN_Z) {
        this.zombies.deactivate(i);
      }
    }

    this.zombies.updateVisuals(simDt);
    this.bullets.updateVisuals();
    this.shells.update(simDt);
    this.decals.update(simDt);
    this.particles.update(simDt);
    this.clouds.update(simDt);
    this.shockwaves.update(simDt);

    if (this.fovPunch > 0.01) {
      this.fovPunch *= Math.max(0, 1 - dt * 6.5);
      this.camera.fov = this.baseFov + this.fovPunch;
      this.camera.updateProjectionMatrix();
    } else if (this.camera.fov !== this.baseFov) {
      this.camera.fov = this.baseFov;
      this.camera.updateProjectionMatrix();
    }

    const camTargetX = this.squadX * 0.24;
    this.camera.position.x += (camTargetX - this.camera.position.x) * Math.min(1, dt * 7);
    let shakeX = 0;
    let shakeY = 0;
    if (this.shake > 0) {
      this.shake = Math.max(0, this.shake - dt * 2.8);
      shakeX = (Math.random() - 0.5) * this.shake * 0.85;
      shakeY = (Math.random() - 0.5) * this.shake * 0.65;
    }
    this.camera.position.set(this.camera.position.x + shakeX, 10.6 + shakeY, 20.6);
    this.camera.lookAt(this.squadX * 0.14, 1.25, -10);

    this.updateHUD();
    this.updateSquadBadgePosition();
    this.composer.render();
  };

  private updateBullets(dt: number): void {
    for (let i = 0; i < MAX_BULLETS; i++) {
      const b = this.bullets.items[i];
      if (!b.active) continue;

      b.prevZ = b.z;

      // Homing missile steering toward strongest/closest target ahead
      if (b.homingTurnRate > 0) {
        const tgt = this.findHomingTarget(b.x, b.z, 96);
        if (tgt) {
          const speed = Math.hypot(b.vx, b.vz) || 48;
          const dx = tgt.x - b.x;
          const dz = tgt.z - b.z;
          const dist = Math.hypot(dx, dz) || 1;
          const desiredVx = (dx / dist) * speed;
          const desiredVz = (dz / dist) * speed;
          const blend = Math.min(1, b.homingTurnRate * dt);
          b.vx += (desiredVx - b.vx) * blend;
          b.vz += (desiredVz - b.vz) * blend;
          const newLen = Math.hypot(b.vx, b.vz) || 1;
          b.vx = (b.vx / newLen) * speed;
          b.vz = (b.vz / newLen) * speed;
          b.vy += ((tgt.y - b.y) * 2.5 - b.vy) * Math.min(1, dt * 6);
        } else {
          b.vy += (1.15 - b.y) * dt * 3;
        }
      }

      // Parabolic gravity for grenades and mortar shells
      if (b.gravity > 0) {
        b.vy -= b.gravity * dt;
      }

      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.z += b.vz * dt;
      b.life -= dt;

      if (b.style === 'rocket' || b.style === 'missile' || b.style === 'mortar') {
        b.smokeTimer -= dt;
        if (b.smokeTimer <= 0) {
          b.smokeTimer = b.style === 'missile' ? 0.022 : 0.032;
          this.clouds.smokeTrail(
            b.x,
            b.y,
            b.z,
            b.style === 'mortar' ? 0.36 : b.style === 'missile' ? 0.5 : b.scaleX > 0.36 ? 0.55 : 0.42
          );
        }
      }

      // Ground detonation for parabolic mortar shells & grenades!
      if ((b.style === 'mortar' || b.style === 'grenade') && b.y <= 0.16) {
        this.audio.playExplosion();
        this.triggerAoE(
          b.x,
          b.z,
          b.aoeRadius,
          b.damage,
          b.style === 'mortar' ? 0xffb703 : 0xf97316,
          b.style === 'mortar'
        );
        if (b.markerIdx >= 0) {
          this.impactMarkers.release(b.markerIdx);
          b.markerIdx = -1;
        }
        this.bullets.deactivate(i);
        continue;
      }

      if (b.life <= 0 || b.z < -98 || Math.abs(b.x) > 8.5) {
        if (b.markerIdx >= 0) {
          this.impactMarkers.release(b.markerIdx);
          b.markerIdx = -1;
        }
        this.bullets.deactivate(i);
        continue;
      }

      // Parabolic mortar/grenade shells arc cleanly OVER front-line obstacles until descending!
      if (b.gravity > 0 && b.y > 3.0) {
        continue;
      }

      const zMin = Math.min(b.z, b.prevZ) - 0.45;
      const zMax = Math.max(b.z, b.prevZ) + 0.45;

      let consumed = false;

      // 1. Barrels
      for (let k = 0; k < this.barrels.length; k++) {
        const bar = this.barrels[k];
        if (bar.broken) continue;
        if (bar.z >= zMin - bar.radius && bar.z <= zMax + bar.radius && Math.abs(b.x - bar.x) < bar.radius + 0.35) {
          const broke = bar.hit(b.damage);
          if (b.aoeRadius > 0) {
            this.triggerAoE(b.x, bar.z, b.aoeRadius, b.damage * 0.55, b.style === 'napalm' ? 0xff3c00 : 0xff5a1f);
            if (b.style === 'mortar' || b.style === 'grenade' || b.style === 'missile') this.audio.playExplosion();
          } else {
            this.particles.burst(b.x, 1.0, bar.z, 2, b.isCrit ? 0xfde047 : 0xffd447, 5.5, 0.16, 0.22);
          }
          if (broke) this.breakBarrel(bar);
          else if (b.isCrit || b.style === 'beam' || b.style === 'rail') {
            this.spawnDamagePopup(bar.x, 2.2, bar.z, b.damage, b.isCrit);
          }
          consumed = true;
          break;
        }
      }

      // 2. Countdown Prize Cards
      if (!consumed) {
        for (let k = 0; k < this.gates.length; k++) {
          const g = this.gates[k];
          if (g.resolved || g.broken) continue;
          if (g.z >= zMin - 0.5 && g.z <= zMax + 0.5 && Math.abs(b.x - g.x) < g.halfWidth) {
            const broke = g.hit(b.damage);
            const colors = g.getCardColors();
            if (broke) {
              this.claimCardReward(g);
            } else {
              const pctDone = 1 - g.hp / Math.max(1, g.maxHp);
              this.audio.playGateTick(-10 + pctDone * 35);
            }
            this.particles.burst(b.x, 1.25, g.z, 2, b.isCrit ? 0x38f2ff : colors.trim, 4.5, 0.14, 0.2);
            consumed = true;
            break;
          }
        }
      }

      // 3. Boss
      if (!consumed && this.boss.active) {
        if (this.boss.z >= zMin - 2.0 && this.boss.z <= zMax + 2.0 && Math.abs(b.x - this.boss.x) < 2.75) {
          this.boss.hp -= b.damage;
          this.boss.flashHit();
          if (b.isCrit) this.audio.playCritHit();
          if (b.aoeRadius > 0) {
            this.triggerAoE(
              b.x,
              this.boss.z,
              b.aoeRadius,
              b.damage * 0.55,
              b.style === 'napalm' ? 0xff3c00 : 0xff7a00,
              b.style === 'mortar'
            );
            if (b.style === 'mortar' || b.style === 'missile') this.audio.playExplosion();
          } else {
            this.particles.burst(b.x, 2.4, this.boss.z, 2, b.isCrit ? 0x38f2ff : 0xffd447, 5, 0.18, 0.25);
            this.spawnDamagePopup(b.x, 4.2, this.boss.z, b.damage, b.isCrit);
          }
          if (this.boss.hp <= 0) this.triggerVictory();
          consumed = true;
        }
      }

      // 4. Rigged 3D enemies (closest Z first!)
      if (!consumed) {
        let bestIdx = -1;
        let bestZ = -9999;
        for (let j = 0; j < MAX_ZOMBIES; j++) {
          const z = this.zombies.items[j];
          if (z.state !== 1) continue;
          if (b.hitIds.has(j)) continue;
          if (z.z >= zMin - z.radius && z.z <= zMax + z.radius && Math.abs(b.x - z.x) < z.radius + 0.36) {
            if (z.z > bestZ) {
              bestZ = z.z;
              bestIdx = j;
            }
          }
        }

        if (bestIdx >= 0) {
          const z = this.zombies.items[bestIdx];
          const hitY = z.variant === 'drone' ? z.y || 2.05 : 1.05;
          if (b.aoeRadius > 0 && b.style !== 'napalm') {
            this.triggerAoE(
              b.x,
              z.z,
              b.aoeRadius,
              b.damage,
              b.style === 'mortar' ? 0xffb703 : 0xff5a1f,
              b.style === 'mortar'
            );
            if (b.style === 'mortar' || b.style === 'grenade' || b.style === 'missile') this.audio.playExplosion();
            consumed = true;
          } else if (z.variant === 'shield' && z.shieldHp > 0 && !b.ignoresShield) {
            z.shieldHp -= b.damage;
            z.hp -= b.damage * 0.35;
            z.hitFlash = 0.08;
            z.knockbackZ = Math.min(1, z.knockbackZ + b.knockback * 0.5);
            this.audio.playShieldClang();
            this.particles.burst(b.x, hitY, z.z + 0.4, 3, 0x38bdf8, 6.5, 0.16, 0.22);
            if (z.shieldHp <= 0) {
              this.particles.burst(z.x, 1.1, z.z, 12, 0x94a3b8, 9, 0.24, 0.45);
              this.spawnPopup(z.x, 2.0, z.z, 'ESCUDO!', 'cyan');
            }
            if (z.hp <= 0) this.killZombie(bestIdx);
            consumed = true;
          } else {
            z.hp -= b.damage;
            z.hitFlash = 0.08;
            z.knockbackZ = Math.min(1, z.knockbackZ + b.knockback);
            if (b.style === 'napalm') {
              this.clouds.burst(z.x, 0.7, z.z, 0.52);
              this.particles.burst(z.x, hitY, z.z, 6, 0xff5a1f, 7.5, 0.22, 0.34);
              // Mini thermal splash on napalm hit
              for (let nj = 0; nj < MAX_ZOMBIES; nj++) {
                const nz = this.zombies.items[nj];
                if (nz.state !== 1 || nj === bestIdx) continue;
                const ndx = nz.x - z.x;
                const ndz = nz.z - z.z;
                if (ndx * ndx + ndz * ndz <= b.aoeRadius * b.aoeRadius) {
                  nz.hp -= b.damage * 0.38;
                  nz.hitFlash = 0.06;
                  if (nz.hp <= 0) this.killZombie(nj);
                }
              }
            }
            if (b.style === 'rail') {
              this.shockwaves.spawn(z.x, z.z, 2.3, 0x67e8f9, 0.26);
              this.particles.burst(z.x, hitY, z.z, 8, 0x67e8f9, 9.5, 0.2, 0.32);
            }
            if (b.isCrit) {
              this.audio.playCritHit();
              this.shockwaves.spawn(z.x, z.z, 1.8, 0x38f2ff, 0.22);
              this.particles.burst(z.x, hitY, z.z, 6, 0x38f2ff, 8, 0.18, 0.28);
            } else {
              this.audio.playZombieHit();
            }
            if (z.variant === 'brute' || b.isCrit || b.style === 'rail') {
              this.spawnDamagePopup(z.x, hitY + 1.1, z.z, b.damage, b.isCrit);
            }
            if (z.hp <= 0) this.killZombie(bestIdx);
            if (b.pierceLeft > 0) {
              b.pierceLeft--;
              b.hitIds.add(bestIdx);
            } else {
              consumed = true;
            }
          }
        }
      }

      if (consumed) {
        if (b.markerIdx >= 0) {
          this.impactMarkers.release(b.markerIdx);
          b.markerIdx = -1;
        }
        this.bullets.deactivate(i);
      }
    }
  }

  public dispose(): void {
    cancelAnimationFrame(this.rafId);
    window.removeEventListener('resize', this.handleResize);
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('pointermove', this.handlePointerMove);
    window.removeEventListener('pointerup', this.handlePointerUp);
    if (this.envRT) this.envRT.dispose();
    this.pmrem.dispose();
    this.composer.dispose();
    this.renderer.dispose();
  }
}
