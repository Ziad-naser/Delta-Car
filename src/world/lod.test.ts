import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const WORLD_LOD = require('../../public/js/world-lod.js');

test('classifyVisibility returns hq when near and in front of camera', () => {
  const state = WORLD_LOD.classifyVisibility(
    { x: 0, y: 10, z: 0 },
    { x: 0, z: -1 },
    { x: 0, y: 0, z: -180 },
    30,
    { hqDist: 320, maxDist: 1600 }
  );
  assert.equal(state, 'hq');
});

test('classifyVisibility immediately downgrades behind-camera chunks to lq', () => {
  const state = WORLD_LOD.classifyVisibility(
    { x: 0, y: 10, z: 0 },
    { x: 0, z: -1 },
    { x: 0, y: 0, z: 260 },
    20,
    { hqDist: 400, maxDist: 1600, closeRadius: 90 }
  );
  assert.equal(state, 'lq');
});

test('classifyVisibility keeps close-proximity areas hq regardless of yaw', () => {
  const state = WORLD_LOD.classifyVisibility(
    { x: 0, y: 10, z: 0 },
    { x: 0, z: -1 },
    { x: 0, y: 0, z: 45 },
    10,
    { hqDist: 320, maxDist: 1600, closeRadius: 95 }
  );
  assert.equal(state, 'hq');
});

test('classifyVisibility downgrades far in-front chunks to lq and culls beyond maxDist', () => {
  const far = WORLD_LOD.classifyVisibility(
    { x: 0, y: 10, z: 0 },
    { x: 0, z: -1 },
    { x: 0, y: 0, z: -900 },
    30,
    { hqDist: 320, maxDist: 1600 }
  );
  assert.equal(far, 'lq');

  const culled = WORLD_LOD.classifyVisibility(
    { x: 0, y: 10, z: 0 },
    { x: 0, z: -1 },
    { x: 0, y: 0, z: -2200 },
    30,
    { hqDist: 320, maxDist: 1600 }
  );
  assert.equal(culled, 'culled');
});

test('classifyVisibility hysteresis prevents flickering right at hqDist boundary', () => {
  const entering = WORLD_LOD.classifyVisibility(
    { x: 0, y: 0, z: 0 },
    { x: 0, z: -1 },
    { x: 0, y: 0, z: -340 },
    0,
    { hqDist: 320, maxDist: 1600, prevState: 'lq' }
  );
  assert.equal(entering, 'lq');

  const staying = WORLD_LOD.classifyVisibility(
    { x: 0, y: 0, z: 0 },
    { x: 0, z: -1 },
    { x: 0, y: 0, z: -340 },
    0,
    { hqDist: 320, maxDist: 1600, prevState: 'hq' }
  );
  assert.equal(staying, 'hq');
});

test('computeLampLightBudget attenuates distant and behind-camera lights', () => {
  assert.equal(WORLD_LOD.computeLampLightBudget(80, 0.9, 6.0, 400), 6.0);
  assert.equal(WORLD_LOD.computeLampLightBudget(120, -0.8, 6.0, 400), 0);
  assert.equal(WORLD_LOD.computeLampLightBudget(450, 0.9, 6.0, 400), 0);
  const partial = WORLD_LOD.computeLampLightBudget(330, 0.9, 6.0, 400);
  assert.ok(partial > 0 && partial < 6.0, `expected attenuated light, got ${partial}`);
});

test('pairDowntownPolesWithLamps pairs poles with nearest luminaire heads and omits trees', () => {
  const obst = [
    -97.5, 585.2, 1.0,  // green tree (should be skipped)
    29.5, 175.0, 0.51,  // pole
    -29.9, 252.9, 0.51, // pole
  ];
  const lamps = [
    [24.5, 20.1, 170.9],
    [-23.4, 20.1, 252.9],
  ];
  const paired = WORLD_LOD.pairDowntownPolesWithLamps(obst, lamps);
  assert.equal(paired.length, 2);
  assert.ok(paired[0].rotY < 0, 'east-side pole should angle west (-X) toward road');
  assert.ok(paired[1].rotY > 0, 'west-side pole should angle east (+X) toward road');
});

test('shouldShowPort shows west-side port when near or facing west and prevents sideways popping on low', () => {
  assert.equal(WORLD_LOD.shouldShowPort({ x: -1200, y: 15, z: -100 }, { x: -1, z: 0 }, false), true);
  assert.equal(WORLD_LOD.shouldShowPort({ x: 0, y: 15, z: 2900 }, { x: 0, z: 1 }, true), false);
  assert.equal(WORLD_LOD.shouldShowPort({ x: -1100, y: 15, z: 0 }, { x: 0, z: -1 }, true), true);
  assert.equal(WORLD_LOD.shouldShowPort({ x: -900, y: 15, z: -140 }, { x: -1, z: 0 }, true), true);
});

function createMockThree() {
  class Vector2 {
    x: number;
    y: number;
    constructor(x = 0, y = 0) { this.x = x; this.y = y; }
  }
  class Vector3 {
    x: number;
    y: number;
    z: number;
    constructor(x = 0, y = 0, z = 0) { this.x = x; this.y = y; this.z = z; }
    set(x: number, y: number, z: number) { this.x = x; this.y = y; this.z = z; return this; }
    normalize() {
      const l = Math.hypot(this.x, this.y, this.z) || 1;
      this.x /= l; this.y /= l; this.z /= l; return this;
    }
    lengthSq() { return this.x * this.x + this.y * this.y + this.z * this.z; }
    crossVectors(a: Vector3, b: Vector3) {
      this.x = a.y * b.z - a.z * b.y;
      this.y = a.z * b.x - a.x * b.z;
      this.z = a.x * b.y - a.y * b.x;
      return this;
    }
  }
  class CatmullRomCurve3 {
    pts: Vector3[];
    constructor(pts: Vector3[]) { this.pts = pts; }
    getPointAt(t: number, out: Vector3) {
      const i = Math.min(this.pts.length - 1, Math.floor(t * (this.pts.length - 1)));
      const p = this.pts[i];
      out.set(p.x, p.y, p.z);
      return out;
    }
    getTangentAt(t: number, out: Vector3) {
      const n = this.pts.length - 1;
      const i = Math.min(n - 1, Math.floor(t * n));
      const a = this.pts[i];
      const b = this.pts[i + 1];
      return out.set(b.x - a.x, b.y - a.y, b.z - a.z).normalize();
    }
  }
  class Float32BufferAttribute {
    array: Float32Array;
    itemSize: number;
    constructor(arr: number[] | Float32Array, itemSize: number) {
      this.array = arr instanceof Float32Array ? arr : new Float32Array(arr);
      this.itemSize = itemSize;
    }
  }
  class BufferGeometry {
    attributes: Record<string, Float32BufferAttribute> = {};
    index: { array: Uint16Array; count: number } | null = null;
    boundingBox: { max: Vector3 } | null = null;
    setAttribute(name: string, attr: Float32BufferAttribute) { this.attributes[name] = attr; }
    setIndex(arr: number[]) {
      const u = new Uint16Array(arr);
      this.index = { array: u, count: u.length };
    }
    computeVertexNormals() {
      const pos = this.attributes.position.array;
      this.attributes.normal = new Float32BufferAttribute(new Float32Array(pos.length), 3);
    }
    computeBoundingBox() {
      const pos = this.attributes.position.array;
      let mx = -Infinity, my = -Infinity, mz = -Infinity;
      for (let i = 0; i < pos.length; i += 3) {
        if (pos[i] > mx) mx = pos[i];
        if (pos[i + 1] > my) my = pos[i + 1];
        if (pos[i + 2] > mz) mz = pos[i + 2];
      }
      this.boundingBox = { max: new Vector3(mx, my, mz) };
    }
    computeBoundingSphere() {}
    scale(sx: number, sy: number, sz: number) {
      const p = this.attributes.position.array;
      for (let i = 0; i < p.length; i += 3) { p[i] *= sx; p[i + 1] *= sy; p[i + 2] *= sz; }
      return this;
    }
    translate(tx: number, ty: number, tz: number) {
      const p = this.attributes.position.array;
      for (let i = 0; i < p.length; i += 3) { p[i] += tx; p[i + 1] += ty; p[i + 2] += tz; }
      return this;
    }
    rotateX(_ang: number) { return this; }
  }
  class LatheGeometry extends BufferGeometry {
    constructor(profile: Vector2[], segs: number) {
      super();
      const pos: number[] = [];
      const idx: number[] = [];
      for (let s = 0; s < segs; s++) {
        const a = (s / segs) * Math.PI * 2;
        for (const p of profile) {
          pos.push(Math.cos(a) * p.x, p.y, Math.sin(a) * p.x);
        }
      }
      for (let s = 0; s < segs; s++) {
        const sn = (s + 1) % segs;
        for (let i = 0; i < profile.length - 1; i++) {
          const a = s * profile.length + i;
          const b = sn * profile.length + i;
          const c = sn * profile.length + i + 1;
          const d = s * profile.length + i + 1;
          idx.push(a, b, c, a, c, d);
        }
      }
      this.setAttribute('position', new Float32BufferAttribute(pos, 3));
      this.setIndex(idx);
      this.computeVertexNormals();
    }
  }
  class CylinderGeometry extends BufferGeometry {
    constructor(_rt: number, _rb: number, _h: number, segs: number) {
      super();
      const pos: number[] = [];
      const idx: number[] = [];
      for (let i = 0; i < segs; i++) {
        const a = (i / segs) * Math.PI * 2;
        pos.push(Math.cos(a), 0, Math.sin(a));
      }
      for (let i = 1; i < segs - 1; i++) idx.push(0, i, i + 1);
      this.setAttribute('position', new Float32BufferAttribute(pos, 3));
      this.setIndex(idx);
      this.computeVertexNormals();
    }
  }
  class Object3D {
    position = new Vector3();
    rotation = new Vector3();
    scale = new Vector3(1, 1, 1);
    matrix: number[] = [];
    children: Object3D[] = [];
    visible = true;
    name = '';
    castShadow = false;
    receiveShadow = false;
    updateMatrix() {}
    add(...items: Object3D[]) { this.children.push(...items); }
  }
  class InstancedMesh extends Object3D {
    instanceMatrix = { needsUpdate: false };
    constructor(public geo: BufferGeometry, public mat: unknown, public count: number) { super(); }
    setMatrixAt(_i: number, _m: unknown) {}
  }
  return {
    Vector2,
    Vector3,
    CatmullRomCurve3,
    Float32BufferAttribute,
    BufferGeometry,
    LatheGeometry,
    CylinderGeometry,
    Object3D,
    Group: Object3D,
    Scene: Object3D,
    InstancedMesh,
    Color: class { constructor(public r = 0, public g = 0, public b = 0) {} },
    MeshStandardMaterial: class { constructor(public opts: unknown) {} },
  };
}

test('buildRealisticLampGeos produces sleek smooth LQ & HQ Cobra-head silhouettes within triangle budget', () => {
  const THREE = createMockThree();
  const geos = WORLD_LOD.buildRealisticLampGeos(THREE, 5.2);
  const lqTris = geos.poleGeoLQ.index.count / 3;
  const hqTris = geos.poleGeoHQ.index.count / 3;
  assert.ok(lqTris > 120 && lqTris < 450, `expected sleek low-poly LQ lamp (<450 tris), got ${lqTris}`);
  assert.ok(hqTris >= lqTris * 0.7, `expected HQ mast geometry to match smooth silhouette, got ${hqTris}`);
  geos.poleGeoHQ.computeBoundingBox();
  geos.poleGeoLQ.computeBoundingBox();
  assert.ok(Math.abs(geos.poleGeoHQ.boundingBox.max.y - 21.13) < 0.8);
  assert.ok(Math.abs(geos.poleGeoLQ.boundingBox.max.z - 5.95) < 0.6);
});

test('buildDowntownLamps populates aligned bulbTipsOut positions at Cobra-head optic lenses', () => {
  const THREE = createMockThree();
  const scene = new THREE.Scene();
  const obst = [29.5, 175.0, 0.51];
  const lamps = [[24.5, 20.1, 170.9]];
  const heads: number[][] = [];
  const tips: number[] = [];
  const groups = WORLD_LOD.buildDowntownLamps(THREE, scene, obst, lamps, [0], {}, heads, tips);
  assert.equal(groups.length, 1);
  assert.equal(heads.length, 1);
  assert.equal(tips.length, 3);
  assert.ok(Math.abs(tips[1] - 21.47) < 0.05, `expected flush LED lens at y=21.47, got ${tips[1]}`);
});


