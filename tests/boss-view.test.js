import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {buildZaochi,updateZaochi} from '../src/boss-view.js';
import {ZaochiEncounter,BOSS} from '../src/boss.js';
import {segmentSphere,integrateArrow,arrowSpeed,FIXED_STEP,GRAVITY} from '../src/rules.js';

test('the visible weak point is reachable before armor along a frontal arrow trajectory',()=>{
  const view=buildZaochi(),boss=new ZaochiEncounter();boss.phase='recover';
  for(const facing of [0,.6,Math.PI,-1.3]){
    boss.facing=facing;updateZaochi(view,boss,1);
    const weak=view.targets[0].group.position;
    const start=new THREE.Vector3(boss.position.x+Math.sin(facing)*18,2.3,boss.position.z+Math.cos(facing)*18);
    const end=weak.clone().add(weak.clone().sub(start).normalize().multiplyScalar(3));
    const intersections=view.targets.map(t=>({kind:t.kind,at:segmentSphere(start,end,t.group.position,t.radius+.1)})).filter(t=>t.at!==null).sort((a,b)=>a.at-b.at);
    assert.equal(intersections[0]?.kind,'weak');
    assert.equal(view.weak.visible,true);assert.equal(view.guard.visible,false);
  }
});

test('six actual gravity-driven projectiles can clear the encounter across its natural windows',()=>{
  const view=buildZaochi(),boss=new ZaochiEncounter(),player=new THREE.Vector3(10,2.3,8);
  let nextShot=0,hits=0,misses=0,damage=0;
  const arrows=[];
  for(let time=0;time<90&&boss.phase!=='defeated';time+=FIXED_STEP){
    const events=boss.update(FIXED_STEP,player,{invulnerable:true});damage+=events.filter(e=>e==='damage').length;updateZaochi(view,boss,time);
    if(boss.vulnerable&&time>=nextShot&&boss.recoveryRemaining>1.2){
      const position=player.clone(),target=view.targets[0].group.position.clone(),direction=target.sub(position);
      const flight=direction.length()/arrowSpeed(1);direction.y+=.5*GRAVITY*flight*flight;
      arrows.push({position,velocity:direction.normalize().multiplyScalar(arrowSpeed(1))});nextShot=time+1.65;
    }
    for(let i=arrows.length-1;i>=0;i--){
      const arrow=arrows[i],previous=arrow.position.clone();integrateArrow(arrow.position,arrow.velocity,FIXED_STEP);
      const target=view.targets.map(t=>({t,at:segmentSphere(previous,arrow.position,t.group.position,t.radius+.1)})).filter(t=>t.at!==null).sort((a,b)=>a.at-b.at)[0];
      if(target){const result=boss.strike(1,target.t.kind);if(result==='hit'||result==='defeated')hits++;else misses++;arrows.splice(i,1);}
    }
  }
  assert.equal(hits,BOSS.health);assert.equal(misses,0);assert.equal(damage,0);assert.equal(boss.phase,'defeated');assert.ok(boss.cycles>=2);
});
