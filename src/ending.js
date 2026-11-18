import {SCRIPT} from './story.js';

export const ENDING_SCRIPT = Object.freeze({
  finaleHouyi: SCRIPT.finaleHouyi,
  finaleJinwu: SCRIPT.finaleJinwu,
  epilogue: SCRIPT.epilogue,
});

const clamp01=value=>Math.max(0,Math.min(1,value));
const smooth=value=>{const p=clamp01(value);return p*p*(3-2*p);};
const PHASES=['descent','aim','houyi','jinwu','lower','renewal','black','epilogue','complete'];
const VOICE_KEYS={houyi:'finaleHouyi',jinwu:'finaleJinwu',epilogue:'epilogue'};

// The paused animation loop is the only clock. Inputs here may draw the bow,
// but cannot authorize an arrow: mercy is a story event, never a missed shot.
export class Ending {
  constructor(){this.reset();}
  reset(){
    this.phase='inactive';this.elapsed=0;this.totalElapsed=0;this.hold=0;this.bowDropped=false;
    this.durations={descent:2.7,aim:6,houyi:SCRIPT.finaleHouyi.seconds,jinwu:SCRIPT.finaleJinwu.seconds,lower:2,renewal:5,black:1.5,epilogue:Math.max(16,SCRIPT.epilogue.seconds)};
  }
  setVoiceDurations(durations={}){
    for(const [phase,key] of Object.entries(VOICE_KEYS)){
      const seconds=Number(durations[key]);
      if(Number.isFinite(seconds)&&seconds>0)this.durations[phase]=Math.max(SCRIPT[key].seconds,seconds+.65,phase==='epilogue'?16:0);
    }
  }
  start({bossesDefeated=0,fallenSuns=0}={},player={}){
    if(this.phase!=='inactive'||bossesDefeated!==3||fallenSuns!==9)return false;
    if(!Number.isFinite(player.x)||!Number.isFinite(player.z)||Math.hypot(player.x,player.z)>6)return false;
    this.phase='descent';this.elapsed=0;return true;
  }
  get active(){return this.phase!=='inactive'&&this.phase!=='complete';}
  get finished(){return this.phase==='complete';}
  get shotAllowed(){return this.phase==='inactive';}
  get phaseProgress(){return this.finished?1:clamp01(this.elapsed/(this.durations[this.phase]||1));}
  get renewal(){
    const index=PHASES.indexOf(this.phase),start=PHASES.indexOf('renewal');
    return index<start?0:index===start?smooth(this.phaseProgress):1;
  }
  get blackOpacity(){
    const index=PHASES.indexOf(this.phase),start=PHASES.indexOf('black');
    return index<start?0:index===start?smooth(this.phaseProgress):1;
  }
  get cinematicDraw(){
    if(this.phase==='aim')return clamp01(this.hold/.8);
    if(this.phase==='houyi'||this.phase==='jinwu')return 1;
    if(this.phase==='lower')return 1-smooth(this.phaseProgress);
    return 0;
  }
  tick(dt,{holding=false}={}){
    const events=[];
    if(!this.active||!Number.isFinite(dt)||dt<=0)return events;
    let remaining=dt;
    while(remaining>1e-9&&this.active){
      const duration=this.durations[this.phase];
      const tillEnd=duration-this.elapsed;
      const tillHold=this.phase==='aim'&&holding?Math.max(0,.8-this.hold):Infinity;
      const step=Math.min(remaining,tillEnd,tillHold);
      this.elapsed+=step;this.totalElapsed+=step;remaining-=step;
      if(this.phase==='aim')this.hold=holding?Math.min(.8,this.hold+step):0;
      if(this.phase==='lower'&&!this.bowDropped&&this.elapsed>=1){this.bowDropped=true;events.push({type:'drop-bow'});}
      if(this.elapsed>=duration-1e-9||(this.phase==='aim'&&this.hold>=.8-1e-9)){
        this.phase=PHASES[PHASES.indexOf(this.phase)+1];this.elapsed=0;
        events.push({type:'phase',phase:this.phase});
        const key=VOICE_KEYS[this.phase];
        if(key)events.push({type:'line',key});
        if(this.phase==='complete')events.push({type:'complete'});
      }
    }
    return events;
  }
}
