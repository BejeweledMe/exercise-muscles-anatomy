import {mkdirSync,writeFileSync} from "node:fs";
import {deflateSync,crc32} from "node:zlib";
import {OrthographicCamera,Scene,Vector3,MathUtils} from "three";
import {loadModel} from "./load-model.mjs";
import {exercises,resolveVariant} from "../src/exercises.ts";
import {focusMuscle} from "../src/model.ts";
import {Equipment} from "../src/equipment.ts";
import {poseAt} from "../src/motion.ts";
import {SoftwareRenderer} from "../src/software.ts";
import {views} from "../src/scene.ts";

const size=180;
function word(n){
    const value=Buffer.alloc(4);
    value.writeUInt32BE(n);
    return value;
}
function chunk(type,data){
    const bytes=Buffer.concat([Buffer.from(type),data]);
    return Buffer.concat([word(data.length),bytes,word(crc32(bytes))]);
}
function encode(data){
    const stride=4*size;
    const pixels=Buffer.alloc((stride+1)*size);
    for(let i=0;i<size;i++)pixels.set(data.subarray(i*stride,(i+1)*stride),i*(stride+1)+1);
    return Buffer.concat([
        Buffer.from("89504e470d0a1a0a","hex"),
        chunk("IHDR",Buffer.concat([word(size),word(size),Buffer.from([8,6,0,0,0])])),
        chunk("IDAT",deflateSync(pixels)),
        chunk("IEND",Buffer.alloc(0))
    ]);
}

const scene=new Scene(),model=await loadModel(),equipment=new Equipment();
scene.add(model.group,equipment.group);
const render=new SoftwareRenderer({getContext:()=>({
    createImageData:(width,height)=>({width,height,data:new Uint8ClampedArray(width*height*4)}),
    putImageData:image=>writeFileSync(file,encode(image.data))
})});
const audit=process.argv[2];
let file;
mkdirSync(audit??"dist/thumbs",{recursive:true});
function draw(e,t,path){
    file=path;
    const [az,el,height,width,y,z]=views[e.id];
    const half=Math.max(height,width)*(audit?.5:.458);
    const camera=new OrthographicCamera(-half,half,half,-half,.01,16);
    const center=new Vector3(0,y,z);
    camera.position.setFromSphericalCoords(6,MathUtils.degToRad(90-el),MathUtils.degToRad(az)).add(center);
    camera.lookAt(center);camera.updateMatrixWorld();
    const pose=poseAt(e.id,t,e.variant?.id,e.execution?.id);
    model.pose(pose);
    equipment.update(e.id,pose,model.joints,e.variant?.id,e.execution?.id);
    model.paint({exercise:e,muscle:focusMuscle(e),mode:"all",hidden:new Set()});
    model.show(0);
    scene.updateMatrixWorld(true);
    render.begin(size,size);render.render(scene,camera,0,0,size,size);render.end();
}
let index=0;
for(const e of exercises){
    if(!audit){
        draw(resolveVariant(e,"default"),e.id==="bench"?.69:.73,"dist/thumbs/"+e.id+".png");
        continue;
    }
    for(const x of e.executions??[{}])for(const v of e.variants??[{}]){
        const example=resolveVariant(e,v.id,x.id);
        const prefix=String(++index).padStart(2,"0")+"-"+e.id;
        for(const t of [0,1])draw(example,t,audit+"/"+prefix+"-"+t+".png");
    }
}
