/** 告警与调度展示：只解释标准帧，启停与切负荷决策均由仿真引擎完成。 */
import { CONFIG, DEVICE_META } from '../config.js';
import { pens } from '../sim/farm.js';

export const LEVEL_NAMES = { NORMAL: '正常', MEDIUM: '关注', HIGH: '紧张', CRITICAL: '短缺' };

/** 转义未来真实数据源可能带入的文本，避免遥测内容被当作页面标记。 */
export function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[character]));
}

/** 数值为空时显示占位，不将未知遥测伪装成零。 */
export function number(value, digits = 1) {
  return Number.isFinite(value) ? value.toFixed(digits) : '—';
}

/** 储能接口统一用正号表示充电。小功率改用两位，防止出现带符号的零。 */
export function signed(value) {
  if (!Number.isFinite(value)) return '—';
  if (Math.abs(value) <= .01) return '0.0';
  return (value > 0 ? '+' : '') + number(value, Math.abs(value) < .05 ? 2 : 1);
}

/** 单条判据包含当前值、门槛与受限进度，持续时间均来自仿真秒。 */
function criterion(label, passed, value, progress = null) {
  const bar = progress === null ? '' : '<div class="progress-track"><div class="progress-fill" style="width:' + Math.min(100, Math.max(0, progress * 100)) + '%"></div></div>';
  return '<div class="criterion ' + (passed ? 'criterion-pass' : '') + '"><span>' + (passed ? '✓' : '○') + ' ' + label + '</span><span class="criterion-value">' + value + '</span>' + bar + '</div>';
}

/** 完整呈现一号启机、二号增援及三项同时满足的停机判据。 */
export function renderDiesel(frame) {
  const { diesel, storage, bus } = frame;
  const c = diesel.criteria;
  const d = CONFIG.diesel;
  const running = diesel.unit1.running || diesel.unit2.running;
  const rows = [
    criterion('能源状态达到短缺', c.isCritical, LEVEL_NAMES[frame.ems.tensionLevel]),
    criterion('短缺持续 · 一号启机', c.criticalDurationSec >= d.startDelaySec, number(Math.min(c.criticalDurationSec, d.startDelaySec), 0) + ' / ' + d.startDelaySec + ' 秒', c.criticalDurationSec / d.startDelaySec),
    criterion('缺口超限 · 二号增援', diesel.unit1.running && c.deficitExceeds400Kw, number(bus.deficitKw) + (bus.deficitKw>d.unitKw?' > ':' ≤ ') + d.unitKw + ' kW'),
    criterion('停机：储能电量充足', c.socAbove60, number(storage.soc * 100) + (c.socAbove60?' > ':' ≤ ') + d.stopSoc * 100 + '%'),
    criterion('停机：可再生持续盈余', c.surplusDurationSec >= d.surplusStopSec, number(Math.min(c.surplusDurationSec, d.surplusStopSec), 0) + ' / ' + d.surplusStopSec + ' 秒', c.surplusDurationSec / d.surplusStopSec),
    criterion('停机：最短运行时间', running && c.minRunTimeSec >= d.minRunSec, number(Math.min(c.minRunTimeSec, d.minRunSec), 0) + ' / ' + d.minRunSec + ' 秒', c.minRunTimeSec / d.minRunSec),
  ];
  return '<div class="stat-row"><span>能源紧张度</span><span class="status-badge" data-level="' + frame.ems.tensionLevel + '">' + LEVEL_NAMES[frame.ems.tensionLevel] + '</span></div>'
    + '<div class="stat-row"><span>一号机 · ' + d.unitKw + ' kW</span><strong>' + (diesel.unit1.running ? '运行 ' + number(diesel.unit1.powerKw) + ' kW' : '备用待机') + '</strong></div>'
    + '<div class="stat-row"><span>二号机 · ' + d.unitKw + ' kW</span><strong>' + (diesel.unit2.running ? '运行 ' + number(diesel.unit2.powerKw) + ' kW' : '备用待机') + '</strong></div>'
    + '<p class="muted">短缺触发启机，停机需同时满足三项条件。</p>'
    + '<div class="criteria-list">' + rows.join('') + '</div>'
    + '<div class="stat-row"><span>综合决策</span><strong>' + escapeHtml(diesel.recommendation) + '</strong></div>'
    + '<p class="muted">'+(running?'盈余稳定剩余 '+number(c.stopSurplusRemainingSec,0)+' 秒 · 最短运行剩余 '+number(Math.max(0,d.minRunSec-c.minRunTimeSec),0)+' 秒':c.isCritical?'一号机启动剩余 '+number(c.startRemainingSec,0)+' 秒':'持续短缺 '+d.startDelaySec+' 秒启动一号机')+'</p>';
}

/** 编号与三维机体标记一致。 */
export function unitName(id){
  const [type,index]=id.split('-');
  const short={wave:'W',wind:'WT',tidal:'T'}[type];
  return short&&index?short+index.padStart(2,'0'):DEVICE_META[type]?.name||type;
}

function locate(id,time=''){
  return ' data-inspect="'+escapeHtml(id)+'"'+(time?' data-incident="'+escapeHtml(time)+'"':'');
}

/** 故障与波动均显示来自模型的原因，不从界面推断设备故障。 */
export function renderAlarm(frame, deviceId = null, unitId = null) {
  const devices = frame.devices.filter(device => device.alarm && (!deviceId || device.id === deviceId));
  if(unitId){
    const unit=devices[0]?.units.find(u=>u.id===unitId);
    if(!unit?.alarm)return '<div class="empty-state">当前无告警</div>';
    return '<div class="alarm-banner'+(unit.recovering?' recovering':'')+'" role="status"><strong>'+unitName(unitId)+'</strong>　'+escapeHtml(unit.alarmReason)+'</div>';
  }
  const water=deviceId?'':frame.pens.filter(p=>p.oxygen<CONFIG.farm.oxygenTarget).map(p=>
    '<button class="alarm-banner water-alert"'+locate(p.id)+'><strong>'+escapeHtml(p.id)+' · 溶氧偏低</strong><span>低于 '+CONFIG.farm.oxygenTarget.toFixed(1)+' mg/L</span></button>').join('');
  if (!devices.length&&!water) return '<div class="empty-state">当前无告警</div>';
  // 低氧会在工况切换后持续一段时间。优先展示隔离支路，再显示水质和其余波动。
  const banners=devices.map(device=>{
    const affected=device.units.filter(u=>u.alarm||u.fault);
    const target=affected.length===1?affected[0].id:device.id;
    const name=device.name+(target!==device.id&&device.units.length>1?' · '+unitName(target):'');
    const reason=device.fault?'故障隔离':device.alarmReason;
    return '<button class="alarm-banner'+(device.recovering?' recovering':'')+'"'+locate(target)+' title="'+escapeHtml(reason)+'"><strong>'+escapeHtml(name)+'</strong><span>'+escapeHtml(reason)+'</span><small>稳定 '+CONFIG.ems.alarmClearSec+' 仿真秒后消警</small></button>';
  });
  return banners.filter((_,i)=>devices[i].fault).join('')+water+banners.filter((_,i)=>!devices[i].fault).join('');
}

/** 筛选调度日志；协调高峰负荷与电源短缺切负荷使用不同类别。 */
export function renderLogs(logs, { type = 'all', deviceId = null } = {}) {
  const selected = logs.filter(log => (type === 'all' || log.type === type) && (!deviceId || log.deviceId === deviceId || log.deviceId.startsWith(deviceId + '-'))).slice(-CONFIG.ems.maxLogs).reverse();
  if (!selected.length) return '<div class="empty-state">暂无符合条件的调度记录</div>';
  return selected.map(log=>{
    const trace=log.type==='alarm'&&Object.hasOwn(DEVICE_META,log.deviceId.split('-')[0]);
    const water=log.type==='water'&&pens.some(p=>p.id===log.deviceId);
    const target=trace?unitName(log.deviceId)+' · ':'';
    const head='<span class="log-time">'+escapeHtml(log.time)+'</span><strong>'+escapeHtml(target+log.action)+'</strong>';
    return '<article class="log-entry">'+(trace||water?'<button class="log-locate"'+locate(log.deviceId,log.time)+'>'+head+'</button>':'<div>'+head+'</div>')+
      '<div class="log-reason">原因　'+escapeHtml(log.reason)+'</div><div class="log-result">结果　'+escapeHtml(log.result)+'</div></article>';
  }).join('');
}