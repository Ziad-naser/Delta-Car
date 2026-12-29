/* ============================================================================
 * Delta Drive — Unified Realistic World Materials, Sculpted Streetlights & LOD
 *
 * 1. Dark weathered charcoal asphalt PBR textures (#2c2f34) shared across ALL
 *    world roads (DOWNTOWN_CITY, RESIDENTIAL_ZONE, PORT_ZONE), with razor-sharp
 *    1024px anti-aliased traffic markings & crosswalks (zero blurry JPEG smear).
 * 2. Realistic weathered architectural concrete sidewalks & natural poured-concrete
 *    curbs for DOWNTOWN_CITY (5ff51e) — removes cartoon B/W zebra barcode curbs,
 *    provides a fast seamless 512px interlocking paver tile for world-space sampling.
 * 3. Smooth, sculpted modern Cobra-head LED streetlights built with LatheGeometry
 *    and smooth tapered CatmullRom curves (zero stacked boxes!), with lean HQ/LQ
 *    geometry switching and satin anodized gunmetal-aluminum shading.
 * 4. Quality-aware, zero-stall View-Aware Material LOD:
 *    - Pre-initialized HQ and LQ textures (zero shader recompile, zero anisotropy
 *      mutation stalls on swap).
 *    - Honors curQ === 'low' by locking LQ textures & LQ lamp geometry globally
 *      for rock-solid 30–60 FPS on low-end devices.
 * ============================================================================ */
(function (root) {
  'use strict';

  // ---- Pure Testable LOD & Lighting Math Helpers ----

  function classifyVisibility(camPos, camFwdXZ, center, radius, opts) {
    var o = opts || {};
    var hqDist = typeof o.hqDist === 'number' ? o.hqDist : 320;
    var maxDist = typeof o.maxDist === 'number' ? o.maxDist : 1600;
    var prewarmCos = typeof o.prewarmCos === 'number' ? o.prewarmCos : 0.25;
    var prevState = o.prevState || 'lq';
    var hystDist = prevState === 'hq' ? 45 : 0;
    var hystCos = prevState === 'hq' ? -0.10 : 0;

    var dx = center.x - camPos.x;
    var dz = center.z - camPos.z;
    var dy = (center.y || 0) - (camPos.y || 0);
    var dist = Math.hypot(dx, dz, dy);
    var effDist = Math.max(0, dist - (radius || 0));

    if (effDist > maxDist) return 'culled';

    var closeRadius = typeof o.closeRadius === 'number' ? o.closeRadius : 95;
    if (effDist <= closeRadius) return 'hq';

    var horizDist = Math.hypot(dx, dz);
    var inCone = true;
    if (horizDist > (radius || 0) + 1e-4) {
      var fl = Math.hypot(camFwdXZ.x, camFwdXZ.z) || 1;
      var nx = camFwdXZ.x / fl;
      var nz = camFwdXZ.z / fl;
      var dot = (dx * nx + dz * nz) / horizDist;
      var angPad = Math.min(0.65, (radius || 0) / horizDist);
      inCone = dot + angPad >= prewarmCos + hystCos;
    }

    if (!inCone) return 'lq';
    return effDist <= hqDist + hystDist ? 'hq' : 'lq';
  }

  function computeLampLightBudget(dist, dotFwd, baseIntensity, maxDist) {
    if (baseIntensity <= 0 || dist > maxDist) return 0;
    var frustumFactor = dotFwd >= 0.15 ? 1.0 : dotFwd >= -0.20 ? 0.35 : 0.0;
    if (dist < 45) frustumFactor = Math.max(frustumFactor, 0.75);
    var fadeStart = maxDist * 0.65;
    var distFactor = dist <= fadeStart ? 1.0 : Math.max(0, (maxDist - dist) / (maxDist - fadeStart));
    return baseIntensity * frustumFactor * distFactor;
  }

  function computeLampYawTowardRoad(poleX, poleZ, bulbX, bulbZ) {
    return Math.atan2(bulbX - poleX, bulbZ - poleZ);
  }

  function pairDowntownPolesWithLamps(obstArray, lampsArray) {
    var poles = [];
    if (!Array.isArray(obstArray) || !Array.isArray(lampsArray)) return poles;
    var used = new Array(lampsArray.length).fill(false);
    for (var i = 0; i < obstArray.length; i += 3) {
      var ox = obstArray[i];
      var oz = obstArray[i + 1];
      var rr = obstArray[i + 2];
      if (rr > 0.7) continue;
      var bestIdx = -1;
      var bestD = 1e9;
      for (var j = 0; j < lampsArray.length; j++) {
        if (used[j]) continue;
        var l = lampsArray[j];
        var d = Math.hypot(l[0] - ox, l[2] - oz);
        if (d < bestD) {
          bestD = d;
          bestIdx = j;
        }
      }
      if (bestIdx >= 0 && bestD < 16) {
        used[bestIdx] = true;
        var b = lampsArray[bestIdx];
        poles.push({
          x: ox,
          z: oz,
          bulbX: b[0],
          bulbY: b[1],
          bulbZ: b[2],
          rotY: computeLampYawTowardRoad(ox, oz, b[0], b[2]),
          reach: Math.hypot(b[0] - ox, b[2] - oz),
        });
      }
    }
    return poles;
  }

  function shouldShowPort(camPos, camFwdXZ, isLow) {
    var st = classifyVisibility(
      camPos,
      camFwdXZ,
      { x: -1790, y: 20, z: -120 },
      1150,
      {
        hqDist: isLow ? 1200 : 2400,
        maxDist: isLow ? 2200 : 3600,
        closeRadius: isLow ? 280 : 340,
        prewarmCos: -0.45,
      }
    );
    return st !== 'culled';
  }

  // ---- Deterministic Fast PRNG & Canvas Helpers ----

  function makeRng(seed) {
    var s = seed >>> 0 || 1234567;
    return function () {
      s = (s * 1664525 + 1013904223) >>> 0;
      return s / 4294967296;
    };
  }

  function makeCanvas(w, h) {
    var c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    return c;
  }

  function heightToNormalCanvas(hCanvas, strength) {
    var w = hCanvas.width;
    var h = hCanvas.height;
    var src = hCanvas.getContext('2d').getImageData(0, 0, w, h).data;
    var outC = makeCanvas(w, h);
    var outCtx = outC.getContext('2d');
    var dst = outCtx.createImageData(w, h);
    var dd = dst.data;
    var str = strength || 1.6;

    for (var y = 0; y < h; y++) {
      var ym = (y - 1 + h) % h;
      var yp = (y + 1) % h;
      for (var x = 0; x < w; x++) {
        var xm = (x - 1 + w) % w;
        var xp = (x + 1) % w;
        var hl = src[(y * w + xm) * 4] / 255;
        var hr = src[(y * w + xp) * 4] / 255;
        var hu = src[(ym * w + x) * 4] / 255;
        var hd = src[(yp * w + x) * 4] / 255;
        var dx = (hl - hr) * str;
        var dy = (hu - hd) * str;
        var dz = 1.0;
        var inv = 1.0 / Math.hypot(dx, dy, dz);
        var idx = (y * w + x) * 4;
        dd[idx] = Math.round((dx * inv * 0.5 + 0.5) * 255);
        dd[idx + 1] = Math.round((dy * inv * 0.5 + 0.5) * 255);
        dd[idx + 2] = Math.round((dz * inv * 0.5 + 0.5) * 255);
        dd[idx + 3] = 255;
      }
    }
    outCtx.putImageData(dst, 0, 0);
    return outC;
  }

  function makeFlatNormalCanvas(THREE, size) {
    var c = makeCanvas(size, size);
    var ctx = c.getContext('2d');
    ctx.fillStyle = '#8080ff';
    ctx.fillRect(0, 0, size, size);
    var t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = 1;
    t.needsUpdate = true;
    return t;
  }

  function makeDownscaledCanvas(srcCanvas, w, h) {
    var c = makeCanvas(w, h);
    var ctx = c.getContext('2d');
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(srcCanvas, 0, 0, w, h);
    return c;
  }

  // ---- 1. Photorealistic Dark Weathered Charcoal Asphalt Pack ----
  var _asphaltPack = null;

  function buildUnifiedAsphaltCanvases(size) {
    var albC = makeCanvas(size, size);
    var hgtC = makeCanvas(size, size);
    var rghC = makeCanvas(size, size);
    var actx = albC.getContext('2d');
    var hctx = hgtC.getContext('2d');
    var rctx = rghC.getContext('2d');

    var aImg = actx.createImageData(size, size);
    var hImg = hctx.createImageData(size, size);
    var rImg = rghC.getContext('2d').createImageData(size, size);
    var ad = aImg.data;
    var hd = hImg.data;
    var rd = rImg.data;

    function hash2(ix, iy) {
      var n = (ix * 374761393 + iy * 668265263) ^ 0x5bf03635;
      n = Math.imul(n ^ (n >>> 13), 1274126177);
      return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
    }

    function tileNoise(u, v, period) {
      var x = u * period;
      var y = v * period;
      var ix = Math.floor(x);
      var iy = Math.floor(y);
      var fx = x - ix;
      var fy = y - iy;
      fx = fx * fx * (3 - 2 * fx);
      fy = fy * fy * (3 - 2 * fy);
      var x0 = ((ix % period) + period) % period;
      var y0 = ((iy % period) + period) % period;
      var x1 = (x0 + 1) % period;
      var y1 = (y0 + 1) % period;
      var a = hash2(x0, y0);
      var b = hash2(x1, y0);
      var c = hash2(x0, y1);
      var d = hash2(x1, y1);
      return (a * (1 - fx) + b * fx) * (1 - fy) + (c * (1 - fx) + d * fx) * fy;
    }

    // Seamless photorealistic compacted slate-charcoal mineral asphalt (zero cartoon blobs or vertical stripes!)
    for (var py = 0; py < size; py++) {
      var v = py / size;
      for (var px = 0; px < size; px++) {
        var u = px / size;
        var idx = (py * size + px) * 4;
        // Gentle wrapped macro compaction variation (+-1.5 RGB) — uniform realism with zero blotches
        var macro = tileNoise(u, v, 5) * 0.60 + tileNoise(u, v, 13) * 0.40;
        // Crisp mineral aggregate grain
        var grain = hash2(px, py);
        var fine = hash2(px >> 1, py >> 1);
        var chip = (grain > 0.90) ? (12 + (grain - 0.90) * 120) : (grain < 0.14 ? -6 : (grain - 0.5) * 11);
        var base = 44 + (macro - 0.5) * 3.0 + (fine - 0.5) * 5 + chip;
        var cr = Math.max(24, Math.min(82, Math.round(base + (grain - 0.5) * 2)));
        var cg = Math.max(25, Math.min(84, Math.round(base + 1)));
        var cb = Math.max(27, Math.min(88, Math.round(base + 3)));
        ad[idx] = cr;
        ad[idx + 1] = cg;
        ad[idx + 2] = cb;
        ad[idx + 3] = 255;

        var hv = Math.max(48, Math.min(212, Math.round(128 + (grain - 0.5) * 52 + (fine - 0.5) * 20)));
        hd[idx] = hv;
        hd[idx + 1] = hv;
        hd[idx + 2] = hv;
        hd[idx + 3] = 255;

        var rv = Math.max(206, Math.min(246, Math.round(226 + (macro - 0.5) * 10 + (0.5 - grain) * 18)));
        rd[idx] = rv;
        rd[idx + 1] = rv;
        rd[idx + 2] = rv;
        rd[idx + 3] = 255;
      }
    }

    actx.putImageData(aImg, 0, 0);
    hctx.putImageData(hImg, 0, 0);
    rctx.putImageData(rImg, 0, 0);

    return { albC: albC, nrmC: heightToNormalCanvas(hgtC, 0.95), rghC: rghC };
  }

  function getUnifiedAsphaltPack(THREE, maxAniso) {
    if (_asphaltPack) return _asphaltPack;
    var canvases = buildUnifiedAsphaltCanvases(512);
    var lqRghC = makeDownscaledCanvas(canvases.rghC, 64, 64);

    function wrap(canvas, aniso) {
      var t = new THREE.CanvasTexture(canvas);
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.anisotropy = aniso;
      t.needsUpdate = true;
      return t;
    }

    // Keep Low diffuse map razor-sharp (zero 64px smear!) while trimming normal/roughness overhead
    var hqMap = wrap(canvases.albC, maxAniso || 8);
    var lqMap = wrap(canvases.albC, Math.min(4, maxAniso || 4));

    _asphaltPack = {
      albCanvas: canvases.albC,
      nrmCanvas: canvases.nrmC,
      rghCanvas: canvases.rghC,
      hq: {
        map: hqMap,
        normalMap: wrap(canvases.nrmC, Math.max(2, Math.floor((maxAniso || 8) / 2))),
        roughnessMap: wrap(canvases.rghC, 2),
      },
      lq: {
        map: lqMap,
        normalMap: makeFlatNormalCanvas(THREE, 8),
        roughnessMap: wrap(lqRghC, 1),
      },
    };
    return _asphaltPack;
  }

  // Composites razor-sharp weathered white markings onto deep realistic charcoal asphalt (1024px)
  function upgradeRoadAtlasToUnifiedAsphalt(THREE, origRoadDataUrl, maxAniso) {
    var pack = getUnifiedAsphaltPack(THREE, maxAniso);
    var SIZE = 1024;
    var outC = makeCanvas(SIZE, SIZE);
    var ctx = outC.getContext('2d');
    var tilePat = ctx.createPattern(pack.albCanvas, 'repeat');
    ctx.fillStyle = tilePat || '#2a2d32';
    ctx.fillRect(0, 0, SIZE, SIZE);

    var hqMap = new THREE.CanvasTexture(outC);
    hqMap.wrapS = hqMap.wrapT = THREE.RepeatWrapping;
    hqMap.anisotropy = maxAniso || 8;

    // Keep crisp 512px road markings on Low with anisotropy >= 4 so lane stripes never smear!
    var lqC = makeDownscaledCanvas(outC, 512, 512);
    var lqMap = new THREE.CanvasTexture(lqC);
    lqMap.wrapS = lqMap.wrapT = THREE.RepeatWrapping;
    lqMap.anisotropy = Math.min(4, maxAniso || 4);

    var result = {
      _clones: [],
      hq: { map: hqMap, normalMap: pack.hq.normalMap, roughnessMap: pack.hq.roughnessMap },
      lq: { map: lqMap, normalMap: pack.lq.normalMap, roughnessMap: pack.lq.roughnessMap },
      hqCanvas: outC,
      lqCanvas: lqC,
      asphaltPack: pack,
    };

    if (origRoadDataUrl && typeof Image !== 'undefined') {
      var img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = function () {
        var tmp = makeCanvas(SIZE, SIZE);
        var tctx = tmp.getContext('2d');
        tctx.imageSmoothingEnabled = true;
        tctx.imageSmoothingQuality = 'high';
        tctx.drawImage(img, 0, 0, SIZE, SIZE);
        var sd = tctx.getImageData(0, 0, SIZE, SIZE).data;

        ctx.fillStyle = tilePat || '#2a2d32';
        ctx.fillRect(0, 0, SIZE, SIZE);
        var bd = ctx.getImageData(0, 0, SIZE, SIZE);
        var b = bd.data;

        var rn = makeRng(4419);
        for (var i = 0; i < sd.length; i += 4) {
          var lum = sd[i] * 0.3 + sd[i + 1] * 0.59 + sd[i + 2] * 0.11;
          if (lum > 128) {
            var k = Math.max(0, Math.min(1, (lum - 142) / 22));
            k = k * k * (3 - 2 * k);
            var wear = 0.88 + rn() * 0.10;
            var pr = 204 * wear;
            var pg = 207 * wear;
            var pb = 210 * wear;
            b[i] = Math.round(b[i] * (1 - k) + pr * k);
            b[i + 1] = Math.round(b[i + 1] * (1 - k) + pg * k);
            b[i + 2] = Math.round(b[i + 2] * (1 - k) + pb * k);
          } else if (lum < 14) {
            b[i] = Math.round(b[i] * 0.90);
            b[i + 1] = Math.round(b[i + 1] * 0.90);
            b[i + 2] = Math.round(b[i + 2] * 0.90);
          }
        }
        ctx.putImageData(bd, 0, 0);
        hqMap.needsUpdate = true;

        var lqCtx = lqC.getContext('2d');
        lqCtx.imageSmoothingEnabled = true;
        lqCtx.imageSmoothingQuality = 'high';
        lqCtx.drawImage(outC, 0, 0, 512, 512);
        lqMap.needsUpdate = true;
        for (var ci = 0; ci < result._clones.length; ci++) result._clones[ci]();
      };
      img.src = origRoadDataUrl;
    }

    return result;
  }

  function clonePackWithUV(THREE, pack, offX, offY, repX, repY, maxAniso) {
    if (!pack || !pack.hq || !pack.lq) return pack;
    function cloneTex(src, aniso) {
      if (!src) return null;
      var t = new THREE.CanvasTexture(src.image);
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      if (typeof offX === 'number' && typeof offY === 'number') t.offset.set(offX, offY);
      if (typeof repX === 'number' && typeof repY === 'number') t.repeat.set(repX, repY);
      t.anisotropy = aniso;
      t.needsUpdate = true;
      return t;
    }
    var hqMap = cloneTex(pack.hq.map, maxAniso || 8);
    var lqMap = cloneTex(pack.lq.map, Math.min(4, maxAniso || 4));
    var syncFn = function () {
      if (hqMap) hqMap.needsUpdate = true;
      if (lqMap) lqMap.needsUpdate = true;
    };
    if (Array.isArray(pack._clones)) pack._clones.push(syncFn);
    return {
      hq: { map: hqMap, normalMap: pack.hq.normalMap, roughnessMap: pack.hq.roughnessMap },
      lq: { map: lqMap, normalMap: pack.lq.normalMap, roughnessMap: pack.lq.roughnessMap },
      _syncFromParent: syncFn,
    };
  }

  // Blends FBX_ROADS road/inter textures seamlessly with unified realistic asphalt
  function createCustomMapLODPack(THREE, origDataUrl, asphaltPack, maxAniso) {
    var SIZE = 512;
    var hqC = makeCanvas(SIZE, SIZE);
    var hqCtx = hqC.getContext('2d');
    hqCtx.fillStyle = '#2a2d32';
    hqCtx.fillRect(0, 0, SIZE, SIZE);

    var hqMap = new THREE.CanvasTexture(hqC);
    hqMap.wrapS = hqMap.wrapT = THREE.RepeatWrapping;
    hqMap.anisotropy = maxAniso || 8;

    var lqMap = new THREE.CanvasTexture(hqC);
    lqMap.wrapS = lqMap.wrapT = THREE.RepeatWrapping;
    lqMap.anisotropy = Math.min(4, maxAniso || 4);

    if (origDataUrl && typeof Image !== 'undefined') {
      var img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = function () {
        hqCtx.drawImage(img, 0, 0, SIZE, SIZE);
        var sd = hqCtx.getImageData(0, 0, SIZE, SIZE);
        var d = sd.data;
        var baseC = asphaltPack && asphaltPack.albCanvas ? asphaltPack.albCanvas : null;
        var bd = null;
        if (baseC) {
          var tmp = makeCanvas(SIZE, SIZE);
          var tctx = tmp.getContext('2d');
          tctx.drawImage(baseC, 0, 0, SIZE, SIZE);
          bd = tctx.getImageData(0, 0, SIZE, SIZE).data;
        }
        for (var i = 0; i < d.length; i += 4) {
          var r = d[i], g = d[i + 1], b = d[i + 2];
          var lum = r * 0.3 + g * 0.59 + b * 0.11;
          var sat = Math.max(r, g, b) - Math.min(r, g, b);
          if (lum > 35 && lum < 128 && sat < 26 && bd) {
            d[i] = bd[i];
            d[i + 1] = bd[i + 1];
            d[i + 2] = bd[i + 2];
          }
        }
        hqCtx.putImageData(sd, 0, 0);
        hqMap.needsUpdate = true;
        lqMap.needsUpdate = true;
      };
      img.src = origDataUrl;
    }

    return {
      hq: { map: hqMap, normalMap: asphaltPack.hq.normalMap, roughnessMap: asphaltPack.hq.roughnessMap },
      lq: { map: lqMap, normalMap: asphaltPack.lq.normalMap, roughnessMap: asphaltPack.lq.roughnessMap },
    };
  }

  // ---- 2. Realistic Architectural Concrete Sidewalks & Natural Stone Curbs ----
  var _swTileTex = null;
  function getSidewalkPaverTileTex(THREE, maxAniso) {
    if (_swTileTex) return _swTileTex;
    var SIZE = 512;
    var c = makeCanvas(SIZE, SIZE);
    var ctx = c.getContext('2d');

    // Fine realistic warm-grey brushed architectural precast concrete slabs (subtle expansion seams, zero blocky grid)
    ctx.fillStyle = '#9aa0a6';
    ctx.fillRect(0, 0, SIZE, SIZE);

    var rn = makeRng(88317);
    var cols = 4;
    var rows = 4;
    var tw = SIZE / cols;
    var th = SIZE / rows;

    for (var r = 0; r < rows; r++) {
      var offX = (r % 2 === 1) ? tw * 0.5 : 0;
      for (var col = -1; col <= cols; col++) {
        var x = col * tw + offX + 1;
        var y = r * th + 1;
        var w = tw - 2;
        var h = th - 2;

        var base = 158 + Math.floor((rn() - 0.5) * 10);
        var warm = Math.floor((rn() - 0.5) * 5);
        ctx.fillStyle = 'rgb(' + (base + warm) + ',' + (base + Math.round(warm * 0.4)) + ',' + (base - Math.round(warm * 0.3) + 2) + ')';
        ctx.fillRect(x, y, w, h);

        // Subtle sunlit chamfer top-left & crisp thin expansion joint shadow
        ctx.fillStyle = 'rgba(255,255,255,0.12)';
        ctx.fillRect(x, y, w, 1.2);
        ctx.fillRect(x, y, 1.2, h);
        ctx.fillStyle = 'rgba(58,62,68,0.28)';
        ctx.fillRect(x - 1, y + h, w + 2, 1.5);
        ctx.fillRect(x + w, y - 1, 1.5, h + 2);
      }
    }

    // Fine quartz-stone brushed aggregate speckling
    for (var i = 0; i < 22000; i++) {
      var sx = rn() * SIZE;
      var sy = rn() * SIZE;
      var light = rn() > 0.48;
      ctx.fillStyle = light ? 'rgba(225,229,234,0.10)' : 'rgba(68,72,78,0.10)';
      ctx.fillRect(sx, sy, 1.2, 1.2);
    }

    _swTileTex = new THREE.CanvasTexture(c);
    _swTileTex.wrapS = _swTileTex.wrapT = THREE.RepeatWrapping;
    _swTileTex.anisotropy = Math.min(8, maxAniso || 4);
    _swTileTex.needsUpdate = true;
    return _swTileTex;
  }

  function buildNaturalConcreteCanvases(size) {
    var albC = makeCanvas(size, size);
    var hgtC = makeCanvas(size, size);
    var rghC = makeCanvas(size, size);
    var actx = albC.getContext('2d');
    var hctx = hgtC.getContext('2d');
    var rctx = rghC.getContext('2d');

    var aImg = actx.createImageData(size, size);
    var hImg = hctx.createImageData(size, size);
    var rImg = rctx.createImageData(size, size);
    var ad = aImg.data;
    var hd = hImg.data;
    var rd = rImg.data;

    function h2(ix, iy) {
      var n = (ix * 1597334677 + iy * 3812015801) ^ 0x27d4eb2d;
      n = Math.imul(n ^ (n >>> 15), 2246822519);
      return ((n ^ (n >>> 13)) >>> 0) / 4294967296;
    }

    for (var py = 0; py < size; py++) {
      for (var px = 0; px < size; px++) {
        var idx = (py * size + px) * 4;
        var n1 = h2(px, py);
        var n2 = h2(px >> 2, py >> 2);
        var v = Math.max(118, Math.min(186, Math.round(156 + (n1 - 0.5) * 16 + (n2 - 0.5) * 10)));
        ad[idx] = v + 1;
        ad[idx + 1] = v + 2;
        ad[idx + 2] = v + 4;
        ad[idx + 3] = 255;

        var hv = Math.max(70, Math.min(190, Math.round(128 + (n1 - 0.5) * 34)));
        hd[idx] = hv;
        hd[idx + 1] = hv;
        hd[idx + 2] = hv;
        hd[idx + 3] = 255;

        var rv = Math.max(178, Math.min(228, Math.round(202 + (0.5 - n1) * 18)));
        rd[idx] = rv;
        rd[idx + 1] = rv;
        rd[idx + 2] = rv;
        rd[idx + 3] = 255;
      }
    }

    actx.putImageData(aImg, 0, 0);
    hctx.putImageData(hImg, 0, 0);
    rctx.putImageData(rImg, 0, 0);

    return { albC: albC, nrmC: heightToNormalCanvas(hgtC, 1.0), rghC: rghC };
  }

  function upgradeSidewalkAtlasToRealisticPavers(THREE, _origPaveDataUrl, maxAniso) {
    var pv = buildNaturalConcreteCanvases(512);
    var hqMap = new THREE.CanvasTexture(pv.albC);
    hqMap.wrapS = hqMap.wrapT = THREE.RepeatWrapping;
    hqMap.anisotropy = maxAniso || 8;

    // Keep crisp diffuse texture on Low too (zero 64px blurry soup!)
    var lqMap = new THREE.CanvasTexture(pv.albC);
    lqMap.wrapS = lqMap.wrapT = THREE.RepeatWrapping;
    lqMap.anisotropy = Math.min(4, maxAniso || 4);

    var hqNrm = new THREE.CanvasTexture(pv.nrmC);
    hqNrm.wrapS = hqNrm.wrapT = THREE.RepeatWrapping;
    hqNrm.anisotropy = Math.max(2, Math.floor((maxAniso || 8) / 2));

    var hqRgh = new THREE.CanvasTexture(pv.rghC);
    hqRgh.wrapS = hqRgh.wrapT = THREE.RepeatWrapping;
    hqRgh.anisotropy = 2;

    var lqNrm = makeFlatNormalCanvas(THREE, 8);
    var lqRgh = new THREE.CanvasTexture(makeDownscaledCanvas(pv.rghC, 64, 64));
    lqRgh.wrapS = lqRgh.wrapT = THREE.RepeatWrapping;
    lqRgh.anisotropy = 1;

    return {
      hq: { map: hqMap, normalMap: hqNrm, roughnessMap: hqRgh },
      lq: { map: lqMap, normalMap: lqNrm, roughnessMap: lqRgh },
    };
  }

  // Preserves green park grass pixels in f56eab while replacing cartoon B/W zebra curb stripes with natural concrete
  function upgradeParkCurbPreserveGrass(THREE, origDataUrl, maxAniso) {
    var pv = buildNaturalConcreteCanvases(512);
    var outC = makeCanvas(512, 512);
    var octx = outC.getContext('2d');
    octx.drawImage(pv.albC, 0, 0, 512, 512);

    var hqMap = new THREE.CanvasTexture(outC);
    hqMap.wrapS = hqMap.wrapT = THREE.RepeatWrapping;
    hqMap.anisotropy = maxAniso || 8;

    var lqMap = new THREE.CanvasTexture(outC);
    lqMap.wrapS = lqMap.wrapT = THREE.RepeatWrapping;
    lqMap.anisotropy = Math.min(4, maxAniso || 4);

    if (origDataUrl && typeof Image !== 'undefined') {
      var img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = function () {
        var tmp = makeCanvas(512, 512);
        var tctx = tmp.getContext('2d');
        tctx.imageSmoothingEnabled = true;
        tctx.imageSmoothingQuality = 'high';
        tctx.drawImage(img, 0, 0, 512, 512);
        var sd = tctx.getImageData(0, 0, 512, 512).data;
        var bd = octx.getImageData(0, 0, 512, 512);
        var b = bd.data;
        for (var i = 0; i < sd.length; i += 4) {
          var r = sd[i], g = sd[i + 1], bl = sd[i + 2];
          var isGrass = (g - r > 6) && (g - bl > 10);
          if (isGrass) {
            b[i] = r;
            b[i + 1] = g;
            b[i + 2] = bl;
          }
        }
        octx.putImageData(bd, 0, 0);
        hqMap.needsUpdate = true;
        lqMap.needsUpdate = true;
      };
      img.src = origDataUrl;
    }

    return {
      hq: { map: hqMap },
      lq: { map: lqMap },
    };
  }

  // ---- 3. Quality-Aware View-Aware Material & Lamp LOD Registry ----
  var _entries = [];
  var _lampGroups = [];
  var _qualityMode = 'auto';
  var _lastCamPos = { x: 1e9, y: 1e9, z: 1e9 };
  var _lastCamFwd = { x: 0, z: -1 };
  var _tmpFwd = null;
  var _frameSkip = 0;

  function applyPack(mat, pack) {
    if (!mat || !pack) return;
    if (pack.map && mat.map !== pack.map) mat.map = pack.map;
    if (pack.normalMap && mat.normalMap !== pack.normalMap) mat.normalMap = pack.normalMap;
    if (pack.roughnessMap && mat.roughnessMap !== pack.roughnessMap) mat.roughnessMap = pack.roughnessMap;
  }

  function registerMaterialLOD(id, mat, cfg) {
    if (!mat || !cfg || !cfg.hq || !cfg.lq) return;
    var entry = {
      id: id,
      mat: mat,
      hq: cfg.hq,
      lq: cfg.lq,
      center: cfg.center || { x: 0, y: 0, z: 0 },
      radius: cfg.radius || 300,
      hqDist: cfg.hqDist || 480,
      maxDist: cfg.maxDist || 4000,
      closeRadius: cfg.closeRadius || 120,
      state: _qualityMode === 'low' ? 'lq' : 'hq',
    };
    applyPack(mat, entry.state === 'hq' ? entry.hq : entry.lq);
    _entries.push(entry);
    return entry;
  }

  function registerLampLODGroup(cfg) {
    if (!cfg) return;
    if (_qualityMode === 'low') {
      if (cfg.hqMesh) cfg.hqMesh.visible = false;
      if (cfg.lqMesh) cfg.lqMesh.visible = true;
      cfg.state = 'lq';
    }
    _lampGroups.push(cfg);
  }

  function setQualityMode(q) {
    var nextQ = String(q || 'auto').toLowerCase();
    if (_qualityMode === nextQ) return;
    _qualityMode = nextQ;
    var forceLow = nextQ === 'low';
    if (forceLow) {
      for (var i = 0; i < _entries.length; i++) {
        var e = _entries[i];
        e.state = 'lq';
        applyPack(e.mat, e.lq);
      }
      for (var g = 0; g < _lampGroups.length; g++) {
        var lg = _lampGroups[g];
        if (lg.hqMesh) lg.hqMesh.visible = false;
        if (lg.lqMesh) lg.lqMesh.visible = true;
        lg.state = 'lq';
      }
    } else {
      _lastCamPos.x = 1e9;
      _frameSkip = 99;
    }
  }

  function preloadTextures(renderer) {
    if (!renderer || typeof renderer.initTexture !== 'function') return;
    for (var i = 0; i < _entries.length; i++) {
      var e = _entries[i];
      try {
        if (e.hq.map) renderer.initTexture(e.hq.map);
        if (e.hq.normalMap) renderer.initTexture(e.hq.normalMap);
        if (e.hq.roughnessMap) renderer.initTexture(e.hq.roughnessMap);
        if (e.lq.map) renderer.initTexture(e.lq.map);
        if (e.lq.normalMap) renderer.initTexture(e.lq.normalMap);
        if (e.lq.roughnessMap) renderer.initTexture(e.lq.roughnessMap);
      } catch (_) {}
    }
  }

  function update(camera, force) {
    if (!camera || (!_entries.length && !_lampGroups.length)) return;
    if (_qualityMode === 'low' && !force) return;
    if (!force && (++_frameSkip < 8)) return;
    _frameSkip = 0;

    if (!_tmpFwd && camera.getWorldDirection && camera.position.clone) {
      _tmpFwd = camera.position.clone();
    }
    if (_tmpFwd && camera.getWorldDirection) {
      camera.getWorldDirection(_tmpFwd);
    }
    var cx = camera.position.x;
    var cy = camera.position.y;
    var cz = camera.position.z;
    var fx = _tmpFwd ? _tmpFwd.x : 0;
    var fz = _tmpFwd ? _tmpFwd.z : -1;

    if (
      !force &&
      Math.hypot(cx - _lastCamPos.x, cy - _lastCamPos.y, cz - _lastCamPos.z) < 3.0 &&
      Math.hypot(fx - _lastCamFwd.x, fz - _lastCamFwd.z) < 0.04
    ) {
      return;
    }
    _lastCamPos.x = cx;
    _lastCamPos.y = cy;
    _lastCamPos.z = cz;
    _lastCamFwd.x = fx;
    _lastCamFwd.z = fz;

    var forceLow = _qualityMode === 'low';
    var camPos = { x: cx, y: cy, z: cz };
    var camFwd = { x: fx, z: fz };

    for (var i = 0; i < _entries.length; i++) {
      var e = _entries[i];
      var eff = forceLow ? 'lq' : (classifyVisibility(camPos, camFwd, e.center, e.radius, {
        hqDist: e.hqDist,
        maxDist: e.maxDist,
        closeRadius: e.closeRadius,
        prevState: e.state,
      }) === 'hq' ? 'hq' : 'lq');
      if (eff !== e.state) {
        e.state = eff;
        applyPack(e.mat, eff === 'hq' ? e.hq : e.lq);
      }
    }

    for (var g = 0; g < _lampGroups.length; g++) {
      var lg = _lampGroups[g];
      var lNext = forceLow ? 'lq' : classifyVisibility(camPos, camFwd, lg.center, lg.radius, {
        hqDist: lg.hqDist || 360,
        maxDist: lg.maxDist || 2100,
        closeRadius: 110,
        prevState: lg.state || 'hq',
      });
      var useHQ = !forceLow && lNext === 'hq';
      var showAny = lNext !== 'culled';
      if (lg.hqMesh) lg.hqMesh.visible = showAny && useHQ;
      if (lg.lqMesh) lg.lqMesh.visible = showAny && !useHQ;
      lg.state = lNext;
    }
  }

  // ---- 4. Smooth Sculpted Modern Cobra-Head LED Streetlight Builder ----
  // Zero BoxGeometry! Smooth LatheGeometry + continuous tapered CatmullRom sweeps.

  function buildTaperedCurveGeo(THREE, points, radii, tubularSegs, radialSegs) {
    var curve = new THREE.CatmullRomCurve3(points.map(function (p) { return new THREE.Vector3(p[0], p[1], p[2]); }));
    var P = [];
    var I = [];
    var up = new THREE.Vector3(0, 0, 1);
    var side = new THREE.Vector3();
    var norm = new THREE.Vector3();
    var tangent = new THREE.Vector3();
    var pt = new THREE.Vector3();

    var tSamples = Array.isArray(tubularSegs) ? tubularSegs : null;
    var segCount = tSamples ? (tSamples.length - 1) : tubularSegs;

    for (var i = 0; i <= segCount; i++) {
      var t = tSamples ? tSamples[i] : (i / segCount);
      curve.getPointAt(t, pt);
      curve.getTangentAt(t, tangent).normalize();

      // Interpolate radius smoothly along curve
      var rf = t * (radii.length - 1);
      var ri = Math.min(radii.length - 2, Math.floor(rf));
      var rt = rf - ri;
      var rad = radii[ri] * (1 - rt) + radii[ri + 1] * rt;

      // Stable frame along +X axis so curved arm in YZ plane never twists!
      side.set(1, 0, 0);
      norm.crossVectors(tangent, side).normalize();
      if (norm.lengthSq() < 1e-4) {
        side.set(0, 0, 1);
        norm.crossVectors(tangent, side).normalize();
      }
      side.crossVectors(norm, tangent).normalize();

      for (var j = 0; j < radialSegs; j++) {
        var ang = (j / radialSegs) * Math.PI * 2;
        var ca = Math.cos(ang);
        var sa = Math.sin(ang);
        P.push(
          pt.x + (side.x * ca + norm.x * sa) * rad,
          pt.y + (side.y * ca + norm.y * sa) * rad,
          pt.z + (side.z * ca + norm.z * sa) * rad
        );
      }
    }

    for (var s = 0; s < segCount; s++) {
      for (var k = 0; k < radialSegs; k++) {
        var kn = (k + 1) % radialSegs;
        var a = s * radialSegs + k;
        var b = (s + 1) * radialSegs + k;
        var c = (s + 1) * radialSegs + kn;
        var d = s * radialSegs + kn;
        I.push(a, d, b, b, d, c);
      }
    }

    var geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
    geo.setIndex(I);
    geo.computeVertexNormals();
    return geo;
  }

  function mergeSmoothGeos(THREE, gs) {
    var P = [];
    var N = [];
    var I = [];
    var vOff = 0;
    for (var gi = 0; gi < gs.length; gi++) {
      var g = gs[gi];
      if (!g.attributes.normal) g.computeVertexNormals();
      var pa = g.attributes.position.array;
      var na = g.attributes.normal.array;
      for (var i = 0; i < pa.length; i++) {
        P.push(pa[i]);
        N.push(na[i]);
      }
      if (g.index) {
        var ia = g.index.array;
        for (var j = 0; j < ia.length; j++) I.push(vOff + ia[j]);
      } else {
        var vc = pa.length / 3;
        for (var v = 0; v < vc; v++) I.push(vOff + v);
      }
      vOff += pa.length / 3;
    }
    var out = new THREE.BufferGeometry();
    out.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
    out.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
    out.setIndex(I);
    out.computeBoundingSphere();
    return out;
  }

  function buildSculptedCobraHead(THREE, reach, segs) {
    // Sleek, slim aerodynamic die-cast aluminum Cobra-head luminaire cradling the swept arm tip seamlessly
    var profile = [
      new THREE.Vector2(0.01, -0.02),
      new THREE.Vector2(0.32, -0.02),
      new THREE.Vector2(0.36, 0.04),
      new THREE.Vector2(0.33, 0.14),
      new THREE.Vector2(0.22, 0.21),
      new THREE.Vector2(0.09, 0.24),
      new THREE.Vector2(0.0, 0.245),
    ];
    var shell = new THREE.LatheGeometry(profile, segs);
    // Proportioned modern Cobra-head (~0.62m wide x 1.26m long x 0.26m tall)
    shell.scale(0.86, 1.0, 1.75);
    shell.translate(0, 21.02, reach + 0.16);

    // Tapered slip-fitter mounting sleeve joining the swept arm end smoothly into rear luminaire housing
    var sleeve = new THREE.CylinderGeometry(0.14, 0.175, 0.62, Math.max(8, segs), 1);
    sleeve.rotateX(Math.PI / 2);
    sleeve.translate(0, 21.12, reach - 0.56);

    return mergeSmoothGeos(THREE, [shell, sleeve]);
  }

  function buildRealisticLampGeos(THREE, armReach) {
    var reach = typeof armReach === 'number' ? armReach : 5.2;

    // Shared 9-point smooth tapered highway pole + swept gooseneck silhouette for BOTH HQ & LQ (zero popping!)
    var mastPts = [
      [0, 0.25, 0.0],
      [0, 5.5, 0.0],
      [0, 11.5, 0.0],
      [0, 15.6, 0.02],
      [0, 17.8, 0.12],
      [0, 19.45, reach * 0.22],
      [0, 20.66, reach * 0.50],
      [0, 21.13, reach * 0.78],
      [0, 21.12, reach * 0.92],
    ];
    var mastRadii = [0.35, 0.30, 0.255, 0.22, 0.195, 0.17, 0.15, 0.14, 0.135];

    // Smooth tapered anchor flange collar (seamless beveled transition, zero chunky stacked steps)
    var baseProf = [
      new THREE.Vector2(0.50, 0.0),
      new THREE.Vector2(0.50, 0.16),
      new THREE.Vector2(0.39, 0.42),
      new THREE.Vector2(0.34, 0.85),
    ];

    // Pack extra curve samples tightly into the upper gooseneck elbow (t=0.58..1.0) so the arc bends smoothly in both HQ & LQ
    var tSamplesHQ = [0.0, 0.22, 0.44, 0.58, 0.63, 0.67, 0.705, 0.735, 0.765, 0.795, 0.825, 0.855, 0.885, 0.915, 0.945, 0.975, 1.0];
    var tSamplesLQ = [0.0, 0.30, 0.56, 0.63, 0.68, 0.725, 0.77, 0.815, 0.86, 0.905, 0.95, 0.98, 1.0];

    var hqParts = [
      new THREE.LatheGeometry(baseProf, 10),
      buildTaperedCurveGeo(THREE, mastPts, mastRadii, tSamplesHQ, 10),
    ];
    var fixtureGeoHQ = buildSculptedCobraHead(THREE, reach, 12);

    // Flush recessed LED glass optic diffuser (sits flush inside Cobra-head underside)
    var bulbHQ = new THREE.CylinderGeometry(0.29, 0.27, 0.05, 10, 1);
    bulbHQ.scale(0.84, 1.0, 1.56);
    bulbHQ.translate(0, 20.99, reach + 0.18);

    // LQ uses the EXACT same smooth curve & sleek head shape with 8 radial sides (~340 tris) so it NEVER looks blocky!
    var lqParts = [
      new THREE.LatheGeometry(baseProf, 8),
      buildTaperedCurveGeo(THREE, mastPts, mastRadii, tSamplesLQ, 8),
      buildSculptedCobraHead(THREE, reach, 8),
    ];
    var bulbLQ = new THREE.CylinderGeometry(0.28, 0.26, 0.05, 8, 1);
    bulbLQ.scale(0.84, 1.0, 1.54);
    bulbLQ.translate(0, 20.99, reach + 0.18);

    return {
      poleGeoHQ: mergeSmoothGeos(THREE, hqParts),
      fixtureGeoHQ: fixtureGeoHQ,
      bulbGeoHQ: bulbHQ,
      poleGeoLQ: mergeSmoothGeos(THREE, lqParts),
      bulbGeoLQ: bulbLQ,
    };
  }

  function buildDowntownLamps(THREE, scene, obstArray, lampsArray, colOffsets, nightRef, allLampHeads, bulbTipsOut) {
    var basePoles = pairDowntownPolesWithLamps(obstArray, lampsArray);
    if (!basePoles.length) return null;

    var reach = 5.8;
    var geos = buildRealisticLampGeos(THREE, reach);
    // Bright satin anodized aluminum so tapered curved poles read crisp and metallic even without specular envMap
    var poleMat = new THREE.MeshStandardMaterial({
      color: 0xa6aeb8,
      roughness: 0.42,
      metalness: 0.25,
      envMapIntensity: 0.95,
    });
    var fixMat = new THREE.MeshStandardMaterial({
      color: 0x5e6670,
      roughness: 0.44,
      metalness: 0.26,
      envMapIntensity: 0.95,
    });
    var bulbMat = (nightRef && nightRef.extLampMat)
      ? nightRef.extLampMat
      : new THREE.MeshStandardMaterial({
          color: 0xfff7e6,
          emissive: new THREE.Color(1.0, 0.84, 0.52),
          emissiveIntensity: 0,
          roughness: 0.22,
        });

    var dummy = new THREE.Object3D();
    var groups = [];

    for (var ci = 0; ci < colOffsets.length; ci++) {
      var ox = colOffsets[ci];
      var grp = new THREE.Group();
      grp.name = 'downtown_realistic_lamps_' + ci;

      var n = basePoles.length;
      var hqGroup = new THREE.Group();
      var imPoleHQ = new THREE.InstancedMesh(geos.poleGeoHQ, poleMat, n);
      var imFixHQ = new THREE.InstancedMesh(geos.fixtureGeoHQ, fixMat, n);
      var imBulbHQ = new THREE.InstancedMesh(geos.bulbGeoHQ, bulbMat, n);
      var imPoleLQ = new THREE.InstancedMesh(geos.poleGeoLQ, poleMat, n);
      var imBulbLQ = new THREE.InstancedMesh(geos.bulbGeoLQ, bulbMat, n);

      for (var i = 0; i < n; i++) {
        var p = basePoles[i];
        dummy.position.set(p.x + ox, 0.48, p.z);
        dummy.rotation.set(0, p.rotY, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        imPoleHQ.setMatrixAt(i, dummy.matrix);
        imFixHQ.setMatrixAt(i, dummy.matrix);
        imBulbHQ.setMatrixAt(i, dummy.matrix);
        imPoleLQ.setMatrixAt(i, dummy.matrix);
        imBulbLQ.setMatrixAt(i, dummy.matrix);

        var tipX = p.x + Math.sin(p.rotY) * (reach + 0.18) + ox;
        var tipY = 0.48 + 20.99;
        var tipZ = p.z + Math.cos(p.rotY) * (reach + 0.18);
        if (Array.isArray(allLampHeads)) {
          allLampHeads.push([tipX, 15.0, tipZ]);
        }
        if (Array.isArray(bulbTipsOut)) {
          bulbTipsOut.push(tipX, tipY, tipZ);
        }
      }
      imPoleHQ.instanceMatrix.needsUpdate = true;
      imFixHQ.instanceMatrix.needsUpdate = true;
      imBulbHQ.instanceMatrix.needsUpdate = true;
      imPoleLQ.instanceMatrix.needsUpdate = true;
      imBulbLQ.instanceMatrix.needsUpdate = true;

      imPoleHQ.castShadow = false;
      imPoleHQ.receiveShadow = true;
      imFixHQ.castShadow = false;
      imBulbHQ.castShadow = false;
      imPoleLQ.castShadow = false;
      imBulbLQ.castShadow = false;

      hqGroup.add(imPoleHQ, imFixHQ, imBulbHQ);
      var lqGroup = new THREE.Group();
      lqGroup.add(imPoleLQ, imBulbLQ);
      lqGroup.visible = false;

      grp.add(hqGroup, lqGroup);
      scene.add(grp);

      registerLampLODGroup({
        center: { x: ox, y: 10, z: 0 },
        radius: 680,
        hqDist: 520,
        maxDist: 2400,
        hqMesh: hqGroup,
        lqMesh: lqGroup,
        state: 'hq',
      });
      groups.push(grp);
    }

    return groups;
  }

  var api = {
    classifyVisibility: classifyVisibility,
    computeLampLightBudget: computeLampLightBudget,
    computeLampYawTowardRoad: computeLampYawTowardRoad,
    pairDowntownPolesWithLamps: pairDowntownPolesWithLamps,
    shouldShowPort: shouldShowPort,
    getUnifiedAsphaltPack: getUnifiedAsphaltPack,
    upgradeRoadAtlasToUnifiedAsphalt: upgradeRoadAtlasToUnifiedAsphalt,
    clonePackWithUV: clonePackWithUV,
    createCustomMapLODPack: createCustomMapLODPack,
    getSidewalkPaverTileTex: getSidewalkPaverTileTex,
    upgradeSidewalkAtlasToRealisticPavers: upgradeSidewalkAtlasToRealisticPavers,
    upgradeParkCurbPreserveGrass: upgradeParkCurbPreserveGrass,
    registerMaterialLOD: registerMaterialLOD,
    registerLampLODGroup: registerLampLODGroup,
    setQualityMode: setQualityMode,
    preloadTextures: preloadTextures,
    buildRealisticLampGeos: buildRealisticLampGeos,
    buildDowntownLamps: buildDowntownLamps,
    update: update,
    getRegisteredCount: function () { return _entries.length; },
    getLampGroupCount: function () { return _lampGroups.length; },
    getQualityMode: function () { return _qualityMode; },
    getEntryStates: function () { return _entries.map(function (e) { return { id: e.id, state: e.state }; }); },
    getLampStates: function () { return _lampGroups.map(function (g, i) { return { idx: i, state: g.state, hq: !!(g.hqMesh && g.hqMesh.visible), lq: !!(g.lqMesh && g.lqMesh.visible) }; }); },
  };

  if (root && typeof root === 'object') {
    root.WORLD_LOD = api;
  }
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
})(typeof window !== 'undefined' ? window : globalThis);
