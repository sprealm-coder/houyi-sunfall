import * as THREE from 'three';
import './style.css';
import {World} from './world.js';
import {Soundscape} from './audio.js';
import {GameState,Prologue,SCRIPT,EQUIP_SECONDS,HEAVEN_EDGE,BASE_FOV,fallingFov} from './story.js';
import {TransitionManager} from './transition.js';
import {createBoss} from './bosses.js';
import {GlobalSunManager} from './global-suns.js';
import {Ending} from './ending.js';
import {WarningLayer,WARNING_PALETTES} from './warnings.js';
import {Campaign,REGIONS,NPCS,SAVE_KEY,regionAt,regionOrigin,toLocal,toWorld,isVillage,nearbyNpc,distance,canFire,readSave,writeSave} from './campaign.js';
import {clamp,ARROW_TYPES,FIXED_STEP,chargeAt,arrowSpeed,segmentSphere,integrateArrow} from './rules.js';

const $=id=>document.getElementById(id);
const show=(id,visible=true)=>$(id).classList.toggle('hidden',!visible);
const numeral=['〇','一','二','三','四','五','六','七','八','九','十'];
const sound=new Soundscape();
let world;
try{world=new World($('world'));}catch(error){show('fatal');$('fatal-message').textContent='当前浏览器未能启动 WebGL 场景，请使用启用硬件加速的 Chrome 或 Edge。';console.error(error);}
if(world)boot();

function boot(){
  const canvas=$('world'),camera=world.camera;
  const prologue=new Prologue(),fade=new TransitionManager($('fade-overlay')),ending=new Ending(),solarView=new WarningLayer(world.earthRoot,WARNING_PALETTES.solar);
  let campaign=new Campaign(),suns=new GlobalSunManager(),screen='menu',currentState=GameState.EXPLORE;
  let bosses=new Map(),encounter=null,savedJourney=null,saveClock=0,saveUnavailable=false,finalNotified=false;
  let draw=false,drawTime=0,chargeReady=false,focused=false,cooldown=0,recoil=0,arrowType='normal',ropeCooldown=0;
  let inputMode='locked',dragging=false,dragX=0,dragY=0,assistance=true,tapDraw=false,peaceful=false,autoRun=false;
  let time=0,frameTime=performance.now(),accumulator=0,yaw=0,pitch=.02,menuCameraTime=0;
  const frameMetrics={frames:0,seconds:0,over50ms:0,maxMs:0};
  let narrativeTime=0,toastTime=0,shake=0,flash=0,damageFlash=0,hitMarker=0,dashTime=0,dashCooldown=0;
  let landingElapsed=2,landingSpoken=false,landingImpact=false,edgeGustPlayed=false,fallElapsed=0,fallStartY=2.1,footstepTime=0;
  let finalCameraFrom=null,finalYawFrom=0,finalPitchFrom=0;
  const reducedMotion=matchMedia('(prefers-reduced-motion: reduce)').matches;
  const keys=new Set(),interactionKeys=new Set(),velocity=new THREE.Vector3(),dashDirection=new THREE.Vector3();
  const direction=new THREE.Vector3(),right=new THREE.Vector3(),up=new THREE.Vector3(0,1,0),temp=new THREE.Vector3(),ray=new THREE.Ray();
  const arrows=Array.from({length:24},()=>{const object=world.createArrow();object.visible=false;world.scene.add(object);return {object,active:false,velocity:new THREE.Vector3(),position:new THREE.Vector3(),previous:new THREE.Vector3(),age:0,charge:0,type:'normal'};});
  $('sun-dots').innerHTML=Array.from({length:10},()=>'<i></i>').join('');
  $('map-destinations').innerHTML=[{id:'village',name:'村庄',boss:'休整与复命'},...REGIONS].map(r=>`<button data-waypoint="${r.id}"><b>${r.name}</b><span>${r.boss}</span><small></small></button>`).join('');
  const inputSettings=document.createElement('div');inputSettings.className='settings';
  inputSettings.innerHTML='<label><input id="tap-draw" type="checkbox" /> 点按射箭</label><label><input id="drag-mode" type="checkbox" /> 拖拽视角</label><label><input id="peaceful" type="checkbox" /> 免伤练习</label>';
  document.querySelector('#pause .settings').after(inputSettings);
  $('tap-draw').addEventListener('change',e=>{tapDraw=e.target.checked;cancelDraw();updateInputHint();});
  $('drag-mode').addEventListener('change',e=>{inputMode=e.target.checked?'drag':'locked';updateInputHint();});
  $('peaceful').addEventListener('change',e=>{peaceful=e.target.checked;});
  const exploration=()=>currentState===GameState.EXPLORE;
  const fireAllowed=()=>canFire({screen,state:currentState,landing:landingElapsed,endingActive:ending.active||ending.finished,health:campaign.health});
  const charge=()=>chargeAt(drawTime*campaign.drawMultiplier);
  function toast(message,seconds=3.5){$('toast').textContent=message;$('toast').classList.add('visible');toastTime=seconds;}
  function say(text,seconds=6,speaker='后羿 · 心声'){$('narration').querySelector('span').textContent=speaker;$('narration').querySelector('p').textContent=text;$('narration').style.opacity=1;narrativeTime=seconds;}
  function sayLine(key){const line=SCRIPT[key];say(line.text,Math.max(line.seconds,(sound.voiceDurations()[key]||0)+.5),line.speaker);sound.playNarration(key);}
  function clearSubtitle(){narrativeTime=0;$('narration').style.opacity=0;sound.cancelNarration();}
  function cancelDraw(){draw=false;drawTime=0;chargeReady=false;focused=false;}
  function resetArrows(){arrows.forEach(a=>{a.active=false;a.object.visible=false;});accumulator=0;}
  function clearInput(){cancelDraw();keys.clear();interactionKeys.clear();velocity.set(0,0,0);dragging=false;autoRun=false;dashTime=0;}
  function releaseCapture(){if(document.pointerLockElement===canvas)document.exitPointerLock();}
  function updateInputHint(){
    $('drag-mode').checked=inputMode==='drag';show('input-hint',screen==='playing'&&inputMode==='drag'&&currentState!==GameState.FALLING&&currentState!==GameState.ENDING);
    $('input-hint').textContent=currentState===GameState.HEAVEN?'拖动环顾 · WASD 前行 · 按住 F 接弓':tapDraw?'拖动转向 · 点按 F 上弦，再按 F 放箭':'拖动转向 · 按住 F 蓄力，松开放箭';
    $('charge-label').textContent=tapDraw?'点按上弦 · 再次点按放箭':'按住左键 / F · 松开放箭';
  }
  function useDrag(){inputMode='drag';updateInputHint();toast('已启用拖拽视角 · 鼠标拖动环顾，F 键执弓',4);}
  function requestCapture(){if(inputMode==='drag'){updateInputHint();return;}try{const promise=canvas.requestPointerLock();promise?.catch(()=>useDrag());}catch{useDrag();}}
  function save(){
    if(!campaign.prologueDone)return;
    if(currentState!==GameState.ENDING)campaign.checkpoint(camera.position,yaw,pitch);
    let success=false;try{success=writeSave(localStorage,campaign);}catch{}
    if(!success&&!saveUnavailable){saveUnavailable=true;toast('浏览器暂无法保存，当前旅程仍可继续。',5);}
  }
  function refreshContinue(){
    try{savedJourney=readSave(localStorage);}catch{savedJourney=null;}
    show('continue',!!savedJourney);$('continue').textContent=savedJourney?.completed?'重读结局':'继续旅程 →';
    $('save-summary').textContent=savedJourney?`已除 ${savedJourney.slainCount} / 3 妖 · 已落 ${savedJourney.fallen.length} / 9 日 · 自动保存`:'';
    $('start').querySelector('span').textContent=savedJourney?'重新启程 · 重置旅程':'启程 · 天宫受命';
  }
  function initialize(saved=null){
    Object.assign(frameMetrics,{frames:0,seconds:0,over50ms:0,maxMs:0});
    campaign=saved?new Campaign(saved.serialize()):new Campaign();suns=new GlobalSunManager({fallen:campaign.fallen});
    bosses=new Map(REGIONS.map(r=>{const boss=createBoss(r.id);if(campaign.quests[r.id].slain){boss.hp=0;boss.phase='defeated';boss.defeatTime=10;}return [r.id,boss];}));
    encounter=null;ending.reset();prologue.reset();fade.reset();clearInput();clearSubtitle();resetArrows();
    world.enterEarth();world.reset();world.leaveRegion();solarView.update([],time);
    cooldown=0;recoil=0;ropeCooldown=0;arrowType='normal';dashCooldown=0;shake=0;flash=0;damageFlash=0;hitMarker=0;finalNotified=false;saveClock=0;
    landingElapsed=2;landingSpoken=false;landingImpact=false;edgeGustPlayed=false;fallElapsed=0;footstepTime=0;
    for(const id of ['menu','pause','map-panel','dialog','victory','epilogue','story-interaction','claim-nudge','danger'])show(id,false);
    $('toast').classList.remove('visible');toastTime=0;document.body.classList.remove('in-ending');
    $('fade-overlay').style.opacity=0;show('crosshair');show('target-label');world.cool=campaign.fallen.length/9;
  }
  function startJourney(resumeSaved=false){
    refreshContinue();const saved=resumeSaved?savedJourney:null;
    if(!resumeSaved){try{localStorage.removeItem(SAVE_KEY);}catch{}}
    initialize(saved);screen='playing';sound.start();sound.quiet(false);
    if(saved){
      currentState=GameState.EXPLORE;camera.position.copy(campaign.position);world.constrainPosition(camera.position);yaw=campaign.yaw;pitch=campaign.pitch;sound.setEnvironment('earth');fade.reveal();
      if(campaign.completed){finishEnding();return;}
      toast('续上归路 · M 查看地图，E 与村民交谈',4);
    }else{currentState=GameState.HEAVEN;world.enterHeaven();camera.position.set(0,2.1,9);yaw=0;pitch=.025;sound.setEnvironment('heaven');}
    camera.rotation.set(pitch,yaw,0);camera.fov=BASE_FOV;camera.updateProjectionMatrix();show('hud');show('menu-button');updateMission();updateStats();requestCapture();
  }
  function menu(){
    save();screen='menu';initialize();currentState=GameState.EXPLORE;screen='menu';show('menu');show('hud',false);show('menu-button',false);releaseCapture();sound.quiet(true);sound.setEnvironment('earth');
    document.body.classList.remove('in-heaven','in-boss','in-ending');document.body.dataset.boss='';refreshContinue();
  }
  function pause(reason='pause'){
    if(screen!=='playing')return;screen='paused';clearInput();prologue.cancelHold();releaseCapture();show('pause');show('input-hint',false);sound.quiet(true);save();
    $('pause-title').textContent=reason==='dead'?'气息耗尽':reason==='help'?'行走山海':'风停一刻';
    $('pause-title').nextElementSibling.textContent=reason==='dead'?'已完成的除妖与射日仍被记住。回到村庄，重新执弓。':'三条道路通向荒野，村中炊烟指向归处。';
    show('resume',campaign.health>0);show('restart',campaign.health<=0);
  }
  function resume(){if(screen!=='paused'||campaign.health<=0)return;screen='playing';show('pause',false);sound.start();sound.quiet(false);requestCapture();updateInputHint();frameTime=performance.now();}
  function respawn(){
    if(campaign.health>0)return;campaign.respawn();const checkpoint=new Campaign(campaign.serialize());initialize(checkpoint);currentState=GameState.EXPLORE;screen='playing';camera.position.copy(campaign.position);yaw=0;pitch=.02;show('hud');show('menu-button');sound.quiet(false);fade.reveal();updateMission();updateStats();save();requestCapture();toast('回到村庄 · 已完成的战果保留',4);
  }
  function toggleMap(){
    if(screen==='map'){closePanel('map-panel');return;}if(screen!=='playing'||!exploration()||landingElapsed<1.65)return;
    screen='map';clearInput();releaseCapture();sound.quiet(true);show('map-panel');show('input-hint',false);updateMap();save();
  }
  function closePanel(id){show(id,false);screen='playing';clearInput();sound.quiet(false);if(id==='dialog'){sound.cancelNarration();}requestCapture();updateInputHint();}
  function updateMap(){
    $('map-player').setAttribute('transform',`translate(${camera.position.x} ${camera.position.z}) rotate(${-yaw*180/Math.PI})`);
    $('map-waypoint').setAttribute('cx',campaign.waypoint.x);$('map-waypoint').setAttribute('cy',campaign.waypoint.z);
    for(const button of $('map-destinations').children){const id=button.dataset.waypoint,q=campaign.quests[id];button.classList.toggle('selected',id===campaign.waypointId);button.querySelector('small').textContent=q?(q.reported?'已复命':q.slain?'已平定 · 回村复命':'尚未平定'):'安全区域 · 恢复气息';}
    for(const region of REGIONS){const marker=document.querySelector(`.map-location[data-region="${region.id}"]`);marker.classList.toggle('cleared',campaign.quests[region.id].slain);}
    $('map-progress').textContent=`三妖 ${campaign.slainCount} / 3　·　九日 ${campaign.fallen.length} / 9　·　${campaign.ready?'最后的光正落向村庄':`气息上限 ${campaign.maxHealth}`}`;
  }
  function interact(){
    if(screen==='dialog'){closePanel('dialog');return;}
    if(screen!=='playing'||!exploration()||landingElapsed<1.65)return;
    const npc=nearbyNpc(camera.position);if(!npc)return;
    const reports=campaign.talk(npc.id);screen='dialog';clearInput();clearSubtitle();releaseCapture();sound.quiet(true);show('dialog');show('input-hint',false);
    $('dialog-name').textContent=npc.name;
    const nextRegion=campaign.nextRegion;
    const unfinished=REGIONS.filter(r=>!campaign.quests[r.id].slain);
    const elderFollowup=unfinished.length?`这份恩情，村人都记得。${unfinished.map(r=>`${r.name}仍有${r.boss}`).join('，')}，愿少侠平安归来。`:'三凶已平，人间却仍在烈日之下。去野外寻金乌吧，归路一直在这里。';
    const elderNote=campaign.ready?'最后的金乌正在广场上空。M 可标记归路。':nextRegion?`下一处：${nextRegion.name} · 斩${nextRegion.boss}。M 可标记道路，R 可持续前行。`:'三凶已平，仍余烈日。到野外满弓射日，唤下金乌。';
    $('dialog-text').textContent=reports.length?`${reports.map(id=>REGIONS.find(r=>r.id===id).boss).join('、')}已伏诛。村人记下这份恩情，辛苦少侠了。`:npc.id==='elder'?(campaign.ready?'最后的金乌正在广场上空。去看看它吧。':campaign.reportedCount?elderFollowup:SCRIPT.elder.text):SCRIPT[npc.line].text;
    $('dialog-note').textContent=npc.id==='elder'?elderNote:'普通箭满弓射中烈日，会唤下三足金乌。击落它，可增强气息与开弓速度。大风低空时用系绳箭，倒地后换普通箭追击。';
    if($('dialog-text').textContent===SCRIPT[npc.line].text){sound.quiet(false);sound.playNarration(npc.line);}
    updateMission();save();
  }
  function updateMission(){
    const heaven=currentState===GameState.HEAVEN||currentState===GameState.FALLING,final=currentState===GameState.ENDING;
    document.body.classList.toggle('in-heaven',heaven);document.body.classList.toggle('in-ending',final);
    show('heaven-guide',currentState===GameState.HEAVEN);show('special-arrow',!heaven&&!final);show('drop-guide',!heaven&&!final);
    for(const selector of ['.sun-status','.bottom-hud','.key-guide'])document.querySelector(selector).classList.toggle('hidden',heaven||final);
    show('quest-status',!heaven&&!final);show('waypoint-guide',!heaven&&!final);show('boss-status',false);show('boss-direction',false);show('npc-prompt',false);
    if(heaven){$('chapter').textContent='序 / 天宫受命';$('objective').textContent='步入祭坛中央';$('objective-copy').textContent='沿石板向前，走入冷光环绕的圆环。';}
    else if(final){$('chapter').textContent='终 / 留一日';$('objective').textContent='最后一箭';$('objective-copy').textContent='最后的金乌，落在人间。';}
    else{
      $('chapter').textContent=campaign.ready?'归 / 第十日':isVillage(camera.position)?'人间 / 有穷村':encounter?`山海 / ${encounter.region.name}`:'山海 / 荒野';
      $('objective').textContent=campaign.ready?'回到广场，见最后一日':isVillage(camera.position)?'寻村中人，问山海事':encounter&&!campaign.quests[encounter.region.id].slain?`诛${encounter.region.boss} · 烈日仍悬`:'射九日，平三凶';
      $('objective-copy').textContent=campaign.ready?'最后的光悬于村庄上空。沿归路回到广场。':isVillage(camera.position)?'靠近村长或猎人，按 E 交谈。村庄中气息会缓缓恢复。':'沿路寻妖，满弓射日。避开脚下预警，金乌核心可被神矢击碎。';
      $('quest-status').innerHTML=REGIONS.map(r=>`<span class="${campaign.quests[r.id].slain?'done':''}">${campaign.quests[r.id].reported?'✓':campaign.quests[r.id].slain?'◇':'○'} ${r.boss}</span>`).join('');
    }
    updateInputHint();
  }
  function updateStats(){
    $('sun-number').textContent=numeral[suns.remaining];$('heat-label').textContent=campaign.ready?'余光将尽':suns.fallenCount<3?'大地炽热':suns.fallenCount<6?'热浪渐退':suns.fallenCount<9?'凉风初起':'唯余一日';
    Array.from($('sun-dots').children).forEach((el,i)=>{el.classList.toggle('fallen',suns.suns[i].state==='fallen');el.classList.toggle('awakened',suns.suns[i].state==='jinwu');});
    $('shot-count').textContent=`已发 ${campaign.stats.shots} 箭`;$('health-fill').style.width=`${campaign.health/campaign.maxHealth*100}%`;$('health-number').textContent=`${Math.ceil(campaign.health)} / ${campaign.maxHealth}`;
  }
  function beginDraw(){
    if(!fireAllowed()||cooldown>0)return;
    if(arrowType==='rope'&&ropeCooldown>0){toast(`系绳准备中 · ${ropeCooldown.toFixed(1)} 秒`,1);return;}
    draw=true;drawTime=0;chargeReady=false;sound.draw();
  }
  function candidates(){
    const targets=world.suns.filter(s=>suns.suns[s.index].state==='sky'&&s.group.visible).map(s=>({...s,source:'sun'}));
    if(encounter&&encounter.boss.phase!=='defeated'&&world.bossView)targets.push(...world.bossView.targets.filter(t=>t.active!==false).map(t=>({...t,source:'boss',boss:encounter.boss})));
    for(const session of suns.activeBirds){const view=world.jinwuViews.get(session.index);if(view)targets.push(...view.targets.filter(t=>t.active!==false).map(t=>({...t,source:'jinwu',boss:session.boss,sunIndex:session.index})));}
    return targets;
  }
  function shoot(){
    if(!draw)return;if(!fireAllowed()){cancelDraw();return;}
    const strength=charge(),heldFor=drawTime;cancelDraw();if(strength<.08)return;
    const a=arrows.find(item=>!item.active)||arrows[0];camera.getWorldDirection(direction);right.crossVectors(direction,up).normalize();
    a.position.copy(camera.position).addScaledVector(direction,.7).addScaledVector(right,.1);a.position.y-=.06;
    let chosen=null,best=.998;
    if(assistance){for(const t of candidates()){
      if(t.source!=='sun'&&!t.boss.canAssist(t))continue;
      temp.copy(t.group.position).sub(a.position);const dist=temp.length(),dot=temp.normalize().dot(direction),limit=Math.cos(Math.min(.065,Math.atan((t.radius+.7)/dist)));
      if(dot>limit&&dot>best){best=dot;chosen=t;}
    }}
    if(chosen){direction.copy(chosen.group.position).sub(a.position);const flight=direction.length()/arrowSpeed(strength,arrowType);direction.y+=.5*ARROW_TYPES[arrowType].gravity*flight*flight;direction.normalize();}
    if(heldFor>2.6&&!reducedMotion){direction.x+=(Math.random()-.5)*.006;direction.normalize();}
    a.type=arrowType;a.charge=strength;a.velocity.copy(direction).multiplyScalar(arrowSpeed(strength,arrowType));a.previous.copy(a.position);a.age=0;a.active=true;a.object.visible=true;a.object.position.copy(a.position);world.setArrowType(a.object,arrowType);
    if(arrowType==='rope')ropeCooldown=ARROW_TYPES.rope.cooldown;
    campaign.stats.shots++;cooldown=.48;recoil=1;sound.release(strength);updateStats();
  }
  function selectArrow(type,notify=true){if(!exploration()||screen!=='playing')return;cancelDraw();arrowType=type;world.setArrowType(world.heldArrow,type,true);if(notify)toast(type==='rope'?'系绳箭 · 瞄向低空鸟影的前方':'素矰 · 满弓射向烈日或金色核心',2);}
  function stopArrow(a){a.active=false;a.object.visible=false;}
  function strike(a,target){
    hitMarker=1;let outcome;
    if(target.source==='sun'){
      outcome=a.type==='rope'?'rope-sun':suns.awaken(target.index,a.charge,camera.position);
      const messages={awakened:'烈日化形 · 金乌将至，满弓射金色核心',weak:'弦未拉满 · 满弓才能唤下金乌',safe:'村庄护住人间 · 到野外再向烈日开弓',reserved:'天上只余这一日。先平定三凶，回村再寻答案。','rope-sun':'用普通神矢满弓射日 · Q 切换'};
      if(messages[outcome])toast(messages[outcome],4);
      if(outcome==='awakened'){campaign.stats.hits++;world.burst(target.group.position,'#ffd681',80,2.3);sound.summon();}
    }else{
      const boss=target.boss;
      outcome=target.source==='jinwu'?suns.strikeBird(target.sunIndex,a.charge,target,a.type,camera.position):boss.strike(a.charge,target,a.type,{player:toLocal(camera.position,encounter.origin)});
      const good=['hit','head-broken','round','pulled','graze','defeated'].includes(outcome);
      if(good){campaign.stats.hits++;world.burst(a.position,outcome==='pulled'?'#b1f2d1':'#ffe0a0',outcome==='graze'?12:40,1);sound.hit();
        if(outcome==='pulled'){sound.tether();selectArrow('normal',false);}else if(outcome==='round')sound.howl();else{sound.crack();shake=reducedMotion?0:.1;}
        if(outcome==='defeated'&&target.source==='jinwu')combatEvent({type:'sun-fallen',sunIndex:target.sunIndex,position:a.position});
        if(outcome==='defeated'&&target.source==='boss'){
          campaign.slay(encounter.region.id);boss.clearWarnings();sound.win();world.dustBurst(new THREE.Vector3(a.position.x,.45,a.position.z),60,4);
          say(`${boss.meta.name}已伏诛。沿来路回村，向村长复命。`,6);updateMission();save();
        }
      }else world.burst(a.position,'#b3b7a4',12,.5);
      toast(outcome==='defeated'&&target.source==='boss'?`${boss.meta.name}已平定 · M 查看回村路线`:boss.feedback(outcome),3);
    }
    stopArrow(a);updateStats();
  }
  function stepArrows(dt){
    if(!fireAllowed())return;
    const targets=candidates();
    for(const a of arrows){if(!a.active)continue;a.previous.copy(a.position);integrateArrow(a.position,a.velocity,dt,ARROW_TYPES[a.type].gravity);a.age+=dt;
      let nearest=2,target=null;for(const t of targets){if(t.source==='sun'&&suns.suns[t.index].state!=='sky')continue;if(t.boss?.phase==='defeated')continue;const h=segmentSphere(a.previous,a.position,t.group.position,t.radius+.10);if(h!==null&&h<nearest){nearest=h;target=t;}}
      if(target){a.position.lerpVectors(a.previous,a.position,nearest);strike(a,target);continue;}
      if(a.position.y<.36){world.burst(a.position,'#b9a17c',7,.5);stopArrow(a);}else if(a.age>6||a.position.length()>600)stopArrow(a);
    }
  }
  function dash(){
    if(!fireAllowed()||dashCooldown>0)return;dashDirection.set(0,0,0);
    const forward=new THREE.Vector3(-Math.sin(yaw),0,-Math.cos(yaw)),side=new THREE.Vector3(Math.cos(yaw),0,-Math.sin(yaw));
    if(keys.has('KeyW'))dashDirection.add(forward);if(keys.has('KeyS'))dashDirection.sub(forward);if(keys.has('KeyA'))dashDirection.sub(side);if(keys.has('KeyD'))dashDirection.add(side);
    if(dashDirection.lengthSq()<.01)dashDirection.copy(side);dashDirection.normalize();dashTime=.2;dashCooldown=1.4;sound.dash();
  }
  function updateMovement(dt){
    const movement=new THREE.Vector3(),forward=new THREE.Vector3(-Math.sin(yaw),0,-Math.cos(yaw)),side=new THREE.Vector3(Math.cos(yaw),0,-Math.sin(yaw));
    if(keys.has('KeyW')||keys.has('ArrowUp')||autoRun)movement.add(forward);if(keys.has('KeyS')||keys.has('ArrowDown'))movement.sub(forward);if(keys.has('KeyA'))movement.sub(side);if(keys.has('KeyD'))movement.add(side);
    velocity.lerp(movement.normalize().multiplyScalar(draw?3.8:9),1-Math.exp(-dt*12));camera.position.addScaledVector(velocity,dt);
    if(dashTime>0){camera.position.addScaledVector(dashDirection,dt*28);dashTime=Math.max(0,dashTime-dt);}dashCooldown=Math.max(0,dashCooldown-dt);
    world.constrainPosition(camera.position);if(keys.has('ArrowLeft'))yaw+=dt*.85;if(keys.has('ArrowRight'))yaw-=dt*.85;
    camera.position.y=2.3+(reducedMotion?0:Math.sin(time*9)*velocity.length()*.006);
  }
  function updateHeavenGameplay(dt){
    prologue.setVoiceDurations(sound.voiceDurations());
    if(prologue.movable){
      const movement=new THREE.Vector3(),forward=new THREE.Vector3(-Math.sin(yaw),0,-Math.cos(yaw)),side=new THREE.Vector3(Math.cos(yaw),0,-Math.sin(yaw));
      if(keys.has('KeyW')||keys.has('ArrowUp')||autoRun)movement.add(forward);if(keys.has('KeyS')||keys.has('ArrowDown'))movement.sub(forward);
      if(keys.has('KeyA'))movement.sub(side);if(keys.has('KeyD'))movement.add(side);
      velocity.lerp(movement.normalize().multiplyScalar(3.4),1-Math.exp(-dt*14));camera.position.addScaledVector(velocity,dt);
      camera.position.x=clamp(camera.position.x,-4.7,4.7);camera.position.z=clamp(camera.position.z,prologue.hasBow?HEAVEN_EDGE-.5:-3.8,9.5);
      camera.position.y=2.1+(reducedMotion?0:Math.sin(time*8)*velocity.length()*.009);
      if(velocity.length()>.5){footstepTime+=dt;if(footstepTime>.62){sound.footstep();footstepTime=0;}}
    }else velocity.set(0,0,0);
    const events=prologue.update(dt,{x:camera.position.x,z:camera.position.z,holding:interactionKeys.size>0});
    for(const event of events){
      if(event==='narrator'){
        autoRun=false;velocity.set(0,0,0);yaw=0;pitch=.12;camera.rotation.set(pitch,yaw,0);
        $('objective').textContent='听见人间';$('objective-copy').textContent='十日齐出。天命，将从这里降下。';sayLine('narrator');
      }else if(event==='offer'){
        world.offerBow();sound.summon();sayLine('emperor');$('objective').textContent='帝俊赐弓';$('objective-copy').textContent='彤弓素矰，悬于光中。';
      }else if(event==='claim-ready'){
        clearSubtitle();interactionKeys.clear();show('story-interaction');show('claim-progress');
        $('story-prompt').textContent='按住左键 / F 键，接下彤弓';$('story-prompt-detail').textContent='持续按住，直到金色光芒充满。';
      }else if(event==='accept'){
        world.beginEquip();sound.acceptBow();flash=reducedMotion?.08:.25;show('story-interaction',false);show('claim-nudge',false);interactionKeys.clear();
      }else if(event==='departure'){
        autoRun=false;keys.clear();interactionKeys.clear();$('objective').textContent='携弓，下界';$('objective-copy').textContent='前方石板已散。继续向前，步入云海。';
        show('story-interaction');show('claim-progress',false);$('story-prompt').textContent='向前一步，便是人间。';$('story-prompt-detail').textContent='W / ↑ 继续向前';
        $('heaven-guide').innerHTML='<kbd>WASD / R</kbd> 走向前方缺口 <span>·</span> <kbd>鼠标</kbd> 环顾 <span>·</span> <kbd>Esc</kbd> 暂停';
        $('input-hint').textContent='神弓已在手 · 沿石板向前走入云海';
      }else if(event==='fall'){
        currentState=GameState.FALLING;fallElapsed=0;fallStartY=camera.position.y;clearSubtitle();cancelDraw();keys.clear();interactionKeys.clear();velocity.set(0,0,0);
        show('hud',false);show('story-interaction',false);show('claim-nudge',false);toastTime=0;$('toast').classList.remove('visible');fade.startFall();sound.setEnvironment('falling');
      }
    }
    const percent=Math.round(prologue.claimProgress*100);$('claim-progress').style.setProperty('--progress',`${percent}%`);$('claim-progress').querySelector('i').style.width=`${percent}%`;$('claim-progress').setAttribute('aria-valuenow',percent);
    show('claim-nudge',prologue.needsClaimHint);
    if(prologue.beat==='departure'&&camera.position.z<-1.8&&!edgeGustPlayed){edgeGustPlayed=true;sound.edgeGust();}
    if(keys.has('ArrowLeft'))yaw+=dt*.7;if(keys.has('ArrowRight'))yaw-=dt*.7;
    const nod=prologue.beat==='equipping'&&!reducedMotion?-.075*Math.sin(Math.min(1,prologue.elapsed/EQUIP_SECONDS)*Math.PI):0;
    camera.rotation.set(pitch+nod,yaw,0);camera.fov=THREE.MathUtils.damp(camera.fov,BASE_FOV,6,dt);camera.updateProjectionMatrix();
  }
  function updateFalling(dt){
    fallElapsed+=dt;camera.position.y=fallStartY-18*fallElapsed*fallElapsed;camera.rotation.x=THREE.MathUtils.lerp(pitch,-.65,Math.min(1,fallElapsed));camera.fov=fallingFov(fallElapsed,reducedMotion);camera.updateProjectionMatrix();
    if(fade.update(dt)==='covered'){
      if(!prologue.land())return;world.enterEarth();currentState=GameState.EXPLORE;campaign.prologueDone=true;clearInput();resetArrows();
      yaw=0;pitch=.02;camera.position.set(0,.95,7);camera.fov=BASE_FOV;camera.updateProjectionMatrix();landingElapsed=0;landingImpact=false;landingSpoken=false;
      sound.setEnvironment('earth');fade.reveal();show('hud');updateMission();updateStats();save();
    }
  }
  function updateRegion(){
    const next=regionAt(camera.position,encounter?.region.id);
    if(next?.id===encounter?.region.id)return;
    if(encounter&&encounter.boss.phase!=='defeated')encounter.boss.reset();
    world.leaveRegion();encounter=null;
    if(next){
      const boss=bosses.get(next.id);encounter={region:next,origin:regionOrigin(next),boss};world.enterBoss(boss,encounter.origin);
      if(!campaign.quests[next.id].slain){autoRun=false;say(boss.meta.intro,4);toast(`${next.name} · ${boss.meta.tip}`,5);}
      else toast(`${next.name}已平定，沿路继续前行。`,3);
    }
    sound.setEnvironment(encounter?.boss.meta.theme||'earth');updateMission();
  }
  function combatEvent(event){
    const p=event.position||camera.position,point=new THREE.Vector3(p.x,p.y??.45,p.z);
    if(event.type==='warning')sound.bossWarn();
    if(event.type==='charge'){sound.bossCharge();world.dustBurst(point,24,2);}
    if(event.type==='attack'){event.kind==='fire'?sound.fire():sound.splash();world.burst(point,event.kind==='fire'?'#ffa15c':'#79d7c5',35,1.2);}
    if(event.type==='impact'){sound.land();world.dustBurst(point,40,3);if(event.source==='solar')world.burst(point,'#ffb95c',45,1.7);}
    if(event.type==='stagger'){sound.bossStagger();world.dustBurst(point,30,2);}
    if(event.type==='round'){sound.splash();toast('九婴第二轮 · 三首狂暴，攻击更快',3);}
    if(event.type==='low'&&event.source!=='jinwu')toast('大风低空 3 秒 · 系绳箭瞄向飞行前方',3);
    if(event.type==='damage'&&screen==='playing'){
      campaign.health=Math.max(0,campaign.health-event.damage);damageFlash=.7;shake=reducedMotion?0:.25;sound.damage();cancelDraw();updateStats();
      if(campaign.health<=0)pause('dead');
    }
    if(event.type==='sun-fallen'){
      if(campaign.recordSun(event.sunIndex)){sound.fall();world.burst(point,'#ffde8c',85,2);shake=reducedMotion?0:.2;toast(`第${numeral[campaign.fallen.length]}日落 · 气息上限 +5，开弓更快`,4);updateStats();updateMission();save();}
    }
  }
  function updateCombat(dt){
    if(encounter){
      const local=toLocal(camera.position,encounter.origin),boss=encounter.boss;
      for(const event of boss.tick(dt,local,{invulnerable:peaceful||dashTime>0})){combatEvent({...event,source:'boss',position:toWorld(event.position||boss.position,encounter.origin)});if(screen!=='playing')break;}
      const separate=boss.separatePlayer(local);if(separate){camera.position.x=separate.x+encounter.origin.x;camera.position.z=separate.z+encounter.origin.z;velocity.set(0,0,0);}
      world.updateBoss(boss,dt,time,local);
    }
    if(screen!=='playing')return;
    for(const event of suns.tick(dt,camera.position,{safe:isVillage(camera.position),invulnerable:peaceful||dashTime>0}))combatEvent(event);
    world.syncSuns(suns,time);world.syncJinwu(suns,dt,time);solarView.update(suns.solarWarnings,time);
    const warnings=[...(encounter?.boss.warnings||[]),...suns.warnings];show('danger',warnings.length>0);
    if(warnings.length){
      const labels=[...new Set(warnings.map(w=>w.label))];
      $('danger').querySelector('span').textContent=labels.length>1?`${labels.length} 处预警 · ${labels.slice(0,2).join(' · ')}`:labels[0];
    }
  }
  function updateCombatHud(){
    const livingBoss=encounter&&encounter.boss.phase!=='defeated'?encounter.boss:null;
    const nearestBird=suns.activeBirds.toSorted((a,b)=>distance(toWorld(a.boss.position,a.origin),camera.position)-distance(toWorld(b.boss.position,b.origin),camera.position))[0];
    const boss=livingBoss||nearestBird?.boss;
    document.body.classList.toggle('in-boss',!!boss);document.body.dataset.boss=livingBoss?.id||'';show('boss-status',!!boss);
    if(boss){const hud=boss.hud;$('boss-name').textContent=boss.meta.name;$('boss-area').textContent=boss.meta.area;$('boss-health').style.width=`${boss.hp/boss.maxHp*100}%`;$('boss-health-number').textContent=`${boss.hp} / ${boss.maxHp}`;
      $('boss-health-track').setAttribute('aria-label',`${boss.meta.name}生命`);$('boss-health-track').setAttribute('aria-valuenow',boss.hp);$('boss-health-track').setAttribute('aria-valuemax',boss.maxHp);
      $('boss-state').textContent=hud.label;$('boss-window').textContent=hud.detail;$('boss-status').classList.toggle('exposed',hud.exposed);
      const cards=hud.heads.map(h=>`<div class="head-card ${h.hp===0?'broken':h.vulnerable?'open':''}"><b>${h.name}</b><span>${h.hp>0?'◆'.repeat(h.hp)+'◇'.repeat(2-h.hp):'已碎'}</span><small>${h.state}</small></div>`).join('');if($('head-status').innerHTML!==cards)$('head-status').innerHTML=cards;
      const origin=livingBoss?encounter.origin:nearestBird.origin,point=toWorld(boss.aimPoint,origin),dx=point.x-camera.position.x,dz=point.z-camera.position.z,angle=Math.atan2(Math.sin(Math.atan2(-dx,-dz)-yaw),Math.cos(Math.atan2(-dx,-dz)-yaw));
      const vertical=Math.atan2(point.y-camera.position.y,Math.hypot(dx,dz))-pitch,fov=THREE.MathUtils.degToRad(camera.fov),horizontal=Math.abs(angle)>fov*Math.min(1,camera.aspect)*.42;
      show('boss-direction',horizontal||Math.abs(vertical)>fov*.4);$('boss-direction').textContent=horizontal?(angle>0?`← ${boss.meta.name}在左侧`:`${boss.meta.name}在右侧 →`):vertical>0?'↑ 抬高准星':'↓ 寻找金色弱点';
    }else show('boss-direction',false);
    show('jinwu-status',!!livingBoss&&suns.activeBirds.length>0);$('jinwu-status').textContent=`天际威胁 · ${suns.activeBirds.length} 只金乌`;
    $('arrow-toggle').textContent=`${ARROW_TYPES[arrowType].label} · Q 切换`;$('arrow-toggle').setAttribute('aria-label',`切换箭矢：${ARROW_TYPES[arrowType].label}`);$('arrow-toggle').classList.toggle('rope',arrowType==='rope');
    $('rope-cooldown').textContent=ropeCooldown>0?`系绳准备 ${ropeCooldown.toFixed(1)} 秒`:'右键选绳 · Shift 凝神';$('drop-guide').classList.toggle('rope',arrowType==='rope');
  }
  function updateExplorationHud(){
    const npc=nearbyNpc(camera.position);show('npc-prompt',!!npc&&landingElapsed>=1.65);if(npc)$('npc-prompt').querySelector('span').textContent=`与${npc.name}交谈`;
    let waypoint=campaign.waypoint,label=waypoint.name;
    if(isVillage(camera.position)&&!campaign.met.elder&&!campaign.ready){waypoint=NPCS[0];label='村长';}
    const dx=waypoint.x-camera.position.x,dz=waypoint.z-camera.position.z,angle=Math.atan2(Math.sin(Math.atan2(-dx,-dz)-yaw),Math.cos(Math.atan2(-dx,-dz)-yaw));
    $('waypoint-guide').textContent=`${Math.abs(angle)<.25?'↑':angle>0?'↖':'↗'} ${label} · ${Math.round(Math.hypot(dx,dz))} 步${autoRun?' · 持续前行中':''}`;
    camera.getWorldDirection(direction);ray.set(camera.position,direction);let labelText='';
    for(const target of candidates()){if(!ray.intersectsSphere(new THREE.Sphere(target.group.position,target.radius*1.3)))continue;labelText=target.source==='sun'?(isVillage(camera.position)?'野外满弓，唤下金乌':suns.suns.filter(s=>s.state==='sky').length===1?'最后一日 · 光仍在':'烈日 · 普通箭满弓化形'):target.boss.targetLabel(target);break;}
    $('target-label').textContent=labelText;
  }
  function checkFinale(){
    if(!campaign.ready)return;
    const index=suns.suns.find(s=>s.state==='sky')?.index;
    if(index===undefined)return;world.setFinalReady(index);
    if(!finalNotified){finalNotified=true;campaign.setWaypoint('village');toast('九日已落，三妖伏诛。最后的光，正在村庄等你。',7);updateMission();save();}
    if(!ending.start({bossesDefeated:campaign.slainCount,fallenSuns:campaign.fallen.length},camera.position))return;
    currentState=GameState.ENDING;clearInput();resetArrows();clearSubtitle();solarView.update([],time);world.leaveRegion();encounter=null;
    finalCameraFrom=camera.position.clone();finalYawFrom=yaw;finalPitchFrom=pitch;world.startFinale(index);ending.setVoiceDurations(sound.voiceDurations());
    for(const id of ['danger','boss-status','boss-direction','jinwu-status','npc-prompt','target-label','input-hint'])show(id,false);
    updateMission();
  }
  function updateEnding(dt){
    ending.setVoiceDurations(sound.voiceDurations());
    for(const event of ending.tick(dt,{holding:interactionKeys.size>0})){
      if(event.type==='line'){if(event.key==='epilogue'){clearSubtitle();$('epilogue').querySelector('p').textContent=SCRIPT.epilogue.text;show('epilogue');sound.playNarration('epilogue');}else sayLine(event.key);}
      if(event.type==='drop-bow'){world.dropBow();sound.footstep();}
      if(event.type==='phase'&&event.phase==='aim'){sound.land();world.dustBurst(new THREE.Vector3(0,.4,-3),55,2.6);}
      if(event.type==='phase'&&event.phase==='renewal'){sound.win();clearSubtitle();$('objective').textContent='留下它，留下光。';$('objective-copy').textContent='草木重新生长，人间不必再多一箭。';}
      if(event.type==='complete'){finishEnding();return;}
    }
    const p=ending.phaseProgress;
    if(ending.phase==='descent')camera.position.lerpVectors(finalCameraFrom,new THREE.Vector3(0,2.3,5.5),THREE.MathUtils.smoothstep(p,0,1));
    world.updateFinale({phase:ending.phase,progress:p,elapsed:ending.elapsed,renewal:ending.renewal});
    const target=world.finaleTarget,dx=target.x-camera.position.x,dz=target.z-camera.position.z;
    let targetPitch=Math.atan2(target.y-camera.position.y,Math.hypot(dx,dz)),targetYaw=Math.atan2(-dx,-dz);
    if(ending.phase==='lower')targetPitch=THREE.MathUtils.lerp(targetPitch,-1.02,THREE.MathUtils.smoothstep(p,0,1));
    if(['renewal','black','epilogue'].includes(ending.phase))targetPitch=THREE.MathUtils.lerp(-1.02,.35,Math.min(1,ending.elapsed/2.4));
    if(ending.phase==='descent'){yaw=THREE.MathUtils.lerp(finalYawFrom,targetYaw,Math.min(1,p*3));pitch=THREE.MathUtils.lerp(finalPitchFrom,targetPitch,Math.min(1,p*3));}else{yaw=targetYaw;pitch=THREE.MathUtils.damp(pitch,targetPitch,7,dt);}
    camera.rotation.set(pitch,yaw,0);camera.fov=THREE.MathUtils.damp(camera.fov,ending.phase==='aim'?65:BASE_FOV,4,dt);camera.updateProjectionMatrix();
    show('story-interaction',ending.phase==='aim');show('claim-progress',false);$('story-prompt').textContent='按住左键，射出最后一箭';$('story-prompt-detail').textContent='也可按住 F';
    $('fade-overlay').style.backgroundColor='#000';$('fade-overlay').style.opacity=ending.blackOpacity;
    show('crosshair',['aim','houyi','jinwu'].includes(ending.phase));
  }
  function finishEnding(){
    campaign.completed=true;save();screen='complete';clearInput();show('hud',false);show('epilogue',false);show('menu-button',false);show('victory');releaseCapture();
    $('fade-overlay').style.backgroundColor='#000';$('fade-overlay').style.opacity=1;$('ending-copy').textContent=SCRIPT.epilogue.text;
    $('result-shots').textContent=campaign.stats.shots;$('result-accuracy').textContent=`${Math.round(campaign.stats.hits/Math.max(1,campaign.stats.shots)*100)}%`;$('result-time').textContent=`${Math.floor(campaign.stats.elapsed/60)}:${String(Math.floor(campaign.stats.elapsed%60)).padStart(2,'0')}`;sound.quiet(true);
  }
  function toggleSound(){const muted=sound.toggle();$('sound').querySelector('span').textContent=muted?'关':'开';$('sound').setAttribute('aria-label',muted?'开启声音':'关闭声音');}
  $('start').addEventListener('click',()=>startJourney(false));$('continue').addEventListener('click',()=>startJourney(true));$('resume').addEventListener('click',resume);$('restart').addEventListener('click',respawn);$('menu-button').addEventListener('click',()=>pause());$('back').addEventListener('click',menu);$('end-back').addEventListener('click',menu);
  $('close-map').addEventListener('click',()=>closePanel('map-panel'));$('close-dialog').addEventListener('click',()=>closePanel('dialog'));
  for(const button of $('map-destinations').children)button.addEventListener('click',()=>{campaign.setWaypoint(button.dataset.waypoint);updateMap();save();});
  $('arrow-toggle').addEventListener('click',()=>selectArrow(arrowType==='rope'?'normal':'rope'));$('sound').addEventListener('click',toggleSound);
  $('assist').addEventListener('change',e=>assistance=e.target.checked);$('effects').addEventListener('change',e=>world.effectEnabled=e.target.checked);
  $('fullscreen').addEventListener('click',async()=>{try{if(document.fullscreenElement)await document.exitFullscreen();else await document.documentElement.requestFullscreen();}catch{toast('可展开预览，或在桌面浏览器中打开游戏。');}});
  canvas.addEventListener('contextmenu',e=>e.preventDefault());
  canvas.addEventListener('pointerdown',e=>{
    if(screen!=='playing'||currentState===GameState.FALLING)return;
    if(currentState===GameState.ENDING){if(e.button===0)interactionKeys.add('mouse');return;}
    if(currentState===GameState.HEAVEN&&prologue.beat==='claim'&&e.button===0){interactionKeys.add('mouse');return;}
    if(e.button===2){selectArrow('rope');return;}
    if(inputMode==='drag'&&e.button===0){dragging=true;dragX=e.clientX;dragY=e.clientY;canvas.setPointerCapture(e.pointerId);return;}
    if(e.button===0){if(tapDraw&&draw)shoot();else beginDraw();}
  });
  document.addEventListener('pointerup',e=>{if(e.button===0){interactionKeys.delete('mouse');dragging=false;if(inputMode==='locked'&&!tapDraw)shoot();}});
  canvas.addEventListener('pointercancel',()=>{interactionKeys.delete('mouse');dragging=false;cancelDraw();});
  document.addEventListener('pointermove',e=>{
    if(screen!=='playing'||[GameState.FALLING,GameState.ENDING].includes(currentState))return;
    let dx=0,dy=0;if(document.pointerLockElement===canvas){dx=e.movementX;dy=e.movementY;}else if(inputMode==='drag'&&dragging){dx=e.clientX-dragX;dy=e.clientY-dragY;dragX=e.clientX;dragY=e.clientY;}else return;
    const sensitivity=focused?.0012:.0021;yaw-=dx*sensitivity;pitch=clamp(pitch-dy*sensitivity,-1.25,1.48);
  });
  document.addEventListener('pointerlockchange',()=>{if(document.pointerLockElement!==canvas&&screen==='playing'&&inputMode==='locked')pause();});
  document.addEventListener('pointerlockerror',useDrag);
  document.addEventListener('keydown',e=>{
    if(['Space','ArrowUp','ArrowDown','ArrowLeft','ArrowRight','KeyF','KeyQ','KeyE','KeyM','KeyR'].includes(e.code)&&screen!=='menu')e.preventDefault();
    if(e.code==='Escape'){if(screen==='map')closePanel('map-panel');else if(screen==='dialog')closePanel('dialog');else if(screen==='playing')pause();else if(screen==='paused')resume();return;}
    if(e.repeat)return;
    if(e.code==='KeyN'){toggleSound();return;}if(e.code==='KeyM'){toggleMap();return;}if(e.code==='KeyE'){interact();return;}
    if(screen!=='playing')return;
    if(currentState===GameState.ENDING){if(e.code==='KeyF')interactionKeys.add('KeyF');return;}
    keys.add(e.code);if(['KeyW','KeyA','KeyS','KeyD','ArrowUp','ArrowDown'].includes(e.code))autoRun=false;
    if(e.code==='KeyR'&&(exploration()||(currentState===GameState.HEAVEN&&prologue.movable))){autoRun=!autoRun;toast(autoRun?'持续前行 · R 或 WASD 停止':'已停止前行',1.5);}
    if(e.code==='KeyQ')selectArrow(arrowType==='rope'?'normal':'rope');if(e.code==='ShiftLeft'||e.code==='ShiftRight')focused=exploration();
    if(e.code==='Space')dash();if(e.code==='KeyH')pause('help');
    if(e.code==='KeyF'){if(currentState===GameState.HEAVEN){if(prologue.beat==='claim')interactionKeys.add('KeyF');}else if(tapDraw&&draw)shoot();else beginDraw();}
  });
  document.addEventListener('keyup',e=>{keys.delete(e.code);if(e.code==='ShiftLeft'||e.code==='ShiftRight')focused=false;if(e.code==='KeyF'){interactionKeys.delete('KeyF');if(!tapDraw)shoot();}});
  window.addEventListener('blur',()=>{if(screen==='playing')pause();});document.addEventListener('visibilitychange',()=>{if(document.hidden&&screen==='playing')pause();});
  window.addEventListener('pagehide',save);window.addEventListener('resize',()=>world.resize());
  const status=document.createElement('output');status.id='game-status';status.hidden=true;document.body.append(status);let statusClock=0,hudClock=0,lastSafe=true;
  function diagnosticBoss(boss,view,origin){return {...boss.diagnostics(),origin,targets:(view?.targets||[]).map(t=>({kind:t.kind,headIndex:t.headIndex,active:t.active!==false,assist:boss.canAssist(t),radius:t.radius,position:t.group.position.toArray()}))};}
  function animate(now){
    requestAnimationFrame(animate);const rawDt=Math.max(0,(now-frameTime)/1000),dt=Math.min(rawDt,.05);frameTime=now;const playing=screen==='playing',moving=playing||screen==='menu';if(moving)time+=dt;
    if(playing){frameMetrics.frames++;frameMetrics.seconds+=rawDt;frameMetrics.maxMs=Math.max(frameMetrics.maxMs,rawDt*1000);if(rawDt>.05)frameMetrics.over50ms++;}
    if(toastTime>0){toastTime-=dt;if(toastTime<=0)$('toast').classList.remove('visible');}
    if(playing){
      campaign.stats.elapsed+=dt;cooldown=Math.max(0,cooldown-dt);ropeCooldown=Math.max(0,ropeCooldown-dt);recoil=Math.max(0,recoil-dt*3.5);
      if(currentState===GameState.HEAVEN)updateHeavenGameplay(dt);
      else if(currentState===GameState.FALLING)updateFalling(dt);
      else if(currentState===GameState.ENDING)updateEnding(dt);
      else{
        fade.update(dt);
        if(landingElapsed<1.65){landingElapsed+=dt;const progress=THREE.MathUtils.smoothstep(landingElapsed/1.45,0,1);camera.position.y=.95+1.35*progress;
          if(landingElapsed>.18&&!landingImpact){landingImpact=true;shake=reducedMotion?0:.48;sound.land();world.dustBurst(new THREE.Vector3(0,.45,5),70,3.8);}
          if(landingElapsed>.35&&!landingSpoken){landingSpoken=true;sayLine('hubLanding');}
        }else updateMovement(dt);
        if(draw){drawTime+=dt;if(charge()>=1&&!chargeReady){chargeReady=true;sound.ready();}}
        const strain=drawTime>2.6?Math.min((drawTime-2.6)*.0008,.006):0;
        camera.rotation.set(pitch+(reducedMotion?0:Math.sin(time*24)*strain+Math.sin(time*53)*shake*.12),yaw+(reducedMotion?0:Math.cos(time*49)*shake*.09),reducedMotion?0:Math.sin(time*39)*shake*.025);
        camera.fov=THREE.MathUtils.damp(camera.fov,focused?49:BASE_FOV-charge()*7,6,dt);camera.updateProjectionMatrix();
        updateRegion();updateCombat(dt);
        accumulator+=dt;while(accumulator>=FIXED_STEP){stepArrows(FIXED_STEP);accumulator-=FIXED_STEP;}
        for(const a of arrows){if(a.active){a.object.position.copy(a.position);a.object.quaternion.setFromUnitVectors(new THREE.Vector3(0,0,-1),temp.copy(a.velocity).normalize());}}
        const safe=isVillage(camera.position);if(safe){campaign.health=Math.min(campaign.maxHealth,campaign.health+dt*8);}
        if(safe!==lastSafe){lastSafe=safe;updateMission();toast(safe?'回到有穷村 · 气息渐复，烈日的攻势止于村外':'步入荒野 · 抬头看日，留意脚下预警',3);}
        hudClock+=dt;if(hudClock>.16){hudClock=0;updateStats();updateCombatHud();updateExplorationHud();}
        checkFinale();saveClock+=dt;if(saveClock>5){saveClock=0;save();}
        $('charge-fill').style.width=`${charge()*100}%`;$('crosshair').classList.toggle('ready',charge()>=.98);$('crosshair').querySelector('i').style.transform=`scale(${1-charge()*.44})`;
        $('bow-label').textContent=chargeReady?'满弓 · 松弦放箭':`彤弓 · ${ARROW_TYPES[arrowType].label}`;
      }
      if(narrativeTime>0){narrativeTime-=dt;if(narrativeTime<=0)clearSubtitle();}
    }else if(screen==='menu'){menuCameraTime+=dt;camera.position.set(10+Math.sin(menuCameraTime*.07)*3,6.8,23);camera.lookAt(-3,6,-24);world.syncSuns(suns,time);}
    if(moving){shake=Math.max(0,shake-dt*.65);flash=Math.max(0,flash-dt*.6);damageFlash=Math.max(0,damageFlash-dt*1.1);hitMarker=Math.max(0,hitMarker-dt*4);}
    $('hit-flash').style.opacity=flash;$('damage-flash').style.opacity=damageFlash;$('hit-marker').style.opacity=hitMarker;
    world.update(moving?dt:0,time,{cool:campaign.fallen.length/9,cold:campaign.ready?1:0,renewal:ending.renewal,charge:currentState===GameState.ENDING?ending.cinematicDraw:charge(),drawTime,speed:velocity.length(),playing:screen!=='menu'&&screen!=='complete',recoil,celestial:{beat:prologue.beat,claim:prologue.claimProgress,equipProgress:prologue.elapsed/EQUIP_SECONDS,hasBow:prologue.hasBow}});
    world.render();statusClock+=dt;
    if(statusClock>.25){statusClock=0;status.textContent=JSON.stringify({elapsed:+campaign.stats.elapsed.toFixed(2),performance:{...frameMetrics,frameMs:+(rawDt*1000).toFixed(1)},screen,state:currentState,beat:prologue.beat,hasBow:exploration()||prologue.hasBow,claim:Math.round(prologue.claimProgress*100),fade:fade.phase,heavenLoaded:!!world.heaven,shots:campaign.stats.shots,hits:campaign.stats.hits,fallen:campaign.fallen,slain:campaign.slainCount,reported:campaign.reportedCount,quests:campaign.quests,health:campaign.health,maxHealth:campaign.maxHealth,charge:Math.round(charge()*100),input:inputMode,position:[+camera.position.x.toFixed(2),+camera.position.z.toFixed(2)],cameraY:+camera.position.y.toFixed(2),yaw:+yaw.toFixed(3),pitch:+pitch.toFixed(3),fov:camera.fov,arrowType,ropeCooldown,practice:peaceful,autoRun,safe:isVillage(camera.position),nearbyNpc:nearbyNpc(camera.position)?.id||null,waypoint:campaign.waypointId,region:encounter?.region.id||null,boss:encounter?diagnosticBoss(encounter.boss,world.bossView,encounter.origin):null,suns:suns.suns.map(s=>({index:s.index,state:s.state,position:world.suns[s.index].group.position.toArray(),radius:world.suns[s.index].radius})),birds:suns.activeBirds.map(s=>({index:s.index,...diagnosticBoss(s.boss,world.jinwuViews.get(s.index),s.origin)})),warnings:suns.warnings,ending:{ready:campaign.ready,phase:ending.phase,draw:ending.cinematicDraw,shotsAllowed:fireAllowed(),bowDropped:ending.bowDropped,renewal:ending.renewal,completed:campaign.completed},saveAvailable:!saveUnavailable});}
  }
  refreshContinue();show('crosshair');world.targetGroup.visible=false;requestAnimationFrame(animate);
}
