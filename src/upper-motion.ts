import { Vector3 } from "three";
import type { Pose } from "./motion";
import { Rig } from "./rig";

type Point = [number, number, number];
type Side = "l" | "r";
const rad = Math.PI / 180;
const xAxis = new Vector3(1, 0, 0);
const sides = ["l", "r"] as const;
export const SEAT_Y = .466;
export const BENCH_BACK = -12;
export const DECLINE_BACK = -20;
export const SMITH_Z = .024;
export const SMITH_DISTANCE = .151;
export const CRANE_Y = 1.49;
export const FLY_HANDLE_Y = .96;
export const CABLE_GAP = .038;

function seated(tilt: number, z = 0) {
  const r = new Rig(SEAT_Y, z, tilt);
  for (const side of sides) r.leg(side, -90, 90, 0, 0, 8);
  return r;
}

function standing(tilt: number, bend = 0, z = 0) {
  const r = new Rig(.8857, z, tilt);
  for (const side of sides) r.leg(side, -.76 * bend, bend, 0, 6);
  // Account for knee flexion and stance width while keeping the feet planted.
  r.offset.y += .06415 - r.point("foot_l").y;
  return r;
}

function shoulderPair(r: Rig, drift: number, lift: number, shrug = 0) {
  r.scapula("r", drift, lift, shrug);
  return r.scapula("l", drift, lift, shrug);
}

function shoulderPress(t: number, smith: boolean, far: boolean) {
  const r = seated(BENCH_BACK, far ? -SMITH_DISTANCE : 0);
  const shoulder = shoulderPair(r, -3 + 5 * t, 13 + 31 * t);
  const width = smith ? .31 : .32;
  const endY = far ? 1.396 : smith ? 1.479 : 1.495;
  const target: Point = [width, 1.133 + (endY - 1.133) * t, smith ? SMITH_Z : -.012];
  r.arms(target, [1, -.94, far ? -.51 : smith ? .53 : .4]);
  r.anchors.shoulder = shoulder;
  return r.finish();
}

function benchPress(t: number, away: boolean) {
  const r = new Rig(.538, 0, -90);
  for (const side of sides) r.leg(side, -79.5, 86.5, 0, 0, 17);
  const shoulder = shoulderPair(r, -8, 0);
  const start = new Vector3(.274, shoulder.y + (away ? .509 : .535), shoulder.z + (away ? .135 : 0));
  const bottom = new Vector3(.329, .673, away ? -.22 : -.372);
  r.arms(start.lerp(bottom, t).toArray(), [.86, -1, away ? -.10 : .4], away ? [1, .31, .10] : [1, 0, 0]);
  return r.finish();
}

function uprightRow(t: number, narrow: boolean) {
  const r = standing(7);
  shoulderPair(r, 1, (narrow ? 34 : 20) * t, narrow ? 18 * t * t : 0);
  const width = narrow ? .159 : .335;
  const target: Point = [width, .878 + (narrow ? .44 : .254) * t, .19 + (narrow ? .036 : .070) * t];
  r.arms(target, [1, .34 + .4 * t, -.16]);
  return r.finish();
}

/** Circular sweep in the plane of the shoulders, tilted with the rib cage. */
function sweep(r: Rig, side: Side, shoulder: Vector3, arc: number,
               reach: number, tilt: number, elbowDrop: number, invert = false) {
  const a = arc * rad;
  const direction = new Vector3(Math.sin(a), 0, Math.cos(a)).applyAxisAngle(xAxis, tilt * rad);
  const pole = new Vector3(Math.cos(a), -elbowDrop, -Math.sin(a)).applyAxisAngle(xAxis, tilt * rad);
  const axis = new Vector3(0, invert ? 1 : -1, 0).applyAxisAngle(xAxis, tilt * rad);
  const grip = shoulder.clone().addScaledVector(direction, reach);
  r.arm(side, grip.toArray(), pole.toArray(), axis.toArray());
}

function rearFly(t: number, variant: string, bent: boolean) {
  const tilt = bent ? 76 : 0;
  const r = bent ? standing(tilt, 33, -.19) : seated(0);
  const inside = variant === "error_internal";
  const retract = variant === "retract";
  const shoulder = shoulderPair(r, 4 - (retract ? 23 : 6) * t, 7);
  if (!bent) {
    shoulder.y = FLY_HANDLE_Y;
    r.anchors.pivot = new Vector3(.16, CRANE_Y, 0);
  }
  const arc = (bent ? 2 : -8) + (retract ? 94 : 87) * t;
  const reach = .579 - (inside ? .052 * t : 0);
  for (const side of sides) sweep(r, side, shoulder, arc, reach, tilt, inside ? -.15 - .8 * t : .3, inside);
  return r.finish();
}

function pecDeck(t: number, bending: boolean) {
  const r = seated(0);
  const shoulder = shoulderPair(r, -4 + 7 * t, 6);
  shoulder.y = FLY_HANDLE_Y;
  r.anchors.pivot = new Vector3(.16, CRANE_Y, 0);
  const reach = bending ? .414 + .165 * t : .579;
  const arc = (bending ? 63 : 84) * (1 - t) - 11 * t;
  for (const side of sides) sweep(r, side, shoulder, arc, reach, 0, bending ? .65 : .33);
  return r.finish();
}

function cablePose(t: number, rear: boolean, error: boolean, single: boolean) {
  const tilt = rear ? 0 : error ? 2 : 20;
  const r = standing(tilt, rear ? 0 : 11);
  const shoulder = r.scapula("l", rear ? 5 - 6 * t : -4 + 9 * t, 7);
  if (single) {
    r.scapula("r");
    r.arm("r", [.206, .833, .111], [.1, -.45, -.92], [0, 0, -1]);
  } else {
    r.scapula("r", rear ? 5 - 6 * t : -4 + 9 * t, 7);
  }
  const arc = rear ? -7 + (error ? 92 : 84) * t : 77 - 86 * t;
  const sweepTilt = rear ? 0 : tilt + (error ? 16 - 20 * t * t : 47);
  for (const side of sides) {
    if (single && side === "r") continue;
    const point = shoulder.clone();
    if (rear && !single) point.y += side === "l" ? CABLE_GAP : -CABLE_GAP;
    sweep(r, side, point, arc, .56, sweepTilt, .48);
  }
  const pose = r.finish();
  const a = r.anchors;
  a.pulley = rear ? new Vector3(-.847, 1.41, error ? .398 : .974) : new Vector3(1.045, 1.863, error ? .102 : .8);
  a.attachment = pose.grip.clone().lerp(a.pulley, .08 / pose.grip.distanceTo(a.pulley));
  if (!single) {
    a.pulleyRight = a.pulley.clone();
    a.pulleyRight.x *= -1;
    if (rear) a.pulleyRight.y -= 2 * CABLE_GAP;
    a.attachmentRight = pose.rightGrip!.clone().lerp(a.pulleyRight, .08 / pose.rightGrip!.distanceTo(a.pulleyRight));
  }
  return pose;
}

function declinePress(t: number) {
  const r = seated(DECLINE_BACK, .112);
  shoulderPair(r, -6 + 7 * t, 2);
  const pivot = new Vector3(.305, 1.45, .269);
  const reach = .58;
  const angle = (-16 + 33 * t) * rad;
  const grip = pivot.clone().add(new Vector3(0, -reach * Math.cos(angle), reach * Math.sin(angle)));
  r.anchors.pivot = pivot;
  r.arms(grip.toArray(), [1, -.59, -.3]);
  return r.finish();
}

export function upperPose(id: string, t: number, variant: string, execution: string): Pose {
  switch (id) {
    case "rear_delt_fly": return rearFly(t, variant, execution === "bent");
    case "rear_delt_cable": return cablePose(t, true, variant === "error_too_close", execution !== "cross");
    case "smith_overhead_press": return shoulderPress(t, true, variant === "error_far");
    case "db_shoulder_press": return shoulderPress(t, false, false);
    case "upright_row": return uprightRow(t, variant === "error_narrow_high");
    case "pec_deck": return pecDeck(t, variant === "error_bending");
    case "cable_crossover": return cablePose(t, false, variant === "error_upright", false);
    case "decline_machine_press": return declinePress(t);
    case "db_bench_press": return benchPress(t, variant === "error_press_away");
    default: throw new Error("Unknown upper-body motion: " + id);
  }
}
