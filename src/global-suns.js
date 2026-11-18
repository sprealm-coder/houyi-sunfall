import {Dafeng} from './bosses.js';
import {clamp,insideWarning} from './rules.js';

// Stable world coordinates keep a sun in the same place while walking between regions.
export const SUN_POSITIONS=Object.freeze(Array.from({length:10},(_,index)=>{
  const angle=-Math.PI/2+index*Math.PI/5,radius=118+(index%3)*17;
  return Object.freeze({x:Math.cos(angle)*radius,y:64+(index%4)*9,z:Math.sin(angle)*radius});
}));

export const SOLAR=Object.freeze({safeRadius:25,radius:3.5,telegraph:2,damage:20,fullCharge:.98,initialDelay:8});
export const JINWU=Object.freeze({health:3,descent:2.4,damage:20});
const JINWU_META=Object.freeze({name:'金乌',area:'十日横空',damage:JINWU.damage,
  tip:'避开俯冲红圈，满弓射中金色核心。低空时也可用系绳箭。',victory:'金乌坠落 · 天地渐凉'});
const localPlayer=(player,origin)=>({x:player.x-origin.x,y:player.y??2.3,z:player.z-origin.z});
const worldPoint=(point,origin)=>({x:point.x+origin.x,y:point.y??.5,z:point.z+origin.z});
const smooth=t=>{t=clamp(t,0,1);return t*t*(3-2*t);};
const isSafe=player=>Math.hypot(player.x,player.z)<=SOLAR.safeRadius;

/** A sun's bird form reuses the established flight, dive and tether timings. */
export class Jinwu extends Dafeng {
  constructor(from={x:0,y:80,z:-30}){
    super();this.id='jinwu';this.meta=JINWU_META;this.maxHp=JINWU.health;this.hp=JINWU.health;
    this.phase='descending';this.position={...from};this.descendFrom={...from};this.descendTo=this.orbitPoint();
  }
  get vulnerable(){return this.phase!=='defeated';}
  canAssist(target){return this.vulnerable&&target?.active!==false&&target?.kind==='weak';}
  update(dt,player,options={}){
    if(dt<=0)return [];
    if(this.phase!=='descending')return super.update(dt,player,options).map(event=>event.type==='damage'?{...event,damage:JINWU.damage}:event);
    this.elapsed+=dt;this.clock+=dt;
    const before=this.position,t=smooth(this.elapsed/JINWU.descent);
    this.position={x:this.descendFrom.x+(this.descendTo.x-this.descendFrom.x)*t,y:this.descendFrom.y+(this.descendTo.y-this.descendFrom.y)*t,z:this.descendFrom.z+(this.descendTo.z-this.descendFrom.z)*t};
    this.velocity={x:(this.position.x-before.x)/dt,y:(this.position.y-before.y)/dt,z:(this.position.z-before.z)/dt};
    this.facing=Math.atan2(player.x-this.position.x,player.z-this.position.z);
    if(this.elapsed>=JINWU.descent){this.change('orbit');return [{type:'arrived',position:{...this.position}}];}
    return [];
  }
  strike(charge,target={kind:'weak'},arrowType='normal',options={}){
    if(this.phase==='defeated')return 'ignored';
    if(!Number.isFinite(charge)||charge<.72)return 'weak';
    if(arrowType==='rope')return super.strike(charge,target,arrowType,options);
    if(target?.kind!=='weak')return 'armored';
    return this.takeDamage(1);
  }
  get hud(){
    const inherited=super.hud;
    return {...inherited,label:this.phase==='descending'?'烈日化形 · 金乌降临':this.phase==='defeated'?'金乌坠落':`金乌 · ${inherited.label}`,
      detail:this.phase==='pulled'?`倒地 ${this.remaining.toFixed(1)} 秒 · 满弓射金色核心`:JINWU_META.tip,exposed:this.vulnerable};
  }
  targetLabel(){return this.phase==='defeated'?'金乌已坠':'金乌核心 · 满弓射击';}
  feedback(outcome){return ({armored:'射向金色核心',hit:'金乌受创 · 继续满弓射击',defeated:JINWU_META.victory})[outcome]||super.feedback(outcome);}
}

/** The global sky survives region transitions; only completed kills are serialized. */
export class GlobalSunManager {
  constructor({fallen=[],random=Math.random}={}){
    const saved=new Set((Array.isArray(fallen)?fallen:[]).filter(i=>Number.isInteger(i)&&i>=0&&i<10).slice(0,9));
    this.suns=SUN_POSITIONS.map((position,index)=>({index,state:saved.has(index)?'fallen':'sky',position:{...position}}));
    this.random=random;this.activeBirds=[];this.pendingEvents=[];this.attack=null;this.solarCooldown=SOLAR.initialDelay;
  }
  get fallenIndices(){return this.suns.filter(s=>s.state==='fallen').map(s=>s.index);}
  get fallenCount(){return this.fallenIndices.length;}
  get remaining(){return 10-this.fallenCount;}
  get heat(){return 1-this.fallenCount/9;}
  get upgrade(){return {maxHealthBonus:this.fallenCount*5,drawMultiplier:1+this.fallenCount*.045};}
  get attackInterval(){return 7+this.fallenCount*.8;}
  get telegraphSun(){return this.attack?.sunIndex??null;}
  get solarWarnings(){
    if(!this.attack)return [];
    return [{id:`solar-${this.attack.sunIndex}`,source:'solar',sunIndex:this.attack.sunIndex,type:'circle',state:'telegraph',origin:{...this.attack.origin},radius:SOLAR.radius,
      progress:clamp(this.attack.timer/SOLAR.telegraph,0,1),label:'烈日灼地 · 离开红圈'}];
  }
  get warnings(){
    return [...this.solarWarnings,...this.activeBirds.flatMap(session=>session.boss.warnings.map(w=>({...w,id:`jinwu-${session.index}-${w.id}`,source:'jinwu',sunIndex:session.index,origin:{x:w.origin.x+session.origin.x,z:w.origin.z+session.origin.z}})))];
  }
  serialize(){return this.fallenIndices;}
  awakeningAllowed(index,player,{safe=false}={}){
    if(!Number.isInteger(index)||this.suns[index]?.state!=='sky')return false;
    return !safe&&!isSafe(player)&&this.suns.filter(s=>s.state==='sky').length>1;
  }
  awaken(index,charge,player,{safe=false}={}){
    const sun=this.suns[index];
    if(!Number.isInteger(index)||!sun||sun.state!=='sky')return 'ignored';
    if(safe||isSafe(player))return 'safe';
    if(this.suns.filter(s=>s.state==='sky').length<=1)return 'reserved';
    if(!Number.isFinite(charge)||charge<SOLAR.fullCharge)return 'weak';
    const origin={x:player.x,z:player.z+8},boss=new Jinwu(localPlayer(sun.position,origin));
    const session={index,boss,origin};this.activeBirds.push(session);sun.state='jinwu';
    // An awakened sun cannot finish an old sky attack after taking bird form.
    if(this.attack?.sunIndex===index){this.attack=null;this.solarCooldown=this.attackInterval;}
    this.pendingEvents.push({type:'sun-awakened',source:'jinwu',sunIndex:index,position:{...sun.position}});
    return 'awakened';
  }
  strikeBird(index,charge,target,arrowType='normal',player={x:0,z:0}){
    const session=this.activeBirds.find(s=>s.index===index);if(!session)return 'ignored';
    const outcome=session.boss.strike(charge,target,arrowType,{player:localPlayer(player,session.origin)});
    if(outcome==='defeated')this.finishBird(session);
    return outcome;
  }
  finishBird(session){
    const sun=this.suns[session.index];if(sun.state!=='jinwu')return;
    sun.state='fallen';this.activeBirds=this.activeBirds.filter(s=>s!==session);
    this.pendingEvents.push({type:'sun-fallen',source:'jinwu',sunIndex:session.index,position:worldPoint(session.boss.position,session.origin),fallenCount:this.fallenCount,upgrade:this.upgrade});
  }
  recall(){
    const events=this.activeBirds.map(session=>{
      this.suns[session.index].state='sky';
      return {type:'sun-recalled',source:'jinwu',sunIndex:session.index,position:worldPoint(session.boss.position,session.origin)};
    });
    this.activeBirds=[];this.attack=null;this.solarCooldown=this.attackInterval;return events;
  }
  tick(dt,player,{safe=false,invulnerable=false,enabled=true}={}){
    if(!enabled||!Number.isFinite(dt)||dt<=0)return [];
    const events=this.pendingEvents.splice(0);
    if(safe||isSafe(player))return events.concat(this.recall());
    // Small steps preserve each telegraph/impact even after a delayed render frame.
    let remaining=dt;
    while(remaining>1e-8){const step=Math.min(remaining,1/60);remaining-=step;this.step(step,player,invulnerable,events);}
    return events;
  }
  step(dt,player,invulnerable,events){
    if(this.attack){
      this.attack.timer+=dt;
      if(this.attack.timer+1e-8>=SOLAR.telegraph){
        const warning=this.solarWarnings[0],position={...this.attack.origin,y:.4},sunIndex=this.attack.sunIndex;
        events.push({type:'impact',source:'solar',sunIndex,position});
        if(insideWarning(player,warning))events.push({type:invulnerable?'evaded':'damage',source:'solar',sunIndex,damage:SOLAR.damage,position});
        this.attack=null;this.solarCooldown=this.attackInterval;
      }
    }else{
      this.solarCooldown-=dt;
      if(this.solarCooldown<=1e-8){
        const available=this.suns.filter(s=>s.state==='sky'),roll=clamp(Number(this.random())||0,0,.999999);
        const sun=available[Math.floor(roll*available.length)];
        if(sun){this.attack={sunIndex:sun.index,origin:{x:player.x,z:player.z},timer:0};events.push({type:'warning',source:'solar',sunIndex:sun.index,position:{x:player.x,y:.4,z:player.z}});}
        else this.solarCooldown=this.attackInterval;
      }
    }
    for(const session of [...this.activeBirds]){
      const {boss,origin,index}=session;
      if(boss.phase==='defeated'){this.finishBird(session);events.push(...this.pendingEvents.splice(0));continue;}
      // Follow distant travellers only outside locked attacks and tether windows.
      if(['intro','orbit','low','ascend'].includes(boss.phase)){
        const dx=player.x-origin.x,dz=player.z-(origin.z-8),distance=Math.hypot(dx,dz);
        if(distance>30){const move=Math.min(distance-30,dt*16);origin.x+=dx/distance*move;origin.z+=dz/distance*move;}
      }
      for(const event of boss.tick(dt,localPlayer(player,origin),{invulnerable})){
        events.push({...event,source:'jinwu',sunIndex:index,position:worldPoint(event.position||boss.position,origin)});
      }
    }
  }
  diagnostics(){return {fallen:this.fallenIndices,remaining:this.remaining,heat:this.heat,telegraphSun:this.telegraphSun,warnings:this.warnings,birds:this.activeBirds.map(s=>({index:s.index,origin:{...s.origin},...s.boss.diagnostics()}))};}
}
