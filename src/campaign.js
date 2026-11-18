export const SAVE_KEY='houyi-world-v1';
export const WORLD_RADIUS=185;
export const VILLAGE_RADIUS=25;
export const REGIONS=Object.freeze([
  {id:'zaochi',name:'畴华之野',boss:'凿齿',x:-99,z:-82,color:'#d6a36b'},
  {id:'jiuying',name:'凶水',boss:'九婴',x:105,z:-78,color:'#82c5ac'},
  {id:'dafeng',name:'青丘之泽',boss:'大风',x:10,z:126,color:'#ddca82'},
]);
export const NPCS=Object.freeze([
  {id:'elder',name:'村长',x:-6,z:1,line:'elder'},
  {id:'hunter',name:'猎人',x:8,z:-4,line:'hunter'},
]);
export const village={id:'village',name:'村庄广场',x:0,z:0};
export const distance=(a,b={x:0,z:0})=>Math.hypot(a.x-b.x,a.z-b.z);
export const isVillage=p=>distance(p)<=VILLAGE_RADIUS;
export const regionOrigin=region=>({x:region.x,z:region.z+3});
export const toLocal=(p,origin)=>({x:p.x-origin.x,y:p.y??2.3,z:p.z-origin.z});
export const toWorld=(p,origin)=>({x:p.x+origin.x,y:p.y??.45,z:p.z+origin.z});
export function regionAt(position,currentId=null){
  const current=REGIONS.find(r=>r.id===currentId);
  if(current&&distance(position,current)<36)return current;
  return REGIONS.find(r=>distance(position,r)<28)||null;
}
export const nearbyNpc=position=>NPCS.find(n=>distance(n,position)<3.8)||null;
export function canFire({screen,state,landing=2,endingActive=false,health=1}){
  return screen==='playing'&&state==='explore'&&landing>=1.65&&!endingActive&&health>0;
}
const finite=(n,fallback=0)=>Number.isFinite(n)?n:fallback;
const positive=n=>Math.max(0,Math.min(1e8,finite(n)));

// Save only completed outcomes. Partially fought bosses and awakened birds restart alive.
export class Campaign {
  constructor(saved=null){
    const data=saved?.version===1?saved:{};
    this.quests=Object.fromEntries(REGIONS.map(r=>{
      const q=data.quests?.[r.id],slain=q?.slain===true;
      return [r.id,{slain,reported:slain&&q?.reported===true}];
    }));
    this.fallen=[...new Set(Array.isArray(data.fallen)?data.fallen.filter(i=>Number.isInteger(i)&&i>=0&&i<10):[])].slice(0,9).sort((a,b)=>a-b);
    this.met={elder:data.met?.elder===true,hunter:data.met?.hunter===true};
    this.prologueDone=data.prologueDone===true;
    this.stats={shots:Math.floor(positive(data.stats?.shots)),hits:Math.floor(positive(data.stats?.hits)),elapsed:positive(data.stats?.elapsed),deaths:Math.floor(positive(data.stats?.deaths))};
    this.stats.hits=Math.min(this.stats.hits,this.stats.shots);
    const p=data.position;
    this.position=p&&Number.isFinite(p.x)&&Number.isFinite(p.z)&&distance(p)<WORLD_RADIUS-1?{x:p.x,y:2.3,z:p.z}:{x:0,y:2.3,z:7};
    this.yaw=finite(data.yaw);this.pitch=Math.max(-.8,Math.min(1.3,finite(data.pitch,.02)));
    this.completed=data.completed===true&&this.ready;
    this.health=this.maxHealth;
    this.waypointId=['village',...REGIONS.map(r=>r.id)].includes(data.waypointId)?data.waypointId:'village';
  }
  get slainCount(){return Object.values(this.quests).filter(q=>q.slain).length;}
  get reportedCount(){return Object.values(this.quests).filter(q=>q.reported).length;}
  get ready(){return this.slainCount===3&&this.fallen.length===9;}
  get maxHealth(){return 100+this.fallen.length*5;}
  get drawMultiplier(){return 1+this.fallen.length*.045;}
  get waypoint(){return this.waypointId==='village'?village:REGIONS.find(r=>r.id===this.waypointId)||village;}
  // First beast that is still standing; null once all three are down.
  get nextRegion(){return REGIONS.find(r=>!this.quests[r.id].slain)||null;}
  setWaypoint(id){if(id==='village'||REGIONS.some(r=>r.id===id))this.waypointId=id;}
  slay(id){const q=this.quests[id];if(!q||q.slain)return false;q.slain=true;this.waypointId='village';return true;}
  recordSun(index){if(!Number.isInteger(index)||index<0||index>9||this.fallen.includes(index)||this.fallen.length>=9)return false;this.fallen.push(index);this.fallen.sort((a,b)=>a-b);this.health=Math.min(this.maxHealth,this.health+20);if(this.ready)this.waypointId='village';return true;}
  // Slaying sends the traveller home to report, and the village is the only place
  // that decides the next destination. Reporting therefore hands out the next
  // beast, so the guide never keeps pointing at a village with nothing to say.
  talk(id){
    if(!NPCS.some(n=>n.id===id))return [];
    this.met[id]=true;
    if(id!=='elder')return [];
    const newlyReported=REGIONS.filter(r=>this.quests[r.id].slain&&!this.quests[r.id].reported).map(r=>r.id);
    for(const key of newlyReported)this.quests[key].reported=true;
    if(newlyReported.length){const next=this.nextRegion;this.waypointId=next?next.id:'village';}
    else if(this.slainCount===0)this.waypointId='zaochi';
    return newlyReported;
  }
  respawn(){this.stats.deaths++;this.health=this.maxHealth;this.position={x:0,y:2.3,z:7};this.yaw=0;this.pitch=.02;return this.position;}
  checkpoint(position,yaw,pitch){this.position={x:position.x,y:2.3,z:position.z};this.yaw=yaw;this.pitch=pitch;}
  serialize(){return {version:1,prologueDone:this.prologueDone,quests:this.quests,fallen:[...this.fallen],met:{...this.met},stats:{...this.stats},position:{...this.position},yaw:this.yaw,pitch:this.pitch,waypointId:this.waypointId,completed:this.completed};}
}
export function readSave(storage){try{const parsed=JSON.parse(storage.getItem(SAVE_KEY));return parsed?.version===1&&parsed.prologueDone===true?new Campaign(parsed):null;}catch{return null;}}
export function writeSave(storage,campaign){try{storage.setItem(SAVE_KEY,JSON.stringify(campaign.serialize()));return true;}catch{return false;}}
