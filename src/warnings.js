import * as THREE from 'three';

// All shapes point along local +Z; the collision rules use this same convention.
export function warningOutline(w){
  if(w.type==='lane')return [[-w.width/2,0],[w.width/2,0],[w.width/2,w.length],[-w.width/2,w.length],[-w.width/2,0]];
  const full=w.type==='circle',angle=full?Math.PI*2:w.angle,points=full?[]:[[0,0]];
  for(let i=0;i<=64;i++){const a=-angle/2+angle*i/64;points.push([Math.sin(a)*w.radius,Math.cos(a)*w.radius]);}
  if(!full)points.push([0,0]);return points;
}

// Three threats telegraph at once late in a run. They all mean "step out", so the
// colour has to answer "which one is this" in one glance: a beast beside you is
// red, a bird overhead is gold, a sun hammering the ground is white-hot.
export const WARNING_PALETTES=Object.freeze({
  boss:{fill:'#f04c34',line:'#ff8663',attackFill:'#ffe0a0',attackLine:'#ffe0a0'},
  jinwu:{fill:'#d99a2b',line:'#ffd27a',attackFill:'#fff0bd',attackLine:'#fff0bd'},
  solar:{fill:'#ffe1a0',line:'#fff2c6',attackFill:'#fffbe8',attackLine:'#fffdf2'},
});
export const warningSourceOf=warning=>warning.source||'boss';

export class WarningLayer {
  constructor(parent,palette=WARNING_PALETTES.boss){
    this.root=new THREE.Group();parent.add(this.root);this.pool=new Map();this.palette=palette;
  }
  update(warnings,time){
    for(const entry of this.pool.values())entry.root.visible=false;
    for(const w of warnings){
      const signature=[w.type,w.radius,w.angle,w.length,w.width].join(':');let entry=this.pool.get(w.id);
      if(entry&&entry.signature!==signature){entry.root.traverse(o=>{o.geometry?.dispose();o.material?.dispose();});this.root.remove(entry.root);this.pool.delete(w.id);entry=null;}
      if(!entry){
        const root=new THREE.Group(),outline=warningOutline(w),shape=new THREE.Shape();
        outline.forEach(([x,z],i)=>i?shape.lineTo(x,-z):shape.moveTo(x,-z));
        const fill=new THREE.Mesh(new THREE.ShapeGeometry(shape),new THREE.MeshBasicMaterial({color:this.palette.fill,transparent:true,opacity:.24,depthWrite:false,side:THREE.DoubleSide}));
        fill.rotation.x=-Math.PI/2;root.add(fill);
        const line=new THREE.Line(new THREE.BufferGeometry().setFromPoints(outline.map(([x,z])=>new THREE.Vector3(x,.012,z))),new THREE.LineBasicMaterial({color:this.palette.line,transparent:true,opacity:.9,depthWrite:false}));root.add(line);
        this.root.add(root);entry={root,fill,line,signature};this.pool.set(w.id,entry);
      }
      entry.root.visible=true;entry.root.position.set(w.origin.x,.36,w.origin.z);entry.root.rotation.y=w.rotation||0;
      const attack=w.state==='attack';
      entry.fill.material.opacity=attack?.50:.18+.10*(.5+.5*Math.sin(time*10));
      entry.line.material.color.set(attack?this.palette.attackLine:this.palette.line);
    }
  }
}
