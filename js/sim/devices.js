/** 发电与负载模型，统一使用 kW；导出的单机公式同时供特性曲线使用。 */
import { CONFIG, DEVICE_META, LOADS } from '../config.js';
const rated = Object.fromEntries(LOADS.map(load => [load.id, load.ratedKw]));

/** 单台风机：切入至额定段为立方律，超过切出风速立即保护停机。 */
export function windPower(v) {
  const c = CONFIG.wind;
  if (v < c.cutIn || v > c.cutOut) return 0;
  return v >= c.ratedSpeed ? c.unitKw : c.unitKw * (v ** 3 - c.cutIn ** 3) / (c.ratedSpeed ** 3 - c.cutIn ** 3);
}

/** 全阵光伏：组件温度修正；第二参数是组件温度而非环境温度。 */
export function pvPower(irradiance, cellTemp) {
  const c = CONFIG.pv;
  return Math.max(0, c.ratedKw * irradiance / 1000 * c.efficiency * (1 + c.temperatureCoefficient * (cellTemp - c.referenceTemp)));
}

/** 单个浮子：波能密度 × 捕获宽度 × 综合效率，并受单机额定限制。 */
export function wavePower(height, period) {
  const c = CONFIG.wave;
  return Math.min(c.unitKw, Math.max(0, c.powerCoefficient * height ** 2 * period * c.widthM * c.captureEfficiency));
}

/** 单台海流机：动能通量随速度三次方变化，低于切入速度无输出。 */
export function tidalPower(velocity) {
  const c = CONFIG.tidal;
  return velocity < c.cutIn ? 0 : Math.min(c.unitKw, 0.5 * c.waterDensity * c.areaM2 * c.powerCoefficient * velocity ** 3 / 1000);
}

/** 机位风速同时驱动风电功率、旋转和强风切出提示。 */
export function windAt(speed,index){
  return speed*(1+(index?1:-1)*CONFIG.wind.spatialDifference);
}

/** 子机与总设备都保留可用出力，后续 EMS 才计算限功率后的实际汇入量。 */
export function generationDevices(environment, scenario, elapsedSec) {
  const e = environment;
  const definitions = [
    ['wind', Array.from({ length: CONFIG.wind.count }, (_, i) => ({ powerKw: windPower(windAt(e.windSpeed,i)), ratedKw: CONFIG.wind.unitKw }))],
    ['pv', [{ powerKw: pvPower(e.irradiance, e.cellTemp), ratedKw: CONFIG.pv.ratedKw }]],
    ['wave', Array.from({ length: CONFIG.wave.count }, (_, i) => ({ powerKw: scenario.weather === 'fault' && i === 0 ? 0 : wavePower(e.waveHeight, e.wavePeriod) * (0.985 + 0.015 * Math.cos(elapsedSec / 12 + i)), ratedKw: CONFIG.wave.unitKw, fault: scenario.weather === 'fault' && i === 0 }))],
    ['tidal', Array.from({ length: CONFIG.tidal.count }, () => ({ powerKw: tidalPower(e.tidalVelocity), ratedKw: CONFIG.tidal.unitKw }))],
  ];
  return definitions.map(([id, units]) => ({
    id, ...DEVICE_META[id],
    powerKw: units.reduce((sum, unit) => sum + unit.powerKw, 0),
    fault: units.some(unit => unit.fault),
    units: units.map((unit, index) => ({ id: `${id}-${index + 1}`, ...unit, fault: Boolean(unit.fault) })),
  }));
}

/** 高峰时协调清洗等可中断作业，把总请求限制到 435 kW，保留增氧与通信。 */
export function platformLoads(environment, scenario, elapsedSec, work = null) {
  const hour = environment.hour;
  const night = hour < 6 || hour >= 18;
  const feed = (hour >= 6 && hour < 7) || (hour >= 12 && hour < 13) || (hour >= 18 && hour < 19);
  const livingPeak = (hour >= 6 && hour < 9) || (hour >= 18 && hour < 22);
  const powers = {
    lift: 0, feeding: scenario.peak || feed ? rated.feeding : CONFIG.loads.feedingStandbyKw,
    oxygen: rated.oxygen * (night ? CONFIG.loads.nightOxygenFactor : 1),
    pump: rated.pump * (1 + CONFIG.loads.pumpVariation * Math.sin(elapsedSec / 31)),
    cleaning: scenario.peak || (hour >= 10 && hour < 14) ? rated.cleaning : 0,
    cold: scenario.peak ? rated.cold : CONFIG.loads.coldMinKw + (rated.cold - CONFIG.loads.coldMinKw) / 2 * (1 + Math.sin(elapsedSec / 90)),
    communication: rated.communication,
    living: scenario.peak || livingPeak ? rated.living : CONFIG.loads.livingOffPeakKw,
    lighting: night ? rated.lighting : 0,
  };
  if (work) work.requests(powers, elapsedSec);
  const uncoordinated = { ...powers };
  let excess = Math.max(0, Object.values(powers).reduce((a, b) => a + b, 0) - CONFIG.loads.peakLimitKw);
  for (const id of ['cleaning', 'cold', 'lift']) {
    const reduction = Math.min(powers[id], excess);
    powers[id] -= reduction;
    excess -= reduction;
  }
  return LOADS.map(load => ({ ...load, requestedKw: powers[load.id], originalRequestedKw: uncoordinated[load.id], coordinatedKw: uncoordinated[load.id] - powers[load.id], powerKw: powers[load.id], shed: false, unservedKw: 0 }));
}

/** 日照为零或静风时，历史波动判据仍可处于恢复观察期，零出力本身不表示设备损坏。 */
export function resourceIdle(device,environment){
  return !device?.fault && device?.powerKw===0 && (
    (device.id==='wind' && environment.windSpeed<CONFIG.wind.cutIn) ||
    (device.id==='pv' && environment.irradiance<=0)
  );
}
