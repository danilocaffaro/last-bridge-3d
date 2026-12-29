import type {
  AutoUpgradeProfile,
  SquadRoster,
  StageConfig,
  UnitClass,
  UnitClassDef,
  WeaponCategory,
  WeaponDef,
  WeaponId,
} from './types';

export const BRIDGE_WIDTH = 12;
export const BRIDGE_HALF_WIDTH = BRIDGE_WIDTH / 2;
export const SQUAD_CLAMP_X = 4.35;
export const SQUAD_Z = 5.6;
export const FIRING_LINE_Z = 3.6;
export const SPAWN_Z = -84;
export const DESPAWN_Z = 18;

export const MAX_VISIBLE_SOLDIERS = 24;
export const MAX_SQUAD_COUNT = 240;
export const MAX_ZOMBIES = 44; // 28 raiders + 8 drones + 8 brutes (all sculpted rigged GLBs!)
export const MAX_BULLETS = 420;
export const MAX_PARTICLES = 650;
export const MAX_SHOCKWAVES = 36;
export const MAX_SHELLS = 140;
export const MAX_DECALS = 90;
export const AIRSTRIKE_CHARGE_KILLS = 34;

export const UNIT_CLASS_ORDER: UnitClass[] = ['elite', 'soldier', 'sniper', 'heavy'];

export const UNIT_CLASSES: Record<UnitClass, UnitClassDef> = {
  soldier: {
    id: 'soldier',
    label: 'SOLDADO',
    shortLabel: 'SOLD.',
    icon: '🪖',
    maxRange: 62,
    spreadAngle: 0.042,
    fireRate: 4.0,
    baseDamage: 14,
    projectilesPerShot: 1,
    critChance: 0.08,
    critMultiplier: 1.6,
    armorPierce: false,
    pierceCount: 0,
    aoeRadius: 0,
    toughness: 1,
    bulletSpeed: 76,
    bulletStyle: 'tracer',
    bulletColor: 0xffe48a,
    bulletScale: [0.095, 0.095, 1.4],
    armorTint: 0x3b4d63,
    accentColor: 0x38bdf8,
  },
  elite: {
    id: 'elite',
    label: 'ELITE',
    shortLabel: 'ELITE',
    icon: '🔥',
    maxRange: 38,
    spreadAngle: 0.22,
    fireRate: 1.85,
    baseDamage: 12,
    projectilesPerShot: 4,
    critChance: 0.14,
    critMultiplier: 1.75,
    armorPierce: false,
    pierceCount: 0,
    aoeRadius: 0,
    toughness: 2,
    bulletSpeed: 64,
    bulletStyle: 'tracer',
    bulletColor: 0xff922b,
    bulletScale: [0.115, 0.115, 0.92],
    armorTint: 0x5c261c,
    accentColor: 0xf97316,
  },
  sniper: {
    id: 'sniper',
    label: 'SNIPER',
    shortLabel: 'SNIPER',
    icon: '🎯',
    maxRange: 92,
    spreadAngle: 0.004,
    fireRate: 0.88,
    baseDamage: 82,
    projectilesPerShot: 1,
    critChance: 0.45,
    critMultiplier: 2.3,
    armorPierce: true,
    pierceCount: 3,
    aoeRadius: 0,
    toughness: 1,
    bulletSpeed: 152,
    bulletStyle: 'beam',
    bulletColor: 0x38f2ff,
    bulletScale: [0.09, 0.09, 5.2],
    armorTint: 0x263a31,
    accentColor: 0x22d3ee,
  },
  heavy: {
    id: 'heavy',
    label: 'ARTILHEIRO',
    shortLabel: 'ARTILH.',
    icon: '🚀',
    maxRange: 72,
    spreadAngle: 0.07,
    fireRate: 2.0,
    baseDamage: 34,
    projectilesPerShot: 1,
    critChance: 0.12,
    critMultiplier: 1.8,
    armorPierce: true,
    pierceCount: 0,
    aoeRadius: 3.1,
    toughness: 2,
    bulletSpeed: 54,
    bulletStyle: 'rocket',
    bulletColor: 0xff6b2b,
    bulletScale: [0.3, 0.3, 1.05],
    armorTint: 0x544626,
    accentColor: 0xfbbf24,
  },
};

export const WEAPON_CATEGORIES: Record<
  WeaponCategory,
  { label: string; shortLabel: string; icon: string; color: string }
> = {
  standard: { label: 'ASSALTO', shortLabel: 'ASSALTO', icon: '🔫', color: '#94a3b8' },
  short: { label: 'CURTA DISTÂNCIA', shortLabel: 'CURTA', icon: '🔥', color: '#f97316' },
  sniper: { label: 'SNIPER', shortLabel: 'SNIPER', icon: '🎯', color: '#22d3ee' },
  long: { label: 'LONGA / EXPLOSIVA', shortLabel: 'LONGA', icon: '💥', color: '#facc15' },
};

export const WEAPON_ORDER: WeaponId[] = [
  'pistol',
  'smg',
  'shotgun',
  'flamethrower',
  'sniper',
  'grenade',
  'auto_shotgun',
  'burst_sniper',
  'laser',
  'mortar',
  'saw_shotgun',
  'minigun',
  'rocket',
  'napalm',
  'missile',
  'railgun',
];

export const WEAPONS_BY_CATEGORY: Record<WeaponCategory, WeaponId[]> = {
  standard: ['pistol', 'smg', 'laser', 'minigun'],
  short: ['shotgun', 'auto_shotgun', 'saw_shotgun', 'flamethrower', 'napalm'],
  sniper: ['sniper', 'burst_sniper', 'railgun'],
  long: ['grenade', 'mortar', 'rocket', 'missile'],
};

export const WEAPONS: Record<WeaponId, WeaponDef> = {
  // ===== PADRÃO / ASSALTO =====
  pistol: {
    id: 'pistol',
    category: 'standard',
    label: 'FUZIL TÁTICO',
    description: 'Equilibrado e preciso',
    fireRate: 4.0,
    damage: 14,
    projectilesPerShot: 1,
    spreadAngle: 0.028,
    bulletSpeed: 76,
    bulletStyle: 'tracer',
    bulletColor: 0xffe48a,
    bulletScale: [0.095, 0.095, 1.4],
    pierce: false,
    aoeRadius: 0,
    maxRange: 62,
    maxLife: 1.25,
    ignoresShield: false,
    critBonus: 0,
    gunColor: 0x334155,
    gunLength: 0.68,
    tier: 1,
  },
  smg: {
    id: 'smg',
    category: 'standard',
    label: 'SMG TÁTICA',
    description: 'Rajada ultrarrápida',
    fireRate: 7.2,
    damage: 11.5,
    projectilesPerShot: 1,
    spreadAngle: 0.055,
    bulletSpeed: 78,
    bulletStyle: 'tracer',
    bulletColor: 0xffd645,
    bulletScale: [0.095, 0.095, 1.35],
    pierce: false,
    aoeRadius: 0,
    maxRange: 54,
    maxLife: 1.05,
    ignoresShield: false,
    critBonus: 0.03,
    gunColor: 0x1e293b,
    gunLength: 0.58,
    tier: 2,
  },
  laser: {
    id: 'laser',
    category: 'standard',
    label: 'LASER PLASMA',
    description: 'Perfura linhas e blindagem',
    fireRate: 4.5,
    damage: 24,
    projectilesPerShot: 1,
    spreadAngle: 0.01,
    bulletSpeed: 120,
    bulletStyle: 'beam',
    bulletColor: 0x38f8ff,
    bulletScale: [0.1, 0.1, 3.8],
    pierce: true,
    pierceCount: 3,
    aoeRadius: 0,
    maxRange: 84,
    maxLife: 1.0,
    ignoresShield: true,
    critBonus: 0.14,
    gunColor: 0x0ea5e9,
    gunLength: 0.82,
    tier: 3,
  },
  minigun: {
    id: 'minigun',
    category: 'standard',
    label: 'MINIGUN',
    description: 'Chuva de fogo dupla',
    fireRate: 11.2,
    damage: 16,
    projectilesPerShot: 2,
    spreadAngle: 0.078,
    bulletSpeed: 84,
    bulletStyle: 'tracer',
    bulletColor: 0xffe45c,
    bulletScale: [0.1, 0.1, 1.55],
    pierce: false,
    aoeRadius: 0,
    maxRange: 66,
    maxLife: 1.1,
    ignoresShield: false,
    critBonus: 0.08,
    gunColor: 0x475569,
    gunLength: 0.9,
    tier: 4,
  },

  // ===== CURTA DISTÂNCIA =====
  shotgun: {
    id: 'shotgun',
    category: 'short',
    label: 'ESCOPETA',
    description: 'Cone de 5 balotes',
    fireRate: 2.5,
    damage: 14,
    projectilesPerShot: 5,
    spreadAngle: 0.2,
    bulletSpeed: 68,
    bulletStyle: 'tracer',
    bulletColor: 0xff9f33,
    bulletScale: [0.12, 0.12, 0.95],
    pierce: false,
    knockback: 0.42,
    aoeRadius: 0,
    maxRange: 38,
    maxLife: 0.85,
    ignoresShield: false,
    critBonus: 0.06,
    gunColor: 0xc2410c,
    gunLength: 0.72,
    tier: 2,
  },
  auto_shotgun: {
    id: 'auto_shotgun',
    category: 'short',
    label: 'ESCOPETA AA-12',
    description: 'Automática de tambor, 6 balotes',
    fireRate: 3.4,
    damage: 14.5,
    projectilesPerShot: 6,
    spreadAngle: 0.22,
    bulletSpeed: 70,
    bulletStyle: 'tracer',
    bulletColor: 0xff8024,
    bulletScale: [0.125, 0.125, 1.05],
    pierce: false,
    knockback: 0.62,
    aoeRadius: 0,
    maxRange: 36,
    maxLife: 0.72,
    ignoresShield: false,
    critBonus: 0.09,
    gunColor: 0x9a3412,
    gunLength: 0.78,
    tier: 3,
  },
  saw_shotgun: {
    id: 'saw_shotgun',
    category: 'short',
    label: 'DOZE SERROTE',
    description: '8 balotes brutais à queima-roupa',
    fireRate: 2.35,
    damage: 20,
    projectilesPerShot: 8,
    spreadAngle: 0.3,
    bulletSpeed: 64,
    bulletStyle: 'tracer',
    bulletColor: 0xff5e1a,
    bulletScale: [0.15, 0.15, 0.85],
    pierce: false,
    knockback: 0.95,
    aoeRadius: 0,
    maxRange: 29,
    maxLife: 0.62,
    ignoresShield: true,
    critBonus: 0.18,
    gunColor: 0x7c2d12,
    gunLength: 0.56,
    tier: 4,
  },
  flamethrower: {
    id: 'flamethrower',
    category: 'short',
    label: 'LANÇA-CHAMAS',
    description: 'Derrete enxames e escudos',
    fireRate: 9.2,
    damage: 13.5,
    projectilesPerShot: 2,
    spreadAngle: 0.24,
    bulletSpeed: 38,
    bulletStyle: 'flame',
    bulletColor: 0xff7b24,
    bulletScale: [0.55, 0.55, 0.65],
    pierce: true,
    pierceCount: 4,
    aoeRadius: 0,
    maxRange: 34,
    maxLife: 0.92,
    ignoresShield: true,
    critBonus: 0.04,
    gunColor: 0xea580c,
    gunLength: 0.76,
    tier: 2,
  },
  napalm: {
    id: 'napalm',
    category: 'short',
    label: 'LANÇA-NAPALM',
    description: 'Jato incendiário com explosão térmica',
    fireRate: 6.2,
    damage: 21,
    projectilesPerShot: 2,
    spreadAngle: 0.21,
    bulletSpeed: 42,
    bulletStyle: 'napalm',
    bulletColor: 0xff3c00,
    bulletScale: [0.7, 0.7, 0.78],
    pierce: true,
    pierceCount: 2,
    aoeRadius: 2.5,
    maxRange: 40,
    maxLife: 0.98,
    ignoresShield: true,
    critBonus: 0.08,
    gunColor: 0xb91c1c,
    gunLength: 0.84,
    tier: 4,
  },

  // ===== SNIPERS =====
  sniper: {
    id: 'sniper',
    category: 'sniper',
    label: 'SNIPER .50',
    description: 'Perfura 4 alvos • alto crítico',
    fireRate: 1.55,
    damage: 86,
    projectilesPerShot: 1,
    spreadAngle: 0.004,
    bulletSpeed: 158,
    bulletStyle: 'beam',
    bulletColor: 0x38f2ff,
    bulletScale: [0.11, 0.11, 5.4],
    pierce: true,
    pierceCount: 4,
    knockback: 0.7,
    aoeRadius: 0,
    maxRange: 94,
    maxLife: 0.82,
    ignoresShield: true,
    critBonus: 0.36,
    gunColor: 0x0f766e,
    gunLength: 1.24,
    tier: 2,
  },
  burst_sniper: {
    id: 'burst_sniper',
    category: 'sniper',
    label: 'SNIPER DMR',
    description: 'Rajada precisa de 3 tiros perfurantes',
    fireRate: 1.9,
    damage: 38,
    projectilesPerShot: 1,
    burstCount: 3,
    burstInterval: 0.08,
    spreadAngle: 0.012,
    bulletSpeed: 142,
    bulletStyle: 'beam',
    bulletColor: 0x34d399,
    bulletScale: [0.095, 0.095, 4.1],
    pierce: true,
    pierceCount: 2,
    knockback: 0.45,
    aoeRadius: 0,
    maxRange: 88,
    maxLife: 0.85,
    ignoresShield: true,
    critBonus: 0.24,
    gunColor: 0x047857,
    gunLength: 1.06,
    tier: 3,
  },
  railgun: {
    id: 'railgun',
    category: 'sniper',
    label: 'RAILGUN',
    description: 'Feixe eletromagnético • perfura 6 alvos',
    fireRate: 1.45,
    damage: 118,
    projectilesPerShot: 1,
    spreadAngle: 0.002,
    bulletSpeed: 185,
    bulletStyle: 'rail',
    bulletColor: 0x67e8f9,
    bulletScale: [0.22, 0.22, 7.6],
    pierce: true,
    pierceCount: 6,
    knockback: 1.0,
    aoeRadius: 0,
    maxRange: 98,
    maxLife: 0.72,
    ignoresShield: true,
    critBonus: 0.44,
    gunColor: 0x0284c7,
    gunLength: 1.32,
    tier: 4,
  },

  // ===== LONGA DISTÂNCIA / EXPLOSIVAS =====
  grenade: {
    id: 'grenade',
    category: 'long',
    label: 'LANÇA-GRANADAS',
    description: 'Arco explosivo contra enxames',
    fireRate: 2.35,
    damage: 54,
    projectilesPerShot: 1,
    spreadAngle: 0.055,
    bulletSpeed: 34,
    bulletStyle: 'grenade',
    bulletColor: 0xf59e0b,
    bulletScale: [0.42, 0.42, 0.42],
    pierce: false,
    arcHeight: 5.5,
    gravity: 26,
    aoeRadius: 4.8,
    maxRange: 64,
    maxLife: 2.8,
    ignoresShield: true,
    critBonus: 0.1,
    gunColor: 0x4d7c0f,
    gunLength: 0.76,
    tier: 2,
  },
  mortar: {
    id: 'mortar',
    category: 'long',
    label: 'MORTEIRO 81MM',
    description: 'Arco alto com mira de impacto no chão',
    fireRate: 1.25,
    damage: 112,
    projectilesPerShot: 1,
    spreadAngle: 0.04,
    bulletSpeed: 28,
    bulletStyle: 'mortar',
    bulletColor: 0xffb703,
    bulletScale: [0.46, 0.46, 1.05],
    pierce: false,
    arcHeight: 15.5,
    gravity: 34,
    aoeRadius: 6.8,
    maxRange: 90,
    maxLife: 3.6,
    ignoresShield: true,
    critBonus: 0.14,
    gunColor: 0x713f12,
    gunLength: 0.88,
    tier: 3,
  },
  rocket: {
    id: 'rocket',
    category: 'long',
    label: 'LANÇA-FOGUETES',
    description: 'Ogivas explosivas em área',
    fireRate: 2.35,
    damage: 58,
    projectilesPerShot: 1,
    spreadAngle: 0.018,
    bulletSpeed: 58,
    bulletStyle: 'rocket',
    bulletColor: 0xff5a2b,
    bulletScale: [0.34, 0.34, 1.15],
    pierce: false,
    aoeRadius: 4.4,
    maxRange: 78,
    maxLife: 1.8,
    ignoresShield: true,
    critBonus: 0.1,
    gunColor: 0xdc2626,
    gunLength: 0.95,
    tier: 3,
  },
  missile: {
    id: 'missile',
    category: 'long',
    label: 'MÍSSIL TELEGUIADO',
    description: 'Persegue automaticamente o alvo mais forte',
    fireRate: 2.15,
    damage: 74,
    projectilesPerShot: 1,
    spreadAngle: 0.24,
    bulletSpeed: 48,
    bulletStyle: 'missile',
    bulletColor: 0xef4444,
    bulletScale: [0.36, 0.36, 1.28],
    pierce: false,
    homingTurnRate: 4.6,
    aoeRadius: 5.0,
    maxRange: 94,
    maxLife: 2.6,
    ignoresShield: true,
    critBonus: 0.16,
    gunColor: 0x991b1b,
    gunLength: 1.0,
    tier: 4,
  },
};

export function sumRoster(roster: SquadRoster): number {
  return roster.soldier + roster.elite + roster.sniper + roster.heavy;
}

export function getNextWeapon(current: WeaponId): WeaponId {
  const idx = WEAPON_ORDER.indexOf(current);
  if (idx < 0 || idx >= WEAPON_ORDER.length - 1) return current;
  return WEAPON_ORDER[idx + 1];
}

export function pickWeaponOffer(
  current: WeaponId,
  stage: number,
  preferredCategory?: WeaponCategory
): WeaponId {
  const maxTier = stage >= 4 ? 4 : stage >= 2 ? 3 : 3;
  const poolCategories: WeaponCategory[] = preferredCategory
    ? [preferredCategory]
    : ['short', 'sniper', 'long'];

  let candidates = poolCategories
    .flatMap((cat) => WEAPONS_BY_CATEGORY[cat])
    .filter((id) => id !== current && WEAPONS[id].tier <= maxTier);

  if (candidates.length === 0) {
    candidates = WEAPON_ORDER.filter((id) => id !== current && id !== 'pistol');
  }
  // Prefer higher-tier weapons slightly as stages advance
  const weighted: WeaponId[] = [];
  for (const id of candidates) {
    const w = WEAPONS[id];
    const weight = w.tier >= maxTier ? 2 : 1;
    for (let i = 0; i < weight; i++) weighted.push(id);
  }
  return weighted[Math.floor(Math.random() * weighted.length)] || 'mortar';
}

export function getAutoUpgradesForStage(stage: number): AutoUpgradeProfile {
  const s = Math.max(1, Math.floor(stage));

  let startingWeapon: WeaponId = 'pistol';
  if (s >= 8) startingWeapon = 'railgun';
  else if (s >= 7) startingWeapon = 'missile';
  else if (s >= 6) startingWeapon = 'napalm';
  else if (s >= 5) startingWeapon = 'mortar';
  else if (s >= 4) startingWeapon = 'burst_sniper';
  else if (s >= 3) startingWeapon = 'auto_shotgun';
  else if (s >= 2) startingWeapon = 'smg';

  // Even on Stage 1, player starts with Soldados + 1 Elite + 1 Sniper so class identity shines right away!
  const startingRoster: SquadRoster = {
    soldier: Math.min(14, 3 + Math.floor((s - 1) * 0.9)),
    elite: Math.min(6, 1 + Math.floor(s / 3)),
    sniper: Math.min(5, 1 + Math.floor(s / 3)),
    heavy: s >= 2 ? Math.min(4, 1 + Math.floor((s - 2) / 3)) : 0,
  };

  return {
    stage: s,
    startingSquad: sumRoster(startingRoster),
    startingRoster,
    damageMultiplier: Number((1 + (s - 1) * 0.2).toFixed(2)),
    fireRateMultiplier: Number((1 + (s - 1) * 0.09).toFixed(2)),
    critBonus: Number(Math.min(0.35, (s - 1) * 0.03).toFixed(2)),
    startingWeapon,
    autoTank: s >= 3,
  };
}

export function getNewlyUnlockedSummary(completedStage: number): string[] {
  const prev = getAutoUpgradesForStage(completedStage);
  const next = getAutoUpgradesForStage(completedStage + 1);
  const items: string[] = [];

  for (const cls of UNIT_CLASS_ORDER) {
    const diff = next.startingRoster[cls] - prev.startingRoster[cls];
    if (diff > 0) {
      const def = UNIT_CLASSES[cls];
      items.push(`${def.icon} +${diff} ${def.label} Inicial (Total: ${next.startingRoster[cls]})`);
    }
  }
  const dmgGain = Math.round((next.damageMultiplier - prev.damageMultiplier) * 100);
  if (dmgGain > 0) {
    items.push(
      `+${dmgGain}% Poder de Fogo (Total: +${Math.round((next.damageMultiplier - 1) * 100)}%)`
    );
  }
  const frGain = Math.round((next.fireRateMultiplier - prev.fireRateMultiplier) * 100);
  if (frGain > 0) {
    items.push(
      `+${frGain}% Cadência (Total: +${Math.round((next.fireRateMultiplier - 1) * 100)}%)`
    );
  }
  const critGain = Math.round((next.critBonus - prev.critBonus) * 100);
  if (critGain > 0) {
    items.push(`+${critGain}% Chance de Crítico`);
  }
  if (next.startingWeapon !== prev.startingWeapon) {
    items.push(`Arma Inicial Evoluída: ${WEAPONS[next.startingWeapon].label}`);
  }
  if (next.autoTank && !prev.autoTank) {
    items.push('🛡 Veículo Blindado Desbloqueado desde o Início!');
  }

  return items;
}

const PRESET_STAGES: Omit<StageConfig, 'stage'>[] = [
  {
    name: 'Ponte da Quarentena',
    bossName: 'MECA-TITÃ VANGUARD',
    skyColor: 0x3b82c4,
    fogColor: 0xd8d0c0,
    waterColor: 0x0b3a59,
    bridgeAccentColor: 0xa62626,
    durationSeconds: 48,
    gateSpeed: 10.6,
    barrelSpeed: 11.4,
    zombieBaseSpeed: 8.6,
    spawnInterval: 2.65,
    zombieBaseHp: 42,
    barrelBaseHp: 68,
    bossHp: 2200,
    bossColor: 0x3a403a,
    bossAccent: 0xff5a26,
    bruteChance: 0.08,
    droneChance: 0.14,
    runnerChance: 0.22,
    shieldChance: 0.12,
    bomberChance: 0.09,
    cardBaseHp: 68,
  },
  {
    name: 'Rodovia Infectada',
    bossName: 'DEMOLIDOR BLINDADO',
    skyColor: 0xc26e3a,
    fogColor: 0xe3bfa0,
    waterColor: 0x10354f,
    bridgeAccentColor: 0x99251e,
    durationSeconds: 50,
    gateSpeed: 11.4,
    barrelSpeed: 12.2,
    zombieBaseSpeed: 9.4,
    spawnInterval: 2.5,
    zombieBaseHp: 64,
    barrelBaseHp: 110,
    bossHp: 4100,
    bossColor: 0x373c42,
    bossAccent: 0xf97316,
    bruteChance: 0.11,
    droneChance: 0.17,
    runnerChance: 0.23,
    shieldChance: 0.14,
    bomberChance: 0.1,
    cardBaseHp: 115,
  },
  {
    name: 'Viaduto do Caos',
    bossName: 'COLOSSO DE AÇO',
    skyColor: 0x3d5c6b,
    fogColor: 0x9fb3ba,
    waterColor: 0x0f2f3d,
    bridgeAccentColor: 0x8f2820,
    durationSeconds: 52,
    gateSpeed: 12.0,
    barrelSpeed: 12.8,
    zombieBaseSpeed: 10.0,
    spawnInterval: 2.38,
    zombieBaseHp: 90,
    barrelBaseHp: 165,
    bossHp: 7000,
    bossColor: 0x3e4736,
    bossAccent: 0xf59e0b,
    bruteChance: 0.13,
    droneChance: 0.19,
    runnerChance: 0.24,
    shieldChance: 0.15,
    bomberChance: 0.11,
    cardBaseHp: 185,
  },
  {
    name: 'Ponte de Ferro',
    bossName: 'GENERAL CIBORGUE',
    skyColor: 0x2c4266,
    fogColor: 0xaab8cf,
    waterColor: 0x0a2540,
    bridgeAccentColor: 0x961f1f,
    durationSeconds: 55,
    gateSpeed: 12.6,
    barrelSpeed: 13.5,
    zombieBaseSpeed: 10.6,
    spawnInterval: 2.25,
    zombieBaseHp: 125,
    barrelBaseHp: 230,
    bossHp: 10800,
    bossColor: 0x3c3445,
    bossAccent: 0xf43f5e,
    bruteChance: 0.15,
    droneChance: 0.2,
    runnerChance: 0.24,
    shieldChance: 0.16,
    bomberChance: 0.11,
    cardBaseHp: 270,
  },
  {
    name: 'Apocalipse Final',
    bossName: 'IMPERADOR MECATRÔNICO',
    skyColor: 0x355c8c,
    fogColor: 0xd9c2ad,
    waterColor: 0x0c304a,
    bridgeAccentColor: 0xa31f1f,
    durationSeconds: 58,
    gateSpeed: 13.2,
    barrelSpeed: 14.2,
    zombieBaseSpeed: 11.2,
    spawnInterval: 2.15,
    zombieBaseHp: 165,
    barrelBaseHp: 310,
    bossHp: 16200,
    bossColor: 0x7f1d1d,
    bossAccent: 0xffbe0b,
    bruteChance: 0.17,
    droneChance: 0.22,
    runnerChance: 0.24,
    shieldChance: 0.17,
    bomberChance: 0.12,
    cardBaseHp: 380,
  },
];

export function getStageConfig(stage: number): StageConfig {
  const s = Math.max(1, Math.floor(stage));
  if (s <= PRESET_STAGES.length) {
    return {
      stage: s,
      ...PRESET_STAGES[s - 1],
    };
  }
  const extra = s - PRESET_STAGES.length;
  const base = PRESET_STAGES[PRESET_STAGES.length - 1];
  return {
    stage: s,
    name: 'Zona Crítica',
    bossName: `SENHOR DA GUERRA Nv.${s}`,
    skyColor: base.skyColor,
    fogColor: base.fogColor,
    waterColor: base.waterColor,
    bridgeAccentColor: base.bridgeAccentColor,
    durationSeconds: Math.min(68, base.durationSeconds + extra * 2),
    gateSpeed: Math.min(16, base.gateSpeed + extra * 0.3),
    barrelSpeed: Math.min(17.5, base.barrelSpeed + extra * 0.35),
    zombieBaseSpeed: Math.min(15.0, base.zombieBaseSpeed + extra * 0.28),
    spawnInterval: Math.max(1.7, base.spawnInterval - extra * 0.05),
    zombieBaseHp: Math.round(base.zombieBaseHp * Math.pow(1.24, extra)),
    barrelBaseHp: Math.round(base.barrelBaseHp * Math.pow(1.26, extra)),
    bossHp: Math.round(base.bossHp * Math.pow(1.36, extra)),
    bossColor: base.bossColor,
    bossAccent: base.bossAccent,
    bruteChance: Math.min(0.22, base.bruteChance + extra * 0.01),
    droneChance: Math.min(0.24, base.droneChance + extra * 0.008),
    runnerChance: base.runnerChance,
    shieldChance: Math.min(0.2, base.shieldChance + extra * 0.008),
    bomberChance: Math.min(0.14, base.bomberChance + extra * 0.006),
    cardBaseHp: Math.round(base.cardBaseHp * Math.pow(1.3, extra)),
  };
}
