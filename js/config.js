/**
 * 海天经纬演示系统统一参数。
 * 本文件数值来自开发任务书的演示设定，不代表原型额定参数、实测数据或认证结论。
 * 调整容量时必须同步检查功率守恒与调度场景；PPT 仅用于结构与构想参考。
 */
export const COLORS = {
  wind: '#22d3ee', pv: '#facc15', wave: '#3b82f6', tidal: '#a855f7',
  storage: '#22c55e', diesel: '#f97316', loads: '#e2e8f0',
  bus: '#e2e8f0', alarm: '#ef4444', recovering: '#ffb554',
};

/** 统一设备名称、额定容量和颜色，供仿真、标签与图表共同引用。 */
export const DEVICE_META = {
  wind: { name: '风电机组', ratedKw: 600, color: COLORS.wind },
  pv: { name: '光伏阵列', ratedKw: 200, color: COLORS.pv },
  wave: { name: '波浪能装置', ratedKw: 100, color: COLORS.wave },
  tidal: { name: '海流能装置', ratedKw: 100, color: COLORS.tidal },
  storage: { name: '磷酸铁锂储能', ratedKw: 500, color: COLORS.storage },
  diesel: { name: '备用柴油机组', ratedKw: 800, color: COLORS.diesel },
  loads: { name: '平台负载', ratedKw: 435, color: COLORS.loads },
};

/** 通信不可切除；增氧在其他可切负载均已退出后才允许切除。 */
export const LOADS = [
  { id: 'lift', name: '网衣升降', ratedKw: 36, priority: 2, sheddable: true },
  { id: 'feeding', name: '投喂系统', ratedKw: 80, priority: 3, sheddable: true },
  { id: 'oxygen', name: '增氧系统', ratedKw: 60, priority: 6, sheddable: true },
  { id: 'pump', name: '水循环泵', ratedKw: 120, priority: 4, sheddable: true },
  { id: 'cleaning', name: '网衣清洗机器人', ratedKw: 30, priority: 1, sheddable: true },
  { id: 'cold', name: '冷库制冷', ratedKw: 60, priority: 1, sheddable: true },
  { id: 'communication', name: '监测与卫星通信', ratedKw: 15, priority: 6, sheddable: false },
  { id: 'living', name: '生活区用电', ratedKw: 50, priority: 5, sheddable: true },
  { id: 'lighting', name: '平台与航标照明', ratedKw: 20, priority: 2, sheddable: true },
];

export const SCENARIOS = {
  normal: '正常工况', typhoon: '台风阵风', rain: '连续阴雨',
  night: '夜间静风', fault: '波浪能故障', hypoxia:'低氧来流',
};

/** 阈值、容量与物理模型统一采用秒、千瓦、千瓦时及百分比小数。 */
export const CONFIG = {
  parameterStatus: '仿真假设，非实测参数',
  date: '2026-12-02', timezoneOffset: '+08:00',
  clock: { initialHour: 8, stepSec: 1, maxRealDt: 0.1, minSpeed: 1, maxSpeed: 600, defaultSpeed: 60 },
  history: { seconds: 600, minutes: 1440, minuteIntervalSec: 60 },
  wind: { count: 2, unitKw: 300, cutIn: 3, ratedSpeed: 12, cutOut: 25, normalSpeed: 8.5, nightSpeed: 2, spatialDifference: 0.03 },
  pv: { ratedKw: 200, areaM2: 1200, efficiency: 0.85, temperatureCoefficient: -0.004, referenceTemp: 25, temperatureRisePerIrradiance: 0.03 },
  wave: { count: 4, unitKw: 25, widthM: 2, captureEfficiency: 0.3, powerCoefficient: 0.49, normalHeight: 1.4, normalPeriod: 6.5, typhoonHeight: 4.2 },
  tidal: { count: 2, unitKw: 50, diameterM: 6, areaM2: 28.3, powerCoefficient: 0.35, waterDensity: 1025, cutIn: 0.5, peakSpeed: 1.8, periodHours: 12.42 },
  storage: { capacityKwh: 1200, maxPowerKw: 500, minSoc: 0.15, maxSoc: 0.95, initialSoc: 0.65, chargeEfficiency: 0.95, dischargeEfficiency: 0.95 },
  // 柴油机采用演示用连续调功模型；120 kW 回充与 65% 回充目标均为调度假设。
  diesel: { count: 2, unitKw: 400, startDelaySec: 60, minRunSec: 600, surplusStopSec: 300, stopSoc: 0.6, recoveryChargeKw: 120, recoverySoc: 0.65 },
  bus: { voltageV: 750, maxVoltageDeviationV: 15, lossFraction: 0.03 },
  // 装置温升与心跳仅用于演示估计，不是电热设计结果或网络实测。
  rectifier: { mpptEfficiency: 0.98, ambientRiseC: 15, loadRiseC: 20, referenceThroughputKw: 1500, baseRiseC: 8, baseLoadRiseC: 10, heartbeatBaseMs: 20, heartbeatSwingMs: 3, heartbeatTimeScaleSec: 9 },
  environment: { ambientTemp: 24, normalCloud: 0.9, rainCloud: 0.12, ouReversion: 0.04, ouNoise: 0.045, seed: 20261202 },
  // 六笼分别驱动卷扬、投喂和增氧。网深与作业效率只用于交互推演。
  farm: { count: 6, pitch: 37, radius: 19.6, depth: 14, initialDepth: { A05: 12.5 }, shallow: 8, liftMps: 0.01,
    boostKw: 3, feedingKgPerKwh: 8, oxygenTarget: 6, fishPerPen: 64,
    // A03 低氧来流为局部混合推演参数，不代表任何具体养殖品种的安全标准。
    inflow:{pen:'A03',equilibrium:5.55,mixingSec:150} },
  loads: { peakLimitKw: 435, pumpVariation: 0.05, nightOxygenFactor: 1.3, feedingStandbyKw: 5, coldMinKw: 48, livingOffPeakKw: 28 },
  ems: {
    changeWindowSec: 10, changeThreshold: 0.3,
    stdWindowSec: 60, stdThreshold: 0.15,
    predictionWindowSec: 300, predictionThreshold: 0.4, predictionFloor: 0.1,
    alarmClearSec: 30, criticalSoc: 0.2, highSoc: 0.3, mediumSoc: 0.4,
    forecastHours: 0.5, highHoldHours: 4, restoreStableSec: 30, maxLogs: 50,
  },
};
