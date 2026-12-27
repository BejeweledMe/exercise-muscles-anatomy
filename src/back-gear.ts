import { Group, Vector3 } from "three";
import {
  Parts, child, chrome, steel, frame, rubber, pad, inset, red, weights, cable, tower, sides,
  type StationUpdate,
} from "./parts";
import { BLOCKS, DB_SUPPORT, T_BAR, backPose } from "./back-motion";

const horizontal = new Vector3(1, 0, 0);
const forward = new Vector3(0, 0, 1);

function barbell(parent: Group): StationUpdate {
  const bar = child(parent);
  bar.name = "rowBarbell";
  const p = new Parts();
  p.axle([0, 0, 0], .014, 1.274);
  for (const s of sides) {
    p.axle([s * .257, 0, 0], .0146, .218, steel);
    p.axle([s * .538, 0, 0], .032, .025, steel);
    p.axle([s * .642, 0, 0], .022, .211);
    p.plate(s * .585, .149, .058);
    p.plate(s * .638, .116, .042);
    p.axle([s * .68, 0, 0], .034, .031, red);
    p.axle([s * .747, 0, 0], .024, .008, frame);
  }
  p.bake(bar);
  return pose => { bar.position.copy(pose.grip).x = 0; };
}

function tBar(parent: Group): StationUpdate {
  const p = new Parts();
  const { y, z, length, width } = T_BAR;
  p.feet(z, .50);
  p.feet(.415, .49);
  p.box([0, .041, (z + .415) / 2], [.071, .056, .415 - z], frame);
  for (const s of sides) {
    p.box([s * .055, .095, z], [.023, .111, .108], steel);
    p.axle([s * .073, y, z], .018, .014, chrome);
  }
  p.axle([0, y, z], .024, .141, inset);
  p.bake(parent);

  const lever = child(parent);
  lever.name = "tBarLever";
  lever.position.set(0, y, z);
  p.rod([0, 0, 0], [0, 0, length + .019], .028, frame);
  p.rod([0, 0, .04], [0, 0, .213], .036, steel);
  p.axle([0, 0, length], .014, .644);
  for (const s of sides) {
    p.rod([0, 0, length - .16], [s * .134, 0, length], .011, steel);
    p.axle([s * width, 0, length], .016, .160, rubber);
    p.axle([s * (width + .085), 0, length], .019, .012, red);
  }
  p.bake(lever);
  const discs = child(lever);
  discs.name = "tBarPlates";
  discs.rotation.y = -Math.PI / 2;
  discs.position.z = length;
  p.axle([.125, 0, 0], .023, .25, chrome);
  p.axle([.067, 0, 0], .032, .021, steel);
  p.plate(.106, .137, .057);
  p.plate(.16, .113, .046);
  p.axle([.206, 0, 0], .032, .03, red);
  p.bake(discs);
  const direction = new Vector3();
  return pose => {
    direction.subVectors(pose.anchors!.handle, lever.position).normalize();
    lever.quaternion.setFromUnitVectors(forward, direction);
  };
}

function oneArm(parent: Group): StationUpdate {
  const dumbbell = weights(parent, "lateral");
  dumbbell.name = "rowDumbbell";
  const support = child(parent);
  support.name = "rowSupport";
  support.position.set(-DB_SUPPORT[0], DB_SUPPORT[1], DB_SUPPORT[2]);
  const p = new Parts();
  const baseY = .034 - DB_SUPPORT[1];
  p.box([0, baseY, 0], [.266, .046, .343], frame);
  for (const sign of sides) {
    p.box([0, baseY, sign * .141], [.273, .068, .047], rubber);
    p.box([sign * .106, baseY / 2, 0], [.031, -baseY, .049], steel);
    p.axle([sign * .106, 0, 0], .021, .043, frame);
    p.axle([sign * .081, 0, 0], .019, .008, red);
  }
  p.axle([0, 0, 0], .015, .169, rubber);
  p.bake(support);
  return pose => {
    dumbbell.position.copy(pose.grip);
    dumbbell.quaternion.setFromUnitVectors(horizontal, pose.gripAxis);
  };
}

function rowSeat(p: Parts, towerZ: number) {
  p.feet(-.106, .476);
  p.box([0, .054, (towerZ - .106) / 2], [.073, .072, towerZ + .106]);
  p.box([0, .192, .049], [.091, .276, .083], frame);
  p.box([0, .310, .046], [.134, .051, .358], steel);
  p.box([0, .345, .046], [.315, .053, .391], pad, .024);
  const pitch = -65 * Math.PI / 180;
  for (const s of sides) {
    const x = s * .145;
    p.post([0, .080, .999], [x, .408, .906], .041, frame);
    p.box([x, .404, .884], [.217, .035, .323], steel, .009, pitch);
    p.box([x, .413, .865], [.198, .009, .309], rubber, .004, pitch);
    for (let j = -3; j <= 3; j++) {
      const d = j * .042;
      p.box([x, .416 - d * Math.sin(pitch), .860 + d * Math.cos(pitch)], [.169, .004, .012], frame, .002, pitch);
    }
  }
}

function cableRow(parent: Group, id: keyof typeof BLOCKS): StationUpdate {
  const p = new Parts();
  const standing = id === "pullover_cable";
  const frontal = id === "frontal_pulldown";
  const [, y, z] = BLOCKS[id];
  const towerZ = z + .288;
  const top = standing || frontal ? y + .096 : 1.25;
  p.feet(towerZ, .58);
  const stack = tower(p, parent, 0, towerZ, top);
  stack.name = id + "Stack";
  if (standing) {
    p.feet(z - .161, .58);
    p.box([0, .054, z + .064], [.072, .076, .45]);
  } else rowSeat(p, towerZ);
  const rollerY = y + (standing || frontal ? -.031 : .048);
  const rollerZ = z + (standing || frontal ? .037 : 0);
  p.pulley(0, rollerY, rollerZ, .048);
  for (const s of sides) {
    p.post([s * .036, rollerY, rollerZ], [s * .036, rollerY + .087, towerZ - .034], .025);
  }
  p.box([0, rollerY + .08, towerZ - .078], [.214, .046, .051], steel);
  if (!standing && !frontal) p.post([0, .061, z + .072], [0, rollerY, z + .072], .046);
  p.bake(parent);

  const handle = child(parent);
  handle.name = id + "Bar";
  const width = standing ? .352 : .272;
  p.axle([0, 0, 0], .014, width * 2);
  p.axle([0, 0, 0], .024, .046, steel);
  for (const s of sides) {
    p.axle([s * (width - .078), 0, 0], .015, .143, rubber);
    p.axle([s * width, 0, 0], .019, .012, red);
  }
  p.rod([0, 0, 0], [0, 0, .068], .0105, chrome);
  p.rod([0, 0, .046], [0, 0, .073], .016, rubber);
  p.bake(handle);
  const line = cable(parent, id + "Cable");
  const direction = new Vector3();
  // The same machine can start with a different length of exposed cable for each grip.
  const initial = new Map<string, number>();
  return (pose, _joints, variant) => {
    const { pulley, attachment } = pose.anchors!;
    let start = initial.get(variant);
    if (start === undefined) {
      const home = backPose(id, 0, variant, "").anchors!;
      start = home.attachment.distanceTo(home.pulley);
      initial.set(variant, start);
    }
    handle.position.copy(pose.grip).x = 0;
    direction.subVectors(pulley, attachment).normalize();
    handle.quaternion.setFromUnitVectors(forward, direction);
    line(attachment, pulley);
    stack.position.y = Math.max(0, attachment.distanceTo(pulley) - start) * (standing ? .5 : 1);
  };
}

export function backStation(id: string, parent: Group, _execution: string): StationUpdate {
  switch (id) {
    case "barbell_row": return barbell(parent);
    case "tbar_row": return tBar(parent);
    case "db_row_one_arm": return oneArm(parent);
    case "seated_cable_row":
    case "frontal_pulldown":
    case "pullover_cable": return cableRow(parent, id);
    default: throw new Error("Unknown rowing station " + id);
  }
}
