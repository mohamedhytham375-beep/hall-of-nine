const clamp=(v,a=-1,b=1)=>Math.max(a,Math.min(b,v));

// A_base is the attractor per character, not just the half-life.
const PROFILES = {
  orchestrator:{P:0.05,A:0.05,D:0.00,socialNeed:1.00,hl:{P:7*3600e3,A:60*60e3,D:3*3600e3}},
  security:    {P:0.00,A:0.35,D:0.05,socialNeed:0.45,hl:{P:8*3600e3,A:90*60e3,D:3*3600e3}},
  researcher:  {P:0.05,A:-0.08,D:0.00,socialNeed:0.90,hl:{P:10*3600e3,A:30*60e3,D:4*3600e3}},
  analytics:   {P:0.05,A:-0.15,D:0.00,socialNeed:0.45,hl:{P:9*3600e3,A:45*60e3,D:4*3600e3}},
  media:       {P:0.10,A:0.12,D:0.00,socialNeed:1.15,hl:{P:5*3600e3,A:20*60e3,D:2*3600e3}},
  innovator:   {P:0.08,A:0.20,D:0.05,socialNeed:1.10,hl:{P:4*3600e3,A:12*60e3,D:2*3600e3}},
  developer:   {P:0.03,A:-0.22,D:0.00,socialNeed:0.70,hl:{P:8*3600e3,A:35*60e3,D:5*3600e3}},
  support:     {P:0.12,A:0.05,D:-0.05,socialNeed:1.30,hl:{P:7*3600e3,A:40*60e3,D:2*3600e3}},
  learning:    {P:0.10,A:0.00,D:-0.08,socialNeed:1.30,hl:{P:6*3600e3,A:15*60e3,D:2*3600e3}},
};
const ORDER=['orchestrator','security','researcher','analytics','media','innovator','developer','support','learning'];
const EVENTS={
  greeted:{P:.22,A:.30,D:.00,attended:true}, praised:{P:.35,A:.18,D:.06,attended:true},
  approached:{P:.08,A:.22,D:-.03,attended:true}, startled:{P:-.25,A:.45,D:-.20,attended:true},
  ignored:{P:-.20,A:-.15,D:-.06,attended:false}, left_alone:{P:-.05,A:-.12,D:.00,attended:false},
  proposed:{P:.05,A:.10,D:.12,attended:true}, approved:{P:.25,A:.12,D:.25,attended:true},
  disagreed:{P:-.18,A:.15,D:-.15,attended:true}, deferred:{P:-.10,A:-.05,D:-.30,attended:true},
};
const NEIGHBOURS=Object.fromEntries(ORDER.map((n,i)=>[n,[ORDER[(i+8)%9],ORDER[(i+1)%9]]]));
const CONTAGION=0.20;
const decayAxis=(c,b,hl,dt)=> dt<=0?c : b+(c-b)*Math.pow(0.5,dt/hl);

class Pad{
  // now: ساعة الإنشاء. من غيرها lastContact=0 يعني ١٩٧٠ في المتصفح،
  // فأي شخصية متلمستش ولا مرة بيطلع لها idle = ٥٠٠ ألف ساعة وفضول مشبع من أول لحظة.
  constructor(id, now=0){ const p=PROFILES[id]; if(!p) throw new Error(id);
    this.id=id; this.P=p.P; this.A=p.A; this.D=p.D; this.t=now; this.lastContact=now; this.interactions=0; }
  get prof(){return PROFILES[this.id];}
  tick(now){ const dt=now-this.t; if(dt<=0){this.t=Math.max(this.t,now);return this;}
    const p=this.prof;
    this.P=clamp(decayAxis(this.P,p.P,p.hl.P,dt));
    this.A=clamp(decayAxis(this.A,p.A,p.hl.A,dt));
    this.D=clamp(decayAxis(this.D,p.D,p.hl.D,dt));
    this.t=now; return this; }
  apply(type,w=1,now=this.t){
    const e=EVENTS[type]; if(!e) throw new Error(type);
    this.tick(now);
    // diminishing returns: a push in the direction it is already leaning lands softer
    const dim=(d)=> (d*this.D>0) ? d*(1-Math.abs(this.D)) : d;
    const d={P:e.P*w, A:e.A*w, D:dim(e.D*w)};
    const prev={P:this.P,A:this.A,D:this.D};
    this.P=clamp(this.P+d.P); this.A=clamp(this.A+d.A); this.D=clamp(this.D+d.D);
    this.interactions++; if(e.attended) this.lastContact=now;
    return {P:this.P-prev.P, A:this.A-prev.A, D:this.D-prev.D};
  }
  neglectHours(now){ return Math.max(0,(now-this.lastContact)/3600e3); }
  baseNeglect(h){ return Math.min(1.0, h/12); }
  curiosity(now){
    const h=this.neglectHours(now);
    const t=1-Math.exp(-h/10);
    return Math.min(0.95, t*this.prof.socialNeed + Math.max(0,-this.D)*0.40);
  }
  state(now){ return {
    speed:0.60+0.80*this.A, amplitude:0.50+0.70*this.A, jerk:0.20+0.80*this.A,
    pitch:0.85+0.35*this.P+0.20*this.A, eyeOpen:0.35+0.65*this.A,
    blinkRate:Math.max(0.2,1.15-this.A), headTilt:(1-this.D)*10,
    approach:this.D, valence:this.P, neglectH:+this.neglectHours(now).toFixed(2), curiosity:+this.curiosity(now).toFixed(2) }; }
  toJSON(){return{id:this.id,P:this.P,A:this.A,D:this.D,t:this.t,lastContact:this.lastContact,interactions:this.interactions};}
  static fromJSON(o){const p=new Pad(o.id,o.lastContact??0);Object.assign(p,o);return p;}
}
Pad.prototype.applyRaw=function(d,now){ this.tick(now);
  this.P=clamp(this.P+d.P); this.A=clamp(this.A+d.A); this.D=clamp(this.D+d.D); };

class Hall{
  constructor(now=0){ this.bots=Object.fromEntries(ORDER.map(n=>[n,new Pad(n,now)])); }
  interact(name,type,w=1,now=0){
    const d=this.bots[name].apply(type,w,now);
    for(const nb of NEIGHBOURS[name]) this.bots[nb].applyRaw({P:d.P*CONTAGION,A:d.A*CONTAGION,D:d.D*CONTAGION},now);
    return d;
  }
  save(b){ b.setItem('pad.v6',JSON.stringify(Object.fromEntries(ORDER.map(n=>[n,this.bots[n].toJSON()])))); }
  static load(b,now=0){ const h=new Hall(now); const raw=b.getItem('pad.v6'); if(!raw) return h;
    const o=JSON.parse(raw); for(const k of ORDER) if(o[k]) h.bots[k]=Pad.fromJSON(o[k]); return h; }
}
export { Pad, Hall, PROFILES, EVENTS, NEIGHBOURS, CONTAGION, ORDER };
