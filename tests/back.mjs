import assert from "node:assert/strict";
import { MathUtils, Vector3 as V } from "three";
import { armRig } from "../src/motion-rig.ts";

const rows = new Set([
    "barbell_row", "tbar_row", "db_row_one_arm",
    "seated_cable_row", "frontal_pulldown", "pullover_cable",
]);

export function checkBack(e, t, pose, model, station) {
    const { id } = e;
    if (!rows.has(id)) return;
    const variant = e.variant.id;
    const label = id + "/" + variant + " at " + t + " ";
    const joint = name => model.joints[name].getWorldPosition(new V());
    const part = name => {
        const node = station.getObjectByName(name);
        assert.ok(node, label + "missing " + name);
        return node;
    };
    const contact = (a, b, name) => {
        const drift = a.distanceTo(b);
        assert.ok(drift < .001, label + name + " contact drift " + drift);
    };

    // Read both hands from the skinned figure in the moving handle's frame.
    function checkGrip(side, handle, x = 0, z = 0) {
        const hand = model.joints["hand_" + side];
        const mirror = new V(side === "l" ? 1 : -1, 1, 1);
        const palm = hand.localToWorld(new V(...armRig.palm).multiply(mirror));
        const axis = new V(...armRig.along).multiply(mirror).transformDirection(hand.matrixWorld);
        contact(handle.worldToLocal(palm), new V(x * mirror.x, 0, z), side + " palm");
        const gripAxis = new V(1, 0, 0).transformDirection(handle.matrixWorld);
        assert.ok(Math.abs(gripAxis.dot(axis)) > .999, label + side + " grip alignment");
    }

    const elbow = joint("forearm_l");
    const angle = MathUtils.radToDeg(joint("upper_arm_l").sub(elbow).angleTo(joint("hand_l").sub(elbow)));
    const spine = joint("spine_05").sub(joint("pelvis")).setX(0).normalize();
    if (id === "db_row_one_arm") {
        checkGrip("l", part("rowDumbbell"));
        checkGrip("r", part("rowSupport"));
        const drop = joint("upper_arm_l").y - joint("upper_arm_r").y;
        if (t === 1) assert.ok(variant === "correct" ? Math.abs(drop) < .03 : drop > .10, label + "shoulder drop");
    } else if (id === "tbar_row") {
        const lever = part("tBarLever");
        contact(lever.getWorldPosition(new V()), pose.anchors.pivot, "hinge");
        contact(part("tBarPlates").getWorldPosition(new V()), pose.anchors.handle, "plate mount");
        for (const side of ["l", "r"]) checkGrip(side, lever, .227, 1.482);
        if (t === 1) assert.ok(variant === "error_far" ? angle < 80 : angle >= 90 && angle <= 100, label + "elbow " + angle);
    } else if (id === "barbell_row") {
        for (const side of ["l", "r"]) checkGrip(side, part("rowBarbell"), variant === "high_angle" ? .281 : .238);
    } else {
        const bar = part(id + "Bar");
        const line = part(id + "Cable");
        const stack = part(id + "Stack");
        const width = id === "seated_cable_row" ? .205 : id === "frontal_pulldown" ? .194 :
            variant === "wide_correct" ? .264 : .12;
        for (const side of ["l", "r"]) checkGrip(side, bar, width);
        contact(line.localToWorld(new V(0, -.5, 0)), bar.localToWorld(new V(0, 0, .068)), "cable eye");
        contact(line.localToWorld(new V(0, .5, 0)), pose.anchors.pulley, "pulley");
        if (t === 0) assert.ok(Math.abs(stack.position.y) < .001, label + "stack at rest");
        if (t === 1) assert.ok(stack.position.y > .1, label + "stack raised");
        if (id === "seated_cable_row" && variant !== "error_lean_back") {
            assert.ok(Math.abs(pose.anchors.pulley.y - pose.anchors.attachment.y) < .001, label + "horizontal cable");
            if (t === 1 && variant === "neutral") assert.ok(Math.abs(angle - 90) < 5, label + "elbow " + angle);
        }
        if (id === "frontal_pulldown" && (t === 0 || t === 1)) {
            const height = elbow.y - joint("upper_arm_l").y;
            assert.ok(t === 0 ? height > .05 : height < -.2, label + "elbow height " + height);
        }
        if (id === "pullover_cable" && variant === "wide_correct") {
            const force = pose.anchors.pulley.clone().sub(pose.anchors.attachment);
            assert.ok(MathUtils.radToDeg(force.angleTo(spine)) < 10, label + "cable and torso");
            assert.ok(Math.abs(angle - 150) < 5, label + "elbow " + angle);
        }
        if (variant === "error_narrow_triceps" && (t === 0 || t === 1)) {
            assert.ok(t === 0 ? angle < 100 : angle > 145, label + "elbow extension " + angle);
        }
    }
    if (t === 1 && (id === "barbell_row" || id === "db_row_one_arm")) {
        const relative = elbow.sub(joint("pelvis"));
        const behind = relative.y * spine.z - relative.z * spine.y;
        assert.ok(variant.startsWith("error_") ? behind > .05 : Math.abs(behind) < .025, label + "elbow beyond back " + behind);
    }
}
