import {MathUtils,Vector3 as V,type Bone} from "three";
import {hackPitch,pressHip,rail} from "./legs-motion";
import type {Pose} from "./motion";
import type {Exercise} from "./exercise-types";

export interface ForceLine {origin:V; direction:V}
const degrees = MathUtils.radToDeg;
const sideView = (p:V,x:number) => p.clone().setX(x);

/** External moment arms, measured in the sagittal plane before camera projection. */
export function momentArms(forceLine:ForceLine,knee:V,hip:V){
    const {origin}=forceLine;
    const axis=forceLine.direction.clone().setX(0);
    if(axis.lengthSq()<1e-12)throw Error("Undefined force line in sagittal plane");
    axis.normalize();
    function perpendicular(point:V){
        const joint=sideView(point,origin.x);
        const distance=joint.clone().sub(origin).dot(axis);
        const foot=origin.clone().addScaledVector(axis,distance);
        return {joint,foot,length:foot.distanceTo(joint),distance};
    }
    return {origin,axis,knee:perpendicular(knee),hip:perpendicular(hip)};
}

export function forearmGuide(elbow:V,wrist:V,amount:number){
    const horizontal=Math.hypot(wrist.x-elbow.x,wrist.z-elbow.z);
    const angle=degrees(Math.atan2(horizontal,Math.abs(wrist.y-elbow.y)));
    return {angle,deviates:amount>=.9 && angle>22};
}

type Kind="line"|"dashed"|"arrow";
export interface Stroke {points:V[];color:string;kind:Kind;dots:boolean}
export interface Caption {point:V;text:string;color:string;edge:number;warning:boolean}
const ink="#37485c", teal="#007e79", violet="#7639bc", blue="#2155c4", red="#cb3022", gold="#ae5810";
const down=new V(0,-1,0);
const angle=(a:V,b:V)=>degrees(a.angleTo(b));
const included=(a:V,b:V,c:V)=>angle(a.clone().sub(b),c.clone().sub(b));
const deg=(x:number)=>Math.round(x)+"°";
const distanceText=(m:number)=>(m*100).toFixed(1).replace(".",",");

/** Build world-space primitives. Lengths describe this model, not a force measurement. */
export function diagram(e:Exercise,t:number,pose:Pose,joints:Record<string,Bone>,right=false){
    const id=e.id,v=e.variant?.id,anchors=pose.anchors??{};
    const localLeft=id==="db_row_one_arm"||id==="bulgarian_split_squat"||e.execution?.id==="single";
    const other=right&&!localLeft;
    const joint=(name:string)=>joints[name].getWorldPosition(new V());
    const side=(name:string)=>joint(name+(other?"_r":"_l"));
    const hip=side("thigh"),knee=side("shin"),ankle=side("foot");
    const shoulder=side("upper_arm"),elbow=side("forearm"),wrist=side("hand");
    const grip=other?(pose.rightGrip??pose.grip.clone().setX(-pose.grip.x)):pose.grip;
    const elbowAngle=included(shoulder,elbow,wrist);
    const pelvis=joint("pelvis"),neck=joint("spine_05");
    const spine=neck.clone().sub(pelvis).normalize();
    const warning=!!v?.startsWith("error_");
    const lines:Stroke[]=[],captions:Caption[]=[];
    let readout="",legend="",alert=false;
    const path=(points:V[],color=teal,kind:Kind="line",dots=true)=>{
        lines.push({points,color,kind,dots});
    };
    const dash=(a:V,b:V)=>path([a,b],ink,"dashed",false);
    const arrow=(origin:V,dir:V,length=.24)=>{
        if(dir.lengthSq()>1e-10)path([origin,origin.clone().addScaledVector(dir.clone().normalize(),length)],blue,"arrow",false);
    };
    const caption=(point:V,text:string,color:string,edge=0,warning=false)=>captions.push({point,text,color,edge,warning});
    const lever=id==="leg_press"||id==="squat"||id==="hack_squat";
    let arms:ReturnType<typeof momentArms>|undefined;
    if(["pulldown","bench","smith_overhead_press","db_bench_press","db_shoulder_press"].includes(id)){
        const overhead=id==="smith_overhead_press"||id==="db_shoulder_press";
        const {angle:delta,deviates}=forearmGuide(elbow,wrist,overhead?1-t:t);
        // The Smith bar constrains the wrist throughout the press.
        alert=id==="smith_overhead_press"?delta>22:deviates;
        readout=deg(delta);
        dash(wrist.clone().addScaledVector(down,-.085),wrist.clone().addScaledVector(down,.325));
        path([elbow,wrist],alert?red:teal);
        if(id==="pulldown"){
            const pull=anchors.pulley.clone().sub(anchors.attachment);
            arrow(anchors.attachment,pull,Math.min(pull.length(),.25));
            legend="↑ Трос";
        }else{
            const origin=grip.clone();
            if(id==="bench"||id==="smith_overhead_press")origin.x=other?-.703:.703;
            else origin.x+=other?-.1:.1;
            arrow(origin,down,.26);
            legend="↓ Вес";
        }
    }else if(lever){
        const squat=id==="squat",press=id==="leg_press";
        const origin=sideView(squat?anchors.bar:anchors.contact,hip.x);
        const direction=squat?down:press?anchors.support.clone().sub(origin).setX(0):rail(-45);
        arms=momentArms({origin,direction},knee,hip);
        const {axis,knee:k,hip:h}=arms;
        const at=(d:number)=>origin.clone().addScaledVector(axis,d);
        dash(at(Math.min(0,k.distance,h.distance)-.075),at(Math.max(k.distance,h.distance)+.13));
        arrow(origin,axis,squat?.36:.30);
        for(const [part,color,text,edge] of [[k,teal,"Колено",-1],[h,violet,"Таз",1]] as const){
            path([part.joint,part.foot],color);
            if(part.length>.04){
                const leg=part.joint.clone().sub(part.foot).setLength(.026);
                const corner=part.foot.clone().addScaledVector(axis,.026);
                path([corner,corner.clone().add(leg),part.foot.clone().add(leg)],color,"line",false);
            }
            caption(part.joint,text+" "+distanceText(part.length)+" у.е.",color,edge);
        }
        readout="Плечи силы";
        legend=squat?"Вес":"Реакция";
        if(press){
            const initial=angle(rail(-49).negate(),anchors.startKnee.clone().sub(pressHip).setX(0));
            const current=angle(down.clone().applyQuaternion(pose.rotations.root),knee.clone().sub(hip).setX(0));
            const start=Math.round(initial);
            readout="ТБС "+deg(current)+" − "+deg(start)+" = "+deg(Math.max(0,Math.round(current)-start));
            legend="Опора";
            path([sideView(anchors.support,hip.x),at(h.distance)],ink,"dashed",false);
        }
        if(id==="hack_squat"&&v==="high_feet"){
            const normal=rail(hackPitch),tip=at(.49);
            const mid=origin.clone().addScaledVector(normal,axis.dot(normal)*.49);
            path([origin,mid],ink,"dashed",false);
            path([mid,tip],gold);
            readout="Трение";
            legend="Реакция";
        }
        if(warning&&t>.76){
            alert=true;
            caption(pelvis,press?"Таз отрывается":"Таз подкручивается",red,0,true);
            path([pelvis,joint("spine_02")],red);
        }
    }else if(id==="barbell_row"||id==="db_row_one_arm"){
        const base=sideView(pelvis,elbow.x);
        const axis=spine.clone().setX(0).normalize();
        const rel=elbow.clone().sub(base);
        const projection=base.clone().addScaledVector(axis,axis.dot(rel));
        const over=rel.y*axis.z-rel.z*axis.y;
        alert=over>.025;
        dash(base.clone().addScaledVector(axis,-.08),base.clone().addScaledVector(axis,.68));
        path([shoulder,elbow,wrist],alert?red:teal);
        if(alert)path([elbow,projection],red);
        arrow(grip,down);
        readout=alert?"Локоть за спиной":"Спина "+deg(Math.abs(Math.asin(axis.y)*180/Math.PI));
        legend="Вес";
    }else if(id==="leg_curl_lying"||id==="leg_curl_seated"){
        alert=warning&&t>.55;
        path([hip,knee,ankle],teal);
        const direction=ankle.clone().sub(knee).setX(0).normalize();
        const contact=knee.clone().addScaledVector(direction,.31);
        arrow(contact,new V(0,direction.z,-direction.y),.19);
        readout="Сгибание "+deg(180-included(hip,knee,ankle));
        legend="Валик";
        if(alert)caption(hip,"Отрыв таза",red,0,true);
    }else if(id==="bulgarian_split_squat"){
        dash(ankle.clone().setY(.02),ankle.clone().setY(knee.y+.21));
        path([knee,hip,shoulder]);
        arrow(grip,down);
        readout="Наклон "+deg(angle(spine,rail(0)));
        legend="Вес";
    }else if(id==="smith_deadlift"){
        const lumbar=joint("spine_01").setX(wrist.x);
        const onLine=new V(wrist.x,lumbar.y,grip.z);
        dash(new V(wrist.x,shoulder.y+.08,grip.z),grip.clone().setX(wrist.x).addScaledVector(down,.12));
        alert=warning;
        path([shoulder,elbow,wrist],alert?red:teal);
        path([lumbar,onLine],violet);
        arrow(grip,down,.21);
        readout="Плечо "+distanceText(lumbar.distanceTo(onLine))+" у.е.";
        legend="Вес";
    }else{
        const pulley=other&&anchors.pulleyRight?anchors.pulleyRight:anchors.pulley;
        const attachment=other&&anchors.attachmentRight?anchors.attachmentRight:anchors.attachment;
        if(pulley){
            const cable=pulley.clone().sub(attachment);
            dash(attachment,pulley);
            arrow(attachment,cable,Math.min(.28,cable.length()));
            legend="Трос";
            alert=warning&&(id!=="seated_cable_row"||t>.55);
            if(id==="pullover_cable"||id==="cable_crossover"){
                const axis=spine.clone().setX(0);
                const delta=angle(axis,cable.clone().setX(0));
                path([pelvis,neck.clone().addScaledVector(spine,.15)],alert?red:teal);
                path([shoulder,elbow,wrist],alert?red:teal,"line",false);
                readout="Сбоку "+deg(Math.min(delta,180-delta));
            }else{
                path([shoulder,elbow,wrist],alert?red:teal);
                if(id==="seated_cable_row")dash(pelvis,pelvis.clone().addScaledVector(rail(0),.64));
                readout=id==="rear_delt_cable"?"Рука · трос "+deg(angle(cable,shoulder.clone().sub(grip))):"Локоть "+deg(elbowAngle);
            }
        }else{
            alert=id==="upright_row"?elbow.y>shoulder.y+.01:warning&&(t>.58||id==="tbar_row"||id==="pec_deck");
            path([shoulder,elbow,wrist],alert?red:teal);
            readout="Локоть "+deg(elbowAngle);
            if(id==="upright_row"){
                dash(shoulder.clone().setX(-.65),shoulder.clone().setX(.65));
            }
            if(id==="tbar_row"){
                path([anchors.pivot,anchors.handle],ink,"dashed",false);
                arrow(anchors.handle,down);
                legend="Вес";
            }else if(anchors.pivot){
                const pivot=anchors.pivot.clone();
                if(other)pivot.x*=-1;
                const r=grip.clone().sub(pivot);
                const tangent=id==="decline_machine_press"?new V(0,-r.z,r.y)
                    :new V(r.z,0,-r.x).multiplyScalar((id==="pec_deck"?1:-1)*(other?-1:1));
                arrow(grip,tangent,.19);
                legend="Рычаг";
            }else{
                arrow(grip,down,.2);
                legend="Вес";
            }
        }
    }
    return {lines,captions,readout,legend,alert,arms};
}
