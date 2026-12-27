import { Vector3 } from "three";
import { Rig } from "./rig";
import type { Pose } from "./motion";

const radians = Math.PI / 180;
const sides = ["l", "r"] as const;
export const T_BAR = { y: .124, z: -1.244, length: 1.482, width: .227 } as const;
export const DB_SUPPORT = [ .192, .310, .369 ] as const;
export const BLOCKS = {
  seated_cable_row: [0, .715, 1.095],
  frontal_pulldown: [0, 1.736, 1.095],
  pullover_cable: [0, 2.141, 1.516],
} as const;

function stand(rig: Rig, thigh: number, knee: number, spread: number) {
  for (const side of sides) rig.leg(side, thigh, knee, 0, spread);
  rig.offset.y += .0641 - rig.point("foot_l").y;
}

function scapulae(rig: Rig, drift: number, lift = 0, shrug = 0) {
  for (const side of sides) rig.scapula(side, drift, lift, shrug);
}

function row(t: number, variant: string) {
  const high = variant === "high_angle";
  const curl = variant === "error_elbow_back" ? t * t : 0;
  const rig = new Rig(.82, -.18, high ? 50 : 80, 20 * curl, 0, 2);
  stand(rig, -30, 40, 7);
  scapulae(rig, 6 - (high ? 22 : 9) * t + 6 * curl, 7 * (1 - t), high ? 5 * t : 0);
  const startY = high ? .603 : .352;
  const startZ = high ? .277 : .324;
  const endY = high ? .791 : .591;
  const endZ = high ? .208 : .153;
  rig.arms(
    [high ? .281 : .238, startY + t * (endY - startY) + .062 * curl, startZ + t * (endZ - startZ) - .046 * curl],
    [high ? .58 : .31, .38 * t + .24 * curl, -1],
  );
  return rig.finish();
}

function tBar(t: number, variant: string) {
  const high = variant === "high_torso";
  const far = variant === "error_far";
  const rig = new Rig(.82, far ? -.335 : -.18, high ? 50 : 70);
  stand(rig, -30, 40, 9);
  scapulae(rig, 7 - (high ? 23 : 14) * t, 6 * (1 - t), high ? 6 * t : 0);
  // The handle and the plates are on one rigid lever, so both follow circular arcs.
  const pivot = rig.anchors.pivot = new Vector3(0, T_BAR.y, T_BAR.z);
  const start = high ? .319 : .217;
  const end = high ? .422 : far ? .377 : .318;
  const angle = start + (end - start) * t;
  const handle = rig.anchors.handle = pivot.clone().add(
    new Vector3(0, Math.sin(angle), Math.cos(angle)).multiplyScalar(T_BAR.length),
  );
  rig.arms([T_BAR.width, handle.y, handle.z], [high ? .65 : .34, .44 * t, -1]);
  return rig.finish();
}

function oneArm(t: number, variant: string) {
  const drop = variant === "error_drop_scapula" ? t * t : 0;
  const rig = new Rig(.82, -.18, 83 - 2 * drop, 0, 22 * drop);
  stand(rig, -30, 40, 6);
  rig.scapula("r", 6 + 12 * drop, 7, 7 * drop);
  rig.arm("r", DB_SUPPORT, [.15, 0, -1]);
  rig.scapula("l", 7 - 13 * t, 7 * (1 - t));
  rig.arm("l", [.266, .332 + .238 * t + .187 * drop, .329 - .212 * t - .043 * drop],
    [.23, .36 * t, -1], [0, 0, -1]);
  return rig.finish();
}

function attach(rig: Rig, id: keyof typeof BLOCKS) {
  const pose = rig.finish();
  const pulley = rig.anchors.pulley = new Vector3(...BLOCKS[id]);
  const center = pose.grip.clone().setX(0);
  rig.anchors.attachment = center.clone().addScaledVector(pulley.clone().sub(center).normalize(), .068);
  return pose;
}

function seated(t: number, variant: string, frontal: boolean) {
  const retract = variant === "retract";
  const lean = variant === "error_lean_back" ? t : 0;
  const rig = new Rig(.466, 0, frontal ? -15 : -32 * lean);
  for (const side of sides) rig.leg(side, -102, 36, -65, 3, 3);
  scapulae(rig, 10 - (retract ? 27 : 13) * t - 11 * lean, (frontal ? 27 : 9) * (1 - t), 7 * lean);
  if (frontal) {
    rig.arms([.194, 1.291 - .524 * t, .327 - .17 * t], [.34, -1, -.25 - .5 * t]);
    return attach(rig, "frontal_pulldown");
  }
  rig.arms(
    [.205, .715 + .104 * lean, .506 - .181 * t - (retract ? .083 * t : 0) - .218 * lean],
    [.35 + .18 * lean, -1, -.68 * t],
  );
  return attach(rig, "seated_cable_row");
}

function pullover(t: number, variant: string) {
  const narrow = variant === "error_narrow_triceps";
  const rig = new Rig(.875, narrow ? .13 : -.142, narrow ? 23 : 42);
  stand(rig, -9, 13, 5);
  if (narrow) {
    scapulae(rig, 0);
    const angle = (-16 - 68 * t) * radians;
    rig.arms([.12, 1.073 + .306 * Math.sin(angle), .269 + .306 * Math.cos(angle)], [.35, -.16, -1]);
  } else {
    scapulae(rig, 7 - 8 * t, 34 * (1 - t));
    const shoulder = rig.point("upper_arm_l");
    const angle = (18 - 124 * t) * radians;
    const dy = Math.sin(angle), dz = Math.cos(angle);
    rig.arms([.264, shoulder.y + (.544 + .008 * t) * dy, shoulder.z + (.544 + .008 * t) * dz], [.54, -dz, dy]);
  }
  return attach(rig, "pullover_cable");
}

export function backPose(id: string, t: number, variant: string, _execution: string): Pose {
  switch (id) {
    case "barbell_row": return row(t, variant);
    case "tbar_row": return tBar(t, variant);
    case "db_row_one_arm": return oneArm(t, variant);
    case "seated_cable_row": return seated(t, variant, false);
    case "frontal_pulldown": return seated(t, variant, true);
    case "pullover_cable": return pullover(t, variant);
    default: throw new Error("Unknown back exercise " + id);
  }
}
