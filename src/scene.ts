import * as T from "three";
import {Equipment,PULL_TOP} from "./equipment";
import {SoftwareRenderer} from "./software";
import {poseAt,type Pose} from "./motion";
import {diagram} from "./biomechanics";
export {forearmGuide} from "./biomechanics";
import {Model,job,roles,focusMuscle,type Highlight,type Muscle} from "./model";
import type {Id,Exercise} from "./exercises";

const elem = (id:string)=>document.getElementById(id)!;
const V=T.Vector3;
const clamp=T.MathUtils.clamp;
const rad=T.MathUtils.degToRad;

type Framing = [azimuth:number,elevation:number,height:number,width:number,centerY:number,centerZ:number];
export const views:Record<Id,Framing>={
    curl:[38,8,2.19,1.45,.85,.15],
    pulldown:[117,7,2.28,1.76,.88,.28],
    kickback:[107,7,2.35,2.15,.91,.30],
    extension:[44,12,1.76,1.91,.64,.31],
    bench:[39,23,1.80,2.27,.59,-.05],
    lateral:[5,5,2.16,1.95,.85,.13],
    barbell_row:[112,10,1.96,1.5,.63,.2],tbar_row:[109,14,2.11,2.35,.59,-.35],
    seated_cable_row:[108,9,1.94,2.35,.60,.51],db_row_one_arm:[116,13,1.56,1.32,.47,.18],
    pullover_cable:[105,9,3.12,2.51,1.055,.91],frontal_pulldown:[108,12,2.7,2.18,.87,.61],
    rear_delt_fly:[146,25,2.21,2.11,.79,.12],rear_delt_cable:[139,16,2.38,2.8,.83,.42],
    smith_overhead_press:[53,11,2.38,2.2,.79,.1],db_shoulder_press:[36,10,2.24,1.86,.75,.15],
    upright_row:[25,6,2.26,1.88,.81,.07],pec_deck:[36,29,2.26,2.24,.72,.13],
    cable_crossover:[28,18,2.78,3.23,.92,.4],decline_machine_press:[58,12,2.22,2.14,.74,.18],
    db_bench_press:[49,19,1.88,2.18,.51,-.03],leg_curl_seated:[112,8,1.93,2.05,.65,.33],
    leg_curl_lying:[105,14,1.85,2.39,.64,.02],squat:[62,4,2.26,1.88,.80,.0],
    leg_press:[76,4,2.25,2.49,.78,.04],hack_squat:[81,4,2.52,2.60,1.02,-.25],
    bulgarian_split_squat:[68,5,2.23,1.75,.81,-.16],smith_deadlift:[54,6,2.52,1.75,.91,.0]
};
const details: Record<Id,[number,number,number]>={
    curl:[41,7,.74], pulldown:[153,4,.92],kickback:[138,5,.82],
    extension:[44,23,.86],bench:[21,68,.89], lateral:[69,9,.68],
    barbell_row:[122,50,.95],tbar_row:[128,53,.95],seated_cable_row:[149,14,1],
    db_row_one_arm:[120,49,.92],pullover_cable:[134,27,.98],frontal_pulldown:[153,9,.97],
    rear_delt_fly:[139,16,.68],rear_delt_cable:[139,13,.72],smith_overhead_press:[42,9,.75],
    db_shoulder_press:[48,8,.76],upright_row:[62,10,.75],pec_deck:[18,12,.94],
    cable_crossover:[27,-8,.96],decline_machine_press:[32,16,.88],db_bench_press:[19,63,.92],
    leg_curl_seated:[128,-25,.9],leg_curl_lying:[127,52,.9],squat:[57,13,.93],
    leg_press:[59,27,.94],hack_squat:[58,18,.94],bulgarian_split_squat:[55,9,.96],
    smith_deadlift:[124,15,.93]
};
class Orbit {
    camera=new T.OrthographicCamera(-1,1,1,-1,.01,16);
    yaw=0; pitch=0; zoom=1;
    reset(){this.yaw=0;this.pitch=0;this.zoom=1}
    set(az:number,el:number,center:T.Vector3,height:number,aspect:number){
        const cam=this.camera, yaw=rad(az+this.yaw),pitch=rad(clamp(el+this.pitch,-84,86));
        const h=height/this.zoom;
        cam.top=h/2;cam.bottom=-cam.top;cam.right=h*aspect/2;cam.left=-cam.right;
        cam.position.setFromSphericalCoords(6,Math.PI/2-pitch,yaw).add(center);
        cam.lookAt(center);cam.updateProjectionMatrix();cam.updateMatrixWorld();
    }
}

class Surface {
    private gl?:T.WebGLRenderer;
    private sw?:SoftwareRenderer;
    private h=0;
    constructor(private canvas:HTMLCanvasElement){
        const context=canvas.getContext("webgl2",{alpha:true,antialias:true,depth:true});
        if(context){
            const gl=this.gl=new T.WebGLRenderer({canvas,context,alpha:true,antialias:true});
            gl.setClearColor(0,0); gl.autoClear=false;
        }else this.sw=new SoftwareRenderer(canvas);
    }
    get software(){return !!this.sw}
    begin(w:number,h:number){
        this.h=h;
        const gl=this.gl;
        if(gl){
            if(this.canvas.width!==w||this.canvas.height!==h)gl.setSize(w,h,false);
            gl.setScissorTest(false);gl.clear();gl.setScissorTest(true);
        }else this.sw!.begin(w,h);
    }
    draw(scene:T.Scene,cam:T.OrthographicCamera,x:number,w:number){
        if(this.gl){
            this.gl.setViewport(x,0,w,this.h);this.gl.setScissor(x,0,w,this.h);
            this.gl.render(scene,cam);
        }else this.sw!.render(scene,cam,x,0,w,this.h);
    }
    end(){this.sw?.end()}
}

/** SVG overlay for both WebGL and the software renderer. Reuse elements when stepping. */
class Guides {
    private layer=elem("guide-layer");
    private controls=elem("guide-controls");
    private button=elem("guide-switch");
    private key=elem("guide-key");
    private readout=elem("deviation");
    private legend=elem("force-name");
    private panel=elem("tech");
    private drawing=elem("diagram");
    private labels=elem("biomechanics");
    private enabled=true;
    private strokes:SVGPathElement[]=[];
    private dots:SVGCircleElement[]=[];
    private tags:HTMLSpanElement[]=[];

    select(id:Id){
        this.controls.hidden=["curl","kickback","lateral","extension"].includes(id);
        this.layer.hidden=this.controls.hidden||!this.enabled;
        this.labels.hidden=this.layer.hidden;
        this.key.hidden=!this.enabled;
        this.button.setAttribute("aria-pressed",String(this.enabled));
        this.panel.dataset.levers=String(["squat","leg_press","hack_squat"].includes(id));
        this.panel.dataset.diagram=String(!["pulldown","bench","db_bench_press","smith_overhead_press","db_shoulder_press"].includes(id));
    }
    toggle(id:Id){
        this.enabled=!this.enabled;
        this.select(id);
    }
    draw(camera:T.Camera,width:number,height:number,joints:Model["joints"],
         exercise:Exercise,amount:number,pose:Pose,anchor:T.Vector3){
        if(this.layer.hidden)return;
        if(exercise.id==="pulldown")pose.anchors={attachment:anchor,pulley:new V(...PULL_TOP)};
        const data=diagram(exercise,amount,pose,joints,camera.position.x<0);
        if(this.readout.textContent!==data.readout)this.readout.textContent=data.readout;
        if(this.legend.textContent!==data.legend)this.legend.textContent=data.legend;
        this.panel.classList.toggle("deviates",data.alert);
        const project=(v:T.Vector3)=>{
            const p=v.clone().project(camera);
            return {x:(p.x+1)*width/2,y:(1-p.y)*height/2};
        };
        const ns="http://www.w3.org/2000/svg";
        let dotIndex=0;
        data.lines.forEach(({points,color,kind,dots},i)=>{
            let line=this.strokes[i];
            if(!line){
                line=document.createElementNS(ns,"path");
                this.drawing.prepend(line);this.strokes.push(line);
            }
            line.style.display="";
            line.setAttribute("stroke",color);
            line.setAttribute("stroke-width",kind==="dashed"?"1.8":"3");
            line.setAttribute("stroke-dasharray",kind==="dashed"?"4 4":"none");
            line.setAttribute("marker-end",kind==="arrow"?"url(#force-tip)":"none");
            const coords=points.map(point=>{
                const {x,y}=project(point);
                if(dots){
                    let dot=this.dots[dotIndex++];
                    if(!dot){
                        dot=document.createElementNS(ns,"circle");
                        dot.setAttribute("r","3.8");this.drawing.append(dot);this.dots.push(dot);
                    }
                    dot.style.display="";
                    dot.setAttribute("cx",x.toFixed(2));dot.setAttribute("cy",y.toFixed(2));
                    dot.setAttribute("fill",color);
                }
                return x.toFixed(2)+" "+y.toFixed(2);
            });
            line.setAttribute("d","M"+coords.join("L"));
        });
        for(let i=data.lines.length;i<this.strokes.length;i++)this.strokes[i].style.display="none";
        for(let i=dotIndex;i<this.dots.length;i++)this.dots[i].style.display="none";
        // Keep labels on consistent sides if the knee crosses the hip in screen space.
        const reverse=camera.position.x<0;
        data.captions.forEach(({point,text,color,edge,warning},i)=>{
            let tag=this.tags[i];
            if(!tag){tag=document.createElement("span");this.labels.append(tag);this.tags.push(tag)}
            tag.hidden=false;
            if(tag.textContent!==text)tag.textContent=text;
            tag.classList.toggle("warning",warning);
            tag.style.color=color;
            const pos=project(point);
            const left=reverse?-edge:edge;
            const w=warning?154:edge<0?114:95;
            const shift=width<370?8:12;
            // The diagonal reaction force passes below the knee. Leave the segment unobstructed.
            const machineKnee=edge<0 && exercise.id!=="squat";
            const offsetX=machineKnee?-w/2:left<0?-w-shift:shift;
            const offsetY=machineKnee?-47:edge<0?8:exercise.id==="leg_press"?-9:-32;
            const x=warning?(width-w)/2:clamp(pos.x+offsetX,5,width-w-5);
            const y=warning?height-92:clamp(pos.y+offsetY,56,height-(data.alert?126:98));
            tag.style.width=w+"px";
            tag.style.textAlign="center";
            tag.style.transform="translate("+x+"px,"+y+"px)";
        });
        for(let i=data.captions.length;i<this.tags.length;i++)this.tags[i].hidden=true;
    }
}

export class Studio {
    private scene=new T.Scene();
    private model=new Model();
    private equipment=new Equipment();
    private guides=new Guides();
    private stage=elem("stage");
    private panels=[elem("tech"),elem("detail")];
    private canvas=elem("world") as HTMLCanvasElement;
    private surface=new Surface(this.canvas);
    private orbits=[new Orbit(),new Orbit()];
    private active!: Highlight;
    private sun=new T.DirectionalLight(0xfff9f5,2.07);
    private rim=new T.DirectionalLight(0xffffff,1.38);
    private focus=false;
    private marks=false;
    private annotation=elem("tag");
    private line=document.querySelector<SVGPathElement>("#lines path")!;
    private dot=document.querySelector<SVGCircleElement>("#lines circle")!;
    private panelW=[0,0];
    private panelH=0;
    private shadow=document.createElement("div");
    ready=false;
    dirty=true;
    onPick:(m:Muscle)=>void=()=>{};
    get software(){return this.surface.software}
    async init(){
        await this.model.load();
        this.scene.add(this.model.group,this.equipment.group,new T.HemisphereLight(0xffffff,0xc7d0de,1.53),this.sun,this.rim);
        this.shadow.className="shadow";
        this.panels[0].prepend(this.shadow);
        this.panels.forEach((el,i)=>this.interactions(el,i));
        const observer=new ResizeObserver(()=>this.resize());
        observer.observe(this.stage);
        this.panels.forEach(el=>observer.observe(el));
        this.canvas.addEventListener("webglcontextrestored",()=>{this.dirty=true});
        this.ready=true;
    }
    resize(){
        this.panelW=this.panels.map(el=>el.offsetWidth);
        this.panelH=this.stage.clientHeight;
        this.dirty=true;
    }
    select(s:Highlight,focus:boolean,marks:boolean,reset=false){
        this.active=s;this.model.paint(s);this.dirty=true;
        this.guides.select(s.exercise.id);
        this.focus=focus;this.marks=marks;
        if(reset)this.orbits.forEach(o=>o.reset());
        this.panels[1].style.setProperty("--selected",roles[job(s.exercise,s.muscle)?.role]??"#0d9c9b");
    }
    resetDetail(){this.orbits[1].reset();this.dirty=true}
    toggleGuides(){this.guides.toggle(this.active.exercise.id);this.dirty=true}
    private apply(exercise:Exercise,amount:number,variant=exercise.variant?.id??"default"){
        const pose=poseAt(exercise.id,amount,variant,exercise.execution?.id);
        this.model.pose(pose);
        this.equipment.update(exercise.id,pose,this.model.joints,variant,exercise.execution?.id);
        this.scene.updateMatrixWorld(true);
        return pose;
    }
    private technique(e:Exercise,aspect:number){
        const [az,el,h,w,y,z]=views[e.id];
        const center=new V(0,y,z);
        let height=Math.max(h,w/aspect);
        // Use a common framing for all variants, with room for the guide controls.
        if(e.id==="bench"){
            center.y=.635;
            height=Math.max(height,2.57);
        }
        if(e.id==="pulldown"){
            center.y=.825;
            height=Math.max(height,2.49);
        }
        this.orbits[0].set(az,el,center,height,aspect);
        if(e.id==="bench" && this.panelW[0]<435){
            // Keep the near plate and its arrow to the left of the zoom buttons.
            const cam=this.orbits[0].camera;
            const inset=(cam.right-cam.left)*.116;
            cam.left+=inset;cam.right+=inset;
            cam.updateProjectionMatrix();
        }
        this.model.show(0);
        this.equipment.group.visible=true;
    }
    private light(camera:T.Camera){
        this.sun.position.set(-3,5,4).applyQuaternion(camera.quaternion);
        this.rim.position.set(2,2,-3).applyQuaternion(camera.quaternion);
    }
    frame(amount:number,playing:boolean){
        const state=this.active;
        const widths=this.panelW,height=this.panelH;
        const width=widths[0]+widths[1];
        if(!this.ready||!width||!height)return;
        this.dirty=false;
        const pose=this.apply(state.exercise,amount);
        const scale=this.software? Math.min(playing?1.28:1.65,Math.sqrt(1600000/(width*height))) :
            Math.min(2.25,Math.max(1.25,devicePixelRatio));
        const w=Math.round(scale*width);
        this.surface.begin(w,Math.round(scale*height));
        const stop=Math.round(scale*widths[0]);
        if(widths[0]){
            const cam=this.orbits[0].camera;
            this.technique(state.exercise,widths[0]/height);
            this.light(cam);
            this.surface.draw(this.scene,cam,0,stop);
            this.guides.draw(cam,widths[0],height,this.model.joints,state.exercise,amount,pose,this.equipment.pullAnchor);
            const [,,,,,z]=views[state.exercise.id];
            const floor=new V(0,0,z).project(cam);
            this.shadow.style.top=(1-floor.y)*50+"%";
            this.shadow.style.width=Math.round(height*1.25/(cam.top-cam.bottom))+"px";
        }
        if(widths[1]){
            this.detail(widths[1],height);
            this.light(this.orbits[1].camera);
            this.surface.draw(this.scene,this.orbits[1].camera,stop,w-stop);
        }
        this.surface.end();
    }
    private detail(w:number,h:number){
        const {exercise,mode,muscle,hidden}=this.active;
        const {center,box,marks}=this.model.bounds(muscle);
        const orbit=this.orbits[1];
        const side=muscle.side==="left"?1:-1;
        const [az,el,span]=details[exercise.id];
        const first=muscle.base===focusMuscle(exercise).base;
        const solo=mode==="solo";
        let yaw=az*side, pitch=el, size=span;
        const aim=center.clone();
        if(exercise.execution?.id==="bent")pitch=58;
        if(exercise.group==="Спина"&&/^(biceps|brachialis)/.test(muscle.base)){yaw=50*side;pitch=12}
        if(exercise.group==="Плечи"&&muscle.base==="trapezius_upper")yaw=132*side;
        if(exercise.group==="Ноги"||exercise.group==="Ягодицы"){
            if(/^(gluteus|erector|biceps_femoris|semiten|semimem|gastrocnemius)/.test(muscle.base)){
                yaw=132*side;
                if(exercise.id==="leg_press"||exercise.id==="hack_squat")pitch=-12;
                if(exercise.id==="leg_curl_seated")pitch=-25;
            }
            if(muscle.base.startsWith("adductor")){yaw=-18*side;pitch=2}
        }
        if(exercise.id==="extension" && muscle.base.startsWith("gastrocnemius")){
            yaw=119*side;pitch=-14;size=.71;
        }
        if(exercise.id==="bench" && exercise.variant?.id==="incline")pitch=40;
        if(muscle.base==="trapezius_upper" && exercise.id==="lateral")yaw=139*side;
        if(this.focus||solo){
            if(!first){
                const p=center.clone().sub(this.model.joints.thigh_l.getWorldPosition(new V())).applyQuaternion(this.model.joints.root.quaternion.clone().invert());
                const posterior=/glute|latissimus|rhomboid|trapezius|triceps|infraspinatus|teres_|posterior|femoris_long|femoris_short|semitend|semimem|spinae|soleus|gastrocnemius|splenius/.test(muscle.base);
                yaw=(posterior?148:38)*side;
                pitch=exercise.id==="bench"?(posterior?-65:65):(p.y<0&&exercise.id==="extension"?22:8);
            }
            if(this.marks&&marks.length===2){
                marks.forEach(m=>box.expandByPoint(m));
                box.getCenter(aim);
            }
            size=clamp(box.getSize(new V()).length()*(solo?1.55:2.1),.34,1.28);
        }else{
            if(exercise.id==="curl")aim.add(new V(-.053*side,.01,0));
            if(exercise.id==="lateral")aim.add(new V(-.05*side,-.03,0));
            if(exercise.id==="pulldown")aim.x*=.38;
            if(["bench","db_bench_press","pec_deck","cable_crossover","decline_machine_press"].includes(exercise.id))aim.x*=.42;
        }
        orbit.set(yaw,pitch,aim,size*Math.max(1,.84*h/w),w/h);
        this.equipment.group.visible=false;
        this.model.show(1);
        const visible=!hidden.has(muscle.cell)&&!this.marks&&(mode!=="work"||job(exercise,muscle));
        const pt=center.project(orbit.camera);
        const dx=(pt.x+1)*w/2,dy=(1-pt.y)*h/2;
        const hideTag=!visible||dx<0||dy<0||dx>w||dy>h;
        this.annotation.hidden=hideTag;
        elem("lines").style.display=hideTag?"none":"";
        if(!hideTag){
            const tw=this.annotation.offsetWidth,th=this.annotation.offsetHeight;
            const onLeft=dx>=w*.49;
            const tx=onLeft?15:w-tw-18;
            const ty=clamp(dy-h*.225-th/2,64,Math.max(h-th-70,64));
            const x1=tx+(onLeft?tw:0),y1=ty+th/2;
            this.annotation.style.transform="translate("+tx+"px,"+ty+"px)";
            this.line.setAttribute("d",["M",dx,dy,"L",x1+(onLeft?13:-13),y1,"H",x1].join(" "));
            this.dot.setAttribute("cx",String(dx));this.dot.setAttribute("cy",String(dy));
        }
        elem("pins").hidden=!this.marks;
        if(this.marks) marks.forEach((p,i)=>{
            const v=p.project(orbit.camera);
            const label=elem("pins").children[i] as HTMLElement;
            label.style.left=(1+v.x)*w/2+"px";label.style.top=((1-v.y)*h/2+24)+"px";
        });
    }
    private interactions(el:HTMLElement,i:number){
        const orbit=this.orbits[i],pts=new Map<number,T.Vector2>();
        let start=new T.Vector2(),drag=false,dist=0;
        const distance=()=>{const [a,b]=[...pts.values()];return a.distanceTo(b)};
        const zoom=(n:number)=>{orbit.zoom=clamp(orbit.zoom*n,.52,3.8);this.dirty=true};
        const hit=(e:Event)=>(e.target as Element).closest("button,.switch,.control");
        el.addEventListener("pointerdown",e=>{
            if(hit(e))return;
            el.setPointerCapture(e.pointerId);
            const p=new T.Vector2(e.clientX,e.clientY);
            pts.set(e.pointerId,p);
            if(pts.size===1){drag=false;start=p.clone()}
            else{drag=true;dist=distance()}
        });
        el.addEventListener("pointermove",e=>{
            const p=pts.get(e.pointerId);if(!p)return;
            const dx=e.clientX-p.x,dy=e.clientY-p.y;
            p.set(e.clientX,e.clientY);
            if(pts.size===2){
                const next=distance();zoom(next/Math.max(1,dist));dist=next;
            }else if(drag||p.distanceTo(start)>4){
                drag=true;orbit.yaw-=dx*.52;orbit.pitch=clamp(orbit.pitch+dy*.41,-135,135);this.dirty=true;
            }
        });
        el.addEventListener("pointerup",e=>{
            if(!pts.delete(e.pointerId)||drag)return;
            const r=el.getBoundingClientRect();
            const m=this.model.pickMuscle((e.clientX-r.left)*2/r.width-1,1-(e.clientY-r.top)*2/r.height,orbit.camera,i);
            if(m)this.onPick(m);
        });
        el.addEventListener("lostpointercapture",e=>pts.delete(e.pointerId));
        el.addEventListener("wheel",e=>{
            if(hit(e)||e.ctrlKey)return;
            e.preventDefault();zoom(Math.exp(clamp(-e.deltaY*.0014,-.28,.28)));
        },{passive:false});
        el.querySelectorAll<HTMLButtonElement>("[data-action]").forEach(b=>{
            b.onclick=()=>{
                if(b.dataset.action==="home"){orbit.reset();this.dirty=true}
                else zoom(b.dataset.action==="in"?1.22:1/1.22);
            };
        });
    }
}
