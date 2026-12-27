import { Quaternion, Vector3 } from "three";
import type { Pose } from "./motion";
import { armRig } from "./motion-rig";
import { Rig } from "./rig";

type Side = "l" | "r";
type Point = [number, number, number];
const sides = ["l","r"] as const;
const X = new Vector3(1,0,0), Y = new Vector3(0,1,0), Z = new Vector3(0,0,1);
const rad = Math.PI / 180;
const turn = (axis: Vector3, angle: number) => new Quaternion().setFromAxisAngle(axis,angle * rad);
const pitch = (angle: number) => turn(X,angle);
const clamp = (v: number) => Math.max(-1,Math.min(1,v));
const late = (t: number) => {
  const u = Math.min(1, Math.max(0, (t - .72) / .28));
  return u * u * (3 - 2 * u);
};

const femur = new Vector3(...armRig.shin).sub(new Vector3(...armRig.thigh));
const tibia = new Vector3(...armRig.foot).sub(new Vector3(...armRig.shin));
const a = Math.hypot(femur.y,femur.z), b = Math.hypot(tibia.y,tibia.z);
const bindPitch = (v: Vector3) => Math.atan2(-v.z,-v.y);
const hipToAnkleX = femur.x + tibia.x;
export const sole = .06415;
export const smithBarZ = .084;
export const pressHip = new Vector3(0,.456,-.136);
export const splitFoot = new Vector3(-.113,.402,-.648);
export const hackOrigin = new Vector3(0,.203,.208);
export const pressPitch = -124;
export const hackPitch = -34;
export const benchKnee = new Vector3(0,.646,-.416);
export const seatedHold: Point = [.226,.653,.311];
export const lyingHold: Point = [.24,.431,.8];
export const pressHold: Point = [.254,.466,-.05];
export const hackHold = new Vector3(.231,.406,.204);
export const rail = (pitchDeg: number) => Y.clone().applyQuaternion(pitch(pitchDeg));
export const tangent = (pitchDeg: number) => Z.clone().applyQuaternion(pitch(pitchDeg));

/** Two-link IK in a frame aligned to the sled or floor. The transverse
 * bind offsets are carried through the frontal-plane rotation explicitly. */
function plant(r: Rig, side: Side, ankle: Vector3, foot: number, frame=0, yaw=0) {
  const sign = side==="l"?1:-1;
  const plane = pitch(frame).multiply(turn(Y,sign*yaw));
  const d = ankle.clone().sub(r.point("thigh_"+side)).applyQuaternion(plane.clone().invert());
  const down = Math.sqrt(Math.max(0,d.x*d.x+d.y*d.y-hipToAnkleX*hipToAnkleX));
  const spread = Math.atan2(d.x,-d.y)-Math.atan2(sign*hipToAnkleX,down);
  const bend = Math.acos(clamp((down*down+d.z*d.z-a*a-b*b)/(2*a*b)));
  const thigh = Math.atan2(-d.z,down)-Math.atan2(b*Math.sin(bend),a+b*Math.cos(bend))-bindPitch(femur);
  const knee = pitch((bend+bindPitch(femur)-bindPitch(tibia))/rad);
  const world = plane.multiply(turn(Z,spread/rad)).multiply(pitch(thigh/rad));
  const local = r.rotations.root.clone().invert().multiply(world);
  const footWorld = pitch(foot).multiply(turn(Y,sign*yaw));
  const set = (bone:string,q:Quaternion,ease=0) => {
    r.rotations[bone+"_"+side]=q;
    for(let i=1;i<=ease;i++)
      r.rotations[bone+"_ease"+i+"_"+side]=new Quaternion().slerp(q,i/(ease+1));
  };
  set("thigh",local,2);
  set("shin",knee,1);
  set("foot",world.multiply(knee).invert().multiply(footWorld));
}

function stance(hip:Vector3,tilt:number,flex:number,footZ:number,halfWidth:number,head=0,yaw=0){
  const r=new Rig(hip.y,hip.z,tilt,flex,0,head);
  for(const side of sides)plant(r,side,new Vector3(side==="l"?halfWidth:-halfWidth,sole,footZ),0,0,yaw);
  return r;
}

function squat(t:number,v:string) {
  const hinge=v==="hip_dominant";
  const tuck=v==="error_butt_wink"?late(t):0;
  const shin=(3+(hinge?13:41)*t)*rad;
  const thigh=(6+(hinge?68:75)*t)*rad;
  const hip=new Vector3(0,sole+b*Math.cos(shin)+a*Math.cos(thigh)-.005,
    b*Math.sin(shin)-a*Math.sin(thigh)-.012);
  // Place the bar on the upper trapezius, balancing it over the midfoot.
  const tilt=Math.asin(clamp((.028-hip.z)/.542))/rad+10.7;
  const r=stance(hip,tilt-23*tuck,34*tuck,0,.154,-.32*tilt,10);
  for(const side of sides)r.scapula(side,-8,4);
  const bar=r.point("spine_05").add(new Vector3(.358,.109,-.068).applyQuaternion(pitch(tilt+11*tuck)));
  r.anchors.bar=bar.clone().setX(0);
  r.arms(bar.toArray(),[.76,-1,-.45]);
  return r.finish();
}

function deadlift(t:number,v:string,execution:string) {
  const classic=execution==="classic";
  const error=v==="error_forward";
  const offset=error?-.14:0;
  const shin=(1+(classic?3:-7)*t)*rad;
  const thigh=(5+(classic?62:38)*t)*rad;
  const hip=new Vector3(0,sole+b*Math.cos(shin)+a*Math.cos(thigh)-.003,
    offset+b*Math.sin(shin)-a*Math.sin(thigh));
  const tilt=Math.asin(clamp((.078-(hip.z-offset))/.511))/rad;
  const r=stance(hip,tilt-(error?8*t:0),error?26*t:0,offset,.121,-tilt*.31);
  const shoulder=r.scapula("l",3);
  r.scapula("r",3);
  const width=.213;
  const drop=Math.sqrt(.574**2-(shoulder.x-width)**2-(shoulder.z-smithBarZ)**2);
  const target:Point=[width,shoulder.y-drop,smithBarZ];
  r.anchors.bar=new Vector3(...target).setX(0);
  r.arms(target,[.36,-.23,-1]);
  return r.finish();
}

function split(t:number,v:string) {
  const glutes=v==="glutes";
  const r=new Rig(.841-.355*t,-.038-(glutes?.162:-.011)*t,glutes?15+19*t:6+3*t);
  plant(r,"l",new Vector3(.114,sole,.157),0);
  plant(r,"r",splitFoot,118);
  r.anchors.support=splitFoot.clone();
  const shoulder=r.point("upper_arm_l");
  r.arms([.268,shoulder.y-.554,shoulder.z+.02],[.17,-.1,-1],[0,0,-1]);
  return r.finish();
}

function seatedCurl(t:number,v:string){
  const r=new Rig(.526,.078955,-8);
  const bend=10+87*t;
  for(const side of sides)r.leg(side,-90,bend,bend-90+(v==="dorsi"?-11:10));
  r.arms(seatedHold,[.35,-.48,-1]);
  return r.finish();
}

function lyingCurl(t:number,v:string){
  const lift=v==="error_hips_up"?t*t:0;
  const thigh=81-13*lift;
  const hip=benchKnee.clone().sub(femur.clone().applyQuaternion(pitch(thigh)));
  const r=new Rig(hip.y,hip.z,99+12*lift,0,0,-12);
  const shin=89+94*t;
  for(const side of sides)r.leg(side,thigh,shin-thigh,shin+17);
  r.arms(lyingHold,[.45,-1,-.9]);
  return r.finish();
}

function legPressRig(t:number,v:string) {
  const high=v==="high_glutes";
  const wide=v==="wide_adductors";
  const lift=v==="error_butt_lift"?late(t):0;
  const hip=pressHip.clone().addScaledVector(rail(45),.07*lift);
  const r=new Rig(hip.y,hip.z,-49-13*lift,15*lift,0,13);
  const distance=high?.759:wide?.776:.802;
  const stroke=high?.219:wide?.251:.245;
  const height=high?.248:wide?.161:.101;
  const ankle=pressHip.clone().addScaledVector(rail(45),distance-stroke*t)
    .addScaledVector(tangent(-135),height);
  const width=wide?.26:.137;
  for(const side of sides)plant(r,side,ankle.clone().setX(side==="l"?width:-width),pressPitch,-135,wide?26:7);
  r.anchors.contact=ankle.clone().addScaledVector(rail(pressPitch),-sole)
    .addScaledVector(tangent(pressPitch),.048);
  r.anchors.support=pressHip.clone().addScaledVector(tangent(-49),-.098);
  r.anchors.platform=r.anchors.contact.clone().addScaledVector(tangent(pressPitch),high?-.075:wide?.013:.076);
  r.arms(pressHold,[.95,-.46,-1]);
  return r;
}

const pressKnees=new Map<string,Vector3>();
function legPress(t:number,v:string){
  const r=legPressRig(t,v);
  let start=pressKnees.get(v);
  if(!start){
    start=(t===0?r:legPressRig(0,v)).point("shin_l");
    pressKnees.set(v,start);
  }
  r.anchors.startKnee=start.clone();
  return r.finish();
}

function hackSquat(t:number,v:string){
  const high=v==="high_feet";
  const plate=hackOrigin.clone().addScaledVector(tangent(hackPitch),high?.254:.095);
  const ankle=plate.clone().addScaledVector(rail(hackPitch),sole)
    .addScaledVector(tangent(hackPitch),-.048);
  const hip=hackOrigin.clone().addScaledVector(rail(-45),(high?.799:.853)-.239*t);
  const r=new Rig(hip.y,hip.z,-45,0,0,8);
  for(const side of sides)plant(r,side,ankle.clone().setX(side==="l"?.139:-.139),hackPitch,-45,9);
  r.anchors.contact=plate;
  r.anchors.support=hip.clone().addScaledVector(tangent(-45),-.098);
  r.anchors.carriage=hip.clone();
  r.arms(hip.clone().add(hackHold.clone().applyQuaternion(pitch(-45))).toArray(),[1,-1,-.3]);
  return r.finish();
}

export function legsPose(id:string,t:number,variant:string,execution:string):Pose{
  switch(id){
    case "leg_curl_seated": return seatedCurl(t,variant);
    case "leg_curl_lying": return lyingCurl(t,variant);
    case "squat": return squat(t,variant);
    case "leg_press": return legPress(t,variant);
    case "hack_squat": return hackSquat(t,variant);
    case "bulgarian_split_squat": return split(t,variant);
    case "smith_deadlift": return deadlift(t,variant,execution);
    default: throw Error("Unknown leg station: "+id);
  }
}
