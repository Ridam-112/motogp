/**
 * 500 Hz Single-Track Motorcycle Dynamics Solver (`MotoGpDynamics`).
 *
 * Models authentic racing motorcycle handling on top of `VehiclePhysics`'s 2 kHz ground-contact, powertrain,
 * 2-node brakes, suspension, and multi-band tyre thermal solver:
 *
 * 1. **Speed-split steering & countersteering**:
 *    - Low speed (< ~22 km/h): bike stays nearly upright and turns directly via front fork steering (`steerForkRad`).
 *    - Mid-to-high speed (> ~22 km/h): rider input commands roll torque toward a speed- and grip-bounded lean angle;
 *      rolling into a corner initiates a realistic transient countersteer fork deflection before settling onto
 *      steady cornering equilibrium.
 * 2. **2nd-order roll dynamics & corner-exit recovery**:
 *    - `leanRad` and `leanRateRadS` integrate smoothly at fixed 500 Hz (`dt`) with speed-scaling wheel gyroscopic
 *      inertia and rake/trail self-centering torque so high-speed bikes feel rock-steady and never snap instantaneously.
 * 3. **Lean-coupled traction & lowside / highside crash physics**:
 *    - Deep lean limits available braking and acceleration traction along the Kamm circle. Excessive brake/throttle
 *      or off-track slip past peak tyre grip at steep lean triggers rear power-slides, front washouts (lowside), or
 *      snapback highsides. Crashed state cuts drive, drops the bike on its side, and applies tarmac slide drag.
 * 4. **Wheelie, stoppie & rider weight transfer**:
 *    - Real CoG/wheelbase pitch moments drive front wheelie lift and hard-braking rear stoppie lift while rider hips
 *      and torso shift laterally into corners and fore/aft between braking sit-up and straightline aero tuck.
 *
 * Sign conventions (matching F12026CarSim / Three.js):
 * - `+steerInput`: steer RIGHT (`-` LEFT)
 * - `+leanRad`: lean RIGHT (`-` LEFT)
 * - `+steerForkRad`: fork turned RIGHT (`-` LEFT)
 */

const DEG2RAD = Math.PI / 180;
const RAD2DEG = 180 / Math.PI;
const G = 9.81;

const clamp = (x: number, lo: number, hi: number): number => (x < lo ? lo : x > hi ? hi : x);
const smoothstep = (edge0: number, edge1: number, x: number): number => {
  if (x <= edge0) return 0;
  if (x >= edge1) return 1;
  const t = (x - edge0) / (edge1 - edge0);
  return t * t * (3 - 2 * t);
};

export interface MotoGpDynamicsParams {
  /** Maximum dry cornering lean angle (deg), e.g. 58 for MotoGP slicks, 52 for naked street-sport */
  maxLeanDeg: number;
  /** Maximum front fork lock angle at low speed (deg) */
  maxForkDeg: number;
  /** Roll moment of inertia (bike + rider around contact roll axis, kg*m^2) */
  rollInertiaKgM2: number;
  /** Steering head rake angle (deg, ~23.5-24.5 deg) */
  rakeDeg: number;
  /** Mechanical trail (m, ~0.095-0.105 m) */
  trailM: number;
  /** Lateral speed responsiveness factor (1.0 = superbike, 1.15 = nimble naked) */
  agilityScale: number;
  /** High-speed gyroscopic roll damping multiplier */
  gyroStabilityScale: number;
  /** Peak engine anti-wheelie assist aggressiveness (0..1; higher = stronger electronics) */
  antiWheelieAssist: number;
  /** Wheelbase (m) and CG height (m) for longitudinal weight transfer / wheelie / stoppie */
  wheelbaseM: number;
  cgHeightM: number;
  frontWeightFraction: number;
}

export const DEFAULT_MOTOGP_DYNAMICS_PARAMS: MotoGpDynamicsParams = {
  maxLeanDeg: 58,
  maxForkDeg: 26,
  rollInertiaKgM2: 34,
  rakeDeg: 24,
  trailM: 0.098,
  agilityScale: 1.0,
  gyroStabilityScale: 1.0,
  antiWheelieAssist: 0.72,
  wheelbaseM: 1.455,
  cgHeightM: 0.56,
  frontWeightFraction: 0.52,
};

export interface MotoGpDynamicsStepInput {
  dt: number;
  /** Raw driver steer command after input device smoothing (-1..+1, + = right) */
  steerInput: number;
  /** Forward speed (m/s) */
  speedMs: number;
  /** Lateral body velocity (+ = left in m/s) */
  bodyVyMs: number;
  /** Actual yaw rate (+ = turning right, rad/s) */
  yawRateRadS: number;
  /** Longitudinal acceleration (+ = accelerating forward, m/s^2) */
  lonAccelMs2: number;
  /** Lateral acceleration (+ = accelerating right, m/s^2) */
  latAccelMs2: number;
  /** Driver throttle (0..1) and brake (0..1) */
  throttle: number;
  brake: number;
  /** Active gear (0 = N, 1..6) */
  gear: number;
  /** Average front / rear tyre grip & surface grip (0..1.2) */
  frontGrip: number;
  rearGrip: number;
  surfaceGrip: number;
  /** Water wetness (0..1) */
  wetness: number;
  /** Normalized combined tyre slip (1.0 = grip limit) */
  frontSlipNorm: number;
  rearSlipNorm: number;
  /** Front & rear contact vertical load (N) */
  frontLoadN: number;
  rearLoadN: number;
  /** Dynamic front & rear fork/shock travel (m) */
  frontCompressionM: number;
  rearCompressionM: number;
  /** TC dial level (0..12) */
  tcLevel: number;
  /** External terminal damage (e.g. wall impact) */
  wallTerminal: boolean;
  /** Road surface kind under tyres */
  onRoad: boolean;
  /** Autopilot driving mode (smoother safety margins) */
  isAutopilot: boolean;
}

export interface MotoGpDynamicsStepOutput {
  /** Road-wheel normalized steer (-1..+1, + = right) sent to VehiclePhysics */
  vehicleSteerNorm: number;
  /** Visual & physical front fork angle relative to frame (rad, + = right) */
  steerForkRad: number;
  /** Motorcycle roll / lean angle (rad, + = right, - = left) */
  leanRad: number;
  /** Maximum throttle multiplier (1 normally, < 1 on wheelie electronics or 0 when crashed) */
  throttleScale: number;
  /** Front / rear brake balance scale (adjusts rear lift & lean-limited front washout protection) */
  brakeScale: number;
  /** Telemetry snapshot */
  crashed: boolean;
  crashKind: 'none' | 'lowside' | 'highside' | 'wall';
}

export class MotoGpDynamics {
  public readonly params: MotoGpDynamicsParams;

  public leanRad = 0;
  public leanRateRadS = 0;
  public targetLeanRad = 0;
  public steerForkRad = 0;
  public countersteerRad = 0;
  public riderShift = 0;
  public riderPitchShift = 0;
  public wheelieRad = 0;
  public wheelieVelRadS = 0;
  public stoppieRad = 0;
  public stoppieVelRadS = 0;
  public crashed = false;
  public crashKind: 'none' | 'lowside' | 'highside' | 'wall' = 'none';
  public crashSideSign = 1;

  private lowsideTimerS = 0;
  private highsidePeakSlip = 0;
  private prevTargetLeanRad = 0;
  private smoothYawCmd = 0;

  constructor(params?: Partial<MotoGpDynamicsParams>) {
    this.params = { ...DEFAULT_MOTOGP_DYNAMICS_PARAMS, ...params };
  }

  public reset(): void {
    this.leanRad = 0;
    this.leanRateRadS = 0;
    this.targetLeanRad = 0;
    this.prevTargetLeanRad = 0;
    this.steerForkRad = 0;
    this.countersteerRad = 0;
    this.riderShift = 0;
    this.riderPitchShift = 0;
    this.wheelieRad = 0;
    this.wheelieVelRadS = 0;
    this.stoppieRad = 0;
    this.stoppieVelRadS = 0;
    this.crashed = false;
    this.crashKind = 'none';
    this.crashSideSign = 1;
    this.lowsideTimerS = 0;
    this.highsidePeakSlip = 0;
    this.smoothYawCmd = 0;
  }

  public step(inp: MotoGpDynamicsStepInput): MotoGpDynamicsStepOutput {
    const dt = inp.dt > 0 && inp.dt < 0.1 ? inp.dt : 0.002;
    const P = this.params;
    const v = Math.max(0, inp.speedMs);
    const maxForkRad = P.maxForkDeg * DEG2RAD;

    // 0. Terminal barrier / wall crash immediately lays the bike down
    if (inp.wallTerminal && !this.crashed) {
      this.triggerCrash('wall', this.leanRad !== 0 ? Math.sign(this.leanRad) : inp.steerInput >= 0 ? 1 : -1);
    }

    // Crashed bike response: stays fallen over (~81 deg) with steering flopped into slide
    if (this.crashed) {
      const targetFall = this.crashSideSign * 1.42;
      this.leanRad += (targetFall - this.leanRad) * (1 - Math.exp(-dt * 9.0));
      this.leanRateRadS = 0;
      this.targetLeanRad = targetFall;
      this.steerForkRad += (this.crashSideSign * 0.48 - this.steerForkRad) * (1 - Math.exp(-dt * 12));
      this.countersteerRad = 0;
      this.wheelieRad *= Math.exp(-dt * 14);
      this.stoppieRad *= Math.exp(-dt * 14);
      this.riderShift += (this.crashSideSign * 0.85 - this.riderShift) * (1 - Math.exp(-dt * 8));
      this.riderPitchShift *= Math.exp(-dt * 10);
      return {
        vehicleSteerNorm: 0,
        steerForkRad: this.steerForkRad,
        leanRad: this.leanRad,
        throttleScale: 0,
        brakeScale: 0.4,
        crashed: true,
        crashKind: this.crashKind,
      };
    }

    // 1. Speed-regime blend:
    //    - 0 .. 5.5 m/s (~20 km/h): upright handlebar steering (leanGate ~ 0)
    //    - 5.5 .. 13.0 m/s (20 .. 47 km/h): smooth crossover into lean steering
    const leanGate = smoothstep(5.2, 13.2, v);
    const lowSpeedForkWeight = 1 - smoothstep(3.0, 11.0, v);

    // Effective grip envelope reduces sustainable lean on cold tyres, wet tarmac, gravel/grass
    const effMu = clamp(Math.min(inp.frontGrip, inp.rearGrip) * inp.surfaceGrip * (1 - 0.34 * inp.wetness), 0.32, 1.45);
    const roadMaxLeanDeg = clamp(
      P.maxLeanDeg * Math.sqrt(clamp(effMu / 1.15, 0.25, 1.05)) * (inp.onRoad ? 1 : 0.72),
      22,
      P.maxLeanDeg
    );

    // High-speed handling curve:
    // At high speeds (e.g. 200 -> 330 km/h), lateral G per degree of steer demand tapers softly and gyro damping grows,
    // so tiny adjustments remain rock-solid and cornering arcs depend cleanly on speed & curvature.
    const highSpeedSens = 1 / (1 + Math.pow(Math.max(0, v - 22) / 58, 1.4));
    const steerDead = Math.abs(inp.steerInput) < 0.015 ? 0 : inp.steerInput;

    // Target lean is bounded by both bike max lean and traction circle (hard braking limits safe cornering lean)
    const brakeLeanCap = 1 - smoothstep(0.35, 1.0, inp.brake) * 0.24;
    const rawTargetLeanRad = steerDead * roadMaxLeanDeg * DEG2RAD * leanGate * brakeLeanCap * clamp(0.65 + 0.35 * highSpeedSens, 0.55, 1.0);
    // Smooth target lean transition to avoid instant jerks
    const cmdRate = P.agilityScale * (inp.isAutopilot ? 7.5 : 5.2) * (0.65 + 0.35 * highSpeedSens);
    this.targetLeanRad += (rawTargetLeanRad - this.targetLeanRad) * (1 - Math.exp(-dt * cmdRate));

    // Rider weight transfer shifts into corner naturally (anticipates target lean slightly)
    const wantRiderShift = clamp(this.targetLeanRad / (42 * DEG2RAD), -1, 1);
    this.riderShift += (wantRiderShift - this.riderShift) * (1 - Math.exp(-dt * 6.5));

    // Rider fore/aft posture: sits up under braking, tucks at high-speed throttle
    const wantPitchShift =
      inp.brake > 0.15
        ? -clamp(inp.brake * 1.1, 0, 1)
        : clamp((v - 22) / 36, 0, 1) * (1 - Math.abs(this.leanRad) / (58 * DEG2RAD) * 0.45) * clamp(inp.throttle * 1.2 + 0.25, 0, 1);
    this.riderPitchShift += (wantPitchShift - this.riderPitchShift) * (1 - Math.exp(-dt * 6.0));

    // 2. 2nd-order roll physics: gyroscopic inertia increases with speed, trail self-centers when releasing steer
    const gyroScale = P.gyroStabilityScale * (1 + v / 34);
    const effInertia = P.rollInertiaKgM2 * (0.8 + 0.012 * v);
    const stiffness = P.agilityScale * (210 + 18 * v) * (effInertia / 34);
    const selfCenterBoost = Math.abs(steerDead) < 0.02 ? 1.28 : 1.0; // trail + caster recovery on corner exit
    const damping = (42 + 6.8 * Math.sqrt(Math.max(1, v))) * Math.sqrt(gyroScale) * (effInertia / 34);

    // Rear slide oversteer torque can pitch the bike upright (highside tendency) or drop inside if unchecked
    const rearOverSlip = Math.max(0, inp.rearSlipNorm - 1.18);
    const frontWashSlip = Math.max(0, inp.frontSlipNorm - 1.18);
    const frontWashTorque = frontWashSlip * Math.sign(this.leanRad) * 140; // front washing out pulls bike further into lowside
    const rearSlideTorque = -rearOverSlip * Math.sign(this.leanRad) * 165; // sudden rear grip snap tends toward highside if unweighted

    const rollMoment =
      stiffness * selfCenterBoost * (this.targetLeanRad - this.leanRad) -
      damping * this.leanRateRadS +
      frontWashTorque +
      rearSlideTorque;

    this.leanRateRadS += (rollMoment / effInertia) * dt;
    this.leanRad = clamp(this.leanRad + this.leanRateRadS * dt, -1.16, 1.16);

    // If low-speed upright, bleed off residual lean quickly
    if (leanGate < 0.04 && Math.abs(steerDead) < 0.1) {
      this.leanRad *= Math.exp(-dt * 12);
      this.leanRateRadS *= Math.exp(-dt * 14);
    }

    // 3. True Countersteering + Front Fork Deflection:
    //    - During corner roll-in (`targetLeanRate` > 0), the front fork momentarily pushes OPPOSITE the lean direction!
    //    - At low speeds, fork turns purely WITH `steerInput`.
    const targetLeanRate = (this.targetLeanRad - this.prevTargetLeanRad) / dt;
    this.prevTargetLeanRad = this.targetLeanRad;
    const rollErr = this.targetLeanRad - this.leanRad;
    const wantCountersteer =
      leanGate *
      clamp(-(rollErr * 0.24 + clamp(targetLeanRate, -3, 3) * 0.028) * clamp(v / 22, 0.35, 1.15), -0.14, 0.14);
    this.countersteerRad += (wantCountersteer - this.countersteerRad) * (1 - Math.exp(-dt * 24));

    // Steady cornering equilibrium fork angle: proportional to wheelbase / corner radius + trail caster align
    const steadyForkRad = leanGate * clamp(Math.tan(this.leanRad) * (P.wheelbaseM / Math.max(12, v * 0.52)), -0.16, 0.16);
    const lowSpeedForkRad = steerDead * maxForkRad * lowSpeedForkWeight;
    this.steerForkRad = clamp(lowSpeedForkRad + steadyForkRad + this.countersteerRad, -maxForkRad, maxForkRad);

    // 4. Crash triggers: Lowside (front washout / over-lean) & Highside (rear snapback)
    if (!inp.isAutopilot && v > 8.5) {
      const absLeanDeg = Math.abs(this.leanRad) * RAD2DEG;
      // Lowside: exceeding lean grip limit, wet trail-brake washout, or losing front traction steeply leaned over
      const overLean = absLeanDeg > roadMaxLeanDeg + 2.5 && inp.frontSlipNorm > 1.0;
      const wetWashout = inp.wetness > 0.25 && absLeanDeg > Math.max(26, roadMaxLeanDeg * 0.72) && inp.brake > 0.7 && inp.frontSlipNorm > 1.0;
      const frontWashCrash = absLeanDeg > 36 && inp.frontSlipNorm > 1.24;
      if (overLean || wetWashout || frontWashCrash || (absLeanDeg > 52 && inp.rearSlipNorm > 1.45)) {
        this.lowsideTimerS += dt;
        if (this.lowsideTimerS >= 0.18) {
          this.triggerCrash('lowside', this.leanRad >= 0 ? 1 : -1);
        }
      } else {
        this.lowsideTimerS = Math.max(0, this.lowsideTimerS - dt * 2);
      }

      // Highside: big rear slide (> 1.42) suddenly snapping back into high grip while leaned
      if (absLeanDeg > 30 && inp.rearSlipNorm > 1.42) {
        this.highsidePeakSlip = Math.max(this.highsidePeakSlip, inp.rearSlipNorm);
      } else if (this.highsidePeakSlip > 1.52 && inp.rearSlipNorm < 0.85 && absLeanDeg > 28 && Math.abs(this.leanRateRadS) > 1.1) {
        this.triggerCrash('highside', this.leanRad >= 0 ? -1 : 1);
      } else if (inp.rearSlipNorm < 0.75) {
        this.highsidePeakSlip *= Math.exp(-dt * 4);
      }
    } else {
      this.lowsideTimerS = 0;
      this.highsidePeakSlip = 0;
    }

    // 5. Longitudinal Weight Transfer: Wheelie & Stoppie Pitch Dynamics
    const totalStaticN = Math.max(500, inp.frontLoadN + inp.rearLoadN);
    const frontUnloadFrac = clamp(1 - inp.frontLoadN / Math.max(100, totalStaticN * P.frontWeightFraction), 0, 1);
    const rearUnloadFrac = clamp(1 - inp.rearLoadN / Math.max(100, totalStaticN * (1 - P.frontWeightFraction)), 0, 1);

    // Wheelie trigger when high forward acceleration unloads front wheel (> 0.60g in low gears)
    const wheelieMoment =
      inp.gear > 0 && inp.gear <= 3 && inp.throttle > 0.45 && v > 2
        ? Math.max(0, inp.lonAccelMs2 / G - 0.60) * (0.45 + 0.55 * frontUnloadFrac) * (1 - 0.4 * clamp(this.wheelieRad / 0.30, 0, 1))
        : 0;
    const antiWheelie = P.antiWheelieAssist * smoothstep(2, 10, inp.tcLevel);
    const wheelieTarget = clamp(wheelieMoment * (1 - 0.62 * antiWheelie) * 0.38, 0, 0.30);
    this.wheelieVelRadS += (160 * (wheelieTarget - this.wheelieRad) - 18 * this.wheelieVelRadS) * dt;
    this.wheelieRad = clamp(this.wheelieRad + this.wheelieVelRadS * dt, 0, 0.34);
    // Smooth MotoGP anti-wheelie governor: modulates throttle down to ~0.68..0.80 so launch stays ~1.0-1.15g briskly
    const unloadCut = Math.max(0, (frontUnloadFrac - 0.78) / 0.22) * 0.28 * (0.5 + 0.5 * antiWheelie);
    const accelCut = inp.gear > 0 && inp.gear <= 2 ? Math.max(0, (inp.lonAccelMs2 / G - 1.10) * 0.55) : 0;
    const pitchCut = this.wheelieRad > 0.14 ? (this.wheelieRad - 0.14) * (1.0 + 1.1 * antiWheelie) : 0;
    const throttleScale = clamp(1 - Math.max(unloadCut, accelCut, pitchCut), 0.68, 1);

    // Stoppie trigger when hard braking (> 0.95g) unloads rear wheel
    const stoppieMoment =
      inp.brake > 0.35 && v > 5
        ? Math.max(0, -inp.lonAccelMs2 / G - 0.92) * (0.4 + 0.6 * rearUnloadFrac)
        : 0;
    const stoppieTarget = clamp(stoppieMoment * 0.24, 0, 0.22);
    this.stoppieVelRadS += (180 * (stoppieTarget - this.stoppieRad) - 22 * this.stoppieVelRadS) * dt;
    this.stoppieRad = clamp(this.stoppieRad + this.stoppieVelRadS * dt, 0, 0.25);

    // Brake authority scales gently down at steep lean to discourage instant front lockups while letting ABS/slip react
    const leanBrakeMargin = clamp(1 - Math.max(0, Math.abs(this.leanRad) - 24 * DEG2RAD) * 0.42, 0.55, 1.0);

    // 6. Compute vehicleSteerNorm sent to VehiclePhysics:
    //    - At low speed (< 20 km/h): direct handlebar angle / maxForkRad
    //    - At riding speed (> 20 km/h): closed-loop yaw-rate steer that produces the real lean-governed
    //      cornering curvature `r_target = g * tan(leanEff) / v`, bounded safely inside the front tire's grip!
    //    Look: leanEff includes rider hang-off shift (+ ~3.5 deg effective CG lean), making cornering tight & progressive.
    const leanEff = this.leanRad + this.riderShift * 0.065;
    const desiredLatAccel = G * Math.tan(clamp(leanEff, -1.04, 1.04));
    const cappedLatAccel = clamp(desiredLatAccel, -effMu * G * 1.15, effMu * G * 1.15);
    const targetYawRate = v > 3 ? cappedLatAccel / v : 0;
    // Kinematic bicycle + slip steer needed to achieve targetYawRate at speed v
    const kinematicSteerRad = Math.atan((targetYawRate * P.wheelbaseM) / Math.max(4, v));
    // Closed-loop yaw rate trim (tracks lean curvature accurately on banking/bumps without car-like twitch)
    const yawTrimRad = v > 5 ? clamp((targetYawRate - inp.yawRateRadS) * 0.14, -0.09, 0.09) : 0;
    const highSpeedSteerNorm = clamp((kinematicSteerRad + yawTrimRad + this.countersteerRad * 0.22) / maxForkRad, -0.85, 0.85);
    const lowSpeedSteerNorm = clamp(steerDead, -1, 1);

    const rawVehicleSteer = lowSpeedSteerNorm * (1 - leanGate) + highSpeedSteerNorm * leanGate;
    // Smooth vehicle steer output over ~18 ms so transitions between low/high speed never jump
    this.smoothYawCmd += (rawVehicleSteer - this.smoothYawCmd) * (1 - Math.exp(-dt * 55));

    return {
      vehicleSteerNorm: clamp(this.smoothYawCmd, -1, 1),
      steerForkRad: this.steerForkRad,
      leanRad: this.leanRad,
      throttleScale,
      brakeScale: leanBrakeMargin,
      crashed: false,
      crashKind: 'none',
    };
  }

  private triggerCrash(kind: 'lowside' | 'highside' | 'wall', sideSign: number): void {
    this.crashed = true;
    this.crashKind = kind;
    this.crashSideSign = sideSign >= 0 ? 1 : -1;
    this.lowsideTimerS = 0;
    this.highsidePeakSlip = 0;
  }
}
