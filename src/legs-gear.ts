import { Group, Vector3 } from "three";
import {
  type Point, type StationUpdate, Parts, child, steel, chrome, frame, rubber, pad,
  inset, red, weights, tower, sides, seat, xAxis,
} from "./parts";
import {
  pressHip, pressPitch, pressHold, hackOrigin, hackPitch, hackHold, splitFoot,
  rail, tangent, seatedHold, lyingHold, benchKnee, smithBarZ,
} from "./legs-motion";

const rad=Math.PI/180;
function group(parent:Group,name:string){
  const g=child(parent);
  g.name=name;
  return g;
}

function handles(p:Parts,[x,y,z]:Point){
  for(const s of sides){
    p.axle([s*x,y,z],.018,.136,rubber);
    for(const d of sides)p.axle([s*x+d*.068,y,z],.018,.007,red);
  }
}

function curls(parent:Group,lying:boolean):StationUpdate{
  const p=new Parts();
  const hold=lying?lyingHold:seatedHold;
  const knee=lying?benchKnee:new Vector3(0,.525,.501);
  const towerZ=lying?.01:.111;
  const stack=tower(p,parent,-.436,towerZ,1.12,.185);
  stack.name="curlStack";
  p.feet(towerZ,.991);
  p.post([-.36,.064,towerZ],[-.32,.064,knee.z],.055);
  p.post([-.32,.064,knee.z],[-.32,knee.y,knee.z],.067);
  p.axle([-.32,knee.y,knee.z],.081,.072,frame);
  p.axle([-.32,knee.y,knee.z],.018,.15,chrome);
  if(lying){
    p.feet(-.322,.526);
    p.feet(.613,.528);
    p.box([0,.066,.138],[.064,.074,1.029]);
    p.post([0,.062,.145],[0,.52,.145],.073);
    p.post([0,.065,-.302],[0,.457,-.302],.067);
    p.post([0,.065,.61],[0,.429,.61],.069);
    p.post([0,.447,-.377],[0,.489,0],.061);
    p.post([0,.489,0],[0,.391,.615],.061);
    p.box([0,.558,-.183],[.361,.071,.37],pad,.026,-9*rad);
    p.box([0,.482,.284],[.344,.071,.565],pad,.026,9*rad);
    for(const s of sides){
      p.post([0,.389,.604],[s*.17,.389,.604],.044);
      p.post([s*.17,.389,.604],[s*.17,hold[1],hold[2]],.042);
    }
  }else{
    const chair=group(parent,"curlSeat");
    chair.position.y=.06;
    const seatParts=new Parts();
    seat(seatParts,true);
    seatParts.bake(chair);
    p.box([0,.052,.012],[.511,.073,.121]);
    p.box([0,.063,.131],[.091,.061,.37]);
    p.feet(.304,.51);
    for(const s of sides){
      p.post([s*.276,.06,.302],[s*.276,hold[1],hold[2]],.047);
      p.axle([s*.086,hold[1],hold[2]],.058,.146,pad);
    }
    p.axle([0,hold[1],hold[2]],.013,.512);
  }
  handles(p,hold);
  p.bake(parent);

  const lever=group(parent,"curlLever");
  p.post([-.24,0,0],[-.24,-.312,-.091],.042);
  p.axle([-.24,0,0],.053,.057,rubber);
  p.axle([-.24,0,0],.027,.062,red);
  p.axle([-.02,-.312,-.091],.018,.479,steel);
  p.axle([0,-.312,-.091],.052,.389,pad);
  for(const s of sides){
    p.axle([s*.195,-.312,-.091],.054,.012,rubber);
    p.axle([s*.203,-.312,-.091],.021,.01,red);
  }
  p.bake(lever);
  const shin=new Vector3();
  return (_,joints)=>{
    joints.shin_l.getWorldPosition(lever.position);
    joints.foot_l.getWorldPosition(shin).sub(lever.position);
    lever.position.x=0;
    let angle=Math.atan2(-shin.z,-shin.y);
    if(lying && angle<0)angle+=2*Math.PI;
    lever.rotation.x=angle;
    const start=lying?89:-80;
    stack.position.y=Math.max(0,(angle-start*rad-.00979)*.17);
  };
}

/** The deck's local y axis points out of the foot surface. */
function deck(parent:Group,width:number,depth:number,angle:number){
  const base=group(parent,"footDeck");
  base.rotation.x=angle*rad;
  const p=new Parts();
  p.box([0,-.045,0],[width,.063,depth],frame,.012);
  p.box([0,-.009,0],[width-.019,.014,depth-.018],rubber);
  for(let i=-6;i<=6;i++){
    p.box([0,-.002,i*depth/14],[width-.046,.004,.009],steel,.001);
  }
  p.box([0,-.002,0],[.012,.005,depth-.037],red,.001);
  for(const s of sides)p.box([s*(width/2-.011),-.037,0],[.017,.026,depth-.023],red);
  p.bake(base);
  return base;
}

function loadPins(parent:Group,p:Parts,offset:Vector3,width:number){
  const load=group(parent,"sledLoad");
  load.position.copy(offset);
  p.axle([0,0,0],.02,2*(width+.175),chrome);
  for(const s of sides){
    p.plate(s*(width+.047),.16,.054);
    p.plate(s*(width+.104),.15,.05);
    p.axle([s*(width+.14),0,0],.031,.021,red);
  }
  p.bake(load);
}

function legPress(parent:Group):StationUpdate{
  const p=new Parts();
  p.feet(-.668,.941);
  p.feet(.782,.967);
  p.box([0,.065,.044],[.088,.074,1.541]);
  const chair=group(parent,"pressSeat");
  chair.position.copy(pressHip);
  chair.rotation.x=-49*rad;
  const rest=new Parts();
  rest.box([0,.273,-.141],[.345,.891,.075],pad,.024);
  rest.box([0,.274,-.186],[.278,.86,.042],steel);
  rest.box([0,-.125,.086],[.346,.068,.389],pad,.023);
  rest.box([0,-.19,.086],[.159,.045,.338],steel);
  rest.bake(chair);
  p.post([0,.065,-.09],[0,.293,-.152],.076);
  p.post([0,.066,-.637],[0,.657,-.645],.074);
  p.post([-.3,.308,-.106],[.3,.308,-.106],.044);
  for(const s of sides){
    p.post([s*.294,.308,-.106],[s*.294,pressHold[1],pressHold[2]],.038);
  }
  handles(p,pressHold);

  const along=rail(45),up=tangent(-135);
  const base=pressHip.clone().addScaledVector(up,-.219);
  const width=.44;
  for(const s of sides){
    const track=base.clone().setX(s*width);
    const low=track.clone().addScaledVector(along,.198).toArray();
    const high=track.clone().addScaledVector(along,1.272).toArray();
    p.rod(low,high,.024,chrome);
    p.post([low[0]*.84,.065,.782],high,.056);
    p.post([low[0],.066,low[2]],low,.054);
    p.post([low[0],.065,-.668],[low[0],.065,.782],.047);
    p.box(high,[.072,.059,.076],red,.005,45*rad);
    p.box(low,[.08,.063,.074],rubber,.005,45*rad);
  }
  p.bake(parent);
  const moving=group(parent,"pressSled");
  const plate=deck(moving,.756,.513,pressPitch);
  const offset=up.clone().multiplyScalar(-.219);
  const plateCenter=up.clone().multiplyScalar(.223);
  for(const s of sides){
    const railCenter=offset.clone().setX(s*width);
    p.box(railCenter.toArray(),[.086,.255,.083],frame,.011,45*rad);
    p.post(railCenter.toArray(),plateCenter.clone().addScaledVector(along,.038).setX(s*.337).toArray(),.046);
    p.box(railCenter.clone().addScaledVector(along,.098).toArray(),[.089,.018,.087],red,.004,45*rad);
  }
  p.bake(moving);
  loadPins(moving,p,offset,width);
  return (pose)=>{
    const center=pose.anchors!.platform;
    moving.position.copy(base).addScaledVector(along,(center.y-base.y+center.z-base.z)*Math.SQRT1_2)
      .addScaledVector(up,.219);
    plate.position.copy(center).sub(moving.position);
  };
}

function hack(parent:Group):StationUpdate{
  const p=new Parts();
  const direction=rail(-45),front=tangent(-45);
  const plate=deck(parent,.792,.475,hackPitch);
  plate.position.copy(hackOrigin).addScaledVector(tangent(hackPitch),.173);
  p.feet(.439,.93);
  p.feet(-1.056,.937);
  const width=.362;
  for(const s of sides){
    const x=s*width;
    const lower=hackOrigin.clone().addScaledVector(front,-.237).addScaledVector(direction,.185).setX(x);
    const upper=lower.clone().addScaledVector(direction,1.676);
    p.post([x,.063,-1.056],[x,.063,.439],.066);
    p.post([x,.06,-1.056],upper.toArray(),.065);
    p.post([x,.063,lower.z],lower.toArray(),.066);
    p.post([x,.065,.438],[x,.301,.451],.062);
    p.rod(lower.toArray(),upper.toArray(),.027,chrome);
    p.box(upper.toArray(),[.081,.065,.087],red,.007,-45*rad);
    p.box(lower.toArray(),[.087,.08,.087],rubber,.007,-45*rad);
  }
  p.bake(parent);

  const moving=group(parent,"hackCarriage");
  moving.rotation.x=-45*rad;
  p.box([0,.267,-.141],[.325,.87,.072],pad,.024);
  p.box([0,.269,-.195],[.291,.891,.061],steel,.013);
  for(const s of sides){
    p.post([0,.291,-.237],[s*width,.291,-.237],.081);
    p.box([s*width,.291,-.237],[.09,.407,.088],frame,.014);
    for(const y of [.107,.471])
      p.box([s*width,y,-.237],[.093,.02,.092],red,.004);
    p.post([s*.135,.372,-.2],[s*.135,.619,-.2],.043);
    p.post([s*.135,.618,-.2],[s*.135,.618,.097],.043);
    p.box([s*.137,.585,0],[.114,.066,.235],pad,.021);
    p.post([s*.173,.616,.097],[s*.173,hackHold.y,hackHold.z],.029,steel);
  }
  handles(p,hackHold.toArray());
  p.bake(moving);
  loadPins(moving,p,new Vector3(0,.291,-.26),width);
  return pose=>{moving.position.copy(pose.anchors!.carriage)};
}

function split(parent:Group):StationUpdate{
  const p=new Parts();
  const supportZ=splitFoot.z-.027;
  p.feet(supportZ-.119,.502);
  p.feet(supportZ+.119,.502);
  for(const s of sides){
    const x=s*.222;
    p.post([x,.062,supportZ-.128],[x,.062,supportZ+.128],.048);
    p.post([x,.071,supportZ],[x,.285,supportZ],.043);
    p.axle([s*.211,.285,supportZ],.037,.025,steel);
    p.axle([s*.23,.285,supportZ],.025,.022,red);
  }
  p.axle([0,.285,supportZ],.058,.397,pad);
  p.bake(parent);
  const left=weights(parent,"lateral"),right=left.clone();
  parent.add(right);
  left.name="splitWeightL";right.name="splitWeightR";
  return pose=>{
    left.position.copy(pose.grip);
    right.position.copy(pose.rightGrip!);
    left.quaternion.setFromUnitVectors(xAxis,pose.gripAxis);
    right.quaternion.setFromUnitVectors(xAxis,pose.rightAxis!);
  };
}

function smith(parent:Group):StationUpdate{
  const p=new Parts();
  p.feet(-.46,1.194);
  p.feet(.426,1.194);
  for(const s of sides){
    const x=s*.526;
    p.post([x,.065,-.465],[x,.065,.426],.069);
    p.box([x,.93,-.131],[.059,1.8,.064]);
    p.post([x,.062,-.459],[x,.685,-.131],.045);
    p.rod([x,.078,smithBarZ],[x,1.819,smithBarZ],.019,chrome);
    p.box([x,1.811,0],[.077,.069,.352]);
    for(let i=0;i<13;i++){
      p.axle([x,.231+i*.113,-.07],.013,.086,steel);
      p.box([x,.231+i*.113,-.106],[.016,.021,.07],steel);
    }
    p.box([x,.162,smithBarZ],[.071,.048,.062],red);
  }
  p.box([0,1.816,-.125],[1.111,.066,.093]);
  p.bake(parent);
  const bar=weights(parent,"bench");
  bar.name="smithDeadliftBar";
  for(const s of sides){
    p.box([s*.526,0,0],[.083,.121,.082],frame,.012);
    p.box([s*.526,.04,0],[.087,.015,.086],red,.003);
    p.box([s*.526,0,-.083],[.049,.047,.17],steel);
  }
  p.bake(bar);
  return pose=>{bar.position.copy(pose.anchors!.bar)};
}

export function legsStation(id:string,parent:Group,_execution:string):StationUpdate{
  switch(id){
    case "leg_curl_seated": return curls(parent,false);
    case "leg_curl_lying": return curls(parent,true);
    case "leg_press": return legPress(parent);
    case "hack_squat": return hack(parent);
    case "bulgarian_split_squat": return split(parent);
    case "smith_deadlift": return smith(parent);
    case "squat":{
      const bar=weights(parent,"bench");
      bar.name="squatBar";
      return pose=>{bar.position.copy(pose.anchors!.bar)};
    }
    default: throw new Error("Unknown leg station: "+id);
  }
}
