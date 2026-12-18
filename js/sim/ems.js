/**
 * EMS 演示调度器：源侧波动、储能补偿、限功率、切负载与备用机启停。
 * 功率平衡使用实际汇入量；电池内部能量与储能接口功率分开计算。
 */
import { CONFIG } from '../config.js';

const sumPower = items => items.reduce((sum, item) => sum + item.powerKw, 0);
const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

/** 先判短缺，随后紧张覆盖全部剩余的四小时以内缺口，避免半小时至一小时漏判。 */
export function classifyTension(soc, deficitKw) {
  const availableKwh = Math.max(0, (soc - CONFIG.storage.minSoc) * CONFIG.storage.capacityKwh);
  const deliverableKwh = availableKwh * CONFIG.storage.dischargeEfficiency;
  const holdHours = deficitKw > 1e-9 ? deliverableKwh / deficitKw : null;
  let level = 'NORMAL';
  if (soc < CONFIG.ems.criticalSoc || deficitKw * CONFIG.ems.forecastHours > deliverableKwh) level = 'CRITICAL';
  else if (soc < CONFIG.ems.highSoc || (holdHours !== null && holdHours <= CONFIG.ems.highHoldHours)) level = 'HIGH';
  else if (deficitKw > 1e-9 || soc <= CONFIG.ems.mediumSoc) level = 'MEDIUM';
  return { level, availableKwh, deliverableKwh, holdHours };
}

/** 有限状态均由仿真秒驱动；暂停或渲染帧率变化不会推进延时判据。 */
export class EMS {
  constructor() {
    this.soc = CONFIG.storage.initialSoc;
    this.units = Array.from({ length: CONFIG.diesel.count }, () => ({ running: false, powerKw: 0, runTimeSec: 0 }));
    this.criticalDuration = 0;
    this.surplusDuration = 0;
    this.restoreDuration = 0;
    this.shed = new Set();
    this.monitors = new Map();
    this.logs = [];
    // 设备调节与全站日志共用事件编号。网箱指令、气象变化不会挤掉储能记录。
    this.storageLogs = [];
    this.logId = 0;
    this.time = '08:00:00';
    this.level = null;
    this.storageMode = null;
    this.curtailing = false;
  }

  /** 仅记录状态变化，防止每秒微小调整淹没有意义的启停与故障日志。 */
  log(reason, action, result, deviceId = 'system', type = 'dispatch', job, branchKw) {
    const event={ id: ++this.logId, time: this.time, reason, action, result, deviceId, type };
    if(job)event.job=job;
    if(Number.isFinite(branchKw))event.branchKw=branchKw;
    if(deviceId==='storage'&&type==='dispatch'){
      this.storageLogs.push(event);
      if(this.storageLogs.length>CONFIG.ems.maxLogs)this.storageLogs.shift();
    }
    this.logs.push(event);
    if (this.logs.length > CONFIG.ems.maxLogs) this.logs.shift();
  }

  /** 仅在演示时钟跨段跳转时调用。保留锁存告警，重新收集连续样本并从零计稳定期。 */
  restartPowerSampling() {
    for(const state of this.monitors.values()){
      state.samples.length=0;state.sum=0;state.clearSec=0;
    }
  }

  /** 模型中的双向、可调负载与自然发电源复用采样器。负均值按绝对值确定偏差基准。 */
  powerStats(id,powerKw,ratedKw,dt) {
    let state = this.monitors.get(id);
    if (!state) {
      state = { samples: [], sum: 0, alarm: false, clearSec: 0 };
      this.monitors.set(id, state);
    }
    const previousMean = state.samples.length ? state.sum / state.samples.length : powerKw;
    if (dt > 0 || !state.samples.length) {
      state.samples.push(powerKw);
      state.sum += powerKw;
      if (state.samples.length > CONFIG.ems.predictionWindowSec) state.sum -= state.samples.shift();
    }
    const recent10 = state.samples.slice(-CONFIG.ems.changeWindowSec - 1);
    const recent60 = state.samples.slice(-CONFIG.ems.stdWindowSec);
    const mean60 = recent60.reduce((a, b) => a + b, 0) / recent60.length;
    const variance = recent60.reduce((total, value) => total + (value - mean60) ** 2, 0) / recent60.length;
    const metrics = {
      change10Pct: (Math.max(...recent10) - Math.min(...recent10)) / ratedKw * 100,
      std60Pct: Math.sqrt(variance) / ratedKw * 100,
      deviationPct: Math.abs(powerKw - previousMean) / Math.max(Math.abs(previousMean), CONFIG.ems.predictionFloor * ratedKw) * 100,
    };
    return {state,metrics};
  }

  /** 仅对自然发电源判警。受控调度引起的功率变化只统计，不计入源侧告警。 */
  monitor(id, powerKw, ratedKw, fault, dt, online=0) {
    const {state,metrics}=this.powerStats(id,powerKw,ratedKw,dt);
    const reasons = [];
    if (fault) reasons.push('故障隔离');
    if (metrics.change10Pct > CONFIG.ems.changeThreshold * 100) reasons.push('10秒功率剧变');
    if (metrics.std60Pct > CONFIG.ems.stdThreshold * 100) reasons.push('60秒离散度超限');
    if (metrics.deviationPct > CONFIG.ems.predictionThreshold * 100) reasons.push('偏离5分钟均值');
    const before = state.alarm;
    if (reasons.length) { state.alarm = true; state.clearSec = 0; }
    else if (state.alarm) {
      state.clearSec += dt;
      if (state.clearSec >= CONFIG.ems.alarmClearSec) state.alarm = false;
    }
    if(state.alarm!==before){
      // 这里只知道检测结果。储能在哪个方向调节由后续调度决定，不能将每次告警都写成放电。
      const label=fault?'支路隔离':'出力波动';
      const outcome=fault?(online?'该路出力归零，另有 '+online+' 台仍在发电':'该支路已停止向母线送电'):'进入波动监测，按母线余缺调节';
      const reason=fault?['检测到设备故障',...reasons.slice(1)].join('、'):reasons.join('、');
      this.log(state.alarm?reason:'连续 '+CONFIG.ems.alarmClearSec+' 秒无超限',
        state.alarm?label:'解除波动告警',state.alarm?outcome:'出力波动已回到阈值内',id,'alarm');
    }
    return { metrics, alarm: state.alarm, recovering:state.alarm&&!reasons.length, alarmReason: state.alarm ? (reasons.join('、') || `恢复观察 ${state.clearSec}/30秒`) : '', fault: Boolean(fault) };
  }

  /** 发电源及其子机位分别监控；单机故障会向父设备聚合。 */
  monitorDevices(devices, dt) {
    return devices.map(device => {
      const online=device.units.filter(unit=>!unit.fault&&unit.powerKw>.01).length;
      const units = device.units.map(unit => ({ ...unit, ...this.monitor(unit.id, unit.powerKw, unit.ratedKw, unit.fault, dt, online), availableKw: unit.powerKw }));
      const own = this.monitor(device.id, device.powerKw, device.ratedKw, device.fault, dt, online);
      const childAlarm = units.find(unit => unit.alarm);
      // 组内仍有触发中的波动或隔离时，优先显示触发原因。
      const active=units.find(u=>u.alarm&&!u.recovering);
      const recovering=(own.recovering||(!own.alarm&&!!childAlarm))&&!active;
      return { ...device, ...own, recovering, availableKw: device.powerKw, units, alarm: own.alarm || Boolean(childAlarm), alarmReason: own.recovering&&active?active.alarmReason:own.alarmReason || (childAlarm ? `${childAlarm.id}：${childAlarm.alarmReason}` : '') };
    });
  }

  /** 柴油机调功采用理想连续功率模型；额定容量是上限，未声称是真机调速控制。 */
  dispatchDiesel(renewableKw, loadKw, chargeCapKw) {
    const eta = 1 - CONFIG.bus.lossFraction;
    const chargeTarget = this.soc < CONFIG.diesel.recoverySoc ? Math.min(CONFIG.diesel.recoveryChargeKw, chargeCapKw) : 0;
    let remaining = Math.max(0, (loadKw + chargeTarget) / eta - renewableKw);
    for (const unit of this.units) {
      unit.powerKw = unit.running ? Math.min(CONFIG.diesel.unitKw, remaining) : 0;
      remaining -= unit.powerKw;
    }
    return sumPower(this.units);
  }

  /** 求一秒内可行的功率分配，同时推进 SOC、告警与备用机计时器。 */
  update(rawDevices, requestedLoads, elapsedSec, dt = 1) {
    const eta = 1 - CONFIG.bus.lossFraction;
    const c = CONFIG.storage;
    const devices = this.monitorDevices(rawDevices, dt);
    const renewableAvailableKw = devices.reduce((sum, device) => sum + device.availableKw, 0);
    const requestedLoadKw = requestedLoads.reduce((sum, load) => sum + load.requestedKw, 0);
    // 以储能接口侧表达缺口，和可放电电量的单程效率保持一致。
    const deficitKw = Math.max(0, requestedLoadKw / eta - renewableAvailableKw);
    const tension = classifyTension(this.soc, deficitKw);
    this.criticalDuration = tension.level === 'CRITICAL' ? this.criticalDuration + dt : 0;
    this.surplusDuration = renewableAvailableKw * eta > requestedLoadKw + 1e-6 ? this.surplusDuration + dt : 0;
    for (const unit of this.units) if (unit.running) unit.runTimeSec += dt;

    if (!this.units[0].running && this.criticalDuration >= CONFIG.diesel.startDelaySec) {
      this.units[0] = { running: true, powerKw: 0, runTimeSec: 0 };
      this.log('能源短缺持续60秒', '1号柴油机自动并网启动', '额定400 kW备用能力投入', 'diesel', 'diesel');
    }
    if (this.units[0].running && !this.units[1].running && deficitKw > CONFIG.diesel.unitKw) {
      this.units[1] = { running: true, powerKw: 0, runTimeSec: 0 };
      this.log(`请求净缺口 ${deficitKw.toFixed(1)} kW 超过400 kW`, '2号柴油机自动并网启动', '增加400 kW备用能力', 'diesel', 'diesel');
    }
    for (const [index, unit] of this.units.entries()) {
      if (unit.running && this.soc > CONFIG.diesel.stopSoc && this.surplusDuration >= CONFIG.diesel.surplusStopSec && unit.runTimeSec >= CONFIG.diesel.minRunSec) {
        unit.running = false;
        unit.powerKw = 0;
        this.log('SOC、可再生盈余时长和最短运行时间同时达标', `${index + 1}号柴油机自动停机`, `本轮运行 ${unit.runTimeSec} 秒，已恢复可再生供电`, 'diesel', 'diesel');
      }
    }

    // 余量限制按实际一个仿真步计算，边界处不会先超充超放再强制裁剪。
    const stepHours = Math.max(dt, 1) / 3600;
    const chargeCapKw = Math.min(c.maxPowerKw, Math.max(0, (c.maxSoc - this.soc) * c.capacityKwh / c.chargeEfficiency / stepHours));
    const dischargeCapKw = Math.min(c.maxPowerKw, tension.deliverableKwh / stepHours);
    let dieselKw = this.dispatchDiesel(renewableAvailableKw, requestedLoadKw, chargeCapKw);
    const maximumSupplyKw = eta * (renewableAvailableKw + dieselKw + dischargeCapKw);
    const loads = requestedLoads.map(load => ({ ...load }));

    // 切负荷取决于当前步可供功率，恢复则要求储能余量可维持完整稳定期。
    // 在 15% 下限附近，切除负载后几秒积攒的电量只能支持短时放电。
    const sustainedKw = Math.min(c.maxPowerKw, tension.deliverableKwh * 3600 / CONFIG.ems.restoreStableSec);
    const recoverySupplyKw = eta * (renewableAvailableKw + dieselKw + sustainedKw);
    if (this.shed.size && recoverySupplyKw >= requestedLoadKw + 0.01) {
      this.restoreDuration += dt;
      if (this.restoreDuration >= CONFIG.ems.restoreStableSec) {
        const names = loads.filter(load => this.shed.has(load.id)).map(load => load.name);
        this.shed.clear();
        this.restoreDuration = 0;
        this.log('供电余量持续稳定30秒', '恢复已切除负载', names.join('、'), 'loads');
      }
    } else this.restoreDuration = 0;

    let servedDemandKw = loads.reduce((sum, load) => sum + (this.shed.has(load.id) ? 0 : load.requestedKw), 0);
    const candidates = loads.filter(load => load.sheddable && !this.shed.has(load.id)).sort((a, b) => a.priority - b.priority);
    for (const load of candidates) {
      if (servedDemandKw <= maximumSupplyKw + 1e-9) break;
      if (load.requestedKw <= 0) continue;
      this.shed.add(load.id);
      servedDemandKw -= load.requestedKw;
      this.log(`可用功率不足，切除优先级 ${load.priority}`, `切除${load.name}`, `释放 ${load.requestedKw.toFixed(1)} kW`, load.id, 'shedding');
    }
    for (const load of loads) {
      load.shed = this.shed.has(load.id);
      load.powerKw = load.shed ? 0 : load.requestedKw;
    }
    // 极端无源情况下如实报告失供，通信不被主动切除，也不能凭空生成供电。
    let unavailableKw = Math.max(0, servedDemandKw - maximumSupplyKw);
    for (const load of loads) {
      const missing = Math.min(load.powerKw, unavailableKw);
      load.unservedKw = missing;
      load.powerKw -= missing;
      unavailableKw -= missing;
    }
    const totalLoadKw = sumPower(loads);
    dieselKw = this.dispatchDiesel(renewableAvailableKw, totalLoadKw, chargeCapKw);
    let totalGenerationKw = renewableAvailableKw + dieselKw;
    let storagePowerKw;
    let curtailedKw = 0;
    if (eta * totalGenerationKw >= totalLoadKw) {
      storagePowerKw = Math.min(chargeCapKw, eta * totalGenerationKw - totalLoadKw);
      curtailedKw = Math.max(0, totalGenerationKw - (totalLoadKw + storagePowerKw) / eta);
      let remaining = curtailedKw;
      for (const id of ['wind', 'pv', 'wave', 'tidal']) {
        const device = devices.find(item => item.id === id);
        const reduction = Math.min(device.powerKw, remaining);
        device.powerKw -= reduction;
        remaining -= reduction;
      }
      totalGenerationKw -= curtailedKw;
    } else {
      storagePowerKw = -Math.min(dischargeCapKw, totalLoadKw / eta - totalGenerationKw);
    }
    if (Math.abs(storagePowerKw) < 1e-9) storagePowerKw = 0;
    for (const device of devices) {
      const fraction = device.availableKw > 0 ? device.powerKw / device.availableKw : 0;
      device.units.forEach(unit => { unit.powerKw = unit.availableKw * fraction; });
    }
    const conversionLossKw = CONFIG.bus.lossFraction * (totalGenerationKw + Math.max(0, -storagePowerKw));
    const batteryPowerKw = storagePowerKw >= 0 ? storagePowerKw * c.chargeEfficiency : storagePowerKw / c.dischargeEfficiency;
    this.soc = clamp(this.soc + batteryPowerKw * dt / 3600 / c.capacityKwh, c.minSoc, c.maxSoc);
    const balanceDifferenceKw = totalGenerationKw - totalLoadKw - storagePowerKw - conversionLossKw;
    const balanceErrorPct = Math.abs(balanceDifferenceKw) / Math.max(1, totalGenerationKw, totalLoadKw) * 100;
    const mode = storagePowerKw > 0.01 ? 'charging' : storagePowerKw < -0.01 ? 'discharging' : 'idle';
    // 同向大幅调节也是一条事件，例：小幅放电时切换到夜间静风。调度记录不触发额外告警。
    const finalTension=classifyTension(this.soc,deficitKw);
    const stepKw=Math.abs(storagePowerKw-(this.lastStorageKw??storagePowerKw));
    const newMode=mode!==this.storageMode;
    const urgent=finalTension.level!==this.level&&['HIGH','CRITICAL'].includes(finalTension.level);
    this.lastStorageKw=storagePowerKw;
    if(newMode||stepKw>c.maxPowerKw*CONFIG.ems.changeThreshold||urgent&&mode!=='idle'){
      this.storageMode=mode;
      const cause=mode==='discharging'?'发电不足以覆盖负载与损耗':mode==='charging'?'发电高于负载与损耗':'母线供需或储能余量变化';
      const action=mode==='discharging'?'储能放电补偿':mode==='charging'?(newMode?'储能转入充电':'储能充电调整'):'储能转为待机';
      const signed=mode==='idle'?'0.0':(storagePowerKw>0?'+':'')+storagePowerKw.toFixed(Math.abs(storagePowerKw)<.05?2:1);
      this.log(cause,action,`母线接口功率 ${signed} kW`,'storage','dispatch',null,storagePowerKw);
    }
    if ((curtailedKw > 0.01) !== this.curtailing) {
      this.curtailing = curtailedKw > 0.01;
      this.log(this.curtailing ? '储能满容或充电功率触顶' : '盈余重新可被利用', this.curtailing ? '按风、光、浪、流顺序限功率' : '解除可再生限功率', `弃电功率 ${curtailedKw.toFixed(1)} kW`, 'system', 'curtailment');
    }
    if (finalTension.level !== this.level) {
      this.level = finalTension.level;
      this.log('供需与储能可支撑时间变化', '更新能源紧张度', { NORMAL: '正常', MEDIUM: '关注', HIGH: '紧张', CRITICAL: '短缺' }[this.level], 'system', 'tension');
    }
    const running = this.units.some(unit => unit.running);
    // 秒级母线电压估算。功率突变产生短时偏移，闭环调节按 7 秒时间常数恢复，
    // 稳态下储能放电对应轻微压降。这里不推断变换器开关纹波或工程稳压性能。
    const demand = requestedLoadKw - renewableAvailableKw * eta;
    const change = demand - (this.lastDemandKw ?? demand);
    this.lastDemandKw = demand;
    this.deviationV = Math.max(-9, Math.min(9, (this.deviationV || 0) * Math.exp(-dt/7) - .046 * change));
    const disconnected = totalGenerationKw <= 1e-9 && storagePowerKw >= 0 && loads.some(load => load.unservedKw > 0);
    const voltageV = disconnected ? 0 : CONFIG.bus.voltageV + this.deviationV + 4 * storagePowerKw / c.maxPowerKw;
    return {
      devices, loads,
      storage: { capacityKwh: c.capacityKwh, soc: this.soc, powerKw: storagePowerKw, batteryPowerKw, mode, maxChargeKw: c.maxPowerKw, maxDischargeKw: c.maxPowerKw, holdHours: finalTension.holdHours, availableKwh: finalTension.availableKwh, deliverableKwh: finalTension.deliverableKwh },
      diesel: {
        unit1: { ...this.units[0] }, unit2: { ...this.units[1] }, status: running ? 'running' : 'standby',
        recommendation: running ? '已启动供电中' : this.criticalDuration > 0 ? '建议启动（计时中）' : '无需启动',
        criteria: { isCritical: finalTension.level === 'CRITICAL', criticalDurationSec: this.criticalDuration, deficitExceeds400Kw: deficitKw > CONFIG.diesel.unitKw, socAbove60: this.soc > CONFIG.diesel.stopSoc, surplusDurationSec: this.surplusDuration, minRunTimeSec: running ? Math.min(...this.units.filter(unit => unit.running).map(unit => unit.runTimeSec)) : 0, renewableSurplus: renewableAvailableKw * eta > requestedLoadKw, startRemainingSec: Math.max(0, CONFIG.diesel.startDelaySec - this.criticalDuration), stopSurplusRemainingSec: Math.max(0, CONFIG.diesel.surplusStopSec - this.surplusDuration) },
      },
      bus: {
        voltageV,
        renewableKw: devices.reduce((sum, device) => sum + device.powerKw, 0), renewableAvailableKw, deficitKw,
        totalGenerationKw, totalLoadKw, requestedLoadKw, conversionLossKw, curtailedKw, balanceErrorPct,
        coordinationKw: loads.reduce((sum, load) => sum + load.coordinatedKw, 0),
        shedKw: loads.filter(load => load.shed).reduce((sum, load) => sum + load.requestedKw, 0),
        unservedKw: loads.reduce((sum, load) => sum + load.unservedKw, 0), balanceDifferenceKw,
      },
      ems: { tensionLevel: finalTension.level, logs: [...this.logs], storageLogs: [...this.storageLogs] },
    };
  }
}
