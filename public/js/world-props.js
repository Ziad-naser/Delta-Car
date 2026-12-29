/* ============================================================================
 * Delta Car — Permanent World Props & Natural Character Posing / Idle Animation
 * Loads & animates permanent FBX characters (port_elder, criminal) and props
 * (cargo crates) asynchronously without blocking initial scene boot.
 * ============================================================================ */
(function (global) {
  'use strict';

  var FFLATE_URL = 'https://cdn.jsdelivr.net/npm/three@0.128.0/examples/js/libs/fflate.min.js';
  var FBX_LOADER_URL = 'https://cdn.jsdelivr.net/npm/three@0.128.0/examples/js/loaders/FBXLoader.js';

  var MODELS_META = {
    criminal: {
      id: 'criminal',
      dir: '/temp-models/criminal/',
      file: 'afbf0990bb8a419f964816639db535e1.fbx',
      targetHeight: 7.0,
      isHuman: true
    },
    port_elder: {
      id: 'port_elder',
      dir: '/temp-models/port_elder/',
      file: '1e7f75bbd0b441e7865d4ae69382c795.fbx',
      targetHeight: 7.0,
      isHuman: true
    },
    model3: {
      id: 'model3',
      dir: '/temp-models/model3/',
      file: '6cf188a366e94b0db000a113400d3515.fbx',
      targetHeight: 7.0,
      isHuman: false
    },
    weapon_crate: {
      id: 'weapon_crate',
      dir: '/temp-models/weapon_crate/',
      file: 'e8566467ba3f4dffb686a669add07b3f.fbx',
      targetHeight: 1.38,
      fitToCrateBox: true,
      isHuman: false
    }
  };

  var PERMANENT_PROPS = [
    { id: 'perm_elder_1',    legacyId: 'm_1', modelId: 'port_elder', name: 'شايب الميناء',         x: -1474.28, y: 2.08, z: 306.66,  rotY: 3.03,  scale: 1.4 },
    { id: 'perm_crate_2',    legacyId: 'm_2', modelId: 'model3',     name: 'صناديق / منصة شحن',   x: -1375.14, y: 1.75, z: -566.65, rotY: 3.21,  scale: 1.2 },
    { id: 'perm_crate_3',    legacyId: 'm_3', modelId: 'model3',     name: 'صناديق / منصة شحن',   x: -1390.31, y: 1.75, z: -566.27, rotY: 3.21,  scale: 1.2 },
    { id: 'perm_crate_4',    legacyId: 'm_4', modelId: 'model3',     name: 'صناديق / منصة شحن',   x: -1369.36, y: 1.75, z: -582.48, rotY: -1.63, scale: 1.2 },
    { id: 'perm_criminal_5', legacyId: 'm_5', modelId: 'criminal',   name: 'مجرم',                x: -300.16,  y: 1.7,  z: 1232.52, rotY: -10.9, scale: 1.4 }
  ];

  global.CRIMINAL_ZONE = global.CRIMINAL_ZONE || { x: -300.16, y: 1.7, z: 1232.52, rotY: -10.9 };

  var _loaderPromise = null;
  var _fbxBufferCache = {};
  var _idleControllers = [];
  var _loadedInstances = [];
  var _onLoadCallbacks = [];
  var _weaponCratePromise = null;
  var _weaponCrateTemplate = null;
  var _weaponCrateBaseSize = null;
  var _weaponCrateWaiters = [];
  var _group = null;
  var _initialized = false;

  function loadScriptOnce(url) {
    return new Promise(function (resolve, reject) {
      var existing = document.querySelector('script[src="' + url + '"]');
      if (existing) {
        if (existing.getAttribute('data-loaded') === '1') {
          resolve();
          return;
        }
        existing.addEventListener('load', resolve);
        existing.addEventListener('error', reject);
        return;
      }
      var s = document.createElement('script');
      s.src = url;
      s.onload = function () {
        s.setAttribute('data-loaded', '1');
        resolve();
      };
      s.onerror = function () {
        reject(new Error('Failed to load ' + url));
      };
      document.head.appendChild(s);
    });
  }

  function ensureFbxLoader() {
    if (typeof THREE !== 'undefined' && typeof THREE.FBXLoader === 'function') {
      return Promise.resolve();
    }
    if (_loaderPromise) return _loaderPromise;
    _loaderPromise = loadScriptOnce(FFLATE_URL)
      .then(function () {
        return loadScriptOnce(FBX_LOADER_URL);
      })
      .then(function () {
        if (typeof THREE.FBXLoader !== 'function') {
          throw new Error('THREE.FBXLoader unavailable');
        }
      })
      .catch(function (err) {
        _loaderPromise = null;
        throw err;
      });
    return _loaderPromise;
  }

  function fetchFbxBuffer(def) {
    var url = def.dir + def.file;
    if (_fbxBufferCache[url]) {
      return Promise.resolve(_fbxBufferCache[url]);
    }
    return fetch(url)
      .then(function (res) {
        if (!res.ok) throw new Error('HTTP ' + res.status + ' loading ' + url);
        return res.arrayBuffer();
      })
      .then(function (buf) {
        _fbxBufferCache[url] = buf;
        return buf;
      });
  }

  function clamp01(v) {
    return v < 0 ? 0 : (v > 1 ? 1 : v);
  }

  function smoothstep(e0, e1, v) {
    var t = clamp01((v - e0) / (e1 - e0));
    return t * t * (3 - 2 * t);
  }

  function rotAroundX(px, py, pz, ox, oy, oz, a, w) {
    if (w <= 1e-5 || Math.abs(a) <= 1e-6) return [px, py, pz];
    var ang = a * w;
    var c = Math.cos(ang), s = Math.sin(ang);
    var dy = py - oy, dz = pz - oz;
    return [px, oy + dy * c - dz * s, oz + dy * s + dz * c];
  }

  function rotAroundY(px, py, pz, ox, oy, oz, a, w) {
    if (w <= 1e-5 || Math.abs(a) <= 1e-6) return [px, py, pz];
    var ang = a * w;
    var c = Math.cos(ang), s = Math.sin(ang);
    var dx = px - ox, dz = pz - oz;
    return [ox + dx * c + dz * s, py, oz - dx * s + dz * c];
  }

  function rotAroundZ(px, py, pz, ox, oy, oz, a, w) {
    if (w <= 1e-5 || Math.abs(a) <= 1e-6) return [px, py, pz];
    var ang = a * w;
    var c = Math.cos(ang), s = Math.sin(ang);
    var dx = px - ox, dy = py - oy;
    return [ox + dx * c - dy * s, oy + dx * s + dy * c, pz];
  }

  function rotVecX(nx, ny, nz, a, w) {
    if (w <= 1e-5 || Math.abs(a) <= 1e-6) return [nx, ny, nz];
    var ang = a * w;
    var c = Math.cos(ang), s = Math.sin(ang);
    return [nx, ny * c - nz * s, ny * s + nz * c];
  }

  function rotVecY(nx, ny, nz, a, w) {
    if (w <= 1e-5 || Math.abs(a) <= 1e-6) return [nx, ny, nz];
    var ang = a * w;
    var c = Math.cos(ang), s = Math.sin(ang);
    return [nx * c + nz * s, ny, -nx * s + nz * c];
  }

  function rotVecZ(nx, ny, nz, a, w) {
    if (w <= 1e-5 || Math.abs(a) <= 1e-6) return [nx, ny, nz];
    var ang = a * w;
    var c = Math.cos(ang), s = Math.sin(ang);
    return [nx * c - ny * s, nx * s + ny * c, nz];
  }

  // Convert stiff A-pose humanoid FBX meshes into a relaxed natural standing stance
  // with lowered arms, slight elbow bend, contrapposto torso shift & alert head angle.
  function poseHumanoidMeshes(meshes, modelId, H) {
    if (!meshes || !meshes.length) return;

    // 1. Find true anatomical spine X/Z from head vertices (yn > 0.85)
    var hMinX = 1e9, hMaxX = -1e9, hMinZ = 1e9, hMaxZ = -1e9, hCnt = 0;
    for (var mi = 0; mi < meshes.length; mi++) {
      var pos = meshes[mi].geometry && meshes[mi].geometry.attributes.position;
      if (!pos) continue;
      for (var i = 0; i < pos.count; i++) {
        var y = pos.getY(i);
        if (y > H * 0.85) {
          var x = pos.getX(i), z = pos.getZ(i);
          if (x < hMinX) hMinX = x;
          if (x > hMaxX) hMaxX = x;
          if (z < hMinZ) hMinZ = z;
          if (z > hMaxZ) hMaxZ = z;
          hCnt++;
        }
      }
    }
    var spineX = hCnt > 0 ? (hMinX + hMaxX) * 0.5 : 0;
    var spineZ = hCnt > 0 ? (hMinZ + hMaxZ) * 0.5 : 0;

    var isCriminal = modelId === 'criminal';
    var armAdduct = isCriminal ? 0.34 : 0.16;     // radians inward toward hips
    var armFwd    = isCriminal ? -0.10 : -0.11;   // radians forward (+Z)
    var elbowFlex = isCriminal ? -0.27 : -0.22;   // forearm forward bend (+Z)
    var elbowIn   = isCriminal ? 0.06 : 0.05;     // forearm slightly inward
    var torsoYaw  = isCriminal ? -0.055 : 0.045;
    var torsoSlouch = isCriminal ? 0.025 : 0.02;
    var headYaw   = isCriminal ? 0.11 : -0.075;
    var headTilt  = isCriminal ? 0.035 : -0.025;
    var headNod   = isCriminal ? 0.03 : 0.04;     // elder slightly looking forward/down slightly

    var shY = 0.785 * H;
    var elY = 0.615 * H;
    var shXDist = 0.096 * H;
    var elXDist = isCriminal ? 0.155 * H : 0.125 * H;

    for (var mi2 = 0; mi2 < meshes.length; mi2++) {
      var geo = meshes[mi2].geometry;
      var posAttr = geo && geo.attributes.position;
      var normAttr = geo && geo.attributes.normal;
      if (!posAttr) continue;

      for (var v = 0; v < posAttr.count; v++) {
        var px = posAttr.getX(v);
        var py = posAttr.getY(v);
        var pz = posAttr.getZ(v);
        var nx = normAttr ? normAttr.getX(v) : 0;
        var ny = normAttr ? normAttr.getY(v) : 1;
        var nz = normAttr ? normAttr.getZ(v) : 0;

        var dx = px - spineX;
        var ax = Math.abs(dx);
        var yn = py / H;
        var side = dx >= 0 ? 1 : -1;

        // A. Arm separation weight (smooth deltoid transition, untouched torso)
        var wX = smoothstep(0.092 * H, 0.132 * H, ax);
        var wY = smoothstep(0.36, 0.43, yn) * (1.0 - smoothstep(0.81, 0.86, yn));
        var wArm = wX * wY;

        if (wArm > 1e-4) {
          var wElb = wArm * (1.0 - smoothstep(0.57, 0.65, yn));
          var shX = spineX + side * shXDist;
          var shZ = spineZ - 0.01 * H;

          // Asymmetric slight natural pose difference between left & right arm
          var sideFwd = armFwd + (side > 0 ? -0.03 : 0.02);
          var rz = -side * armAdduct;

          var p1 = rotAroundZ(px, py, pz, shX, shY, shZ, rz, wArm);
          p1 = rotAroundX(p1[0], p1[1], p1[2], shX, shY, shZ, sideFwd, wArm);
          var n1 = rotVecZ(nx, ny, nz, rz, wArm);
          n1 = rotVecX(n1[0], n1[1], n1[2], sideFwd, wArm);

          if (wElb > 1e-4) {
            var elPivot = rotAroundZ(spineX + side * elXDist, elY, spineZ - 0.015 * H, shX, shY, shZ, rz, 1.0);
            elPivot = rotAroundX(elPivot[0], elPivot[1], elPivot[2], shX, shY, shZ, sideFwd, 1.0);
            var eFwd = elbowFlex + (side < 0 ? -0.05 : 0.0);
            var eRz = -side * elbowIn;
            p1 = rotAroundX(p1[0], p1[1], p1[2], elPivot[0], elPivot[1], elPivot[2], eFwd, wElb);
            p1 = rotAroundZ(p1[0], p1[1], p1[2], elPivot[0], elPivot[1], elPivot[2], eRz, wElb);
            n1 = rotVecX(n1[0], n1[1], n1[2], eFwd, wElb);
            n1 = rotVecZ(n1[0], n1[1], n1[2], eRz, wElb);
          }
          px = p1[0]; py = p1[1]; pz = p1[2];
          nx = n1[0]; ny = n1[1]; nz = n1[2];
        }

        // B. Subtle upper-body contrapposto & natural stance relax
        var ynAfter = py / H;
        var wTorso = smoothstep(0.45, 0.72, ynAfter);
        if (wTorso > 1e-4) {
          var p2 = rotAroundY(px, py, pz, spineX, 0.48 * H, spineZ, torsoYaw, wTorso);
          p2 = rotAroundX(p2[0], p2[1], p2[2], spineX, 0.48 * H, spineZ, torsoSlouch, wTorso);
          var n2 = rotVecY(nx, ny, nz, torsoYaw, wTorso);
          n2 = rotVecX(n2[0], n2[1], n2[2], torsoSlouch, wTorso);
          px = p2[0]; py = p2[1]; pz = p2[2];
          nx = n2[0]; ny = n2[1]; nz = n2[2];
        }

        // C. Head turn & slight chin relax around neck pivot
        var wHead = smoothstep(0.81, 0.875, ynAfter);
        if (wHead > 1e-4) {
          var nkY = 0.82 * H;
          var p3 = rotAroundY(px, py, pz, spineX, nkY, spineZ, headYaw, wHead);
          p3 = rotAroundZ(p3[0], p3[1], p3[2], spineX, nkY, spineZ, headTilt, wHead);
          p3 = rotAroundX(p3[0], p3[1], p3[2], spineX, nkY, spineZ, headNod, wHead);
          var n3 = rotVecY(nx, ny, nz, headYaw, wHead);
          n3 = rotVecZ(n3[0], n3[1], n3[2], headTilt, wHead);
          n3 = rotVecX(n3[0], n3[1], n3[2], headNod, wHead);
          px = p3[0]; py = p3[1]; pz = p3[2];
          nx = n3[0]; ny = n3[1]; nz = n3[2];
        }

        posAttr.setXYZ(v, px, py, pz);
        if (normAttr) {
          var nl = Math.hypot(nx, ny, nz) || 1;
          normAttr.setXYZ(v, nx / nl, ny / nl, nz / nl);
        }
      }

      posAttr.needsUpdate = true;
      if (normAttr) normAttr.needsUpdate = true;
      geo.computeBoundingBox();
      geo.computeBoundingSphere();
    }
  }

  function applyIdleShaderToMaterials(meshes, timeUniform, H) {
    var seen = new Set();
    for (var mi = 0; mi < meshes.length; mi++) {
      var rawMats = Array.isArray(meshes[mi].material) ? meshes[mi].material : [meshes[mi].material];
      var cloned = rawMats.map(function (m) {
        if (!m) return m;
        var cm = m.clone();
        if (!seen.has(cm)) {
          seen.add(cm);
          cm.customProgramCacheKey = function () { return 'delta_char_idle_v1_' + (cm.type || 'mat'); };
          cm.onBeforeCompile = function (shader) {
            shader.uniforms.uIdleTime = timeUniform;
            shader.uniforms.uCharH = { value: H };
            shader.vertexShader =
              'uniform float uIdleTime;\nuniform float uCharH;\n' +
              shader.vertexShader.replace(
                '#include <begin_vertex>',
                [
                  '#include <begin_vertex>',
                  '{',
                  '  float _yn = clamp(transformed.y / max(0.01, uCharH), 0.0, 1.0);',
                  '  float _t = uIdleTime;',
                  '  float _wBody = smoothstep(0.08, 0.54, _yn);',
                  '  float _swayX = sin(_t * 1.12) * 0.045 * _wBody;',
                  '  float _wChest = smoothstep(0.53, 0.74, _yn) * (1.0 - smoothstep(0.79, 0.89, _yn));',
                  '  float _breath = sin(_t * 2.15) * 0.5 + 0.5;',
                  '  transformed.z += _breath * 0.045 * _wChest * smoothstep(-0.18, 0.35, transformed.z);',
                  '  transformed.y += _breath * 0.032 * _wChest;',
                  '  float _wHead = smoothstep(0.82, 0.885, _yn);',
                  '  float _hy = sin(_t * 0.68) * 0.085 * _wHead;',
                  '  float _hp = sin(_t * 1.32 + 0.7) * 0.032 * _wHead;',
                  '  float _ch = cos(_hy), _sh = sin(_hy);',
                  '  float _hx = transformed.x * _ch + transformed.z * _sh;',
                  '  float _hz = -transformed.x * _sh + transformed.z * _ch;',
                  '  transformed.x = _hx + _swayX;',
                  '  transformed.z = _hz + _hp * (transformed.y - uCharH * 0.82);',
                  '  float _wArm = smoothstep(0.095, 0.145, abs(transformed.x) / max(0.01, uCharH)) * smoothstep(0.38, 0.52, _yn) * (1.0 - smoothstep(0.77, 0.84, _yn));',
                  '  transformed.z += sin(_t * 1.12 + 0.9) * 0.055 * _wArm;',
                  '}'
                ].join('\n')
              );
          };
          cm.needsUpdate = true;
        }
        return cm;
      });
      meshes[mi].material = Array.isArray(meshes[mi].material) ? cloned : cloned[0];
    }
  }

  function fixFbxMaterials(obj) {
    obj.traverse(function (child) {
      if (!child.isMesh) return;
      child.castShadow = true;
      child.receiveShadow = true;
      child.frustumCulled = false;

      var mats = Array.isArray(child.material) ? child.material : [child.material];
      mats.forEach(function (m) {
        if (!m) return;
        if (m.map) {
          if (m.color && m.color.r === 0 && m.color.g === 0 && m.color.b === 0) {
            m.color.setHex(0xffffff);
          }
          m.map.encoding = THREE.sRGBEncoding;
          if (m.map.image && (m.map.image.complete === undefined || m.map.image.complete)) {
            m.map.needsUpdate = true;
          }
        }
        var mName = (m.name || '').toLowerCase();
        if (mName.indexOf('eyelash') !== -1 || mName.indexOf('cornea') !== -1 || mName.indexOf('beard') !== -1) {
          m.transparent = true;
          m.alphaTest = 0.25;
          m.side = THREE.DoubleSide;
        }
        if (typeof m.shininess === 'number' && m.shininess > 24) {
          m.shininess = 12;
        }
        m.needsUpdate = true;
      });
    });
  }

  function buildFbxModel(defOrId, opts) {
    var def = typeof defOrId === 'string' ? MODELS_META[defOrId] : defOrId;
    if (!def) return Promise.reject(new Error('Unknown model def: ' + defOrId));
    var targetH = def.targetHeight || 7.0;
    var phase = (opts && typeof opts.phase === 'number') ? opts.phase : Math.random() * 10;

    return Promise.all([ensureFbxLoader(), fetchFbxBuffer(def)]).then(function (res) {
      var buf = res[1];
      var mgr = new THREE.LoadingManager();
      mgr.setURLModifier(function (url) {
        if (!url || url.indexOf('blob:') === 0 || url.indexOf('data:') === 0) return url;
        if (url.indexOf(def.dir) === 0) return url;
        var clean = url.split('?')[0];
        var parts = clean.split(/[\\/]/);
        var fname = parts[parts.length - 1];
        return def.dir + fname;
      });

      var loader = new THREE.FBXLoader(mgr);
      loader.setResourcePath(def.dir);

      var fbx = loader.parse(buf.slice(0), def.dir);
      fixFbxMaterials(fbx);

      var mixer = null;
      if (fbx.animations && fbx.animations.length > 0) {
        mixer = new THREE.AnimationMixer(fbx);
        var action = mixer.clipAction(fbx.animations[0]);
        action.play();
        mixer.update(0.016);
      }

      fbx.updateMatrixWorld(true);
      var box = new THREE.Box3().setFromObject(fbx);
      var size = box.getSize(new THREE.Vector3());
      var normScale;
      if (def.fitToCrateBox) {
        if (size.z > size.x) {
          fbx.rotation.y = Math.PI * 0.5;
          fbx.updateMatrixWorld(true);
          box.setFromObject(fbx);
          size = box.getSize(new THREE.Vector3());
        }
        normScale = Math.min(
          2.42 / Math.max(0.001, size.x),
          1.50 / Math.max(0.001, size.z),
          1.38 / Math.max(0.001, size.y)
        );
      } else {
        var rawH = size.y > 0.001 ? size.y : 1.0;
        normScale = targetH / rawH;
      }

      fbx.scale.multiplyScalar(normScale);
      fbx.updateMatrixWorld(true);

      box.setFromObject(fbx);
      var center = box.getCenter(new THREE.Vector3());
      fbx.position.x -= center.x;
      fbx.position.z -= center.z;
      fbx.position.y -= box.min.y;
      fbx.updateMatrixWorld(true);

      // Bake all sub-mesh transforms into root space [0..targetH]
      var root = new THREE.Group();
      var bakedMeshes = [];
      fbx.traverse(function (child) {
        if (!child.isMesh || !child.geometry) return;
        var geo = child.geometry.clone();
        geo.applyMatrix4(child.matrixWorld);
        geo.computeBoundingBox();
        geo.computeBoundingSphere();
        var m = new THREE.Mesh(geo, child.material);
        m.name = child.name || '';
        m.castShadow = true;
        m.receiveShadow = true;
        m.frustumCulled = false;
        bakedMeshes.push(m);
        root.add(m);
      });

      var isHuman = def.isHuman !== undefined ? def.isHuman : (def.id === 'criminal' || def.id === 'port_elder');
      var idleUniform = null;
      if (isHuman && !mixer) {
        poseHumanoidMeshes(bakedMeshes, def.id, targetH);
        idleUniform = { value: phase };
        applyIdleShaderToMaterials(bakedMeshes, idleUniform, targetH);
        _idleControllers.push({ uniform: idleUniform, root: root });
      }

      root.updateMatrixWorld(true);
      var finalBox = new THREE.Box3().setFromObject(root);
      var finalSize = finalBox.getSize(new THREE.Vector3());
      if (def.id === 'weapon_crate') {
        _weaponCrateBaseSize = {
          x: Math.max(0.1, finalSize.x),
          y: Math.max(0.1, finalSize.y),
          z: Math.max(0.1, finalSize.z)
        };
      }

      return {
        root: root,
        mixer: mixer,
        idleUniform: idleUniform,
        baseRadius: Math.max(2.0, Math.max(finalSize.x, finalSize.z) * 0.65),
        baseHeight: Math.max(3.0, finalSize.y)
      };
    });
  }

  function init(scene) {
    if (_initialized || !scene || typeof THREE === 'undefined') return;
    _initialized = true;

    _group = new THREE.Group();
    _group.name = 'DeltaPermanentWorldProps';
    scene.add(_group);

    PERMANENT_PROPS.forEach(function (prop, idx) {
      buildFbxModel(prop.modelId, { phase: idx * 2.1 }).then(function (built) {
        var wrapper = new THREE.Group();
        wrapper.name = prop.id;
        wrapper.position.set(prop.x, prop.y, prop.z);
        wrapper.rotation.y = prop.rotY;
        wrapper.scale.setScalar(prop.scale || 1);
        wrapper.add(built.root);
        _group.add(wrapper);

        var inst = {
          id: prop.id,
          legacyId: prop.legacyId,
          modelId: prop.modelId,
          name: prop.name,
          x: prop.x,
          y: prop.y,
          z: prop.z,
          rotY: prop.rotY,
          scale: prop.scale || 1,
          wrapper: wrapper,
          built: built
        };
        _loadedInstances.push(inst);
        for (var ci = 0; ci < _onLoadCallbacks.length; ci++) {
          try { _onLoadCallbacks[ci](inst); } catch (e) {}
        }
      }).catch(function () {});
    });
  }

  function onPropReady(cb) {
    if (typeof cb !== 'function') return;
    _onLoadCallbacks.push(cb);
    for (var i = 0; i < _loadedInstances.length; i++) {
      try { cb(_loadedInstances[i]); } catch (e) {}
    }
  }

  function populateWeaponGroup(targetGrp, templateRoot) {
    while (targetGrp.children.length) {
      var ch = targetGrp.children[0];
      targetGrp.remove(ch);
      if (ch.userData && ch.userData.isPlaceholder && ch.geometry) {
        ch.geometry.dispose();
        if (ch.material) ch.material.dispose();
      }
    }
    var clone = templateRoot.clone(true);
    targetGrp.add(clone);
    if (targetGrp.userData && typeof targetGrp.userData.onWeaponPopulate === 'function') {
      try { targetGrp.userData.onWeaponPopulate(targetGrp); } catch (e) {}
    }
  }

  function createWeaponCrateGroup() {
    var grp = new THREE.Group();
    if (typeof THREE === 'undefined') return grp;

    if (_weaponCrateTemplate) {
      populateWeaponGroup(grp, _weaponCrateTemplate);
      return grp;
    }

    var ph = new THREE.Mesh(
      new THREE.BoxGeometry(2.3, 1.15, 1.4),
      new THREE.MeshStandardMaterial({ color: 0x3b4436, roughness: 0.78, metalness: 0.18 })
    );
    ph.position.y = 0.575;
    ph.castShadow = true;
    ph.receiveShadow = true;
    ph.userData.isPlaceholder = true;
    grp.add(ph);

    _weaponCrateWaiters.push(grp);
    if (!_weaponCratePromise) {
      _weaponCratePromise = buildFbxModel('weapon_crate').then(function (built) {
        _weaponCrateTemplate = built.root;
        for (var i = 0; i < _weaponCrateWaiters.length; i++) {
          populateWeaponGroup(_weaponCrateWaiters[i], _weaponCrateTemplate);
        }
        _weaponCrateWaiters.length = 0;
        return _weaponCrateTemplate;
      }).catch(function () {
        _weaponCratePromise = null;
      });
    }
    return grp;
  }

  function step(dt, camera, isLow) {
    if (!dt) return;
    var maxD = isLow ? 220 : 480;
    var maxD2 = maxD * maxD;
    var hasCam = !!(camera && camera.position);
    var cx = hasCam ? camera.position.x : 0;
    var cz = hasCam ? camera.position.z : 0;
    for (var i = 0; i < _loadedInstances.length; i++) {
      var inst = _loadedInstances[i];
      if (!inst || !inst.wrapper) continue;
      var vis = true;
      if (hasCam) {
        var dx = inst.x - cx;
        var dz = inst.z - cz;
        vis = (dx * dx + dz * dz) <= maxD2;
        if (inst.wrapper.visible !== vis) inst.wrapper.visible = vis;
      }
      if (vis && inst.built && inst.built.idleUniform) {
        inst.built.idleUniform.value += dt;
      }
    }
  }

  global.DELTA_WORLD_PROPS = {
    init: init,
    step: step,
    onPropReady: onPropReady,
    buildFbxModel: buildFbxModel,
    createWeaponCrateGroup: createWeaponCrateGroup,
    getWeaponCrateBaseSize: function () { return _weaponCrateBaseSize; },
    PERMANENT_PROPS: PERMANENT_PROPS
  };
})(window);
