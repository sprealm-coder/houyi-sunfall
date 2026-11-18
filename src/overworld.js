import * as THREE from 'three';

const material=(color,extra={})=>new THREE.MeshStandardMaterial({color,flatShading:true,roughness:.94,...extra});
const mesh=(parent,geometry,mat,x=0,y=0,z=0)=>{const m=new THREE.Mesh(geometry,mat);m.position.set(x,y,z);parent.add(m);return m;};
const seeded=(seed)=>()=>{seed|=0;seed=seed+0x6D2B79F5|0;let t=Math.imul(seed^seed>>>15,1|seed);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296;};
export const WORLD_RADIUS=185;
export const VILLAGE_RADIUS=25;
export const REGION_LOCATIONS={zaochi:{x:-99,z:-82,label:'畴华之野',enemy:'凿齿',color:'#b68854'},jiuying:{x:105,z:-78,label:'凶水',enemy:'九婴',color:'#80b9a4'},dafeng:{x:10,z:126,label:'青丘之泽',enemy:'大风',color:'#d0b876'}};

function textSign(parent,text,x,y,z,width=4.3,height=1.15,color='#eedbb6'){
  if(typeof document==='undefined')return null;
  const canvas=document.createElement('canvas');canvas.width=768;canvas.height=192;
  const ctx=canvas.getContext('2d');ctx.fillStyle='rgba(30,35,29,.94)';ctx.fillRect(0,0,768,192);
  ctx.strokeStyle='#b29761';ctx.lineWidth=4;ctx.strokeRect(9,9,750,174);ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillStyle=color;ctx.font='500 69px "Microsoft YaHei", sans-serif';ctx.fillText(text,384,100);
  const texture=new THREE.CanvasTexture(canvas);texture.colorSpace=THREE.SRGBColorSpace;
  const sign=mesh(parent,new THREE.PlaneGeometry(width,height),new THREE.MeshBasicMaterial({map:texture,side:THREE.DoubleSide,transparent:true}),x,y,z);return sign;
}

function house(parent,x,z,width,depth,rotation,mat,roofMat){
  const root=new THREE.Group();root.position.set(x,.3,z);root.rotation.y=rotation;parent.add(root);
  const wall=mesh(root,new THREE.BoxGeometry(width,3.7,depth),mat,0,1.85,0);wall.castShadow=wall.receiveShadow=true;
  const roof=mesh(root,new THREE.ConeGeometry(1,2.2,4),roofMat,0,4.35,0);roof.rotation.y=Math.PI/4;roof.scale.set(width*.82,1,depth*.82);roof.castShadow=true;
  mesh(root,new THREE.BoxGeometry(1.2,2.4,.09),material('#3c352a'),0,1.2,depth/2+.06);
  mesh(root,new THREE.BoxGeometry(1.6,.14,.6),material('#bba27b'),0,2.52,depth/2+.22);
  for(const side of [-1,1]){mesh(root,new THREE.BoxGeometry(.65,.8,.07),material('#594b37'),side*width*.31,2.0,depth/2+.07);}
  return root;
}

function npc(parent,id,label,x,z,coatColor){
  const root=new THREE.Group();root.name=`villager-${id}`;root.position.set(x,.3,z);parent.add(root);
  const coat=material(coatColor),skin=material('#c59c73'),dark=material('#343b30');
  const body=mesh(root,new THREE.CylinderGeometry(.32,.49,1.35,7),coat,0,.89,0);body.castShadow=true;
  mesh(root,new THREE.IcosahedronGeometry(.3,1),skin,0,1.84,0);
  mesh(root,new THREE.CylinderGeometry(.33,.31,.14,8),dark,0,2.06,0);
  for(const side of [-1,1]){mesh(root,new THREE.CylinderGeometry(.095,.13,.83,6),coat,side*.39,1.12,0).rotation.z=side*.16;mesh(root,new THREE.BoxGeometry(.25,.2,.45),dark,side*.19,.12,.04);}
  if(id==='elder'){
    const beard=mesh(root,new THREE.ConeGeometry(.22,.58,5),material('#d4c9ad'),0,1.52,.23);beard.rotation.z=Math.PI;
    mesh(root,new THREE.CylinderGeometry(.045,.055,1.85,5),material('#6a4c2e'),.58,.94,0);
  }else{
    const anvil=mesh(parent,new THREE.BoxGeometry(1.4,.3,.7),material('#434b47',{metalness:.7}),x+1.5,1.15,z);anvil.castShadow=true;
    mesh(parent,new THREE.CylinderGeometry(.4,.55,.85,6),material('#65503a'),x+1.5,.73,z);
    const hammer=mesh(root,new THREE.BoxGeometry(.47,.22,.22),material('#4f5953',{metalness:.8}),.51,.89,.09);hammer.rotation.z=.25;
  }
  const name=textSign(root,label,0,2.65,0,2.1,.56);if(name)name.name='npc-name';
  const marker=mesh(root,new THREE.OctahedronGeometry(.15,0),new THREE.MeshBasicMaterial({color:'#f2d28c',toneMapped:false}),0,3.23,0);
  return {id,root,position:{x,y:2.3,z},label,marker,name};
}

function tree(parent,foliage,x,z,scale,bark,leafMat,random){
  const root=new THREE.Group();root.position.set(x,.3,z);root.scale.setScalar(scale);root.rotation.y=random()*6.28;parent.add(root);
  const trunk=mesh(root,new THREE.CylinderGeometry(.13,.34,4.8,5),bark,0,2.2,0);trunk.rotation.z=.09;trunk.castShadow=true;
  const leaves=new THREE.Group();root.add(leaves);
  for(let j=0;j<4;j++){
    const side=j%2?-1:1,branch=mesh(root,new THREE.CylinderGeometry(.035,.12,2.3,5),bark,side*.58,2.6+j*.37,0);branch.rotation.z=side*-.67;branch.rotation.y=j*.8;
    const leaf=mesh(leaves,new THREE.IcosahedronGeometry(1.25,0),leafMat,side*.9,3.4+j*.35,Math.sin(j)*.55);leaf.scale.set(1.1,.7,.9);
  }
  leaves.visible=false;foliage.push(leaves);return root;
}

export function buildOverworld(){
  const root=new THREE.Group();root.name='village-and-wilderness';const random=seeded(76139);
  const groundMaterial=material('#76634a'),plazaMaterial=material('#9c8968'),roadMaterial=material('#a48a5f');
  const ground=mesh(root,new THREE.CylinderGeometry(198,203,3,96),groundMaterial,0,-1.2,0);ground.receiveShadow=true;
  const plaza=mesh(root,new THREE.CylinderGeometry(23,23.8,.2,12),plazaMaterial,0,.26,0);plaza.receiveShadow=true;
  for(const radius of [7,21.8]){const ring=mesh(root,new THREE.RingGeometry(radius-.075,radius,96),new THREE.MeshBasicMaterial({color:'#dac18c',transparent:true,opacity:.35,side:THREE.DoubleSide}),0,.368,0);ring.rotation.x=-Math.PI/2;}
  const collisions=[],npcs=[],trees=[],foliage=[],regions={};
  const roads=new THREE.Group();root.add(roads);
  for(const [id,region] of Object.entries(REGION_LOCATIONS)){
    const length=Math.hypot(region.x,region.z),angle=Math.atan2(region.x,region.z),direction=new THREE.Vector2(region.x,region.z).normalize();
    const road=mesh(roads,new THREE.PlaneGeometry(7.4,length),roadMaterial,region.x/2,.32,region.z/2);road.rotation.set(-Math.PI/2,0,-angle);road.receiveShadow=true;
    for(let d=22;d<length-19;d+=7){for(const side of [-1,1]){
      const stone=mesh(roads,new THREE.BoxGeometry(.7,.19,1.1),plazaMaterial,direction.x*d+direction.y*side*4,.38,direction.y*d-direction.x*side*4);stone.rotation.y=angle+(random()-.5)*.4;
    }}
    const regionRoot=new THREE.Group();regionRoot.position.set(region.x,0,region.z);root.add(regionRoot);
    const arenaMat=material(id==='jiuying'?'#3a6356':id==='dafeng'?'#a29668':'#9a8060',{metalness:id==='jiuying'?.35:0,roughness:id==='jiuying'?.29:.9});
    const arena=mesh(regionRoot,new THREE.CylinderGeometry(25,26,.18,12),arenaMat,0,.25,0);arena.receiveShadow=true;
    const ring=mesh(regionRoot,new THREE.RingGeometry(23.8,24,96),new THREE.MeshBasicMaterial({color:region.color,side:THREE.DoubleSide,transparent:true,opacity:.38}),0,.35,0);ring.rotation.x=-Math.PI/2;
    for(let j=0;j<7;j++){const a=j/7*Math.PI*2,rock=mesh(regionRoot,new THREE.DodecahedronGeometry(1,0),material(id==='jiuying'?'#315248':'#6e604b'),Math.sin(a)*28,1.0,Math.cos(a)*28);rock.scale.set(1.5,1.1+random()*3,1.6);rock.rotation.set(random(),random(),0);rock.castShadow=true;}
    const signX=direction.x*30+direction.y*6,signZ=direction.y*30-direction.x*6;
    mesh(root,new THREE.CylinderGeometry(.11,.15,3.2,5),material('#665137'),signX,1.8,signZ);
    const sign=textSign(root,`${region.label} · ${region.enemy}`,signX,3.5,signZ,6.4,1.3,region.color);if(sign)sign.rotation.y=Math.atan2(-signX,-signZ);
    regions[id]={root:regionRoot,arena,position:{x:region.x,z:region.z}};
  }
  const mud=material('#a68b61'),paleMud=material('#b19b76'),roof=material('#705a3a');
  const houses=[[-15,7,5,5,.75],[15,7,5.5,5,-.7],[-21,-4,5.5,5,1.1],[1,-17,6,5,0],[21,-2,5.5,4.5,-.9],[-9,17,5,4.5,2.8],[19,18,5.5,5,-2.4]];
  houses.forEach(([x,z,w,d,a],i)=>{house(root,x,z,w,d,a,i%2?mud:paleMud,roof);collisions.push({type:'circle',x,z,radius:Math.hypot(w,d)*.5+.18});});
  const urnMat=material('#73553c');for(const [x,z] of [[-11,7],[-16,12],[15,11],[2,-13]]){mesh(root,new THREE.CylinderGeometry(.42,.55,1.1,7),urnMat,x,.85,z);}
  npcs.push(npc(root,'elder','村长 · E',-6,1,'#797953'),npc(root,'hunter','猎人 · E',8,-4,'#706550'));
  const villageSign=textSign(root,'有穷村',0,4.8,20.5,4.1,1.1);if(villageSign)villageSign.rotation.y=Math.PI;
  for(const x of [-3,3])mesh(root,new THREE.CylinderGeometry(.18,.23,5.2,6),material('#5d5039'),x,2.8,20.5);
  mesh(root,new THREE.BoxGeometry(7.3,.4,.5),material('#736343'),0,5.3,20.5);
  const bark=material('#403d30'),leafMat=material('#789453');
  for(let i=0;i<82;i++){
    const a=random()*6.28,r=i<18?29+random()*12:43+random()*133,x=Math.sin(a)*r,z=Math.cos(a)*r;
    const onRoad=Object.values(REGION_LOCATIONS).some(p=>{const t=Math.max(0,Math.min(1,(x*p.x+z*p.z)/(p.x*p.x+p.z*p.z)));return Math.hypot(x-p.x*t,z-p.z*t)<7;});
    const inArena=Object.values(REGION_LOCATIONS).some(p=>Math.hypot(x-p.x,z-p.z)<30);if(onRoad||inArena)continue;
    trees.push(tree(root,foliage,x,z,.65+random()*.65,bark,leafMat,random));
  }
  const rockGeo=new THREE.DodecahedronGeometry(1,0),rockMat=material('#817257'),rocks=new THREE.InstancedMesh(rockGeo,rockMat,260),dummy=new THREE.Object3D();
  for(let i=0;i<260;i++){const a=random()*6.28,d=40+random()*145,size=.2+random()*.75;dummy.position.set(Math.sin(a)*d,.35,Math.cos(a)*d);dummy.scale.set(size,size*.55,size);dummy.rotation.set(random(),random()*6.28,random());dummy.updateMatrix();rocks.setMatrixAt(i,dummy.matrix);}root.add(rocks);
  const cliffMat=material('#74654f');for(let i=0;i<42;i++){const a=i/42*6.28,h=17+random()*28,w=10+random()*13;const cliff=mesh(root,new THREE.CylinderGeometry(w*.2,w,h,6,1),cliffMat,Math.sin(a)*223,h*.35-5,Math.cos(a)*223);cliff.rotation.y=random()*6.28;}
  const shoots=new THREE.Group();root.add(shoots);const bladeGeometry=new THREE.ConeGeometry(.16,.8,3),grass=new THREE.InstancedMesh(bladeGeometry,leafMat,280);
  for(let i=0;i<280;i++){const a=random()*6.28,d=24+random()*23;dummy.position.set(Math.sin(a)*d,.55,Math.cos(a)*d);dummy.rotation.set(0,random()*6.28,(random()-.5)*.35);dummy.scale.setScalar(.7+random()*.6);dummy.updateMatrix();grass.setMatrixAt(i,dummy.matrix);}shoots.add(grass);shoots.visible=false;
  return {root,collisions,npcs,trees,foliage,regions,shoots,ground,plaza,groundMaterial,plazaMaterial,roadMaterial,leafMat};
}

export function updateOverworld(view,time,{renewal=0,camera=null}={}){
  const growth=THREE.MathUtils.smoothstep(renewal,0,1);
  for(const leaves of view.foliage){leaves.visible=growth>.01;leaves.scale.setScalar(Math.max(.001,growth));}
  view.shoots.visible=growth>.02;view.shoots.scale.y=Math.max(.001,growth);
  for(const npc of view.npcs){npc.marker.position.y=3.23+Math.sin(time*2)*.12;npc.marker.rotation.y=time*.65;if(camera&&npc.name)npc.name.rotation.y=Math.atan2(camera.position.x-npc.root.position.x,camera.position.z-npc.root.position.z);}
}

export function constrainOverworldPosition(position,collisions=[]){
  const radius=Math.hypot(position.x,position.z);if(radius>WORLD_RADIUS){position.x*=WORLD_RADIUS/radius;position.z*=WORLD_RADIUS/radius;}
  for(const shape of collisions){const dx=position.x-shape.x,dz=position.z-shape.z,d=Math.hypot(dx,dz),limit=shape.radius+.45;if(d<limit){position.x=shape.x+(d>.0001?dx/d:1)*limit;position.z=shape.z+(d>.0001?dz/d:0)*limit;}}
  return position;
}
