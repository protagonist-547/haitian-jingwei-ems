/** 六个养殖单元。先合计各笼用电申请，调度后按请求比例分回实际供电，再推进机械和水质状态。 */
import { CONFIG, LOADS } from '../config.js';
const c = CONFIG.farm;
const rated = Object.fromEntries(LOADS.map(l => [l.id, l.ratedKw]));
export const pens = Array.from({ length: c.count }, (_, i) => {
  const a = i * Math.PI / 3;
  return { id: 'A0' + (i + 1), x: -Math.sin(a) * c.pitch, z: Math.cos(a) * c.pitch, angle: -a };
});
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
// 两根曝气横管随网底上移，三维模型、气泡和鱼群避障共用同一深度。
export const stayAnchors=[-3.44,.66,12.6];
export const diffuserDepth=depth=>Math.min(9,depth-.86);
export const branchIds = ['feeding', 'oxygen', 'pump', 'cleaning', 'communication', 'lift'];

export class Farm {
  constructor() {
    this.units = pens.map((p, i) => ({ id: p.id, depth: c.initialDepth[p.id] ?? c.depth, motion: 0, feed: null, boost: false,
      clean: null, pumpEco:false, branchEnergyKwh:Object.fromEntries(branchIds.map(id=>[id,0])), oxygen: 7.26 + .29 * Math.cos(i * 1.4), feedKg: 0, energyKwh: 0, request: {} }));
  }

  /** 手动选择仅影响指定笼位。恢复自动时回到时段和高峰策略。 */
  command(i, action) {
    const u = this.units[i];
    if (!Number.isInteger(i) || !u) return false;
    switch (action) {
      case 'feed': u.feed = !u.feeding; break;
      case 'boost': u.boost = !u.boost; break;
      case 'pump': u.pumpEco = !u.pumpEco; break;
      case 'clean': u.clean = !u.cleaning; break;
      case 'up': if (u.depth <= c.shallow) return false; u.motion = -1; break;
      case 'down': if (u.depth >= c.depth) return false; u.motion = 1; break;
      case 'stop': u.motion = 0; break;
      case 'auto': u.feed = u.clean = null; u.motion = 0; u.boost = false; u.pumpEco=false; break;
      default: return false;
    }
    return true;
  }

  requests(base, elapsedSec) {
    // 以当前笼内溶氧差、网深和换水需求分配水泵总功率，权重归一后不改变调度总量。
    // 在仿真秒起点锁存换水需求。中途的零时长控制不能把已积分后的溶氧再用于这一秒。
    if(!this.pumpWeights||elapsedSec===undefined||elapsedSec!==this.sampleTime){
      this.sampleTime=elapsedSec;
      const demand=this.units.map(u=>Math.max(.65,1+.16*(7.3-u.oxygen)+.14*(u.depth/c.depth-1)));
      const sum=demand.reduce((a,b)=>a+b,0);
      this.pumpWeights=demand.map(x=>x/sum);
    }
    for (const [i,u] of this.units.entries()) {
      u.feeding = u.feed ?? (base.feeding > CONFIG.loads.feedingStandbyKw);
      u.cleaning = u.clean ?? (base.cleaning > 0);
      u.request = {
        feeding: (u.feeding ? rated.feeding : CONFIG.loads.feedingStandbyKw) / c.count,
        oxygen: base.oxygen / c.count + (u.boost ? c.boostKw : 0),
        lift: u.motion ? rated.lift / c.count : 0,
        cleaning: u.cleaning ? rated.cleaning / c.count : 0,
        pump: base.pump * this.pumpWeights[i] * (u.pumpEco ? .7 : 1), communication: base.communication / c.count,
      };
    }
    for (const id of branchIds) base[id] = this.units.reduce((s, u) => s + u.request[id], 0);
  }

  /** 仅有实际供电才移动卷扬或出料。溶氧采用一阶混合近似，夜间与摄食耗氧，增氧及换水提高平衡点。 */
  settle(loads, env, time, dt, scenario) {
    const ratio = {};
    for (const l of loads) ratio[l.id] = l.originalRequestedKw > 0 ? l.powerKw / l.originalRequestedKw : 0;
    return this.units.map((u, i) => {
      const kw = {};
      let total = 0;
      for (const id of branchIds) {
        kw[id] = u.request[id] * ratio[id];
        total += kw[id];
        u.branchEnergyKwh[id] += kw[id]*dt/3600;
      }
      const activeFeed = u.feeding && kw.feeding > 0;
      u.energyKwh += total * dt / 3600;
      if (activeFeed) u.feedKg += kw.feeding * c.feedingKgPerKwh * dt / 3600;
      u.depth = clamp(u.depth + u.motion * ratio.lift * dt * c.liftMps, c.shallow, c.depth);
      if (u.motion < 0 && u.depth < c.shallow+1e-7) {u.depth=c.shallow;u.motion=0;}
      if (u.motion > 0 && u.depth > c.depth-1e-7) {u.depth=c.depth;u.motion=0;}
      const light = Math.sin((env.hour - 6) * Math.PI / 12);
      const mix = Math.sin(time / 980 + i * .82);
      const inflow=scenario==='hypoxia'&&u.id===c.inflow.pen;
      // 来流持续时按基准增氧 10 kW 和换水 20 kW 定义平衡点，投喂、泵速及增氧仍由实供驱动。
      const envBase=inflow?c.inflow.equilibrium-.25*10-.05*20:3.8+.25*light+.2*mix;
      const equilibrium=envBase+.25*kw.oxygen+.05*kw.pump-(activeFeed?.92:0);
      u.oxygen+=(equilibrium-u.oxygen)*(1-Math.exp(-dt/(inflow?c.inflow.mixingSec:1400)));
      return { ...u, branchEnergyKwh:{...u.branchEnergyKwh}, kw, total, activeFeed, temp: 22.8 + .65 * light + .32 * mix - .05 * u.depth,
        ph: 8.07 + .06 * light + .025 * mix, salinity: 32.4 + .34 * mix + env.tidalVelocity * .14,
        visibility: 9.8 + .37 * mix - .85 * env.waveHeight - (activeFeed ? 1 : 0),
        current: env.tidalVelocity * (.24 + i * .012) };
    });
  }
}
