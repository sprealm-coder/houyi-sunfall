import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {World} from '../src/world.js';
import {buildOverworld,constrainOverworldPosition} from '../src/overworld.js';
import {REGIONS,Campaign,regionOrigin,toLocal,toWorld,canFire} from '../src/campaign.js';
import {GlobalSunManager} from '../src/global-suns.js';
import {Ending} from '../src/ending.js';
import {buildBossView,updateBossView} from '../src/boss-view.js';
import {buildJinwuView,updateJinwuView} from '../src/jinwu-view.js';
import {createBoss} from '../src/bosses.js';
import {segmentSphere,integrateArrow,arrowSpeed,FIXED_STEP,GRAVITY} from '../src/rules.js';

// Exercise the actual scene adapters without requiring a GPU or a browser context.
function sceneFixture(){
  const world=Object.create(World.prototype);
  Object.assign(world,{scene:new THREE.Scene(),camera:new THREE.PerspectiveCamera(75,1,.05,1000),hemi:new THREE.HemisphereLight(),sunLight:new THREE.DirectionalLight(),rim:new THREE.DirectionalLight(),cool:0,location:'earth',theme:'earth',bossViews:new Map(),jinwuViews:new Map(),finalReady:null,finalStarted:false,finalBowStart:null,impactParticles:[]});
  world.scene.fog=new THREE.FogExp2('#9d6643',.0046);world.earthFog=world.scene.fog;world.scene.add(world.camera);world.camera.position.set(0,2.3,5.5);
  world.buildEarthScene();world.buildBow();world.heat={uniforms:{heat:{value:1},time:{value:0}}};return world;
}
test('all three village exits are walkable and regional geography matches campaign coordinates',()=>{
  const view=buildOverworld();
  for(const r of REGIONS){
    assert.equal(view.regions[r.id].position.x,r.x);assert.equal(view.regions[r.id].position.z,r.z);
    for(let t=0;t<=1;t+=.005){const p={x:r.x*t,z:r.z*t},before={...p};constrainOverworldPosition(p,view.collisions);assert.ok(Math.hypot(p.x-before.x,p.z-before.z)<.001,`${r.id} road obstructed near ${JSON.stringify(before)}`);}
  }
  for(const house of view.collisions){const p={x:house.x,z:house.z};constrainOverworldPosition(p,view.collisions);assert.ok(Math.hypot(p.x-house.x,p.z-house.z)>=house.radius+.44);}
  const edge={x:300,z:300};constrainOverworldPosition(edge);assert.ok(Math.hypot(edge.x,edge.z)<=185.001);
});
test('boss targets and warning meshes remain aligned after translation to all three regions',()=>{
  for(const region of REGIONS){
    const boss=createBoss(region.id),view=buildBossView(region.id),origin=regionOrigin(region),scene=new THREE.Scene();scene.add(view.root);view.root.position.set(origin.x,0,origin.z);
    const player={x:region.x+9,y:2.3,z:region.z+10};
    for(let t=0;t<13;t+=1/60){boss.tick(1/60,toLocal(player,origin),{invulnerable:true});view.root.updateMatrixWorld(true);updateBossView(view,boss,t,toLocal(player,origin));}
    for(const target of view.targets){const worldPoint=target.anchor.getWorldPosition(new THREE.Vector3());assert.ok(worldPoint.distanceTo(target.group.position)<1e-6);assert.ok(Math.hypot(worldPoint.x-region.x,worldPoint.z-region.z)<40);}
    for(const warning of boss.warnings){const rendered=view.warningLayer.pool.get(warning.id).root.getWorldPosition(new THREE.Vector3());assert.equal(rendered.x,warning.origin.x+origin.x);assert.equal(rendered.z,warning.origin.z+origin.z);}
  }
});
test('real Jinwu models can be defeated by gravity arrows while a regional boss and global sun keep attacking',()=>{
  const player=new THREE.Vector3(-89,2.3,-70),manager=new GlobalSunManager({random:()=>0}),boss=createBoss('zaochi'),origin=regionOrigin(REGIONS[0]);
  manager.awaken(9,1,player);const session=manager.activeBirds[0],view=buildJinwuView(),scene=new THREE.Scene();scene.add(view.root);view.root.visible=true;
  let nextShot=0,hits=0,solarWarnings=0,bossWarnings=0;const arrows=[];
  for(let time=0;time<60&&manager.fallenCount===0;time+=FIXED_STEP){
    const events=manager.tick(FIXED_STEP,player,{invulnerable:true});solarWarnings+=events.filter(e=>e.type==='warning'&&e.source==='solar').length;
    bossWarnings+=boss.tick(FIXED_STEP,toLocal(player,origin),{invulnerable:true}).filter(e=>e.type==='warning').length;
    view.root.position.set(session.origin.x,0,session.origin.z);view.root.updateMatrixWorld(true);updateJinwuView(view,session.boss,time);
    if(time>10&&time>=nextShot&&session.boss.phase!=='descending'){
      const position=player.clone(),aim=view.targets[0].group.position.clone(),flight=position.distanceTo(aim)/arrowSpeed(1);
      aim.x+=session.boss.velocity.x*flight;aim.z+=session.boss.velocity.z*flight;aim.y+=session.boss.velocity.y*flight+.5*GRAVITY*flight*flight;
      arrows.push({position,velocity:aim.sub(position).normalize().multiplyScalar(arrowSpeed(1)),age:0});nextShot=time+1.6;
    }
    for(let i=arrows.length-1;i>=0;i--){const arrow=arrows[i],before=arrow.position.clone();integrateArrow(arrow.position,arrow.velocity,FIXED_STEP);arrow.age+=FIXED_STEP;
      const hit=view.targets.filter(t=>t.active).map(t=>({t,at:segmentSphere(before,arrow.position,t.group.position,t.radius+.1)})).filter(x=>x.at!==null).sort((a,b)=>a.at-b.at)[0];
      if(hit){const result=manager.strikeBird(9,1,hit.t,'normal',player);if(['hit','defeated'].includes(result))hits++;arrows.splice(i,1);}else if(arrow.age>5)arrows.splice(i,1);
    }
  }
  assert.equal(manager.fallenCount,1);assert.equal(hits,3);assert.ok(solarWarnings>0);assert.ok(bossWarnings>0);assert.equal(boss.hp,6);
});
test('village, water and wind views all keep the same ten visible sky suns',()=>{
  const world=sceneFixture(),manager=new GlobalSunManager();world.syncSuns(manager,0);
  for(const r of REGIONS){world.enterBoss(createBoss(r.id),regionOrigin(r));world.update(.1,1);world.syncSuns(manager,1);assert.equal(world.suns.filter(s=>s.group.visible).length,10);assert.ok(world.suns.every(s=>s.core.material.fog===false));}
  manager.awaken(0,1,{x:50,z:50});world.syncSuns(manager,2);world.syncJinwu(manager,.1,2);assert.equal(world.suns.filter(s=>s.group.visible).length,9);assert.equal(world.jinwuViews.size,1);
  manager.tick(.1,{x:0,z:0});world.syncSuns(manager,3);world.syncJinwu(manager,.1,3);assert.equal(world.suns.filter(s=>s.group.visible).length,10);assert.equal(world.jinwuViews.size,0);
});
test('mercy cinematic drops the real bow, regrows trees, returns a sun and resets cleanly',()=>{
  const world=sceneFixture(),campaign=new Campaign(),ending=new Ending();REGIONS.forEach(r=>campaign.slay(r.id));for(let i=0;i<9;i++)campaign.recordSun(i);
  const manager=new GlobalSunManager({fallen:campaign.fallen});world.syncSuns(manager);assert.equal(ending.start({bossesDefeated:campaign.slainCount,fallenSuns:campaign.fallen.length},world.camera.position),true);world.startFinale(9);
  let dropCount=0;
  for(let time=0;!ending.finished&&time<100;time+=.05){
    for(const e of ending.tick(.05,{holding:true})){if(e.type==='drop-bow'){dropCount++;world.dropBow();}}
    world.updateFinale({phase:ending.phase,progress:ending.phaseProgress,elapsed:ending.elapsed,renewal:ending.renewal});world.update(.05,time,{playing:true,cool:1,cold:1,renewal:ending.renewal,charge:ending.cinematicDraw});
    assert.equal(canFire({screen:'playing',state:'ending',endingActive:ending.active,health:100}),false);
    if(ending.bowDropped){assert.equal(world.bow.parent,world.scene);assert.ok(world.bow.position.z>2);assert.ok(world.bowHands.every(h=>!h.visible));}
  }
  assert.equal(ending.finished,true);assert.equal(dropCount,1);assert.equal(world.suns.filter(s=>s.group.visible).length,1);assert.ok(world.overworld.foliage.every(f=>f.visible&&f.scale.x===1));assert.ok(Math.abs(world.bow.position.y-.52)<.01);
  world.reset();assert.equal(world.bow.parent,world.camera);assert.ok(world.bowHands.every(h=>h.visible));assert.equal(world.finalBird.root.visible,false);assert.equal(world.finalReady,null);assert.ok(world.overworld.foliage.every(f=>!f.visible));assert.equal(world.suns.filter(s=>s.group.visible).length,10);
});
