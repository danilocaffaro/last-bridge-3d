import './style.css';
import { loadGameAssets } from './game/assets';
import { GameEngine } from './game/engine';

function byId<T extends HTMLElement>(id: string): T {
  const el = document.getElementById(id);
  if (!el) throw new Error(`Missing element #${id}`);
  return el as T;
}

window.addEventListener('DOMContentLoaded', async () => {
  const btnPlay = byId<HTMLButtonElement>('btn-play');
  const prevText = btnPlay.textContent;
  btnPlay.disabled = true;
  btnPlay.textContent = '⏳ CARREGANDO 3D...';

  const assets = await loadGameAssets();

  btnPlay.disabled = false;
  btnPlay.textContent = prevText || '▶ JOGAR';

  new GameEngine(
    {
      canvas: byId<HTMLCanvasElement>('game-canvas'),
      hud: byId('hud'),
      hudSquad: byId('hud-squad'),
      hudWeaponPill: byId('hud-weapon-pill'),
      hudWeaponCat: byId('hud-weapon-cat'),
      hudWeapon: byId('hud-weapon'),
      hudDps: byId('hud-dps'),
      hudTier: byId('hud-tier'),
      hudStageName: byId('hud-stage-name'),
      hudProgressFill: byId('hud-progress-fill'),
      damageVignette: byId('damage-vignette'),
      squadRosterBar: byId('squad-roster-bar'),
      classChips: {
        soldier: byId('hud-class-soldier'),
        elite: byId('hud-class-elite'),
        sniper: byId('hud-class-sniper'),
        heavy: byId('hud-class-heavy'),
      },
      classCounts: {
        soldier: byId('hud-count-soldier'),
        elite: byId('hud-count-elite'),
        sniper: byId('hud-count-sniper'),
        heavy: byId('hud-count-heavy'),
      },
      comboBadge: byId('combo-badge'),
      comboCount: byId('combo-count'),
      btnAirstrike: byId<HTMLButtonElement>('btn-airstrike'),
      airstrikeFill: byId('airstrike-fill'),
      airstrikeStatus: byId('airstrike-status'),
      btnMute: byId<HTMLButtonElement>('btn-mute'),
      btnPause: byId<HTMLButtonElement>('btn-pause'),
      bossHud: byId('boss-hud'),
      bossName: byId('boss-name'),
      bossHpText: byId('boss-hp-text'),
      bossHpFill: byId('boss-hp-fill'),
      eventBanner: byId('event-banner'),
      popups: byId('popups'),
      squadBadge: byId('squad-badge'),
      squadBadgeCount: byId('squad-badge-count'),
      startScreen: byId('start-screen'),
      startStageName: byId('start-stage-name'),
      startUpgrades: byId('start-upgrades'),
      btnPlay,
      btnReset: byId<HTMLButtonElement>('btn-reset'),
      pauseScreen: byId('pause-screen'),
      btnResume: byId<HTMLButtonElement>('btn-resume'),
      btnRestartPause: byId<HTMLButtonElement>('btn-restart-pause'),
      victoryScreen: byId('victory-screen'),
      victoryTitle: byId('victory-title'),
      statKills: byId('stat-kills'),
      statMaxSquad: byId('stat-max-squad'),
      victoryUpgradesList: byId('victory-upgrades-list'),
      btnNextStage: byId<HTMLButtonElement>('btn-next-stage'),
      defeatScreen: byId('defeat-screen'),
      defeatProgress: byId('defeat-progress'),
      defeatKills: byId('defeat-kills'),
      btnRetry: byId<HTMLButtonElement>('btn-retry'),
    },
    assets
  );
});
