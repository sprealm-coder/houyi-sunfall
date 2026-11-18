import * as THREE from 'three';
import {buildDafeng,updateDafeng} from './boss-view.js';
import {WARNING_PALETTES} from './warnings.js';

export function buildJinwuView(){
  const view=buildDafeng(WARNING_PALETTES.jinwu);view.root.name='three-legged-jinwu';
  const materials=new Set();view.actor.traverse(object=>{if(object.isMesh)materials.add(object.material);});
  for(const material of materials){
    if(material.isMeshStandardMaterial){const light=material.color.getHSL({}).l;material.color.set(light<.18?'#56321e':light<.4?'#b27328':'#e6be59');material.emissive.set('#b83b0c');material.emissiveIntensity=.12;material.metalness=.52;}
  }
  view.weak.material.color.set('#fff0af');view.ring.material.color.set('#ffcd66');view.guard.material.color.set('#ffb952');
  const legMaterial=new THREE.MeshStandardMaterial({color:'#b18a35',flatShading:true,metalness:.6,roughness:.55});
  for(const [index,x] of [-.55,0,.55].entries()){
    const leg=new THREE.Group();leg.position.set(x,-.72,index===1?.2:-.3);view.actor.add(leg);
    const shin=new THREE.Mesh(new THREE.CylinderGeometry(.07,.1,.7,5),legMaterial);shin.position.y=-.3;shin.rotation.x=.22;leg.add(shin);
    for(const side of [-1,1]){const claw=new THREE.Mesh(new THREE.ConeGeometry(.055,.52,4),legMaterial);claw.position.set(side*.1,-.67,.18);claw.rotation.x=Math.PI/2;claw.rotation.z=side*.3;leg.add(claw);}
  }
  const light=new THREE.PointLight('#ffc45f',2,11,2);light.position.set(0,1,1);view.actor.add(light);view.fireLight=light;
  return view;
}

export function updateJinwuView(view,boss,time){
  updateDafeng(view,boss,time);view.weak.material.color.set(boss.vulnerable?'#fff0ae':'#e7ba62');view.fireLight.intensity=boss.phase==='defeated'?0:2+Math.sin(time*3)*.35;
}

export function disposeJinwuView(view){
  view.root.removeFromParent();const geometry=new Set(),materials=new Set();view.root.traverse(o=>{if(o.geometry)geometry.add(o.geometry);if(o.material)materials.add(o.material);});for(const item of geometry)item.dispose();for(const item of materials)item.dispose();
}
