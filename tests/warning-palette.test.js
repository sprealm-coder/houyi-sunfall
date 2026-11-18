import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {WarningLayer,WARNING_PALETTES} from '../src/warnings.js';
import {buildBossView} from '../src/boss-view.js';
import {buildJinwuView} from '../src/jinwu-view.js';

const dive={id:'dive',type:'circle',state:'telegraph',origin:{x:0,z:0},radius:4.2,label:'俯冲 · 离开红圈'};
const expected=color=>new THREE.Color(color).getHexString();

// Late in a run a dive, a charge and a sun can all telegraph together. The colour
// is the only thing that says which threat a given circle belongs to.
test('all three threat sources telegraph in distinguishable colours',()=>{
  const fills=[],lines=[];
  for(const palette of Object.values(WARNING_PALETTES)){
    const layer=new WarningLayer(new THREE.Group(),palette);layer.update([dive],0);
    const entry=layer.pool.get('dive');
    fills.push(entry.fill.material.color.getHexString());lines.push(entry.line.material.color.getHexString());
  }
  assert.equal(new Set(fills).size,Object.keys(WARNING_PALETTES).length);
  assert.equal(new Set(lines).size,Object.keys(WARNING_PALETTES).length);
});

test('the sky bird does not borrow the regional beast palette',()=>{
  const dafeng=buildBossView('dafeng'),jinwu=buildJinwuView();
  for(const view of [dafeng,jinwu])view.warningLayer.update([dive],0);
  const sky=jinwu.warningLayer.pool.get('dive').fill.material.color.getHexString();
  const ground=dafeng.warningLayer.pool.get('dive').fill.material.color.getHexString();
  assert.equal(sky,expected(WARNING_PALETTES.jinwu.fill));
  assert.equal(ground,expected(WARNING_PALETTES.boss.fill));
  assert.notEqual(sky,ground);
});
