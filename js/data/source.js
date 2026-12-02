/**
 * 数据源边界：界面只订阅标准帧，不直接读取仿真模型。
 * 本地模型按固定一秒步长推进；正式字段约束见 docs/数据帧Schema.json。
 * 帧字段约定：timestamp、simTimeSec、environment、devices、storage、diesel、loads、bus、ems。
 * powerKw 使用千瓦；storage.powerKw 正值充电、负值放电；soc 使用 0～1。
 */
import { CONFIG, DEVICE_META, SCENARIOS } from '../config.js';
import { Environment } from '../sim/environment.js';
import { generationDevices, platformLoads } from '../sim/devices.js';
import { EMS } from '../sim/ems.js';

/** 管理订阅与生命周期的公共数据源基类。 */
export class DataSource {
  constructor() {
    this.listeners = new Set();
    this.running = false;
    this.frame = null;
  }

  start() { this.running = true; }
  stop() { this.running = false; }

  /** 返回取消订阅函数，便于将来页面销毁时释放监听器。 */
  onFrame(callback) {
    this.listeners.add(callback);
    return () => this.listeners.delete(callback);
  }

  /** 已校验的数据帧统一从此处派发。 */
  emitFrame(frame) {
    this.frame = frame;
    this.listeners.forEach(callback => callback(frame));
  }

  /** 真实源默认不接受本地演示工况与时钟控制。 */
  setScenario() {}
  setSpeed() {}
}

/** 本地演示数据源；所有遥测均为演示计算，不代表实测设备能力。 */
export class SimulatedSource extends DataSource {
  constructor() {
    super();
    this.scenario = { weather: 'normal', peak: false };
    this.speed = CONFIG.clock.defaultSpeed;
    this.history = [];
    this.hourly = [];
    this.accumulator = 0;
    this.elapsedSec = 0;
    this.simTimeSec = CONFIG.clock.initialHour * 3600;
    this.clockTimeSec = this.simTimeSec;
    this.environmentModel = new Environment();
    this.ems = new EMS();
    this.counters = new Map();
    this.frame = this.buildFrame(0);
    this.recordHistory();
  }

  start() { super.start(); this.emitFrame(this.frame); }

  /** 场景时钟跳转与计时器分离，切场景不会凭空消耗电量或推进启停延时。 */
  setScenario(scenario) {
    const previous = this.scenario.weather;
    const previousPeak = this.scenario.peak;
    this.scenario = { ...this.scenario, ...scenario };
    if (scenario.weather === 'normal' && previous !== 'normal') this.clockTimeSec = Math.floor(this.clockTimeSec / 86400) * 86400 + 8 * 3600;
    if (scenario.weather === 'night' && previous !== 'night') this.clockTimeSec = Math.floor(this.clockTimeSec / 86400) * 86400 + 22 * 3600;
    this.ems.log('演示工况切换', SCENARIOS[this.scenario.weather], this.scenario.peak ? '负载高峰已叠加' : '按日内负载规律运行', 'system', 'scenario');
    if (this.scenario.peak && !previousPeak) this.ems.log('全作业原始请求可能超过435 kW', '协调清洗与冷库作业功率', '总请求限制到435 kW，增氧与通信不参与协调；与故障切负荷分别统计', 'loads', 'coordination');
    this.emitFrame(this.buildFrame(0));
  }

  setSpeed(multiplier) {
    if (Number.isFinite(multiplier)) this.speed = Math.max(CONFIG.clock.minSpeed, Math.min(CONFIG.clock.maxSpeed, multiplier));
  }

  /** 真实帧间隔最大按 0.1 秒计算，避免浏览器后台恢复时仿真突然跃进。 */
  advance(realDt) {
    if (!this.running || !Number.isFinite(realDt) || realDt <= 0) return this.frame;
    this.accumulator += Math.min(realDt, CONFIG.clock.maxRealDt) * this.speed;
    const count = Math.floor(this.accumulator + 1e-9);
    if (count) {
      this.accumulator -= count;
      if (Math.abs(this.accumulator) < 1e-9) this.accumulator = 0;
      this.step(count);
    }
    return this.frame;
  }

  /** 无浏览器测试入口；每个循环仍是完整的一仿真秒，不跨步近似积分。 */
  step(count = 1) {
    for (let i = 0; i < Math.floor(count); i++) {
      this.elapsedSec += CONFIG.clock.stepSec;
      this.simTimeSec += CONFIG.clock.stepSec;
      this.clockTimeSec += CONFIG.clock.stepSec;
      this.frame = this.buildFrame(CONFIG.clock.stepSec);
      this.recordHistory();
    }
    this.emitFrame(this.frame);
    return this.frame;
  }

  /** 生成统一数据帧；所有控制时长使用 elapsedSec，显示时间可独立跳转。 */
  buildFrame(dt) {
    const environment = this.environmentModel.sample(this.elapsedSec, this.clockTimeSec, this.scenario.weather, dt > 0);
    const timestamp = new Date(Date.parse(`${CONFIG.date}T00:00:00Z`) + this.clockTimeSec * 1000).toISOString().slice(0, 19) + CONFIG.timezoneOffset;
    this.ems.time = timestamp.slice(11, 19);
    const rawDevices = generationDevices(environment, this.scenario, this.elapsedSec);
    const loads = platformLoads(environment, this.scenario, this.elapsedSec);
    const result = this.ems.update(rawDevices, loads, this.elapsedSec, dt);
    const zeroMetrics = { change10Pct: 0, std60Pct: 0, deviationPct: 0 };
    const additional = [
      { id: 'storage', powerKw: result.storage.powerKw, units: [] },
      { id: 'diesel', powerKw: result.diesel.unit1.powerKw + result.diesel.unit2.powerKw, units: [result.diesel.unit1, result.diesel.unit2].map((unit, index) => ({ id: `diesel-${index + 1}`, ...unit, alarm: false })) },
      { id: 'loads', powerKw: result.bus.totalLoadKw, units: result.loads.map(load => ({ id: load.id, powerKw: load.powerKw, alarm: load.unservedKw > 0 })) },
    ].map(device => ({ ...DEVICE_META[device.id], availableKw: device.powerKw, alarm: false, alarmReason: '', metrics: { ...zeroMetrics }, fault: false, ...device }));
    const devices = [...result.devices, ...additional].map(device => {
      const counter = this.counters.get(device.id) || { energyKwh: 0, runTimeSec: 0 };
      counter.energyKwh += Math.abs(device.powerKw) * dt / 3600;
      if (Math.abs(device.powerKw) > 0.01) counter.runTimeSec += dt;
      this.counters.set(device.id, counter);
      return { ...device, ...counter, voltageV: CONFIG.bus.voltageV, currentA: device.powerKw * 1000 / CONFIG.bus.voltageV, voltageBasis: '直流等效接口（仿真）', efficiency: device.id === 'storage' ? (device.powerKw >= 0 ? CONFIG.storage.chargeEfficiency : CONFIG.storage.dischargeEfficiency) : 1 - CONFIG.bus.lossFraction };
    });
    const throughputKw = result.bus.totalGenerationKw + Math.max(0, -result.storage.powerKw);
    return {
      timestamp, simTimeSec: this.simTimeSec, clockTimeSec: this.clockTimeSec, simulationElapsedSec: this.elapsedSec,
      simulated: true, parameterStatus: CONFIG.parameterStatus, scenario: { ...this.scenario },
      environment, ...result, devices,
      rectifier: {
        simulated: true, temperatureC: environment.ambientTemp + CONFIG.rectifier.ambientRiseC + CONFIG.rectifier.loadRiseC * throughputKw / CONFIG.rectifier.referenceThroughputKw,
        baseTemperatureC: environment.ambientTemp + CONFIG.rectifier.baseRiseC + CONFIG.rectifier.baseLoadRiseC * throughputKw / CONFIG.rectifier.referenceThroughputKw,
        efficiency: 1 - CONFIG.bus.lossFraction, mpptEfficiency: CONFIG.rectifier.mpptEfficiency,
        heartbeatMs: CONFIG.rectifier.heartbeatBaseMs + CONFIG.rectifier.heartbeatSwingMs * Math.sin(this.elapsedSec / CONFIG.rectifier.heartbeatTimeScaleSec), protectionClosed: true,
      },
    };
  }

  /** 历史只记录实际推进的数据；启动时不伪造过去八小时的采样。 */
  recordHistory() {
    const f = this.frame;
    const power = Object.fromEntries(f.devices.map(device => [device.id, device.powerKw]));
    const sample = { simTimeSec: f.simTimeSec, clockTimeSec: f.clockTimeSec, wind: power.wind, pv: power.pv, wave: power.wave, tidal: power.tidal, diesel: power.diesel, load: power.loads, soc: f.storage.soc, busVoltage: f.bus.voltageV, power };
    this.history.push(sample);
    if (this.history.length > CONFIG.history.seconds) this.history.shift();
    if (this.elapsedSec % CONFIG.history.minuteIntervalSec === 0) {
      this.hourly.push(sample);
      if (this.hourly.length > CONFIG.history.minutes) this.hourly.shift();
    }
  }
}

/**
 * 真实数据源预留空壳，当前不建立任何网络连接。
 * 后续可在 start 中建立 WebSocket 或 MQTT over WebSocket 订阅，
 * 接收 JSON 后检查字段、单位、时间戳与设备编号，再调用 emitFrame。
 * stop 中应关闭订阅并释放连接；重连与鉴权应由真实网关对接需求定义。
 * 真实数据不得与本地演示数据混合；setScenario/setSpeed 默认不产生远程控制。
 */
export class RemoteSource extends DataSource {
  constructor() { super(); }
}
