import { Matrix4, Quaternion, Vector3 } from "three";
import { armRig as rig } from "./motion-rig";

type Triple = readonly [number, number, number];
const vec = (value: Triple) => new Vector3(...value);
const x = new Vector3(1, 0, 0);
const deg = Math.PI / 180;
const rotate = (axis: Vector3, angle: number) =>
  new Quaternion().setFromAxisAngle(axis, angle * deg);
const clamp = (n: number, a: number, b: number) => Math.max(a, Math.min(b, n));

const upper = vec(rig.forearm).sub(vec(rig.upper_arm));
const lower = vec(rig.radius).sub(vec(rig.forearm));
const wrist = vec(rig.hand).sub(vec(rig.radius));
const elbowAxis = vec(rig.forearmAxes.flexion).normalize();
const turnAxis = vec(rig.radiusAxes.supination).normalize();
const palm = vec(rig.palm);
const across = vec(rig.along).normalize();

function frame(direction: Vector3, pole: Vector3) {
  const u = direction.clone().normalize();
  const v = u.clone().cross(pole).normalize();
  return new Quaternion().setFromRotationMatrix(
    new Matrix4().makeBasis(u, v, u.clone().cross(v))
  );
}

/** Solve the elbow hinge, then align its plane to a guide on the outside of the elbow.
 * The radius turns about its own axis. Contact is solved again after each wrist change. */
export function reach(target: Vector3, pole: Vector3, underhand = false, slope = 0, gripAxis?: Vector3) {
  const axis = gripAxis?.clone().normalize() ?? (underhand ? x.clone().negate() : new Vector3(1, -slope, 0).normalize());
  const world = frame(target, pole);
  let shoulder = new Quaternion();
  let elbow = new Quaternion();
  let twist = underhand ? 0 : -140;
  let hand = new Quaternion();
  let radius = new Quaternion();
  const iterations = gripAxis ? 12 : 8;
  for (let pass = 0; pass < iterations; pass++) {
    radius = rotate(turnAxis, twist);
    const distal = palm.clone().applyQuaternion(hand).add(wrist).applyQuaternion(radius).add(lower);
    const axial = upper.dot(elbowAxis) * distal.dot(elbowAxis);
    const cosTerm = upper.dot(distal) - axial;
    const sinTerm = upper.dot(elbowAxis.clone().cross(distal));
    const projection = (target.lengthSq() - upper.lengthSq() - distal.lengthSq()) / 2;
    const angle = Math.atan2(sinTerm, cosTerm) +
      Math.acos(clamp((projection - axial) / Math.hypot(cosTerm, sinTerm), -1, 1));
    elbow = rotate(elbowAxis, clamp(angle / deg, 1, 149));
    const line = distal.applyQuaternion(elbow).add(upper);
    shoulder = world.clone().multiply(frame(line, upper).invert());
    if (pass === iterations - 1) break;
    const localAxis = axis.clone().applyQuaternion(shoulder.clone().multiply(elbow).invert());
    const desired = Math.atan2(
      turnAxis.dot(across.clone().cross(localAxis)),
      across.dot(localAxis) - across.dot(turnAxis) * localAxis.dot(turnAxis)
    ) / deg;
    const nearest = desired + Math.round((twist - desired) / 360) * 360;
    twist = clamp(nearest, -170, 8);
    hand.setFromUnitVectors(across, localAxis.applyQuaternion(rotate(turnAxis, -twist)));
  }
  return { shoulder, elbow, radius, hand };
}
