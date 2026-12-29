/**
 * GEVP (Godot Easy Vehicle Physics) — Pure JavaScript Port for Delta Drive
 *
 * Extracted and ported from Godot-Easy-Vehicle-Physics-main/addons/gevp/scripts/
 * (vehicle.gd, wheel.gd, vehicle_controllergd.gd) and preset parameters from
 * arcade_car.tscn, simcade_car.tscn, and drift_car.tscn.
 *
 * License: MIT (see Godot-Easy-Vehicle-Physics-main/addons/gevp/LICENSE)
 */
(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
  if (typeof window !== 'undefined') {
    window.GEVP = api;
  } else if (root && typeof root === 'object') {
    root.GEVP = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const TAU = Math.PI * 2;
  const ANGULAR_VELOCITY_TO_RPM = 60.0 / TAU;
  const GRAVITY = 9.81;

  function clamp(v, lo, hi) {
    return v < lo ? lo : v > hi ? hi : v;
  }

  function lerp(a, b, t) {
    return a + (b - a) * t;
  }

  function sign(v) {
    return v > 0 ? 1 : v < 0 ? -1 : 0;
  }

  function isZeroApprox(v) {
    return Math.abs(v) < 1e-6;
  }

  // Evaluate a Godot Curve resource defined by [x, y, leftTangent, rightTangent] keys
  function evalGodotCurve(keys, t) {
    if (!keys || keys.length === 0) return 1.0;
    const x = clamp(t, 0.0, 1.0);
    if (x <= keys[0][0]) return keys[0][1];
    const last = keys[keys.length - 1];
    if (x >= last[0]) return last[1];
    for (let i = 0; i < keys.length - 1; i++) {
      const k0 = keys[i];
      const k1 = keys[i + 1];
      if (x >= k0[0] && x <= k1[0]) {
        const dx = Math.max(1e-6, k1[0] - k0[0]);
        const u = (x - k0[0]) / dx;
        const u2 = u * u;
        const u3 = u2 * u;
        const m0 = k0[3] * dx;
        const m1 = k1[2] * dx;
        const h00 = 2 * u3 - 3 * u2 + 1;
        const h10 = u3 - 2 * u2 + u;
        const h01 = -2 * u3 + 3 * u2;
        const h11 = u3 - u2;
        return clamp(h00 * k0[1] + h10 * m0 + h01 * k1[1] + h11 * m1, 0.0, 1.25);
      }
    }
    return last[1];
  }

  // Exact Curve _data keys extracted from arcade_car.tscn, drift_car.tscn, simcade_car.tscn
  const GEVP_CURVES = {
    arcade: [
      [0.0, 0.494505, 0.0, 2.04495],
      [0.617978, 1.0, 0.0, 0.0],
      [1.0, 0.692308, -1.4839, 0.0],
    ],
    drift: [
      [0.0, 0.494505, 0.0, 2.04495],
      [0.767241, 1.0, 0.0, 0.0],
      [1.0, 0.758242, -2.03956, 0.0],
    ],
    simcade: [
      [0.0, 0.494505, 0.0, 2.04495],
      [0.767241, 1.0, 0.0, 0.0],
      [1.0, 0.758242, -2.03956, 0.0],
    ],
  };

  // Exact physics presets extracted from GEVP .tscn scenes + vehicle.gd defaults
  const GEVP_PRESETS = {
    horizon: {
      name: 'arcade',
      steering_speed: 4.5,
      countersteer_speed: 11.5,
      steering_speed_decay: 0.14,
      steering_slip_assist: 0.15,
      countersteer_assist: 0.9,
      steering_exponent: 1.5,
      max_steering_angle: 0.62,
      throttle_speed: 20.0,
      braking_speed: 10.0,
      brake_force_multiplier: 1.0,
      traction_control_max_slip: 8.0,
      front_abs_pulse_time: 0.03,
      front_abs_spin_difference_threshold: 12.0,
      rear_abs_pulse_time: 0.03,
      rear_abs_spin_difference_threshold: 12.0,
      enable_stability: true,
      stability_yaw_engage_angle: 0.02,
      stability_yaw_strength: 6.0,
      stability_yaw_ground_multiplier: 6.0,
      stability_upright_spring: 1.0,
      stability_upright_damping: 1000.0,
      variable_torque_split: true,
      front_variable_split: 0.5,
      variable_split_speed: 1.0,
      shift_time: 0.24,
      center_of_gravity_height_offset: -0.25,
      inertia_multiplier: 1.2,
      front_spring_length: 0.16,
      front_resting_ratio: 0.55,
      front_damping_ratio: 0.6,
      front_bump_damp_multiplier: 0.6667,
      front_rebound_damp_multiplier: 1.5,
      front_arb_ratio: 0.3,
      front_camber: 0.01745329,
      front_toe: 0.008,
      rear_spring_length: 0.19,
      rear_resting_ratio: 0.55,
      rear_damping_ratio: 0.6,
      rear_bump_damp_multiplier: 0.6667,
      rear_rebound_damp_multiplier: 1.5,
      rear_arb_ratio: 0.3,
      rear_camber: 0.01745329,
      rear_toe: 0.008,
      contact_patch: 0.2,
      braking_grip_multiplier: 2.0,
      wheel_to_body_torque_multiplier: 1.0,
      tire_stiffnesses: { Road: 10.0, Dirt: 0.5, Grass: 0.5 },
      coefficient_of_friction: { Road: 2.0, Dirt: 1.4, Grass: 1.0 },
      rolling_resistance: { Road: 1.0, Dirt: 2.0, Grass: 4.0 },
      lateral_grip_assist: { Road: 0.08, Dirt: 0.0, Grass: 0.0 },
      longitudinal_grip_ratio: { Road: 0.62, Dirt: 0.56, Grass: 0.8 },
      torque_curve_keys: GEVP_CURVES.arcade,
    },
    sim: {
      name: 'simcade',
      steering_speed: 4.25,
      countersteer_speed: 11.0,
      steering_speed_decay: 0.16,
      steering_slip_assist: 0.3,
      countersteer_assist: 0.75,
      steering_exponent: 1.5,
      max_steering_angle: 0.58,
      throttle_speed: 20.0,
      braking_speed: 10.0,
      brake_force_multiplier: 1.0,
      traction_control_max_slip: 8.0,
      front_abs_pulse_time: 0.03,
      front_abs_spin_difference_threshold: 12.0,
      rear_abs_pulse_time: 0.03,
      rear_abs_spin_difference_threshold: 12.0,
      enable_stability: true,
      stability_yaw_engage_angle: 0.02,
      stability_yaw_strength: 2.0,
      stability_yaw_ground_multiplier: 4.0,
      stability_upright_spring: 1.0,
      stability_upright_damping: 1000.0,
      variable_torque_split: false,
      front_variable_split: 0.0,
      variable_split_speed: 1.0,
      shift_time: 0.25,
      center_of_gravity_height_offset: -0.14,
      inertia_multiplier: 1.2,
      front_spring_length: 0.15,
      front_resting_ratio: 0.6,
      front_damping_ratio: 0.5,
      front_bump_damp_multiplier: 0.6667,
      front_rebound_damp_multiplier: 1.5,
      front_arb_ratio: 0.3,
      front_camber: 0.01745329,
      front_toe: 0.005,
      rear_spring_length: 0.19,
      rear_resting_ratio: 0.6,
      rear_damping_ratio: 0.5,
      rear_bump_damp_multiplier: 0.6667,
      rear_rebound_damp_multiplier: 1.5,
      rear_arb_ratio: 0.25,
      rear_camber: 0.01745329,
      rear_toe: 0.005,
      contact_patch: 0.2,
      braking_grip_multiplier: 1.5,
      wheel_to_body_torque_multiplier: 1.0,
      tire_stiffnesses: { Road: 5.0, Dirt: 0.5, Grass: 0.5 },
      coefficient_of_friction: { Road: 2.0, Dirt: 1.4, Grass: 1.0 },
      rolling_resistance: { Road: 1.0, Dirt: 2.0, Grass: 4.0 },
      lateral_grip_assist: { Road: 0.05, Dirt: 0.0, Grass: 0.0 },
      longitudinal_grip_ratio: { Road: 0.55, Dirt: 0.56, Grass: 0.8 },
      torque_curve_keys: GEVP_CURVES.simcade,
    },
    drift: {
      name: 'drift',
      steering_speed: 5.4,
      countersteer_speed: 13.0,
      steering_speed_decay: 0.11,
      steering_slip_assist: 0.5,
      countersteer_assist: 0.75,
      steering_exponent: 1.35,
      max_steering_angle: 0.92,
      throttle_speed: 22.0,
      braking_speed: 10.0,
      brake_force_multiplier: 1.0,
      traction_control_max_slip: -1.0,
      front_abs_pulse_time: 0.03,
      front_abs_spin_difference_threshold: 12.0,
      rear_abs_pulse_time: 0.03,
      rear_abs_spin_difference_threshold: 12.0,
      enable_stability: true,
      stability_yaw_engage_angle: 0.1,
      stability_yaw_strength: 2.0,
      stability_yaw_ground_multiplier: 4.0,
      stability_upright_spring: 1.0,
      stability_upright_damping: 1000.0,
      variable_torque_split: false,
      front_variable_split: 0.0,
      variable_split_speed: 1.0,
      shift_time: 0.25,
      center_of_gravity_height_offset: -0.14,
      inertia_multiplier: 1.2,
      front_spring_length: 0.15,
      front_resting_ratio: 0.6,
      front_damping_ratio: 0.8,
      front_bump_damp_multiplier: 0.6667,
      front_rebound_damp_multiplier: 1.5,
      front_arb_ratio: 0.5,
      front_camber: 0.034,
      front_toe: 0.005,
      rear_spring_length: 0.18,
      rear_resting_ratio: 0.6,
      rear_damping_ratio: 0.8,
      rear_bump_damp_multiplier: 0.6667,
      rear_rebound_damp_multiplier: 1.5,
      rear_arb_ratio: 0.5,
      rear_camber: 0.034,
      rear_toe: 0.005,
      contact_patch: 0.2,
      braking_grip_multiplier: 1.5,
      wheel_to_body_torque_multiplier: 1.0,
      tire_stiffnesses: { Road: 20.0, Dirt: 0.5, Grass: 0.5 },
      coefficient_of_friction: { Road: 2.0, Dirt: 1.4, Grass: 1.0 },
      rolling_resistance: { Road: 1.0, Dirt: 2.0, Grass: 4.0 },
      lateral_grip_assist: { Road: 0.02, Dirt: 0.0, Grass: 0.0 },
      longitudinal_grip_ratio: { Road: 0.6, Dirt: 0.56, Grass: 0.8 },
      torque_curve_keys: GEVP_CURVES.drift,
    },
  };

  function calculateSpringRate(weight, springLength, restingRatio) {
    const safeLen = Math.max(0.05, springLength);
    const safeRest = clamp(restingRatio, 0.1, 0.9);
    const targetCompression = safeLen * safeRest * 1000.0;
    return weight / targetCompression;
  }

  function calculateDamping(weight, springRate, dampingRatio) {
    return dampingRatio * 2.0 * Math.sqrt(Math.max(0.0, springRate * weight)) * 0.01;
  }

  function calculateAxleSpringForce(compression, springLength, springRate) {
    return springLength * compression * 1000.0 * springRate * 2.0;
  }

  function createGEVPWheel(index, isFront, isLeft) {
    return {
      index,
      is_front: isFront,
      is_left: isLeft,
      wheel_mass: 15.0,
      tire_radius: 0.34,
      tire_width: isFront ? 245.0 : 275.0,
      ackermann: 0.15,
      contact_patch: 0.2,
      braking_grip_multiplier: 1.5,
      surface_type: 'Road',
      current_cof: 2.0,
      current_rolling_resistance: 1.0,
      current_lateral_grip_assist: 0.05,
      current_longitudinal_grip_ratio: 0.6,
      current_tire_stiffness: 1000000.0 + 8000000.0 * 10.0,
      spring_length: 0.15,
      spring_rate: 0.0,
      slow_bump: 0.0,
      fast_bump: 0.0,
      slow_rebound: 0.0,
      fast_rebound: 0.0,
      fast_damp_threshold: 127.0,
      antiroll: 0.0,
      toe: 0.0,
      bump_stop_multiplier: 1.0,
      mass_over_wheel: 375.0,
      wheel_moment: 0.87,
      spin: 0.0,
      spin_velocity_diff: 0.0,
      spring_force: 0.0,
      applied_torque: 0.0,
      local_vx: 0.0,
      local_vz: 0.0,
      force_x: 0.0,
      force_y: 0.0,
      slip_x: 0.0,
      slip_y: 0.0,
      previous_compression: 0.0,
      spring_current_length: 0.08,
      max_spring_length: 0.15,
      antiroll_force: 0.0,
      damping_force: 0.0,
      steering_ratio: isFront ? 1.0 : 0.0,
      steer_angle: 0.0,
      abs_enable_time: 0.0,
      abs_pulse_time: 0.03,
      abs_spin_difference_threshold: -12.0,
      abs_triggered: false,
      limit_spin: false,
      is_driven: false,
      colliding: true,
    };
  }

  function createGEVPAxle(leftWheel, rightWheel, isHandbrake) {
    return {
      wheels: [leftWheel, rightWheel],
      is_drive_axle: false,
      inertia: 0.0,
      handbrake: !!isHandbrake,
      brake_bias: 0.5,
      rotation_split: 0.0,
      applied_split: 0.0,
      torque_vectoring: 0.0,
      suspension_compression_left: 0.0,
      suspension_compression_right: 0.0,
      tire_size_correction: 1.0,
      differential_lock_torque: 200.0,
    };
  }

  function getWheelSurfaceProps(cfg, surface, tireMuScale, wet) {
    const sf = cfg.coefficient_of_friction[surface] !== undefined ? surface : 'Road';
    const baseCof = cfg.coefficient_of_friction[sf];
    const baseStiff = cfg.tire_stiffnesses[sf];
    const baseRr = cfg.rolling_resistance[sf];
    const baseLatAssist = cfg.lateral_grip_assist[sf];
    const baseLonRatio = cfg.longitudinal_grip_ratio[sf];
    const wetDrop = wet * (sf === 'Road' ? 0.36 : 0.32);
    return {
      cof: baseCof * tireMuScale * (1.0 - wetDrop),
      stiffness: 1000000.0 + 8000000.0 * baseStiff * (1.0 - 0.16 * wet),
      rolling_resistance: baseRr,
      lateral_grip_assist: baseLatAssist,
      longitudinal_grip_ratio: baseLonRatio,
    };
  }

  function createGEVPVehicle(spec) {
    const v = {
      wheels: [
        createGEVPWheel(0, true, true),   // FL
        createGEVPWheel(1, true, false),  // FR
        createGEVPWheel(2, false, true),  // RL
        createGEVPWheel(3, false, false), // RR
      ],
      front_axle: null,
      rear_axle: null,
      axles: [],
      cfg: null,
      delta_time: 0.0,
      // Kinematic state in GEVP/Delta Drive car frame
      // vf: forward speed (m/s), vl: left speed (m/s), yaw_rate: CCW rad/s (turns left)
      vf: 0.0,
      vl: 0.0,
      yaw_rate: 0.0,
      speed: 0.0,
      ax: 0.0,
      ay: 0.0,
      // Steering state
      steering_amount: 0.0,
      true_steering_amount: 0.0,
      steer_left: 0.0,
      steer_right: 0.0,
      steer_correction_amount: 1.0,
      // Input smoothed states
      throttle_amount: 0.0,
      brake_amount: 0.0,
      clutch_amount: 0.0,
      handbrake_amount: 0.0,
      // Motor & Gearbox states
      motor_rpm: 750.0,
      torque_output: 0.0,
      clutch_torque: 0.0,
      max_clutch_torque: 1000.0,
      motor_is_redline: false,
      need_clutch: true,
      current_gear: 1, // -1 reverse, 0 neutral, 1..N forward
      requested_gear: 1,
      is_shifting: false,
      is_up_shifting: false,
      complete_shift_delta_time: 0.0,
      last_shift_delta_time: -10.0,
      just_shifted_up: false,
      // Drivetrain states
      drive_axles_inertia: 0.0,
      average_drive_wheel_radius: 0.34,
      current_torque_split: 0.0,
      true_torque_split: 0.0,
      max_brake_force: 4000.0,
      max_handbrake_force: 6000.0,
      brake_force: 0.0,
      handbrake_force: 0.0,
      is_braking: false,
      // Electronics
      abs_active: false,
      tcs_active: false,
      stability_active: false,
      stability_yaw_torque: 0.0,
      // Suspension body response (4-corner rigid-body spring-damper state)
      heave: 0.0,
      v_heave: 0.0,
      pitch: 0.0,
      w_pitch: 0.0,
      roll: 0.0,
      w_roll: 0.0,
      I_pitch: 2400.0,
      I_roll: 900.0,
      wheel_offset_y: [0.0, 0.0, 0.0, 0.0],
      wheel_ground_y: [0.0, 0.0, 0.0, 0.0],
      was_air: false,
      landing_impulse: 0.0,
      spring_force_total: 0.0,
      _last_slip: [0.0, 0.0, 0.0, 0.0],
      _last_kappa: [0.0, 0.0, 0.0, 0.0],
      _last_load: [0.25, 0.25, 0.25, 0.25],
      // Preallocated hot-loop scratch buffers (zero GC per 120Hz step on mobile)
      _fz: [0.0, 0.0, 0.0, 0.0],
      _loadNorm: [0.25, 0.25, 0.25, 0.25],
      _gY: [0.0, 0.0, 0.0, 0.0],
      _vG: [0.0, 0.0, 0.0, 0.0],
      _compM: [0.0, 0.0, 0.0, 0.0],
      _compVelM: [0.0, 0.0, 0.0, 0.0],
      _fSD: [0.0, 0.0, 0.0, 0.0],
      _fArb: [0.0, 0.0, 0.0, 0.0],
      _wheelDriveTq: [0.0, 0.0, 0.0, 0.0],
      _slipOut: [0.0, 0.0, 0.0, 0.0],
      _kappaOut: [0.0, 0.0, 0.0, 0.0],
      _resOut: {
        slip: [0.0, 0.0, 0.0, 0.0],
        load: [0.25, 0.25, 0.25, 0.25],
        kappa: [0.0, 0.0, 0.0, 0.0],
        isRev: false,
        gas: 0.0,
        brkCmd: 0.0,
        heave: 0.0,
        wheelOffY: [0.0, 0.0, 0.0, 0.0],
        landingImpulse: 0.0,
      },
      // Cached config signature
      _sig: '',
      torqueCurveFn: null,
      revHoldT: 0.0,
    };
    v.front_axle = createGEVPAxle(v.wheels[0], v.wheels[1], false);
    v.rear_axle = createGEVPAxle(v.wheels[2], v.wheels[3], true);
    v.axles = [v.front_axle, v.rear_axle];
    configureGEVPVehicle(v, spec || {});
    return v;
  }

  function configureGEVPVehicle(v, spec) {
    const presetName = GEVP_PRESETS[spec.preset] ? spec.preset : 'horizon';
    const base = GEVP_PRESETS[presetName];
    const suspN = typeof spec.susp === 'number' ? clamp(spec.susp, 0.25, 1.0) : 0.65;
    const diffLock = typeof spec.diff === 'number' ? clamp(spec.diff, 0.2, 1.0) : 0.75;
    const tireMuScale = typeof spec.tireMuScale === 'number' ? spec.tireMuScale : 1.0;
    const drv = spec.drv === 'FWD' || spec.drv === 'AWD' || spec.drv === 'RWD' ? spec.drv : 'RWD';
    const awdBias = typeof spec.awdBias === 'number' ? clamp(spec.awdBias, 0.15, 0.55) : 0.35;
    const frontSplit = drv === 'FWD' ? 1.0 : drv === 'AWD' ? awdBias : 0.0;

    const mass = Math.max(600, spec.mass || 1700);
    const wbM = Math.max(1.8, spec.wbM || 2.8);
    const trackM = Math.max(1.2, spec.trackM || 1.6);
    const cgHBase = Math.max(0.28, spec.cgH || 0.5);
    const wf = clamp(typeof spec.wf === 'number' ? spec.wf : 0.52, 0.42, 0.65);
    const rw = Math.max(0.22, spec.rw || 0.34);
    const gears = Array.isArray(spec.gears) && spec.gears.length > 0
      ? spec.gears.slice()
      : [4.714, 3.143, 2.106, 1.667, 1.285, 1.0, 0.839, 0.667];
    const fd = Math.max(1.5, spec.fd || 3.09);
    const revGear = Math.max(1.5, spec.revGear || 3.3);
    const peakTq = Math.max(80, spec.peakTq || 569);
    const redline = Math.max(3000, spec.redline || 6500);
    const idleRpm = Math.max(500, Math.min(redline * 0.3, spec.idle || 750));
    const cdA = Math.max(0.3, spec.cdA || 0.77);
    const clF = Math.max(0.0, spec.clF || 0.12);
    const clR = Math.max(0.0, spec.clR || 0.2);
    const absEnabled = spec.abs !== undefined ? !!spec.abs : true;
    const tcsEnabled = spec.tcs !== undefined ? !!spec.tcs : false;
    const stmEnabled = spec.stm !== undefined ? !!spec.stm : false;
    const tireName = spec.tire || 'sport';

    // Map suspension slider [0.25..1.0] smoothly around preset damping & ARB
    const suspMul = 0.78 + 0.48 * suspN;
    const frontDampRatio = clamp(base.front_damping_ratio * suspMul, 0.25, 0.98);
    const rearDampRatio = clamp(base.rear_damping_ratio * suspMul, 0.25, 0.98);
    const frontArbRatio = clamp(base.front_arb_ratio * suspMul, 0.1, 0.85);
    const rearArbRatio = clamp(base.rear_arb_ratio * suspMul, 0.1, 0.85);

    // Map diff lock slider [0.2..1.0] -> GEVP locking differential engage torque
    // High lock (1.0) engages almost immediately (25 Nm); low lock (0.2) behaves more open (950 Nm)
    const lockTorque = lerp(950.0, 25.0, diffLock);

    const sig = [
      presetName, drv, awdBias.toFixed(2), mass, wbM, trackM, wf.toFixed(3), rw, fd.toFixed(3),
      peakTq, redline, idleRpm, gears.join(','), tireName, tireMuScale.toFixed(3),
      suspN.toFixed(2), diffLock.toFixed(2), absEnabled, tcsEnabled, stmEnabled,
      spec.tqKind || '',
    ].join('|');

    if (v._sig === sig && v.cfg) return v;
    v._sig = sig;

    // Slight tire compound feel adjustment (matches Street / Sport / Semi-Slick / Drift)
    const tireLonMul = tireName === 'semislick' ? 1.08 : tireName === 'drift' ? 1.08 : tireName === 'street' ? 0.96 : 1.06;
    const tireStiffMul = tireName === 'semislick' ? 1.35 : tireName === 'drift' ? 0.72 : tireName === 'street' ? 0.8 : 1.0;

    const cfg = {
      preset: presetName,
      drv,
      front_torque_split: frontSplit,
      variable_torque_split: drv === 'AWD' ? true : base.variable_torque_split && drv !== 'RWD' && drv !== 'FWD',
      front_variable_split: drv === 'AWD' ? clamp(awdBias + 0.18, 0.35, 0.55) : base.front_variable_split,
      variable_split_speed: base.variable_split_speed,
      vehicle_mass: mass,
      wheel_base: wbM,
      track_width: trackM,
      front_weight_distribution: wf,
      cg_height: Math.max(0.28, cgHBase * (1.05 - 0.1 * suspN)),
      inertia_y: mass * (0.27 * wbM * wbM + 0.31 * trackM * trackM) * base.inertia_multiplier,
      steering_speed: base.steering_speed,
      countersteer_speed: base.countersteer_speed,
      steering_speed_decay: base.steering_speed_decay,
      steering_slip_assist: base.steering_slip_assist,
      countersteer_assist: base.countersteer_assist,
      steering_exponent: base.steering_exponent,
      max_steering_angle: base.max_steering_angle,
      throttle_speed: base.throttle_speed,
      braking_speed: base.braking_speed,
      brake_force_multiplier: base.brake_force_multiplier,
      braking_grip_multiplier: base.braking_grip_multiplier,
      abs_enabled: absEnabled,
      tcs_enabled: tcsEnabled,
      stm_enabled: stmEnabled,
      traction_control_max_slip: tcsEnabled ? (base.traction_control_max_slip > 0 ? base.traction_control_max_slip : 0.24) : -1.0,
      enable_stability: stmEnabled || presetName === 'horizon' || presetName === 'drift',
      stability_yaw_engage_angle: stmEnabled ? 0.02 : base.stability_yaw_engage_angle,
      stability_yaw_strength: stmEnabled ? Math.max(4.5, base.stability_yaw_strength) : (presetName === 'drift' ? 1.2 : presetName === 'horizon' ? 3.5 : 0.0),
      stability_yaw_ground_multiplier: stmEnabled ? 6.0 : base.stability_yaw_ground_multiplier,
      max_torque: peakTq,
      max_rpm: redline,
      idle_rpm: idleRpm,
      motor_drag: 0.005,
      motor_brake: 10.0,
      motor_moment: 0.3,
      clutch_out_rpm: Math.min(redline * 0.42, Math.max(idleRpm + 700, 2200)),
      max_clutch_torque_ratio: 1.6,
      torque_curve_keys: base.torque_curve_keys,
      gear_ratios: gears,
      final_drive: fd,
      reverse_ratio: revGear,
      shift_time: base.shift_time,
      gear_inertia: 0.02,
      front_spring_length: base.front_spring_length,
      rear_spring_length: base.rear_spring_length,
      front_resting_ratio: base.front_resting_ratio,
      rear_resting_ratio: base.rear_resting_ratio,
      front_damping_ratio: frontDampRatio,
      rear_damping_ratio: rearDampRatio,
      front_bump_damp_multiplier: base.front_bump_damp_multiplier,
      front_rebound_damp_multiplier: base.front_rebound_damp_multiplier,
      rear_bump_damp_multiplier: base.rear_bump_damp_multiplier,
      rear_rebound_damp_multiplier: base.rear_rebound_damp_multiplier,
      front_arb_ratio: frontArbRatio,
      rear_arb_ratio: rearArbRatio,
      front_toe: base.front_toe,
      rear_toe: base.rear_toe,
      front_tire_radius: rw,
      rear_tire_radius: rw,
      front_tire_width: drv === 'FWD' ? 225.0 : 255.0,
      rear_tire_width: drv === 'FWD' ? 225.0 : 275.0,
      front_wheel_mass: 15.0,
      rear_wheel_mass: 15.0,
      contact_patch: base.contact_patch,
      tire_mu_scale: tireMuScale,
      tire_stiffnesses: {
        Road: base.tire_stiffnesses.Road * tireStiffMul,
        Dirt: base.tire_stiffnesses.Dirt,
        Grass: base.tire_stiffnesses.Grass,
      },
      coefficient_of_friction: Object.assign({}, base.coefficient_of_friction),
      rolling_resistance: Object.assign({}, base.rolling_resistance),
      lateral_grip_assist: Object.assign({}, base.lateral_grip_assist),
      longitudinal_grip_ratio: {
        Road: clamp(base.longitudinal_grip_ratio.Road * tireLonMul, 0.38, 0.88),
        Dirt: base.longitudinal_grip_ratio.Dirt,
        Grass: base.longitudinal_grip_ratio.Grass,
      },
      air_density: 1.225,
      cdA,
      clF,
      clR,
      front_locking_diff_torque: frontSplit > 0.01 ? lockTorque : -1.0,
      rear_locking_diff_torque: frontSplit < 0.99 ? lockTorque : -1.0,
      front_torque_vectoring: drv === 'AWD' ? 0.1 : 0.0,
      rear_torque_vectoring: drv === 'RWD' || drv === 'AWD' ? (presetName === 'drift' ? 0.05 : 0.12) : 0.0,
      tqKind: spec.tqKind || 'hemi',
      tireName,
    };

    v.cfg = cfg;
    v.I_pitch = Math.max(400.0, mass * wbM * wbM * 0.25);
    v.I_roll = Math.max(200.0, mass * trackM * trackM * 0.28);
    v.torqueCurveFn = typeof spec.torqueCurveFn === 'function' ? spec.torqueCurveFn : null;
    v.max_clutch_torque = cfg.max_torque * cfg.max_clutch_torque_ratio;

    const maxA = cfg.max_steering_angle;
    const tanA = Math.tan(Math.min(1.15, maxA));
    const ackDenom = Math.max(0.25, wbM - trackM * 0.5 * tanA);
    const ackermann = clamp((Math.atan((wbM * tanA) / ackDenom) / Math.max(0.05, maxA)) - 1.0, 0.0, 0.45);

    const fWeightPerWheel = mass * wf * 4.905;
    const rWeightPerWheel = mass * (1.0 - wf) * 4.905;
    const fSpringRate = calculateSpringRate(fWeightPerWheel, cfg.front_spring_length, cfg.front_resting_ratio);
    const fDampRate = calculateDamping(fWeightPerWheel, fSpringRate, cfg.front_damping_ratio);
    const rSpringRate = calculateSpringRate(rWeightPerWheel, cfg.rear_spring_length, cfg.rear_resting_ratio);
    const rDampRate = calculateDamping(rWeightPerWheel, rSpringRate, cfg.rear_damping_ratio);

    const frontDriven = frontSplit > 0.01 || cfg.variable_torque_split;
    const rearDriven = frontSplit < 0.99 || cfg.variable_torque_split;
    v.front_axle.is_drive_axle = frontDriven;
    v.rear_axle.is_drive_axle = rearDriven;
    v.front_axle.differential_lock_torque = cfg.front_locking_diff_torque;
    v.rear_axle.differential_lock_torque = cfg.rear_locking_diff_torque;
    v.front_axle.torque_vectoring = cfg.front_torque_vectoring;
    v.rear_axle.torque_vectoring = cfg.rear_torque_vectoring;

    const fAxleF = calculateAxleSpringForce(0.6, cfg.front_spring_length, fSpringRate);
    const rAxleF = calculateAxleSpringForce(0.4, cfg.rear_spring_length, rSpringRate);
    const frontBrakeBias = clamp(fAxleF / Math.max(1.0, fAxleF + rAxleF), 0.52, 0.72);
    v.front_axle.brake_bias = frontBrakeBias;
    v.rear_axle.brake_bias = 1.0 - frontBrakeBias;

    v.front_axle.inertia = 0.0;
    v.rear_axle.inertia = 0.0;
    v.drive_axles_inertia = 0.0;
    let drvCount = 0;
    let sumDrvR = 0.0;

    for (let i = 0; i < 4; i++) {
      const w = v.wheels[i];
      const isF = i < 2;
      const isL = i === 0 || i === 2;
      w.wheel_mass = isF ? cfg.front_wheel_mass : cfg.rear_wheel_mass;
      w.tire_radius = isF ? cfg.front_tire_radius : cfg.rear_tire_radius;
      w.tire_width = isF ? cfg.front_tire_width : cfg.rear_tire_width;
      w.wheel_moment = 0.5 * w.wheel_mass * w.tire_radius * w.tire_radius;
      w.contact_patch = cfg.contact_patch;
      w.braking_grip_multiplier = cfg.braking_grip_multiplier;
      w.steering_ratio = isF ? 1.0 : 0.0;
      w.ackermann = isL ? ackermann : -ackermann;
      w.toe = (isL ? -1 : 1) * (isF ? cfg.front_toe : cfg.rear_toe);
      w.spring_length = isF ? cfg.front_spring_length : cfg.rear_spring_length;
      w.spring_rate = isF ? fSpringRate : rSpringRate;
      w.antiroll = w.spring_rate * (isF ? cfg.front_arb_ratio : cfg.rear_arb_ratio);
      const damp = isF ? fDampRate : rDampRate;
      const bm = isF ? cfg.front_bump_damp_multiplier : cfg.rear_bump_damp_multiplier;
      const rm = isF ? cfg.front_rebound_damp_multiplier : cfg.rear_rebound_damp_multiplier;
      w.slow_bump = damp * bm;
      w.slow_rebound = damp * rm;
      w.fast_bump = w.slow_bump * 0.5;
      w.fast_rebound = w.slow_rebound * 0.5;
      w.mass_over_wheel = mass * (isF ? wf : 1.0 - wf) * 0.5;
      w.abs_pulse_time = isF ? base.front_abs_pulse_time : base.rear_abs_pulse_time;
      w.abs_spin_difference_threshold = -Math.abs(
        isF ? base.front_abs_spin_difference_threshold : base.rear_abs_spin_difference_threshold
      );
      w.is_driven = isF ? frontDriven : rearDriven;
      const axle = isF ? v.front_axle : v.rear_axle;
      axle.inertia += w.wheel_moment;
      if (w.is_driven) {
        v.drive_axles_inertia += w.wheel_moment;
        drvCount++;
        sumDrvR += w.tire_radius;
      }
      const sp = getWheelSurfaceProps(cfg, w.surface_type, cfg.tire_mu_scale, 0.0);
      w.current_cof = sp.cof;
      w.current_tire_stiffness = sp.stiffness;
      w.current_rolling_resistance = sp.rolling_resistance;
      w.current_lateral_grip_assist = sp.lateral_grip_assist;
      w.current_longitudinal_grip_ratio = sp.longitudinal_grip_ratio;
    }
    v.average_drive_wheel_radius = drvCount > 0 ? sumDrvR / drvCount : rw;

    // Calculate max brake & handbrake force per GEVP calculate_brake_force()
    let avgFriction = 0.0;
    const staticWheelLoad = (mass * GRAVITY) / 4.0;
    for (let i = 0; i < 4; i++) {
      const w = v.wheels[i];
      avgFriction += cfg.coefficient_of_friction.Road * cfg.tire_mu_scale * staticWheelLoad -
        staticWheelLoad / (w.tire_width * w.contact_patch * 0.2);
    }
    v.max_brake_force = ((avgFriction * cfg.braking_grip_multiplier * cfg.brake_force_multiplier) * v.average_drive_wheel_radius) / 4.0;
    v.max_handbrake_force = Math.max(3800, avgFriction * 0.55 * v.average_drive_wheel_radius);

    // Keep gear within valid range after car swap
    if (v.current_gear > cfg.gear_ratios.length) v.current_gear = cfg.gear_ratios.length;
    if (v.motor_rpm < cfg.idle_rpm) v.motor_rpm = cfg.idle_rpm;
    return v;
  }

  function resetGEVPVehicle(v) {
    v.vf = 0.0;
    v.vl = 0.0;
    v.yaw_rate = 0.0;
    v.speed = 0.0;
    v.ax = 0.0;
    v.ay = 0.0;
    v.steering_amount = 0.0;
    v.true_steering_amount = 0.0;
    v.steer_left = 0.0;
    v.steer_right = 0.0;
    v.steer_correction_amount = 1.0;
    v.throttle_amount = 0.0;
    v.brake_amount = 0.0;
    v.clutch_amount = 0.0;
    v.handbrake_amount = 0.0;
    v.motor_rpm = v.cfg ? v.cfg.idle_rpm : 750.0;
    v.torque_output = 0.0;
    v.clutch_torque = 0.0;
    v.motor_is_redline = false;
    v.need_clutch = true;
    v.current_gear = 1;
    v.requested_gear = 1;
    v.is_shifting = false;
    v.is_up_shifting = false;
    v.just_shifted_up = false;
    v.complete_shift_delta_time = 0.0;
    v.last_shift_delta_time = -10.0;
    v.current_torque_split = 0.0;
    v.true_torque_split = v.cfg ? v.cfg.front_torque_split : 0.0;
    v.is_braking = false;
    v.abs_active = false;
    v.tcs_active = false;
    v.stability_active = false;
    v.stability_yaw_torque = 0.0;
    v.heave = 0.0;
    v.v_heave = 0.0;
    v.pitch = 0.0;
    v.w_pitch = 0.0;
    v.roll = 0.0;
    v.w_roll = 0.0;
    v.was_air = false;
    v.landing_impulse = 0.0;
    v.spring_force_total = v.cfg ? v.cfg.vehicle_mass * GRAVITY : 0.0;
    v.wheel_offset_y[0] = 0.0;
    v.wheel_offset_y[1] = 0.0;
    v.wheel_offset_y[2] = 0.0;
    v.wheel_offset_y[3] = 0.0;
    v.wheel_ground_y[0] = 0.0;
    v.wheel_ground_y[1] = 0.0;
    v.wheel_ground_y[2] = 0.0;
    v.wheel_ground_y[3] = 0.0;
    v._last_slip[0] = v._last_slip[1] = v._last_slip[2] = v._last_slip[3] = 0.0;
    v._last_kappa[0] = v._last_kappa[1] = v._last_kappa[2] = v._last_kappa[3] = 0.0;
    v._last_load[0] = v._last_load[1] = v._last_load[2] = v._last_load[3] = 0.25;
    v.revHoldT = 0.0;
    for (let i = 0; i < 4; i++) {
      const w = v.wheels[i];
      w.spin = 0.0;
      w.spin_velocity_diff = 0.0;
      w.force_x = 0.0;
      w.force_y = 0.0;
      w.slip_x = 0.0;
      w.slip_y = 0.0;
      w.steer_angle = 0.0;
      w.spring_force = w.mass_over_wheel * GRAVITY;
      w.previous_compression = w.spring_length * (w.is_front ? v.cfg.front_resting_ratio : v.cfg.rear_resting_ratio) * 1000.0;
      w.spring_current_length = w.spring_length * (1.0 - (w.is_front ? v.cfg.front_resting_ratio : v.cfg.rear_resting_ratio));
      w.max_spring_length = w.spring_length;
      w.abs_enable_time = 0.0;
      w.abs_triggered = false;
      w.limit_spin = false;
    }
    for (let a = 0; a < 2; a++) {
      v.axles[a].rotation_split = 0.0;
      v.axles[a].applied_split = 0.0;
      v.axles[a].suspension_compression_left = v.axles[a].wheels[0].previous_compression;
      v.axles[a].suspension_compression_right = v.axles[a].wheels[1].previous_compression;
    }
  }

  function getGearRatio(cfg, gear) {
    if (gear > 0) {
      const idx = clamp(gear - 1, 0, cfg.gear_ratios.length - 1);
      return cfg.gear_ratios[idx] * cfg.final_drive;
    }
    if (gear === -1) {
      return -cfg.reverse_ratio * cfg.final_drive;
    }
    return 0.0;
  }

  function getTorqueAtRpm(v, rpm) {
    const cfg = v.cfg;
    const factor = clamp(rpm / Math.max(1000.0, cfg.max_rpm), 0.0, 1.0);
    const tqNorm = v.torqueCurveFn
      ? v.torqueCurveFn(factor, cfg.tqKind)
      : evalGodotCurve(cfg.torque_curve_keys, factor);
    return tqNorm * cfg.max_torque;
  }

  function getDrivetrainSpin(v) {
    let sum = 0.0;
    let cnt = 0;
    for (let i = 0; i < 4; i++) {
      if (v.wheels[i].is_driven) {
        sum += v.wheels[i].spin;
        cnt++;
      }
    }
    return cnt > 0 ? sum / cnt : 0.0;
  }

  function getMaxSteeringSlipAngle(v) {
    let maxSlip = 0.0;
    for (let i = 0; i < 2; i++) {
      if (Math.abs(maxSlip) < Math.abs(v.wheels[i].slip_x)) {
        maxSlip = v.wheels[i].slip_x;
      }
    }
    return maxSlip;
  }

  // Port of GEVP vehicle.gd process_steering() with low-speed divide-by-zero protection
  function processSteering(v, steerInput, dt) {
    const cfg = v.cfg;
    const maxA = cfg.max_steering_angle;
    const effSpeed = Math.max(1.0, v.speed * cfg.steering_speed_decay);
    let steerRate = clamp(cfg.steering_speed / effSpeed / Math.max(0.25, maxA), 1.6, 8.5);
    if (sign(steerInput) !== sign(v.steering_amount)) {
      steerRate = clamp(cfg.countersteer_speed / effSpeed, 3.2, 13.0);
    }

    const steeringSlip = getMaxSteeringSlipAngle(v);
    // In GEVP local frame, +x is right; positive slip_x means car moves left (yawing right)
    const steerAssistEngaged = Math.abs(steeringSlip) > cfg.steering_slip_assist && v.speed > 5.0;

    if (steerInput < v.steering_amount) {
      if (!steerAssistEngaged || steeringSlip > 0.0) {
        v.steering_amount -= steerRate * dt;
        if (steerInput > v.steering_amount) v.steering_amount = steerInput;
      } else {
        v.steering_amount += steerRate * dt;
        if (v.steering_amount > 0.0) v.steering_amount = 0.0;
      }
    } else if (steerInput > v.steering_amount) {
      if (!steerAssistEngaged || steeringSlip < 0.0) {
        v.steering_amount += steerRate * dt;
        if (steerInput < v.steering_amount) v.steering_amount = steerInput;
      } else {
        v.steering_amount -= steerRate * dt;
        if (v.steering_amount < 0.0) v.steering_amount = 0.0;
      }
    }

    const steerAdj = Math.pow(Math.abs(v.steering_amount), cfg.steering_exponent) * sign(v.steering_amount);

    // GEVP countersteer assist: steers into the slide based on lateral velocity angle
    // Delta Drive: vl > 0 means sliding LEFT, so countersteer should steer LEFT (+)
    let steerCorr = 0.0;
    if (v.vf > 2.5 && v.speed > 3.0) {
      const latRatio = clamp(v.vl / v.speed, -1.0, 1.0);
      const slipAngle = clamp(Math.asin(latRatio), -maxA, maxA);
      steerCorr = ((1.0 - Math.abs(steerAdj)) * slipAngle * cfg.countersteer_assist) / Math.max(0.25, maxA);
    }

    // Prevent countersteer assist from locking against strong driver input
    if (sign(steerAdj + steerCorr) !== sign(steerInput) && Math.abs(steerInput) > 0.65) {
      v.steer_correction_amount = clamp(v.steer_correction_amount - cfg.steering_speed * dt, 0.0, 1.0);
    } else {
      v.steer_correction_amount = clamp(v.steer_correction_amount + cfg.steering_speed * dt, 0.0, 1.0);
    }
    steerCorr *= v.steer_correction_amount;

    const totalNorm = clamp(steerAdj + steerCorr, -1.0, 1.0);
    v.true_steering_amount = totalNorm * maxA;

    // Ackermann wheel angles: wheel.gd steer() formula
    for (let i = 0; i < 4; i++) {
      const w = v.wheels[i];
      const inp = totalNorm * w.steering_ratio;
      w.steer_angle = maxA * (inp + (1.0 - Math.cos(inp * 0.5 * Math.PI)) * w.ackermann) + w.toe;
    }
    v.steer_left = v.wheels[0].steer_angle;
    v.steer_right = v.wheels[1].steer_angle;
  }

  // Port of GEVP vehicle.gd automatic shift logic using ideal + real wheel spin
  function requestShift(v, count) {
    if (v.is_shifting) return;
    const target = v.current_gear + count;
    if (target <= v.cfg.gear_ratios.length && target >= -1) {
      if (v.current_gear === 0 || target === -1 || v.current_gear === -1) {
        completeShift(v, target);
      } else {
        v.requested_gear = target;
        v.complete_shift_delta_time = v.delta_time + v.cfg.shift_time;
        v.is_shifting = true;
        v.is_up_shifting = count > 0;
        if (count > 0) v.just_shifted_up = true;
      }
    }
  }

  function completeShift(v, targetGear) {
    const req = targetGear !== undefined ? targetGear : v.requested_gear;
    if (req > 0 && req < v.current_gear && v.current_gear > 0) {
      const idealSpin = Math.abs(v.vf) / Math.max(0.15, v.average_drive_wheel_radius);
      const reqRpm = v.cfg.gear_ratios[req - 1] * v.cfg.final_drive * idealSpin * ANGULAR_VELOCITY_TO_RPM;
      v.motor_rpm = clamp(lerp(v.motor_rpm, reqRpm, 0.5), v.cfg.idle_rpm, v.cfg.max_rpm);
    }
    v.current_gear = req;
    v.requested_gear = req;
    v.last_shift_delta_time = v.delta_time;
    v.is_shifting = false;
    v.is_up_shifting = false;
  }

  function processTransmission(v, wantReverse, isParked) {
    const cfg = v.cfg;
    v.just_shifted_up = false;
    if (isParked) {
      v.is_shifting = false;
      v.current_gear = 1;
      v.requested_gear = 1;
      return;
    }
    if (v.is_shifting) {
      if (v.delta_time >= v.complete_shift_delta_time) {
        completeShift(v);
      }
      return;
    }

    if (wantReverse) {
      if (v.current_gear !== -1 && (v.vf < 0.8 || v.speed < 1.0)) {
        completeShift(v, -1);
      }
      return;
    } else if (v.current_gear === -1 && (v.vf > -0.8 || v.speed < 1.0)) {
      completeShift(v, 1);
      return;
    }

    if (v.current_gear < 1) {
      completeShift(v, 1);
      return;
    }

    const idealWheelSpin = Math.max(0.0, v.vf) / Math.max(0.15, v.average_drive_wheel_radius);
    const drvSpin = Math.max(0.0, getDrivetrainSpin(v));
    const curRatio = getGearRatio(cfg, v.current_gear);
    const currentIdealRpm = curRatio * idealWheelSpin * ANGULAR_VELOCITY_TO_RPM;
    const currentRealRpm = curRatio * drvSpin * ANGULAR_VELOCITY_TO_RPM;
    const upshiftThresh = cfg.max_rpm * (v.throttle_amount > 0.55 ? 0.94 : 0.72);
    const sinceShift = v.delta_time - v.last_shift_delta_time;

    if (v.current_gear < cfg.gear_ratios.length && sinceShift > cfg.shift_time * 1.1) {
      // Shift up only when ideal RPM supports it (prevents instant upshifts during wheelspin!)
      if (currentIdealRpm > upshiftThresh || (currentIdealRpm > cfg.max_rpm * 0.78 && currentRealRpm > cfg.max_rpm * 0.98)) {
        requestShift(v, 1);
        return;
      }
    }
    if (v.current_gear > 1 && sinceShift > cfg.shift_time * 1.1) {
      const prevRatio = getGearRatio(cfg, v.current_gear - 1);
      const prevGearRpm = prevRatio * Math.max(drvSpin, idealWheelSpin) * ANGULAR_VELOCITY_TO_RPM;
      const downshiftThresh = v.throttle_amount > 0.75 ? 0.74 * cfg.max_rpm : 0.42 * cfg.max_rpm;
      if (prevGearRpm < downshiftThresh) {
        requestShift(v, -1);
      }
    }
  }

  // Continuous physical Brush/Fiala tire model with adhesion -> peak -> sliding decay,
  // load sensitivity, wet hydroplaning, and anisotropic combined-slip friction ellipse.
  function computeBrushTireForces(w, vwFwd, vwLat, fz, isBraking, dt, wet) {
    const speed = Math.hypot(vwFwd, vwLat);
    if (fz <= 1.0) {
      w.slip_x = 0.0;
      w.slip_y = 0.0;
      w.force_x = 0.0;
      w.force_y = 0.0;
      w.limit_spin = false;
      return { fx: 0.0, fy: 0.0, slipMag: 0.0, kappa: 0.0, alpha: 0.0 };
    }

    // Lateral slip angle (alpha)
    const vRefLat = Math.max(2.0, Math.abs(vwFwd));
    const alpha = Math.atan2(vwLat, vRefLat);
    w.slip_x = alpha;

    // Longitudinal slip ratio (kappa)
    const wheelVel = w.spin * w.tire_radius;
    const vRefLon = Math.max(2.4, Math.abs(vwFwd));
    const kappa = clamp((wheelVel - vwFwd) / vRefLon, -1.2, 1.8);
    w.slip_y = Math.abs(kappa);
    w.spin_velocity_diff = wheelVel - vwFwd;

    // High-speed wet hydroplaning smoothly reduces peak friction above ~58 km/h
    const wetAmt = clamp(wet || 0.0, 0.0, 1.0);
    const hydroFactor = 1.0 - wetAmt * 0.28 * clamp((Math.abs(vwFwd) - 16.0) / 38.0, 0.0, 1.0);

    // GEVP load-sensitive friction
    const frictionRaw = w.current_cof * hydroFactor * fz - fz / Math.max(2.0, w.tire_width * w.contact_patch * 0.2);
    const friction = Math.max(0.14 * fz, frictionRaw);

    // Extra longitudinal grip blend when braking past peak slip
    let brakingHelp = 1.0;
    if (isBraking && kappa < -0.22) {
      brakingHelp = 1.0 + (w.braking_grip_multiplier - 1.0) * clamp((Math.abs(kappa) - 0.22) / 0.78, 0.0, 1.0);
    }

    // Anisotropic peak friction limits
    const maxLon = friction * w.current_longitudinal_grip_ratio * brakingHelp * 1.15;
    const maxLat = friction * 0.72 * (1.0 + Math.min(0.28, Math.abs(alpha) * w.current_lateral_grip_assist));

    // Normalized brush slip coordinates scaled by tire compound/surface stiffness
    const stiffFactor = clamp(Math.sqrt(Math.max(0.2, w.current_tire_stiffness / 10000000.0)), 0.58, 1.38);
    const kappaPeak = clamp(0.155 / stiffFactor, 0.12, 0.24);
    const alphaPeak = clamp(0.165 / stiffFactor, 0.125, 0.26);
    w.kappa_peak = kappaPeak;
    const sxNorm = kappa / kappaPeak;
    const syNorm = Math.tan(alpha) / Math.tan(alphaPeak);
    const sigma = Math.hypot(sxNorm, syNorm);

    // Classical C1-continuous Brush adhesion curve:
    //   u in [0..1]: fNorm = 1 - (1 - u)^3   (linear elastic near 0, zero slope at peak u=1)
    //   u > 1:       smooth exponential decay from peak (1.0) to kinetic grip ratio (muKin)
    // Recovery follows the exact same continuous curve when slip eases.
    const u = sigma / 1.95;
    const muKin = w.surface_type === 'Grass' ? 0.96 : w.surface_type === 'Dirt' ? 0.94 : 0.92;
    let fNorm = 0.0;
    if (u <= 1.0) {
      const om = 1.0 - u;
      fNorm = 1.0 - om * om * om;
    } else {
      fNorm = muKin + (1.0 - muKin) * Math.exp(-(u - 1.0) * 0.95);
    }

    // Direction on the anisotropic friction ellipse (guarantees (fx/maxLon)^2 + (fy/maxLat)^2 = fNorm^2 <= 1)
    let fx = 0.0;
    let fy = 0.0;
    if (sigma > 1e-6) {
      const invSigma = 1.0 / sigma;
      fx = maxLon * fNorm * (sxNorm * invSigma);
      fy = -maxLat * fNorm * (syNorm * invSigma);
    }

    // GEVP rolling resistance (wheel.gd process_rolling_resistance)
    const rrc = 0.005 + 0.5 * (0.01 + 0.0095 * Math.pow(vwFwd * 0.036, 2));
    const fRoll = rrc * fz * w.current_rolling_resistance;
    if (speed > 0.05) {
      fx -= fRoll * sign(vwFwd);
    }

    // Guard lateral impulse so low-speed dt doesn't reverse lateral velocity
    const maxLatImp = (Math.abs(vwLat) * w.mass_over_wheel) / Math.max(1e-4, dt);
    if (Math.abs(fy) > maxLatImp) {
      fy = maxLatImp * sign(fy);
    }

    w.force_x = fy; // lateral in wheel frame
    w.force_y = fx; // longitudinal in wheel frame
    w.limit_spin = Math.abs(kappa) > kappaPeak * 1.2;

    return {
      fx,
      fy,
      slipMag: Math.min(1.0, Math.hypot(Math.abs(alpha) / 0.38, Math.abs(kappa) / 0.45) * 0.85),
      kappa,
      alpha,
    };
  }

  /**
   * Main fixed-timestep step function (matches GEVP vehicle.gd _physics_process).
   *
   * @param {object} v - GEVP vehicle state created by createGEVPVehicle()
   * @param {number} dt - timestep in seconds (recommended 1/120 s)
   * @param {object} inp - { thr: [-1..1], steer: [-1..1], hb: bool, park: bool,
   *                         surfaces: ['Road'|'Dirt'|'Grass', ...], wet: 0..1, air: bool,
   *                         engineOn: bool, fuel: 0..1,
   *                         wheelGroundY: [y0,y1,y2,y3]|null, bumpImpulse: number }
   */
  function stepGEVPVehicle(v, dt, inp) {
    // True zero/negative/non-finite dt is a strict no-op (never advances simulation time or state)
    if (!Number.isFinite(dt) || dt <= 0.0) {
      return {
        slip: v._last_slip.slice(),
        load: v._last_load.slice(),
        kappa: v._last_kappa.slice(),
        isRev: v.current_gear === -1,
        gas: v.throttle_amount,
        brkCmd: v.brake_amount,
        heave: v.heave,
        wheelOffY: v.wheel_offset_y.slice(),
        landingImpulse: 0.0,
      };
    }
    const safeDt = clamp(dt, 0.0005, 0.05);
    const cfg = v.cfg;
    v.delta_time += safeDt;

    const inObj = inp || {};
    const thrIn = clamp(inObj.thr || 0.0, -1.0, 1.0);
    const steerIn = clamp(inObj.steer || 0.0, -1.0, 1.0);
    const hb = !!inObj.hb;
    const pk = !!inObj.park;
    const air = !!inObj.air;
    const engineOn = inObj.engineOn !== false && (inObj.fuel === undefined || inObj.fuel > 0);
    const wet = clamp(inObj.wet || 0.0, 0.0, 1.0);
    const surfaces = inObj.surfaces || ['Road', 'Road', 'Road', 'Road'];
    const wheelGroundY = Array.isArray(inObj.wheelGroundY) && inObj.wheelGroundY.length === 4 ? inObj.wheelGroundY : null;
    const bumpImpulse = Number.isFinite(inObj.bumpImpulse) ? clamp(inObj.bumpImpulse, -12.0, 12.0) : 0.0;

    v.speed = Math.hypot(v.vf, v.vl);

    // Determine forward / brake / reverse intention (GEVP vehicle_controllergd.gd)
    let wantRev = false;
    let rawGas = 0.0;
    let rawBrake = 0.0;
    if (thrIn < 0.0) {
      if (!engineOn) {
        rawBrake = -thrIn;
        v.revHoldT = 0.0;
      } else if (v.vf > 0.35) {
        rawBrake = -thrIn;
        v.revHoldT = 0.0;
      } else if (v.vf > -0.25) {
        v.revHoldT += safeDt;
        if (v.revHoldT >= 0.16) {
          wantRev = true;
          rawGas = -thrIn;
        } else {
          rawBrake = -thrIn;
        }
      } else {
        wantRev = true;
        rawGas = -thrIn;
        v.revHoldT = 0.2;
      }
    } else {
      v.revHoldT = 0.0;
      if (thrIn > 0.0) {
        if (v.vf < -0.35) {
          rawBrake = thrIn;
        } else {
          rawGas = thrIn;
        }
      }
    }
    if (!engineOn) rawGas = 0.0;

    // Surface updates per wheel
    for (let i = 0; i < 4; i++) {
      const w = v.wheels[i];
      const sf = surfaces[i] || 'Road';
      w.surface_type = sf;
      const sp = getWheelSurfaceProps(cfg, sf, cfg.tire_mu_scale, wet);
      w.current_cof = sp.cof;
      w.current_tire_stiffness = sp.stiffness;
      w.current_rolling_resistance = sp.rolling_resistance;
      w.current_lateral_grip_assist = sp.lateral_grip_assist;
      w.current_longitudinal_grip_ratio = sp.longitudinal_grip_ratio;
    }

    // Smooth brake & handbrake inputs (GEVP process_braking)
    if (rawBrake < v.brake_amount) {
      v.brake_amount = Math.max(rawBrake, v.brake_amount - cfg.braking_speed * safeDt);
    } else {
      v.brake_amount = Math.min(rawBrake, v.brake_amount + cfg.braking_speed * safeDt);
    }
    v.handbrake_amount = hb ? 1.0 : 0.0;
    v.is_braking = v.brake_amount > 0.02 || hb || pk;
    v.brake_force = v.brake_amount * v.max_brake_force;
    v.handbrake_force = v.handbrake_amount * v.max_handbrake_force;

    // Parked halt check
    if (pk && v.speed < 0.55 && rawGas < 0.05) {
      v.vf = 0.0;
      v.vl = 0.0;
      v.yaw_rate = 0.0;
      v.speed = 0.0;
      v.ax = 0.0;
      v.ay = 0.0;
      v.throttle_amount = 0.0;
      v.motor_rpm = lerp(v.motor_rpm, cfg.idle_rpm, clamp(safeDt * 8.0, 0.0, 1.0));
      v.current_gear = 1;
      v.is_shifting = false;
      v.just_shifted_up = false;
      v.abs_active = false;
      v.tcs_active = false;
      v.stability_active = false;
      for (let i = 0; i < 4; i++) {
        v.wheels[i].spin = 0.0;
        v.wheels[i].slip_x = 0.0;
        v.wheels[i].slip_y = 0.0;
        v.wheels[i].force_x = 0.0;
        v.wheels[i].force_y = 0.0;
        v.wheels[i].abs_triggered = false;
      }
      return {
        slip: [0, 0, 0, 0],
        load: [0.25, 0.25, 0.25, 0.25],
        kappa: [0, 0, 0, 0],
        isRev: false,
        gas: 0,
        brkCmd: rawBrake,
        heave: v.heave,
        wheelOffY: v.wheel_offset_y.slice(),
        landingImpulse: 0.0,
      };
    }

    // Steering (GEVP process_steering)
    processSteering(v, steerIn, safeDt);

    // Throttle smoothing (GEVP process_throttle)
    const thrDelta = cfg.throttle_speed * safeDt;
    if (rawGas < v.throttle_amount) {
      v.throttle_amount = Math.max(rawGas, v.throttle_amount - thrDelta);
    } else {
      v.throttle_amount = Math.min(rawGas, v.throttle_amount + thrDelta);
    }
    const effThrottle = (v.motor_is_redline || v.is_shifting) ? 0.0 : v.throttle_amount;

    // Transmission (GEVP process_transmission)
    processTransmission(v, wantRev, pk);

    // Motor RPM & Torque curve (GEVP process_motor + Delta Drive engine curves)
    const gearRatio = getGearRatio(cfg, v.current_gear);
    const absRatio = Math.max(0.5, Math.abs(gearRatio));
    const drvSpin = getDrivetrainSpin(v);
    const wheelRpm = Math.abs(drvSpin) * absRatio * ANGULAR_VELOCITY_TO_RPM;

    if (v.need_clutch || v.is_shifting) {
      v.clutch_amount = 1.0;
    } else {
      v.clutch_amount = 0.0;
    }

    const launchTargetRpm = effThrottle > 0.05 && v.speed < 8.0
      ? Math.max(cfg.idle_rpm + effThrottle * (cfg.clutch_out_rpm - cfg.idle_rpm + 600), wheelRpm)
      : Math.max(cfg.idle_rpm, wheelRpm);
    const freeRevRpm = pk && v.speed < 1.5 ? cfg.idle_rpm + rawGas * (cfg.max_rpm - cfg.idle_rpm) : launchTargetRpm;
    v.motor_rpm = clamp(lerp(v.motor_rpm, freeRevRpm, clamp(safeDt * (effThrottle > 0.05 ? 14.0 : 8.0), 0.0, 1.0)), cfg.idle_rpm, cfg.max_rpm * 1.03);
    v.motor_is_redline = v.motor_rpm >= cfg.max_rpm * 1.015;
    v.need_clutch = v.motor_rpm < cfg.idle_rpm + 120.0 && v.speed < 2.0;

    let engTq = effThrottle > 0.01 ? getTorqueAtRpm(v, v.motor_rpm) * effThrottle : 0.0;
    const dragTq = v.motor_rpm * cfg.motor_drag;
    if (effThrottle < 0.05 && v.speed > 1.5) {
      engTq = -Math.min(cfg.max_torque * 0.22, dragTq + cfg.motor_brake);
    }
    const shiftCut = v.is_shifting ? 0.12 : 1.0;
    v.torque_output = engTq * shiftCut;

    // Traction Control (TCS)
    v.tcs_active = false;
    if (cfg.tcs_enabled && effThrottle > 0.08 && !air) {
      let maxDrvSlip = 0.0;
      for (let i = 0; i < 4; i++) {
        if (v.wheels[i].is_driven) {
          maxDrvSlip = Math.max(maxDrvSlip, v.wheels[i].slip_y);
        }
      }
      if (maxDrvSlip > 0.18) {
        const cut = clamp(1.0 - (maxDrvSlip - 0.18) * 1.15, 0.35, 1.0);
        v.torque_output *= cut;
        v.tcs_active = true;
      }
    }

    // Variable torque split (GEVP process_drive)
    if (cfg.variable_torque_split) {
      let anySlipping = false;
      for (let i = 0; i < 4; i++) {
        if (v.wheels[i].is_driven && v.wheels[i].limit_spin) {
          anySlipping = true;
          break;
        }
      }
      const rate = safeDt / Math.max(0.1, cfg.variable_split_speed);
      v.current_torque_split = clamp(v.current_torque_split + (anySlipping && effThrottle > 0.1 ? rate : -rate), 0.0, 1.0);
    } else {
      v.current_torque_split = 0.0;
    }
    v.true_torque_split = lerp(cfg.front_torque_split, cfg.front_variable_split, v.current_torque_split);

    // 4-corner rigid-body sprung suspension simulation (heave, pitch, roll + velocities)
    const mass = cfg.vehicle_mass;
    const L = cfg.wheel_base;
    const tr = cfg.track_width;
    const halfT = tr * 0.5;
    const wf = cfg.front_weight_distribution;
    const lr = L * wf;
    const lf = L * (1.0 - wf);
    const cgH = cfg.cg_height;

    const vSq = v.vf * v.vf + v.vl * v.vl;
    const dfF = 0.5 * cfg.air_density * cfg.clF * vSq;
    const dfR = 0.5 * cfg.air_density * cfg.clR * vSq;
    const axL = clamp(v.ax, -18.0, 18.0);
    const ayL = clamp(v.ay, -18.0, 18.0);

    // Corner coordinates in car body frame: (+x left, +z forward)
    const xC0 = halfT, xC1 = -halfT;
    const fz = v._fz;
    const loadNorm = v._loadNorm;
    v.landing_impulse = 0.0;

    // Detect airborne -> ground landing impact and curb/bump vertical impulse
    if (v.was_air && !air && bumpImpulse < -0.1) {
      v.v_heave = clamp(v.v_heave + bumpImpulse * 0.72, -6.0, 4.0);
      v.landing_impulse = Math.abs(bumpImpulse);
    } else if (!air && Math.abs(bumpImpulse) > 0.05) {
      v.v_heave = clamp(v.v_heave + bumpImpulse * 0.35, -3.5, 3.5);
    }
    v.was_air = air;

    const gY = v._gY;
    const vG = v._vG;
    const compM = v._compM;
    const compVelM = v._compVelM;
    const fSpringDamp = v._fSD;
    for (let i = 0; i < 4; i++) {
      const targetG = wheelGroundY ? clamp(wheelGroundY[i], -0.25, 0.25) : 0.0;
      gY[i] = targetG;
      vG[i] = clamp((targetG - v.wheel_ground_y[i]) / safeDt, -3.0, 3.0);
      v.wheel_ground_y[i] = targetG;
    }

    if (!air) {
      // Step 1: Compute per-corner spring compression, bump-stop, and asymmetric slow/fast damping
      for (let i = 0; i < 4; i++) {
        const w = v.wheels[i];
        const isF = i < 2;
        const restRatio = isF ? cfg.front_resting_ratio : cfg.rear_resting_ratio;
        const dampRatio = isF ? cfg.front_damping_ratio : cfg.rear_damping_ratio;
        const bm = isF ? cfg.front_bump_damp_multiplier : cfg.rear_bump_damp_multiplier;
        const rm = isF ? cfg.front_rebound_damp_multiplier : cfg.rear_rebound_damp_multiplier;
        const cStat = w.spring_length * restRatio;
        const kNm = w.spring_rate * 1000.0;

        const zCorner = isF ? lf : -lr;
        const xCorner = (i === 0 || i === 2) ? xC0 : xC1;
        const yBody = v.heave + zCorner * v.pitch + xCorner * v.roll;
        const vBody = v.v_heave + zCorner * v.w_pitch + xCorner * v.w_roll;
        const comp = cStat + gY[i] - yBody;
        const compVel = vG[i] - vBody;
        compM[i] = comp;
        compVelM[i] = compVel;

        let fSp = 0.0;
        let fDp = 0.0;
        if (comp > 0.0) {
          if (comp <= w.spring_length) {
            fSp = kNm * comp;
          } else {
            // Progressive rubber bump-stop prevents chassis bottom-out inversion
            fSp = kNm * w.spring_length + kNm * 4.5 * (comp - w.spring_length);
          }
          // SI critical damping (N*s/m) with GEVP slow/fast bump & rebound split
          const cCrit = 2.0 * Math.sqrt(Math.max(1.0, kNm * w.mass_over_wheel));
          const cSlowB = cCrit * dampRatio * bm;
          const cSlowR = cCrit * dampRatio * rm;
          const cFastB = cSlowB * 0.5;
          const cFastR = cSlowR * 0.5;
          const vThresh = w.fast_damp_threshold * 0.001; // mm/s -> m/s (0.127 m/s)
          if (compVel >= 0.0) {
            fDp = compVel > vThresh
              ? (compVel - vThresh) * cFastB + vThresh * cSlowB
              : compVel * cSlowB;
          } else {
            fDp = compVel < -vThresh
              ? (compVel + vThresh) * cFastR - vThresh * cSlowR
              : compVel * cSlowR;
          }
        }
        w.damping_force = fDp;
        fSpringDamp[i] = fSp + fDp;
      }

      // Step 2: Antiroll bar coupling per axle (cancels in heave, adds roll stiffness)
      const fArbForce = v._fArb;
      for (let a = 0; a < 2; a++) {
        const iL = a * 2;
        const iR = iL + 1;
        const arbK = v.wheels[iL].antiroll * 1000.0;
        const diff = compM[iL] - compM[iR];
        const arbF = arbK * diff;
        fArbForce[iL] = arbF;
        fArbForce[iR] = -arbF;
        v.wheels[iL].antiroll_force = arbF;
        v.wheels[iR].antiroll_force = -arbF;
      }

      // Step 3: Net corner normal forces, heave force, pitch & roll torques
      let sumCornerF = 0.0;
      let mPitch = 0.0;
      let mRoll = 0.0;
      let sumFz = 0.0;
      for (let i = 0; i < 4; i++) {
        const fc = Math.max(0.0, fSpringDamp[i] + fArbForce[i]);
        const w = v.wheels[i];
        const zCorner = i < 2 ? lf : -lr;
        const xCorner = (i === 0 || i === 2) ? xC0 : xC1;
        w.spring_force = fc;
        fz[i] = Math.max(80.0, fc);
        sumFz += fz[i];
        sumCornerF += fc;
        mPitch += zCorner * fc;
        mRoll += xCorner * fc;

        const cClamped = clamp(compM[i], 0.0, w.spring_length);
        w.previous_compression = cClamped * 1000.0;
        w.spring_current_length = w.spring_length - cClamped;
      }
      v.spring_force_total = sumCornerF;

      // Inertial weight-transfer moments + aerodynamic downforce
      const netFz = sumCornerF - mass * GRAVITY - dfF - dfR;
      const netMPitch = mPitch + mass * axL * cgH - (lf * dfF - lr * dfR);
      const netMRoll = mRoll + mass * ayL * cgH;

      // Semi-implicit Euler integration of rigid-body sprung mass DOFs
      v.v_heave = clamp(v.v_heave + (netFz / mass) * safeDt, -6.0, 6.0);
      v.w_pitch = clamp(v.w_pitch + (netMPitch / v.I_pitch) * safeDt, -3.5, 3.5);
      v.w_roll = clamp(v.w_roll + (netMRoll / v.I_roll) * safeDt, -4.0, 4.0);

      v.heave += v.v_heave * safeDt;
      v.pitch += v.w_pitch * safeDt;
      v.roll += v.w_roll * safeDt;

      // Bump-stop travel limits with velocity bleed
      if (v.heave < -0.095) { v.heave = -0.095; if (v.v_heave < 0) v.v_heave *= -0.15; }
      if (v.heave > 0.13) { v.heave = 0.13; if (v.v_heave > 0) v.v_heave *= -0.15; }
      if (v.pitch < -0.085) { v.pitch = -0.085; if (v.w_pitch < 0) v.w_pitch *= -0.15; }
      if (v.pitch > 0.085) { v.pitch = 0.085; if (v.w_pitch > 0) v.w_pitch *= -0.15; }
      if (v.roll < -0.11) { v.roll = -0.11; if (v.w_roll < 0) v.w_roll *= -0.15; }
      if (v.roll > 0.11) { v.roll = 0.11; if (v.w_roll > 0) v.w_roll *= -0.15; }

      if (!Number.isFinite(v.heave)) { v.heave = 0.0; v.v_heave = 0.0; }
      if (!Number.isFinite(v.pitch)) { v.pitch = 0.0; v.w_pitch = 0.0; }
      if (!Number.isFinite(v.roll)) { v.roll = 0.0; v.w_roll = 0.0; }

      const invSumFz = sumFz > 0.0 ? 1.0 / sumFz : 0.25;
      for (let i = 0; i < 4; i++) {
        loadNorm[i] = fz[i] * invSumFz;
        const w = v.wheels[i];
        const zCorner = i < 2 ? lf : -lr;
        const xCorner = (i === 0 || i === 2) ? xC0 : xC1;
        const yBody = v.heave + zCorner * v.pitch + xCorner * v.roll;
        v.wheel_offset_y[i] = clamp(gY[i] - yBody, -w.spring_length * 0.65, w.spring_length * 0.75);
      }
      v.front_axle.suspension_compression_left = v.wheels[0].previous_compression;
      v.front_axle.suspension_compression_right = v.wheels[1].previous_compression;
      v.rear_axle.suspension_compression_left = v.wheels[2].previous_compression;
      v.rear_axle.suspension_compression_right = v.wheels[3].previous_compression;
    } else {
      // Airborne: zero normal force, wheels droop smoothly toward full spring extension
      v.spring_force_total = 0.0;
      const dampAir = Math.exp(-3.5 * safeDt);
      v.v_heave *= dampAir;
      v.w_pitch *= dampAir;
      v.w_roll *= dampAir;
      v.heave = lerp(v.heave, 0.025, clamp(safeDt * 4.0, 0.0, 1.0));
      v.pitch = lerp(v.pitch, 0.0, clamp(safeDt * 3.0, 0.0, 1.0));
      v.roll = lerp(v.roll, 0.0, clamp(safeDt * 3.0, 0.0, 1.0));
      for (let i = 0; i < 4; i++) {
        const w = v.wheels[i];
        w.spring_force = 0.0;
        w.damping_force = 0.0;
        w.antiroll_force = 0.0;
        w.previous_compression = 0.0;
        w.spring_current_length = w.spring_length;
        v.wheel_offset_y[i] = lerp(v.wheel_offset_y[i], -w.spring_length * 0.55, clamp(safeDt * 8.0, 0.0, 1.0));
        loadNorm[i] = 0.0;
      }
    }

    // Total axle drive torque (with ~90% drivetrain efficiency)
    const totalAxleTorque = (pk && v.speed < 1.5) ? 0.0 : v.torque_output * gearRatio * 0.90;
    const fTorque = totalAxleTorque * v.true_torque_split;
    const rTorque = totalAxleTorque * (1.0 - v.true_torque_split);

    // Per-axle differential lock & torque vectoring (GEVP process_axle_drive)
    const wheelDriveTq = v._wheelDriveTq;
    wheelDriveTq[0] = wheelDriveTq[1] = wheelDriveTq[2] = wheelDriveTq[3] = 0.0;
    for (let a = 0; a < 2; a++) {
      const axle = v.axles[a];
      const baseTq = a === 0 ? fTorque : rTorque;
      if (!axle.is_drive_axle) continue;
      let split = 0.5;
      if (axle.differential_lock_torque >= 0.0 && Math.abs(baseTq) > axle.differential_lock_torque) {
        // Torque vectoring transfers torque toward outer wheel during turns
        split = clamp(0.5 + axle.torque_vectoring * -steerIn, 0.25, 0.75);
        // Couple wheel speeds proportionally (prevents single-wheel spinout)
        const avgSpin = 0.5 * (axle.wheels[0].spin + axle.wheels[1].spin);
        const lockBlend = clamp((Math.abs(baseTq) - axle.differential_lock_torque) / 250.0, 0.0, 0.85);
        axle.wheels[0].spin = lerp(axle.wheels[0].spin, avgSpin * (1.0 + (split - 0.5) * 0.25), lockBlend);
        axle.wheels[1].spin = lerp(axle.wheels[1].spin, avgSpin * (1.0 - (split - 0.5) * 0.25), lockBlend);
      }
      const idx0 = a * 2;
      wheelDriveTq[idx0] = baseTq * split;
      wheelDriveTq[idx0 + 1] = baseTq * (1.0 - split);
    }

    // Tire forces + semi-implicit wheel spin update + ABS pulse (GEVP wheel.gd)
    let sumFx = 0.0;
    let sumFy = 0.0;
    let sumMz = 0.0;
    let absTrig = false;
    const slipOut = v._slipOut;
    const kappaOut = v._kappaOut;
    slipOut[0] = slipOut[1] = slipOut[2] = slipOut[3] = 0.0;
    kappaOut[0] = kappaOut[1] = kappaOut[2] = kappaOut[3] = 0.0;

    for (let i = 0; i < 4; i++) {
      const w = v.wheels[i];
      const isF = i < 2;
      const a = isF ? lf : -lr;
      const b = ((i === 0 || i === 2) ? 1 : -1) * halfT;
      const delta = w.steer_angle;
      const cd = Math.cos(delta);
      const sd = Math.sin(delta);
      const uCar = v.vf - v.yaw_rate * b;
      const vCar = v.vl + v.yaw_rate * a;
      const vwFwd = uCar * cd + vCar * sd;
      const vwLat = -uCar * sd + vCar * cd;
      w.local_vx = vwLat;
      w.local_vz = vwFwd;

      if (air) {
        w.force_x = 0.0;
        w.force_y = 0.0;
        w.slip_x = 0.0;
        w.slip_y = 0.0;
        w.spin -= sign(w.spin) * safeDt * 2.0 / Math.max(0.2, w.wheel_moment);
        continue;
      }

      const tireRes = computeBrushTireForces(w, vwFwd, vwLat, fz[i], v.is_braking, safeDt, wet);
      let fxTire = tireRes.fx;
      let fyTire = tireRes.fy;

      // Handbrake drops rear lateral grip sharply so drift entries feel crisp
      if (hb && !isF) {
        fyTire *= 0.34;
      }

      // Compute wheel brake torque with GEVP ABS pulse timer
      const axle = isF ? v.front_axle : v.rear_axle;
      let brkTq = v.brake_amount > 0.01 ? v.brake_force * 0.5 * axle.brake_bias * 2.15 : 0.0;
      if (pk) brkTq += (isF ? 2800.0 : 3400.0);
      if (hb && !isF) {
        brkTq = Math.max(brkTq, v.handbrake_force);
        wheelDriveTq[i] = 0.0;
      }

      const allowAbs = cfg.abs_enabled && v.brake_amount > 0.1 && !(hb && !isF) && !pk && vwFwd > 1.2;
      w.abs_triggered = false;
      if (allowAbs) {
        if (w.abs_enable_time > v.delta_time) {
          brkTq *= 0.15;
          w.abs_triggered = true;
          absTrig = true;
        } else if (Math.abs(w.spin) > 5.0 && (w.spin * w.tire_radius - vwFwd) < -2.2) {
          w.abs_enable_time = v.delta_time + w.abs_pulse_time;
          brkTq *= 0.15;
          w.abs_triggered = true;
          absTrig = true;
        }
      }

      // Low-speed brake hold prevents rolling creep
      if (Math.abs(vwFwd) < 1.5 && effThrottle < 0.05 && (v.brake_amount > 0.1 || hb || pk)) {
        const fHold = clamp(-vwFwd * mass * 6.0, -fz[i] * w.current_cof * 0.8, fz[i] * w.current_cof * 0.8);
        fxTire = fHold;
      }

      // Update wheel angular velocity with 4-substep semi-implicit integration against the real Brush tire curve.
      // Preserves exact torque transfer on high-grip Road with zero artificial damping or oscillation.
      const Iw = Math.max(1.2, w.wheel_moment + (w.is_driven ? 0.55 : 0.0));
      const tqDrv = w.is_driven ? wheelDriveTq[i] : 0.0;
      const omGnd = vwFwd / w.tire_radius;
      if (!w.is_driven && brkTq < 10.0) {
        // Free-rolling undriven wheel spins with the road surface; only real rolling resistance acts on the chassis
        w.spin = omGnd;
        const rrcFree = 0.005 + 0.5 * (0.01 + 0.0095 * Math.pow(vwFwd * 0.036, 2));
        const fRollFree = rrcFree * fz[i] * w.current_rolling_resistance;
        fxTire = Math.hypot(vwFwd, vwLat) > 0.05 ? -fRollFree * sign(vwFwd) : 0.0;
        w.force_y = fxTire;
        w.slip_y = 0.0;
        w.limit_spin = false;
      } else {
        const wSub = 4;
        const hW = safeDt / wSub;
        const frictionBase = Math.max(0.14 * fz[i], w.current_cof * fz[i] - fz[i] / Math.max(2.0, w.tire_width * w.contact_patch * 0.2));
        const maxLonApprox = frictionBase * w.current_longitudinal_grip_ratio * 1.15;
        const kp = w.kappa_peak || 0.14;
        const kt = (w.tire_radius * w.tire_radius * maxLonApprox * 3.0) / (Math.max(2.4, Math.abs(vwFwd)) * 1.95 * kp);
        let fxSum = 0.0;
        let fySum = 0.0;
        let omCur = w.spin;
        for (let s = 0; s < wSub; s++) {
          w.spin = omCur;
          const subRes = (s === 0) ? tireRes : computeBrushTireForces(w, vwFwd, vwLat, fz[i], v.is_braking, hW, wet);
          let fxS = subRes.fx;
          let fyS = subRes.fy;
          if (hb && !isF) fyS *= 0.34;
          if (Math.abs(vwFwd) < 1.5 && effThrottle < 0.05 && (v.brake_amount > 0.1 || hb || pk)) {
            fxS = clamp(-vwFwd * mass * 6.0, -fz[i] * w.current_cof * 0.8, fz[i] * w.current_cof * 0.8);
          }
          fxSum += fxS;
          fySum += fyS;
          const netTq = tqDrv - fxS * w.tire_radius;
          const effKt = (brkTq < 10.0) ? kt * 0.55 : kt * 0.35;
          let omNext = omCur + (netTq / (Iw + effKt * hW)) * hW;
          if (brkTq > 0.0) {
            const brkImp = (brkTq / Iw) * hW;
            if (Math.abs(omNext) <= brkImp && Math.abs(tqDrv) <= brkTq) {
              omNext = 0.0;
            } else if (Math.abs(omNext) > 1e-4) {
              const after = omNext - sign(omNext) * brkImp;
              omNext = (after * omNext <= 0 && Math.abs(tqDrv) <= brkTq) ? 0.0 : after;
            }
            if (allowAbs && omNext < omGnd * 0.82) {
              omNext = omGnd * 0.82;
              absTrig = true;
            }
            if (hb && !isF) omNext *= Math.exp(-26.0 * hW);
            if (v.brake_amount > 0.1 && vwFwd > 0.2 && omNext < 0.0) omNext = 0.0;
          }
          // Clamp driven wheel spin to engine redline
          if (w.is_driven && Math.abs(gearRatio) > 0.1) {
            const maxOm = (cfg.max_rpm * TAU / 60.0) / Math.abs(gearRatio);
            if (Math.abs(omNext) > maxOm) omNext = sign(omNext) * maxOm;
          }
          omCur = omNext;
        }
        w.spin = omCur;
        fxTire = fxSum / wSub;
        fyTire = fySum / wSub;
        w.force_x = fyTire;
        w.force_y = fxTire;
      }

      // Rotate wheel forces into car body frame
      const fxCar = fxTire * cd - fyTire * sd;
      const fyCar = fxTire * sd + fyTire * cd;
      sumFx += fxCar;
      sumFy += fyCar;
      sumMz += a * fyCar - b * fxCar;

      slipOut[i] = (v.speed < 0.25 && effThrottle < 0.05) ? 0.0 : tireRes.slipMag;
      kappaOut[i] = (v.speed < 0.25 && effThrottle < 0.05) ? 0.0 : Math.abs(tireRes.kappa);
    }
    v.abs_active = absTrig;

    // Aerodynamic drag (GEVP process_drag)
    const fDrag = -0.5 * cfg.air_density * cfg.cdA * v.vf * Math.abs(v.vf);
    const fLatDrag = -0.5 * cfg.air_density * 1.4 * v.vl * Math.abs(v.vl);
    sumFx += fDrag;
    sumFy += fLatDrag;

    // Stability torque (GEVP process_stability)
    v.stability_active = false;
    v.stability_yaw_torque = 0.0;
    if (cfg.enable_stability && !hb && v.vf > 4.0 && v.speed > 4.0) {
      const cosSlip = clamp(Math.abs(v.vf) / v.speed, 0.0, 1.0);
      const yawAngle = 1.0 - cosSlip;
      // Positive yaw_rate + negative vl = rotating left while sliding right (oversteer!)
      const isOversteer = sign(v.yaw_rate) === sign(-v.vl);
      if (yawAngle > cfg.stability_yaw_engage_angle && isOversteer && Math.abs(v.yaw_rate) > 0.35) {
        let stabTq = (yawAngle - cfg.stability_yaw_engage_angle) * cfg.stability_yaw_strength;
        stabTq *= cfg.inertia_y * clamp(Math.abs(v.yaw_rate) - 0.35, 0.0, 1.0);
        if (!air) stabTq *= cfg.stability_yaw_ground_multiplier;
        stabTq *= sign(v.vl); // opposes the yaw spinout
        sumMz += stabTq;
        v.stability_yaw_torque = stabTq;
        v.stability_active = true;
      }
    }

    // Integrate linear and angular velocities
    const axNew = sumFx / mass;
    const ayNew = sumFy / mass;
    v.ax = lerp(v.ax, axNew, clamp(safeDt * 18.0, 0.0, 1.0));
    v.ay = lerp(v.ay, ayNew, clamp(safeDt * 18.0, 0.0, 1.0));
    v.vf += axNew * safeDt;
    v.vl += ayNew * safeDt;
    v.yaw_rate += (sumMz / cfg.inertia_y) * safeDt;
    v.yaw_rate *= Math.exp(-0.45 * safeDt);
    v.yaw_rate = clamp(v.yaw_rate, -4.5, 4.5);

    // Dead-stop anti-creep & clean wheel halt when stopped without throttle
    if (Math.hypot(v.vf, v.vl) < 0.45 && rawGas < 0.05) {
      v.vf *= Math.exp(-18.0 * safeDt);
      v.vl *= Math.exp(-18.0 * safeDt);
      v.yaw_rate *= Math.exp(-20.0 * safeDt);
      for (let i = 0; i < 4; i++) v.wheels[i].spin *= Math.exp(-24.0 * safeDt);
      if (Math.hypot(v.vf, v.vl) < 0.14) {
        v.vf = 0.0;
        v.vl = 0.0;
        v.yaw_rate = 0.0;
        v.ax = 0.0;
        v.ay = 0.0;
        for (let i = 0; i < 4; i++) {
          v.wheels[i].spin = 0.0;
          slipOut[i] = 0.0;
          kappaOut[i] = 0.0;
        }
      }
    }

    // Final safety clamp against NaN / Infinity
    if (!Number.isFinite(v.vf)) v.vf = 0.0;
    if (!Number.isFinite(v.vl)) v.vl = 0.0;
    if (!Number.isFinite(v.yaw_rate)) v.yaw_rate = 0.0;
    v.speed = Math.hypot(v.vf, v.vl);

    const out = v._resOut;
    for (let i = 0; i < 4; i++) {
      v._last_slip[i] = slipOut[i];
      v._last_kappa[i] = kappaOut[i];
      v._last_load[i] = loadNorm[i];
      out.slip[i] = slipOut[i];
      out.load[i] = loadNorm[i];
      out.kappa[i] = kappaOut[i];
      out.wheelOffY[i] = v.wheel_offset_y[i];
    }
    out.isRev = v.current_gear === -1;
    out.gas = rawGas;
    out.brkCmd = rawBrake;
    out.heave = v.heave;
    out.landingImpulse = v.landing_impulse;
    return out;
  }

  return {
    GEVP_CURVES,
    GEVP_PRESETS,
    evalGodotCurve,
    calculateSpringRate,
    calculateDamping,
    createGEVPWheel,
    createGEVPVehicle,
    configureGEVPVehicle,
    resetGEVPVehicle,
    stepGEVPVehicle,
  };
});
