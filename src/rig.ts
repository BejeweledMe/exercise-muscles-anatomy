import {Quaternion, Vector3} from "three";
import {armRig as rest, grasp} from "./motion-rig";
import {reach} from "./arm-ik";
import type {Pose} from "./motion";

type Point = readonly [number,number,number];
type Side = "l" | "r";
const vx=new Vector3(1,0,0),vy=new Vector3(0,1,0),vz=new Vector3(0,0,1);
const turn=(axis:Vector3,angle:number)=>new Quaternion().setFromAxisAngle(axis,angle*Math.PI/180);
const pitch=(angle:number)=>turn(vx,angle);
const mirror=(q:Quaternion)=>new Quaternion(q.x,-q.y,-q.z,q.w);
const sideOf=(p:Point,side:Side)=>new Vector3(side==="l"?p[0]:-p[0],p[1],p[2]);

// World-space bind positions. Only load the major chains from the rig in the client.
const bind:Record<string,Vector3>={root:new Vector3()};
const parent:Record<string,string>={};
function joint(name:string,base:string,position:Point){
    bind[name]=new Vector3(...position);
    parent[name]=base;
}
joint("pelvis","root",[0,.855019,.037071]);
joint("spine_01","pelvis",[0,.909299,.072512]);
joint("spine_02","spine_01",[0,.972001,.093716]);
joint("spine_03","spine_02",[0,1.040565,.093418]);
joint("spine_04","spine_03",[0,1.12761,.068738]);
joint("spine_05","spine_04",[0,1.233115,.048403]);
joint("neck_01","spine_05",[0,1.3659,.078694]);
joint("neck_02","neck_01",[0,1.41402,.082749]);
joint("head","neck_02",[0,1.479274,.071396]);
for(const side of ["l","r"] as const){
    const add=(name:string,base:string,p:Point)=>joint(name+"_"+side,base,sideOf(p,side).toArray());
    add("scapula","spine_05",rest.scapula);
    add("clavicle","spine_05",rest.clavicle);
    add("upper_arm","scapula_"+side,rest.upper_arm);
    add("forearm","upper_arm_"+side,rest.forearm);
    add("radius","forearm_"+side,rest.radius);
    add("hand","radius_"+side,rest.hand);
    add("thigh","pelvis",rest.thigh);
    add("shin","thigh_"+side,rest.shin);
    add("foot","shin_"+side,rest.foot);
    add("toes","foot_"+side,[.124187,-.060608,.175462]);
}

export class Rig {
    readonly rotations:Record<string,Quaternion>={};
    readonly anchors:Record<string,Vector3>={};
    readonly offset:Vector3;

    constructor(hipY:number,hipZ:number,tiltDeg:number,flexDeg=0,twistDeg=0,headDeg=0){
        const r=this.rotations;
        r.root=pitch(tiltDeg);
        this.offset=new Vector3(0,hipY,hipZ).sub(new Vector3(0,rest.thigh[1],rest.thigh[2]).applyQuaternion(r.root));
        const weights=[.12,.16,.22,.27,.23];
        weights.forEach((w,i)=>r["spine_0"+(i+1)]=pitch(flexDeg*w).multiply(turn(vy,twistDeg*w)));
        r.neck_01=pitch(headDeg*.36);
        r.neck_02=pitch(headDeg*.36);
        r.head=pitch(headDeg*.28);
        for(const [name,q] of Object.entries(grasp)){
            const left=new Quaternion(...q).normalize();
            r[name+"_l"]=left;
            r[name+"_r"]=mirror(left);
        }
    }

    private absolute(name:string){
        const q=new Quaternion();
        for(let n=name;n;n=parent[n])if(this.rotations[n])q.premultiply(this.rotations[n]);
        return q;
    }

    point(name:string):Vector3{
        const p=new Vector3();
        if(!bind[name])throw new Error("Unknown rig landmark "+name);
        for(let n=name;n!=="root";){
            const base=parent[n];
            p.add(bind[n]).sub(bind[base]);
            if(this.rotations[base])p.applyQuaternion(this.rotations[base]);
            n=base;
        }
        return p.add(this.offset);
    }

    private set(side:Side,name:string,q:Quaternion,ease=0){
        this.rotations[name+"_"+side]=q;
        for(let i=1;i<=ease;i++)
            this.rotations[name+"_ease"+i+"_"+side]=new Quaternion().slerp(q,i/(ease+1));
    }

    leg(side:Side,thighDeg:number,kneeDeg:number,footDeg=0,spreadDeg=0,yawDeg=0){
        const sign=side==="l"?1:-1;
        const rotation=turn(vy,sign*yawDeg);
        const thigh=rotation.clone().multiply(turn(vz,sign*spreadDeg)).multiply(pitch(thighDeg));
        const knee=pitch(kneeDeg);
        const foot=rotation.multiply(pitch(footDeg));
        this.set(side,"thigh",this.absolute("pelvis").invert().multiply(thigh),2);
        this.set(side,"shin",knee,1);
        this.set(side,"foot",thigh.multiply(knee).invert().multiply(foot));
    }

    scapula(side:Side,drift=0,lift=0,shrug=0){
        const a=rest.scapulaAxes;
        const q=turn(new Vector3(...a.protraction),drift)
            .multiply(turn(new Vector3(...a.upward),lift))
            .premultiply(turn(new Vector3(...a.elevation),shrug));
        const collar=new Vector3(.14349,1.345919,.066715);
        const clavicle=bind.clavicle_l, scapula=bind.scapula_l;
        const end=collar.clone().sub(scapula).applyQuaternion(q).add(scapula).sub(clavicle);
        const collarQ=new Quaternion().setFromUnitVectors(collar.sub(clavicle).normalize(),end.normalize());
        this.set(side,"clavicle",side==="l"?collarQ:mirror(collarQ));
        this.set(side,"scapula",side==="l"?q:mirror(q));
        return this.point("upper_arm_"+side);
    }

    /** Arm targets use the left-side coordinate convention, with independent right-side IK. */
    arm(side:Side,target:Point,pole:Point,axis:Point=[1,0,0]){
        const shoulder=this.point("upper_arm_"+side);
        if(side==="r")shoulder.x*=-1;
        const arm=reach(new Vector3(...target).sub(shoulder),new Vector3(...pole),false,0,new Vector3(...axis));
        const adapt=(rotation:Quaternion)=>side==="l"?rotation:mirror(rotation);
        this.set(side,"upper_arm",this.absolute("scapula_"+side).invert().multiply(adapt(arm.shoulder)),2);
        this.set(side,"forearm",adapt(arm.elbow),1);
        this.set(side,"radius",adapt(arm.radius),2);
        this.set(side,"hand",adapt(arm.hand));
    }

    arms(target:Point,pole:Point,axis?:Point){
        this.arm("l",target,pole,axis);
        this.arm("r",target,pole,axis);
    }

    finish():Pose{
        const hand=(side:Side)=>{
            const q=this.absolute("hand_"+side);
            const center=this.point("hand_"+side).add(sideOf(rest.palm,side).applyQuaternion(q));
            const axis=sideOf(rest.along,side).normalize().applyQuaternion(q);
            return {center,axis};
        };
        const left=hand("l"),right=hand("r");
        return {rotations:this.rotations,offset:this.offset,anchors:this.anchors,
            grip:left.center,gripAxis:left.axis,rightGrip:right.center,rightAxis:right.axis};
    }
}
