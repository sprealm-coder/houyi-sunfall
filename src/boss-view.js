import * as THREE from 'three';
import {WarningLayer,WARNING_PALETTES} from './warnings.js';

const material=(color,extra={})=>new THREE.MeshStandardMaterial({color,flatShading:true,roughness:.85,...extra});
function box(parent,size,color,position){const m=new THREE.Mesh(new THREE.BoxGeometry(...size),color);m.position.set(...position);m.castShadow=true;parent.add(m);return m;}

export function buildZaochi(){
  const root=new THREE.Group();root.name='chouhua-encounter';root.visible=false;
  const actor=new THREE.Group();root.add(actor);
  const body=new THREE.Group();actor.add(body);
  const skin=material('#626956'),armor=material('#323e39',{metalness:.38}),bronze=material('#a67d42',{metalness:.6}),bone=material('#dbcaa0'),red=material('#70382d');
  const torso=box(body,[3.2,2.9,1.9],skin,[0,3.6,0]);torso.rotation.z=.025;
  box(body,[3.5,.65,2.08],armor,[0,2.35,0]);
  box(body,[3.65,.5,1.95],bronze,[0,4.95,0]);
  box(body,[2.1,1.72,1.8],skin,[0,5.8,.08]);
  box(body,[2.4,.36,1.9],armor,[0,6.65,.05]);
  box(body,[1.7,.54,.3],red,[0,5.25,1.05]);
  const legs=[],arms=[];
  for(const side of [-1,1]){
    const leg=new THREE.Group();leg.position.set(side*.92,2.1,0);body.add(leg);box(leg,[1.05,1.8,1.2],skin,[0,-.85,0]);box(leg,[1.2,.45,1.85],armor,[0,-1.75,.25]);legs.push(leg);
    const arm=new THREE.Group();arm.position.set(side*2.05,4.65,0);body.add(arm);box(arm,[1.1,2.45,1.05],skin,[0,-.95,0]);box(arm,[1.5,.95,1.7],armor,[0,.1,0]);box(arm,[1.15,.6,1.15],bronze,[0,-1.65,0]);arms.push(arm);
    const tusk=new THREE.Mesh(new THREE.ConeGeometry(.29,1.65,5),bone);tusk.position.set(side*.62,5.1,1.32);tusk.rotation.x=-.28;tusk.rotation.z=-side*.2;body.add(tusk);
    box(body,[.48,.14,.09],new THREE.MeshBasicMaterial({color:'#efaa63',toneMapped:false}),[side*.57,5.94,1.01]);
  }
  const spear=new THREE.Group();spear.position.set(0,-1.2,.25);arms[1].add(spear);
  box(spear,[.16,6.4,.16],bronze,[0,1.8,0]);
  const spearHead=new THREE.Mesh(new THREE.ConeGeometry(.52,1.7,4),bone);spearHead.position.y=5.6;spear.add(spearHead);
  const weakAnchor=new THREE.Group();weakAnchor.position.set(0,6.26,1.17);body.add(weakAnchor);
  const weak=new THREE.Mesh(new THREE.IcosahedronGeometry(.62,1),new THREE.MeshBasicMaterial({color:'#ffe9a8',toneMapped:false}));weakAnchor.add(weak);
  const ring=new THREE.Mesh(new THREE.TorusGeometry(.88,.055,6,36),new THREE.MeshBasicMaterial({color:'#f6c66d',toneMapped:false,transparent:true,opacity:.75}));weakAnchor.add(ring);
  const guard=new THREE.Mesh(new THREE.SphereGeometry(.77,12,8),material('#394f53',{metalness:.8,roughness:.3}));weakAnchor.add(guard);
  const weakLight=new THREE.PointLight('#ffd780',0,11,2);weakAnchor.add(weakLight);
  const torsoAnchor=new THREE.Group();torsoAnchor.position.set(0,3.4,0);body.add(torsoAnchor);
  const headAnchor=new THREE.Group();headAnchor.position.set(0,5.85,0);body.add(headAnchor);
  const warningLayer=new WarningLayer(root);
  const targets=[{kind:'weak',anchor:weakAnchor,radius:.78},{kind:'body',anchor:torsoAnchor,radius:2.15},{kind:'head',anchor:headAnchor,radius:1.12}].map(t=>({...t,group:{position:new THREE.Vector3()}}));
  const stakes=new THREE.Group();root.add(stakes);
  for(let i=0;i<16;i++){const a=i/16*Math.PI*2;const p=box(stakes,[.18,2.8,.18],bronze,[Math.cos(a)*24,1.5,Math.sin(a)*24-3]);p.rotation.z=Math.sin(i)*.12;box(p,[.9,.9,.06],red,[.35,.7,0]);}
  return {root,actor,body,legs,arms,spear,weak,ring,guard,weakLight,warningLayer,targets,dustTime:0};
}

export function updateZaochi(view,boss,time){
  view.actor.position.set(boss.position.x,.4,boss.position.z);view.actor.rotation.y=boss.facing;
  const running=boss.phase==='charge'||boss.phase==='retreat',open=boss.vulnerable;
  view.body.rotation.x=boss.phase==='windup'?.13:boss.phase==='charge'?.22:open?.16:0;
  view.body.rotation.z=boss.phase==='defeated'?-Math.min(1,boss.defeatTime/1.4)*1.42:0;
  view.body.position.y=boss.phase==='defeated'?-Math.min(1,boss.defeatTime/1.4)*.1:running?Math.abs(Math.sin(time*14))*.14:Math.sin(time*2)*.035;
  view.legs.forEach((leg,i)=>leg.rotation.x=running?Math.sin(time*14+i*Math.PI)*.4:0);
  view.arms[0].rotation.x=running?-.35:open?.2:0;
  view.arms[1].rotation.x=boss.phase==='charge'?-Math.PI/2:boss.phase==='windup'?-.65:open?-.25:0;
  view.weak.visible=open;view.ring.visible=open;view.guard.visible=!open&&boss.phase!=='defeated';
  view.weak.scale.setScalar(1+Math.sin(time*5)*.06);view.ring.rotation.z=time*.65;view.weakLight.intensity=open?5:0;
  view.warningLayer.update(boss.warnings,time);
  view.actor.updateMatrixWorld(true);
  for(const target of view.targets)target.anchor.getWorldPosition(target.group.position);
}

const makeTarget=(kind,anchor,radius,extra={})=>({kind,anchor,radius,active:true,group:{position:new THREE.Vector3()},...extra});
const sphere=(parent,radius,mat,position=[0,0,0],scale=[1,1,1])=>{const m=new THREE.Mesh(new THREE.IcosahedronGeometry(radius,1),mat);m.position.set(...position);m.scale.set(...scale);m.castShadow=true;parent.add(m);return m;};
function connectSegment(mesh,from,to,radius){const d=to.clone().sub(from);mesh.position.copy(from).addScaledVector(d,.5);mesh.scale.set(radius,d.length(),radius);mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0),d.normalize());}

export function buildJiuying(){
  const root=new THREE.Group();root.name='xiongshui-encounter';root.visible=false;
  const water=new THREE.Mesh(new THREE.CircleGeometry(24.5,96),material('#173b35',{metalness:.5,roughness:.24,transparent:true,opacity:.6,depthWrite:false}));water.rotation.x=-Math.PI/2;water.position.set(0,.32,-3);root.add(water);
  const pit=new THREE.Mesh(new THREE.CircleGeometry(10.6,64),material('#071a19',{roughness:.26}));pit.rotation.x=-Math.PI/2;pit.position.set(0,.34,-12);root.add(pit);
  const ripples=[];
  for(let i=0;i<4;i++){const r=new THREE.Mesh(new THREE.RingGeometry(9.8+i*.35,9.84+i*.35,96),new THREE.MeshBasicMaterial({color:'#59a99a',transparent:true,opacity:.24,depthWrite:false,side:THREE.DoubleSide}));r.rotation.x=-Math.PI/2;r.position.set(0,.35+i*.002,-12);root.add(r);ripples.push(r);}
  const heads=[],targets=[];
  for(let i=0;i<3;i++){
    const skin=material(['#4e5740','#305c57','#436857'][i],{metalness:.24}),bone=material('#c9c7a2'),dark=material('#19312e');
    const necks=Array.from({length:3},()=>{const m=new THREE.Mesh(new THREE.CylinderGeometry(.8,1,1,7),skin);m.castShadow=true;root.add(m);return m;});
    const head=new THREE.Group();root.add(head);
    sphere(head,1.35,skin,[0,0,0],[1.05,.85,1.2]);box(head,[1.6,.38,1.9],dark,[0,-.6,.8]);
    for(const side of [-1,1]){
      const horn=new THREE.Mesh(new THREE.ConeGeometry(.28,1.3,5),bone);horn.position.set(side*.9,1,-.2);horn.rotation.z=-side*.35;head.add(horn);
      sphere(head,.14,new THREE.MeshBasicMaterial({color:i===0?'#ffac52':'#8ee6c5',toneMapped:false}),[side*.75,.28,1.12]);
      for(let j=0;j<3;j++){const tooth=new THREE.Mesh(new THREE.ConeGeometry(.13,.5,4),bone);tooth.position.set(side*(.3+j*.25),-.28,1.55);tooth.rotation.z=Math.PI;head.add(tooth);}
    }
    const anchor=new THREE.Group();anchor.position.set(0,.1,1.58);head.add(anchor);
    const weak=sphere(anchor,.70,new THREE.MeshBasicMaterial({color:'#ffdb84',toneMapped:false}));
    const ring=new THREE.Mesh(new THREE.TorusGeometry(.98,.06,6,32),new THREE.MeshBasicMaterial({color:'#ffe5a0',toneMapped:false}));anchor.add(ring);
    const guard=sphere(anchor,.79,material('#b55636',{metalness:.65,emissive:'#a52e12',emissiveIntensity:.3}));
    targets.push(makeTarget('weak',anchor,.91,{headIndex:i}),makeTarget('head',head,1.3,{headIndex:i}));
    heads.push({head,necks,weak,ring,guard});
  }
  return {root,heads,targets,ripples,warningLayer:new WarningLayer(root)};
}

export function updateJiuying(view,boss,time,player={x:0,z:10}){
  let emergence=boss.phase==='submerge'?Math.max(0,1-boss.elapsed/.3):boss.phase==='rising'?Math.min(1,boss.elapsed/.8):boss.phase==='intro'?Math.min(1,boss.elapsed/1.2):1;
  if(boss.phase==='defeated')emergence=Math.max(0,1-boss.defeatTime);
  view.heads.forEach((v,i)=>{
    const h=boss.activeHeads[i],death=h.hp===0?Math.max(0,1-(boss.clock-h.defeatedAt)/.55):1,visible=death*emergence>.01;
    v.head.visible=visible;v.necks.forEach(n=>n.visible=visible);
    v.head.scale.setScalar(Math.max(.01,death));
    const end=new THREE.Vector3(h.position.x,h.position.y*emergence*death,h.position.z),base=new THREE.Vector3(h.base.x*.65,.4,-12);
    const mid=base.clone().lerp(end,.42).add(new THREE.Vector3(Math.sin(time+i)*.5,1.2,-1.3));
    const upper=base.clone().lerp(end,.77).add(new THREE.Vector3(0,.8,-.65));
    connectSegment(v.necks[0],base,mid,1.1);connectSegment(v.necks[1],mid,upper,.9);connectSegment(v.necks[2],upper,end,.75);
    v.head.position.copy(end);v.head.rotation.y=Math.atan2(player.x-end.x,player.z-end.z);
    const open=h.vulnerable&&boss.phase==='active';v.weak.visible=open;v.ring.visible=open;v.guard.visible=!open;
    v.weak.scale.setScalar(1+Math.sin(time*5+i)*.07);v.ring.rotation.z=time*.7;v.guard.material.emissiveIntensity=h.state==='Attack'?1.5:h.state==='Telegraph'?.65:.18;
  });
  view.ripples.forEach((r,i)=>{r.scale.setScalar(1+Math.sin(time*1.2+i)*.025);r.material.opacity=.15+Math.sin(time*2+i)*.05;});
  view.root.updateMatrixWorld(true);
  for(const t of view.targets){t.anchor.getWorldPosition(t.group.position);t.active=boss.phase==='active'&&boss.activeHeads[t.headIndex].hp>0;}
  view.warningLayer.update(boss.warnings,time);
}

// The sky bird is built from this body, so the palette is a parameter: a dive
// from the air must not read as the same red as a beast charging on the ground.
export function buildDafeng(palette=WARNING_PALETTES.boss){
  const root=new THREE.Group();root.name='qingqiu-encounter';root.visible=false;
  const actor=new THREE.Group();root.add(actor);
  const feather=material('#55513d',{metalness:.35}),gold=material('#baa568',{metalness:.6}),dark=material('#302f29');
  sphere(actor,1.6,feather,[0,.25,0],[.85,.7,1.5]);sphere(actor,.78,gold,[0,.65,2]);
  const beak=new THREE.Mesh(new THREE.ConeGeometry(.5,1.4,4),material('#ddc48c'));beak.rotation.x=Math.PI/2;beak.position.set(0,.5,2.9);actor.add(beak);
  const wings=[];
  for(const side of [-1,1]){
    const wing=new THREE.Group();wing.position.set(side*.9,.5,0);actor.add(wing);
    const slab=box(wing,[4.5,.25,2.2],feather,[side*2,.05,-.2]);slab.rotation.y=side*.22;
    for(let i=0;i<5;i++){const f=box(wing,[2.8-i*.25,.16,.42],i%2?gold:dark,[side*(3.8-i*.2),0,.7-i*.55]);f.rotation.y=-side*(.15+i*.13);}
    wings.push(wing);
    sphere(actor,.12,new THREE.MeshBasicMaterial({color:'#ffe99e',toneMapped:false}),[side*.5,.9,2.45]);
  }
  for(const side of [-1,0,1]){const tail=box(actor,[.5,.15,2.8],gold,[side*.65,.2,-2.7]);tail.rotation.y=side*.2;}
  const core=new THREE.Group();core.position.set(0,-.25,1.55);actor.add(core);
  const weak=sphere(core,.88,new THREE.MeshBasicMaterial({color:'#ffe3a0',toneMapped:false}));
  const ring=new THREE.Mesh(new THREE.TorusGeometry(1.18,.055,6,48),new THREE.MeshBasicMaterial({color:'#b2f0d5',toneMapped:false,side:THREE.DoubleSide}));core.add(ring);
  const guard=new THREE.Mesh(new THREE.IcosahedronGeometry(2.6,1),new THREE.MeshBasicMaterial({color:'#aebcad',wireframe:true,transparent:true,opacity:.16,depthWrite:false}));actor.add(guard);
  const tether=new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(),new THREE.Vector3()]),new THREE.LineBasicMaterial({color:'#e5d2a0'}));tether.frustumCulled=false;root.add(tether);
  const anchor=new THREE.Mesh(new THREE.TorusGeometry(.55,.08,6,24),new THREE.MeshBasicMaterial({color:'#ffe8a6'}));anchor.rotation.x=Math.PI/2;root.add(anchor);
  const targets=[makeTarget('weak',core,1.3),makeTarget('body',actor,1.6),...wings.map(w=>{const p=new THREE.Group();p.position.x=w.position.x>0?2.8:-2.8;w.add(p);return makeTarget('wing',p,2);})];
  return {root,actor,wings,weak,ring,guard,tether,anchor,targets,warningLayer:new WarningLayer(root,palette)};
}

export function updateDafeng(view,boss,time){
  const down=boss.phase==='pulled',dead=boss.phase==='defeated';
  view.actor.position.set(boss.position.x,boss.position.y-(dead?Math.min(boss.position.y-1,boss.defeatTime*6):0),boss.position.z);
  view.actor.rotation.set(down?.12:0,boss.facing,down?0:Math.sin(time*1.6)*.12);
  view.wings.forEach((w,i)=>{w.rotation.z=(i===0?-1:1)*(down||dead?-.25:Math.sin(time*(boss.phase==='low'?4:6))*.45);});
  view.weak.material.color.set(boss.vulnerable?'#ffe7a0':'#9c9b74');view.ring.visible=boss.vulnerable;view.guard.visible=!boss.vulnerable&&!dead;
  view.guard.rotation.y=time*.4;view.ring.rotation.z=time;
  view.tether.visible=view.anchor.visible=!!boss.ropeAnchor&&!dead;
  if(view.tether.visible){const a=boss.ropeAnchor,p=view.tether.geometry.attributes.position;a&&p.setXYZ(0,a.x,a.y,a.z);p.setXYZ(1,boss.position.x,boss.position.y,boss.position.z);p.needsUpdate=true;view.anchor.position.set(a.x,a.y,a.z);}
  view.actor.updateMatrixWorld(true);for(const t of view.targets){t.anchor.getWorldPosition(t.group.position);t.active=!dead;}
  view.warningLayer.update(boss.warnings,time);
}

const views={zaochi:[buildZaochi,updateZaochi],jiuying:[buildJiuying,updateJiuying],dafeng:[buildDafeng,updateDafeng]};
export function buildBossView(id){return views[id][0]();}
export function updateBossView(view,boss,time,player){views[boss.id][1](view,boss,time,player);}
