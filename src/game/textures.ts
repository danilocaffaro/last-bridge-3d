import * as THREE from 'three';
import type { BarrelRewardKind, GateKind } from './types';

export class GateLabelCanvas {
  public readonly canvas: HTMLCanvasElement;
  public readonly ctx: CanvasRenderingContext2D;
  public readonly texture: THREE.CanvasTexture;
  private lastKey = '';

  constructor() {
    this.canvas = document.createElement('canvas');
    this.canvas.width = 512;
    this.canvas.height = 384;
    this.ctx = this.canvas.getContext('2d')!;
    this.texture = new THREE.CanvasTexture(this.canvas);
    this.texture.colorSpace = THREE.SRGBColorSpace;
    this.texture.anisotropy = 4;
  }

  public update(hp: number, maxHp: number, rewardLabel: string, kind: GateKind): void {
    const roundedHp = Math.max(0, Math.ceil(hp));
    const ratio = maxHp > 0 ? Math.max(0, Math.min(1, hp / maxHp)) : 0;
    const key = `${roundedHp}|${ratio.toFixed(2)}|${rewardLabel}|${kind}`;
    if (key === this.lastKey) return;
    this.lastKey = key;

    const ctx = this.ctx;
    ctx.clearRect(0, 0, 512, 384);

    // Vibrant distinct palettes per card reward type
    const palette: Record<GateKind, { top: string; bot: string; border: string; pill: string; accent: string }> = {
      squad: {
        top: 'rgba(14, 165, 233, 0.80)',
        bot: 'rgba(3, 84, 196, 0.88)',
        border: '#bae6fd',
        pill: 'rgba(7, 52, 122, 0.90)',
        accent: '#e0f2fe',
      },
      elite: {
        top: 'rgba(234, 88, 12, 0.86)',
        bot: 'rgba(154, 52, 18, 0.92)',
        border: '#fed7aa',
        pill: 'rgba(102, 30, 8, 0.92)',
        accent: '#ffedd5',
      },
      sniper: {
        top: 'rgba(13, 148, 136, 0.86)',
        bot: 'rgba(17, 94, 89, 0.92)',
        border: '#99f6e4',
        pill: 'rgba(4, 47, 46, 0.92)',
        accent: '#ccfbf1',
      },
      heavy: {
        top: 'rgba(202, 138, 4, 0.86)',
        bot: 'rgba(133, 77, 14, 0.92)',
        border: '#fef08a',
        pill: 'rgba(84, 45, 5, 0.92)',
        accent: '#fef9c3',
      },
      mul: {
        top: 'rgba(139, 92, 246, 0.82)',
        bot: 'rgba(76, 29, 149, 0.90)',
        border: '#ddd6fe',
        pill: 'rgba(46, 16, 101, 0.92)',
        accent: '#f3e8ff',
      },
      weapon: {
        top: 'rgba(245, 158, 11, 0.86)',
        bot: 'rgba(180, 83, 9, 0.92)',
        border: '#fef08a',
        pill: 'rgba(113, 45, 4, 0.92)',
        accent: '#fef9c3',
      },
      fireRate: {
        top: 'rgba(168, 85, 247, 0.82)',
        bot: 'rgba(88, 28, 135, 0.90)',
        border: '#e9d5ff',
        pill: 'rgba(59, 7, 100, 0.92)',
        accent: '#f3e8ff',
      },
      damage: {
        top: 'rgba(249, 115, 22, 0.85)',
        bot: 'rgba(154, 52, 18, 0.92)',
        border: '#fed7aa',
        pill: 'rgba(104, 30, 8, 0.92)',
        accent: '#ffedd5',
      },
      tank: {
        top: 'rgba(6, 182, 212, 0.84)',
        bot: 'rgba(14, 116, 144, 0.92)',
        border: '#a5f3fc',
        pill: 'rgba(8, 51, 68, 0.92)',
        accent: '#cffafe',
      },
      hazard: {
        top: 'rgba(244, 63, 94, 0.84)',
        bot: 'rgba(159, 18, 57, 0.92)',
        border: '#fecdd3',
        pill: 'rgba(96, 8, 30, 0.92)',
        accent: '#ffe4e6',
      },
    };
    const pal = palette[kind];

    // Card inner panel
    const grad = ctx.createLinearGradient(0, 22, 0, 328);
    grad.addColorStop(0, pal.top);
    grad.addColorStop(1, pal.bot);
    ctx.fillStyle = grad;
    roundRect(ctx, 26, 26, 460, 294, 42);
    ctx.fill();

    ctx.lineWidth = 10;
    ctx.strokeStyle = ratio <= 0.25 ? '#fde047' : pal.border;
    roundRect(ctx, 26, 26, 460, 294, 42);
    ctx.stroke();

    ctx.lineWidth = 3;
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.55)';
    roundRect(ctx, 42, 42, 428, 262, 30);
    ctx.stroke();

    // Top Prize / Threat Banner Pill
    ctx.fillStyle = pal.pill;
    roundRect(ctx, 56, 48, 400, 74, 24);
    ctx.fill();
    ctx.lineWidth = 4;
    ctx.strokeStyle = pal.border;
    roundRect(ctx, 56, 48, 400, 74, 24);
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const labelFontSize = rewardLabel.length > 13 ? 34 : rewardLabel.length > 10 ? 40 : 46;
    ctx.font = `900 ${labelFontSize}px "Chakra Petch", Arial, sans-serif`;
    ctx.lineWidth = 8;
    ctx.lineJoin = 'round';
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.72)';
    ctx.strokeText(rewardLabel, 256, 86);
    ctx.fillStyle = '#ffffff';
    ctx.fillText(rewardLabel, 256, 86);

    // HUGE Center Countdown HP Number (counts down toward 0!)
    const hpText = String(roundedHp);
    const hpFontSize = hpText.length <= 2 ? 156 : hpText.length === 3 ? 132 : 108;
    ctx.font = `900 ${hpFontSize}px "Chakra Petch", Arial, sans-serif`;
    ctx.lineWidth = 18;
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.78)';
    ctx.strokeText(hpText, 256, 206);
    ctx.fillStyle = ratio <= 0.25 ? '#fde047' : '#ffffff';
    ctx.fillText(hpText, 256, 206);

    // Subtle helper micro-label above bar
    ctx.font = '800 22px "Chakra Petch", Arial, sans-serif';
    ctx.lineWidth = 5;
    ctx.strokeText(kind === 'hazard' ? 'QUEBRE P/ EVITAR' : 'ATIRE ATÉ ZERAR!', 256, 290);
    ctx.fillStyle = pal.accent;
    ctx.fillText(kind === 'hazard' ? 'QUEBRE P/ EVITAR' : 'ATIRE ATÉ ZERAR!', 256, 290);

    // Bottom Depleting HP Progress Bar
    ctx.fillStyle = 'rgba(15, 23, 42, 0.90)';
    roundRect(ctx, 56, 332, 400, 32, 16);
    ctx.fill();
    ctx.lineWidth = 4;
    ctx.strokeStyle = '#ffffff';
    roundRect(ctx, 56, 332, 400, 32, 16);
    ctx.stroke();

    if (ratio > 0.001) {
      const fillW = Math.max(18, 388 * ratio);
      const barGrad = ctx.createLinearGradient(62, 0, 450, 0);
      if (ratio <= 0.25) {
        barGrad.addColorStop(0, '#4ade80');
        barGrad.addColorStop(1, '#fde047');
      } else if (kind === 'hazard') {
        barGrad.addColorStop(0, '#ff4d6d');
        barGrad.addColorStop(1, '#fb923c');
      } else {
        barGrad.addColorStop(0, '#38bdf8');
        barGrad.addColorStop(1, '#60a5fa');
      }
      ctx.fillStyle = barGrad;
      roundRect(ctx, 62, 338, fillW, 20, 10);
      ctx.fill();
    }

    this.texture.needsUpdate = true;
  }

  public dispose(): void {
    this.texture.dispose();
  }
}

export class BarrelLabelCanvas {
  public readonly canvas: HTMLCanvasElement;
  public readonly ctx: CanvasRenderingContext2D;
  public readonly texture: THREE.CanvasTexture;
  private lastKey = '';

  constructor() {
    this.canvas = document.createElement('canvas');
    this.canvas.width = 512;
    this.canvas.height = 384;
    this.ctx = this.canvas.getContext('2d')!;
    this.texture = new THREE.CanvasTexture(this.canvas);
    this.texture.colorSpace = THREE.SRGBColorSpace;
    this.texture.anisotropy = 4;
  }

  public update(hp: number, label: string, kind: BarrelRewardKind): void {
    const roundedHp = Math.max(0, Math.ceil(hp));
    const key = `${roundedHp}|${label}|${kind}`;
    if (key === this.lastKey) return;
    this.lastKey = key;

    const ctx = this.ctx;
    ctx.clearRect(0, 0, 512, 384);

    const palette: Record<BarrelRewardKind, [string, string, string]> = {
      explosive: ['#dc2626', '#7f1d1d', '#fde047'],
      weapon: ['#f59e0b', '#92400e', '#fef08a'],
      tank: ['#0284c7', '#0c4a6e', '#7dd3fc'],
      fireRate: ['#8b5cf6', '#4c1d95', '#ddd6fe'],
      squad: ['#10b981', '#065f46', '#6ee7b7'],
      elite: ['#ea580c', '#9a3412', '#fed7aa'],
      sniper: ['#0d9488', '#115e59', '#99f6e4'],
      heavy: ['#ca8a04', '#854d0e', '#fef08a'],
    };
    const [topCol, botCol, border] = palette[kind];

    // Reward top badge
    const grad = ctx.createLinearGradient(0, 20, 0, 168);
    grad.addColorStop(0, topCol);
    grad.addColorStop(1, botCol);
    ctx.fillStyle = grad;
    roundRect(ctx, 28, 22, 456, 142, 34);
    ctx.fill();
    ctx.lineWidth = 10;
    ctx.strokeStyle = border;
    roundRect(ctx, 28, 22, 456, 142, 34);
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const fontSz = label.length > 10 ? 54 : 66;
    ctx.font = `900 ${fontSz}px "Chakra Petch", Arial, sans-serif`;
    ctx.lineWidth = 12;
    ctx.lineJoin = 'round';
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.72)';
    ctx.strokeText(label, 256, 95);
    ctx.fillStyle = '#ffffff';
    ctx.fillText(label, 256, 95);

    // HP pill
    ctx.fillStyle = 'rgba(15, 23, 42, 0.92)';
    roundRect(ctx, 108, 198, 296, 148, 40);
    ctx.fill();
    ctx.lineWidth = 10;
    ctx.strokeStyle = '#ffffff';
    roundRect(ctx, 108, 198, 296, 148, 40);
    ctx.stroke();

    ctx.font = '900 104px "Chakra Petch", Arial, sans-serif';
    ctx.lineWidth = 14;
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.7)';
    ctx.strokeText(String(roundedHp), 256, 276);
    ctx.fillStyle = kind === 'explosive' ? '#fde047' : '#ffffff';
    ctx.fillText(String(roundedHp), 256, 276);

    // Pointer triangle down to barrel
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.moveTo(234, 346);
    ctx.lineTo(278, 346);
    ctx.lineTo(256, 374);
    ctx.closePath();
    ctx.fill();

    this.texture.needsUpdate = true;
  }

  public dispose(): void {
    this.texture.dispose();
  }
}

function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}
