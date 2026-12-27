import {
    createIcons,createElement, ListFilter, CircleHelp, BookOpen, X, List, NotebookText, PersonStanding,
    Maximize2, Minimize2, Plus, Minus, RotateCcw, Rotate3d, Layers, Pause, Play, SkipBack,
    ChevronDown, Search, EyeOff, Eye, MapPin, Check, Ruler, TriangleAlert
} from "lucide";
import {anatomy,sources} from "./anatomy";
import {exercises,noteFor,resolveVariant,type Exercise} from "./exercises";
import {muscles,muscleFor,focusMuscle,job,type Highlight,type Muscle,type Mode} from "./model";
import {Studio} from "./scene";

const $=<T extends HTMLElement=HTMLElement>(id:string)=>document.getElementById(id) as T;
const buttons=(selector:string)=>[...document.querySelectorAll<HTMLButtonElement>(selector)];
const press=(b:HTMLElement,active:boolean)=>b.setAttribute("aria-pressed",String(active));
const player=$("player"),modal=$<HTMLDialogElement>("modal"),seek=$<HTMLInputElement>("seek");
const small=window.matchMedia("(max-width:760px)");
const reduced=window.matchMedia("(prefers-reduced-motion:reduce)");
const state:Highlight={exercise:exercises[0],muscle:muscleFor("biceps_brachii_long"),mode:"all",hidden:new Set()};
let studio:Studio,showPins=false,focus=false,playing=!reduced.matches,speed=1,progress=.21,lastPhase=-1;
let previous=0;
let automaticLayers=true;
const deepMuscles=new Set(["brachialis","vastus_intermedius","gluteus_minimus","rhomboids",
    "triceps_medial","supraspinatus","flexor_digitorum_profundus","erector_spinae","adductor_magnus"]);
const phaseButtons=buttons("#phase-labels button");
const names:Record<string,string>={
    biceps_brachii_long:"Бицепс · длинная головка",biceps_brachii_short:"Бицепс · короткая головка",
    pectoralis_major_sternocostal:"Большая грудная · грудино-рёберная часть", deltoid_lateral:"Средняя дельта",
    latissimus_dorsi:"Широчайшая мышца",rectus_femoris:"Прямая мышца бедра",
    pectoralis_major_clavicular:"Большая грудная · верх",trapezius_middle:"Трапеция · середина",
    trapezius_upper:"Трапеция · верх",gastrocnemius_medial:"Икроножная · внутренняя головка",
    gastrocnemius_lateral:"Икроножная · наружная головка"
};
function describeMuscle(muscle:Muscle,exercise:Exercise,phase:number){
    const work=job(exercise,muscle);
    return {info:anatomy[muscle.base],role:work?.role,action:work?.phases[phase]??
        "Эта мышца не выделена среди основных участников выбранного упражнения."};
}
function showModal(title:string,content:string){
    modal.querySelector("h2")!.textContent=title;
    modal.querySelector(".content")!.innerHTML=content;
    modal.showModal();modal.scrollTop=0;
}
function instruction(){
    const e=state.exercise;
    const heading=e.variant?"<h3>"+e.variant.label+(e.execution?" · "+e.execution.label:"")+"</h3>":"";
    const intro=heading+"<p>"+noteFor(e)+"</p>";
    showModal(e.title,intro+["Исходное положение",...e.phases,"На что обратить внимание"].map((h,i)=>
        "<h3>"+h+"</h3><p>"+[e.setup,...e.cues,e.mistake][i]+"</p>").join("")+
        '<button class="outline" id="review">Разобрать в замедлении</button>');
    $("review").onclick=()=>{modal.close();setView(0);setSpeed(.5);setProgress(0);setPlaying(true)};
}
function help(){
    showModal("Как пользоваться",`
        <h3>Сравни два ракурса</h3><p>Слева показано движение со снарядом, справа — та же фаза крупным планом. На телефоне переключайся между «Техникой» и «Анатомией».</p>
        <h3>Сравни технику</h3><p>Останови повторение и переключи вариант над моделью, чтобы сравнить одно и то же положение. Значок предупреждения отмечает разбор ошибки. У разведений на заднюю дельту и тяги в Смите можно менять исполнение, сохраняя выбранную технику.</p>
        <h3>Прочитай направляющие</h3><p>В жимах и тяге верхнего блока цветной отрезок соединяет локоть и запястье. Пунктир показывает контрольную линию. Подпись внизу поясняет, какой угол ты видишь. Синяя стрелка показывает направление сопротивления или реакции опоры. Длина стрелки условная.</p>
        <p>Красным отмечен разбираемый момент ошибки. В приседе, жиме ногами и Гакке бирюзовая линия показывает плечо силы до колена, фиолетовая — до тазобедренного сустава. Сравнивай длины по числам, особенно при повороте модели. Кнопка «Направляющие» выключает линии.</p>
        <h3>Поверни и приблизь</h3><p>Перетаскивай модель, чтобы её вращать. Для масштаба используй два пальца, колёсико мыши или кнопки «+» и «−». Круговая стрелка возвращает начальный ракурс.</p>
        <h3>Выбери мышцу</h3><p>Коснись мышцы или её названия в списке. Нажатие на подпись в кадре откроет карточку. Можно скрывать мышцы по очереди, оставлять только работающие или изолировать одну на скелете. Кнопка «Все мышцы» в 3D-виде восстанавливает слои.</p>
        <h3>Посмотри обе фазы</h3><p>Перемещай ползунок, нажимай на название фазы или меняй скорость. Пробел запускает и останавливает повторение. Пауза в плеере просто фиксирует кадр.</p>
        <h3>Что означают цвета</h3><p>Красным показаны основные мышцы, оранжевым — помогающие, синим — стабилизирующие. Фиолетовый показывает растяжение икроножной при разгибании ног со стопой на себя. Бирюзовый отмечает выбранную мышцу вне этого списка. Маркеры на скелете показывают примерные ориентиры.</p>`);
}
function references(){
    const links=(items:{title:string;url:string}[])=>items.map(l=>'<a target="_blank" rel="noopener noreferrer" href="'+l.url+'">'+l.title+'</a>').join("");
    showModal("Источники",`<h3>${state.exercise.title}</h3>${links(state.exercise.links)}
        <hr><h3>Анатомия и движение</h3>
        <p>Варианты техники основаны на предоставленном конспекте разборов Никифорова. Подсветка показывает роль мышцы в выбранном движении. Изменение цвета при смене варианта обозначает учебный акцент. Модель не измеряет активность мышц или силу сокращения.</p>
        ${links(sources)}<hr><h3>3D-модель и лицензии</h3>
        <p>human-muscle-rig © 2026 Robin Neubauer, licensed under CC BY 4.0. Adapted from BodyParts3D, © The Database Center for Life Science licensed under CC Attribution 4.0 International.</p>
        <p>Версия 1.1.1. Для атласа добавлены движения, тренажёры, цветовая разметка и русские описания.</p>
        ${links([{title:"human-muscle-rig 1.1.1",url:"https://github.com/robin38n/human-muscle-rig/releases/tag/v1.1.1"},
          {title:"BodyParts3D",url:"https://dbarchive.biosciencedbc.jp/en/bodyparts3d/"},
          {title:"Creative Commons BY 4.0",url:"https://creativecommons.org/licenses/by/4.0/"},
          {title:"Three.js, Lucide, Manrope",url:"./licenses.txt"}])}`);
}
function browse(){
    showModal("Атлас мышц",'<input type="search" placeholder="Название на русском или латыни" aria-label="Найти мышцу"><div id="results"></div>');
    const input=modal.querySelector("input")!;
    const norm=(t:string)=>t.toLowerCase().replaceAll("ё","е");
    const items=muscles.filter(m=>m.side==="left").sort((a,b)=>anatomy[a.base].name.localeCompare(anatomy[b.base].name,"ru"));
    function filter(){
        const list=$("results");list.replaceChildren();
        for(const m of items){
            const name=anatomy[m.base].name;
            if(!norm(name+" "+m.latin).includes(norm(input.value.trim())))continue;
            const btn=document.createElement("button");
            btn.innerHTML=name+"<small>"+m.latin+"</small>";
            btn.onclick=()=>{
                modal.close();
                const selected=state.exercise.work[m.base+"_r"]?muscleFor(m.base+"_r"):m;
                selectMuscle(selected,true,true);
            };
            list.append(btn);
        }
        if(!list.firstChild)list.textContent="Совпадений нет. Попробуй часть названия.";
        modal.scrollTop=0;
    }
    input.oninput=filter;filter();input.focus();
}
function setView(i:number){
    player.classList.toggle("anatomy-tab",i===1);
    buttons("#views button").forEach((b,j)=>press(b,i===j));
    studio.resize();
}
function expand(id:string){
    const open=!player.classList.contains("big");
    player.classList.remove("tech","detail","big");
    if(open)player.classList.add("big",id);
    buttons(".grow").forEach((b,i)=>{
        b.replaceChildren(createElement(open?Minimize2:Maximize2));
        b.title=open?"Свернуть":"Развернуть "+(i?"анатомию":"технику");
        b.setAttribute("aria-label",b.title);
    });
    studio.resize();
}
function navToSelection(){
    const current=document.querySelector<HTMLElement>("#choices [aria-current=true]");
    if(!current||!current.offsetHeight)return;
    const nav=$("choices");
    const offset=current.getBoundingClientRect().top-nav.getBoundingClientRect().top;
    if(offset<0||offset+current.offsetHeight>nav.clientHeight)nav.scrollTop+=offset-42;
}
function toggleList(open:boolean){
    $("library").classList.toggle("open-lib",open);
    document.querySelector<HTMLElement>(".scrim")!.hidden=!open;
    $("list").setAttribute("aria-expanded",String(open));
    if(open){
        $("close-lib").focus();
        navToSelection();
    }
}
function refresh(reset=false){
    const m=state.muscle,info=anatomy[m.base];
    const hidden=state.hidden.has(m.cell);
    $("muscle-name").textContent=info.name;
    $("latin").textContent=m.latin+" · "+(m.side==="left"?"слева":"справа");
    $("tag").replaceChildren(document.createElement("b"),document.createElement("small"));
    $("tag").firstElementChild!.textContent=names[m.base]??info.name;
    $("function").textContent=info.action;
    $("origin").textContent=info.origin;
    $("insertion").textContent=info.insertion;
    $("hide").replaceChildren(createElement(hidden?Eye:EyeOff),document.createElement("span"));
    $("hide").lastChild!.textContent=hidden?"Показать":"Скрыть";
    $("hide").title=hidden?"Показать мышцу":"Скрыть мышцу";
    $("hide").setAttribute("aria-label",$("hide").title);
    $("mark").hidden=m.marks.length!==2;
    press($("mark"),showPins);
    buttons("#layers button").forEach(b=>press(b,b.dataset.mode===state.mode));
    buttons("#work-list button").forEach(b=>press(b,b.dataset.key===m.base||b.dataset.key===m.id));
    studio.select(state,focus,showPins,reset);
    lastPhase=-1;setProgress(progress);
}
function selectMuscle(m:Muscle,fromList:boolean,isolate=false){
    automaticLayers=false;
    const prev=state.muscle;
    state.muscle=m;state.hidden.delete(m.cell);
    showPins=false;
    if(isolate||fromList&&deepMuscles.has(m.base)){
        state.mode="solo";
    }else if(state.mode==="work"&&!job(state.exercise,m))state.mode="all";
    if(fromList||prev.id!==m.id){
        focus=true;studio.resetDetail();
    }
    if(fromList){
        setView(1);
        if($("stage").getBoundingClientRect().top<0)player.scrollIntoView({block:"start",behavior:"smooth"});
    }
    refresh();
}
function setMode(mode:Mode){
    automaticLayers=false;
    state.mode=mode;showPins=false;state.hidden.clear();
    if(mode==="work"&&!job(state.exercise,state.muscle))state.muscle=focusMuscle(state.exercise);
    focus=mode==="solo"||state.muscle.base!==focusMuscle(state.exercise).base;
    studio.resetDetail();refresh();
}
function chooseVariant(base:Exercise,id:string,reset=false,executionId?:string){
    const e=resolveVariant(base,id,executionId);
    // Keep a muscle the user is explicitly inspecting when it is shared by both variants.
    const keep=!reset && (focus||showPins||state.mode==="solo") && job(e,state.muscle);
    state.exercise=e;
    if(!keep){
        state.muscle=focusMuscle(e);
        if(automaticLayers)state.mode=deepMuscles.has(state.muscle.base)?"work":"all";
        state.hidden.delete(state.muscle.cell);
        showPins=false;
        focus=state.mode==="solo";
    }
    buttons("#executions button").forEach(b=>press(b,b.dataset.execution===e.execution?.id));
    buttons("#variants button").forEach(b=>press(b,b.dataset.variant===e.variant?.id));
    for(const note of $("variant-note").querySelectorAll("span")){
        const active=note.dataset.variant===e.variant?.id && note.dataset.execution===e.execution?.id;
        note.setAttribute("aria-hidden",String(!active));
    }
    const summary=forceMethods[e.id];
    $("mechanics-info").hidden=!summary;
    $("force-method").textContent=summary??"";
    $("stretch-key").hidden=!Object.values(e.work).some(w=>w.role==="stretch");
    phaseButtons.forEach((b,i)=>b.textContent=e.phases[i]);
    const list=$("work-list");list.replaceChildren();
    for(const [key,work] of Object.entries(e.work)){
        const muscle=muscleFor(key),b=document.createElement("button");
        b.dataset.key=key;b.className=work.role;
        b.textContent=anatomy[muscle.base].name+(/_[lr]$/.test(key)?(key.endsWith("_l")?" · слева":" · справа"):"");
        b.append(createElement(Check));
        b.onclick=()=>selectMuscle(muscle,true);
        list.append(b);
    }
    refresh(reset);
}
const forceMethods:Partial<Record<Exercise["id"],string>>={
    squat:"Вертикаль проходит через гриф. Сравни положение таза и колена по отношению к ней при разном наклоне корпуса.",
    leg_press:"Спинка и направляющие расположены почти под прямым углом. Стартовый угол бедра зависит ещё и от высоты стоп и сгибания коленей. В строке ТБС из текущего угла сгибания в тазобедренном суставе вычитается стартовый. Разность показывает, на сколько градусов бедро согнулось за время опускания. Для сравнения вектор реакции платформы направлен от стопы к опоре у крестца. Это учебное допущение. В реальном тренажёре направление зависит от позы и взаимодействия стоп с платформой.",
    hack_squat:"Синяя стрелка показывает расчётное направление реакции площадки. При высокой постановке серый пунктир идёт по нормали к площадке, а охристый отрезок вдоль неё показывает составляющую трения. Их соотношение на реальном тренажёре зависит от опоры."
};
function exercise(e:Exercise){
    automaticLayers=true;
    state.mode="all";state.hidden.clear();progress=.21;
    $("title").textContent=e.title;
    document.title=e.short+" · Анатомия движения";
    buttons("#choices button").forEach(b=>b.setAttribute("aria-current",String(b.dataset.id===e.id)));
    const variants=$("variants"),notes=$("variant-note");
    const executions=$("executions");
    executions.replaceChildren();
    executions.hidden=!e.executions?.length;
    for(const item of e.executions??[]){
        const button=document.createElement("button");
        button.dataset.execution=item.id;
        button.textContent=item.label;
        button.title=item.note??item.label;
        button.onclick=()=>chooseVariant(e,state.exercise.variant?.id??"default",false,item.id);
        executions.append(button);
    }
    variants.replaceChildren();
    variants.hidden=(e.variants?.length??0)<2;
    variants.dataset.count=String(e.variants?.length??0);
    $("comparison").hidden=!e.variants?.length&&!e.note;
    $("comparison-controls").hidden=variants.hidden&&executions.hidden;
    for(const variant of e.variants??[]){
        const button=document.createElement("button");
        button.dataset.variant=variant.id;
        if(variant.id.startsWith("error_")){
            button.className="error-variant";
            if(!variant.label.startsWith("Ошибка"))button.setAttribute("aria-label","Ошибка · "+variant.label);
            button.append(createElement(TriangleAlert));
        }
        button.append(variant.label);
        button.onclick=()=>{if(state.exercise.variant?.id!==variant.id)chooseVariant(e,variant.id,false,state.exercise.execution?.id)};
        variants.append(button);
    }
    // All captions share a grid cell, reserving the same height for every paused comparison.
    notes.replaceChildren();
    for(const variant of e.variants??[undefined]){
        for(const execution of e.executions??[undefined]){
            const note=document.createElement("span");
            if(variant)note.dataset.variant=variant.id;
            if(execution)note.dataset.execution=execution.id;
            note.textContent=noteFor({...e,variant,execution});
            notes.append(note);
        }
    }
    chooseVariant(e,"default",true);
    toggleList(false);
}
function setProgress(n:number){
    progress=n;
    seek.value=String(Math.round(n*1000));
    seek.style.setProperty("--p",(100*n)+"%");
    const phase=n<.5?0:1;
    if(phase!==lastPhase){
        lastPhase=phase;
        const d=describeMuscle(state.muscle,state.exercise,phase);
        const shortening=phase===(state.exercise.effort??0);
        const role=d.role;
        const label=role==="stabilizer"?"Стабилизирует":
            role==="stretch"?(phase===0?"Растягивается":"Натяжение уменьшается"):
            role==="primary"?(shortening?"Укорачивается":"Удлиняется"):
            role==="assist"?"Помогает":"";
        $("tag").lastElementChild!.textContent=label;
        $("current").textContent=state.exercise.phases[phase];
        $("action").textContent=d.action;
        $("cue").textContent=state.exercise.cues[phase];
        phaseButtons.forEach((b,i)=>b.setAttribute("aria-current",String(i===phase)));
    }
    seek.setAttribute("aria-valuetext",state.exercise.phases[phase]+", "+Math.round(n*100)+"% повторения");
    studio.dirty=true;
}
function setPlaying(play:boolean){
    playing=play;previous=0;studio.dirty=true;
    const b=$("play");
    b.replaceChildren(createElement(play?Pause:Play));
    b.title=play?"Пауза":"Воспроизвести";
    b.setAttribute("aria-label",b.title);
}
const speeds=[.25,.5,.75,1,1.5];
function speedMenu(show:boolean){
    $("speed-menu").hidden=!show;
    $("speed").setAttribute("aria-expanded",String(show));
}
function setSpeed(n:number){
    speed=n;
    $("speed").firstElementChild!.textContent=String(n).replace(".",",")+"×";
    buttons("#speed-menu button").forEach((b,i)=>b.setAttribute("aria-current",String(n===speeds[i])));
    speedMenu(false);
}
function controls(){
    $("instruction").onclick=instruction;$("help").onclick=help;$("sources").onclick=references;
    $("guide-switch").onclick=()=>studio.toggleGuides();
    $("list").onclick=()=>toggleList(true);$("close-lib").onclick=()=>toggleList(false);
    document.querySelector<HTMLElement>(".scrim")!.onclick=()=>toggleList(false);
    $("close").onclick=()=>modal.close();
    modal.onclick=e=>{if(e.target===modal)modal.close()};
    $("browse").onclick=browse;
    $("hide").onclick=()=>{
        automaticLayers=false;
        const cell=state.muscle.cell;
        if(state.mode==="solo")state.mode="all";
        if(state.hidden.has(cell))state.hidden.delete(cell);else state.hidden.add(cell);
        showPins=false;setView(1);refresh();
        if($("stage").getBoundingClientRect().top<0)player.scrollIntoView({block:"start"});
    };
    $("mark").onclick=()=>{
        automaticLayers=false;
        showPins=!showPins;state.mode=showPins?"solo":"all";focus=true;state.hidden.clear();
        studio.resetDetail();setView(1);refresh();
        player.scrollIntoView({block:"nearest"});
    };
    $("tag").onclick=()=>{
        if(player.classList.contains("big"))expand("detail");
        $("card").scrollIntoView({behavior:"smooth",block:"center"});
    };
    buttons("#views button").forEach((b,i)=>b.onclick=()=>setView(i));
    buttons(".grow").forEach(b=>b.onclick=()=>expand(b.closest("section")!.id));
    buttons("#layers button").forEach(b=>b.onclick=()=>setMode(b.dataset.mode as Mode));
    $("play").onclick=()=>setPlaying(!playing);
    $("restart").onclick=()=>setProgress(0);
    phaseButtons.forEach((b,i)=>b.onclick=()=>{setPlaying(false);setProgress(i*.5+.24)});
    seek.oninput=()=>{setPlaying(false);setProgress(Number(seek.value)/1000)};
    $("speed").onclick=()=>speedMenu($("speed-menu").hidden);
    buttons("#speed-menu button").forEach((b,i)=>b.onclick=()=>setSpeed(speeds[i]));
    document.addEventListener("click",e=>{if(!(e.target as Element).closest(".speed-box"))speedMenu(false)});
    window.addEventListener("keydown",e=>{
        if(modal.open)return;
        if(e.key==="Escape"){
            if(!$("speed-menu").hidden)speedMenu(false);
            else if(player.classList.contains("big"))expand("tech");
            else toggleList(false);
        }
        if(e.code==="Space" && !(e.target as HTMLElement).closest("button,input")){
            e.preventDefault();setPlaying(!playing);
        }
    });
    document.addEventListener("visibilitychange",()=>{previous=0});
    studio.onPick=m=>{
        selectMuscle(m,false);
        if(player.classList.contains("big")&&player.classList.contains("tech")){
            player.classList.replace("tech","detail");
            studio.resize();
        }
        if(small.matches)setView(1);
    };
}
let onScreen=true;
new IntersectionObserver(entries=>{onScreen=entries[0].isIntersecting;previous=0}).observe(player);
function tick(t:number){
    if(!document.hidden && onScreen && !modal.open){
        if(playing && previous)setProgress((progress+Math.min(220,t-previous)*speed/4900)%1);
        if(studio.dirty)studio.frame((1-Math.cos(2*Math.PI*progress))/2,playing);
        previous=t;
    }else previous=0;
    requestAnimationFrame(tick);
}
async function start(){
    createIcons({icons:{ListFilter,CircleHelp,BookOpen,X,List,NotebookText,PersonStanding,Maximize2,Plus,Minus,RotateCcw,Rotate3d,Layers,Pause,SkipBack,ChevronDown,Search,EyeOff,MapPin,Ruler}});
    const nav=$("choices");
    const group=$<HTMLSelectElement>("filter-group");
    const groups=["Спина","Плечи","Грудь","Ноги","Ягодицы","Руки"];
    for(const name of groups){
        group.add(new Option(name,name));
        const section=document.createElement("section");
        section.dataset.group=name;
        const title=document.createElement("h3");
        title.textContent=name;
        section.append(title);
        nav.append(section);
        for(const e of exercises.filter(e=>e.group===name)){
            const b=document.createElement("button");
            b.className="choices-btn";b.dataset.id=e.id;
            const count=e.variants?.length??1;
            const hint=count===1?e.variants?.[0]?.label??"Базовая техника":count+" варианта";
            b.innerHTML='<img loading="lazy" width="72" height="72" src="./thumbs/'+e.id+'.png" alt=""><span><b>'+e.short+'</b><small>'+hint+(e.executions?" · 2 исполнения":"")+'</small></span>';
            b.onclick=()=>{
                exercise(e);
                history.replaceState(null,"","#"+e.id);
                if($("comparison").getBoundingClientRect().top<0||$("title").getBoundingClientRect().top<0)window.scrollTo(0,0);
            };
            b.disabled=true;
            section.append(b);
        }
    }
    group.onchange=()=>{
        for(const section of nav.querySelectorAll("section"))section.hidden=!!group.value&&section.dataset.group!==group.value;
        document.querySelector(".count")!.textContent=String(exercises.filter(e=>!group.value||e.group===group.value).length);
        nav.scrollTop=0;
    };
    group.dispatchEvent(new Event("change"));
    const initial=exercises.find(e=>e.id===location.hash.slice(1))??exercises.find(e=>e.id==="pulldown")!;
    $("title").textContent=initial.title;
    studio=new Studio();
    await studio.init();
    buttons("#choices button").forEach(b=>b.disabled=false);
    controls();
    window.addEventListener("hashchange",()=>{
        const target=exercises.find(e=>e.id===location.hash.slice(1));
        if(!target || target.id===state.exercise.id)return;
        if(group.value && group.value!==target.group){
            group.value="";
            group.dispatchEvent(new Event("change"));
        }
        exercise(target);
        navToSelection();
    });
    setSpeed(1);setPlaying(playing);exercise(initial);navToSelection();studio.resize();
    studio.frame((1-Math.cos(2*Math.PI*progress))/2,playing);
    $("loading").hidden=true;requestAnimationFrame(tick);
}
start().catch((error:unknown)=>{
    console.error(error);
    $("loading").textContent="Не удалось загрузить 3D-модель. Проверь соединение.";
    const b=document.createElement("button");b.textContent="Повторить";b.className="outline";b.onclick=()=>location.reload();
    $("loading").append(b);
});
