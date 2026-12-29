/* ============================================================================
 * [ZONE: PORT_ZONE] — منطقة الميناء (Port & Harbor L-Shape Expansion Zone & Adaptive Ocean)
 * Sub-zones in public/js/world-zones.js:
 *   PORT_TERMINAL, PORT_TUNNEL, PORT_NORTH_PIER, PORT_SOUTH_PIER,
 *   PORT_BASIN, PORT_WAREHOUSE_1, PORT_CONTAINERS
 * Standalone module: delete this file (and its <script> tag) to revert cleanly.
 * World scale note: CAR_S = 4.70 (~22.5u car length), so 1 real meter ≈ 4.5 units.
 * ============================================================================ */
(function (global) {
  'use strict';

  // ---- World / Geometry Constants (aligned to City cross-street Z in [-171.74, -114.66]) ----
  const Y_ROAD = 1.75; // ROAD (1.7) + CITY_DY (0.05)
  const Y_SEA = -0.55;
  const TUNNEL_ZC = -141.05;
  const TUNNEL_Z0 = -163.2; // inner clear road south curb
  const TUNNEL_Z1 = -118.9; // inner clear road north curb
  const TUNNEL_X0 = -828.0; // meets City road edge (-828.41) seamlessly
  const TUNNEL_X1 = -1042.0; // opens onto massive Port terminal asphalt
  const TUNNEL_H = 34.0; // monumental clearance for trucks & far chase camera

  // Expanded Massive Port Terminal Yard & Twin Ocean Piers (NO ships)
  const PORT_X0 = -1031.3;
  const PORT_X1 = -2550.0;
  const PORT_Z0 = -920.0;
  const PORT_Z1 = 680.0;

  // Twin west jetty piers flanking an open ocean basin (Z in [-400, +160])
  const PIER_X1 = -3150.0;
  const NPIER_Z0 = 160.0;
  const NPIER_Z1 = 580.0;
  const SPIER_Z0 = -820.0;
  const SPIER_Z1 = -400.0;

  // Collision shapes (OBB list for hangars, containers, crates, masts)
  const _obbs = []; // { cx, cz, hx, hz, c, s, allowCam }
  let _portGroup = null;
  let _portHarborGroup = null;
  let _seaGroup = null;
  let _seaTiers = null;
  let _curTier = -1;
  let _seaTime = 0;
  let _envRef = null;
  let _skyRef = null;
  let _nightRef = null;
  let _sceneRef = null;
  let _emissiveMats = [];
  let _nightLiftMats = []; // subtle night readability lift on Low quality
  let _lightPools = [];
  let _poolScaleUniform = { value: 1.0 };
  let _initialized = false;
  let _fragileParts = null;
  let _fragileWaiters = [];

  const PORT_JOB_ZONE = { x: -1474.33, y: 2.19, z: 301.19, r: 3.25 };
  // 10 open floor staging spots inside Warehouse 1 (-1450, 440) along left & right aisles
  const WAREHOUSE_SPAWNS = [
    { x: -1469, y: 2.19, z: 334, rot: 0.08 },
    { x: -1461, y: 2.19, z: 336, rot: -0.14 },
    { x: -1470, y: 2.19, z: 344, rot: 0.22 },
    { x: -1461, y: 2.19, z: 347, rot: 0.04 },
    { x: -1468, y: 2.19, z: 356, rot: -0.18 },
    { x: -1431, y: 2.19, z: 334, rot: -0.09 },
    { x: -1439, y: 2.19, z: 337, rot: 0.16 },
    { x: -1430, y: 2.19, z: 345, rot: -0.24 },
    { x: -1439, y: 2.19, z: 348, rot: 0.06 },
    { x: -1432, y: 2.19, z: 357, rot: 0.19 },
  ];

  function populateFragileGroup(grp, parts, scale) {
    const s = typeof scale === 'number' ? scale : 0.30;
    for (let i = 0; i < parts.length; i++) {
      const m = new THREE.Mesh(parts[i].geo, parts[i].mat);
      m.scale.set(s, s, s);
      m.castShadow = true;
      m.receiveShadow = true;
      grp.add(m);
    }
  }

  function createFragileCrateMesh(scale) {
    const s = typeof scale === 'number' ? scale : 0.30;
    const grp = new THREE.Group();
    grp.name = 'port_fragile_crate';
    if (_fragileParts) {
      populateFragileGroup(grp, _fragileParts, s);
    } else {
      _fragileWaiters.push({ grp: grp, scale: s });
    }
    return grp;
  }

  // ---- Check whether western City border building loop should leave tunnel opening ----
  function blocksBorder(sg, z0, z1) {
    if (sg !== -1) return false;
    const a = Math.min(z0, z1);
    const b = Math.max(z0, z1);
    return b > -176.0 && a < -106.0;
  }

  // ---- Reshape & shift mountains along the north seawall (Z >= 682) so the gap is sealed without entering the Port ----
  function transformMountain(mt) {
    if (!mt) return mt;
    const x = mt[0], z = mt[2];
    // Mountain #27 (-1720, 720): reshape into a wide east-west ridge (X: -2474..-920) right behind Port north wall (Z >= 682)
    if (x < -1000 && z < 850) {
      return [-1710, -24.0, 989, 0.0, 168, 162, 68];
    }
    // Foothill #28 (-1335, 960): compress Z slightly and shift just behind Z = 684
    if (x < -1000 && z < 980) {
      return [-1320, mt[1], 1024, mt[3], 76, 86, 62];
    }
    // Foothill #26 (-1390, 1020): nudge north behind Z = 683
    if (x < -1000 && z < 1050) {
      const out = mt.slice();
      out[2] = 1220;
      return out;
    }
    return mt;
  }

  // ---- Collision OBB helpers ----
  function addOBB(cx, cz, sx, sz, rot, allowCam) {
    const r = rot || 0;
    _obbs.push({
      cx: cx,
      cz: cz,
      hx: sx * 0.5,
      hz: sz * 0.5,
      c: Math.cos(r),
      s: Math.sin(r),
      allowCam: !!allowCam,
    });
  }

  function obbDist(x, z, includeObs) {
    let best = 999.0;
    for (let i = 0; i < _obbs.length; i++) {
      const b = _obbs[i];
      if (!includeObs && b.allowCam) continue;
      const dx = x - b.cx;
      const dz = z - b.cz;
      const lx = dx * b.c - dz * b.s;
      const lz = dx * b.s + dz * b.c;
      const qx = Math.abs(lx) - b.hx;
      const qz = Math.abs(lz) - b.hz;
      const d = qx > 0 && qz > 0 ? Math.hypot(qx, qz) : Math.max(qx, qz);
      if (d < best) best = d;
    }
    return best;
  }

  // ---- Walkable / Drivable Region Signed Distance for Tunnel + Port + Piers ----
  function boxSDF(x, z, xMin, xMax, zMin, zMax) {
    const dx = Math.max(xMin - x, x - xMax);
    const dz = Math.max(zMin - z, z - zMax);
    if (dx > 0 && dz > 0) return -Math.hypot(dx, dz);
    return -Math.max(dx, dz);
  }

  function portRegionSDF(x, z) {
    // 1. Tunnel drivable corridor (bridges smoothly across City edge -831.3 and Port edge -1031.3)
    const dTunnel = boxSDF(x, z, -1120.0, -818.0, TUNNEL_Z0, TUNNEL_Z1);
    // 2. Main Port Terminal Yard (2.4m safety inset from outer seawall curb)
    const dYard = boxSDF(x, z, PORT_X1 + 2.4, PORT_X0 + 0.4, PORT_Z0 + 2.4, PORT_Z1 - 2.4);
    // 3. North Jetty Pier
    const dNPier = boxSDF(x, z, PIER_X1 + 2.4, PORT_X1 + 6.0, NPIER_Z0 + 2.4, NPIER_Z1 - 2.4);
    // 4. South Jetty Pier
    const dSPier = boxSDF(x, z, PIER_X1 + 2.4, PORT_X1 + 6.0, SPIER_Z0 + 2.4, SPIER_Z1 - 2.4);
    return Math.max(dTunnel, dYard, dNPier, dSPier);
  }

  function isInPortOrTunnel(x, z) {
    if (x > -826.5) return false;
    if (z >= TUNNEL_Z0 - 4 && z <= TUNNEL_Z1 + 4 && x >= TUNNEL_X1 - 4 && x <= -826.5) return true;
    if (x <= PORT_X0 + 1.0 && x >= PIER_X1 - 6.0 && z >= PORT_Z0 - 6.0 && z <= PORT_Z1 + 6.0) return true;
    return false;
  }

  // ---- Wrap SOLID cleanly without altering original City/Residential behavior ----
  function wrapSolid(origSolid) {
    if (!origSolid || origSolid._portWrapped) return origSolid;
    const origHeight = origSolid.height;
    const origDist = origSolid.dist;
    const origSurfAt = origSolid.surfAt;
    const origIsRoad = origSolid.isRoad;

    function height(x, z) {
      if (x <= -827.5 && isInPortOrTunnel(x, z)) {
        return Y_ROAD;
      }
      return origHeight(x, z);
    }

    function dist(x, z, raised, obs) {
      const dA = origDist(x, z, raised, obs);
      if (x > -815.0 || z > 700.0 || z < -940.0) {
        return dA;
      }
      const dB = portRegionSDF(x, z);
      let d = Math.max(dA, dB);
      if (x < -825.0) {
        const dObj = obbDist(x, z, raised !== false || !!obs);
        if (dObj < d) d = dObj;
      }
      return d;
    }

    function grad(x, z, raised, out, obs) {
      const e = 0.6;
      const gx = dist(x + e, z, raised, obs) - dist(x - e, z, raised, obs);
      const gz = dist(x, z + e, raised, obs) - dist(x, z - e, raised, obs);
      const l = Math.hypot(gx, gz);
      if (l < 1e-6) {
        out.x = 0;
        out.z = 0;
        return out;
      }
      out.x = gx / l;
      out.z = gz / l;
      return out;
    }

    function surfAt(x, z) {
      if (x <= -827.5 && isInPortOrTunnel(x, z)) return 1;
      return origSurfAt ? origSurfAt(x, z) : -1;
    }

    function isRoad(x, z) {
      if (x <= -827.5 && isInPortOrTunnel(x, z)) {
        return dist(x, z, true, false) > 0.35;
      }
      return origIsRoad ? origIsRoad(x, z) : false;
    }

    return Object.assign({}, origSolid, {
      _portWrapped: true,
      height,
      dist,
      grad,
      surfAt,
      isRoad,
    });
  }

  // ---- Procedural CanvasTextures + City Road Atlas Extraction ----
  function makeCanvas(w, h) {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    return c;
  }

  // Extract pure seamless asphalt swatch directly from City's own 031fe3 road atlas
  // so Port terminal asphalt matches City roads 100% identically in tone, grain & weathering.
  function createCityAsphaltTileTex(THREE, roadDataUrl, maxAniso) {
    const c = makeCanvas(512, 512);
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#333436';
    ctx.fillRect(0, 0, 512, 512);
    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(38, 38);
    tex.anisotropy = maxAniso || 8;

    if (roadDataUrl) {
      const img = new Image();
      img.onload = function () {
        const w = img.naturalWidth || img.width;
        const h = img.naturalHeight || img.height;
        if (w > 0 && h > 0) {
          // Sample pure asphalt lane band inside 031fe3 cross-street (u: 0.08..0.34, v: 0.303..0.326 in WebGL UV -> y = 1 - v)
          const sx = Math.floor(w * 0.12);
          const sw = Math.max(16, Math.floor(w * 0.20));
          const sy = Math.floor(h * (1.0 - 0.325));
          const sh = Math.max(16, Math.floor(h * 0.021));
          // Mirror-tile 2x2 into 512x512 so seams vanish completely
          for (let qy = 0; qy < 2; qy++) {
            for (let qx = 0; qx < 2; qx++) {
              ctx.save();
              ctx.translate(qx * 256 + (qx ? 256 : 0), qy * 256 + (qy ? 256 : 0));
              ctx.scale(qx ? -1 : 1, qy ? -1 : 1);
              ctx.drawImage(img, sx, sy, sw, sh, 0, 0, 256, 256);
              ctx.restore();
            }
          }
          tex.needsUpdate = true;
        }
      };
      img.src = roadDataUrl;
    }
    return tex;
  }

  function createConcreteTex(THREE, maxAniso, repX, repY) {
    const c = makeCanvas(256, 256);
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#8b9097';
    ctx.fillRect(0, 0, 256, 256);
    let seed = 4201;
    const rnd = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };
    for (let i = 0; i < 3200; i++) {
      const v = Math.floor(116 + rnd() * 38);
      ctx.fillStyle = `rgba(${v},${v + 2},${v + 5},0.35)`;
      ctx.fillRect(rnd() * 256, rnd() * 256, 2, 2);
    }
    ctx.strokeStyle = 'rgba(42,46,52,0.45)';
    ctx.lineWidth = 3;
    ctx.strokeRect(1.5, 1.5, 253, 253);
    ctx.beginPath();
    ctx.moveTo(0, 128);
    ctx.lineTo(256, 128);
    ctx.stroke();
    const t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(repX || 8, repY || 8);
    t.anisotropy = maxAniso || 8;
    return t;
  }

  function createCorrugatedTex(THREE, maxAniso, ribs, isContainer) {
    const c = makeCanvas(512, 256);
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#eceef2';
    ctx.fillRect(0, 0, 512, 256);
    const step = 512 / ribs;
    for (let i = 0; i < ribs; i++) {
      const x = i * step;
      const g = ctx.createLinearGradient(x, 0, x + step, 0);
      g.addColorStop(0.0, '#727882');
      g.addColorStop(0.22, '#f7f9fc');
      g.addColorStop(0.55, '#cfd5dd');
      g.addColorStop(0.82, '#969da6');
      g.addColorStop(1.0, '#6e747e');
      ctx.fillStyle = g;
      ctx.fillRect(x, 0, step + 0.5, 256);
    }
    if (isContainer) {
      ctx.fillStyle = 'rgba(20,24,30,0.34)';
      ctx.fillRect(0, 0, 512, 22);
      ctx.fillRect(0, 232, 512, 24);
      ctx.fillRect(0, 0, 20, 256);
      ctx.fillRect(492, 0, 20, 256);
      ctx.fillStyle = 'rgba(255,255,255,0.7)';
      ctx.fillRect(42, 42, 72, 16);
      ctx.fillRect(42, 64, 48, 10);
    } else {
      ctx.fillStyle = 'rgba(24,30,38,0.22)';
      ctx.fillRect(0, 82, 512, 7);
      ctx.fillRect(0, 170, 512, 7);
      ctx.fillRect(0, 226, 512, 30);
    }
    const t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = maxAniso || 8;
    return t;
  }

  // High-resolution 1024x512 PBR texture triplet (diffuse, bump, roughness) for ISO containers
  function createContainerPBR(THREE, maxAniso) {
    const W = 1024, H = 512;
    const cCol = makeCanvas(W, H), ctx = cCol.getContext('2d');
    const cBmp = makeCanvas(W, H), btx = cBmp.getContext('2d');
    const cRgh = makeCanvas(W, H), rtx = cRgh.getContext('2d');

    // Neutral bright steel base so instanceColor + vertexColor stay true & rich
    ctx.fillStyle = '#f2f4f7';
    ctx.fillRect(0, 0, W, H);
    btx.fillStyle = '#808080';
    btx.fillRect(0, 0, W, H);
    rtx.fillStyle = '#707070';
    rtx.fillRect(0, 0, W, H);

    // Crisp painted steel micro-grain & weathered patina
    let seed = 8191;
    const rnd = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };

    // Painted vertical trapezoidal corrugation ribs baked into albedo, bump, and roughness (cuts ~350k 3D tris!)
    const ribCount = 24;
    const ribPitch = W / ribCount;
    for (let r = 0; r < ribCount; r++) {
      const rx = r * ribPitch;
      // Crest highlight + sloped flank shading
      const grad = ctx.createLinearGradient(rx, 0, rx + ribPitch, 0);
      grad.addColorStop(0.00, 'rgba(18,22,28,0.22)');
      grad.addColorStop(0.18, 'rgba(255,255,255,0.08)');
      grad.addColorStop(0.52, 'rgba(245,248,252,0.04)');
      grad.addColorStop(0.72, 'rgba(18,22,28,0.18)');
      grad.addColorStop(1.00, 'rgba(18,22,28,0.22)');
      ctx.fillStyle = grad;
      ctx.fillRect(rx, 0, ribPitch + 0.5, H);

      const bgrad = btx.createLinearGradient(rx, 0, rx + ribPitch, 0);
      bgrad.addColorStop(0.00, '#444444');
      bgrad.addColorStop(0.20, '#d6d6d6');
      bgrad.addColorStop(0.58, '#d4d4d4');
      bgrad.addColorStop(0.78, '#484848');
      bgrad.addColorStop(1.00, '#444444');
      btx.fillStyle = bgrad;
      btx.fillRect(rx, 0, ribPitch + 0.5, H);

      const rgrad = rtx.createLinearGradient(rx, 0, rx + ribPitch, 0);
      rgrad.addColorStop(0.00, 'rgba(175,175,175,0.55)');
      rgrad.addColorStop(0.38, 'rgba(92,92,92,0.45)');
      rgrad.addColorStop(0.78, 'rgba(165,165,165,0.50)');
      rtx.fillStyle = rgrad;
      rtx.fillRect(rx, 0, ribPitch + 0.5, H);
    }

    for (let i = 0; i < 4800; i++) {
      const x = rnd() * W;
      const y = rnd() * H;
      const sz = 1 + rnd() * 2.5;
      const l = Math.floor(220 + rnd() * 32);
      ctx.fillStyle = `rgba(${l},${l + 1},${l + 2},0.16)`;
      ctx.fillRect(x, y, sz, sz);
      const bv = Math.floor(114 + rnd() * 28);
      btx.fillStyle = `rgba(${bv},${bv},${bv},0.22)`;
      btx.fillRect(x, y, sz, sz);
      const rv = Math.floor(95 + rnd() * 55);
      rtx.fillStyle = `rgba(${rv},${rv},${rv},0.22)`;
      rtx.fillRect(x, y, sz, sz);
    }

    // Subtle bottom road-spray grime & top edge bevel shadow
    const botGrad = ctx.createLinearGradient(0, H - 72, 0, H);
    botGrad.addColorStop(0, 'rgba(20,22,26,0.0)');
    botGrad.addColorStop(1, 'rgba(20,22,26,0.24)');
    ctx.fillStyle = botGrad;
    ctx.fillRect(0, H - 72, W, 72);

    rtx.fillStyle = 'rgba(210,210,210,0.45)';
    rtx.fillRect(0, H - 48, W, 48);

    // Crisp industrial ISO markings / stencil stripes
    ctx.fillStyle = 'rgba(255,255,255,0.88)';
    ctx.fillRect(48, 56, 118, 22);
    ctx.fillRect(48, 86, 78, 12);
    ctx.fillStyle = 'rgba(28,32,38,0.65)';
    ctx.fillRect(48, 108, 56, 16);
    ctx.fillStyle = 'rgba(245,190,24,0.85)';
    ctx.fillRect(112, 108, 22, 16);

    const mk = (canvas) => {
      const t = new THREE.CanvasTexture(canvas);
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.anisotropy = maxAniso || 8;
      return t;
    };
    return { map: mk(cCol), bumpMap: mk(cBmp), roughnessMap: mk(cRgh) };
  }

  // Build high-poly 3D ISO shipping container geometry with trapezoidal corrugated ribs,
  // structural rails, 8 ISO corner castings, forklift pockets, vents & 3D locking-bar doors.
  function createDetailedContainerGeo(THREE, L, H, W) {
    const pos = [];
    const norm = [];
    const uv = [];
    const col = [];

    function pushTri(a, b, c, uva, uvb, uvc, cr, cg, cb) {
      const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
      const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
      let nx = uy * vz - uz * vy;
      let ny = uz * vx - ux * vz;
      let nz = ux * vy - uy * vx;
      const nl = Math.hypot(nx, ny, nz) || 1.0;
      nx /= nl; ny /= nl; nz /= nl;

      pos.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
      norm.push(nx, ny, nz, nx, ny, nz, nx, ny, nz);
      uv.push(uva[0], uva[1], uvb[0], uvb[1], uvc[0], uvc[1]);
      col.push(cr, cg, cb, cr, cg, cb, cr, cg, cb);
    }

    function pushQuad(p0, p1, p2, p3, u0, u1, v0, v1, rgb) {
      pushTri(p0, p1, p2, [u0, v0], [u1, v0], [u1, v1], rgb[0], rgb[1], rgb[2]);
      pushTri(p0, p2, p3, [u0, v0], [u1, v1], [u0, v1], rgb[0], rgb[1], rgb[2]);
    }

    function addBox(cx, cy, cz, sx, sy, sz, rgb, uvScale) {
      const g = new THREE.BoxGeometry(sx, sy, sz);
      g.translate(cx, cy, cz);
      const p = g.attributes.position.array;
      const n = g.attributes.normal.array;
      const u = g.attributes.uv.array;
      const idx = g.index.array;
      const us = uvScale || 1.0;
      for (let i = 0; i < idx.length; i++) {
        const vi = idx[i];
        pos.push(p[vi * 3], p[vi * 3 + 1], p[vi * 3 + 2]);
        norm.push(n[vi * 3], n[vi * 3 + 1], n[vi * 3 + 2]);
        uv.push(u[vi * 2] * us, u[vi * 2 + 1] * us);
        col.push(rgb[0], rgb[1], rgb[2]);
      }
      g.dispose();
    }

    function addCylY(cx, cy, cz, r, h, segs, rgb) {
      const g = new THREE.CylinderGeometry(r, r, h, segs, 1);
      g.translate(cx, cy, cz);
      const p = g.attributes.position.array;
      const n = g.attributes.normal.array;
      const u = g.attributes.uv.array;
      const idx = g.index.array;
      for (let i = 0; i < idx.length; i++) {
        const vi = idx[i];
        pos.push(p[vi * 3], p[vi * 3 + 1], p[vi * 3 + 2]);
        norm.push(n[vi * 3], n[vi * 3 + 1], n[vi * 3 + 2]);
        uv.push(u[vi * 2] * 0.25, u[vi * 2 + 1]);
        col.push(rgb[0], rgb[1], rgb[2]);
      }
      g.dispose();
    }

    // 3D Trapezoidal Corrugated Rib (angled flanks catch crisp sunlight & headlight reflections!)
    // axis: 'z+' | 'z-' (vertical along Y), 'y+' (roof across Z), 'x-' (rear end vertical along Y)
    function addTrapRib(cx, cy, cz, span, baseW, topW, depth, axis, rgb) {
      const hb = baseW * 0.5, ht = topW * 0.5, hs = span * 0.5;
      let icx = cx, icy = cy, icz = cz;
      const emit = (p0, p1, p2, p3, u0, u1, v0, v1) => {
        const ux = p1[0] - p0[0], uy = p1[1] - p0[1], uz = p1[2] - p0[2];
        const vx = p2[0] - p0[0], vy = p2[1] - p0[1], vz = p2[2] - p0[2];
        const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
        const fx = (p0[0] + p1[0] + p2[0] + p3[0]) * 0.25 - icx;
        const fy = (p0[1] + p1[1] + p2[1] + p3[1]) * 0.25 - icy;
        const fz = (p0[2] + p1[2] + p2[2] + p3[2]) * 0.25 - icz;
        if (nx * fx + ny * fy + nz * fz < 0) {
          pushQuad(p0, p3, p2, p1, u0, u1, v0, v1, rgb);
        } else {
          pushQuad(p0, p1, p2, p3, u0, u1, v0, v1, rgb);
        }
      };

      if (axis === 'z+' || axis === 'z-') {
        const sg = axis === 'z+' ? 1 : -1;
        icz = cz + sg * depth * 0.25;
        const z0 = cz, z1 = cz + sg * depth;
        const b0 = [cx - hb, cy - hs, z0], b1 = [cx + hb, cy - hs, z0];
        const b2 = [cx + hb, cy + hs, z0], b3 = [cx - hb, cy + hs, z0];
        const t0 = [cx - ht, cy - hs, z1], t1 = [cx + ht, cy - hs, z1];
        const t2 = [cx + ht, cy + hs, z1], t3 = [cx - ht, cy + hs, z1];
        emit(t0, t1, t2, t3, 0.2, 0.4, 0, 1);
        emit(b0, t0, t3, b3, 0.0, 0.2, 0, 1);
        emit(t1, b1, b2, t2, 0.4, 0.6, 0, 1);
        emit(b3, t3, t2, b2, 0.0, 0.2, 0.9, 1);
        emit(b0, b1, t1, t0, 0.0, 0.2, 0, 0.1);
      } else if (axis === 'y+') {
        icy = cy + depth * 0.25;
        const y0 = cy, y1 = cy + depth;
        const b0 = [cx - hb, y0, cz + hs], b1 = [cx + hb, y0, cz + hs];
        const b2 = [cx + hb, y0, cz - hs], b3 = [cx - hb, y0, cz - hs];
        const t0 = [cx - ht, y1, cz + hs], t1 = [cx + ht, y1, cz + hs];
        const t2 = [cx + ht, y1, cz - hs], t3 = [cx - ht, y1, cz - hs];
        emit(t0, t1, t2, t3, 0.2, 0.4, 0, 1);
        emit(b0, t0, t3, b3, 0.0, 0.2, 0, 1);
        emit(t1, b1, b2, t2, 0.4, 0.6, 0, 1);
        emit(b3, t3, t2, b2, 0.0, 0.2, 0.9, 1);
        emit(b0, b1, t1, t0, 0.0, 0.2, 0, 0.1);
      } else if (axis === 'x-') {
        icx = cx - depth * 0.25;
        const x0 = cx, x1 = cx - depth;
        const b0 = [x0, cy - hs, cz + hb], b1 = [x0, cy - hs, cz - hb];
        const b2 = [x0, cy + hs, cz - hb], b3 = [x0, cy + hs, cz + hb];
        const t0 = [x1, cy - hs, cz + ht], t1 = [x1, cy - hs, cz - ht];
        const t2 = [x1, cy + hs, cz - ht], t3 = [x1, cy + hs, cz + ht];
        emit(t0, t1, t2, t3, 0.2, 0.4, 0, 1);
        emit(b0, t0, t3, b3, 0.0, 0.2, 0, 1);
        emit(t1, b1, b2, t2, 0.4, 0.6, 0, 1);
        emit(b3, t3, t2, b2, 0.0, 0.2, 0.9, 1);
        emit(b0, b1, t1, t0, 0.0, 0.2, 0, 0.1);
      }
    }

    const C_BODY = [1.0, 1.0, 1.0];
    const C_SHELL = [0.88, 0.88, 0.90];
    const C_FRAME = [0.92, 0.92, 0.94];
    const C_CASTING = [0.46, 0.48, 0.52];
    const C_STEEL = [0.58, 0.61, 0.66];
    const C_HARDWARE = [0.34, 0.37, 0.41];
    const C_DARK = [0.16, 0.17, 0.19];
    const C_PLACARD = [0.98, 0.98, 0.98];

    const hL = L * 0.5, hH = H * 0.5, hW = W * 0.5;
    const postW = 1.15;
    const railH = 0.95;

    // 1. Corrugated inner steel hull (crisp PBR bump corrugations)
    addBox(0, 0, 0, L - 0.85, H - 0.75, W - 0.85, C_BODY, 1.0);

    // 2. Heavy structural corner posts & perimeter side/end rails
    [-1, 1].forEach((sx) => {
      [-1, 1].forEach((sz) => {
        addBox(sx * (hL - postW * 0.5), 0, sz * (hW - postW * 0.5), postW, H - 0.1, postW, C_FRAME, 0.4);
      });
    });
    [-1, 1].forEach((sy) => {
      [-1, 1].forEach((sz) => {
        addBox(0, sy * (hH - railH * 0.5), sz * (hW - railH * 0.5), L - 1.4, railH, railH, C_FRAME, 0.8);
      });
      [-1, 1].forEach((sx) => {
        addBox(sx * (hL - railH * 0.5), sy * (hH - railH * 0.5), 0, railH, railH, W - 1.4, C_FRAME, 0.4);
      });
    });

    // 3. 8 Heavy ISO Steel Corner Castings
    [-1, 1].forEach((sx) => {
      [-1, 1].forEach((sy) => {
        [-1, 1].forEach((sz) => {
          addBox(sx * (hL - 0.72), sy * (hH - 0.65), sz * (hW - 0.72), 1.52, 1.38, 1.52, C_CASTING, 0.25);
        });
      });
    });

    // 4. Recessed Forklift Pockets, Louver Vents & Spec Placards
    [-1, 1].forEach((sz) => {
      [-9.5, 9.5].forEach((fx) => {
        addBox(fx, -hH + 0.48, sz * (hW - 0.04), 3.6, 0.72, 0.25, C_DARK, 0.2);
      });
      [-hL + 5.2, hL - 5.2].forEach((vx) => {
        addBox(vx, hH - 2.6, sz * (hW - 0.14), 2.8, 1.55, 0.32, C_HARDWARE, 0.25);
      });
      addBox(hL - 10.5, 2.2, sz * (hW - 0.12), 5.6, 2.8, 0.28, C_PLACARD, 0.3);
    });

    // 5. Cargo Doors on Front End (+X): dual door leaves, rubber gasket, 4 locking rods & hinges
    const doorW = (W - 2.5) * 0.5;
    [-1, 1].forEach((sz) => {
      addBox(hL - 0.45, 0, sz * (doorW * 0.5 + 0.12), 0.35, H - 1.85, doorW - 0.15, C_BODY, 0.5);
    });
    addBox(hL - 0.36, 0, 0, 0.28, H - 1.8, 0.32, C_DARK, 0.2);
    addBox(hL - 0.36, hH - 0.95, 0, 0.28, 0.28, W - 2.1, C_DARK, 0.2);
    addBox(hL - 0.36, -hH + 0.95, 0, 0.28, 0.28, W - 2.1, C_DARK, 0.2);

    const barZ = [-4.6, -1.75, 1.75, 4.6];
    for (let i = 0; i < barZ.length; i++) {
      const bz = barZ[i];
      addCylY(hL - 0.16, 0, bz, 0.19, H - 1.5, 6, C_STEEL);
      addBox(hL - 0.14, hH - 1.05, bz, 0.46, 0.72, 0.68, C_HARDWARE, 0.2);
      addBox(hL - 0.14, -hH + 1.05, bz, 0.46, 0.72, 0.68, C_HARDWARE, 0.2);
      const hz = bz + (bz < 0 ? 0.85 : -0.85);
      addBox(hL - 0.12, -2.1, hz, 0.26, 0.34, 1.75, C_HARDWARE, 0.2);
    }

    [-1, 1].forEach((sz) => {
      [-5.2, 5.2].forEach((hy) => {
        addBox(hL - 0.22, hy, sz * (hW - 1.35), 0.42, 0.68, 1.15, C_HARDWARE, 0.2);
      });
    });

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(norm, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    geo.computeBoundingBox();
    geo.computeBoundingSphere();
    return geo;
  }

  function createHazardTex(THREE, maxAniso) {
    const c = makeCanvas(256, 64);
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#ebb014';
    ctx.fillRect(0, 0, 256, 64);
    ctx.fillStyle = '#191b1f';
    for (let x = -64; x < 320; x += 64) {
      ctx.beginPath();
      ctx.moveTo(x, 64);
      ctx.lineTo(x + 32, 64);
      ctx.lineTo(x + 64, 0);
      ctx.lineTo(x + 32, 0);
      ctx.closePath();
      ctx.fill();
    }
    const t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(16, 1);
    t.anisotropy = maxAniso || 8;
    return t;
  }

  // Highway gantry sign with DOWNWARD arrow pointing straight into the tunnel below
  function createSignTex(THREE, maxAniso, arText, enText) {
    const c = makeCanvas(512, 160);
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#0e4d82';
    ctx.fillRect(0, 0, 512, 160);
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 8;
    ctx.strokeRect(8, 8, 496, 144);
    ctx.fillStyle = '#f5be18';
    ctx.fillRect(22, 22, 78, 116);

    // Bold arrow pointing STRAIGHT DOWN (↓) toward the tunnel roadway
    ctx.fillStyle = '#11161d';
    ctx.beginPath();
    ctx.moveTo(49, 38);
    ctx.lineTo(73, 38);
    ctx.lineTo(73, 84);
    ctx.lineTo(91, 84);
    ctx.lineTo(61, 124);
    ctx.lineTo(31, 84);
    ctx.lineTo(49, 84);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'center';
    ctx.font = 'bold 46px sans-serif';
    ctx.fillText(arText, 304, 74);
    ctx.font = 'bold 26px sans-serif';
    ctx.fillStyle = '#d7e8ff';
    ctx.fillText(enText, 304, 118);

    const t = new THREE.CanvasTexture(c);
    t.anisotropy = maxAniso || 8;
    return t;
  }

  // ---- High-Resolution Architectural Warehouse Textures (Diffuse + Bump + Emissive Windows + Fascia Sign) ----
  function createWarehouseTextures(THREE, maxAniso) {
    const mkTex = (canvas, repX, repY) => {
      const t = new THREE.CanvasTexture(canvas);
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      if (repX || repY) t.repeat.set(repX || 1, repY || 1);
      t.anisotropy = maxAniso || 8;
      return t;
    };

    // 1. Precast Concrete Masonry Unit (CMU Block) + Mortar Joints
    const mC = makeCanvas(512, 512), mCtx = mC.getContext('2d');
    const mbC = makeCanvas(512, 512), mbCtx = mbC.getContext('2d');
    mCtx.fillStyle = '#9aa0a8';
    mCtx.fillRect(0, 0, 512, 512);
    mbCtx.fillStyle = '#888888';
    mbCtx.fillRect(0, 0, 512, 512);
    let seed = 3109;
    const rnd = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };
    const rows = 8, cols = 4;
    const bh = 512 / rows, bw = 512 / cols;
    for (let r = 0; r < rows; r++) {
      const off = (r % 2) * (bw * 0.5);
      for (let c = -1; c <= cols; c++) {
        const bx = c * bw + off;
        const by = r * bh;
        const shade = Math.floor(142 + rnd() * 28);
        mCtx.fillStyle = `rgb(${shade},${shade + 2},${shade + 5})`;
        mCtx.fillRect(bx + 3, by + 3, bw - 6, bh - 6);
        const bShade = Math.floor(155 + rnd() * 30);
        mbCtx.fillStyle = `rgb(${bShade},${bShade},${bShade})`;
        mbCtx.fillRect(bx + 3, by + 3, bw - 6, bh - 6);
      }
    }
    for (let i = 0; i < 4500; i++) {
      const v = Math.floor(110 + rnd() * 60);
      mCtx.fillStyle = `rgba(${v},${v},${v},0.22)`;
      mCtx.fillRect(rnd() * 512, rnd() * 512, 2, 2);
      const bv = Math.floor(105 + rnd() * 75);
      mbCtx.fillStyle = `rgba(${bv},${bv},${bv},0.35)`;
      mbCtx.fillRect(rnd() * 512, rnd() * 512, 2, 2);
    }

    // 2. Architectural Vertical Ribbed Steel Cladding + Horizontal Girt Seams
    const cC = makeCanvas(512, 256), cCtx = cC.getContext('2d');
    const cbC = makeCanvas(512, 256), cbCtx = cbC.getContext('2d');
    cCtx.fillStyle = '#e5e8ed';
    cCtx.fillRect(0, 0, 512, 256);
    cbCtx.fillStyle = '#808080';
    cbCtx.fillRect(0, 0, 512, 256);
    const ribs = 16;
    const step = 512 / ribs;
    for (let i = 0; i < ribs; i++) {
      const rx = i * step;
      const g = cCtx.createLinearGradient(rx, 0, rx + step, 0);
      g.addColorStop(0.0, '#8d949e');
      g.addColorStop(0.22, '#fafbfd');
      g.addColorStop(0.55, '#d6dce4');
      g.addColorStop(0.84, '#a6adb8');
      g.addColorStop(1.0, '#838a94');
      cCtx.fillStyle = g;
      cCtx.fillRect(rx, 0, step + 0.5, 256);

      const bg = cbCtx.createLinearGradient(rx, 0, rx + step, 0);
      bg.addColorStop(0.0, '#444444');
      bg.addColorStop(0.25, '#dcdcdc');
      bg.addColorStop(0.6, '#b0b0b0');
      bg.addColorStop(1.0, '#3e3e3e');
      cbCtx.fillStyle = bg;
      cbCtx.fillRect(rx, 0, step + 0.5, 256);
    }
    [64, 128, 192].forEach((gy) => {
      cCtx.fillStyle = 'rgba(20,25,32,0.22)';
      cCtx.fillRect(0, gy, 512, 3);
      cbCtx.fillStyle = '#404040';
      cbCtx.fillRect(0, gy, 512, 3);
    });

    // 3. Articulated Roll-Up Sectional Shutter Door Slats
    const sC = makeCanvas(256, 256), sCtx = sC.getContext('2d');
    const sbC = makeCanvas(256, 256), sbCtx = sbC.getContext('2d');
    sCtx.fillStyle = '#b4bbc4';
    sCtx.fillRect(0, 0, 256, 256);
    sbCtx.fillStyle = '#808080';
    sbCtx.fillRect(0, 0, 256, 256);
    const slats = 16;
    const sh = 256 / slats;
    for (let i = 0; i < slats; i++) {
      const sy = i * sh;
      const sg = sCtx.createLinearGradient(0, sy, 0, sy + sh);
      sg.addColorStop(0.0, '#5a606a');
      sg.addColorStop(0.18, '#dce2ea');
      sg.addColorStop(0.65, '#aeb5bf');
      sg.addColorStop(1.0, '#494e56');
      sCtx.fillStyle = sg;
      sCtx.fillRect(0, sy, 256, sh);

      const sbg = sbCtx.createLinearGradient(0, sy, 0, sy + sh);
      sbg.addColorStop(0.0, '#2a2a2a');
      sbg.addColorStop(0.25, '#e0e0e0');
      sbg.addColorStop(0.8, '#a0a0a0');
      sbg.addColorStop(1.0, '#222222');
      sbCtx.fillStyle = sbg;
      sbCtx.fillRect(0, sy, 256, sh);
    }
    sCtx.fillStyle = 'rgba(20,24,30,0.38)';
    sCtx.fillRect(0, 0, 8, 256);
    sCtx.fillRect(248, 0, 8, 256);

    // 4. Multi-Pane Architectural Industrial Windows (Day Glass + Night Illuminated Office Interior)
    const wC = makeCanvas(512, 512), wCtx = wC.getContext('2d');
    const weC = makeCanvas(512, 512), weCtx = weC.getContext('2d');
    wCtx.fillStyle = '#1e2630';
    wCtx.fillRect(0, 0, 512, 512);
    weCtx.fillStyle = '#000000';
    weCtx.fillRect(0, 0, 512, 512);
    const pCols = 4, pRows = 3;
    const pw = 512 / pCols, ph = 512 / pRows;
    for (let r = 0; r < pRows; r++) {
      for (let c = 0; c < pCols; c++) {
        const px = c * pw + 10;
        const py = r * ph + 12;
        const iw = pw - 20;
        const ih = ph - 24;
        // Daytime sky reflection + deep interior tint
        const wg = wCtx.createLinearGradient(px, py, px, py + ih);
        wg.addColorStop(0, '#5a7896');
        wg.addColorStop(0.55, '#344c64');
        wg.addColorStop(1, '#203042');
        wCtx.fillStyle = wg;
        wCtx.fillRect(px, py, iw, ih);
        // Subtle venetian blind slats
        wCtx.fillStyle = 'rgba(255,255,255,0.14)';
        for (let b = py + 8; b < py + ih * 0.48; b += 9) {
          wCtx.fillRect(px + 2, b, iw - 4, 3);
        }
        // Warm / cool office interior lighting in emissive map
        const lit = ((r * 3 + c * 5) % 4) !== 0;
        if (lit) {
          const warm = (r + c) % 2 === 0;
          const eg = weCtx.createLinearGradient(px, py, px, py + ih);
          eg.addColorStop(0, warm ? '#ffe3a8' : '#d8eeff');
          eg.addColorStop(0.6, warm ? '#f7b95c' : '#9cc8f0');
          eg.addColorStop(1, warm ? '#784f22' : '#3a5678');
          weCtx.fillStyle = eg;
          weCtx.fillRect(px, py, iw, ih);
        }
      }
    }

    // 5. Architectural Warehouse Fascia Signboard
    const sgC = makeCanvas(512, 128), sgCtx = sgC.getContext('2d');
    sgCtx.fillStyle = '#18202b';
    sgCtx.fillRect(0, 0, 512, 128);
    sgCtx.strokeStyle = '#e8b01a';
    sgCtx.lineWidth = 6;
    sgCtx.strokeRect(5, 5, 502, 118);
    sgCtx.fillStyle = '#e8b01a';
    sgCtx.fillRect(18, 22, 12, 84);
    sgCtx.fillRect(482, 22, 12, 84);
    sgCtx.fillStyle = '#ffffff';
    sgCtx.textAlign = 'center';
    sgCtx.font = 'bold 38px sans-serif';
    sgCtx.fillText('مستودع الشحن اللوجستي', 256, 62);
    sgCtx.fillStyle = '#cbd6e4';
    sgCtx.font = 'bold 20px sans-serif';
    sgCtx.fillText('CARGO LOGISTICS WAREHOUSE', 256, 98);

    return {
      masonryMap: mkTex(mC, 1, 1),
      masonryBump: mkTex(mbC, 1, 1),
      claddingMap: mkTex(cC, 1, 1),
      claddingBump: mkTex(cbC, 1, 1),
      shutterMap: mkTex(sC, 1, 1),
      shutterBump: mkTex(sbC, 1, 1),
      winMap: mkTex(wC, 1, 1),
      winEmissive: mkTex(weC, 1, 1),
      whSignMap: mkTex(sgC, 1, 1),
    };
  }

  // ---- Lightweight Geometry Merger (packs ~3,000 tris per warehouse into 6 clean draw calls) ----
  function createGeoBucket(THREE) {
    const pos = [];
    const norm = [];
    const uv = [];
    const _m4 = new THREE.Matrix4();
    const _q = new THREE.Quaternion();
    const _e = new THREE.Euler();
    const _p = new THREE.Vector3();
    const _s = new THREE.Vector3(1, 1, 1);

    function appendGeometry(g, uvRepeatX, uvRepeatY) {
      const ng = g.index ? g.toNonIndexed() : g;
      const pa = ng.attributes.position.array;
      const na = ng.attributes.normal.array;
      const ua = ng.attributes.uv ? ng.attributes.uv.array : null;
      const rx = uvRepeatX || 1.0;
      const ry = uvRepeatY || 1.0;
      for (let i = 0; i < pa.length; i += 3) {
        pos.push(pa[i], pa[i + 1], pa[i + 2]);
        norm.push(na[i], na[i + 1], na[i + 2]);
      }
      if (ua) {
        for (let i = 0; i < ua.length; i += 2) {
          uv.push(ua[i] * rx, ua[i + 1] * ry);
        }
      } else {
        for (let i = 0; i < pa.length / 3; i++) uv.push(0, 0);
      }
      if (ng !== g) ng.dispose();
    }

    function addBox(cx, cy, cz, sx, sy, sz, rx, ry, rz, uvX, uvY) {
      const g = new THREE.BoxGeometry(sx, sy, sz);
      if (rx || ry || rz) {
        _e.set(rx || 0, ry || 0, rz || 0);
        _q.setFromEuler(_e);
        _p.set(cx, cy, cz);
        _m4.compose(_p, _q, _s);
        g.applyMatrix4(_m4);
      } else {
        g.translate(cx, cy, cz);
      }
      appendGeometry(g, uvX || 1, uvY || 1);
      g.dispose();
    }

    // Beam between two 3D points (perfect for X-bracing, truss chords & web diagonals!)
    function addStrut(ax, ay, az, bx, by, bz, thickY, thickZ) {
      const dx = bx - ax, dy = by - ay, dz = bz - az;
      const len = Math.hypot(dx, dy, dz);
      if (len < 1e-4) return;
      const g = new THREE.BoxGeometry(len, thickY, thickZ || thickY);
      const dir = new THREE.Vector3(dx, dy, dz).normalize();
      _q.setFromUnitVectors(new THREE.Vector3(1, 0, 0), dir);
      _p.set((ax + bx) * 0.5, (ay + by) * 0.5, (az + bz) * 0.5);
      _m4.compose(_p, _q, _s);
      g.applyMatrix4(_m4);
      appendGeometry(g, len * 0.08, 1);
      g.dispose();
    }

    function addCyl(cx, cy, cz, rTop, rBot, h, segs, rx, ry, rz) {
      const g = new THREE.CylinderGeometry(rTop, rBot, h, segs || 10, 1);
      if (rx || ry || rz) {
        _e.set(rx || 0, ry || 0, rz || 0);
        _q.setFromEuler(_e);
        _p.set(cx, cy, cz);
        _m4.compose(_p, _q, _s);
        g.applyMatrix4(_m4);
      } else {
        g.translate(cx, cy, cz);
      }
      appendGeometry(g, 1, 1);
      g.dispose();
    }

    function addShapeExtrude(shape, depth, cx, cy, cz, uvScale) {
      const g = new THREE.ExtrudeGeometry(shape, { depth: depth, bevelEnabled: false });
      g.translate(cx, cy, cz);
      appendGeometry(g, uvScale || 0.04, uvScale || 0.04);
      g.dispose();
    }

    function toGeometry() {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      geo.setAttribute('normal', new THREE.Float32BufferAttribute(norm, 3));
      geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      geo.computeBoundingBox();
      geo.computeBoundingSphere();
      return geo;
    }

    return { addBox, addStrut, addCyl, addShapeExtrude, toGeometry };
  }


  // ---- Build Tunnel connecting City (-828.0) to Port (-1042.0) ----
  function buildTunnel(THREE, mats) {
    const g = new THREE.Group();
    g.name = 'port_tunnel';
    const len = TUNNEL_X0 - TUNNEL_X1; // 214m
    const midX = (TUNNEL_X0 + TUNNEL_X1) * 0.5;
    const bandZ0 = -171.74;
    const bandZ1 = -114.66;
    const bandW = bandZ1 - bandZ0; // 57.08m matching City cross-street band exactly
    const bandCZ = (bandZ0 + bandZ1) * 0.5;
    const roadW = TUNNEL_Z1 - TUNNEL_Z0; // 44.3m inner clearance

    // Tunnel Road Surface: exact City cross-street UV slice (031fe3 texture, v: 0.2863..0.3868)
    // Placed right at Y_ROAD = 1.75 so it aligns pixel-for-pixel with City street!
    const roadTopGeo = new THREE.BoxGeometry(len + 6.0, 2.2, bandW);
    const roadMesh = new THREE.Mesh(roadTopGeo, [
      mats.concreteDark,
      mats.concreteDark,
      mats.cityCrossRoad,
      mats.concreteDark,
      mats.concreteDark,
      mats.concreteDark,
    ]);
    roadMesh.position.set(midX, Y_ROAD - 1.1, bandCZ);
    roadMesh.receiveShadow = true;
    roadMesh.castShadow = false;
    roadMesh.userData = { noCast: true };
    g.add(roadMesh);

    // Side raised curbs inside tunnel (hugging outside of City curbs at -163.2 / -118.9)
    const curbGeo = new THREE.BoxGeometry(len + 2.0, 1.35, 3.6);
    [-1, 1].forEach((sg) => {
      const curb = new THREE.Mesh(curbGeo, mats.concrete);
      curb.position.set(midX, Y_ROAD + 0.675, sg < 0 ? TUNNEL_Z0 - 1.8 : TUNNEL_Z1 + 1.8);
      curb.receiveShadow = true;
      g.add(curb);

      const haz = new THREE.Mesh(new THREE.BoxGeometry(len + 2.0, 0.35, 0.55), mats.hazard);
      haz.position.set(midX, Y_ROAD + 0.72, sg < 0 ? TUNNEL_Z0 + 0.15 : TUNNEL_Z1 - 0.15);
      haz.userData = { noCast: true };
      g.add(haz);
    });

    // Tunnel side walls & thick roof slab (overlaps wing walls cleanly — zero gaps!)
    const wallH = TUNNEL_H - Y_ROAD;
    const wallT = 6.5;
    const wallGeo = new THREE.BoxGeometry(len, wallH, wallT);
    [-1, 1].forEach((sg) => {
      const w = new THREE.Mesh(wallGeo, mats.tunnelWall);
      w.position.set(midX, Y_ROAD + wallH * 0.5, sg < 0 ? TUNNEL_Z0 - 2.6 - wallT * 0.5 : TUNNEL_Z1 + 2.6 + wallT * 0.5);
      w.receiveShadow = true;
      w.castShadow = true;
      g.add(w);
    });

    const roof = new THREE.Mesh(new THREE.BoxGeometry(len + 2.0, 4.5, roadW + 22.0), mats.tunnelRoof);
    roof.position.set(midX, TUNNEL_H + 2.25, TUNNEL_ZC);
    roof.castShadow = true;
    roof.receiveShadow = true;
    g.add(roof);

    // Structural concrete ribs + bright LED tunnel luminaire strips every 22m
    const ribMat = mats.concreteDark;
    const ledMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      emissive: 0xffe4b5,
      emissiveIntensity: 1.8,
      roughness: 0.25,
      metalness: 0.1,
    });
    _emissiveMats.push({ mat: ledMat, dayBase: 1.0, nightBoost: 2.0 });

    const ribCount = Math.floor(len / 22);
    const colRibGeo = new THREE.BoxGeometry(1.8, wallH, 1.8);
    const beamGeo = new THREE.BoxGeometry(1.8, 2.0, roadW + 8.0);
    const lampGeo = new THREE.BoxGeometry(9.0, 0.45, 1.6);

    const colInst = new THREE.InstancedMesh(colRibGeo, ribMat, ribCount * 2);
    const beamInst = new THREE.InstancedMesh(beamGeo, ribMat, ribCount);
    const lampInst = new THREE.InstancedMesh(lampGeo, ledMat, ribCount * 2);
    lampInst.userData = { noCast: true };
    const dummy = new THREE.Object3D();

    let ci = 0;
    let li = 0;
    for (let i = 0; i < ribCount; i++) {
      const rx = TUNNEL_X1 + 11 + i * 22;
      dummy.position.set(rx, Y_ROAD + wallH * 0.5, TUNNEL_Z0 - 1.8);
      dummy.updateMatrix();
      colInst.setMatrixAt(ci++, dummy.matrix);

      dummy.position.set(rx, Y_ROAD + wallH * 0.5, TUNNEL_Z1 + 1.8);
      dummy.updateMatrix();
      colInst.setMatrixAt(ci++, dummy.matrix);

      dummy.position.set(rx, TUNNEL_H - 1.0, TUNNEL_ZC);
      dummy.updateMatrix();
      beamInst.setMatrixAt(i, dummy.matrix);

      dummy.position.set(rx + 10, TUNNEL_H - 0.35, TUNNEL_ZC - 11.0);
      dummy.updateMatrix();
      lampInst.setMatrixAt(li++, dummy.matrix);

      dummy.position.set(rx + 10, TUNNEL_H - 0.35, TUNNEL_ZC + 11.0);
      dummy.updateMatrix();
      lampInst.setMatrixAt(li++, dummy.matrix);
    }
    colInst.instanceMatrix.needsUpdate = true;
    beamInst.instanceMatrix.needsUpdate = true;
    lampInst.instanceMatrix.needsUpdate = true;
    g.add(colInst, beamInst, lampInst);

    // Subtle interior tunnel light pools so driving through the tunnel at night on Low is brightly lit
    const tPoolMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uNight: _nightRef && _nightRef.lamp ? _nightRef.lamp : { value: 0 },
        uScale: _poolScaleUniform,
      },
      vertexShader: 'varying vec2 vUv;void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}',
      fragmentShader: `varying vec2 vUv;uniform float uNight,uScale;
        void main(){
          float d=length(vUv-0.5)*2.0;
          float a=exp(-d*d*2.8)*(1.0-smoothstep(0.65,1.0,d))*(0.18+0.42*uNight)*uScale;
          if(a<0.004)discard;
          gl_FragColor=vec4(1.0,0.88,0.68,a);
        }`,
    });
    for (let x = TUNNEL_X1 + 24; x <= TUNNEL_X0 - 20; x += 38) {
      const tp = new THREE.Mesh(new THREE.PlaneGeometry(54, 46), tPoolMat);
      tp.rotation.x = -Math.PI / 2;
      tp.position.set(x, Y_ROAD + 0.05, TUNNEL_ZC);
      tp.renderOrder = 2;
      tp.userData = { noCast: true };
      g.add(tp);
    }

    // Tunnel Portals (East City Mouth + West Harbor Mouth) & Highway Gantry Sign (Arrow ↓)
    const portalHeaderGeo = new THREE.BoxGeometry(8.5, 8.2, roadW + 24.0);
    [TUNNEL_X0 - 2.0, TUNNEL_X1 + 2.0].forEach((px, idx) => {
      const header = new THREE.Mesh(portalHeaderGeo, mats.concreteDark);
      header.position.set(px, TUNNEL_H + 1.8, TUNNEL_ZC);
      header.castShadow = true;
      header.receiveShadow = true;
      g.add(header);

      const hazBar = new THREE.Mesh(new THREE.BoxGeometry(9.0, 1.4, roadW + 14.0), mats.hazard);
      hazBar.position.set(px, TUNNEL_H - 1.9, TUNNEL_ZC);
      hazBar.userData = { noCast: true };
      g.add(hazBar);

      if (idx === 0) {
        const sign = new THREE.Mesh(new THREE.PlaneGeometry(24.0, 7.5), mats.portSign);
        sign.rotation.y = Math.PI * 0.5;
        sign.position.set(px + 4.4, TUNNEL_H + 1.6, TUNNEL_ZC);
        sign.userData = { noCast: true };
        g.add(sign);
      }
    });

    // SEAMLESS Flanking Retaining Walls filling ONLY the exact gaps between tunnel walls and neighboring buildings
    // Neighboring buildings: south ends at Z=-237.68, north starts at Z=-85.33, front face at X=-831.0.
    // East face is recessed at X=-833.5 (2.5m behind building facades) so it NEVER covers or z-fights any building!
    const wingLenX = 208.5;
    const wingMidX = -937.75; // X: -1042.0 .. -833.5
    const wingH = 38.0; // flush with tunnel roof top (Y_ROAD 1.75 + 36.75 = 38.5)
    const wingSouth = new THREE.Mesh(new THREE.BoxGeometry(wingLenX, wingH, 72.0), mats.concreteDark);
    wingSouth.position.set(wingMidX, 0.5 + wingH * 0.5, -202.5); // Z: -238.5 .. -166.5
    wingSouth.receiveShadow = true;
    wingSouth.castShadow = true;

    const wingNorth = new THREE.Mesh(new THREE.BoxGeometry(wingLenX, wingH, 31.0), mats.concreteDark);
    wingNorth.position.set(wingMidX, 0.5 + wingH * 0.5, -100.0); // Z: -115.5 .. -84.5
    wingNorth.receiveShadow = true;
    wingNorth.castShadow = true;
    g.add(wingSouth, wingNorth);

    return g;
  }

  // ---- Build Expanded Port Yard, Twin Ocean Piers, Huge Hangars & Scaled Containers ----
  function buildPort(THREE, mats, allLampHeads, nightRef) {
    const g = new THREE.Group();
    g.name = 'port_harbor';

    // 1. Main Port Asphalt Yard & Concrete Seawall Foundation (1518 x 1600 world units!)
    const yardW = PORT_X0 - PORT_X1; // 1518.7
    const yardD = PORT_Z1 - PORT_Z0; // 1600.0
    const yardCX = (PORT_X0 + PORT_X1) * 0.5;
    const yardCZ = (PORT_Z0 + PORT_Z1) * 0.5;

    const quayHeight = 12.0; // Top at Y_ROAD (1.75), bottom at -10.25 below sea
    const yardBlock = new THREE.Mesh(
      new THREE.BoxGeometry(yardW, quayHeight, yardD),
      [mats.seawall, mats.seawall, mats.portAsphalt, mats.seawall, mats.seawall, mats.seawall]
    );
    yardBlock.position.set(yardCX, Y_ROAD - quayHeight * 0.5, yardCZ);
    yardBlock.receiveShadow = true;
    yardBlock.castShadow = false;
    yardBlock.userData = { noCast: true };
    g.add(yardBlock);

    // Twin West Piers extending further into ocean (600 x 420 units each!)
    const pierW = PORT_X1 - PIER_X1; // 600.0
    const pierCX = (PORT_X1 + PIER_X1) * 0.5;
    [
      [NPIER_Z0, NPIER_Z1],
      [SPIER_Z0, SPIER_Z1],
    ].forEach(([pz0, pz1]) => {
      const pd = pz1 - pz0;
      const pcz = (pz0 + pz1) * 0.5;
      const pMesh = new THREE.Mesh(
        new THREE.BoxGeometry(pierW, quayHeight, pd),
        [mats.seawall, mats.seawall, mats.portAsphalt, mats.seawall, mats.seawall, mats.seawall]
      );
      pMesh.position.set(pierCX, Y_ROAD - quayHeight * 0.5, pcz);
      pMesh.receiveShadow = true;
      pMesh.castShadow = false;
      pMesh.userData = { noCast: true };
      g.add(pMesh);
    });

    // Continuation of City Cross-Road strip straight out of the Tunnel into the Port Plaza (exact bandCZ = -143.2)
    const mainRoadStrip = new THREE.Mesh(
      new THREE.PlaneGeometry(1420, 57.08),
      mats.cityCrossRoad
    );
    mainRoadStrip.rotation.x = -Math.PI / 2;
    mainRoadStrip.position.set(-1745, Y_ROAD + 0.02, -143.2);
    mainRoadStrip.receiveShadow = true;
    mainRoadStrip.userData = { noCast: true };
    g.add(mainRoadStrip);

    // Concrete seawall edge copings along ALL water boundaries
    const curbSegments = [
      [yardCX, PORT_Z1 - 1.2, yardW, 2.4],
      [yardCX, PORT_Z0 + 1.2, yardW, 2.4],
      [PORT_X0 - 1.2, (PORT_Z1 + (-106.5)) * 0.5, 2.4, PORT_Z1 - (-106.5)],
      [PORT_X0 - 1.2, (-175.5 + PORT_Z0) * 0.5, 2.4, -175.5 - PORT_Z0],
      [PORT_X1 + 1.2, (SPIER_Z1 + NPIER_Z0) * 0.5, 2.4, NPIER_Z0 - SPIER_Z1],
      [pierCX, NPIER_Z1 - 1.2, pierW, 2.4],
      [pierCX, NPIER_Z0 + 1.2, pierW, 2.4],
      [PIER_X1 + 1.2, (NPIER_Z0 + NPIER_Z1) * 0.5, 2.4, NPIER_Z1 - NPIER_Z0],
      [pierCX, SPIER_Z1 - 1.2, pierW, 2.4],
      [pierCX, SPIER_Z0 + 1.2, pierW, 2.4],
      [PIER_X1 + 1.2, (SPIER_Z0 + SPIER_Z1) * 0.5, 2.4, SPIER_Z1 - SPIER_Z0],
    ];
    for (let i = 0; i < curbSegments.length; i++) {
      const [cx, cz, sx, sz] = curbSegments[i];
      const m = new THREE.Mesh(new THREE.BoxGeometry(sx, 1.3, sz), mats.concreteDark);
      m.position.set(cx, Y_ROAD + 0.65, cz);
      m.receiveShadow = true;
      g.add(m);
    }

    // Heavy Port Mooring Bollards scaled to Delta Car world (InstancedMesh)
    const bollardPts = [];
    for (let x = PORT_X1 + 35; x <= PORT_X0 - 45; x += 64) {
      bollardPts.push([x, PORT_Z1 - 2.2], [x, PORT_Z0 + 2.2]);
    }
    for (let z = SPIER_Z1 + 32; z <= NPIER_Z0 - 32; z += 58) {
      bollardPts.push([PORT_X1 + 2.2, z]);
    }
    for (let x = PIER_X1 + 32; x <= PORT_X1 - 32; x += 58) {
      bollardPts.push([x, NPIER_Z1 - 2.2], [x, NPIER_Z0 + 2.2], [x, SPIER_Z1 - 2.2], [x, SPIER_Z0 + 2.2]);
    }
    const bolGeo = new THREE.CylinderGeometry(1.15, 1.5, 3.2, 8);
    const bolMesh = new THREE.InstancedMesh(bolGeo, mats.steelDark, bollardPts.length);
    const dummy = new THREE.Object3D();
    bollardPts.forEach(([bx, bz], i) => {
      dummy.position.set(bx, Y_ROAD + 2.6, bz);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      bolMesh.setMatrixAt(i, dummy.matrix);
    });
    bolMesh.instanceMatrix.needsUpdate = true;
    g.add(bolMesh);

    // Subtle yellow loading-zone border lines across terminal cargo avenues
    const laneStrips = [
      [-1180, -141, 1.4, 1440],
      [-2360, -141, 1.4, 1440],
      [-1770, 390, 1180, 1.4],
      [-1770, -670, 1180, 1.4],
      [-2830, (NPIER_Z0 + NPIER_Z1) * 0.5, 520, 1.4],
      [-2830, (SPIER_Z0 + SPIER_Z1) * 0.5, 520, 1.4],
    ];
    laneStrips.forEach(([lx, lz, lw, ld]) => {
      const lm = new THREE.Mesh(new THREE.PlaneGeometry(lw, ld), mats.yellowLine);
      lm.rotation.x = -Math.PI / 2;
      lm.position.set(lx, Y_ROAD + 0.04, lz);
      lm.userData = { noCast: true };
      g.add(lm);
    });

    // ---- 2. HIGH-POLY ARCHITECTURAL WAREHOUSES ("مستودعات ميناء مفصلة وعالية الجودة") ----
    function buildWarehouse(opts) {
      const { cx, cz, w, d, hWall, wallColor, accentColor, trimColor, frontDir } = opts;
      // frontDir: -1 means front facade faces -Z (WH 1 & WH 2 facing central yard),
      //           +1 means front facade faces +Z (WH 3 & WH 4 facing central yard).
      const hg = new THREE.Group();
      hg.position.set(cx, Y_ROAD, cz);
      const wt = mats.whTex;

      const concBucket = createGeoBucket(THREE);
      const wallBucket = createGeoBucket(THREE);
      const steelBucket = createGeoBucket(THREE);
      const trimBucket = createGeoBucket(THREE);
      const shutterBucket = createGeoBucket(THREE);
      const winBucket = createGeoBucket(THREE);

      const wallT = 3.2;
      const hDado = 12.8;
      const hUpper = hWall - hDado;
      const pitch = 0.165;
      const peakH = Math.tan(pitch) * (w * 0.5);
      const backDir = -frontDir;
      const frontZ = frontDir * (d * 0.5 - wallT * 0.5);
      const backZ = backDir * (d * 0.5 - wallT * 0.5);
      const centerOpenW = 54.0;
      const doorH = Math.min(39.0, hWall * 0.78);
      const pierW = (w - centerOpenW) * 0.5;

      // 1. Concrete Foundation Plinth, Interior Floor Slab, Front Staging Apron & Smooth Drive-In Ramp
      concBucket.addBox(0, 0.22, 0, w + 14.0, 0.44, d + 14.0, 0, 0, 0, 8, 10);
      // Wide concrete dock apron directly in front of the facade (staging zone for crates!)
      concBucket.addBox(0, 0.16, frontDir * (d * 0.5 + 17.5), w + 16.0, 0.32, 30.0, 0, 0, 0, 10, 2);
      // Gentle drive-in ramp centered on open bay
      concBucket.addBox(0, 0.14, frontDir * (d * 0.5 + 34.0), centerOpenW + 8.0, 0.28, 10.0, frontDir * 0.028, 0, 0, 3, 1);

      // Side Concrete Masonry Dado Walls + Projecting Sill Ledge
      [-1, 1].forEach((sg) => {
        const xW = sg * (w * 0.5 - wallT * 0.5);
        concBucket.addBox(xW, hDado * 0.5 + 0.4, 0, wallT + 0.5, hDado, d, 0, 0, 0, 8, 1.5);
        concBucket.addBox(xW + sg * 0.4, hDado + 0.7, 0, wallT + 1.4, 0.9, d + 1.6, 0, 0, 0, 8, 0.4);
      });
      // Back Concrete Masonry Dado + Sill
      concBucket.addBox(0, hDado * 0.5 + 0.4, backZ, w, hDado, wallT + 0.5, 0, 0, 0, 7, 1.5);
      concBucket.addBox(0, hDado + 0.7, backZ + backDir * 0.4, w + 1.2, 0.9, wallT + 1.4, 0, 0, 0, 7, 0.4);

      // 2. Upper Fluted Metal Side Walls + 3D Architectural Wall Ribs + Recessed Multi-Pane Windows
      [-1, 1].forEach((sg) => {
        const xW = sg * (w * 0.5 - wallT * 0.5);
        wallBucket.addBox(xW, hDado + hUpper * 0.5 + 0.6, 0, wallT, hUpper, d, 0, 0, 0, 8, 2);
        // 3D Vertical Fluted Wall Cladding Ribs along exterior sides
        const ribStep = d / 32;
        for (let r = -15; r <= 15; r++) {
          const rz = r * ribStep;
          wallBucket.addBox(xW + sg * (wallT * 0.5 + 0.35), hDado + hUpper * 0.5 + 0.6, rz, 0.7, hUpper - 1.6, 1.4, 0, 0, 0, 0.3, 1);
        }

        // 4 Recessed Multi-Pane Office/Clerical Windows along each side wall (at y = 20..34)
        const winZs = [-d * 0.36, -d * 0.12, d * 0.12, d * 0.36];
        winZs.forEach((wz) => {
          const wx = xW + sg * (wallT * 0.5 + 0.55);
          // Heavy concrete/steel window surround frame, sill & top lintel
          concBucket.addBox(wx, 20.0, wz, 1.4, 1.2, 24.0, 0, 0, 0, 1, 0.2);
          concBucket.addBox(wx, 34.4, wz, 1.5, 1.3, 24.4, 0, 0, 0, 1, 0.2);
          steelBucket.addBox(wx, 27.2, wz - 11.4, 1.2, 13.6, 1.1);
          steelBucket.addBox(wx, 27.2, wz + 11.4, 1.2, 13.6, 1.1);
          steelBucket.addBox(wx, 27.2, wz, 1.1, 13.2, 0.75);
          // Luminous glazed pane backing
          winBucket.addBox(wx - sg * 0.25, 27.2, wz, 0.5, 12.6, 21.8, 0, 0, 0, 1, 1);
        });
      });

      // Back wall upper corrugated cladding + 3D ribs + high ventilation louvers
      wallBucket.addBox(0, hDado + hUpper * 0.5 + 0.6, backZ, w, hUpper, wallT, 0, 0, 0, 7, 2);
      const backRibStep = w / 26;
      for (let r = -12; r <= 12; r++) {
        wallBucket.addBox(r * backRibStep, hDado + hUpper * 0.5 + 0.6, backZ + backDir * (wallT * 0.5 + 0.35), 1.4, hUpper - 1.6, 0.7, 0, 0, 0, 0.3, 1);
      }
      // Rear louver & emergency steel exit door
      steelBucket.addBox(0, hWall - 8.5, backZ + backDir * (wallT * 0.5 + 0.6), 42.0, 6.2, 1.1);
      steelBucket.addBox(w * 0.28, 5.2, backZ + backDir * (wallT * 0.5 + 0.4), 7.5, 9.6, 0.9);
      concBucket.addBox(w * 0.28, 0.45, backZ + backDir * (wallT * 0.5 + 2.8), 11.0, 0.9, 5.2);

      // 3. MONUMENTAL 3-BAY FRONT FACADE: Open Central Drive-In Bay + 2 Ribbed Roll-Up Doors + Mezzanine Windows
      [-1, 1].forEach((sg) => {
        const px = sg * (w * 0.5 - pierW * 0.5);
        // Lower masonry pier walls & upper cladding flanking the open center bay
        concBucket.addBox(px, hDado * 0.5 + 0.4, frontZ, pierW, hDado, wallT + 0.4, 0, 0, 0, 3, 1.5);
        concBucket.addBox(px, hDado + 0.7, frontZ + frontDir * 0.4, pierW + 0.8, 0.9, wallT + 1.2, 0, 0, 0, 3, 0.4);
        wallBucket.addBox(px, hDado + hUpper * 0.5 + 0.6, frontZ, pierW, hUpper, wallT, 0, 0, 0, 3, 2);

        // Recessed Ribbed Roll-Up Sectional Cargo Door on each flanking bay (34u wide x 29u tall)
        const shX = px + sg * 3.0;
        const shW = Math.min(34.0, pierW * 0.52);
        const shH = 29.0;
        shutterBucket.addBox(shX, shH * 0.5 + 0.5, frontZ + frontDir * 0.8, shW, shH, 1.4, 0, 0, 0, 1, 1.5);
        // Horizontal glazed vision strip across shutter door + side steel guide tracks & hood box
        winBucket.addBox(shX, 18.0, frontZ + frontDir * 1.45, shW - 3.0, 2.6, 0.45, 0, 0, 0, 2, 0.4);
        steelBucket.addBox(shX - shW * 0.5 - 0.65, shH * 0.5 + 0.5, frontZ + frontDir * 1.1, 1.3, shH + 1.0, 1.8);
        steelBucket.addBox(shX + shW * 0.5 + 0.65, shH * 0.5 + 0.5, frontZ + frontDir * 1.1, 1.3, shH + 1.0, 1.8);
        steelBucket.addBox(shX, shH + 2.2, frontZ + frontDir * 1.7, shW + 2.4, 3.2, 2.6);
        // Rubberized dock bumper blocks + cantilevered rain awning over shutter bay
        steelBucket.addBox(shX - shW * 0.42, 2.4, frontZ + frontDir * 2.1, 1.6, 3.8, 1.2);
        steelBucket.addBox(shX + shW * 0.42, 2.4, frontZ + frontDir * 2.1, 1.6, 3.8, 1.2);
        trimBucket.addBox(shX, shH + 5.2, frontZ + frontDir * 6.5, shW + 8.0, 0.9, 10.5, 0, 0, 0, 2, 0.5);
        steelBucket.addStrut(shX - shW * 0.42, shH + 10.2, frontZ + frontDir * 1.6, shX - shW * 0.42, shH + 5.3, frontZ + frontDir * 10.2, 0.55, 0.55);
        steelBucket.addStrut(shX + shW * 0.42, shH + 10.2, frontZ + frontDir * 1.6, shX + shW * 0.42, shH + 5.3, frontZ + frontDir * 10.2, 0.55, 0.55);

        // Front Mezzanine Multi-Pane Office Windows high above each roll-up door
        winBucket.addBox(shX, hWall - 7.8, frontZ + frontDir * 1.25, shW + 2.0, 7.2, 0.9, 0, 0, 0, 2, 0.6);
        steelBucket.addBox(shX, hWall - 3.9, frontZ + frontDir * 1.6, shW + 3.2, 0.9, 1.6);
        steelBucket.addBox(shX, hWall - 11.7, frontZ + frontDir * 1.6, shW + 3.2, 0.9, 1.6);

        // Personnel Entry Door + Steps beside each inner bay pier
        const edX = sg * (centerOpenW * 0.5 + 7.5);
        if (pierW > shW + 16.0) {
          steelBucket.addBox(edX, 5.4, frontZ + frontDir * 1.2, 6.2, 9.8, 1.1);
          winBucket.addBox(edX, 7.6, frontZ + frontDir * 1.65, 3.2, 2.8, 0.5, 0, 0, 0, 0.5, 0.5);
          concBucket.addBox(edX, 0.45, frontZ + frontDir * 3.4, 9.5, 0.9, 4.6);
        }

        // Open Center Bay Heavy Steel Jamb Columns + Corner Knee Braces + Guard Bollards
        const jx = sg * (centerOpenW * 0.5);
        steelBucket.addBox(jx, doorH * 0.5, frontZ, 2.4, doorH, wallT + 2.4);
        steelBucket.addStrut(jx, doorH - 9.0, frontZ, jx - sg * 9.0, doorH, frontZ, 1.3, 1.8);
        // Safety guard bollards flanking central bay outside
        trimBucket.addCyl(jx - sg * 1.4, 3.0, frontZ + frontDir * 5.2, 0.85, 0.95, 6.0, 8);
        trimBucket.addCyl(jx - sg * 1.4, 3.0, frontZ + frontDir * 10.2, 0.85, 0.95, 6.0, 8);
      });

      // Central Bay Overhead Portal Header + Colored Accent Fascia Band + Arabic/English Warehouse Signboard
      trimBucket.addBox(0, doorH + (hWall - doorH) * 0.5, frontZ, centerOpenW + 3.0, hWall - doorH, wallT + 1.8, 0, 0, 0, 2, 0.5);
      trimBucket.addBox(0, hWall - 2.0, 0, w + 3.0, 4.0, d + 3.0, 0, 0, 0, 6, 0.4);

      // Illuminated Signboard mounted cleanly OUTSIDE front header fascia on steel backing plate
      const signY = hWall - 5.4;
      const signBackZ = frontDir * (d * 0.5 + 1.9);
      const signFaceZ = frontDir * (d * 0.5 + 2.35);
      steelBucket.addBox(0, signY, signBackZ, 46.4, 9.6, 0.8);
      const signMesh = new THREE.Mesh(
        new THREE.PlaneGeometry(44.4, 8.2),
        new THREE.MeshStandardMaterial({
          map: wt.whSignMap,
          emissive: 0xffffff,
          emissiveMap: wt.whSignMap,
          emissiveIntensity: 0.45,
          roughness: 0.35,
          metalness: 0.25,
        })
      );
      signMesh.position.set(0, signY, signFaceZ);
      if (frontDir < 0) signMesh.rotation.y = Math.PI;
      signMesh.userData = { noCast: true };
      hg.add(signMesh);

      // Yellow/Black Hazard Arch Striping around Central Drive-In Opening
      const hazArchTop = new THREE.Mesh(new THREE.BoxGeometry(centerOpenW + 2.0, 1.5, wallT + 2.2), mats.hazard);
      hazArchTop.position.set(0, doorH - 0.75, frontZ);
      hg.add(hazArchTop);

      // 4. EXTERIOR STRUCTURAL STEEL I-BEAM COLUMNS & DIAGONAL X-BRACING
      const bayCount = 6;
      const bayStep = (d - 16.0) / bayCount;
      for (let b = 0; b <= bayCount; b++) {
        const bz = -d * 0.5 + 8.0 + b * bayStep;
        [-1, 1].forEach((sg) => {
          const px = sg * (w * 0.5 + 0.5);
          // True 3D H-beam profile (inner flange + outer flange + center web)
          steelBucket.addBox(px - sg * 0.85, hWall * 0.5, bz, 0.55, hWall + 2.2, 2.6);
          steelBucket.addBox(px + sg * 0.85, hWall * 0.5, bz, 0.55, hWall + 2.2, 2.6);
          steelBucket.addBox(px, hWall * 0.5, bz, 1.7, hWall + 2.2, 0.65);
        });

        // Exposed Interior Steel Warren Roof Trusses spanning full warehouse width!
        const trussBotY = hWall - 4.2;
        const trussTopHalfW = w * 0.5 - 2.0;
        steelBucket.addBox(0, trussBotY, bz, w - 5.0, 1.15, 1.15);
        steelBucket.addStrut(-trussTopHalfW, hWall + 0.3, bz, 0, hWall + peakH - 1.2, bz, 1.2, 1.2);
        steelBucket.addStrut(trussTopHalfW, hWall + 0.3, bz, 0, hWall + peakH - 1.2, bz, 1.2, 1.2);
        for (let tx = -trussTopHalfW + 18.0; tx <= trussTopHalfW - 18.0; tx += 22.0) {
          const ridgeH = hWall + (1.0 - Math.abs(tx) / (w * 0.5)) * peakH - 1.0;
          steelBucket.addStrut(tx, trussBotY, bz, tx, ridgeH, bz, 0.75, 0.75);
          if (tx + 22.0 <= trussTopHalfW - 14.0) {
            const nextH = hWall + (1.0 - Math.abs(tx + 22.0) / (w * 0.5)) * peakH - 1.0;
            steelBucket.addStrut(tx, trussBotY, bz, tx + 22.0, nextH, bz, 0.65, 0.65);
          }
        }
      }

      // Diagonal Steel Cross-Bracing in End Bays + Continuous Eaves Gutters & 6 Downspouts
      [-1, 1].forEach((sg) => {
        const bx = sg * (w * 0.5 + 0.9);
        [0, bayCount - 1].forEach((bi) => {
          const z0 = -d * 0.5 + 8.0 + bi * bayStep;
          const z1 = z0 + bayStep;
          steelBucket.addStrut(bx, 13.5, z0, bx, hWall - 3.5, z1, 0.75, 0.55);
          steelBucket.addStrut(bx, hWall - 3.5, z0, bx, 13.5, z1, 0.75, 0.55);
        });
        // Gutter along roof eave + 3 vertical downspouts
        steelBucket.addBox(sg * (w * 0.5 + 5.8), hWall - 1.6, 0, 1.4, 1.3, d + 12.0);
        [-d * 0.38, 0, d * 0.38].forEach((dz) => {
          steelBucket.addBox(sg * (w * 0.5 + 1.8), (hWall - 2.0) * 0.5, dz + 2.2, 0.85, hWall - 2.0, 0.85);
        });
      });

      // 5. INTERIOR OVERHEAD YELLOW TRAVELING BRIDGE CRANE (visible from outside through open bay!)
      const craneZ = backDir * (d * 0.08);
      [-1, 1].forEach((sg) => {
        steelBucket.addBox(sg * (w * 0.5 - 3.2), hWall - 7.0, 0, 1.8, 1.6, d - 12.0);
      });
      trimBucket.addBox(0, hWall - 5.8, craneZ - 2.6, w - 7.5, 2.4, 1.6);
      trimBucket.addBox(0, hWall - 5.8, craneZ + 2.6, w - 7.5, 2.4, 1.6);
      steelBucket.addBox(-w * 0.5 + 5.2, hWall - 5.8, craneZ, 2.6, 2.8, 8.5);
      steelBucket.addBox(w * 0.5 - 5.2, hWall - 5.8, craneZ, 2.6, 2.8, 8.5);
      trimBucket.addBox(12.0, hWall - 7.4, craneZ, 8.5, 3.2, 7.0);
      steelBucket.addCyl(12.0, hWall - 13.0, craneZ, 0.35, 0.35, 9.0, 6);
      trimBucket.addBox(12.0, hWall - 17.6, craneZ, 2.4, 2.0, 2.4);

      // 6. PITCHED STANDING-SEAM INDUSTRIAL ROOF WITH 3D RIBS, GABLE TRIANGLES, RAFTER TAILS & CLERESTORY SKYLIGHT
      const halfSpan = (w * 0.5 + 6.5) / Math.cos(pitch);
      const roofY = hWall + Math.sin(pitch) * halfSpan * 0.5;
      [-1, 1].forEach((sg) => {
        // Main pitched roof deck
        trimBucket.addBox(sg * (w * 0.25 + 1.6), roofY, 0, halfSpan, 1.5, d + 12.0, 0, 0, -sg * pitch, 8, 8);
        // Exposed underside eaves rafter tails + 30 Real 3D Standing-Seam Roof Ribs per slope!
        for (let rz = -d * 0.48; rz <= d * 0.48 + 0.1; rz += d / 26) {
          trimBucket.addBox(sg * (w * 0.25 + 1.6), roofY + 0.9, rz, halfSpan - 1.0, 0.55, 0.75, 0, 0, -sg * pitch, 1, 1);
          steelBucket.addBox(sg * (w * 0.5 + 2.6), hWall - 0.8, rz, 6.2, 1.1, 0.85, 0, 0, -sg * pitch);
        }
      });

      // Gable pediment triangles front & rear
      const gableShape = new THREE.Shape();
      gableShape.moveTo(-w * 0.5, 0);
      gableShape.lineTo(w * 0.5, 0);
      gableShape.lineTo(0, peakH);
      gableShape.closePath();
      wallBucket.addShapeExtrude(gableShape, 2.8, 0, hWall, backZ - 1.4, 0.04);
      wallBucket.addShapeExtrude(gableShape, 2.8, 0, hWall, frontZ - 1.4, 0.04);

      // Raised Central Clerestory Skylight Monitor Ridge + Glowing Side Glazing + Exhaust Turbines & HVAC
      const ridgeTopY = hWall + peakH;
      const monW = 24.0, monH = 5.4, monLen = d * 0.74;
      steelBucket.addBox(-monW * 0.5 + 0.5, ridgeTopY + monH * 0.5, 0, 1.0, monH, monLen);
      steelBucket.addBox(monW * 0.5 - 0.5, ridgeTopY + monH * 0.5, 0, 1.0, monH, monLen);
      winBucket.addBox(-monW * 0.5 + 0.3, ridgeTopY + monH * 0.52, 0, 0.6, monH - 1.2, monLen - 3.0, 0, 0, 0, 6, 1);
      winBucket.addBox(monW * 0.5 - 0.3, ridgeTopY + monH * 0.52, 0, 0.6, monH - 1.2, monLen - 3.0, 0, 0, 0, 6, 1);
      trimBucket.addBox(0, ridgeTopY + monH + 0.8, 0, monW + 5.0, 1.3, monLen + 4.0, 0, 0, 0, 4, 2);

      // 5 Rooftop Industrial Turbine Vents along monitor ridge + 4 Rooftop HVAC Units on lower slopes
      for (let vz = -monLen * 0.4; vz <= monLen * 0.4 + 0.1; vz += monLen * 0.2) {
        steelBucket.addCyl(0, ridgeTopY + monH + 2.6, vz, 1.9, 2.3, 2.8, 10);
        steelBucket.addCyl(0, ridgeTopY + monH + 4.3, vz, 2.8, 1.9, 1.6, 10);
      }
      [-1, 1].forEach((sg) => {
        [-d * 0.26, d * 0.26].forEach((hz) => {
          const hx = sg * w * 0.24;
          const hy = hWall + peakH * 0.52 + 1.8;
          steelBucket.addBox(hx, hy, hz, 11.5, 4.4, 9.0);
          trimBucket.addBox(hx, hy + 2.3, hz, 9.0, 0.5, 6.8);
        });
      });

      // Assemble all merged architectural meshes cleanly with PBR maps + night readability lift
      const concMat = new THREE.MeshStandardMaterial({
        map: wt.masonryMap,
        bumpMap: wt.masonryBump,
        bumpScale: 0.28,
        color: 0xbac0c8,
        roughness: 0.84,
        metalness: 0.06,
      });
      const wallMat = new THREE.MeshStandardMaterial({
        map: wt.claddingMap,
        bumpMap: wt.claddingBump,
        bumpScale: 0.22,
        color: wallColor,
        roughness: 0.52,
        metalness: 0.46,
      });
      const trimMat = new THREE.MeshStandardMaterial({
        map: wt.claddingMap,
        bumpMap: wt.claddingBump,
        bumpScale: 0.18,
        color: accentColor,
        roughness: 0.42,
        metalness: 0.54,
      });
      const shutterMat = new THREE.MeshStandardMaterial({
        map: wt.shutterMap,
        bumpMap: wt.shutterBump,
        bumpScale: 0.30,
        color: 0xc2c8d0,
        roughness: 0.46,
        metalness: 0.55,
      });
      const winMat = new THREE.MeshStandardMaterial({
        map: wt.winMap,
        emissive: 0xffffff,
        emissiveMap: wt.winEmissive,
        emissiveIntensity: 0.2,
        roughness: 0.18,
        metalness: 0.72,
      });

      _emissiveMats.push({ mat: winMat, dayBase: 0.08, nightBoost: 1.05 });
      _nightLiftMats.push(
        { mat: wallMat, col: new THREE.Color(wallColor), strength: 0.19 },
        { mat: trimMat, col: new THREE.Color(trimColor || accentColor), strength: 0.20 },
        { mat: concMat, col: new THREE.Color(0xa6adb8), strength: 0.13 },
        { mat: shutterMat, col: new THREE.Color(0xc2c8d0), strength: 0.16 }
      );

      const addPart = (bucket, mat, cast) => {
        const mesh = new THREE.Mesh(bucket.toGeometry(), mat);
        mesh.castShadow = !!cast;
        mesh.receiveShadow = true;
        hg.add(mesh);
      };
      addPart(concBucket, concMat, true);
      addPart(wallBucket, wallMat, true);
      addPart(trimBucket, trimMat, true);
      addPart(steelBucket, mats.steelDark, true);
      addPart(shutterBucket, shutterMat, true);
      addPart(winBucket, winMat, false);

      // Register Structural OBB Collisions (side walls, back wall & flanking piers; center 54u aisle stays open!)
      addOBB(cx - w * 0.5 + wallT * 0.5, cz, wallT + 2.0, d, 0, false);
      addOBB(cx + w * 0.5 - wallT * 0.5, cz, wallT + 2.0, d, 0, false);
      addOBB(cx, cz + backZ, w, wallT + 2.0, 0, false);
      [-1, 1].forEach((sg) => {
        addOBB(cx + sg * (w * 0.5 - pierW * 0.5), cz + frontZ, pierW, wallT + 2.0, 0, false);
      });

      // Interior high-bay ceiling luminaires + front doorway security sconces
      const hLightMat = new THREE.MeshBasicMaterial({ color: 0xffebc2 });
      _emissiveMats.push({ mat: hLightMat, dayBase: 0.65, nightBoost: 1.0 });
      for (let lz = -d * 0.30; lz <= d * 0.30 + 1; lz += d * 0.20) {
        const lm = new THREE.Mesh(new THREE.BoxGeometry(16.0, 0.9, 4.0), hLightMat);
        lm.position.set(0, hWall - 1.8, lz);
        lm.userData = { noCast: true };
        hg.add(lm);
      }
      [-centerOpenW * 0.5 + 1.0, centerOpenW * 0.5 - 1.0].forEach((sx) => {
        const sc = new THREE.Mesh(new THREE.BoxGeometry(2.6, 1.1, 1.4), hLightMat);
        sc.position.set(sx, doorH - 2.2, frontZ + frontDir * 2.4);
        sc.userData = { noCast: true };
        hg.add(sc);
      });

      g.add(hg);
    }

    // 4 Monumental High-Poly Logistics Warehouses facing the central port terminal road & staging aprons
    buildWarehouse({
      cx: -1450,
      cz: 440,
      w: 196,
      d: 244,
      hWall: 50.0,
      wallColor: 0x3b434e,
      accentColor: 0xc2221c, // Red Logistics Warehouse 1
      trimColor: 0xd92a22,
      frontDir: -1,
    });
    buildWarehouse({
      cx: -1960,
      cz: 440,
      w: 204,
      d: 244,
      hWall: 52.0,
      wallColor: 0x454c56,
      accentColor: 0xe3a214, // Yellow Logistics Warehouse 2
      trimColor: 0xf0b21a,
      frontDir: -1,
    });
    buildWarehouse({
      cx: -1460,
      cz: -680,
      w: 196,
      d: 244,
      hWall: 50.0,
      wallColor: 0x38414d,
      accentColor: 0xc62a22, // Red South Terminal Warehouse 3
      trimColor: 0xe8a818,
      frontDir: 1,
    });
    buildWarehouse({
      cx: -2840,
      cz: -620,
      w: 214,
      d: 192,
      hWall: 48.0,
      wallColor: 0x3e4752,
      accentColor: 0xe3a214, // Yellow South Pier Warehouse 4
      trimColor: 0xc8251d,
      frontDir: 1,
    });

    // ---- 3. HIGH-DETAIL 3D ISO Shipping Containers (65u x 16.9u x 15.6u, trapezoidal ribs & door hardware) ----
    const CONT_L = 65.0;
    const CONT_H = 16.9;
    const CONT_W = 15.6;
    const cGeo = createDetailedContainerGeo(THREE, CONT_L, CONT_H, CONT_W);
    const containerDefs = [];

    function addContainerStack(x, z, rotY, tiers, colorHex) {
      const rot = rotY || 0;
      for (let t = 0; t < tiers; t++) {
        containerDefs.push({ x, y: Y_ROAD + CONT_H * 0.5 + t * (CONT_H + 0.15), z, rot, color: colorHex });
      }
      addOBB(x, z, CONT_L + 0.8, CONT_W + 0.8, rot, false);
    }

    const C_RED = 0xc9251e;
    const C_YEL = 0xebb018;
    const C_BLU = 0x1e5aa8;
    const C_GRN = 0x227848;
    const C_ORG = 0xd65b18;
    const C_SLATE = 0x4b5563;
    const palette = [C_RED, C_YEL, C_RED, C_BLU, C_YEL, C_GRN, C_ORG, C_RED, C_YEL, C_SLATE];

    // Central Terminal Container Yard (rows south & north of the main road Z = -143)
    const yardRowsZ = [-385, -345, -285, -245, -20, 20, 85, 125];
    const yardColsX = [-1360, -1490, -1620, -1760, -1890, -2030, -2160];
    let pIdx = 0;
    yardRowsZ.forEach((rz, rI) => {
      yardColsX.forEach((cx, cI) => {
        if ((rI + cI) % 6 === 0) return; // open drive-through gaps
        const tiers = 1 + ((rI * 3 + cI * 5) % 3); // 16.9u to 50.7u tall stacks!
        const col = palette[(pIdx++) % palette.length];
        addContainerStack(cx, rz, 0, tiers, col);
      });
    });

    // North Pier Giant Container Terminal (towering right beside the sea!)
    [-3020, -2940, -2850, -2760, -2670].forEach((px, i) => {
      addContainerStack(px, 235, Math.PI * 0.5, 2 + (i % 2), i % 2 === 0 ? C_RED : C_YEL);
      addContainerStack(px, 325, Math.PI * 0.5, 1 + ((i + 1) % 2), i % 2 === 0 ? C_YEL : C_BLU);
      addContainerStack(px, 475, Math.PI * 0.5, 2, i % 2 === 0 ? C_RED : C_ORG);
    });

    // Inside & Outside Hangars: Enlarged Red & Yellow Containers!
    const hangarSupplies = [
      // Inside Warehouse 1 (-1450, 440) — keep center aisle clear for drive-in access
      [-1505, 415, Math.PI * 0.5, 2, C_RED],
      [-1505, 495, Math.PI * 0.5, 1, C_YEL],
      [-1395, 415, Math.PI * 0.5, 2, C_YEL],
      // Inside Hangar 2 (-1960, 440)
      [-2015, 415, Math.PI * 0.5, 2, C_YEL],
      [-1905, 415, Math.PI * 0.5, 2, C_RED],
      [-1960, 512, 0, 1, C_YEL],
      // Inside Hangar 3 (-1460, -680)
      [-1515, -715, Math.PI * 0.5, 2, C_RED],
      [-1405, -710, Math.PI * 0.5, 2, C_YEL],
      // Inside Hangar 4 (-2840, -620)
      [-2895, -660, 0, 2, C_RED],
      [-2785, -660, 0, 1, C_YEL],
    ];
    hangarSupplies.forEach(([hx, hz, hr, ht, hc]) => addContainerStack(hx, hz, hr, ht, hc));

    const contMat = new THREE.MeshStandardMaterial({
      map: mats.containerPBR.map,
      bumpMap: mats.containerPBR.bumpMap,
      bumpScale: 0.38,
      roughnessMap: mats.containerPBR.roughnessMap,
      roughness: 0.52,
      metalness: 0.44,
      vertexColors: true,
    });
    _nightLiftMats.push({ mat: contMat, col: new THREE.Color(0xc8ced8), strength: 0.11 });
    const contInst = new THREE.InstancedMesh(cGeo, contMat, containerDefs.length);
    contInst.castShadow = true;
    contInst.receiveShadow = true;
    const colTmp = new THREE.Color();
    containerDefs.forEach((cd, i) => {
      dummy.position.set(cd.x, cd.y, cd.z);
      dummy.rotation.set(0, cd.rot, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      contInst.setMatrixAt(i, dummy.matrix);
      colTmp.setHex(cd.color).offsetHSL(0, 0, ((i % 5) - 2) * 0.018);
      contInst.setColorAt(i, colTmp);
    });
    contInst.instanceMatrix.needsUpdate = true;
    if (contInst.instanceColor) contInst.instanceColor.needsUpdate = true;
    g.add(contInst);

    // ---- 4. Oversized Industrial Storage Drums / Chemical Tanks ----
    const drumGeo = new THREE.CylinderGeometry(2.8, 2.8, 8.2, 12);
    const drumPts = [
      [-1336, 332, C_RED], [-1343, 332, C_RED], [-1339.5, 339, C_YEL],
      [-2076, 332, C_YEL], [-2083, 332, C_RED], [-2079.5, 339, C_YEL],
      [-1346, -552, C_RED], [-1353, -552, C_YEL],
      [-2718, -522, C_YEL], [-2725, -522, C_RED],
    ];
    const drumMat = new THREE.MeshStandardMaterial({ roughness: 0.36, metalness: 0.55 });
    _nightLiftMats.push({ mat: drumMat, col: new THREE.Color(0xffffff), strength: 0.16 });
    const drumInst = new THREE.InstancedMesh(drumGeo, drumMat, drumPts.length);
    drumPts.forEach(([dx, dz, dc], i) => {
      dummy.position.set(dx, Y_ROAD + 4.1, dz);
      dummy.rotation.set(0, 0, 0);
      dummy.updateMatrix();
      drumInst.setMatrixAt(i, dummy.matrix);
      colTmp.setHex(dc);
      drumInst.setColorAt(i, colTmp);
      addOBB(dx, dz, 5.8, 5.8, 0, true);
    });
    drumInst.instanceMatrix.needsUpdate = true;
    if (drumInst.instanceColor) drumInst.instanceColor.needsUpdate = true;
    g.add(drumInst);

    // ---- 4B. Real Uploaded FBX Warehouse Front Crates & Pallet Stacks (2588eb2e, 05f54430, صندوق_FBX) ----
    const Y_APRON = Y_ROAD + 0.32; // flush atop the concrete front loading apron
    const cratePlacements = [
      // Warehouse 1 (-1450, 440 -> front apron Z in [286, 315], open lane X in [-1477, -1423])
      { type: 'plywood_crate', x: -1518, y: Y_APRON, z: 304, rot: 0.08, s: 1.0, w: 14.0, d: 8.6 },
      { type: 'plywood_crate', x: -1501, y: Y_APRON, z: 306, rot: -0.06, s: 1.0, w: 14.0, d: 8.6 },
      { type: 'pallet_stack', x: -1490, y: Y_APRON, z: 294, rot: 0.15, s: 1.0, w: 9.9, d: 6.6 },
      { type: 'fragile_box', x: -1518, y: Y_APRON + 7.2, z: 304, rot: 0.25, s: 1.0, noOBB: true },
      { type: 'fragile_box', x: -1506, y: Y_APRON, z: 292, rot: -0.18, s: 1.05, w: 8.6, d: 5.4 },

      { type: 'pallet_stack', x: -1396, y: Y_APRON, z: 304, rot: -0.12, s: 1.0, w: 9.9, d: 6.6 },
      { type: 'pallet_stack', x: -1382, y: Y_APRON, z: 302, rot: 0.22, s: 1.0, w: 9.9, d: 6.6 },
      { type: 'plywood_crate', x: -1404, y: Y_APRON, z: 292, rot: 0.05, s: 1.0, w: 14.0, d: 8.6 },
      { type: 'fragile_box', x: -1382, y: Y_APRON, z: 291, rot: 0.35, s: 1.0, w: 8.2, d: 5.1 },
      { type: 'fragile_box', x: -1382, y: Y_APRON + 4.6, z: 291, rot: -0.1, s: 0.95, noOBB: true },

      // Warehouse 2 (-1960, 440 -> front apron Z in [286, 315], open lane X in [-1987, -1933])
      { type: 'plywood_crate', x: -2028, y: Y_APRON, z: 304, rot: 0.12, s: 1.0, w: 14.0, d: 8.6 },
      { type: 'pallet_stack', x: -2010, y: Y_APRON, z: 304, rot: -0.05, s: 1.0, w: 9.9, d: 6.6 },
      { type: 'fragile_box', x: -2024, y: Y_APRON, z: 292, rot: 0.28, s: 1.0, w: 8.2, d: 5.1 },
      { type: 'fragile_box', x: -2028, y: Y_APRON + 7.2, z: 304, rot: -0.22, s: 1.0, noOBB: true },

      { type: 'pallet_stack', x: -1912, y: Y_APRON, z: 304, rot: 0.08, s: 1.0, w: 9.9, d: 6.6 },
      { type: 'plywood_crate', x: -1892, y: Y_APRON, z: 303, rot: -0.14, s: 1.0, w: 14.0, d: 8.6 },
      { type: 'fragile_box', x: -1905, y: Y_APRON, z: 292, rot: -0.32, s: 1.05, w: 8.6, d: 5.4 },
      { type: 'fragile_box', x: -1892, y: Y_APRON + 7.2, z: 303, rot: 0.15, s: 0.95, noOBB: true },

      // Warehouse 3 (-1460, -680 -> front apron Z in [-554, -525], open lane X in [-1487, -1433])
      { type: 'plywood_crate', x: -1526, y: Y_APRON, z: -544, rot: -0.08, s: 1.0, w: 14.0, d: 8.6 },
      { type: 'pallet_stack', x: -1506, y: Y_APRON, z: -543, rot: 0.16, s: 1.0, w: 9.9, d: 6.6 },
      { type: 'fragile_box', x: -1518, y: Y_APRON, z: -532, rot: 0.2, s: 1.0, w: 8.2, d: 5.1 },
      { type: 'fragile_box', x: -1526, y: Y_APRON + 7.2, z: -544, rot: -0.14, s: 1.0, noOBB: true },

      { type: 'pallet_stack', x: -1410, y: Y_APRON, z: -543, rot: -0.18, s: 1.0, w: 9.9, d: 6.6 },
      { type: 'plywood_crate', x: -1390, y: Y_APRON, z: -544, rot: 0.10, s: 1.0, w: 14.0, d: 8.6 },
      { type: 'fragile_box', x: -1404, y: Y_APRON, z: -532, rot: -0.25, s: 1.0, w: 8.2, d: 5.1 },

      // Warehouse 4 (-2840, -620 -> front apron Z in [-520, -492], open lane X in [-2867, -2813])
      { type: 'plywood_crate', x: -2908, y: Y_APRON, z: -510, rot: 0.12, s: 1.0, w: 14.0, d: 8.6 },
      { type: 'pallet_stack', x: -2888, y: Y_APRON, z: -508, rot: -0.08, s: 1.0, w: 9.9, d: 6.6 },
      { type: 'fragile_box', x: -2900, y: Y_APRON, z: -498, rot: 0.24, s: 1.0, w: 8.2, d: 5.1 },

      { type: 'pallet_stack', x: -2790, y: Y_APRON, z: -510, rot: 0.14, s: 1.0, w: 9.9, d: 6.6 },
      { type: 'plywood_crate', x: -2770, y: Y_APRON, z: -508, rot: -0.10, s: 1.0, w: 14.0, d: 8.6 },
      { type: 'fragile_box', x: -2770, y: Y_APRON + 7.2, z: -508, rot: 0.3, s: 1.0, noOBB: true },
      { type: 'fragile_box', x: -2784, y: Y_APRON, z: -498, rot: -0.18, s: 1.05, w: 8.6, d: 5.4 },
    ];

    // Pre-register ground crate OBBs immediately so collisions exist from frame 0
    for (let i = 0; i < cratePlacements.length; i++) {
      const cp = cratePlacements[i];
      if (!cp.noOBB) {
        addOBB(cp.x, cp.z, cp.w + 0.5, cp.d + 0.5, cp.rot, true);
      }
    }

    // Async load /port-models/crates.json and instantiate crisp PBR FBX crate parts
    (function loadFBXCrates() {
      if (typeof fetch !== 'function') return;
      const b64ToF32 = (b64) => {
        const bin = atob(b64);
        const len = bin.length;
        const bytes = new Uint8Array(len);
        for (let i = 0; i < len; i++) bytes[i] = bin.charCodeAt(i);
        return new Float32Array(bytes.buffer);
      };
      const texLoader = new THREE.TextureLoader();
      const loadTex = (url) => {
        const t = texLoader.load(url);
        t.anisotropy = mats.maxAniso || 8;
        return t;
      };

      fetch('/port-models/crates.json')
        .then((res) => (res.ok ? res.json() : Promise.reject(new Error('HTTP ' + res.status))))
        .then((data) => {
          const byType = { plywood_crate: [], pallet_stack: [], fragile_box: [] };
          cratePlacements.forEach((cp) => {
            if (byType[cp.type]) byType[cp.type].push(cp);
          });

          const mDummy = new THREE.Object3D();
          Object.keys(byType).forEach((typeKey) => {
            const list = byType[typeKey];
            const def = data && data[typeKey];
            if (!def || !Array.isArray(def.parts) || list.length === 0) return;

            def.parts.forEach((part) => {
              const geo = new THREE.BufferGeometry();
              geo.setAttribute('position', new THREE.BufferAttribute(b64ToF32(part.pos), 3));
              geo.setAttribute('normal', new THREE.BufferAttribute(b64ToF32(part.norm), 3));
              geo.setAttribute('uv', new THREE.BufferAttribute(b64ToF32(part.uv), 2));
              geo.computeBoundingBox();
              geo.computeBoundingSphere();

              const matOpts = {
                map: part.map ? loadTex(part.map) : null,
                roughness: 0.72,
                metalness: 0.08,
              };
              if (part.normal) {
                matOpts.normalMap = loadTex(part.normal);
                matOpts.normalScale = new THREE.Vector2(0.85, 0.85);
              }
              const mat = new THREE.MeshStandardMaterial(matOpts);
              _nightLiftMats.push({ mat, col: new THREE.Color(0xd8cbb8), strength: 0.14 });

              if (typeKey === 'fragile_box') {
                if (!_fragileParts) _fragileParts = [];
                _fragileParts.push({ geo, mat });
              }

              const inst = new THREE.InstancedMesh(geo, mat, list.length);
              inst.castShadow = true;
              inst.receiveShadow = true;
              list.forEach((cp, idx) => {
                mDummy.position.set(cp.x, cp.y, cp.z);
                mDummy.rotation.set(0, cp.rot, 0);
                mDummy.scale.set(cp.s, cp.s, cp.s);
                mDummy.updateMatrix();
                inst.setMatrixAt(idx, mDummy.matrix);
              });
              inst.instanceMatrix.needsUpdate = true;
              g.add(inst);
            });
          });
          if (_fragileParts && _fragileWaiters.length) {
            for (let wi = 0; wi < _fragileWaiters.length; wi++) {
              const w = _fragileWaiters[wi];
              populateFragileGroup(w.grp, _fragileParts, w.scale);
            }
            _fragileWaiters.length = 0;
          }
        })
        .catch((err) => {
          if (typeof console !== 'undefined' && console.warn) {
            console.warn('[Port] Could not load FBX crate models:', err);
          }
        });
    })();


    // ---- 5. High-Mast Port Floodlight Towers (68u tall) & Bright Low-Quality Night Pools ----
    const mastPositions = [
      [-1150, -75],
      [-1150, -210],
      [-1450, 260],
      [-1750, 260],
      [-2050, 260],
      [-2380, 260],
      [-1450, -490],
      [-1750, -490],
      [-2050, -490],
      [-2380, -490],
      [-2480, 620],
      [-2480, -860],
      [-3080, 520],
      [-3080, 210],
      [-3080, -450],
      [-3080, -760],
    ];
    const poleGeo = new THREE.CylinderGeometry(0.95, 1.85, 68.0, 8);
    const headBarGeo = new THREE.BoxGeometry(14.5, 1.8, 3.6);
    const bulbMat = new THREE.MeshBasicMaterial({ color: 0xffe4ad });
    _emissiveMats.push({ mat: bulbMat, dayBase: 0.5, nightBoost: 1.0 });

    const poleInst = new THREE.InstancedMesh(poleGeo, mats.steelDark, mastPositions.length);
    const headInst = new THREE.InstancedMesh(headBarGeo, mats.steelDark, mastPositions.length);
    const bulbInst = new THREE.InstancedMesh(new THREE.BoxGeometry(12.8, 1.3, 4.0), bulbMat, mastPositions.length);

    // Subtle feathered ground floodlight wash directly beneath tall high-masts (zero glaring circles)
    const poolGeo = new THREE.PlaneGeometry(76, 76);
    const poolMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uNight: nightRef && nightRef.lamp ? nightRef.lamp : { value: 0 },
        uScale: _poolScaleUniform,
      },
      vertexShader: 'varying vec2 vUv;void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}',
      fragmentShader: `varying vec2 vUv;uniform float uNight,uScale;
        void main(){
          float d=length(vUv-0.5)*2.0;
          if(d>1.0)discard;
          float a=exp(-d*d*4.5)*(1.0-smoothstep(0.55,1.0,d))*0.10*min(1.0,uNight)*uScale;
          if(a<0.003)discard;
          gl_FragColor=vec4(1.0,0.84,0.58,a);
        }`,
    });

    mastPositions.forEach(([mx, mz], i) => {
      dummy.position.set(mx, Y_ROAD + 34.0, mz);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      poleInst.setMatrixAt(i, dummy.matrix);

      dummy.position.set(mx, Y_ROAD + 68.5, mz);
      dummy.updateMatrix();
      headInst.setMatrixAt(i, dummy.matrix);

      dummy.position.set(mx, Y_ROAD + 67.6, mz);
      dummy.updateMatrix();
      bulbInst.setMatrixAt(i, dummy.matrix);

      addOBB(mx, mz, 3.8, 3.8, 0, true);
      if (Array.isArray(allLampHeads)) {
        allLampHeads.push([mx, Y_ROAD + 62.0, mz]);
      }
      const pm = new THREE.Mesh(poolGeo, poolMat);
      pm.rotation.x = -Math.PI / 2;
      pm.position.set(mx, Y_ROAD + 0.05, mz);
      pm.renderOrder = 2;
      pm.userData = { noCast: true, isPortPool: true };
      g.add(pm);
      _lightPools.push(pm);
    });

    poleInst.instanceMatrix.needsUpdate = true;
    headInst.instanceMatrix.needsUpdate = true;
    bulbInst.instanceMatrix.needsUpdate = true;
    g.add(poleInst, headInst, bulbInst);

    return g;
  }

  // ---- Quality-Adaptive Ocean ("بحر يختلف حسب الأداء: Low / Medium / High / Ultra") ----
  function buildOceanTiers(THREE, skyU, nightU) {
    const seaGroup = new THREE.Group();
    seaGroup.name = 'port_ocean';

    // Deep seabed extending far below sea level
    const bedGeo = new THREE.PlaneGeometry(13200, 9600, 1, 1);
    bedGeo.rotateX(-Math.PI / 2);
    const bedMat = new THREE.MeshBasicMaterial({ color: 0x04121f });
    const bedMesh = new THREE.Mesh(bedGeo, bedMat);
    bedMesh.position.set(-2800, -18.0, -3400);
    bedMesh.userData = { noCast: true };
    seaGroup.add(bedMesh);

    const commonUniforms = {
      uTime: { value: 0 },
      uHor: skyU && skyU.uHor ? skyU.uHor : { value: new THREE.Color(0x88b4d8) },
      uZen: skyU && skyU.uZen ? skyU.uZen : { value: new THREE.Color(0x28568e) },
      uSunDir: skyU && skyU.uSunDir ? skyU.uSunDir : { value: new THREE.Vector3(0.4, 0.7, 0.3) },
      uMoonDir: skyU && skyU.uMoonDir ? skyU.uMoonDir : { value: new THREE.Vector3(-0.3, 0.5, -0.4) },
      uSunCol: skyU && skyU.uSunCol ? skyU.uSunCol : { value: new THREE.Color(0xfff1d6) },
      uMoonCol: skyU && skyU.uMoonCol ? skyU.uMoonCol : { value: new THREE.Color(0xdde8ff) },
      uCloudLit: skyU && skyU.uCloudLit ? skyU.uCloudLit : { value: new THREE.Color(0xdde5f0) },
      uSunVis: skyU && skyU.uSunVis ? skyU.uSunVis : { value: 1.0 },
      uMoonVis: skyU && skyU.uMoonVis ? skyU.uMoonVis : { value: 0.0 },
      uMoonF: skyU && skyU.uMoonF ? skyU.uMoonF : { value: 0.8 },
      uCover: skyU && skyU.uCover ? skyU.uCover : { value: 0.25 },
      uFlash: skyU && skyU.uFlash ? skyU.uFlash : { value: 0.0 },
      uNight: nightU && nightU.u ? nightU.u : { value: 0.0 },
      uFogColor: { value: new THREE.Color(0x88b4d8) },
      uFogDensity: { value: 0.0004 },
      uDetail: { value: 1.0 },
    };

    // Exact SDF distance to City + Extended Port + Twin Piers seawalls
    const coastSDFGLSL = `
      float sdBox2(vec2 p, vec2 c, vec2 h) {
        vec2 d = abs(p - c) - h;
        return length(max(d, 0.0)) + min(max(d.x, d.y), 0.0);
      }
      float coastDist(vec2 wp) {
        float dSlab = sdBox2(wp, vec2(0.0, 0.0), vec2(1031.3, 945.9));
        float dExt = sdBox2(wp, vec2(0.0, 2697.945), vec2(2350.0, 1952.055));
        float dYard = sdBox2(wp, vec2(-1790.65, -120.0), vec2(759.35, 800.0));
        float dNPier = sdBox2(wp, vec2(-2850.0, 370.0), vec2(300.0, 210.0));
        float dSPier = sdBox2(wp, vec2(-2850.0, -610.0), vec2(300.0, 210.0));
        return min(min(dSlab, dExt), min(dYard, min(dNPier, dSPier)));
      }
    `;

    // Non-overlapping ocean rectangles around expanded Port & horizon:
    //   West Ocean: X in [-9200, -1031.0], Z in [-8000, +745.6]
    //   South Ocean: X in [-1031.0, +4200.0], Z in [-8000, -946.1]
    function buildSeaPair(mat, westSegX, westSegZ, southSegX, southSegZ, useDetailedCoastPatch) {
      const grp = new THREE.Group();
      if (useDetailedCoastPatch) {
        // High-res inner harbor patch: X in [-3900, -1031.0], Z in [-1400, +745.6]
        const innerGeo = new THREE.PlaneGeometry(2869.0, 2145.6, westSegX, westSegZ);
        innerGeo.rotateX(-Math.PI / 2);
        const innerMesh = new THREE.Mesh(innerGeo, mat);
        innerMesh.position.set(-2465.5, Y_SEA, -327.2);
        innerMesh.userData = { noCast: true };
        grp.add(innerMesh);

        // Outer west horizon wing: X in [-9200, -3900], Z in [-8000, +745.6]
        const outerWGeo = new THREE.PlaneGeometry(5300.0, 8745.6, 28, 36);
        outerWGeo.rotateX(-Math.PI / 2);
        const outerW = new THREE.Mesh(outerWGeo, mat);
        outerW.position.set(-6550.0, Y_SEA, -3627.2);
        outerW.userData = { noCast: true };
        grp.add(outerW);

        // South-west ocean apron: X in [-3900, -1031.0], Z in [-8000, -1400]
        const swGeo = new THREE.PlaneGeometry(2869.0, 6600.0, 24, 24);
        swGeo.rotateX(-Math.PI / 2);
        const sw = new THREE.Mesh(swGeo, mat);
        sw.position.set(-2465.5, Y_SEA, -4700.0);
        sw.userData = { noCast: true };
        grp.add(sw);
      } else {
        const wGeo = new THREE.PlaneGeometry(8169.0, 8745.6, westSegX, westSegZ);
        wGeo.rotateX(-Math.PI / 2);
        const wMesh = new THREE.Mesh(wGeo, mat);
        wMesh.position.set(-5115.5, Y_SEA, -3627.2);
        wMesh.userData = { noCast: true };
        grp.add(wMesh);
      }

      const sGeo = new THREE.PlaneGeometry(5231.0, 7053.9, southSegX, southSegZ);
      sGeo.rotateX(-Math.PI / 2);
      const sMesh = new THREE.Mesh(sGeo, mat);
      sMesh.position.set(1584.5, Y_SEA, -4473.05);
      sMesh.userData = { noCast: true };
      grp.add(sMesh);

      grp.visible = false;
      seaGroup.add(grp);
      return grp;
    }

    // ---- TIER 0: LOW (Lightweight fast sea with clear night visibility) ----
    const lowMat = new THREE.MeshLambertMaterial({
      color: 0x1c6a94,
      emissive: 0x0a293d,
      fog: true,
    });
    const tierLow = buildSeaPair(lowMat, 8, 10, 6, 6, false);

    // ---- TIER 1: MEDIUM (Balanced waves, Fresnel sky reflection, shoreline foam) ----
    const medMat = new THREE.ShaderMaterial({
      uniforms: commonUniforms,
      vertexShader: `
        uniform float uTime;
        varying vec3 vWorldPos;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          wp.y += sin(wp.x * 0.032 + uTime * 1.15) * 0.14
                + cos(wp.z * 0.028 - uTime * 0.92) * 0.12;
          vWorldPos = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform float uTime, uSunVis, uMoonVis, uMoonF, uCover, uFlash, uFogDensity;
        uniform vec3 uHor, uZen, uSunDir, uMoonDir, uSunCol, uMoonCol, uFogColor;
        varying vec3 vWorldPos;
        ${coastSDFGLSL}
        void main() {
          vec2 xz = vWorldPos.xz;
          float t = uTime;
          float nx = cos(xz.x * 0.14 + xz.y * 0.07 + t * 1.5) * 0.075
                   + cos(xz.x * 0.34 - xz.y * 0.25 - t * 2.0) * 0.045;
          float nz = sin(xz.y * 0.12 - xz.x * 0.06 + t * 1.35) * 0.075
                   + sin(xz.y * 0.31 + xz.x * 0.21 - t * 1.8) * 0.045;
          vec3 N = normalize(vec3(-nx, 1.0, -nz));
          vec3 V = normalize(cameraPosition - vWorldPos);
          float ndv = max(dot(N, V), 0.02);
          float fresnel = 0.04 + 0.92 * pow(1.0 - ndv, 4.0);

          vec3 R = reflect(-V, N);
          vec3 skyRef = mix(uHor, uZen, pow(clamp(R.y, 0.0, 1.0), 0.65));

          float sd = coastDist(xz);
          vec3 shallowCol = vec3(0.05, 0.24, 0.28) * mix(0.25, 1.0, max(uSunVis, 0.2));
          vec3 deepCol = vec3(0.015, 0.095, 0.17) * mix(0.22, 1.0, max(uSunVis, 0.18));
          vec3 waterCol = mix(shallowCol, deepCol, smoothstep(0.0, 48.0, sd));

          vec3 col = mix(waterCol, skyRef, fresnel * (1.0 - 0.3 * uCover));

          vec3 Hs = normalize(uSunDir + V);
          float sSpec = pow(max(dot(N, Hs), 0.0), 72.0) * 1.35 * uSunVis * (1.0 - 0.65 * uCover);
          col += uSunCol * sSpec;

          vec3 Hm = normalize(uMoonDir + V);
          float mSpec = pow(max(dot(N, Hm), 0.0), 56.0) * 0.45 * uMoonVis * uMoonF * (1.0 - 0.65 * uCover);
          col += uMoonCol * mSpec;

          float foamLine = (1.0 - smoothstep(0.0, 7.5, sd)) * (0.45 + 0.55 * sin(xz.x * 0.2 + xz.y * 0.2 - t * 2.2));
          col = mix(col, mix(vec3(0.85, 0.92, 0.96), uHor, 0.25), clamp(foamLine * 0.6, 0.0, 0.75));
          col += vec3(0.55, 0.65, 0.85) * uFlash * 0.25;

          float dist = length(cameraPosition - vWorldPos);
          float fogF = max(1.0 - exp(-uFogDensity * uFogDensity * dist * dist), smoothstep(3300.0, 4250.0, dist));
          col = mix(col, uFogColor, clamp(fogF, 0.0, 1.0));
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });
    const tierMed = buildSeaPair(medMat, 78, 84, 18, 18, true);

    // ---- TIER 2 & 3: HIGH / ULTRA (Gerstner waves + FBM capillary normals + SSS + glitter + shore foam) ----
    const highMat = new THREE.ShaderMaterial({
      uniforms: commonUniforms,
      vertexShader: `
        uniform float uTime, uDetail;
        varying vec3 vWorldPos;
        varying float vCrest;
        ${coastSDFGLSL}
        vec3 gerstner(vec2 pos, vec2 dir, float steep, float wl, float spd, float t, inout float crestAcc) {
          float k = 6.2831853 / wl;
          float c = sqrt(9.81 / k) * spd;
          vec2 d = normalize(dir);
          float f = k * (dot(d, pos) - c * t);
          float a = steep / k;
          crestAcc += max(0.0, sin(f)) * steep;
          return vec3(d.x * a * cos(f), a * sin(f), d.y * a * cos(f));
        }
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          float sd = coastDist(wp.xz);
          float shoreDamp = smoothstep(-4.0, 42.0, sd);
          float distFade = 1.0 - smoothstep(1800.0, 3800.0, length(wp.xz - cameraPosition.xz));
          float ampScale = (0.30 + 0.70 * shoreDamp) * distFade;

          float crest = 0.0;
          vec3 disp = vec3(0.0);
          disp += gerstner(wp.xz, vec2(0.88, 0.46), 0.14, 78.0, 1.05, uTime, crest);
          disp += gerstner(wp.xz, vec2(0.62, -0.78), 0.12, 46.0, 1.15, uTime, crest);
          disp += gerstner(wp.xz, vec2(-0.45, 0.89), 0.09, 28.0, 1.25, uTime, crest);
          disp += gerstner(wp.xz, vec2(0.95, -0.28), 0.07, 17.5, 1.35, uTime, crest);
          if (uDetail > 0.85) {
            disp += gerstner(wp.xz, vec2(0.32, 0.94), 0.05, 11.5, 1.45, uTime, crest);
            disp += gerstner(wp.xz, vec2(-0.81, -0.58), 0.04, 7.6, 1.55, uTime, crest);
          }
          wp.xyz += disp * ampScale;
          vCrest = clamp(crest * ampScale, 0.0, 1.0);
          vWorldPos = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform float uTime, uSunVis, uMoonVis, uMoonF, uCover, uFlash, uFogDensity, uDetail, uNight;
        uniform vec3 uHor, uZen, uSunDir, uMoonDir, uSunCol, uMoonCol, uCloudLit, uFogColor;
        varying vec3 vWorldPos;
        varying float vCrest;
        ${coastSDFGLSL}

        float hash21(vec2 p) {
          p = fract(p * vec2(127.1, 311.7));
          p += dot(p, p + 34.23);
          return fract(p.x * p.y);
        }
        float vnoise(vec2 p) {
          vec2 i = floor(p), f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          float a = hash21(i), b = hash21(i + vec2(1.0, 0.0));
          float c = hash21(i + vec2(0.0, 1.0)), d = hash21(i + vec2(1.0, 1.0));
          return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
        }
        float waveHeight(vec2 p, float t) {
          float h = 0.0;
          h += sin(p.x * 0.11 + p.y * 0.06 + t * 1.45) * 0.42;
          h += cos(p.y * 0.15 - p.x * 0.08 + t * 1.72) * 0.32;
          h += (vnoise(p * 0.09 + vec2(t * 0.42, -t * 0.25)) - 0.5) * 0.55;
          h += (vnoise(p * 0.24 + vec2(-t * 0.65, t * 0.52)) - 0.5) * 0.26;
          if (uDetail > 0.85) {
            h += (vnoise(p * 0.58 + vec2(t * 0.95, t * 0.78)) - 0.5) * 0.12;
            h += (vnoise(p * 1.25 - vec2(t * 1.25, -t * 1.1)) - 0.5) * 0.055;
          }
          return h;
        }
        vec3 oceanNormal(vec2 p, float t, float camDist) {
          float eps = mix(0.35, 1.5, smoothstep(60.0, 1200.0, camDist));
          float hL = waveHeight(p - vec2(eps, 0.0), t);
          float hR = waveHeight(p + vec2(eps, 0.0), t);
          float hD = waveHeight(p - vec2(0.0, eps), t);
          float hU = waveHeight(p + vec2(0.0, eps), t);
          float strength = mix(0.55, 0.22, smoothstep(100.0, 1600.0, camDist));
          return normalize(vec3((hL - hR) * strength / eps, 1.0, (hD - hU) * strength / eps));
        }

        void main() {
          vec2 xz = vWorldPos.xz;
          vec3 toCam = cameraPosition - vWorldPos;
          float camDist = length(toCam);
          vec3 V = toCam / max(camDist, 0.001);

          vec3 N = oceanNormal(xz, uTime, camDist);
          float ndv = clamp(dot(N, V), 0.01, 1.0);
          float fresnel = 0.02 + 0.98 * pow(1.0 - ndv, 5.0);

          vec3 R = reflect(-V, N);
          float ry = max(R.y, 0.0);
          vec3 skyRef = mix(uHor * 0.96, uZen * 0.92, pow(ry, 0.55));
          float refCloud = smoothstep(0.38, 0.82, vnoise(R.xz / (ry + 0.22) * 1.3 + uTime * 0.012));
          skyRef = mix(skyRef, uCloudLit * 0.92, refCloud * uCover * 0.55 * smoothstep(0.02, 0.25, ry));

          float sd = coastDist(xz);
          float dayLift = mix(0.18, 1.0, max(uSunVis, 0.12));
          vec3 shallowTint = vec3(0.03, 0.26, 0.30) * dayLift;
          vec3 deepTint = vec3(0.008, 0.062, 0.135) * dayLift;
          vec3 bodyCol = mix(shallowTint, deepTint, smoothstep(0.0, 56.0, sd));

          float sss = pow(max(dot(V, -uSunDir + N * 0.45), 0.0), 3.0) * (0.25 + 0.75 * vCrest) * uSunVis * (1.0 - 0.5 * uCover);
          bodyCol += vec3(0.04, 0.42, 0.38) * sss * 0.75;

          vec3 col = mix(bodyCol, skyRef, clamp(fresnel, 0.0, 0.96));

          vec3 Hsun = normalize(uSunDir + V);
          float sNdh = max(dot(N, Hsun), 0.0);
          float sGlint = (pow(sNdh, 280.0) * 4.2 + pow(sNdh, 32.0) * 0.26) * uSunVis * (1.0 - 0.72 * uCover);
          col += uSunCol * sGlint;

          vec3 Hmoon = normalize(uMoonDir + V);
          float mNdh = max(dot(N, Hmoon), 0.0);
          float mGlint = (pow(mNdh, 180.0) * 1.45 + pow(mNdh, 24.0) * 0.14) * uMoonVis * uMoonF * (1.0 - 0.70 * uCover);
          col += uMoonCol * mGlint;

          float foamNoise = vnoise(xz * 0.28 + vec2(uTime * 0.45, -uTime * 0.32)) * 0.65
                          + vnoise(xz * 0.72 - vec2(uTime * 0.65, uTime * 0.48)) * 0.35;
          float shoreWave = 0.5 + 0.5 * sin(sd * 0.6 - uTime * 2.4);
          float shoreFoam = (1.0 - smoothstep(0.0, 10.5, sd)) * smoothstep(0.28, 0.78, foamNoise * 0.75 + shoreWave * 0.35);
          float crestFoam = smoothstep(0.62, 0.98, vCrest + (foamNoise - 0.5) * 0.45) * 0.48 * uDetail;
          float foamMask = clamp(shoreFoam * 0.88 + crestFoam, 0.0, 0.9);
          vec3 foamCol = mix(vec3(0.84, 0.91, 0.95), uHor * 0.85, 0.22) * mix(0.32, 1.0, max(uSunVis, 0.28));
          col = mix(col, foamCol, foamMask);

          col += skyRef * uFlash * 0.45;
          float harborGlow = (1.0 - smoothstep(0.0, 72.0, sd)) * uNight * 0.14;
          col += vec3(0.95, 0.66, 0.28) * harborGlow;

          float fogF = max(1.0 - exp(-uFogDensity * uFogDensity * camDist * camDist), smoothstep(3300.0, 4250.0, camDist));
          col = mix(col, uFogColor, clamp(fogF, 0.0, 1.0));
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });
    const tierHigh = buildSeaPair(highMat, 165, 195, 24, 24, true);

    return {
      group: seaGroup,
      uniforms: commonUniforms,
      low: tierLow,
      med: tierMed,
      high: tierHigh,
    };
  }

  // ---- Switch Ocean Quality Tier Dynamically ----
  function syncQuality(el, qKey) {
    if (!_seaTiers) return;
    let tier = typeof el === 'number' ? el : 2;
    if (qKey === 'low') tier = 0;
    else if (qKey === 'medium') tier = 1;
    else if (qKey === 'high') tier = 2;
    else if (qKey === 'ultra') tier = 3;

    _seaTiers.uniforms.uDetail.value = tier >= 3 ? 1.0 : 0.7;
    _poolScaleUniform.value = tier === 0 ? 0.95 : (tier === 1 ? 0.85 : 0.72);

    if (_curTier === tier) return;
    _curTier = tier;

    _seaTiers.low.visible = tier === 0;
    _seaTiers.med.visible = tier === 1;
    _seaTiers.high.visible = tier >= 2;
  }

  // ---- Initialize Port Zone & Ocean ----
  function init(ctx) {
    if (_initialized || !ctx || !ctx.scene || typeof THREE === 'undefined') return;
    _initialized = true;
    _sceneRef = ctx.scene;
    _envRef = ctx.ENV || null;
    _skyRef = ctx.SKY_U || null;
    _nightRef = ctx.NIGHT || null;

    const maxAniso = ctx.MAX_ANISO || 8;
    const loader = new THREE.TextureLoader();

    // Find City's exact 031fe3 road texture from DATA
    let cityRoadDataUrl = null;
    if (ctx.DATA && Array.isArray(ctx.DATA.meshes)) {
      const rm = ctx.DATA.meshes.find((m) => m.name === '031fe3');
      if (rm && rm.tex) cityRoadDataUrl = rm.tex;
    }

    const wLOD = ctx.WORLD_LOD || (typeof window !== 'undefined' ? window.WORLD_LOD : null);
    const parentRoadPack = ctx.unifiedRoadPack || (typeof window !== 'undefined' ? window._unifiedRoadPack : null);

    // 1. Exact City cross-street road texture (unified realistic asphalt + matching 031fe3 markings)
    let _crossPack = null;
    let cityCrossTex = null;
    if (wLOD && parentRoadPack) {
      _crossPack = wLOD.clonePackWithUV(THREE, parentRoadPack, 0.9, 0.286, 0.009, 0.101, maxAniso);
      cityCrossTex = _crossPack.hq.map;
    } else if (cityRoadDataUrl) {
      cityCrossTex = loader.load(cityRoadDataUrl);
      cityCrossTex.wrapS = cityCrossTex.wrapT = THREE.RepeatWrapping;
      cityCrossTex.offset.set(0.9, 0.286);
      cityCrossTex.repeat.set(0.009, 0.101);
      cityCrossTex.anisotropy = maxAniso;
    }
    const cityCrossRoad = new THREE.MeshStandardMaterial(_crossPack ? {
      map: cityCrossTex,
      normalMap: _crossPack.hq.normalMap,
      roughnessMap: _crossPack.hq.roughnessMap,
      normalScale: new THREE.Vector2(0.24, 0.24),
      color: 0xffffff,
      roughness: 0.90,
      metalness: 0.0,
      envMapIntensity: 0.38,
    } : {
      map: cityCrossTex,
      color: cityCrossTex ? 0xffffff : 0x4c4f52,
      roughness: 0.90,
      metalness: 0.0,
      envMapIntensity: 0.38,
    });

    // 2. Port terminal asphalt unified with all world roads (properly tiled at 64x64 for 1518x1600 yard)
    const _baseAsphPack = wLOD ? wLOD.getUnifiedAsphaltPack(THREE, maxAniso) : null;
    const _portAsphPack = (wLOD && _baseAsphPack) ? wLOD.clonePackWithUV(THREE, _baseAsphPack, 0, 0, 64, 64, maxAniso) : null;
    const portAsphaltTex = _portAsphPack ? _portAsphPack.hq.map : createCityAsphaltTileTex(THREE, cityRoadDataUrl, maxAniso);
    const portAsphalt = new THREE.MeshStandardMaterial(_portAsphPack ? {
      map: portAsphaltTex,
      normalMap: _portAsphPack.hq.normalMap,
      roughnessMap: _portAsphPack.hq.roughnessMap,
      normalScale: new THREE.Vector2(0.24, 0.24),
      color: 0xffffff,
      roughness: 0.90,
      metalness: 0.0,
      envMapIntensity: 0.38,
    } : {
      map: portAsphaltTex,
      color: 0xffffff,
      roughness: 0.90,
      metalness: 0.0,
      envMapIntensity: 0.38,
    });

    if (wLOD && _crossPack) {
      wLOD.registerMaterialLOD('port_cross_road', cityCrossRoad, {
        hq: _crossPack.hq, lq: _crossPack.lq, center: { x: -935, y: 0, z: -141 }, radius: 180, hqDist: 560, closeRadius: 180, maxDist: 4500, hqAniso: maxAniso,
      });
    }
    if (wLOD && _portAsphPack) {
      wLOD.registerMaterialLOD('port_terminal_asphalt', portAsphalt, {
        hq: _portAsphPack.hq, lq: _portAsphPack.lq, center: { x: -1790, y: 0, z: -120 }, radius: 1120, hqDist: 750, closeRadius: 240, maxDist: 5200, hqAniso: maxAniso,
      });
    }

    if (typeof ctx.applyRoadDetail === 'function') {
      ctx.applyRoadDetail(cityCrossRoad);
      ctx.applyRoadDetail(portAsphalt);
    }
    if (_envRef && Array.isArray(_envRef.roadMats)) {
      _envRef.roadMats.push(cityCrossRoad, portAsphalt);
    }
    if (_envRef && Array.isArray(_envRef.cityEnvMats)) {
      _envRef.cityEnvMats.push([cityCrossRoad, 0.38, 1], [portAsphalt, 0.38, 1]);
    }
    _nightLiftMats.push(
      { mat: cityCrossRoad, col: new THREE.Color(0x8d97a6), strength: 0.025 },
      { mat: portAsphalt, col: new THREE.Color(0x8d97a6), strength: 0.025 }
    );

    const concreteTex = createConcreteTex(THREE, maxAniso, 12, 12);
    const wallConcreteTex = createConcreteTex(THREE, maxAniso, 28, 3);
    const containerPBR = createContainerPBR(THREE, maxAniso);
    const whTex = createWarehouseTextures(THREE, maxAniso);
    const hangarTex = createCorrugatedTex(THREE, maxAniso, 16, false);
    const hazardTex = createHazardTex(THREE, maxAniso);
    const portSignTex = createSignTex(THREE, maxAniso, 'الميناء', 'PORT TERMINAL');

    const mats = {
      cityCrossRoad,
      portAsphalt,
      maxAniso,
      concrete: new THREE.MeshStandardMaterial({
        map: concreteTex,
        color: 0xb6bbc2,
        roughness: 0.85,
        metalness: 0.05,
      }),
      concreteDark: new THREE.MeshStandardMaterial({
        map: concreteTex,
        color: 0x6e747c,
        roughness: 0.82,
        metalness: 0.08,
      }),
      seawall: new THREE.MeshStandardMaterial({
        map: wallConcreteTex,
        color: 0x767c84,
        roughness: 0.88,
        metalness: 0.06,
      }),
      tunnelWall: new THREE.MeshStandardMaterial({
        map: wallConcreteTex,
        color: 0x787e86,
        roughness: 0.78,
        metalness: 0.08,
      }),
      tunnelRoof: new THREE.MeshStandardMaterial({
        map: concreteTex,
        color: 0x565b62,
        roughness: 0.85,
        metalness: 0.08,
      }),
      steelDark: new THREE.MeshStandardMaterial({
        color: 0x2a2f37,
        roughness: 0.45,
        metalness: 0.72,
      }),
      yellowLine: new THREE.MeshLambertMaterial({ color: 0xe8b41a }),
      hazard: new THREE.MeshLambertMaterial({ map: hazardTex }),
      portSign: new THREE.MeshStandardMaterial({
        map: portSignTex,
        emissive: 0x103559,
        emissiveIntensity: 0.45,
        roughness: 0.4,
      }),
      containerPBR,
      whTex,
      hangarTex,
      concreteTex,
    };

    const root = new THREE.Group();
    root.name = 'delta_port_zone_root';

    const tunnelGroup = buildTunnel(THREE, mats);
    const portGroup = buildPort(THREE, mats, ctx.allLampHeads || null, _nightRef);
    _seaTiers = buildOceanTiers(THREE, _skyRef, _nightRef);
    _seaGroup = _seaTiers.group;

    root.add(tunnelGroup);
    root.add(portGroup);
    root.add(_seaGroup);
    _sceneRef.add(root);
    _portGroup = root;
    _portHarborGroup = portGroup;

    if (typeof ctx.effEnv === 'function') {
      syncQuality(ctx.effEnv(), ctx.curQ);
    } else {
      syncQuality(2, 'high');
    }
  }

  // ---- Per-frame update ----
  function step(dt, state) {
    if (!_initialized || !_seaTiers) return;
    _seaTime += dt;
    const u = _seaTiers.uniforms;
    u.uTime.value = _seaTime;

    if (state) {
      if (typeof state.effEnv === 'number') {
        syncQuality(state.effEnv, state.curQ);
      }
      if (state.fog) {
        u.uFogColor.value.copy(state.fog.color);
        u.uFogDensity.value = state.fog.density;
      }
      if (_curTier === 0 && _seaTiers.low.children.length > 0) {
        const lowMat = _seaTiers.low.children[0].material;
        const nightV = _nightRef && _nightRef.u ? _nightRef.u.value : 0.0;
        if (lowMat && lowMat.color) {
          lowMat.color.setRGB(
            0.11 - 0.05 * nightV,
            0.40 - 0.18 * nightV,
            0.58 - 0.24 * nightV
          );
          if (lowMat.emissive) {
            lowMat.emissive.setRGB(0.03 * nightV + 0.02, 0.11 * nightV + 0.05, 0.18 * nightV + 0.08);
          }
        }
      }
      if (_portHarborGroup && state.camera && typeof window !== 'undefined' && window.WORLD_LOD && window.WORLD_LOD.shouldShowPort) {
        const cam = state.camera;
        if (!window._pzFwd && cam.position.clone) window._pzFwd = cam.position.clone();
        if (window._pzFwd && cam.getWorldDirection) cam.getWorldDirection(window._pzFwd);
        const showP = window.WORLD_LOD.shouldShowPort(
          { x: cam.position.x, y: cam.position.y, z: cam.position.z },
          { x: window._pzFwd ? window._pzFwd.x : -1, z: window._pzFwd ? window._pzFwd.z : 0 },
          _curTier === 0
        );
        if (_portHarborGroup.visible !== showP) _portHarborGroup.visible = showP;
      }
    }

    const lampV = _nightRef && _nightRef.lamp ? _nightRef.lamp.value : 0.0;
    const lampVis = lampV > 0.01;
    for (let i = 0; i < _lightPools.length; i++) {
      _lightPools[i].visible = lampVis;
    }
    for (let i = 0; i < _emissiveMats.length; i++) {
      const e = _emissiveMats[i];
      if (e.mat.emissiveIntensity !== undefined) {
        e.mat.emissiveIntensity = e.dayBase + e.nightBoost * lampV;
      }
    }
    // On Low quality at night (where PointLights are disabled), add subtle ambient bounce so containers/hangars/road are clearly visible
    const lowNightLift = _curTier === 0 ? lampV : 0.0;
    for (let i = 0; i < _nightLiftMats.length; i++) {
      const nl = _nightLiftMats[i];
      if (nl.mat.emissive) {
        if (lowNightLift > 0.01) {
          nl.mat.emissive.copy(nl.col);
          nl.mat.emissiveIntensity = nl.strength * lowNightLift;
        } else {
          nl.mat.emissiveIntensity = 0.0;
        }
      }
    }
  }

  global.DELTA_PORT_ZONE = {
    PORT_JOB_ZONE,
    WAREHOUSE_SPAWNS,
    createFragileCrateMesh,
    blocksBorder,
    transformMountain,
    init,
    wrapSolid,
    syncQuality,
    step,
  };
})(window);
