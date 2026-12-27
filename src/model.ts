import * as T from "three";
import {GLTFLoader} from "three/addons/loaders/GLTFLoader.js";
import {MeshoptDecoder} from "three/addons/libs/meshopt_decoder.module.js";
import muscles from "./muscles.json";
import patches from "./patches.json";
import type {Exercise, Role} from "./exercises";
import type {Pose} from "./motion";

export {muscles};
export type Muscle = typeof muscles[number];
export type Mode = "all" | "work" | "solo";
export const roles:Record<Role,string> = {primary:"#f04232",assist:"#ffad32",stabilizer:"#418adf",stretch:"#9558ce"};
export const byCell = new Map(muscles.map(m => [m.cell,m]));
export const byId = new Map(muscles.map(m => [m.id,m]));
// Cells that cover deeper structures must follow the outer muscle for both pick and visibility.
for(const patch of patches) byCell.set(patch.cell,byId.get(patch.covering)!);
export const muscleFor = (base:string) => byId.get(base) ?? byId.get(base+"_l")!;
export const focusMuscle = (exercise:Exercise) =>
    muscleFor(exercise.variant?.focus ?? Object.keys(exercise.work)[0]);
export const job = (e:Exercise, m:Muscle) => e.work[m.id] ?? e.work[m.base];
export type Highlight = {
    exercise:Exercise; muscle:Muscle; mode:Mode; hidden:Set<number>;
};
type Layer = T.SkinnedMesh<T.BufferGeometry,T.MeshStandardMaterial>;

class Palette {
    private bytes = new Uint8Array(2048*8*4);
    texture = new T.DataTexture(this.bytes,2048,8);
    constructor(){
        const tex=this.texture;
        tex.magFilter=tex.minFilter=T.LinearFilter;
        tex.colorSpace=T.SRGBColorSpace;
        tex.generateMipmaps=false;
        tex.flipY=false;
    }
    update(s:Highlight,detail:boolean){
        const mode=detail?s.mode:"all";
        for(let i=0;i<512;i++){
            const m=byCell.get(i);
            const w=m && job(s.exercise,m);
            const selected=m?.id===s.muscle.id;
            const visible=i<128 || (mode==="all" ? !detail || !s.hidden.has(m?.cell??i) :
                mode==="work" ? !!w && !s.hidden.has(m?.cell??i) : selected);
            let hex=i<128?"#ede4d4":i>=384&&i<480?"#e8e9eb":i>=480?"#d6d9dc":"#cdd1d5";
            if(w) hex=roles[w.role];
            else if(selected && detail) hex="#0d9c9b";
            const rgb=parseInt(hex.slice(1),16);
            const low=mode==="all"?.49:.70;
            for(let j=0;j<8;j++){
                const shade=low+(1-low)*j/7;
                for(let k=0;k<4;k++){
                    const at=(j*2048+i*4+k)*4;
                    this.bytes[at]=Math.round((rgb>>16)*shade);
                    this.bytes[at+1]=Math.round(((rgb>>8)&255)*shade);
                    this.bytes[at+2]=Math.round((rgb&255)*shade);
                    this.bytes[at+3]=visible?255:0;
                }
            }
        }
        this.texture.needsUpdate=true;
    }
    visible(cell:number){return this.bytes[cell*16+3]>0}
}

export class Model {
    group=new T.Group();
    joints:Record<string,T.Bone>={};
    private layers:Layer[]=[];
    private palettes=[new Palette(),new Palette()];
    private indices=new Map<number,number[]>();
    private part!:Layer;
    async load(){
        const loader=new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
        const {scene}=await loader.loadAsync("./figure.glb");
        this.group.add(scene);
        scene.traverse(o=>{
            if(o instanceof T.Bone) this.joints[o.name]=o;
            if(!(o instanceof T.SkinnedMesh))return;
            const mesh=o as Layer;
            mesh.material=new T.MeshStandardMaterial({roughness:.71,metalness:0,alphaTest:.5,map:this.palettes[0].texture});
            mesh.frustumCulled=false;
            mesh.boundingSphere=new T.Sphere(new T.Vector3(),4);
            this.layers.push(mesh);
            if(mesh.geometry.index!.count>200000)this.part=mesh;
        });
        if(!this.part||!this.joints.root)throw Error("Не найдены слои модели");
        const uv=this.part.geometry.attributes.uv;
        for(let i=0;i<uv.count;i++){
            const cell=byCell.get(Math.floor(uv.getX(i)*512))!.cell;
            if(!this.indices.has(cell))this.indices.set(cell,[]);
            this.indices.get(cell)!.push(i);
        }
        if(!muscles.every(m=>this.indices.has(m.cell)))throw Error("Неполная таблица мышц");
    }
    paint(state:Highlight){
        this.palettes[0].update(state,false);
        this.palettes[1].update(state,true);
    }
    show(index:number){
        this.layers.forEach(m=>m.material.map=this.palettes[index].texture);
    }
    pose(pose:Pose){
        for(const [name,joint] of Object.entries(this.joints)){
            const q=pose.rotations[name];
            if(q)joint.quaternion.copy(q);else joint.quaternion.identity();
        }
        this.joints.root.position.copy(pose.offset);
        this.group.updateMatrixWorld(true);
        for(const layer of this.layers) layer.skeleton.update();
    }
    pickMuscle(x:number,y:number,camera:T.Camera,view:number):Muscle|undefined{
        const cast=new T.Raycaster();
        cast.setFromCamera(new T.Vector2(x,y),camera);
        for(const hit of cast.intersectObject(this.part,false)){
            const cell=Math.floor(hit.uv!.x*512);
            if(this.palettes[view].visible(cell))return byCell.get(cell);
        }
    }
    bounds(m:Muscle){
        const vertices=this.indices.get(m.cell)!;
        const box=new T.Box3(),p=new T.Vector3(),center=new T.Vector3();
        const step=Math.max(1,Math.floor(vertices.length/140));
        let n=0;
        for(let i=0;i<vertices.length;i+=step){
            this.part.getVertexPosition(vertices[i],p);
            p.applyMatrix4(this.part.matrixWorld);
            box.expandByPoint(p);
            center.add(p);n++;
        }
        const landmarks=m.marks.slice();
        const side=m.side==="left"?"l":"r";
        // The head meshes end at different heights but share the distal biceps tendon.
        if(m.base==="biceps_brachii_short")landmarks[1]=muscleFor("biceps_brachii_long_"+side).marks[1];
        if(m.base==="brachialis")landmarks[1]={joint:"forearm_"+side,offset:[0,-.025,.014]};
        if(["sternocleidomastoid","external_oblique","scalenes"].includes(m.base))landmarks.reverse();
        const marks=landmarks.map(v=>new T.Vector3().fromArray(v.offset).applyMatrix4(this.joints[v.joint].matrixWorld));
        return {center:center.divideScalar(n),box,marks};
    }
}
