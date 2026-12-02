/** 告警与调度展示：只解释标准帧，启停与切负荷决策均由仿真引擎完成。 */
import { CONFIG } from '../config.js';

export const LEVEL_NAMES = { NORMAL: '正常', MEDIUM: '关注', HIGH: '紧张', CRITICAL: '短缺' };

/** 转义未来真实数据源可能带入的文本，避免遥测内容被当作页面标记。 */
export function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[character]));
}

/** 数值为空时显示占位，不将未知遥测伪装成零。 */
export function number(value, digits = 1) {
  return Number.isFinite(value) ? value.toFixed(digits) : '—';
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
    criterion('缺口超限 · 二号增援', diesel.unit1.running && c.deficitExceeds400Kw, number(bus.deficitKw) + ' > ' + d.unitKw + ' kW'),
    criterion('停机：储能电量充足', c.socAbove60, number(storage.soc * 100) + ' > ' + d.stopSoc * 100 + '%'),
    criterion('停机：可再生持续盈余', c.surplusDurationSec >= d.surplusStopSec, number(Math.min(c.surplusDurationSec, d.surplusStopSec), 0) + ' / ' + d.surplusStopSec + ' 秒', c.surplusDurationSec / d.surplusStopSec),
    criterion('停机：最短运行时间', running && c.minRunTimeSec >= d.minRunSec, number(Math.min(c.minRunTimeSec, d.minRunSec), 0) + ' / ' + d.minRunSec + ' 秒', c.minRunTimeSec / d.minRunSec),
  ];
  return '<div class="stat-row"><span>能源紧张度</span><span class="status-badge" data-level="' + frame.ems.tensionLevel + '">' + LEVEL_NAMES[frame.ems.tensionLevel] + '</span></div>'
    + '<div class="stat-row"><span>一号机 · ' + d.unitKw + ' kW</span><strong>' + (diesel.unit1.running ? '运行 ' + number(diesel.unit1.powerKw) + ' kW' : '备用待机') + '</strong></div>'
    + '<div class="stat-row"><span>二号机 · ' + d.unitKw + ' kW</span><strong>' + (diesel.unit2.running ? '运行 ' + number(diesel.unit2.powerKw) + ' kW' : '备用待机') + '</strong></div>'
    + '<p class="muted">启动依据为可再生供电缺口；停机须同时满足以下三项条件。</p>'
    + '<div class="criteria-list">' + rows.join('') + '</div>'
    + '<div class="stat-row"><span>综合决策</span><strong>' + escapeHtml(diesel.recommendation) + '</strong></div>'
    + '<p class="muted">启动倒计时 ' + number(c.startRemainingSec, 0) + ' 秒 · 盈余稳定倒计时 ' + number(c.stopSurplusRemainingSec, 0) + ' 秒</p>';
}

/** 故障与波动均显示来自模型的原因，不从界面推断设备故障。 */
export function renderAlarm(frame, deviceId = null) {
  const devices = frame.devices.filter(device => device.alarm && (!deviceId || device.id === deviceId));
  if (!devices.length) return '<div class="empty-state">当前无设备波动告警</div>';
  return devices.map(device => '<div class="alarm-banner" role="status"><strong>⚠ ' + escapeHtml(device.name) + '</strong><br>' + escapeHtml(device.alarmReason || '设备出现异常') + '<br><small>所有波动条件恢复并稳定 ' + CONFIG.ems.alarmClearSec + ' 仿真秒后消警</small></div>').join('');
}

/** 筛选调度日志；协调高峰负荷与电源短缺切负荷使用不同类别。 */
export function renderLogs(logs, { type = 'all', deviceId = null } = {}) {
  const selected = logs.filter(log => (type === 'all' || log.type === type) && (!deviceId || log.deviceId === deviceId || log.deviceId.startsWith(deviceId + '-'))).slice(-CONFIG.ems.maxLogs).reverse();
  if (!selected.length) return '<div class="empty-state">暂无符合条件的调度记录</div>';
  return selected.map(log => '<article class="log-entry"><div><span class="log-time">' + escapeHtml(log.time) + '</span><strong>' + escapeHtml(log.action) + '</strong></div><div class="log-reason">原因：' + escapeHtml(log.reason) + '</div><div class="log-result">结果：' + escapeHtml(log.result) + '</div></article>').join('');
}