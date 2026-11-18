import * as THREE from 'three';

const stone=new THREE.Color('#172734');
function item(parent,geometry,material,position){const m=new THREE.Mesh(geometry,material);m.position.set(...position);parent.add(m);return m;}

export function buildHeavenScene(){
  const root=new THREE.Group();root.name='heaven';
  const obsidian=new THREE.MeshStandardMaterial({color:stone,metalness:.42,roughness:.56,flatShading:true});
  const edge=new THREE.MeshStandardMaterial({color:'#637c8d',metalness:.65,roughness:.35});
  const blue=new THREE.MeshBasicMaterial({color:'#9eddef',transparent:true,opacity:.68,toneMapped:false});
  const gold=new THREE.MeshBasicMaterial({color:'#ffdda3',transparent:true,opacity:.85,toneMapped:false});
  const platform=item(root,new THREE.CylinderGeometry(7.9,6.7,1.3,8),obsidian,[0,-.65,2.1]);platform.rotation.y=Math.PI/8;
  const floor=item(root,new THREE.BoxGeometry(10.4,.22,14.5),obsidian,[0,.02,2.1]);floor.receiveShadow=true;
  const floorEdge=new THREE.EdgesGeometry(floor.geometry);const lines=new THREE.LineSegments(floorEdge,new THREE.LineBasicMaterial({color:'#87b9cc',transparent:true,opacity:.7}));lines.position.copy(floor.position);root.add(lines);
  const path=new THREE.Group();root.add(path);
  for(let i=0;i<7;i++){
    item(root,new THREE.BoxGeometry(3.4,.12,1.5),i%2?obsidian:edge,[0,.18,8-i*2]);
    const marker=new THREE.Group();marker.position.set(0,.254,8-i*2);path.add(marker);
    for(const side of [-1,1]){const stroke=item(marker,new THREE.BoxGeometry(.055,.012,.55),blue,[side*.18,0,0]);stroke.rotation.y=side*.72;}
  }
  const horizon=new THREE.Group();horizon.position.set(0,4,-24);root.add(horizon);
  for(const radius of [3.3,3.5])item(horizon,new THREE.TorusGeometry(radius,.025,4,80),blue,[0,0,0]);
  const guideLight=new THREE.PointLight('#c9f6ff',6,34,1.4);guideLight.position.set(0,3,-8);root.add(guideLight);
  for(const radius of [2.45,2.7,5.2]){const ring=item(root,new THREE.RingGeometry(radius-.025,radius,96),blue,[0,.151,1]);ring.rotation.x=-Math.PI/2;}
  for(let i=0;i<12;i++){const a=i/12*Math.PI*2;const mark=item(root,new THREE.BoxGeometry(.045,.02,.34),blue,[Math.cos(a)*2.7,.165,1+Math.sin(a)*2.7]);mark.rotation.y=-a;}
  // The bridge belongs to this scene and falls away only after the bow is accepted.
  const bridge=new THREE.Group();root.add(bridge);
  for(let i=0;i<5;i++){const slab=item(bridge,new THREE.BoxGeometry(4-i*.25,.6,2.25),obsidian,[Math.sin(i*.7)*.2,-.16,-6.5-i*3.1]);slab.rotation.y=(i%2?1:-1)*.025;}
  const monoliths=[];
  for(let i=0;i<18;i++){
    const a=i/18*Math.PI*2,r=22+(i%3)*8,h=4+i%4*2;
    const p=item(root,new THREE.BoxGeometry(1.8,h,1.8),obsidian,[Math.sin(a)*r,1.5+Math.sin(i*3)*3,Math.cos(a)*r]);p.rotation.set(.10*Math.sin(i),a,.10*Math.cos(i));monoliths.push(p);
    if(p.position.z<0&&Math.abs(p.position.x)<6)p.position.x=i%2?9:-9;
    const cap=item(p,new THREE.BoxGeometry(1.84,.06,1.84),blue,[0,h/2-.3,0]);
  }
  // Soft round points make distant cloud banks rather than square dust sprites.
  const cloudGroup=new THREE.Group();root.add(cloudGroup);
  const cloudPos=[],sizes=[];
  for(let i=0;i<200;i++){
    const a=i*2.39996,r=12+(i%29)*1.6;
    cloudPos.push(Math.cos(a)*r,-3.5-Math.sin(i*.7)*3.2,Math.sin(a)*r);sizes.push(9+i%7);
  }
  const geo=new THREE.BufferGeometry();geo.setAttribute('position',new THREE.Float32BufferAttribute(cloudPos,3));geo.setAttribute('aSize',new THREE.Float32BufferAttribute(sizes,1));
  const cloudMaterial=new THREE.ShaderMaterial({transparent:true,depthWrite:false,uniforms:{opacity:{value:.16}},vertexShader:`attribute float aSize;void main(){vec4 p=modelViewMatrix*vec4(position,1.);gl_Position=projectionMatrix*p;gl_PointSize=clamp(aSize*330./max(1.,-p.z),4.,340.);}`,fragmentShader:`uniform float opacity;void main(){float d=length(gl_PointCoord-.5)*2.;float a=pow(max(0.,1.-d*d),2.)*opacity;gl_FragColor=vec4(.88,.96,1.,a);}`});
  cloudGroup.add(new THREE.Points(geo,cloudMaterial));
  const wind=new THREE.Group();root.add(wind);
  const windMaterial=new THREE.LineBasicMaterial({color:'#d9f8ff',transparent:true,opacity:0});
  for(let i=0;i<16;i++){
    const x=(i%2?1:-1)*(2.2+i%5*.7),y=.4+i%4*.65;
    const geometry=new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(x,y,0),new THREE.Vector3(x,y+.08,-1.9)]);
    wind.add(new THREE.Line(geometry,windMaterial));
  }
  const starPositions=[];for(let i=0;i<120;i++){const a=i*2.39996,r=8+i%43;starPositions.push(Math.cos(a)*r,2+(i%19)*.8,Math.sin(a)*r);}
  const stars=new THREE.Points(new THREE.BufferGeometry().setAttribute('position',new THREE.Float32BufferAttribute(starPositions,3)),new THREE.PointsMaterial({color:'#e2f8ff',size:.045,transparent:true,opacity:.65,depthWrite:false}));root.add(stars);
  const seal=new THREE.Group();seal.position.set(0,3.35,-2.8);root.add(seal);
  for(const radius of [2.2,2.65,3.05]){const ring=item(seal,new THREE.TorusGeometry(radius,.015,4,96),gold,[0,0,0]);ring.rotation.z=radius;}
  const sunGlyph=item(seal,new THREE.TorusGeometry(1.2,.018,4,8),gold,[0,0,.04]);
  const offerAnchor=new THREE.Group();offerAnchor.position.set(0,2.7,-1.9);root.add(offerAnchor);
  const aura=new THREE.PointLight('#ffce77',0,18,1.6);aura.position.copy(offerAnchor.position);root.add(aura);
  seal.visible=false;offerAnchor.visible=false;
  const heaven={root,bridge,monoliths,cloudGroup,stars,seal,sunGlyph,offerAnchor,aura,path,horizon,guideLight,wind,windMaterial,bridgeDrop:0,offerVisible:false};
  return heaven;
}

export function updateHeaven(heaven,dt,time,{offering=false,claim=0,departing=false,edgeApproach=0}={}){
  heaven.cloudGroup.rotation.y=time*.018;
  heaven.stars.rotation.y=-time*.008;
  heaven.monoliths.forEach((m,i)=>{m.position.y=1.5+Math.sin(i*3)*3+Math.sin(time*.3+i)*.5;m.rotation.y+=dt*.018;});
  heaven.seal.visible=offering;heaven.offerAnchor.visible=offering;
  heaven.seal.rotation.z=time*.045;
  heaven.sunGlyph.rotation.z=-time*.12;
  heaven.aura.intensity=offering?7+Math.sin(time*2)*2+claim*18:departing?3:0;
  heaven.path.children.forEach((m,i)=>m.scale.setScalar(.88+.12*Math.sin(time*2.4-i*.65)));
  heaven.horizon.scale.setScalar(1+Math.sin(time*.8)*.025);
  heaven.guideLight.intensity=departing?9:5;
  heaven.windMaterial.opacity=edgeApproach*.28;
  heaven.wind.children.forEach((m,i)=>m.position.z=-1-((time*6+i*1.7)%15));
  if(departing){heaven.bridgeDrop+=dt;heaven.bridge.children.forEach((slab,i)=>{const t=Math.max(0,heaven.bridgeDrop-i*.075);slab.position.y=-.16-t*t*8;slab.rotation.x=t*.24;});if(heaven.bridgeDrop>3)heaven.bridge.visible=false;}
}

export function disposeHeaven(heaven){
  const geometries=new Set(),materials=new Set();
  heaven.root.traverse(o=>{if(o.geometry)geometries.add(o.geometry);if(o.material){for(const m of Array.isArray(o.material)?o.material:[o.material])materials.add(m);}});
  geometries.forEach(g=>g.dispose());materials.forEach(m=>m.dispose());heaven.root.removeFromParent();
}
