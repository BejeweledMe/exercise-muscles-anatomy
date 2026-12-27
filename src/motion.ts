import {familyOf, defaultsFor} from "./exercises";
import {backPose} from "./back-motion";
import {upperPose} from "./upper-motion";
import {legsPose} from "./legs-motion";
import {reach} from "./arm-ik";
import { Quaternion, Vector3 } from "three";
import { armRig as rig, grasp } from "./motion-rig";

export interface Pose {
  rotations: Record<string, Quaternion>;
  offset: Vector3;
  grip: Vector3;
  gripAxis: Vector3;
  rightGrip?: Vector3;
  rightAxis?: Vector3;
  anchors?: Record<string, Vector3>;
}

type Triple = readonly [number, number, number];
const vec = (value: Triple) => new Vector3(...value);
const x = new Vector3(1, 0, 0);
const y = new Vector3(0, 1, 0);
const z = new Vector3(0, 0, 1);
const deg = Math.PI / 180;
const rotate = (axis: Vector3, angle: number) =>
  new Quaternion().setFromAxisAngle(axis, angle * deg);
const pitch = (angle: number) => rotate(x, angle);
const mirror = (q: Quaternion) => new Quaternion(q.x, -q.y, -q.z, q.w);
const clamp = (n: number, a: number, b: number) => Math.max(a, Math.min(b, n));

/** Shared dimensions in metres keep the equipment and the two hand targets in sync. */
export const BENCH = {hipY: .538, hipZ: rig.thigh[2], padY: .435, incline: 35} as const;
export const PULL_BAR = {bend: .255, slope: .36, anchor: .078, startZ: .122} as const;
export function pullGrip(variant: string) {
  const narrow = variant === "narrow";
  const halfWidth = narrow ? .180 : .305;
  const slope = halfWidth > PULL_BAR.bend ? PULL_BAR.slope : 0;
  const drop = slope * (halfWidth - PULL_BAR.bend);
  return {halfWidth, slope, drop, startY: narrow ? 1.442 : variant === "wide_partial" ? 1.464 - .32 * (1.464 - 1.033) : 1.464};
}

const upper = vec(rig.forearm).sub(vec(rig.upper_arm));
const lower = vec(rig.radius).sub(vec(rig.forearm));
const wrist = vec(rig.hand).sub(vec(rig.radius));
const elbowAxis = vec(rig.forearmAxes.flexion).normalize();
const turnAxis = vec(rig.radiusAxes.supination).normalize();
const palm = vec(rig.palm);
const across = vec(rig.along).normalize();

function arms(exercise: string, t: number, shoulder: Vector3, variant: string) {
  const hold = (position: Triple, pole: Triple, reverse = false, slope = 0) =>
    reach(vec(position).sub(shoulder), vec(pole), reverse, slope);
  switch (exercise) {
    case "curl": {
      const a = (24 + 121 * t) * deg;
      return hold([.206, 1.123 - .301 * Math.cos(a), .092 + .301 * Math.sin(a)], [0, -1, -.52], true);
    }
    case "bench": {
      const incline = variant === "incline";
      const width = incline ? .290 : .318;
      // The bottom contact is in torso space. The lockout stays vertically over the shoulders.
      const hip = new Vector3(0, BENCH.hipY, BENCH.hipZ);
      const chest = new Vector3(width, incline ? .683 : .695, incline ? -.357 : -.292)
        .sub(hip).applyQuaternion(pitch(incline ? BENCH.incline : 0)).add(hip);
      const target = new Vector3(width, shoulder.y + .533, shoulder.z).lerp(chest, t);
      return hold(target.toArray(), [incline ? .63 : .876, -1, .4]);
    }
    case "pulldown": {
      const {halfWidth, slope, startY} = pullGrip(variant === "wide_partial" ? "wide" : variant);
      const narrow = variant === "narrow";
      const retract = variant === "error_scapula";
      const endY = narrow ? .970 : retract ? .944 : 1.033;
      const endZ = narrow ? .023 : retract ? .095 : .071;
      // Guide the elbow independently of the bar, especially in the retracted finish.
      const pole: Triple = narrow
        ? [.75 - .25 * t, -1, -.3 + 2.4 * t]
        : [1.55 - (retract ? 1.42 : .85) * t, -1, -.33 + (retract ? -.69 : .73) * t];
      return hold([halfWidth, startY + (endY - startY) * t, PULL_BAR.startZ + (endZ - PULL_BAR.startZ) * t],
        pole, false, slope);
    }
    case "kickback":
      return hold([.212, 1.173, .818], [.44, -1, -.2]);
    case "extension":
      return hold([.218, .517, .229], [.19, -.35, -1]);
    case "lateral": {
      const elevation = 14 + ((variant === "error_high" ? 105 : 77) - 14) * t;
      // The rest humerus already points outward. Set the actual bone direction, not
      // just its additional rotation, in a plane 45° forward of the coronal plane.
      const rest = new Quaternion().setFromUnitVectors(upper.clone().normalize(), new Vector3(0, -1, 0));
      const aim = rotate(y, -45).multiply(rotate(z, elevation)).multiply(rest);
      return {
        shoulder: aim.multiply(rotate(y, 9)),
        elbow: rotate(elbowAxis, 10),
        radius: rotate(turnAxis, -94 - 5 * t),
        hand: new Quaternion(),
      };
    }
    default:
      throw new Error("Unknown exercise: " + exercise);
  }
}

/** One-way movement. The caller owns timing, pausing, easing and reversal. */
export function poseAt(exercise: string, phase: number, variant = "default", execution = "default"): Pose {
  const progress = clamp(phase, 0, 1);
  const family = familyOf(exercise);
  if (family) {
    const base = defaultsFor(exercise)!;
    const technique = variant === "default" ? base.variants![0].id : variant;
    const setup = execution === "default" ? base.executions?.[0].id ?? execution : execution;
    const solve = family === "back" ? backPose : family === "upper" ? upperPose : legsPose;
    return solve(exercise, progress, technique, setup);
  }
  const t = exercise === "pulldown" && variant === "wide_partial" ? .32 + .68 * progress : progress;
  const bench = exercise === "bench";
  const pull = exercise === "pulldown";
  const kick = exercise === "kickback";
  const extension = exercise === "extension";
  const seated = pull || extension;
  const lateral = exercise === "lateral";
  const high = lateral && variant === "error_high";
  const tilt = bench ? -90 + (variant === "incline" ? BENCH.incline : 0)
    : pull ? (variant === "narrow" ? -24 : -14) : kick ? 27 : extension ? -8 : lateral ? 5 : 0;
  const root = pitch(tilt);
  const rotations: Record<string, Quaternion> = {root};
  const hip = vec(rig.thigh);
  const offset = hip.clone().sub(hip.applyQuaternion(root));
  offset.y += bench ? BENCH.hipY - rig.thigh[1] : seated ? .466 - rig.thigh[1] : .074182;
  const set = (name: string, q: Quaternion, ease = 0, side = "lr") => {
    if (side.includes("l")) rotations[name + "_l"] = q;
    if (side.includes("r")) rotations[name + "_r"] = mirror(q);
    for (let i = 1; i <= ease; i++) {
      set(name + "_ease" + i, new Quaternion().slerp(q, i / (ease + 1)), 0, side);
    }
  };

  const leg = (angle: number, bend: number, spread: number, side = "lr", toe = 0) => {
    const thigh = rotate(bench ? y : z, spread).multiply(pitch(angle));
    const knee = pitch(bend);
    const ankle = thigh.clone().multiply(knee).invert().multiply(pitch(toe));
    set("thigh", root.clone().invert().multiply(thigh), 2, side);
    set("shin", knee, 1, side);
    set("foot", ankle, 0, side);
  };
  if (kick) {
    leg(-4, 9, 0, "r");
    leg(2 + 41 * t, 17, 3, "l", 3 + 33 * t);
    offset.y -= .0023;
  } else if (bench) {
    leg(-79.5, 86.5, 17);
  } else if (seated) {
    // leg() accepts world pitch, so the dorsiflexed foot must travel with the shin.
    const toe = extension ? (variant === "dorsi" ? -84 * t - 10 : -71 * t) : 0;
    leg(-90, extension ? 90 - 84 * t : 90, 0, "lr", toe);
  } else {
    leg(0, 0, 3);
  }

  const lift = pull ? (variant === "narrow" ? 46 : 12) * (1 - t)
    : lateral ? (high ? 42 : 21) * t * t : 0;
  const drift = bench ? -8 : pull ? 5 - (variant === "error_scapula" ? 23 : 13) * t : kick ? 8 : 0;
  const scapula = rotate(vec(rig.scapulaAxes.protraction), drift)
    .multiply(rotate(vec(rig.scapulaAxes.upward), lift));
  if (high) scapula.premultiply(rotate(vec(rig.scapulaAxes.elevation), 14 * t * t));
  const collar = new Vector3(.14349, 1.345919, .066715);
  const clavicle = vec(rig.clavicle);
  const collarEnd = collar.clone().sub(vec(rig.scapula)).applyQuaternion(scapula)
    .add(vec(rig.scapula)).sub(clavicle);
  set("clavicle", new Quaternion().setFromUnitVectors(collar.sub(clavicle).normalize(), collarEnd.normalize()));
  set("scapula", scapula);
  const joint = vec(rig.upper_arm).sub(vec(rig.scapula)).applyQuaternion(scapula)
    .add(vec(rig.scapula)).applyQuaternion(root).add(offset);
  const arm = arms(exercise, t, joint, variant);
  set("upper_arm", root.clone().multiply(scapula).invert().multiply(arm.shoulder), 2);
  set("forearm", arm.elbow, 1);
  set("radius", arm.radius, 2);
  set("hand", arm.hand);
  for (const [name, q] of Object.entries(grasp)) set(name, new Quaternion(...q).normalize());

  const grip = palm.clone().applyQuaternion(arm.hand).add(wrist).applyQuaternion(arm.radius)
    .add(lower).applyQuaternion(arm.elbow).add(upper).applyQuaternion(arm.shoulder).add(joint);
  const gripAxis = across.clone().applyQuaternion(arm.hand).applyQuaternion(arm.radius)
    .applyQuaternion(arm.elbow).applyQuaternion(arm.shoulder);
  return { rotations, offset, grip, gripAxis };
}
