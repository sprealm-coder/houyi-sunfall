export const GameState = Object.freeze({
  HEAVEN: 'heaven',
  FALLING: 'falling',
  EARTH_TRIAL: 'earth_trial',
  EARTH_SHOOTING: 'earth_shooting',
  EARTH_BOSS: 'earth_boss',
  EXPLORE: 'explore',
  ENDING: 'ending',
});

export const SCRIPT = Object.freeze({
  narrator: {speaker:'旁白',text:'十只金乌齐出。焦禾稼，杀草木，民无所食。',audio:'/audio/heaven-narrator.wav',seconds:7.4},
  emperor: {speaker:'帝俊 · 画外音',text:'羿。携此彤弓素矰，下界，以扶下国。',audio:'/audio/emperor.wav',seconds:7.5},
  landing: {speaker:'后羿 · 心声',text:'人间已成炼狱。先让这把弓，记住我的手。',audio:'/audio/landing.wav',seconds:7.6},
  hubLanding: {speaker:'后羿 · 心声',text:'人间已成炼狱。村中尚有炊烟，先去问问这里的人。',audio:'/audio/hub-landing.wav',seconds:8.5},
  elder: {speaker:'村长',text:'畴华之野有凿齿作乱，少侠速去。',audio:'/audio/elder.wav',seconds:6.5},
  hunter: {speaker:'猎人',text:'凶水有九婴，青丘有大风，你要小心天上的烈日。',audio:'/audio/hunter.wav',seconds:8.5},
  finaleHouyi: {speaker:'后羿 · 心声',text:'拉满弓弦的一瞬，我却听到了它微弱的哀鸣。',audio:'/audio/finale-houyi.wav',seconds:7.8},
  finaleJinwu: {speaker:'金乌 · 神语',text:'杀了我，天地将陷入永夜。万物不活。',audio:'/audio/finale-jinwu.wav',seconds:7.8},
  epilogue: {speaker:'后羿',text:'我是羿。我曾射落过九个太阳，诛杀过六头凶兽。但我这辈子做过最正确的决定，是留下了最后一个。',audio:'/audio/epilogue.wav',seconds:19},
});

export const CLAIM_SECONDS = .9;
export const EQUIP_SECONDS = 1.25;
export const HEAVEN_EDGE = -4.6;
export const BASE_FOV = 75;
export function fallingFov(seconds,reducedMotion=false){
  if(reducedMotion)return BASE_FOV;
  const rise=Math.min(1,Math.max(0,seconds/.22));
  const settle=Math.min(1,Math.max(0,(seconds-.48)/1.05));
  return BASE_FOV+23*Math.sin(rise*Math.PI/2)*(1-settle*settle*(3-2*settle));
}

// Pure story state. All time comes from the paused game loop, never timers.
export class Prologue {
  constructor(){this.reset();}
  reset(){this.state=GameState.HEAVEN;this.beat='approach';this.elapsed=0;this.hold=0;this.claimIdle=0;this.hasBow=false;this.narratorSeconds=SCRIPT.narrator.seconds;this.emperorSeconds=SCRIPT.emperor.seconds;}
  setVoiceDurations(durations){
    this.narratorSeconds=Math.max(SCRIPT.narrator.seconds,(durations.narrator||0)+.45);
    this.emperorSeconds=Math.max(SCRIPT.emperor.seconds,(durations.emperor||0)+.45);
  }
  cancelHold(){this.hold=0;}
  get movable(){return this.state===GameState.HEAVEN&&(this.beat==='approach'||this.beat==='departure');}
  get claimProgress(){return Math.min(1,this.hold/CLAIM_SECONDS);}
  get needsClaimHint(){return this.beat==='claim'&&this.claimIdle>=10;}
  update(dt,{x=0,z=9,holding=false}={}){
    const events=[];
    if(this.state!==GameState.HEAVEN||dt<=0)return events;
    this.elapsed+=dt;
    const next=(beat,event)=>{this.beat=beat;this.elapsed=0;if(event)events.push(event);};
    if(this.beat==='approach'&&Math.abs(x)<2.8&&z<=3.5&&z>=-3){next('narration','narrator');}
    else if(this.beat==='narration'&&this.elapsed>=this.narratorSeconds){next('offering','offer');}
    else if(this.beat==='offering'&&this.elapsed>=this.emperorSeconds){next('claim','claim-ready');}
    else if(this.beat==='claim'){
      this.claimIdle=holding?0:this.claimIdle+dt;
      this.hold=holding?this.hold+dt:0;
      if(this.hold>=CLAIM_SECONDS){this.hold=CLAIM_SECONDS;next('equipping','accept');}
    }else if(this.beat==='equipping'&&this.elapsed>=EQUIP_SECONDS){this.hasBow=true;next('departure','departure');}
    else if(this.beat==='departure'&&z<HEAVEN_EDGE){this.state=GameState.FALLING;next('falling','fall');}
    return events;
  }
  land(){
    if(this.state!==GameState.FALLING)return false;
    this.state=GameState.EXPLORE;this.beat='landed';this.elapsed=0;return true;
  }
}
