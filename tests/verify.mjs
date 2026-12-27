import fs from "node:fs";
import assert from "node:assert/strict";
import * as THREE from "three";
import { loadModel } from "../scripts/load-model.mjs";
import { exercises, noteFor, resolveVariant, familyOf } from "../src/exercises.ts";
import { anatomy } from "../src/anatomy.ts";
import { poseAt } from "../src/motion.ts";
import { armRig } from "../src/motion-rig.ts";
import { byCell, muscles, muscleFor, focusMuscle, job, roles } from "../src/model.ts";
import { Equipment, PULL_TOP } from "../src/equipment.ts";
import { forearmGuide, diagram, momentArms } from "../src/biomechanics.ts";
import { checkBack } from "./back.mjs";
import { checkUpper } from "./upper.mjs";
import { checkLegs } from "./legs.mjs";
const checks = { back: checkBack, upper: checkUpper, legs: checkLegs };

const model = await loadModel();
const equipment = new Equipment();
const data = JSON.parse(fs.readFileSync("assets/rig.json", "utf-8"));
const variants = {
    curl: [],
    pulldown: ["wide", "narrow", "wide_partial", "error_scapula"],
    kickback: [],
    extension: ["neutral", "dorsi"],
    bench: ["flat", "incline"],
    lateral: ["correct", "error_high"],
    barbell_row: ["horizontal", "high_angle", "error_elbow_back"],
    tbar_row: ["correct", "high_torso", "error_far"],
    seated_cable_row: ["neutral", "retract", "error_lean_back"],
    db_row_one_arm: ["correct", "error_drop_scapula"],
    pullover_cable: ["wide_correct", "error_narrow_triceps"],
    frontal_pulldown: ["correct"],
    rear_delt_fly: ["isolated", "retract", "error_internal"],
    rear_delt_cable: ["correct", "error_too_close"],
    smith_overhead_press: ["correct", "error_far"],
    db_shoulder_press: ["correct"],
    upright_row: ["wide_correct", "error_narrow_high"],
    pec_deck: ["correct", "error_bending"],
    cable_crossover: ["correct", "error_upright"],
    decline_machine_press: ["pelvis_forward"],
    db_bench_press: ["correct", "error_press_away"],
    leg_curl_seated: ["neutral", "dorsi"],
    leg_curl_lying: ["correct", "error_hips_up"],
    squat: ["knee_dominant", "hip_dominant", "error_butt_wink"],
    leg_press: ["low_quads", "high_glutes", "wide_adductors", "error_butt_lift"],
    hack_squat: ["low_correct", "high_feet"],
    bulgarian_split_squat: ["quads", "glutes"],
    smith_deadlift: ["correct", "error_forward"],
};
const executions = {
    rear_delt_fly: ["machine", "bent"],
    rear_delt_cable: ["single", "cross"],
    smith_deadlift: ["romanian", "classic"],
};
assert.deepEqual(exercises.map(e => e.id).sort(), Object.keys(variants).sort());
assert.deepEqual(new Set(muscles.map(m => m.base)), new Set(Object.keys(anatomy)));
for (const m of muscles) {
    const a = anatomy[m.base];
    for (const key of ["name", "origin", "insertion", "action"]) assert.ok(a[key]?.length);
    for (const marker of m.marks) assert.ok(model.joints[marker.joint]);
}
for (const patch of data.patches.filter(p => p.cell < 384 && p.variants.includes("full"))) {
    assert.equal(byCell.get(patch.cell)?.id, patch.covering);
}
for (const i of model.indices.keys()) assert.ok(byCell.has(i));

function checkMuscles(base, e, selected) {
    const overrides = e.variant?.workOverride ?? {};
    const expected = { ...base.work, ...overrides };
    if (e.execution?.id === "single") {
        for (const name of Object.keys(expected)) {
            if (["erector_spinae", "rectus_abdominis"].includes(name)) continue;
            expected[name + "_l"] = expected[name];
            delete expected[name];
        }
    }
    assert.deepEqual(e.work, expected);
    assert.ok(Object.values(e.work).some(w => w.role === "primary"));
    assert.ok(job(e, selected), "The selected muscle must belong to the current variation");
    for (const key of Object.keys(e.work)) {
        const muscle = muscleFor(key);
        assert.ok(muscle, key);
        const { role, phases } = job(e, muscle);
        assert.match(roles[role], /^#[0-9a-f]{6}$/i);
        assert.equal(phases.length, 2);
        assert.ok(phases.every(text => text.trim().length));
    }
    const state = { exercise: e, muscle: selected, hidden: new Set(), mode: "all" };
    for (const mode of ["all", "work", "solo"]) {
        state.mode = mode;
        model.paint(state);
        for (const [cell, muscle] of byCell) {
            const expected = mode === "solo" ? muscle === selected : mode === "work" ? !!job(e, muscle) : true;
            assert.equal(model.palettes[1].visible(cell), expected);
        }
    }
    state.mode = "all";
    state.hidden.add(selected.cell);
    model.paint(state);
    for (const [cell, part] of byCell) {
        if (part === selected) assert.equal(model.palettes[1].visible(cell), false);
    }
    state.hidden.clear();
    model.paint(state);
}

const V = THREE.Vector3;
const bone = name => model.joints[name].getWorldPosition(new V());
const part = name => {
    const node = equipment.group.getObjectByName(name);
    assert.ok(node, "Missing equipment part " + name);
    return node;
};
const degrees = THREE.MathUtils.radToDeg;
const top = new V(...PULL_TOP);

function near(actual, expected, tolerance, label) {
    assert.ok(Math.abs(actual - expected) <= tolerance,
        label + " measured " + actual + ", expected " + expected + " ± " + tolerance);
}

// Read the contact from the loaded skeleton, independently of the pose solver.
function checkHands(id, pose) {
    for (const side of ["l", "r"]) {
        const sign = side === "l" ? 1 : -1;
        const mirror = new V(sign, 1, 1);
        const hand = model.joints["hand_" + side];
        const palm = hand.localToWorld(new V(...armRig.palm).multiply(mirror));
        const axis = new V(...armRig.along).multiply(mirror).transformDirection(hand.matrixWorld);
        near(palm.distanceTo(side === "r" && pose.rightGrip ? pose.rightGrip : pose.grip.clone().multiply(mirror)), 0, .001, side + " palm");
        near(axis.angleTo(side === "r" && pose.rightAxis ? pose.rightAxis : pose.gripAxis.clone().multiply(mirror)), 0, .002, side + " grip axis");
        if (familyOf(id)) continue;
        if (id === "lateral") {
            const weight = part(sign > 0 ? "leftDumbbell" : "rightDumbbell");
            near(palm.distanceTo(weight.getWorldPosition(new V())), 0, .002, "dumbbell center");
            near(Math.abs(axis.dot(new V(1, 0, 0).transformDirection(weight.matrixWorld))), 1, .001, "handle axis");
        } else if (id === "pulldown" || id === "bench" || id === "curl") {
            const bar = id === "pulldown" ? part("pullBar") : id === "bench" ? part("pressBar") : equipment.curlBar;
            const local = bar.worldToLocal(palm);
            const slope = id === "pulldown" && Math.abs(local.x) > .255 ? .36 : 0;
            near(local.y, -slope * (Math.abs(local.x) - .255), .003, "hand height on bar");
            near(local.z, 0, .003, "hand depth on bar");
            near(Math.abs(axis.dot(new V(1, -sign * slope, 0).normalize())), 1, .005, "bar axis");
        } else {
            const handle = id === "kickback" ? new V(sign * .212, 1.173, .818) : new V(sign * .218, .517, .229);
            near(palm.distanceTo(handle), 0, .005, "stationary handle");
        }
    }
}

function checkEquipment(id, variant, t, initialCable) {
    if (id === "bench") {
        const back = part("benchBack");
        const incline = variant === "incline" ? 35 : 0;
        near(degrees(back.rotation.x), incline, .1, "backrest inclination");
        near(degrees(model.joints.root.rotation.x), incline - 90, .1, "torso pitch");
        if (t === 0) {
            const localBox = new THREE.Box3();
            const inverse = back.matrixWorld.clone().invert();
            back.traverseVisible(mesh => {
                if (!mesh.isMesh) return;
                mesh.geometry.computeBoundingBox();
                localBox.union(mesh.geometry.boundingBox.clone().applyMatrix4(inverse.clone().multiply(mesh.matrixWorld)));
            });
            const spine = back.worldToLocal(bone("spine_05"));
            assert.ok(localBox.min.z < spine.z && spine.z < localBox.max.z, "backrest supports the upper back");
            near(spine.y - localBox.max.y, .072, .025, "spine clearance above backrest");
        }
        assert.ok(part("pressBar").position.y > bone("spine_05").y + .1, "bar clears the chest");
    } else if (id === "pulldown") {
        near(degrees(model.joints.root.rotation.x), variant === "narrow" ? -24 : -14, .1, "pulldown pitch");
        const cable = part("pullCable");
        const anchor = equipment.pullAnchor;
        near(cable.localToWorld(new V(0, .5, 0)).distanceTo(top), 0, .001, "upper cable end");
        near(cable.localToWorld(new V(0, -.5, 0)).distanceTo(anchor), 0, .001, "lower cable end");
        near(anchor.distanceTo(part("pullBar").position), .078, .005, "pulldown connector");
        near(part("pullStack").position.y, top.distanceTo(anchor) - initialCable, .005, "weight stack travel");
    } else if (id === "extension") {
        if (variant === "dorsi") {
            const footPitch = degrees(model.joints.foot_l.rotation.x);
            assert.ok(footPitch < -2 && footPitch > -25, "foot stays flexed relative to the shin");
        }
        const lever = part("legLever");
        const knee = bone("shin_l");
        near(lever.position.distanceTo(knee.clone().setX(0)), 0, .001, "knee pivot");
        const shin = bone("foot_l").sub(knee).setX(0).normalize();
        const roller = lever.localToWorld(new V(0, -.307, .071)).sub(knee).setX(0);
        near(roller.dot(shin), .307, .005, "roller location along shin");
        near(roller.cross(shin).length(), .071, .005, "roller offset from shin");
    }
}

assert.throws(() => momentArms({origin: new V(), direction: new V(1, 0, 0)}, new V(), new V()));
const example = momentArms({origin: new V(), direction: new V(0, -3, 4)}, new V(2, 4, 3), new V(0, 3, -4));
near(example.knee.length, 5, 1e-6, "projection in model coordinates");
near(example.hip.length, 0, 1e-6, "point on force line");

function checkDiagram(e, t, pose) {
    if (["curl", "kickback", "lateral", "extension"].includes(e.id)) return;
    if (e.id === "pulldown") pose.anchors = {attachment: equipment.pullAnchor, pulley: top};
    for (const right of [false, true]) {
        const d = diagram(e, t, pose, model.joints, right);
        assert.ok(d.legend && d.readout && !/NaN|Infinity/.test(d.readout));
        assert.ok(d.lines.some(l => l.kind === "arrow"));
        for (const line of d.lines) {
            assert.ok(line.points.length >= 2 && line.points.every(p => Number.isFinite(p.length())));
        }
        const lever = ["squat", "leg_press", "hack_squat"].includes(e.id);
        assert.equal(!!d.arms, lever);
        if (e.id === "smith_overhead_press") assert.equal(d.alert, e.variant.id === "error_far");
        if (e.id === "db_bench_press" && t === 1) assert.equal(d.alert, e.variant.id === "error_press_away");
        if (!lever) continue;
        const {axis, origin, knee, hip} = d.arms;
        near(axis.length(), 1, 1e-6, "force direction");
        assert.ok(d.captions.some(c => /^Колено [0-9]+,[0-9]/.test(c.text)));
        assert.ok(d.captions.some(c => /^Таз [0-9]+,[0-9]/.test(c.text)));
        for (const arm of [knee, hip]) {
            const segment = arm.joint.clone().sub(arm.foot);
            near(segment.dot(axis), 0, 1e-6, "perpendicular");
            near(arm.foot.clone().sub(origin).cross(axis).length(), 0, 1e-6, "foot on force line");
            near(arm.joint.clone().sub(origin).cross(axis).length(), arm.length, 1e-6, "moment arm");
        }
        if (e.id === "squat" && t === 1) {
            if (e.variant.id === "knee_dominant") assert.ok(knee.length > hip.length);
            if (e.variant.id === "hip_dominant") assert.ok(hip.length > knee.length);
        }
        if (e.id === "hack_squat" && t === 1) assert.equal(hip.length > knee.length, e.variant.id === "high_feet");
        if (e.id === "leg_press" && t === 1) assert.ok(knee.length > hip.length);
        if (e.id === "leg_press" && t === 0) assert.ok(d.readout.endsWith("= 0°"), d.readout);
        assert.equal(d.alert, e.variant.id.startsWith("error_") && t > .76);
    }
}

function checkMotion(e, selected) {
    const variant = e.variant?.id ?? "default";
    const execution = e.execution?.id;
    const family = familyOf(e.id);
    const name = [e.id, variant, execution].filter(Boolean).join("/");
    let previous, initialCable, initialFoot, gripWidth;
    for (let i = 0; i <= 100; i++) {
        const t = i / 100;
        const pose = poseAt(e.id, t, variant, execution);
        try {
            for (const [joint, q] of Object.entries(pose.rotations)) {
                assert.ok(model.joints[joint]);
                near(q.length(), 1, 1e-6, joint);
                if (previous) assert.ok(q.angleTo(previous.rotations[joint]) < .14, "discontinuity in " + joint);
            }
            model.pose(pose);
            equipment.update(e.id, pose, model.joints, variant, execution);
            equipment.group.updateMatrixWorld(true);
            const active = equipment.group.children.filter(g => g.visible);
            assert.deepEqual(active.map(g => g.name), [e.id]);
            active[0].traverseVisible(node => assert.ok(node.matrixWorld.elements.every(Number.isFinite)));
            assert.ok(Number.isFinite(model.bounds(selected).center.length()));
            if (i === 0) {
                initialFoot = bone("foot_r");
                gripWidth = pose.grip.x;
                if (e.id === "pulldown") initialCable = top.distanceTo(equipment.pullAnchor);
            }
            if (!family && e.id !== "lateral") near(pose.grip.x, gripWidth, .002, "grip width");
            if (!family && e.id !== "extension") near(bone("foot_r").distanceTo(initialFoot), 0, .001, "supporting foot");
            checkHands(e.id, pose);
            if (family) checks[family](e, t, pose, model, active[0]);
            checkDiagram(e, t, pose);
            checkEquipment(e.id, variant, t, initialCable);
            if (e.id === "bench" || e.id === "pulldown") {
                const { angle, deviates } = forearmGuide(bone("forearm_l"), bone("hand_l"), t);
                assert.ok(Number.isFinite(angle) && angle >= 0 && angle <= 90);
                assert.equal(deviates, variant === "error_scapula" && t >= .9);
                if (t === 1) assert.ok(deviates ? angle > 30 : angle < 15);
            }
            previous = pose;
        } catch (error) {
            error.message = name + " at " + i + "%: " + error.message;
            throw error;
        }
    }
    console.log(name, "101 positions passed");
    return {
        shoulder: bone("upper_arm_l"), elbow: bone("forearm_l"),
        foot: bone("foot_l"), toes: bone("toes_l"), grip: previous.grip,
    };
}

const end = {};
const hints = new Set();
let combinations = 0;
for (const base of exercises) {
    const expected = variants[base.id];
    const originalWork = structuredClone(base.work);
    const signatures = new Set();
    assert.deepEqual(base.executions?.map(item => item.id), executions[base.id]);
    if (!familyOf(base.id)) assert.equal(job(base, muscleFor(Object.keys(base.work)[0])).role, "primary");
    assert.deepEqual((base.variants ?? []).map(v => v.id), expected);
    assert.equal(resolveVariant(base, "default").variant?.id, expected[0]);
    assert.deepEqual(poseAt(base.id, .5), poseAt(base.id, .5, expected[0]), "default pose for " + base.id);
    for (const variant of expected.length ? expected : ["default"]) {
        for (const execution of executions[base.id] ?? [undefined]) {
            combinations++;
            const e = resolveVariant(base, variant, execution);
            assert.equal(e.execution?.id, execution);
            assert.deepEqual(resolveVariant(e, "default"), resolveVariant(base, "default"));
            assert.equal(e.id, base.id);
            assert.equal(e.variant?.id ?? "default", variant);
            if (e.variant) assert.ok(e.variant.label.trim() && e.variant.note.trim() && e.variant.focus);
            const hint = noteFor(e);
            const label = [base.id, variant, execution].filter(Boolean).join("/");
            assert.match(hint, /^(?:[^.!?]+[.!?] ?){2,3}$/u, label);
            assert.ok(hint.length <= 130, "Long mobile hint " + label);
            assert.ok(!hints.has(hint), "Duplicate hint " + label);
            hints.add(hint);
            if (variant === "error_drop_scapula") assert.match(hint, /Оттолкнись опорной ладонью/u);
            const signature = [0, .5, 1].map(t => {
                const p = poseAt(e.id, t, variant, execution);
                return [p.offset, p.rotations];
            });
            const key = JSON.stringify(signature);
            assert.ok(!signatures.has(key), "duplicate motion " + e.id + "/" + variant + "/" + execution);
            signatures.add(key);
            const selected = focusMuscle(e);
            assert.equal(selected, muscleFor(e.variant?.focus ?? Object.keys(e.work)[0]));
            checkMuscles(base, e, selected);
            const result = checkMotion(e, selected);
            if (e.variant && !familyOf(base.id)) end[variant] = result;
            assert.deepEqual(base.work, originalWork, "base data changed for " + base.id);
        }
    }
}
assert.equal(exercises.length, 28);
assert.equal(Object.values(variants).reduce((n, v) => n + (v.length || 1), 0), 60);
assert.equal(combinations, 67);
assert.equal(hints.size, combinations);
console.log(combinations * 101, "positions passed");
near(end.wide.grip.distanceTo(end.wide_partial.grip), 0, .0001, "shared bottom position");
assert.ok(poseAt("pulldown", 0, "wide").grip.y - poseAt("pulldown", 0, "wide_partial").grip.y > .11);
assert.ok(end.wide.grip.x - end.narrow.grip.x > .1, "narrow grip is closer to the midline");
assert.ok(end.error_scapula.elbow.z < end.wide.elbow.z - .025, "elbows travel behind the torso");
assert.ok(end.incline.shoulder.y > end.flat.shoulder.y + .2, "inclined press raises the shoulders");
near(end.dorsi.foot.distanceTo(end.neutral.foot), 0, .001, "fixed ankle center");
assert.ok(end.dorsi.toes.y > end.neutral.toes.y + .005, "toes point up relative to neutral");
const abduction = p => degrees(p.elbow.clone().sub(p.shoulder).angleTo(new V(0, -1, 0)));
near(abduction(end.correct), 78, 6, "lateral raise");
near(abduction(end.error_high), 105, 6, "high lateral raise");
assert.ok(end.error_high.shoulder.y > end.correct.shoulder.y + .01, "shrug elevates the shoulder");

const cases = [
    ["kickback", 138, 5], ["extension", 44, 23], ["curl", 41, 7],
    ["bench", 21, 68], ["lateral", 69, 9], ["pulldown", 153, 4],
];
for (const [id, yaw, pitch] of cases) {
    const exercise = exercises.find(e => e.id === id);
    const muscle = muscleFor(Object.keys(exercise.work)[0]);
    model.paint({ exercise, muscle, mode: "all", hidden: new Set() });
    model.pose(poseAt(id, .38));
    const { center } = model.bounds(muscle);
    const camera = new THREE.OrthographicCamera(-.5, .5, .5, -.5, .01, 10);
    camera.position.setFromSphericalCoords(4, (90 - pitch) * Math.PI / 180, yaw * Math.PI / 180).add(center);
    camera.lookAt(center);
    camera.updateMatrixWorld();
    const hit = model.pickMuscle(0, 0, camera, 1);
    assert.equal(hit?.id, muscle.id);
    console.log(id, "pick", hit.id);
}
