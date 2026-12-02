/** 可重复的海况演示模型；所有随机变化只在固定仿真秒推进时更新。 */
import { CONFIG } from '../config.js';

const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

/** 固定种子便于复现物理模型、波动告警与不同播放倍速的测试结果。 */
export class Environment {
  constructor(seed = CONFIG.environment.seed) {
    this.seed = seed >>> 0;
    this.ou = 0;
  }

  random() {
    this.seed = (1664525 * this.seed + 1013904223) >>> 0;
    return this.seed / 4294967296;
  }

  /** OU 均值回归项以一秒离散；显示时钟可跳转，噪声时钟保持连续。 */
  sample(elapsedSec, clockTimeSec, weather, advance = true) {
    if (advance) {
      const noise = (this.random() + this.random() + this.random() + this.random() - 2) * Math.sqrt(3);
      this.ou += -CONFIG.environment.ouReversion * this.ou + CONFIG.environment.ouNoise * noise;
    }
    const hour = ((clockTimeSec / 3600) % 24 + 24) % 24;
    const night = hour < 6 || hour >= 18;
    const diurnal = 0.2 * Math.sin(2 * Math.PI * (hour - 8) / 24);
    let windSpeed = CONFIG.wind.normalSpeed + diurnal + this.ou;
    if (weather === 'night') windSpeed = clamp(CONFIG.wind.nightSpeed + this.ou, 0, CONFIG.wind.cutIn - 0.1);
    if (weather === 'typhoon') windSpeed = 20.5 + 6.5 * Math.sin(elapsedSec / 12) + this.ou;
    const cloudFactor = weather === 'rain'
      ? clamp(CONFIG.environment.rainCloud + 0.015 * Math.sin(elapsedSec / 95), 0.1, 0.22)
      : clamp(CONFIG.environment.normalCloud + 0.035 * Math.sin(elapsedSec / 180), 0.85, 1);
    const irradiance = night ? 0 : 1000 * Math.max(0, Math.sin(Math.PI * (hour - 6) / 12)) * cloudFactor;
    const ambientTemp = CONFIG.environment.ambientTemp + 1.5 * Math.sin(2 * Math.PI * (hour - 8) / 24);
    const waveBase = weather === 'typhoon' ? CONFIG.wave.typhoonHeight : CONFIG.wave.normalHeight;
    const waveHeight = Math.max(0.1, waveBase + (weather === 'typhoon' ? 0.6 : 0.2) * Math.sin(elapsedSec / 150));
    const wavePeriod = CONFIG.wave.normalPeriod + 0.5 * Math.sin(elapsedSec / 270);
    // 使用速度的绝对值表示涨、落潮的能量；零附近扰动也限制为非负。
    const tidalVelocity = Math.max(0, CONFIG.tidal.peakSpeed * Math.abs(Math.sin(2 * Math.PI * clockTimeSec / (CONFIG.tidal.periodHours * 3600))) + 0.012 * Math.sin(elapsedSec / 25));
    return {
      hour, windSpeed: Math.max(0, windSpeed), windDirection: 125 + 12 * Math.sin(elapsedSec / 300),
      irradiance, ambientTemp, cellTemp: ambientTemp + CONFIG.pv.temperatureRisePerIrradiance * irradiance,
      cloudFactor, waveHeight, wavePeriod, tidalVelocity,
    };
  }
}
