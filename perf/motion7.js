import { ORDER, NEIGHBOURS, PROFILES } from './pad6.js';
const clamp01=x=>Math.max(0,Math.min(1,x));
const D_BASE=Object.fromEntries(ORDER.map(n=>[n,PROFILES[n].D]));
const A_BASE=Object.fromEntries(ORDER.map(n=>[n,PROFILES[n].A]));

function computeSurprise(agent, now){
  const h=agent.neglectHours(now);
  const expected=agent.prof.expectedGapH ?? 12;
  const ratio=h/Math.max(1,expected);
  return Math.min(1.8, Math.max(0.65, 0.75+Math.log1p(ratio)*0.42));
}
function motionProfile(agent){
  const dD=agent.D-(D_BASE[agent.id]??0);
  const hesitationMs = dD<0 ? Math.round(Math.min(700,130+Math.abs(dD)*820))
                            : Math.round(Math.max(40,130-dD*180));
  // A-A_base بيضمحل للصفر بعد ساعات، فكل الشخصيات بتتساوى. الطبع (A_base)
  // هو اللي بيفضل موجود، فمنه تيجي الطاقة.
  const e=clamp01(((A_BASE[agent.id]??0)+1)/2);
  const w=clamp01((agent.P+1)*0.5);
  const rawEW=e*w;
  const overshoot=+(0.02+Math.pow(rawEW,1.40)*0.34).toFixed(3);
  const settleMs=Math.round(540-e*260);
  const leanIn=+(dD<-0.15?-0.06:(0.04+w*0.06)).toFixed(2);
  return {hesitationMs, overshoot, settleMs, leanIn, dD:+dD.toFixed(2)};
}
const W=ORDER.map(a=>ORDER.map(b=>a===b?0:(NEIGHBOURS[a].includes(b)?1.0:0.15)));
function computeJointAttention({agents,weights=W,sourceIdx,delta,now,lastSourcePulse={},lastTargetPulse={},cooldownMs=6000}){
  if(now-(lastSourcePulse[sourceIdx]??-Infinity)<cooldownMs) return {shock:0,pulses:[],blocked:'source-cooldown'};
  const surprise=computeSurprise(agents[ORDER[sourceIdx]],now);
  const shock=(Math.abs(delta.P)+Math.abs(delta.A)+Math.abs(delta.D)*1.2)*surprise;
  if(shock<0.20) return {shock:+shock.toFixed(3),pulses:[],blocked:'below-threshold'};
  lastSourcePulse[sourceIdx]=now;
  const mean=ORDER.reduce((s,n)=>s+agents[n].curiosity(now),0)/ORDER.length;
  const out=[];
  weights[sourceIdx].forEach((w,j)=>{
    if(j===sourceIdx) return;
    if(now-(lastTargetPulse[j]??-Infinity)<cooldownMs) return;
    const relCur=Math.max(0,agents[ORDER[j]].curiosity(now)-mean);
    out.push({idx:j,score:w*(0.7+relCur*0.9)*shock});
  });
  out.sort((a,b)=>b.score-a.score);
  const pulses=out.slice(0,2).map((it,rank)=>{
    lastTargetPulse[it.idx]=now;
    return {name:ORDER[it.idx], delayMs:180+rank*240, intensity:Math.min(1,+(it.score*1.35).toFixed(2)),
            ...motionProfile(agents[ORDER[it.idx]])};
  });
  return {shock:+shock.toFixed(3), surprise:+surprise.toFixed(3), pulses};
}
export { motionProfile, computeJointAttention, computeSurprise, W, D_BASE, A_BASE };
