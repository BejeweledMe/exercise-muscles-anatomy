import {
  Bone, BufferGeometry, CylinderGeometry, Group, LatheGeometry, Mesh, MeshStandardMaterial,
  Quaternion, TorusGeometry, Vector2, Vector3,
} from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { BENCH, type Pose } from "./motion";



type Point = [number, number, number];
type Surface = MeshStandardMaterial;
const xAxis = new Vector3(1, 0, 0);
const yAxis = new Vector3(0, 1, 0);
const alongX = new Quaternion().setFromUnitVectors(yAxis, xAxis);
const sides = [-1, 1] as const;
const material = (color: number, metalness: number, roughness: number) =>
  new MeshStandardMaterial({ color, metalness, roughness });
const chrome = material(0xd3dbe1, .54, .27);
const steel = material(0x84909c, .34, .39);
const frame = material(0x48505b, .24, .45);
const rubber = material(0x242932, .03, .82);
const pad = material(0x303640, .02, .64);
const inset = material(0x131821, .06, .64);
const red = material(0xe53838, .14, .42);

export type StationUpdate = (pose: Pose, joints: Record<string, Bone>, variant: string) => void;
export type {Point, Surface};
export {Parts, xAxis, yAxis, child, chrome, steel, frame, rubber, pad, inset, red, weights, cable, tower, sides, seat, benchFrame};

/** Bake rigid parts into one draw per surface. Only moving subassemblies need transforms. */
class Parts {
  private readonly pieces = new Map<Surface, BufferGeometry[]>();

  private add(shape: BufferGeometry, surface: Surface, point: Point, turn?: Quaternion) {
    if (turn) shape.applyQuaternion(turn);
    shape.translate(...point);
    if (!this.pieces.has(surface)) this.pieces.set(surface, []);
    this.pieces.get(surface)!.push(shape.index ? shape.toNonIndexed() : shape);
  }

  box(at: Point, size: Point, finish = frame, bevel = .007, pitch = 0) {
    this.add(new RoundedBoxGeometry(...size, 1, bevel), finish, at,
      new Quaternion().setFromAxisAngle(xAxis, pitch));
  }

  post(a: Point, b: Point, width: number, finish = frame) {
    const v = new Vector3(...b).sub(new Vector3(...a));
    this.add(new RoundedBoxGeometry(width, v.length(), width, 1, .006), finish,
      v.clone().multiplyScalar(.5).add(new Vector3(...a)).toArray(),
      new Quaternion().setFromUnitVectors(yAxis, v.normalize()));
  }

  rod(a: Point, b: Point, radius: number, finish = chrome, count = 24) {
    const v = new Vector3(...b).sub(new Vector3(...a));
    this.add(new CylinderGeometry(radius, radius, v.length(), count), finish,
      v.clone().multiplyScalar(.5).add(new Vector3(...a)).toArray(),
      new Quaternion().setFromUnitVectors(yAxis, v.normalize()));
  }

  axle(at: Point, radius: number, length: number, finish = chrome) {
    this.add(new CylinderGeometry(radius, radius, length, 36), finish, at, alongX);
  }

  rim(at: Point, radius: number, thickness: number, finish: Surface) {
    this.add(new TorusGeometry(radius, thickness, 7, 40).rotateY(Math.PI/2), finish, at);
  }

  plate(center: number, radius: number, width: number) {
    const h = width / 2;
    const edge = Math.min(.007, width * .19);
    const section = [
      [.019, -h], [radius - edge, -h], [radius, -h + edge], [radius, h - edge],
      [radius - edge, h], [radius * .83, h], [radius * .76, h - edge * .55],
      [radius * .52, h - edge * .55], [radius * .46, h], [.019, h],
    ];
    const shape = new LatheGeometry(section.map(([r, y]) => new Vector2(r, y)), 48);
    const side = Math.sign(center);
    this.add(shape, rubber, [center, 0, 0],
      new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), -side * Math.PI / 2));
    this.rim([center + side * h, 0, 0], radius * .86, radius * .021, red);
    this.rim([center + side * h, 0, 0], radius * .45, .002, frame);
    this.axle([center, 0, 0], .024, width + .006, steel);
  }

  feet(z: number, width: number) {
    this.box([0, .044, z], [width, .06, .078]);
    for (const s of sides) this.box([s * (width / 2 - .027), .04, z], [.074, .08, .09], rubber);
  }

  pulley(x: number, y: number, z: number, r = .05) {
    this.axle([x, y, z], r, .041, inset);
    this.axle([x, y, z], r * .76, .045, steel);
    this.axle([x, y, z], .014, .069, rubber);
    this.axle([x, y, z], .008, .071, chrome);
  }

  bake(parent: Group) {
    for (const [surface, pieces] of this.pieces) {
      const geometry = mergeGeometries(pieces);
      parent.add(new Mesh(geometry, surface));
      pieces.forEach(piece => piece.dispose());
    }
    this.pieces.clear();
  }
}

function child(parent: Group) {
  const g = new Group();
  parent.add(g);
  return g;
}

function weights(parent: Group, variant: "curl" | "bench" | "lateral") {
  const bar = child(parent);
  const p = new Parts();
  if (variant === "lateral") {
    p.axle([0, 0, 0], .014, .245);
    for (const s of sides) {
      p.plate(s * .097, .078, .059);
      p.axle([s * .129, 0, 0], .022, .008, inset);
      p.axle([s * .134, 0, 0], .012, .004, red);
      p.axle([s * .059, 0, 0], .019, .009, steel);
    }
  } else {
    const heavy = variant === "bench";
    const collar = heavy ? .651 : .45;
    const end = heavy ? .94 : .674;
    p.axle([0, 0, 0], .014, 2 * collar);
    for (const s of sides) {
      p.axle([s * (collar + end) / 2, 0, 0], .022, end - collar);
      p.axle([s * collar, 0, 0], .036, .035, steel);
      p.axle([s * (collar + .012), 0, 0], .037, .009, red);
      p.plate(s * (collar + .052), heavy ? .193 : .128, .063);
      if (heavy) p.plate(s * (collar + .114), .15, .051);
      const lock = collar + (heavy ? .159 : .104);
      p.axle([s * lock, 0, 0], .033, .033, red);
      p.axle([s * end, 0, 0], .023, .009, frame);
      p.axle([s * (end + .005), 0, 0], .015, .003, red);
      const handle = heavy ? .318 : .206;
      p.axle([s * handle, 0, 0], .0145, .226, steel);
      for (const k of sides) p.axle([s * (handle + k * .107), 0, 0], .015, .006);
    }
  }
  p.bake(bar);
  return bar;
}

function benchFrame(parent: Group) {
  const p = new Parts();
  p.feet(-.636, 1.03);
  p.feet(.206, .476);
  p.box([0,.065,-.216], [.083,.08,.85]);
  p.box([0,.315,-.26], [.081,.072,1.03]);
  for (const z of [-.61, .167]) {
    p.post([0,.065,z], [0,.316,z], .072);
    p.box([0,.348,z], [.222,.013,.097], steel);
  }
  // The hinge is where the two pad planes intersect under the fixed hip joint.
  const angle = BENCH.incline * Math.PI / 180;
  const hinge = BENCH.hipZ - (BENCH.hipY - BENCH.padY) * Math.tan(angle / 2);
  const seatDepth = .282 - hinge - .005;
  const seatZ = .282 - seatDepth / 2;
  p.box([0, .372, seatZ], [.298, .052, seatDepth], inset, .017);
  p.box([0, .401, seatZ], [.303, .068, seatDepth], pad, .021);
  p.bake(parent);
  const back = child(parent);
  back.name = "benchBack";
  back.position.set(0, BENCH.padY, hinge);
  const length = .806 + hinge;
  p.box([0, -.063, -length/2], [.298, .052, length], inset, .018);
  p.box([0, -.034, -length/2], [.303, .068, length], pad, .024);
  p.bake(back);

  const brace = child(parent);
  p.post([0,.345,-.602],[0,.705,-.487],.053,steel);
  p.axle([0,.694,-.487],.023,.198,frame);
  p.bake(brace);
  for (const s of sides) {
    const x = .448 * s;
    p.box([x,.44,-.636], [.063,.807,.065]);
    p.box([x,.84,-.636], [.072,.026,.074], red);
    for (let i=0; i<5; i++) p.axle([x,.6+i*.042,-.636],.008,.065,inset);
  }
  p.bake(parent);
  const rack = child(parent);
  rack.name = "benchRack";
  for (const s of sides) {
    const x = .448 * s;
    p.box([x,.765,-.636], [.046,.469,.048], steel);
    p.box([x,.992,-.636], [.05,.027,.052], rubber);
    p.box([x,.942,-.579], [.052,.037,.106], rubber);
    p.box([x,.972,-.537], [.052,.053,.024], frame);
  }
  p.bake(rack);
  return (incline: boolean) => {
    back.rotation.x = incline ? angle : 0;
    brace.visible = incline;
    rack.position.y = incline ? .285 : 0;
  };
}

function seat(p: Parts, back = false) {
  p.feet(.015, .50);
  p.box([0,.178,.115], [.073,.266,.079]);
  p.box([0,.305,.135], [.14,.045,.292], steel);
  p.box([0,.347,.129], [.304,.054,.365], pad, .023);
  if (back) {
    p.post([0,.126,.111], [0,.372,-.106], .068);
    p.post([0,.356,-.106], [0,.973,-.19], .057);
    p.box([0,.736,-.086], [.285,.641,.069], pad, .032, -.13963);
    return;
  }
  p.box([0,.185,.235], [.052,.048,.26]);
  p.box([0,.382,.333], [.044,.419,.045]);
  p.axle([0,.588,.333], .019, .434);
  for (const s of sides) {
    p.axle([s*.112,.588,.333],.056,.163,pad);
    p.axle([s*.194,.588,.333],.052,.009,rubber);
    p.axle([s*.206,.588,.333],.025,.01,red);
  }
}

function tower(p: Parts, parent: Group, x: number, z: number, top: number, width = .315) {
  const half = width / 2;
  p.box([x,.08,z], [width+.11,.045,.17]);
  p.box([x,top-.02,z], [width+.11,.089,.17]);
  p.box([x,top-.068,z], [width+.096,.014,.16], red);
  for (const s of sides) {
    p.box([x+s*(half+.025), top/2,z], [.045,top-.083,.081]);
    p.rod([x+s*half*.63,.066,z],[x+s*half*.63,top-.041,z],.009);
  }
  p.rod([x,.118,z], [x,top-.036,z], .0045, rubber);
  const stack = child(parent);
  const load = new Parts();
  for (let i=0;i<14;i++) {
    const y=.12 + i*.031;
    const target = i<8?p:load;
    target.box([x,y,z], [width,.028,.134], i===8 ? frame : rubber, .004);
    target.rod([x,y,z-.066], [x,y,z-.07], .006, steel, 10);
  }
  load.rod([x,.368,z-.065], [x,.368,z-.1], .011, red);
  load.box([x,.554,z],[.105,.026,.08],steel);
  load.bake(stack);
  return stack;
}

function cable(parent: Group, name = "") {
  const line = new Mesh(new CylinderGeometry(.0045,.0045,1,10), rubber);
  line.name = name;
  parent.add(line);
  const delta = new Vector3();
  return (from: Vector3, to: Vector3) => {
    delta.subVectors(to, from);
    line.scale.y = delta.length();
    line.position.copy(from).addScaledVector(delta,.5);
    line.quaternion.setFromUnitVectors(yAxis,delta.normalize());
  };
}
