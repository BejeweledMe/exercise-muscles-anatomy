import {backStation} from "./back-gear";
import {legsStation} from "./legs-gear";
import {upperStation} from "./upper-gear";
import {familyOf,defaultsFor} from "./exercises";
import {Bone,Group,Vector3} from "three";
import {PULL_BAR,pullGrip,type Pose} from "./motion";
import {Parts,xAxis,yAxis,child,chrome,steel,frame,rubber,pad,inset,red,weights,cable,tower,sides,seat,benchFrame,type StationUpdate} from "./parts";

export * from "./parts";
export const PULL_TOP = [0, 1.738, PULL_BAR.startZ] as const;

function pulldown(parent: Group, attach: Vector3) {
  const p = new Parts();
  seat(p);
  p.feet(.821,.553);
  p.box([0,.052,.422],[.068,.07,.82]);
  const stack=tower(p,parent,0,.821,1.794);
  stack.name = "pullStack";
  p.box([0,1.79,.511],[.08,.076,.756]);
  p.box([0,1.52,.873],[.410,.05,.042]);
  p.post([0,1.52,.868],[0,1.774,.506],.043);
  p.pulley(PULL_TOP[0], PULL_TOP[1], PULL_TOP[2] + .049);
  p.bake(parent);

  const bar=child(parent);
  bar.name = "pullBar";
  p.axle([0,0,0],.014,.518);
  p.axle([0,0,0],.023,.063,steel);
  p.rod([0,.007,0],[0,.065,0],.011,steel);
  p.rod([0,.055,0],[0,.088,0],.019,rubber);
  for(const s of sides) {
    p.rod([s*PULL_BAR.bend,0,0],[s*.487,-(.487 - PULL_BAR.bend) * PULL_BAR.slope,0],.016,rubber);
    p.rod([s*.256,-.00036,0],[s*.267,-.00432,0],.017,red);
    p.rod([s*.476,-.07956,0],[s*.487,-.08352,0],.0175,red);
  }
  p.bake(bar);
  const top = new Vector3(...PULL_TOP);
  const move = cable(parent, "pullCable");
  return (pose: Pose, variant: string) => {
    const {drop, startY} = pullGrip(variant);
    bar.position.set(0, pose.grip.y + drop, pose.grip.z);
    attach.copy(bar.position).y += PULL_BAR.anchor;
    move(attach,top);
    const slack = top.y - startY - drop - PULL_BAR.anchor;
    stack.position.y = Math.max(0, top.distanceTo(attach) - slack);
  };
}

function kickback(parent: Group) {
  const p = new Parts();
  p.feet(.817,.538);
  p.feet(1.18,.619);
  p.box([0,.046,1.014],[.093,.069,.402]);
  const stack=tower(p,parent,0,1.117,1.855);
  for (const s of sides) {
    const x=s*.199;
    p.post([x,1.1,1.117],[x,1.173,.818],.045);
    p.post([x,.809,1.117],[x,1.16,.862],.031,steel);
    p.axle([s*.22,1.173,.818],.018,.165,rubber);
    p.axle([s*.302,1.173,.818],.019,.012,red);
  }
  p.axle([0,1.173,.818],.014,.633);
  p.box([.106,.082,.941],[.071,.075,.085]);
  p.pulley(.106,.159,.933,.047);
  p.pulley(.106,1.779,.986,.047);
  p.rod([.106,.159,.98],[.106,1.779,.98],.0045,rubber);
  p.box([.106,1.789,1.042],[.061,.052,.16]);
  p.bake(parent);

  const strap=child(parent);
  p.rod([0,-.036,0],[0,.036,0],.048,rubber);
  for(const y of [-.031,.031]) p.rod([0,y-.003,0],[0,y+.003,0],.049,red);
  p.box([0,0,.051],[.032,.034,.021],steel);
  p.bake(strap);
  const top = new Vector3(.106,.112,.933);
  const attach = new Vector3();
  const move=cable(parent);
  const shin = new Vector3();
  return (joints: Record<string,Bone>) => {
    joints.foot_l.getWorldPosition(strap.position);
    shin.subVectors(joints.shin_l.getWorldPosition(shin),strap.position).normalize();
    strap.position.addScaledVector(shin,.069);
    strap.quaternion.setFromUnitVectors(yAxis,shin);
    attach.set(0,0,.058).applyQuaternion(strap.quaternion).add(strap.position);
    move(attach,top);
    stack.position.y = Math.max(0,top.distanceTo(attach) - .925);
  };
}

function legMachine(parent: Group) {
  const p=new Parts();
  seat(p,true);
  p.feet(.473,.641);
  p.box([0,.047,.241],[.075,.066,.485]);
  p.box([-.302,.046,.015],[.416,.055,.078]);
  const stack=tower(p,parent,-.376,.015,1.081,.164);
  p.post([-.31,.08,.015],[-.31,.08,.478],.054);
  p.post([-.31,.064,.475],[-.31,.465,.501],.06);
  p.axle([-.304,.465,.501],.072,.069,frame);
  p.axle([-.301,.465,.501],.019,.117,steel);
  for (const s of sides) {
    p.post([s*.286,.06,.473],[s*.286,.517,.229],.047);
    p.axle([s*.236,.517,.229],.015,.164,steel);
    p.axle([s*.214,.517,.229],.017,.108,rubber);
    p.axle([s*.163,.517,.229],.018,.009,red);
  }
  p.bake(parent);
  const lever=child(parent);
  lever.name = "legLever";
  p.post([-.238,0,0],[-.238,-.307,.071],.047,frame);
  p.axle([-.238,0,0],.056,.065,rubber);
  p.axle([-.238,0,0],.032,.07,red);
  p.axle([-.012,-.307,.071],.019,.495,steel);
  p.axle([0,-.307,.071],.052,.405,pad);
  for (const s of sides) {
    p.axle([s*.201,-.307,.071],.053,.008,rubber);
    p.axle([s*.21,-.307,.071],.037,.01,red);
  }
  p.bake(lever);
  const ankle=new Vector3();
  return (joints: Record<string,Bone>) => {
    joints.shin_l.getWorldPosition(lever.position);
    joints.foot_l.getWorldPosition(ankle);
    ankle.sub(lever.position);
    lever.position.x = 0;
    const turn = Math.atan2(-ankle.z, -ankle.y);
    lever.rotation.x = turn;
    stack.position.y=Math.max(0,-turn*.202);
  };
}

/** All equipment is in the same metre-based coordinate system as the skinned body. */
export class Equipment {
  readonly group = new Group();
  readonly pullAnchor = new Vector3();
  private readonly stations: Record<string, Group> = {};
  private readonly curlBar: Group;
  private readonly pressBar: Group;
  private readonly bench: ReturnType<typeof benchFrame>;
  private readonly left: Group;
  private readonly right: Group;
  private readonly lift: ReturnType<typeof pulldown>;
  private readonly extend: ReturnType<typeof legMachine>;
  private readonly kick: ReturnType<typeof kickback>;
  private readonly axis = new Vector3();
  private selected = "";
  private readonly updates=new Map<string,StationUpdate>();

  constructor() {
    for (const name of ["curl","bench","pulldown","extension","kickback","lateral"]) {
      const group = child(this.group);
      group.name = name;
      group.visible = false;
      this.stations[name] = group;
    }
    const stations = this.stations;
    this.curlBar=weights(stations.curl,"curl");
    this.pressBar=weights(stations.bench,"bench");
    this.pressBar.name = "pressBar";
    this.bench = benchFrame(stations.bench);
    this.left=weights(stations.lateral,"lateral");
    this.right=this.left.clone();
    this.left.name = "leftDumbbell";
    this.right.name = "rightDumbbell";
    stations.lateral.add(this.right);
    this.lift=pulldown(stations.pulldown, this.pullAnchor);
    this.extend=legMachine(stations.extension);
    this.kick=kickback(stations.kickback);
  }

  update(exercise: string, pose: Pose, joints: Record<string, Bone>, variant = "default", execution = "default"): void {
    const family=familyOf(exercise);
    const base=defaultsFor(exercise);
    const setup=execution==="default"?base?.executions?.[0].id:execution;
    const key=setup?exercise+"/"+setup:exercise;
    if (key !== this.selected) {
      if(family&&!this.stations[key]){
        const station=child(this.group);
        station.name=exercise;
        const build=family==="back"?backStation:family==="upper"?upperStation:legsStation;
        this.updates.set(key,build(exercise,station,setup??"default"));
        this.stations[key]=station;
      }
      if (this.selected) this.stations[this.selected].visible=false;
      this.stations[key].visible=true;
      this.selected=key;
    }
    if(family){
      this.updates.get(key)!(pose,joints,variant==="default"?base!.variants![0].id:variant);
      return;
    }
    switch(exercise) {
      case "curl": this.curlBar.position.set(0,pose.grip.y,pose.grip.z); break;
      case "bench":
        this.bench(variant === "incline");
        this.pressBar.position.set(0,pose.grip.y,pose.grip.z);
        break;
      case "pulldown": this.lift(pose, variant); break;
      case "extension": this.extend(joints); break;
      case "kickback": this.kick(joints); break;
      case "lateral":
        this.left.position.copy(pose.grip);
        this.left.quaternion.setFromUnitVectors(xAxis,pose.gripAxis);
        this.right.position.set(-pose.grip.x,pose.grip.y,pose.grip.z);
        this.axis.set(-pose.gripAxis.x,pose.gripAxis.y,pose.gripAxis.z);
        this.right.quaternion.setFromUnitVectors(xAxis,this.axis);
        break;
    }
  }
}
