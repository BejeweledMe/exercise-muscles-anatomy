import assert from "node:assert/strict";
import { MathUtils, Vector3 } from "three";
import { armRig } from "../src/motion-rig.ts";
import { upperExercises } from "../src/upper-data.ts";

const upper = new Set(upperExercises.map(e => e.id));

const V = Vector3;
const deg = MathUtils.radToDeg;
const at = (node, x = 0, y = 0, z = 0) => node.localToWorld(new V(x, y, z));
const aligned = (a, b) => Math.abs(a.dot(b)) > .999;
const vertical = arm => deg(Math.acos(Math.min(1, Math.abs(arm.normalize().y))));

/** Compare the loaded GLB's two palms with physical handles, not just IK targets. */
export function checkUpper(e, t, pose, model, station) {
    if (!upper.has(e.id)) return;
    const variant = e.variant.id;
    const part = name => {
        const object = station.getObjectByName(name);
        assert.ok(object, "Missing equipment part " + name);
        return object;
    };
    for (const sign of [1, -1]) {
        const side = sign === 1 ? "left" : "right";
        const suffix = sign === 1 ? "_l" : "_r";
        const hand = model.joints["hand" + suffix];
        const palm = hand.localToWorld(new V(...armRig.palm).multiply(new V(sign, 1, 1)));
        const axis = new V(...armRig.along).multiply(new V(sign, 1, 1)).transformDirection(hand.matrixWorld);
        const wrist = at(hand);
        const elbow = at(model.joints["forearm" + suffix]);
        const shoulder = at(model.joints["upper_arm" + suffix]);
        const jointAngle = deg(wrist.clone().sub(elbow).angleTo(shoulder.clone().sub(elbow)));
        const deviation = vertical(wrist.clone().sub(elbow));
        const grip = sign === 1 ? pose.grip : pose.rightGrip;
        assert.ok(palm.distanceTo(grip) < .001, side + " palm tracks equipment");
        const checkHandle = (name, localAxis) => {
            const node = part(side + name);
            assert.ok(palm.distanceTo(at(node)) < .002, side + " handle contact");
            assert.ok(aligned(axis, localAxis.transformDirection(node.matrixWorld)), side + " handle orientation");
        };
        if (e.id === "db_shoulder_press" || e.id === "db_bench_press" ||
            (e.id === "rear_delt_fly" && e.execution.id === "bent")) {
            checkHandle("Dumbbell", new V(1, 0, 0));
            if (e.id !== "rear_delt_fly" && variant === "correct") {
                assert.ok(Math.abs(axis.y) < .005, "dumbbell stays parallel to floor");
            }
            if (e.id === "db_shoulder_press" && t === 0) assert.ok(deviation < 10);
            if (e.id === "db_bench_press" && t === 1) {
                assert.ok(variant === "correct" ? deviation < 10 : deviation > 22, "press-away cue");
            }
        } else if (e.id === "smith_overhead_press" || e.id === "upright_row") {
            const bar = part(e.id === "upright_row" ? "uprightBar" : "smithBar");
            const local = bar.worldToLocal(palm.clone());
            assert.ok(Math.hypot(local.y, local.z) < .002, "bar passes through palm centers");
            assert.ok(aligned(axis, new V(1, 0, 0)), "straight bar axis");
            if (e.id === "smith_overhead_press" && t === 0) {
                assert.ok(variant === "correct" ? deviation < 10 : deviation > 22, "Smith press vertical");
            }
            if (e.id === "upright_row" && t === 1) {
                if (variant === "wide_correct") {
                    assert.ok(Math.abs(jointAngle - 90) < 6);
                    assert.ok(Math.abs(elbow.y - shoulder.y) < .015, "elbow level with shoulder");
                } else assert.ok(elbow.y > shoulder.y + .06, "elevated elbow");
            }
        } else if (e.id === "pec_deck" || e.id === "rear_delt_fly") {
            checkHandle("FlyHandle", new V(0, 1, 0));
            const link = at(part(side + "FlyLink"));
            assert.ok(Math.hypot(link.x - palm.x, link.z - palm.z) < .002, "vertical link reaches handle");
            if (e.id === "pec_deck" && variant === "correct") assert.ok(Math.abs(jointAngle - 165) < 3);
            if (variant === "error_bending" && t === 0) assert.ok(jointAngle < 110);
        } else if (e.id === "cable_crossover" || e.id === "rear_delt_cable") {
            if (sign < 0 && e.execution?.id === "single") continue;
            checkHandle("CableGrip", new V(0, 1, 0));
            const cable = part(side + "UpperCable");
            const start = at(cable, 0, -.5);
            const end = at(cable, 0, .5);
            const a = pose.anchors;
            assert.ok(start.distanceTo(sign === 1 ? a.attachment : a.attachmentRight) < .001);
            assert.ok(end.distanceTo(sign === 1 ? a.pulley : a.pulleyRight) < .001);
            assert.ok(Math.abs(start.distanceTo(palm) - .08) < .001, "cable handle length");
            if (e.id === "cable_crossover" && t === 1) {
                const spine = at(model.joints.spine_05).sub(at(model.joints.pelvis)).setX(0);
                const rope = end.clone().sub(start).setX(0);
                const angle = deg(rope.angleTo(spine));
                assert.ok(variant === "correct" ? angle < 3 : angle > 40, "torso and cable in profile");
            }
        } else if (e.id === "decline_machine_press") {
            const lever = part(side + "PressLever");
            assert.ok(palm.distanceTo(at(lever, -sign * .181, -.58)) < .002, "rotating lever grip");
        } else {
            assert.fail("Missing upper-body contact check for " + e.id);
        }
    }
}
