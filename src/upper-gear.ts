import { Group, Vector3 } from "three";
import type { Pose } from "./motion";
import {
  type Point, type StationUpdate, Parts, child, chrome, steel, frame, rubber, pad, inset,
  red, weights, cable, tower, sides, xAxis, yAxis,
} from "./parts";
import {
  BENCH_BACK, CRANE_Y, DECLINE_BACK, FLY_HANDLE_Y, SEAT_Y, SMITH_DISTANCE, SMITH_Z, upperPose,
} from "./upper-motion";

const rad = Math.PI / 180;
const xyz = (v: Vector3): Point => [v.x, v.y, v.z];

function dumbbells(parent: Group): StationUpdate {
  const left = weights(parent, "lateral");
  const right = left.clone();
  parent.add(right);
  left.name = "leftDumbbell";
  right.name = "rightDumbbell";
  return pose => {
    left.position.copy(pose.grip);
    left.quaternion.setFromUnitVectors(xAxis, pose.gripAxis.clone().normalize());
    right.position.copy(pose.rightGrip!);
    // Both bells are symmetric. Reverse the mirrored axis to avoid the 180° singularity.
    right.quaternion.setFromUnitVectors(xAxis, pose.rightAxis!.clone().negate().normalize());
  };
}

function flatBench(parent: Group) {
  const p = new Parts();
  for (const z of [-.721, .094]) {
    p.feet(z, .487);
    p.post([0, .053, z], [0, .33, z], .069);
    p.box([0, .34, z], [.214, .026, .107], steel);
  }
  p.box([0, .322, -.336], [.068, .068, 1.032]);
  p.box([0, .365, -.334], [.288, .042, 1.08], inset, .014);
  p.box([0, .4, -.334], [.3, .07, 1.095], pad, .03);
  p.bake(parent);
}

/** Seat, adjustable column and optional torso pad, relative to the pelvis. */
function chair(parent: Group, pitch: number, back: "chest" | "back") {
  const p = new Parts();
  const bench = child(parent);
  bench.name = "upperSeat";
  p.feet(-.244, .46);
  p.feet(.199, .469);
  p.box([0, .062, -.026], [.081, .061, .497]);
  p.post([0, .065, .064], [0, .232, .064], .082);
  p.post([0, .232, .064], [0, .316, .064], .059, steel);
  p.axle([0, .205, .064], .014, .117, red);
  p.box([0, .312, .066], [.171, .045, .272], frame);
  p.box([0, .348, .066], [.294, .055, .352], pad, .023);
  if (back === "chest") {
    p.post([0, .064, .205], [0, .867, .217], .049);
    p.box([0, .822, .18], [.219, .319, .076], pad, .034);
    p.axle([0, .638, .214], .016, .075, red);
  } else {
    const point = (dy: number, z: number) =>
      new Vector3(0, dy, z).applyAxisAngle(xAxis, pitch * rad).add(new Vector3(0, SEAT_Y, 0));
    const base = point(-.034, -.19);
    p.post([0, .06, -.2], xyz(base), .064);
    p.post(xyz(base), xyz(point(.51, -.19)), .061);
    p.axle(xyz(base), .047, .103, steel);
    p.axle(xyz(base), .022, .119, red);
    p.box(xyz(point(.264, -.171)), [.245, .641, .032], inset, .014, pitch * rad);
    p.box(xyz(point(.264, -.139)), [.271, .646, .065], pad, .026, pitch * rad);
  }
  p.bake(bench);
  return bench;
}

function smith(parent: Group): StationUpdate {
  const bench = chair(parent, BENCH_BACK, "back");
  const p = new Parts();
  const bar = child(parent);
  bar.name = "smithBar";
  p.feet(-.404, 1.249);
  p.feet(.499, 1.249);
  p.box([0, 1.733, -.19], [1.248, .071, .07]);
  for (const s of sides) {
    const x = s * .598;
    p.box([x, .072, .047], [.07, .072, .976]);
    p.box([x, .903, -.19], [.07, 1.677, .07]);
    p.post([x, .08, -.415], [x, .431, -.19], .055);
    p.box([x, 1.733, -.066], [.068, .073, .366]);
    p.rod([x, .081, SMITH_Z], [x, 1.713, SMITH_Z], .018);
    p.box([x, 1.02, SMITH_Z], [.064, .042, .061], red);
    for (let i = 0; i < 10; i++) p.axle([x, .667 + .099 * i, -.153], .009, .082, steel);
  }
  p.bake(parent);
  p.axle([0, 0, 0], .014, 1.83);
  for (const s of sides) {
    const x = s * .598;
    p.axle([s * .317, 0, 0], .0145, .203, steel);
    p.rod([x, -.066, 0], [x, .066, 0], .034, frame);
    p.rod([x, .047, 0], [x, .059, 0], .035, red);
    p.axle([s * .79, 0, 0], .024, .267);
    p.axle([s * .686, 0, 0], .041, .021, steel);
    p.plate(s * .739, .148, .06);
    p.plate(s * .797, .115, .047);
    p.axle([s * .844, 0, 0], .038, .019, red);
  }
  p.bake(bar);
  return (pose, _, variant) => {
    bench.position.z = variant === "error_far" ? -SMITH_DISTANCE : 0;
    bar.position.set(0, pose.grip.y, SMITH_Z);
  };
}

function handle(parent: Group, name: string) {
  const grip = child(parent);
  grip.name = name;
  const p = new Parts();
  p.rod([0, -.081, 0], [0, .081, 0], .015, rubber, 16);
  for (const s of sides) {
    p.rod([0, s * .065, 0], [0, s * .071, 0], .0165, red, 16);
    p.rod([0, s * .072, 0], [0, s * .084, 0], .018, steel, 16);
  }
  p.bake(grip);
  return grip;
}

/** Each upper lever has a second pivot, allowing the handle to swing independently. */
function flyLever(parent: Group, s: number) {
  const p = new Parts();
  const shoulder = child(parent);
  const elbow = child(shoulder);
  const outer = child(elbow);
  outer.name = s > 0 ? "leftFlyLink" : "rightFlyLink";
  const grip = handle(parent, s > 0 ? "leftFlyHandle" : "rightFlyHandle");
  const a = .331, b = .265;
  shoulder.position.set(s * .16, CRANE_Y, 0);
  p.box([0, 0, a/2], [.044, .047, a + .027]);
  p.rod([0, -.043, 0], [0, .045, 0], .041, steel);
  p.rod([0, .035, 0], [0, .051, 0], .042, red);
  p.bake(shoulder);
  elbow.position.set(0, -.044, a);
  p.rod([0, -.034, 0], [0, .073, 0], .032, steel);
  p.box([0, 0, b/2], [.04, .042, b + .025]);
  p.bake(elbow);
  outer.position.set(0, 0, b);
  p.rod([0, .023, 0], [0, FLY_HANDLE_Y - CRANE_Y + .121, 0], .016, chrome);
  p.rod([0, -.117, 0], [0, -.153, 0], .023, frame);
  p.bake(outer);
  return (target: Vector3) => {
    const x = target.x - shoulder.position.x;
    const z = target.z - shoulder.position.z;
    const bend = -s * Math.acos(Math.max(-1, Math.min(1, (x*x + z*z - a*a - b*b) / (2*a*b))));
    shoulder.rotation.y = Math.atan2(x, z) - Math.atan2(b * Math.sin(bend), a + b * Math.cos(bend));
    elbow.rotation.y = bend;
    grip.position.copy(target);
  };
}

function pecMachine(parent: Group, rear: boolean): StationUpdate {
  const p = new Parts();
  chair(parent, 0, rear ? "chest" : "back");
  const z = rear ? .818 : -.442;
  const stack = tower(p, parent, 0, z, 1.568, .253);
  p.feet(z, .625);
  p.box([0, .052, z/2], [.067, .063, Math.abs(z)]);
  p.box([0, 1.552, z/2], [.069, .063, Math.abs(z) + .054]);
  p.box([0, 1.548, 0], [.369, .056, .075]);
  p.post([0, 1.293, z], [0, 1.535, z * .56], .045);
  p.bake(parent);
  const left = flyLever(parent, 1), right = flyLever(parent, -1);
  return pose => {
    left(pose.grip);
    right(pose.rightGrip!);
    stack.position.y = .32 * Math.max(0, rear ? .573 - pose.grip.z : pose.grip.z - .045);
  };
}

function pulleySide(parent: Group, rear: boolean, s: number, loaded: boolean) {
  const p = new Parts();
  const block = child(parent);
  const axis = rear ? -.847 * s : 1.045 * s;
  const x = axis + Math.sign(axis) * .164;
  const height = rear ? 1.733 : 1.992;
  const stack = tower(p, block, x, 0, height, .175);
  const sideName = s > 0 ? "left" : "right";
  block.name = sideName + "Column";
  p.box([x, .043, 0], [.072, .062, .554]);
  for (const sign of sides) p.box([x, .035, sign*.264], [.085, .069, .096], rubber);
  const y = rear ? (s > 0 ? 1.41 : 1.334) : 1.863;
  p.box([(x+axis)/2, y + .015, 0], [.176, .06, .061]);
  p.pulley(axis, y + .045, 0, .045);
  p.bake(block);
  const rigging = loaded ? parent : block;
  const move = cable(rigging, sideName + "UpperCable");
  const ends = [cable(rigging), cable(rigging)];
  const grip = handle(rigging, sideName + "CableGrip");
  if (!loaded) {
    const resting = new Vector3(axis, y - .16, 0);
    grip.position.copy(resting);
    grip.rotation.z = Math.PI / 2;
    const end = new Vector3(axis, y - .08, 0);
    for (const sign of sides) ends[sign > 0 ? 0 : 1](new Vector3(axis + sign * .074, y - .16, 0), end);
    move(end, new Vector3(axis, y, 0));
    return (pose: Pose) => { block.position.z = pose.anchors!.pulley.z; };
  }
  const edge = new Vector3();
  return (pose: Pose, baseline: number) => {
    const a = pose.anchors!;
    const pulley = s > 0 ? a.pulley : a.pulleyRight;
    const attach = s > 0 ? a.attachment : a.attachmentRight;
    const point = s > 0 ? pose.grip : pose.rightGrip!;
    const direction = (s > 0 ? pose.gripAxis : pose.rightAxis!).clone().normalize();
    if (direction.y < 0) direction.negate();
    block.position.z = pulley.z;
    grip.position.copy(point);
    grip.quaternion.setFromUnitVectors(yAxis, direction);
    move(attach, pulley);
    ends[0](edge.copy(point).addScaledVector(direction, .077), attach);
    ends[1](edge.copy(point).addScaledVector(direction, -.077), attach);
    stack.position.y = .38 * Math.max(0, point.distanceTo(pulley) - baseline);
  };
}

function crossStation(parent: Group, rear: boolean, single: boolean): StationUpdate {
  const left = pulleySide(parent, rear, 1, true);
  const right = pulleySide(parent, rear, -1, !single);
  const rail = child(parent);
  const p = new Parts();
  const width = rear ? 2.023 : 2.419;
  const height = rear ? 1.733 : 1.992;
  p.box([0, height - .033, 0], [width, .052, .052]);
  p.box([0, height - .007, 0], [.214, .011, .05], red);
  p.bake(rail);
  let currentVariant = "";
  let leftLength = 0, rightLength = 0;
  return (pose, _, variant) => {
    if (variant !== currentVariant) {
      const first = upperPose(rear ? "rear_delt_cable" : "cable_crossover", 0, variant, single ? "single" : "cross");
      leftLength = first.grip.distanceTo(first.anchors!.pulley);
      if (!single) rightLength = first.rightGrip!.distanceTo(first.anchors!.pulleyRight);
      currentVariant = variant;
    }
    left(pose, leftLength);
    right(pose, rightLength);
    rail.position.z = pose.anchors!.pulley.z;
  };
}

function declineMachine(parent: Group): StationUpdate {
  const p = new Parts();
  const seat = chair(parent, DECLINE_BACK, "back");
  seat.position.z = .112;
  p.feet(-.322, 1.059);
  p.feet(.558, 1.059);
  p.box([0, .058, -.234], [.077, .067, .337]);
  p.box([0, 1.426, -.316], [1.012, .066, .065]);
  for (const s of sides) {
    const x = s * .486;
    p.box([x, .066, .119], [.072, .069, .935]);
    p.box([x, .765, -.316], [.058, 1.428, .062]);
    p.box([x, 1.45, -.02], [.066, .069, .597]);
    p.post([x, 1.181, -.316], [x, 1.431, -.079], .048);
    p.axle([x, 1.45, .269], .046, .148, steel);
  }
  p.bake(parent);
  const arms = sides.map(s => {
    const arm = child(parent);
    arm.name = s > 0 ? "leftPressLever" : "rightPressLever";
    arm.position.set(s * .486, 1.45, .269);
    p.post([0, 0, 0], [0, -.58, 0], .044);
    p.axle([0, 0, 0], .034, .173, red);
    p.axle([-s*.126, -.58, 0], .015, .273, chrome);
    p.axle([-s*.181, -.58, 0], .016, .145, rubber);
    p.axle([-s*.258, -.58, 0], .017, .01, red);
    p.post([0, -.293, 0], [0, -.293, .191], .037);
    p.rod([0, -.293, .191], [s * .215, -.293, .191], .022);
    const plate = child(arm);
    p.bake(arm);
    p.plate(s*.118, .149, .056);
    p.axle([s*.159, 0, 0], .029, .016, red);
    p.bake(plate);
    plate.position.set(0, -.293, .191);
    return arm;
  });
  return pose => {
    const pivot = pose.anchors!.pivot;
    const angle = Math.atan2(pivot.z - pose.grip.z, pivot.y - pose.grip.y);
    for (const arm of arms) arm.rotation.x = angle;
  };
}

export function upperStation(id: string, parent: Group, execution: string): StationUpdate {
  switch (id) {
    case "rear_delt_fly": return execution === "bent" ? dumbbells(parent) : pecMachine(parent, true);
    case "rear_delt_cable": return crossStation(parent, true, execution !== "cross");
    case "smith_overhead_press": return smith(parent);
    case "db_shoulder_press":
      chair(parent, BENCH_BACK, "back");
      return dumbbells(parent);
    case "upright_row": {
      const bar = weights(parent, "curl");
      bar.name = "uprightBar";
      return pose => { bar.position.set(0, pose.grip.y, pose.grip.z); };
    }
    case "pec_deck": return pecMachine(parent, false);
    case "cable_crossover": return crossStation(parent, false, false);
    case "decline_machine_press": return declineMachine(parent);
    case "db_bench_press":
      flatBench(parent);
      return dumbbells(parent);
    default: throw new Error("Unknown upper-body equipment: " + id);
  }
}
