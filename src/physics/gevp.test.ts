import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const GEVP = require('../../public/js/gevp-physics.js');

const DT = 1 / 120;
const CAR_S = 4.70;
const CAR_K = CAR_S / 2.2;
const MPS = 2.2222 * CAR_K;

const DELTA_DRIVE_VEHICLES = [
  { id: 'hyundai_accent_2013', drv: 'FWD', mass: 1135, wf: 0.61, wbM: 2.570, trackM: 1.506, cgH: 0.49, rw: 0.306, peakTq: 167, redline: 6700, idle: 720, gears: [4.212, 2.637, 1.800, 1.386, 1.000, 0.772], revGear: 3.385, fd: 3.09, cdA: 0.66, clF: 0.08, clR: 0.10 },
  { id: 'challenger', drv: 'RWD', mass: 2028, wf: 0.57, wbM: 2.95, trackM: 1.68, cgH: 0.52, rw: 0.361, peakTq: 959, redline: 6500, idle: 760, gears: [4.714, 3.143, 2.106, 1.667, 1.285, 1.000, 0.839, 0.667], revGear: 3.317, fd: 2.62, cdA: 0.88, clF: 0.14, clR: 0.24 },
  { id: 'charger', drv: 'RWD', mass: 2082, wf: 0.56, wbM: 3.06, trackM: 1.73, cgH: 0.53, rw: 0.361, peakTq: 959, redline: 6500, idle: 760, gears: [4.714, 3.143, 2.106, 1.667, 1.285, 1.000, 0.839, 0.667], revGear: 3.317, fd: 2.62, cdA: 0.89, clF: 0.15, clR: 0.25 },
  { id: 'bmw_m3_e92', drv: 'RWD', mass: 1655, wf: 0.51, wbM: 2.761, trackM: 1.54, cgH: 0.47, rw: 0.333, peakTq: 400, redline: 8400, idle: 780, gears: [4.78, 3.06, 2.15, 1.68, 1.39, 1.20, 1.00], revGear: 3.95, fd: 3.09, cdA: 0.68, clF: 0.12, clR: 0.20 },
  { id: 'corvette_c7', drv: 'RWD', mass: 1496, wf: 0.50, wbM: 2.710, trackM: 1.588, cgH: 0.435, rw: 0.333, peakTq: 630, redline: 6600, idle: 650, gears: [2.97, 2.07, 1.43, 1.00, 0.84, 0.71, 0.57], revGear: 2.90, fd: 3.45, cdA: 0.59, clF: 0.15, clR: 0.24 },
  { id: 'chevrolet_c10_1984', drv: 'RWD', mass: 1780, wf: 0.58, wbM: 2.983, trackM: 1.564, cgH: 0.62, rw: 0.340, peakTq: 410, redline: 5200, idle: 650, gears: [3.06, 1.62, 1.00, 0.70], revGear: 2.29, fd: 3.45, cdA: 1.18, clF: 0.10, clR: 0.12 },
  { id: 'bugatti_veyron', drv: 'AWD', awdBias: 0.30, mass: 1888, wf: 0.44, wbM: 2.710, trackM: 1.720, cgH: 0.415, rw: 0.348, peakTq: 1250, redline: 6500, idle: 700, gears: [3.15, 2.18, 1.62, 1.25, 1.00, 0.81, 0.67], revGear: 2.85, fd: 3.09, cdA: 0.68, clF: 0.24, clR: 0.38 },
];

function makeCarSpec(def: any, preset = 'horizon', extra: any = {}) {
  return {
    ...def,
    preset,
    tire: preset === 'drift' ? 'drift' : preset === 'sim' ? 'semislick' : 'sport',
    tireMuScale: preset === 'drift' ? 0.96 : preset === 'sim' ? 1.38 : 1.22,
    abs: preset === 'horizon',
    tcs: false,
    stm: false,
    susp: preset === 'drift' ? 0.8 : preset === 'sim' ? 0.75 : 0.65,
    diff: preset === 'drift' ? 1.0 : preset === 'sim' ? 0.8 : 0.75,
    ...extra,
  };
}

function runSteps(v: any, seconds: number, inp: any) {
  const n = Math.round(seconds / DT);
  let last: any = null;
  for (let i = 0; i < n; i++) {
    last = GEVP.stepGEVPVehicle(v, DT, typeof inp === 'function' ? inp(i * DT) : inp);
  }
  return last;
}

function stepWithAccumulator(v: any, frameDts: number[], inp: any) {
  const H = 1 / 120;
  const MAX_SUBSTEPS = 8;
  let acc = 0;
  let totalSteps = 0;
  for (const dt of frameDts) {
    acc = Math.min(acc + Math.max(0, dt), H * MAX_SUBSTEPS);
    let sub = 0;
    while (acc >= H - 1e-12 && sub < MAX_SUBSTEPS) {
      GEVP.stepGEVPVehicle(v, H, inp);
      acc = Math.max(0, acc - H);
      sub++;
      totalSteps++;
    }
  }
  return totalSteps;
}

describe('GEVP Physics Engine — Core & Stability', () => {
  it('evaluates Godot torque curves accurately', () => {
    const a0 = GEVP.evalGodotCurve(GEVP.GEVP_CURVES.arcade, 0);
    const aPeak = GEVP.evalGodotCurve(GEVP.GEVP_CURVES.arcade, 0.617978);
    const aEnd = GEVP.evalGodotCurve(GEVP.GEVP_CURVES.arcade, 1);
    assert.ok(Math.abs(a0 - 0.494505) < 0.01);
    assert.ok(Math.abs(aPeak - 1.0) < 0.01);
    assert.ok(Math.abs(aEnd - 0.692308) < 0.01);
  });

  it('stays completely stationary and NaN-free at idle for 5 seconds', () => {
    const v = GEVP.createGEVPVehicle(makeCarSpec(DELTA_DRIVE_VEHICLES[1], 'horizon'));
    GEVP.resetGEVPVehicle(v);
    runSteps(v, 5, { thr: 0, steer: 0, hb: false, park: false });
    assert.equal(Number.isFinite(v.vf), true);
    assert.equal(Number.isFinite(v.vl), true);
    assert.equal(Number.isFinite(v.yaw_rate), true);
    assert.equal(v.speed, 0);
    assert.ok(v.motor_rpm >= v.cfg.idle_rpm);
    assert.ok(Math.abs(v.heave) < 0.005, `idle heave should stay near equilibrium (got ${v.heave})`);
    assert.ok(Math.abs(v.pitch) < 0.005, `idle pitch should stay near equilibrium (got ${v.pitch})`);
    assert.ok(Math.abs(v.roll) < 0.005, `idle roll should stay near equilibrium (got ${v.roll})`);
  });

  it('treats zero, negative, and non-finite dt as strict no-ops', () => {
    const v = GEVP.createGEVPVehicle(makeCarSpec(DELTA_DRIVE_VEHICLES[6], 'horizon'));
    GEVP.resetGEVPVehicle(v);
    runSteps(v, 2.0, { thr: 1, steer: 0.25 });

    const before = {
      delta_time: v.delta_time,
      vf: v.vf,
      vl: v.vl,
      yaw_rate: v.yaw_rate,
      heave: v.heave,
      v_heave: v.v_heave,
      pitch: v.pitch,
      w_pitch: v.w_pitch,
      roll: v.roll,
      w_roll: v.w_roll,
      spins: v.wheels.map((w: any) => w.spin),
      wheelOffY: v.wheel_offset_y.slice(),
    };

    for (const badDt of [0, -0.016, NaN, Infinity]) {
      const res = GEVP.stepGEVPVehicle(v, badDt, { thr: 1, steer: 1, hb: true, air: true, bumpImpulse: -5 });
      assert.equal(v.delta_time, before.delta_time, `dt=${badDt} must NOT advance delta_time`);
      assert.equal(v.vf, before.vf, `dt=${badDt} must NOT mutate vf`);
      assert.equal(v.vl, before.vl, `dt=${badDt} must NOT mutate vl`);
      assert.equal(v.yaw_rate, before.yaw_rate, `dt=${badDt} must NOT mutate yaw_rate`);
      assert.equal(v.heave, before.heave, `dt=${badDt} must NOT mutate heave`);
      assert.equal(v.v_heave, before.v_heave, `dt=${badDt} must NOT mutate v_heave`);
      assert.equal(v.pitch, before.pitch, `dt=${badDt} must NOT mutate pitch`);
      assert.equal(v.roll, before.roll, `dt=${badDt} must NOT mutate roll`);
      assert.deepEqual(v.wheels.map((w: any) => w.spin), before.spins, `dt=${badDt} must NOT mutate wheel spins`);
      assert.deepEqual(v.wheel_offset_y, before.wheelOffY, `dt=${badDt} must NOT mutate wheel_offset_y`);
      assert.equal(res.landingImpulse, 0);
      assert.equal(Number.isFinite(res.load[0]), true);
    }
  });

  it('maintains strict fixed-timestep invariance across uniform and laggy frame spikes', () => {
    const def = DELTA_DRIVE_VEHICLES[1];
    const vUniform = GEVP.createGEVPVehicle(makeCarSpec(def, 'horizon'));
    const vLaggy = GEVP.createGEVPVehicle(makeCarSpec(def, 'horizon'));
    GEVP.resetGEVPVehicle(vUniform);
    GEVP.resetGEVPVehicle(vLaggy);

    const inp = { thr: 1, steer: 0.15 };
    const uniformFrames = Array(120).fill(1 / 60); // 2.0s at 60 FPS = 240 steps
    const laggyFrames: number[] = [];
    let t = 0;
    const pattern = [0.008, 0.05, 0.012, 0.06, 0.02, 0.05];
    let idx = 0;
    while (t < 2.0 - 1e-6) {
      const f = Math.min(pattern[idx++ % pattern.length], 2.0 - t);
      laggyFrames.push(f);
      t += f;
    }

    const s1 = stepWithAccumulator(vUniform, uniformFrames, inp);
    const s2 = stepWithAccumulator(vLaggy, laggyFrames, inp);
    assert.equal(s1, 240);
    assert.equal(s2, 240, 'fixed accumulator must execute exact same 240 substeps for 2.0s');
    assert.ok(Math.abs(vUniform.vf - vLaggy.vf) < 1e-6, `vf mismatch: ${vUniform.vf} vs ${vLaggy.vf}`);
    assert.ok(Math.abs(vUniform.yaw_rate - vLaggy.yaw_rate) < 1e-6);
    assert.ok(Math.abs(vUniform.heave - vLaggy.heave) < 1e-6);
    assert.equal(vUniform.current_gear, vLaggy.current_gear);
  });

  it('matches HUD speedometer formula with physical speed in km/h', () => {
    for (const vMs of [0, 5, 13.89, 27.78, 55.56, 83.33, 111.11]) {
      const worldSpeed = vMs * MPS;
      const hudKmh = Math.round((worldSpeed * 1.62) / CAR_K);
      const physKmh = Math.round(vMs * 3.6);
      assert.equal(hudKmh, physKmh, `HUD (${hudKmh}) must match physical km/h (${physKmh}) at ${vMs} m/s`);
    }
  });
});

describe('4-Corner Rigid-Body Suspension & Brush Tire Model', () => {
  it('reacts physically to a single-wheel bump and damps back to equilibrium', () => {
    const v = GEVP.createGEVPVehicle(makeCarSpec(DELTA_DRIVE_VEHICLES[3], 'sim'));
    GEVP.resetGEVPVehicle(v);
    runSteps(v, 0.2, { thr: 0, steer: 0, wheelGroundY: [0, 0, 0, 0] });

    // Apply a 9 cm bump under front-left wheel only
    let maxFlOff = 0;
    let maxPitch = 0;
    let maxRoll = 0;
    let maxFlLoad = 0;
    for (let i = 0; i < 36; i++) {
      GEVP.stepGEVPVehicle(v, DT, { thr: 0, steer: 0, wheelGroundY: [0.09, 0, 0, 0] });
      maxFlOff = Math.max(maxFlOff, v.wheel_offset_y[0]);
      maxPitch = Math.max(maxPitch, v.pitch);
      maxRoll = Math.max(maxRoll, v.roll);
      maxFlLoad = Math.max(maxFlLoad, v.wheels[0].spring_force);
    }
    assert.ok(maxFlOff > 0.04, `FL wheel should move up into well over bump (got ${maxFlOff.toFixed(4)}m)`);
    assert.ok(maxPitch > 0.005, `FL bump should pitch nose up (got ${maxPitch.toFixed(4)} rad)`);
    assert.ok(maxRoll > 0.005, `FL bump should roll left side up (got ${maxRoll.toFixed(4)} rad)`);
    assert.ok(maxFlLoad > v.wheels[0].mass_over_wheel * 9.81 * 1.15, 'FL spring load should spike on bump');

    // Clear bump and verify damping settles back near zero
    runSteps(v, 2.5, { thr: 0, steer: 0, wheelGroundY: [0, 0, 0, 0] });
    assert.ok(Math.abs(v.heave) < 0.008, `heave should damp back near 0 (got ${v.heave.toFixed(4)})`);
    assert.ok(Math.abs(v.pitch) < 0.008, `pitch should damp back near 0 (got ${v.pitch.toFixed(4)})`);
    assert.ok(Math.abs(v.roll) < 0.008, `roll should damp back near 0 (got ${v.roll.toFixed(4)})`);
  });

  it('droops wheels in mid-air and absorbs landing impacts cleanly without NaN', () => {
    const v = GEVP.createGEVPVehicle(makeCarSpec(DELTA_DRIVE_VEHICLES[5], 'horizon'));
    GEVP.resetGEVPVehicle(v);
    runSteps(v, 0.5, { thr: 1, steer: 0 });
    runSteps(v, 0.4, { thr: 0, steer: 0, air: true });
    assert.ok(v.wheel_offset_y[0] < -0.02, `wheels should droop while airborne (got ${v.wheel_offset_y[0].toFixed(4)})`);
    assert.equal(v.spring_force_total, 0);

    // Hard landing at -4.5 m/s vertical speed
    const landRes = GEVP.stepGEVPVehicle(v, DT, { thr: 0, steer: 0, air: false, bumpImpulse: -4.5 });
    assert.ok(landRes.landingImpulse > 4.0, 'landing impulse should be detected on ground contact');
    let minHeave = 0;
    for (let i = 0; i < 60; i++) {
      GEVP.stepGEVPVehicle(v, DT, { thr: 0, steer: 0, air: false });
      minHeave = Math.min(minHeave, v.heave);
    }
    assert.ok(minHeave < -0.015, `body should compress downward after landing (minHeave=${minHeave.toFixed(4)})`);
    assert.equal(Number.isFinite(v.heave), true);
    assert.equal(Number.isFinite(v.vf), true);
  });

  it('reduces body roll with stiffer suspension and antiroll bars', () => {
    const def = DELTA_DRIVE_VEHICLES[1];
    const vSoft = GEVP.createGEVPVehicle(makeCarSpec(def, 'sim', { susp: 0.25 }));
    const vStiff = GEVP.createGEVPVehicle(makeCarSpec(def, 'sim', { susp: 1.0 }));
    GEVP.resetGEVPVehicle(vSoft);
    GEVP.resetGEVPVehicle(vStiff);
    runSteps(vSoft, 2.0, { thr: 0.85, steer: 0 });
    runSteps(vStiff, 2.0, { thr: 0.85, steer: 0 });
    let softMaxRoll = 0;
    let stiffMaxRoll = 0;
    for (let i = 0; i < 120; i++) {
      GEVP.stepGEVPVehicle(vSoft, DT, { thr: 0.6, steer: 0.85 });
      GEVP.stepGEVPVehicle(vStiff, DT, { thr: 0.6, steer: 0.85 });
      softMaxRoll = Math.max(softMaxRoll, Math.abs(vSoft.roll));
      stiffMaxRoll = Math.max(stiffMaxRoll, Math.abs(vStiff.roll));
    }
    assert.ok(stiffMaxRoll < softMaxRoll, `stiff suspension (${stiffMaxRoll.toFixed(4)}) should roll less than soft (${softMaxRoll.toFixed(4)})`);
  });

  it('transitions continuously from adhesion through sliding and recovers grip when steering eases', () => {
    const v = GEVP.createGEVPVehicle(makeCarSpec(DELTA_DRIVE_VEHICLES[3], 'sim'));
    GEVP.resetGEVPVehicle(v);
    runSteps(v, 3.0, { thr: 1, steer: 0 });

    // Sweep into a hard turn and inspect lateral force continuity
    let prevFy = 0;
    let maxStepJump = 0;
    let peakLatSlip = 0;
    for (let i = 0; i < 90; i++) {
      GEVP.stepGEVPVehicle(v, DT, { thr: 0.5, steer: 1.0 });
      const fy = v.wheels[0].force_x;
      const jump = Math.abs(fy - prevFy);
      if (i > 1) maxStepJump = Math.max(maxStepJump, jump);
      prevFy = fy;
      peakLatSlip = Math.max(peakLatSlip, Math.abs(v.wheels[2].slip_x));
    }
    assert.ok(peakLatSlip > 0.04, `turn should build measurable tire slip angle (got ${peakLatSlip.toFixed(4)})`);
    assert.ok(maxStepJump < 4500, `brush tire transition must be continuous without snapping (maxJump=${maxStepJump.toFixed(1)}N)`);

    // Unwind steering -> tire slip & yaw rate must smoothly recover toward zero
    runSteps(v, 1.5, { thr: 0.3, steer: 0.0 });
    assert.ok(Math.abs(v.wheels[2].slip_x) < peakLatSlip * 0.65, 'tires should recover grip after easing steering');
    assert.ok(Math.abs(v.yaw_rate) < 0.35, `yaw rate should settle after unwinding steer (got ${v.yaw_rate.toFixed(3)})`);
  });

  it('applies high-speed wet hydroplaning loss compared to dry asphalt', () => {
    const def = DELTA_DRIVE_VEHICLES[4];
    const vDry = GEVP.createGEVPVehicle(makeCarSpec(def, 'sim'));
    const vWet = GEVP.createGEVPVehicle(makeCarSpec(def, 'sim'));
    GEVP.resetGEVPVehicle(vDry);
    GEVP.resetGEVPVehicle(vWet);
    vDry.vf = 32; vDry.wheels.forEach((w: any) => { w.spin = 32 / w.tire_radius; });
    vWet.vf = 32; vWet.wheels.forEach((w: any) => { w.spin = 32 / w.tire_radius; });
    runSteps(vDry, 0.4, { thr: 0.4, steer: 0.8, wet: 0.0 });
    runSteps(vWet, 0.4, { thr: 0.4, steer: 0.8, wet: 1.0 });
    assert.ok(Math.abs(vDry.ay) > Math.abs(vWet.ay) * 1.15, `dry lateral g (${vDry.ay.toFixed(2)}) should exceed wet (${vWet.ay.toFixed(2)})`);
  });

  it('produces independent wheel travel across Road, Dirt, and Grass micro-relief', () => {
    const def = DELTA_DRIVE_VEHICLES[3];
    const measureTravel = (sf: string, amp: number, fx: number, fz: number) => {
      const v = GEVP.createGEVPVehicle(makeCarSpec(def, 'sim'));
      GEVP.resetGEVPVehicle(v);
      let energy = 0;
      let maxDiffLR = 0;
      for (let i = 0; i < 240; i++) {
        const z = i * 0.25;
        const wy = [
          amp * Math.sin(0.8 * fx + z * fz),
          amp * Math.sin(-0.8 * fx + z * fz + 1.1),
          amp * Math.sin(0.8 * fx + (z - 2.76) * fz),
          amp * Math.sin(-0.8 * fx + (z - 2.76) * fz + 1.1),
        ];
        GEVP.stepGEVPVehicle(v, DT, { thr: 0.35, steer: 0, surfaces: [sf, sf, sf, sf], wheelGroundY: wy });
        energy += Math.abs(v.wheel_offset_y[0]) + Math.abs(v.wheel_offset_y[1]);
        maxDiffLR = Math.max(maxDiffLR, Math.abs(v.wheel_offset_y[0] - v.wheel_offset_y[1]));
      }
      return { energy, maxDiffLR };
    };
    const r = measureTravel('Road', 0.008, 0.18, 0.31);
    const d = measureTravel('Dirt', 0.028, 0.37, 0.63);
    const g = measureTravel('Grass', 0.042, 0.43, 0.79);
    assert.ok(r.maxDiffLR > 0.001, 'Road relief should still move left/right wheels independently');
    assert.ok(d.energy > r.energy * 1.8, `Dirt suspension energy (${d.energy.toFixed(3)}) should exceed Road (${r.energy.toFixed(3)})`);
    assert.ok(g.energy > d.energy * 1.25, `Grass suspension energy (${g.energy.toFixed(3)}) should exceed Dirt (${d.energy.toFixed(3)})`);
  });

  it('transfers weight physically on acceleration (squat), braking (dive), and left turn (roll)', () => {
    const def = DELTA_DRIVE_VEHICLES[1];
    const v = GEVP.createGEVPVehicle(makeCarSpec(def, 'horizon'));
    GEVP.resetGEVPVehicle(v);
    const staticRear = v.wheels[2].spring_force + v.wheels[3].spring_force;
    const staticFront = v.wheels[0].spring_force + v.wheels[1].spring_force;

    runSteps(v, 1.0, { thr: 1.0, steer: 0 });
    const accelRear = v.wheels[2].spring_force + v.wheels[3].spring_force;
    assert.ok(accelRear > staticRear * 1.08, `accel should squat rear load (${accelRear.toFixed(0)} > ${staticRear.toFixed(0)})`);
    assert.ok(v.pitch > 0.004, `accel should pitch nose up (got ${v.pitch.toFixed(4)})`);

    runSteps(v, 0.6, { thr: -1.0, steer: 0 });
    const brakeFront = v.wheels[0].spring_force + v.wheels[1].spring_force;
    assert.ok(brakeFront > staticFront * 1.12, `braking should dive front load (${brakeFront.toFixed(0)} > ${staticFront.toFixed(0)})`);
    assert.ok(v.pitch < -0.004, `braking should pitch nose down (got ${v.pitch.toFixed(4)})`);

    GEVP.resetGEVPVehicle(v);
    v.vf = 22; v.wheels.forEach((w: any) => { w.spin = 22 / w.tire_radius; });
    runSteps(v, 0.6, { thr: 0.4, steer: 0.9 });
    const leftLoad = v.wheels[0].spring_force + v.wheels[2].spring_force;
    const rightLoad = v.wheels[1].spring_force + v.wheels[3].spring_force;
    assert.ok(rightLoad > leftLoad * 1.15, `left turn must load right tires (${rightLoad.toFixed(0)} > ${leftLoad.toFixed(0)})`);
    assert.ok(v.roll > 0.004, `left turn must raise left side (+roll, got ${v.roll.toFixed(4)})`);
  });

  it('routes torque accurately for FWD, RWD, and AWD drivetrains', () => {
    const vFwd = GEVP.createGEVPVehicle(makeCarSpec(DELTA_DRIVE_VEHICLES[0], 'sim'));
    const vRwd = GEVP.createGEVPVehicle(makeCarSpec(DELTA_DRIVE_VEHICLES[1], 'sim'));
    const vAwd = GEVP.createGEVPVehicle(makeCarSpec(DELTA_DRIVE_VEHICLES[6], 'sim'));
    assert.equal(vFwd.wheels[0].is_driven, true);
    assert.equal(vFwd.wheels[2].is_driven, false);
    assert.equal(vRwd.wheels[0].is_driven, false);
    assert.equal(vRwd.wheels[2].is_driven, true);
    assert.equal(vAwd.wheels[0].is_driven, true);
    assert.equal(vAwd.wheels[2].is_driven, true);
    assert.ok(vAwd.cfg.variable_torque_split, 'AWD should enable variable torque split');
  });

  it('remains stable across low and high frame rates (15, 20, 30, 60, 120 FPS) and runs fast for mobile', () => {
    const def = DELTA_DRIVE_VEHICLES[1];
    const results: number[] = [];
    for (const fps of [15, 20, 30, 60, 120]) {
      const v = GEVP.createGEVPVehicle(makeCarSpec(def, 'horizon'));
      GEVP.resetGEVPVehicle(v);
      const frames = Array(Math.round(fps * 2.0)).fill(1 / fps);
      stepWithAccumulator(v, frames, { thr: 1, steer: 0.2 });
      assert.equal(Number.isFinite(v.vf), true, `${fps} FPS must stay finite`);
      assert.equal(Number.isFinite(v.heave), true, `${fps} FPS heave must stay finite`);
      assert.ok(Math.abs(v.heave) < 0.14 && Math.abs(v.roll) < 0.12 && Math.abs(v.pitch) < 0.09);
      results.push(v.vf);
    }
    const minV = Math.min(...results), maxV = Math.max(...results);
    assert.ok(maxV - minV < 1.5, `15-120 FPS speeds should stay tightly consistent (${minV.toFixed(2)}..${maxV.toFixed(2)} m/s)`);

    // 10 seconds (1200 steps) mobile CPU budget sanity check
    const vBench = GEVP.createGEVPVehicle(makeCarSpec(DELTA_DRIVE_VEHICLES[6], 'horizon'));
    GEVP.resetGEVPVehicle(vBench);
    const t0 = performance.now();
    for (let i = 0; i < 1200; i++) {
      GEVP.stepGEVPVehicle(vBench, DT, { thr: 1, steer: 0.1 * Math.sin(i * 0.05) });
    }
    const elapsedMs = performance.now() - t0;
    console.log(`  [perf] 1200 physics steps (10s sim): ${elapsedMs.toFixed(1)} ms`);
    assert.ok(elapsedMs < 250, `1200 steps should execute well under 250ms (got ${elapsedMs.toFixed(1)}ms)`);
  });
});

describe('Per-Vehicle Driving Characteristics (All 7 Delta Drive Vehicles)', () => {
  it('works cleanly across all 3 presets (horizon, sim, drift)', () => {
    const def = DELTA_DRIVE_VEHICLES[1];
    for (const preset of ['horizon', 'sim', 'drift']) {
      const v = GEVP.createGEVPVehicle(makeCarSpec(def, preset));
      GEVP.resetGEVPVehicle(v);
      runSteps(v, 5, { thr: 1, steer: 0 });
      const kmh = v.vf * 3.6;
      console.log(`  [challenger:${preset}] 5s: ${kmh.toFixed(1)} km/h, gear: ${v.current_gear}`);
      assert.ok(kmh > 80, `${preset} should accelerate above 80 km/h in 5s (got ${kmh.toFixed(1)})`);
      assert.equal(Number.isFinite(v.vf), true);
    }
  });

  it('produces genuinely distinct acceleration and suspension pitch/roll across vehicles', () => {
    const t100: Record<string, number> = {};
    const maxRoll: Record<string, number> = {};
    for (const def of DELTA_DRIVE_VEHICLES) {
      const v = GEVP.createGEVPVehicle(makeCarSpec(def, 'horizon'));
      GEVP.resetGEVPVehicle(v);
      let hit = -1;
      for (let i = 0; i < Math.round(12 / DT); i++) {
        GEVP.stepGEVPVehicle(v, DT, { thr: 1, steer: 0 });
        if (hit < 0 && v.vf * 3.6 >= 100) hit = i * DT;
      }
      t100[def.id] = hit;

      // Measure lateral roll under identical cornering speed
      GEVP.resetGEVPVehicle(v);
      v.vf = 22;
      v.wheels.forEach((w: any) => { w.spin = 22 / w.tire_radius; });
      let peakR = 0;
      for (let i = 0; i < 90; i++) {
        GEVP.stepGEVPVehicle(v, DT, { thr: 0.4, steer: 0.8 });
        peakR = Math.max(peakR, Math.abs(v.roll));
      }
      maxRoll[def.id] = peakR;
    }
    assert.ok(t100.bugatti_veyron > 0 && t100.bugatti_veyron < t100.challenger,
      `Veyron (${t100.bugatti_veyron.toFixed(2)}s) should out-accelerate Challenger (${t100.challenger.toFixed(2)}s)`);
    assert.ok(t100.challenger < t100.hyundai_accent_2013,
      `Challenger (${t100.challenger.toFixed(2)}s) should out-accelerate Accent (${t100.hyundai_accent_2013.toFixed(2)}s)`);
    assert.ok(maxRoll.chevrolet_c10_1984 > maxRoll.corvette_c7,
      `Tall C10 truck (${maxRoll.chevrolet_c10_1984.toFixed(4)} rad) should roll more than low Corvette C7 (${maxRoll.corvette_c7.toFixed(4)} rad)`);
  });

  for (const def of DELTA_DRIVE_VEHICLES) {
    describe(`Vehicle: ${def.id} (${def.drv})`, () => {
      it('accelerates and upshifts automatically', () => {
        const v = GEVP.createGEVPVehicle(makeCarSpec(def, 'horizon'));
        GEVP.resetGEVPVehicle(v);
        let maxGear = 1;
        let t100 = -1;
        for (let i = 0; i < Math.round(12 / DT); i++) {
          GEVP.stepGEVPVehicle(v, DT, { thr: 1, steer: 0 });
          if (v.current_gear > maxGear) maxGear = v.current_gear;
          if (t100 < 0 && v.vf * 3.6 >= 100) t100 = i * DT;
        }
        const kmh = v.vf * 3.6;
        console.log(`  [${def.id}] 0-100: ${t100 > 0 ? t100.toFixed(2) + 's' : 'N/A'}, 12s: ${kmh.toFixed(1)} km/h, maxGear: ${maxGear}/${def.gears.length}`);
        assert.ok(kmh > 95, `${def.id} should exceed 95 km/h in 12s (got ${kmh.toFixed(1)})`);
        assert.ok(maxGear >= 2, `${def.id} should upshift automatically`);
      });

      it('brakes cleanly from speed with ABS', () => {
        const v = GEVP.createGEVPVehicle(makeCarSpec(def, 'horizon', { abs: true }));
        GEVP.resetGEVPVehicle(v);
        runSteps(v, 4.0, { thr: 1, steer: 0 });
        const startV = v.vf;
        assert.ok(startV > 12, `${def.id} should reach >12 m/s before braking`);
        let sawAbs = false;
        for (let i = 0; i < Math.round(4.5 / DT); i++) {
          GEVP.stepGEVPVehicle(v, DT, { thr: -1, steer: 0 });
          if (v.abs_active) sawAbs = true;
          if (v.vf < 0.25) break;
        }
        assert.ok(v.vf < startV * 0.2, `${def.id} should brake dramatically (${startV.toFixed(1)} -> ${v.vf.toFixed(1)} m/s)`);
        assert.ok(sawAbs || v.vf < 1.0, `${def.id} should engage ABS or stop swiftly`);
      });

      it('steers symmetrically left/right with Ackermann geometry', () => {
        const vL = GEVP.createGEVPVehicle(makeCarSpec(def, 'sim'));
        const vR = GEVP.createGEVPVehicle(makeCarSpec(def, 'sim'));
        GEVP.resetGEVPVehicle(vL);
        GEVP.resetGEVPVehicle(vR);
        runSteps(vL, 2.0, { thr: 0.7, steer: 1.0 });
        runSteps(vR, 2.0, { thr: 0.7, steer: -1.0 });
        assert.ok(vL.yaw_rate > 0.15, `${def.id} left yaw_rate (${vL.yaw_rate.toFixed(3)})`);
        assert.ok(vR.yaw_rate < -0.15, `${def.id} right yaw_rate (${vR.yaw_rate.toFixed(3)})`);
        assert.ok(Math.abs(Math.abs(vL.yaw_rate) - Math.abs(vR.yaw_rate)) < 0.1, `${def.id} steering symmetry`);
        assert.ok(Math.abs(vL.steer_left) > Math.abs(vL.steer_right) - 0.02, `${def.id} Ackermann inner wheel`);
      });

      it('enters slip/yaw under handbrake turn', () => {
        const v = GEVP.createGEVPVehicle(makeCarSpec(def, 'drift'));
        GEVP.resetGEVPVehicle(v);
        v.vf = 22;
        v.wheels.forEach((w: any) => { w.spin = 22 / w.tire_radius; });
        runSteps(v, 0.5, { thr: 0.35, steer: 1.0, hb: true });
        assert.ok(Math.abs(v.yaw_rate) > 0.3, `${def.id} handbrake should induce yaw (got ${v.yaw_rate.toFixed(3)})`);
        assert.ok(Math.abs(v.vl) > 0.4, `${def.id} handbrake should induce lateral slip (got ${v.vl.toFixed(3)})`);
      });

      it('differentiates grip across Road, Dirt, and wet Grass', () => {
        const vRoad = GEVP.createGEVPVehicle(makeCarSpec(def, 'sim'));
        const vDirt = GEVP.createGEVPVehicle(makeCarSpec(def, 'sim'));
        const vWetGrass = GEVP.createGEVPVehicle(makeCarSpec(def, 'sim'));
        GEVP.resetGEVPVehicle(vRoad);
        GEVP.resetGEVPVehicle(vDirt);
        GEVP.resetGEVPVehicle(vWetGrass);
        runSteps(vRoad, 3.0, { thr: 1, steer: 0, surfaces: ['Road', 'Road', 'Road', 'Road'], wet: 0 });
        runSteps(vDirt, 3.0, { thr: 1, steer: 0, surfaces: ['Dirt', 'Dirt', 'Dirt', 'Dirt'], wet: 0 });
        runSteps(vWetGrass, 3.0, { thr: 1, steer: 0, surfaces: ['Grass', 'Grass', 'Grass', 'Grass'], wet: 0.8 });
        assert.ok(vRoad.vf > vDirt.vf * 1.03, `${def.id} Road (${vRoad.vf.toFixed(1)}) > Dirt (${vDirt.vf.toFixed(1)})`);
        assert.ok(vDirt.vf > vWetGrass.vf * 1.05, `${def.id} Dirt (${vDirt.vf.toFixed(1)}) > wet Grass (${vWetGrass.vf.toFixed(1)})`);
      });
    });
  }
});
