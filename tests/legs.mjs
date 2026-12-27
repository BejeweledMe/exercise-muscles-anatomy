import assert from "node:assert/strict";
import { Quaternion, Vector3 as V } from "three";
import {
    sole, seatedHold, lyingHold, pressHold, hackHold, pressHip, splitFoot,
    pressPitch, hackPitch, rail, tangent, smithBarZ,
} from "../src/legs-motion.ts";

function near(actual, expected, tolerance, label) {
    assert.ok(Math.abs(actual - expected) <= tolerance,
        label + " measured " + actual + " expected " + expected + " ± " + tolerance);
}

export function checkLegs(e, t, pose, model, station) {
    const id = e.id, variant = e.variant?.id;
    const bone = key => model.joints[key].getWorldPosition(new V());
    const part = key => {
        const p = station.getObjectByName(key);
        assert.ok(p, "Missing equipment " + key);
        return p;
    };
    const left = bone("foot_l"), right = bone("foot_r");
    const hip = bone("thigh_l").setX(0);
    const contact = (actual, expected, label) => near(actual.distanceTo(expected), 0, .001, label);
    const hands = (target) => {
        contact(pose.grip, target, "left grip");
        contact(pose.rightGrip, new V(-target.x,target.y,target.z), "right grip");
    };
    if (id === "leg_curl_seated" || id === "leg_curl_lying") {
        const lying = id === "leg_curl_lying";
        hands(new V(...(lying ? lyingHold : seatedHold)));
        const lever = part("curlLever");
        const knee = bone("shin_l").setX(0);
        contact(lever.getWorldPosition(new V()), knee, "curl pivot");
        const shin = left.clone().setX(0).sub(knee).normalize();
        const roller = lever.localToWorld(new V(0, -.312, -.091)).sub(knee);
        near(roller.dot(shin), .312, .001, "roller height");
        near(roller.cross(shin).length(), .091, .001, "roller offset");
        near(part("curlStack").position.y, t * .17 * Math.PI / 180 * (lying ? 94 : 87), .001, "weight travel");
        if (lying) {
            near(hip.y, .711 + (variant === "error_hips_up" ? .092*t*t : 0), .004, "prone hips");
        } else {
            const kneeQ = model.joints.shin_l.getWorldQuaternion(new Quaternion());
            const footQ = model.joints.foot_l.getWorldQuaternion(new Quaternion());
            const forward = new V(0,0,1).applyQuaternion(kneeQ.invert().multiply(footQ));
            assert.equal(forward.y > 0, variant === "dorsi");
        }
    } else if (id === "leg_press" || id === "hack_squat") {
        const legPress = id === "leg_press";
        const angle = legPress ? pressPitch : hackPitch;
        const {contact: surface, support, startKnee} = pose.anchors;
        const deck = part("footDeck");
        for (const ankle of [left,right]) {
            near(deck.worldToLocal(ankle.clone()).y, sole, .001, "sole touches platform");
            contact(ankle.clone().setX(0).addScaledVector(rail(angle), -sole)
                .addScaledVector(tangent(angle), .048), surface, "pressure point");
        }
        near(deck.worldToLocal(surface.clone()).y, 0, .001, "force starts at deck");
        if (legPress) {
            hands(new V(...pressHold));
            if (t === 0) contact(startKnee, bone("shin_l"), "start knee");
            const relative = hip.clone().sub(pressHip);
            near(relative.dot(tangent(-135)), 0, .001, "seat lateral drift");
            if (variant !== "error_butt_lift" || t <= .72) contact(hip, pressHip, "supported pelvis");
            if (variant === "error_butt_lift" && t === 1) assert.ok(relative.length() > .06);
            assert.ok(support.distanceTo(pressHip) < .12);
        } else {
            const carriage = part("hackCarriage");
            contact(carriage.getWorldPosition(new V()), hip, "pelvis follows sled");
            hands(carriage.localToWorld(hackHold.clone()));
            near(left.z, variant === "high_feet" ? .343 : .211, .002, "stationary feet");
        }
    } else if (id === "squat" || id === "smith_deadlift") {
        const smith = id === "smith_deadlift";
        const bar = part(smith ? "smithDeadliftBar" : "squatBar");
        const center = bar.getWorldPosition(new V());
        hands(center.clone().setX(pose.grip.x));
        contact(pose.anchors.bar, center, "center of bar");
        if (smith) near(center.z, smithBarZ, .001, "bar on vertical rails");
        else near(center.z, .04, .06, "midfoot balance");
        for (const ankle of [left,right]) {
            near(ankle.y, sole, .001, "feet on floor");
            near(ankle.z, variant === "error_forward" ? -.14 : 0, .001, "fixed stance");
        }
    } else if (id === "bulgarian_split_squat") {
        contact(left, new V(.114,sole,.157), "front foot");
        contact(right, splitFoot, "supported foot");
        contact(pose.grip, part("splitWeightL").getWorldPosition(new V()), "left dumbbell");
        contact(pose.rightGrip, part("splitWeightR").getWorldPosition(new V()), "right dumbbell");
    }
}
