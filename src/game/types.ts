export type WeaponCategory = 'standard' | 'short' | 'sniper' | 'long';

export type WeaponId =
  | 'pistol'
  | 'smg'
  | 'minigun'
  | 'laser'
  | 'shotgun'
  | 'auto_shotgun'
  | 'saw_shotgun'
  | 'flamethrower'
  | 'napalm'
  | 'sniper'
  | 'burst_sniper'
  | 'railgun'
  | 'grenade'
  | 'mortar'
  | 'rocket'
  | 'missile';

export type UnitClass = 'soldier' | 'elite' | 'sniper' | 'heavy';

export type SquadRoster = Record<UnitClass, number>;

export type BulletStyle =
  | 'tracer'
  | 'beam'
  | 'rail'
  | 'flame'
  | 'napalm'
  | 'rocket'
  | 'missile'
  | 'grenade'
  | 'mortar';

export type GamePhase =
  | 'menu'
  | 'playing'
  | 'boss'
  | 'paused'
  | 'victory'
  | 'defeat';

export type ZombieVariant = 'standard' | 'runner' | 'shield' | 'bomber' | 'drone' | 'brute';

export type GateKind =
  | 'squad'
  | 'elite'
  | 'sniper'
  | 'heavy'
  | 'mul'
  | 'weapon'
  | 'fireRate'
  | 'damage'
  | 'tank'
  | 'hazard';

export type BarrelRewardKind =
  | 'squad'
  | 'elite'
  | 'sniper'
  | 'heavy'
  | 'weapon'
  | 'fireRate'
  | 'tank'
  | 'explosive';

export interface UnitClassDef {
  id: UnitClass;
  label: string;
  shortLabel: string;
  icon: string;
  maxRange: number;
  spreadAngle: number;
  fireRate: number;
  baseDamage: number;
  projectilesPerShot: number;
  critChance: number;
  critMultiplier: number;
  armorPierce: boolean;
  pierceCount: number;
  aoeRadius: number;
  toughness: number;
  bulletSpeed: number;
  bulletStyle: BulletStyle;
  bulletColor: number;
  bulletScale: [number, number, number];
  armorTint: number;
  accentColor: number;
}

export interface WeaponDef {
  id: WeaponId;
  category: WeaponCategory;
  label: string;
  description: string;
  fireRate: number;
  damage: number;
  projectilesPerShot: number;
  spreadAngle: number;
  bulletSpeed: number;
  bulletStyle: BulletStyle;
  bulletColor: number;
  bulletScale: [number, number, number];
  pierce: boolean;
  pierceCount?: number;
  burstCount?: number;
  burstInterval?: number;
  arcHeight?: number;
  gravity?: number;
  homingTurnRate?: number;
  knockback?: number;
  aoeRadius: number;
  maxRange: number;
  maxLife: number;
  ignoresShield: boolean;
  critBonus: number;
  gunColor: number;
  gunLength: number;
  tier: number;
}

export interface AutoUpgradeProfile {
  stage: number;
  startingSquad: number;
  startingRoster: SquadRoster;
  damageMultiplier: number;
  fireRateMultiplier: number;
  critBonus: number;
  startingWeapon: WeaponId;
  autoTank: boolean;
}

export interface StageConfig {
  stage: number;
  name: string;
  bossName: string;
  skyColor: number;
  fogColor: number;
  waterColor: number;
  bridgeAccentColor: number;
  durationSeconds: number;
  gateSpeed: number;
  barrelSpeed: number;
  zombieBaseSpeed: number;
  spawnInterval: number;
  zombieBaseHp: number;
  barrelBaseHp: number;
  bossHp: number;
  bossColor: number;
  bossAccent: number;
  bruteChance: number;
  droneChance: number;
  runnerChance: number;
  shieldChance: number;
  bomberChance: number;
  cardBaseHp: number;
}
