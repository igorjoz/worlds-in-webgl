import type { Quality } from './config';

export interface QualityAdjustment { quality: Quality; scale: number }
const levels: Quality[] = ['economy', 'standard', 'realistic'];

/** Windowed frame-time controller. Resolution changes precede simulation changes. */
export class AutoQuality {
  private samples: number[] = [];
  private elapsed = 0;
  private settle = 2500;
  private upgradeDelay = 0;
  reset() { this.samples = []; this.elapsed = 0; this.settle = 2500; }
  sample(frameMs: number, quality: Quality, scale: number, allowHigherProfiles: boolean): QualityAdjustment | undefined {
    if (!Number.isFinite(frameMs) || frameMs <= 0) return;
    this.upgradeDelay = Math.max(0, this.upgradeDelay - frameMs);
    if (this.settle > 0) { this.settle -= frameMs; return; }
    this.samples.push(frameMs);
    this.elapsed += frameMs;
    if (this.elapsed < 6000 || this.samples.length < 12) return;
    const ordered = this.samples.sort((a, b) => a - b);
    const p75 = ordered[Math.floor(ordered.length * 0.75)];
    this.samples = []; this.elapsed = 0;
    const level = levels.indexOf(quality);
    if (p75 > 38) {
      this.upgradeDelay = 30000;
      this.settle = 2500;
      if (scale > 0.56) return { quality, scale: Math.max(0.55, Math.round((scale - 0.15) * 100) / 100) };
      if (level > 0) return { quality: levels[level - 1], scale: 1 };
    }
    if (p75 < 25 && !this.upgradeDelay) {
      this.settle = 2500;
      if (scale < 1) return { quality, scale: Math.min(1, Math.round((scale + 0.15) * 100) / 100) };
      if (allowHigherProfiles && level < levels.length - 1) return { quality: levels[level + 1], scale: 1 };
    }
  }
}
