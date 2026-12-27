import {
  Color, Matrix3, Matrix4, Mesh, SkinnedMesh, BackSide, DoubleSide,
  type BufferGeometry, type DataTexture, type OrthographicCamera,
  type Scene, type MeshStandardMaterial,
} from "three";

interface Geometry {
  source: Float32Array;
  index: ArrayLike<number>;
  bones: Uint16Array;
  weights: Float32Array;
  u: Uint16Array;
  v: Float32Array;
}

type BodyMesh = Mesh<BufferGeometry, MeshStandardMaterial>;

interface PoseCache {
  frame: number;
  coords: Float32Array;
}

function decode(g: BufferGeometry): Geometry {
  const { position, normal, skinIndex, skinWeight, uv } = g.attributes;
  const count = position.count;
  const source = new Float32Array(count * 6);
  const bones = new Uint16Array(count * 4);
  const weights = new Float32Array(count * 4);
  const u = new Uint16Array(count);
  const v = new Float32Array(count);
  for (let i = 0; i < count; ++i) {
    const p = i * 6;
    source[p] = position.getX(i);
    source[p + 1] = position.getY(i);
    source[p + 2] = position.getZ(i);
    source[p + 3] = normal?.getX(i) ?? 0;
    source[p + 4] = normal?.getY(i) ?? 0;
    source[p + 5] = normal?.getZ(i) ?? 1;
    if (!skinIndex) continue;
    for (let k = 0; k < 4; ++k) {
      bones[i * 4 + k] = skinIndex.getComponent(i, k) * 16;
      weights[i * 4 + k] = skinWeight.getComponent(i, k);
    }
    u[i] = Math.floor(uv.getX(i) * 2048) * 4;
    v[i] = Math.min(7, Math.max(0, uv.getY(i) * 8 - 0.5));
  }
  const index = g.index?.array ?? Uint32Array.from({ length: count }, (_, k) => k);
  return { source, bones, weights, index, u, v };
}

// Bone matrices include the inverse rest transforms and the mesh bind transform.
// Blend both positions and directions in mesh-local coordinates, once for both cameras.
function skin(mesh: SkinnedMesh, g: Geometry, output: Float32Array): void {
  const matrices = mesh.skeleton.boneMatrices!;
  const m = new Float32Array(matrices.length);
  const bone = new Matrix4();
  for (let i = 0; i < m.length; i += 16) {
    bone.fromArray(matrices, i).premultiply(mesh.bindMatrixInverse).multiply(mesh.bindMatrix).toArray(m, i);
  }
  const { source, bones, weights } = g;
  for (let j = 0, p = 0; p < source.length; p += 6, j += 4) {
    const x = source[p], y = source[p + 1], z = source[p + 2];
    const nx = source[p + 3], ny = source[p + 4], nz = source[p + 5];
    let tx = 0, ty = 0, tz = 0, ax = 0, ay = 0, az = 0;
    for (let k = j; k < j + 4; ++k) {
      const w = weights[k];
      if (!w) continue;
      const b = bones[k];
      tx += w * (m[b] * x + m[b + 4] * y + m[b + 8] * z + m[b + 12]);
      ty += w * (m[b + 1] * x + m[b + 5] * y + m[b + 9] * z + m[b + 13]);
      tz += w * (m[b + 2] * x + m[b + 6] * y + m[b + 10] * z + m[b + 14]);
      ax += w * (m[b] * nx + m[b + 4] * ny + m[b + 8] * nz);
      ay += w * (m[b + 1] * nx + m[b + 5] * ny + m[b + 9] * nz);
      az += w * (m[b + 2] * nx + m[b + 6] * ny + m[b + 10] * nz);
    }
    output[p] = tx;
    output[p + 1] = ty;
    output[p + 2] = tz;
    output[p + 3] = ax;
    output[p + 4] = ay;
    output[p + 5] = az;
  }
}

export class SoftwareRenderer {
  private readonly ctx: CanvasRenderingContext2D;
  private image!: ImageData;
  private depth!: Float32Array;
  private readonly geometry = new WeakMap<BufferGeometry, Geometry>();
  private readonly poses = new WeakMap<SkinnedMesh, PoseCache>();
  private frame = 0;
  private projected = new Float32Array(0);
  private readonly view = new Matrix4();
  private readonly screen = new Matrix4();
  private readonly normal = new Matrix3();
  private readonly color = new Color();
  private left = 0;
  private top = 0;
  private right = 0;
  private bottom = 0;

  constructor(private readonly canvas: HTMLCanvasElement) {
    const ctx = canvas.getContext("2d", { alpha: true });
    if (!ctx) throw new Error("Не удалось открыть холст для отрисовки модели.");
    this.ctx = ctx;
  }

  begin(width: number, height: number): void {
    width = Math.max(1, Math.round(width));
    height = Math.max(1, Math.round(height));
    if (!this.image || this.image.width !== width || this.image.height !== height) {
      this.canvas.width = width;
      this.canvas.height = height;
      this.image = this.ctx.createImageData(width, height);
      this.depth = new Float32Array(width * height);
    } else {
      this.image.data.fill(0);
    }
    this.depth.fill(1);
    ++this.frame;
  }

  render(scene: Scene, camera: OrthographicCamera, x: number, y: number, w: number, h: number): void {
    if (w <= 0 || h <= 0) return;
    this.left = Math.max(0, Math.round(x));
    this.top = Math.max(0, Math.round(y));
    this.right = Math.min(this.image.width, Math.round(x + w)) - 1;
    this.bottom = Math.min(this.image.height, Math.round(y + h)) - 1;
    camera.updateMatrixWorld();
    const viewport = new Matrix4().set(
      w * 0.5, 0, 0, x + w * 0.5 - 0.5,
      0, -h * 0.5, 0, y + h * 0.5 - 0.5,
      0, 0, 1, 0,
      0, 0, 0, 1,
    ).multiply(camera.projectionMatrix);
    scene.traverseVisible((item) => {
      if (!(item instanceof Mesh) || !camera.layers.test(item.layers)) return;
      const mesh = item as BodyMesh;
      const material = mesh.material;
      if (!material.visible || material.transparent || !mesh.geometry.attributes.position) return;
      let g = this.geometry.get(mesh.geometry);
      if (!g) {
        g = decode(mesh.geometry);
        this.geometry.set(mesh.geometry, g);
      }
      let input = g.source;
      if (mesh instanceof SkinnedMesh) {
        let pose = this.poses.get(mesh);
        if (!pose) {
          pose = { frame: -1, coords: new Float32Array(input.length) };
          this.poses.set(mesh, pose);
        }
        if (pose.frame !== this.frame) {
          skin(mesh, g, pose.coords);
          pose.frame = this.frame;
        }
        input = pose.coords;
      }
      this.view.multiplyMatrices(camera.matrixWorldInverse, mesh.matrixWorld);
      this.normal.getNormalMatrix(this.view);
      this.screen.multiplyMatrices(viewport, this.view);
      if (this.projected.length < input.length) this.projected = new Float32Array(input.length);
      this.project(g, input, material);
      const cull = material.side === DoubleSide ? 0 : material.side === BackSide ? -1 : 1;
      this.triangles(g.index, mesh.matrixWorld.determinant() < 0 ? -cull : cull);
    });
  }

  private project(g: Geometry, src: Float32Array, material: MeshStandardMaterial): void {
    const m = this.screen.elements, n = this.normal.elements;
    const out = this.projected;
    const map = material.map as DataTexture | null;
    const tex = map?.isDataTexture ? map.image.data as Uint8Array : undefined;
    const color = this.color.copy(material.color).convertLinearToSRGB();
    let r = color.r * 255, green = color.g * 255, b = color.b * 255;
    for (let p = 0, i = 0; p < src.length; p += 6, ++i) {
      const x = src[p], y = src[p + 1], z = src[p + 2];
      out[p] = m[0] * x + m[4] * y + m[8] * z + m[12];
      out[p + 1] = m[1] * x + m[5] * y + m[9] * z + m[13];
      out[p + 2] = m[2] * x + m[6] * y + m[10] * z + m[14];
      if (tex) {
        const u = g.u[i], row = g.v[i], low = row | 0;
        if (tex[u + 3] === 0) {
          out[p + 3] = -1;
          continue;
        }
        const a = u + low * 8192, c = low < 7 ? a + 8192 : a, f = row - low;
        r = tex[a] + f * (tex[c] - tex[a]);
        green = tex[a + 1] + f * (tex[c + 1] - tex[a + 1]);
        b = tex[a + 2] + f * (tex[c + 2] - tex[a + 2]);
      }
      const nx = src[p + 3], ny = src[p + 4], nz = src[p + 5];
      const ax = n[0] * nx + n[3] * ny + n[6] * nz;
      const ay = n[1] * nx + n[4] * ny + n[7] * nz;
      const az = n[2] * nx + n[5] * ny + n[8] * nz;
      const inv = 1 / Math.sqrt(ax * ax + ay * ay + az * az + 1e-12);
      const key = Math.max(0, (-0.5 * ax + 0.64 * ay + 0.59 * az) * inv);
      const edge = Math.max(0, (0.86 * ax + 0.43 * ay - 0.25 * az) * inv);
      const half = Math.max(0, (-0.28 * ax + 0.36 * ay + 0.89 * az) * inv);
      const h2 = half * half, h8 = h2 * h2 * h2 * h2;
      const spec = h8 * h8 * h8 * (tex ? 17 : 29);
      const light = 0.56 + 0.56 * key + 0.08 * ay * inv + 0.17 * edge;
      const rim = edge * edge * edge * 47;
      out[p + 3] = r * light + spec + rim * 0.69;
      out[p + 4] = green * light + spec + rim * 0.85;
      out[p + 5] = b * light + spec + rim;
    }
  }

  private triangles(index: ArrayLike<number>, cull: number): void {
    const { depth, projected: q, left, right, top, bottom } = this;
    const { data, width } = this.image;
    for (let k = 0; k < index.length; k += 3) {
      const a = index[k] * 6, b = index[k + 1] * 6, c = index[k + 2] * 6;
      if (q[a + 3] < 0) continue;
      const x = q[a], y = q[a + 1];
      const bx = q[b], by = q[b + 1], cx = q[c], cy = q[c + 1];
      const ux = bx - x, uy = by - y, vx = cx - x, vy = cy - y;
      const area = vx * uy - vy * ux;
      if (area * cull < 0 || Math.abs(area) < 1e-6) continue;
      if (Math.max(x, bx, cx) < left || Math.min(x, bx, cx) > right) continue;
      // Sort by screen Y and rasterize only the span between triangle edges.
      let ax = x, ay = y, mx = bx, my = by, ex = cx, ey = cy;
      if (my < ay) { ax = bx; ay = by; mx = x; my = y; }
      if (ey < my) { ex = mx; ey = my; mx = cx; my = cy; }
      if (my < ay) { const tx = ax, ty = ay; ax = mx; ay = my; mx = tx; my = ty; }
      const y0 = Math.max(top, Math.ceil(ay));
      const y1 = Math.min(bottom, Math.floor(ey));
      if (y1 < y0) continue;
      const dxB = -vy / area, dyB = vx / area, dxC = uy / area, dyC = -ux / area;
      const z = q[a + 2], zb = q[b + 2] - z, zc = q[c + 2] - z;
      const long = (ex - ax) / (ey - ay);
      const upper = my === ay ? 0 : (mx - ax) / (my - ay);
      const lower = my === ey ? 0 : (ex - mx) / (ey - my);
      for (let py = y0; py <= y1; ++py) {
        const edge1 = ax + long * (py - ay);
        const edge2 = py < my ? ax + upper * (py - ay) : mx + lower * (py - my);
        const lo = Math.max(left, Math.ceil(Math.min(edge1, edge2) - 1e-6));
        const hi = Math.min(right, Math.floor(Math.max(edge1, edge2) + 1e-6));
        if (lo > hi) continue;
        let fb = dxB * (lo - x) + dyB * (py - y);
        let fc = dxC * (lo - x) + dyC * (py - y);
        let ptr = py * width + lo;
        for (let px = lo; px <= hi; ++px, ++ptr, fb += dxB, fc += dxC) {
          const d = z + fb * zb + fc * zc;
          if (d < -1 || d >= depth[ptr]) continue;
          depth[ptr] = d;
          const fa = 1 - fb - fc, s = ptr * 4;
          data[s] = fa * q[a + 3] + fb * q[b + 3] + fc * q[c + 3];
          data[s + 1] = fa * q[a + 4] + fb * q[b + 4] + fc * q[c + 4];
          data[s + 2] = fa * q[a + 5] + fb * q[b + 5] + fc * q[c + 5];
          data[s + 3] = 255;
        }
      }
    }
  }

  end(): void {
    this.ctx.putImageData(this.image, 0, 0);
  }
}
