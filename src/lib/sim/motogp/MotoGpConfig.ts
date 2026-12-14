import type { LutPoints } from '../lut';
import type {
  AeroData,
  BrakesData,
  CarPhysicsConfig,
  DamperControllerData,
  EngineData,
  ERSData,
  GearBoxData,
  SuspensionsData,
  TyresCompoundData,
} from '../f12026-car/F12026CarConfig';
import { LC26_TUNED_CONFIG } from '../f12026-car/Lc26Tune';

/**
 * Motorcycle physics configurations built for LibreCorsa's 500 Hz rigid-body + `MotoGpDynamics` solver:
 * - `MOTO_GP_CONFIG`: BMW S1000RR MotoGP (232 kg, 270 hp, 16,500 rpm, ~332 km/h)
 * - `ZX10R_CONFIG`: Kawasaki Ninja ZX-10R (236 kg, 226 hp, 15,600 rpm, ~305 km/h)
 * - `MT09_CONFIG`: Yamaha MT-09 SP (215 kg, 124 hp CP3 triple, 11,800 rpm, ~238 km/h naked)
 */

const SCALE = 0.291; // ~232 kg / 798 kg reference mass scale
const scaleCurve = (pts: LutPoints, yScale: number): LutPoints =>
  pts.map(([x, y]) => [x, Number((y * yScale).toFixed(4))]);
const scaleLoadCurve = (pts: LutPoints, xScale: number): LutPoints =>
  pts.map(([fz, mu]) => [Math.round(fz * xScale), mu]);

const ZERO_LUT: LutPoints = [
  [0, 0],
  [18000, 0],
];

const MOTOGP_ERS: ERSData = {
  torqueLut: ZERO_LUT,
  coastLut: ZERO_LUT,
  ERS_MAX_DEPLOY: 0,
  maxHarvestW: 0,
  ERS_MAX_CHARGE: 1,
  deployPerLapJ: 0,
  harvestPerLapJ: 0,
  deployEfficiency: 1,
  harvestEfficiency: 1,
  liftThrottle: 0.05,
  topGearLiftHarvestW: 0,
};

// 999cc Inline-4 MotoGP race spec: ~201 kW (270 hp) @ 14,800 rpm, 16,500 rpm redline, authentic engine braking
const S1000RR_ENGINE: EngineData = {
  powerCurve: [
    [0, 0],
    [2500, 18],
    [4500, 42],
    [6500, 74],
    [8500, 116],
    [10500, 158],
    [12500, 188],
    [14000, 199],
    [14800, 201],
    [15600, 194],
    [16300, 178],
    [16800, 120],
  ],
  coastCurve: [
    [0, 0],
    [3000, 5],
    [7000, 14],
    [11000, 26],
    [14500, 38],
    [16500, 44],
  ],
  throttleResponseCurve: [
    [0, 0],
    [0.12, 0.08],
    [0.32, 0.26],
    [0.55, 0.52],
    [0.8, 0.81],
    [1.0, 1.0],
  ],
  torqueResponseS: { rise: 0.052, fall: 0.038 },
  wetPedalMap: true,
  idleRpm: 3200,
  inertia: 0.042,
  limiterCutS: 0.025,
  airDensitySensitivity: 0.08,
};

// 998cc Superbike I4: ~168 kW (226 hp) @ 13,800 rpm, 15,600 rpm redline
const ZX10R_ENGINE: EngineData = {
  ...S1000RR_ENGINE,
  powerCurve: [
    [0, 0],
    [2500, 17],
    [4500, 39],
    [6500, 68],
    [8500, 105],
    [10500, 138],
    [12500, 161],
    [13800, 168],
    [14800, 162],
    [15600, 145],
    [16000, 95],
  ],
  coastCurve: [
    [0, 0],
    [3000, 5],
    [7000, 13],
    [11000, 24],
    [14000, 34],
    [15600, 39],
  ],
  idleRpm: 3000,
  inertia: 0.045,
};

// 890cc CP3 Triple Hyper Naked: ~92 kW (124 hp) @ 10,200 rpm with punchy low-mid torque, 11,800 rpm redline
const MT09_ENGINE: EngineData = {
  ...S1000RR_ENGINE,
  powerCurve: [
    [0, 0],
    [2000, 14],
    [4000, 34],
    [6000, 58],
    [7500, 74],
    [9000, 87],
    [10200, 92],
    [11000, 88],
    [11800, 76],
    [12200, 45],
  ],
  coastCurve: [
    [0, 0],
    [2500, 4],
    [5500, 11],
    [8500, 20],
    [11000, 27],
    [12000, 30],
  ],
  torqueResponseS: { rise: 0.046, fall: 0.036 },
  idleRpm: 1800,
  inertia: 0.052,
};

const S1000RR_GEARBOX: GearBoxData = {
  ratios: [2.28, 1.78, 1.47, 1.27, 1.12, 1.00],
  reverse: 3.2,
  finalDrive: 5.45,
  shiftTimeS: 0.016,
  downshiftTimeS: 0.026,
  shiftTorqueFraction: 0.90,
  upshiftCutS: 0.008,
  efficiency: 0.94,
  gears: {
    redline_rpm: 16500,
    upshift_rpm: 15800,
    downshift_rpm: 9800,
  },
};

const ZX10R_GEARBOX: GearBoxData = {
  ...S1000RR_GEARBOX,
  ratios: [2.26, 1.77, 1.47, 1.26, 1.12, 1.01],
  finalDrive: 5.60,
  gears: {
    redline_rpm: 15600,
    upshift_rpm: 14900,
    downshift_rpm: 9200,
  },
};

const MT09_GEARBOX: GearBoxData = {
  ...S1000RR_GEARBOX,
  ratios: [2.32, 1.78, 1.46, 1.24, 1.09, 0.96],
  finalDrive: 5.55,
  shiftTimeS: 0.024,
  downshiftTimeS: 0.034,
  gears: {
    redline_rpm: 11800,
    upshift_rpm: 11200,
    downshift_rpm: 6500,
  },
};

const BASE_TYRE = LC26_TUNED_CONFIG.tyreCompounds;
const BASE_SUSP = LC26_TUNED_CONFIG.suspensions;
const BASE_AERO = LC26_TUNED_CONFIG.aero;

// Realistic MotoGP rubber temperature -> grip curve: noticeable cold loss below 60 C, peak 68-106 C, fade > 118 C
const MOTO_DRY_THERMAL_CURVE: LutPoints = [
  [0, 0.72],
  [25, 0.80],
  [45, 0.89],
  [65, 0.98],
  [84, 1.0],
  [104, 0.995],
  [118, 0.93],
  [135, 0.82],
  [160, 0.72],
];

// Scale F1 slick friction coefficients down to authentic MotoGP tyre grip (~1.32 braking/drive mu, ~1.52 cornering mu)
const MOTO_DX_SCALE = 0.56;
const MOTO_DY_SCALE = 0.67;

function buildMotoTyreCompound(
  src: NonNullable<(typeof BASE_TYRE)['PhysicsTyreCompound_F1_Soft']>,
  gripBonus = 1.0,
  isWetOrInter = false
): TyresCompoundData {
  const thermalCurve = isWetOrInter ? src.thermalData.thermalPerformanceCurve : MOTO_DRY_THERMAL_CURVE;
  const optWin: [number, number] = isWetOrInter ? src.thermalData.optimalTempC : [68, 106];
  const dxMult = MOTO_DX_SCALE * gripBonus;
  const dyMult = MOTO_DY_SCALE * gripBonus;
  return {
    ...src,
    modelData: {
      ...src.modelData,
      Fz0: Math.round(src.modelData.Fz0 * SCALE),
      Dy0: Number((src.modelData.Dy0 * dyMult).toFixed(4)),
      Dx0: Number((src.modelData.Dx0 * dxMult).toFixed(4)),
      dyCurve: src.modelData.dyCurve ? scaleLoadCurve(scaleCurve(src.modelData.dyCurve, dyMult), SCALE) : undefined,
      dxCurve: src.modelData.dxCurve ? scaleLoadCurve(scaleCurve(src.modelData.dxCurve, dxMult), SCALE) : undefined,
      friction_limit_angle: 8.2,
      relaxationLengthX: 0.14,
      relaxationLengthY: 0.16,
      verticalDamping: Math.round(src.modelData.verticalDamping * SCALE * 1.65),
    },
    front: {
      ...src.front,
      width: 0.125,
      radius: 0.305,
      rimRadius: 0.216,
      verticalRateScale: 0.85,
    },
    rear: {
      ...src.rear,
      width: 0.20,
      radius: 0.322,
      rimRadius: 0.216,
      verticalRateScale: 0.85,
    },
    thermalData: {
      ...src.thermalData,
      thermalPerformanceCurve: thermalCurve,
      optimalTempC: optWin,
      // Scaled to thin ~5 kg motorcycle tread carcass so braking/cornering/sliding visibly heat tyre bands
      surfaceHeatCapacity: isWetOrInter ? 290 : 240,
      coreHeatCapacity: isWetOrInter ? 2100 : 1850,
      slipHeatShare: 0.88,
      hysteresis: isWetOrInter ? 0.018 : 0.022,
      surfaceToCore: 18,
      surfaceCooling: [1.5, 0.14, 0.0004],
      coreCooling: [1.1, 0.04],
    },
    pressureData: {
      ...src.pressureData,
      optimalPsi: isWetOrInter ? 29 : 30,
      setPsi: isWetOrInter ? 29 : 30,
      blanketC: isWetOrInter ? 45 : 68,
      pressureSpringCurve: scaleCurve(src.pressureData.pressureSpringCurve, SCALE),
    },
    rearOverride: src.rearOverride
      ? {
          ...src.rearOverride,
          modelData: src.rearOverride.modelData
            ? {
                ...src.rearOverride.modelData,
                ...(src.rearOverride.modelData.Fz0 !== undefined
                  ? { Fz0: Math.round(src.rearOverride.modelData.Fz0 * SCALE) }
                  : {}),
                ...(src.rearOverride.modelData.Dy0 !== undefined
                  ? { Dy0: Number((src.rearOverride.modelData.Dy0 * dyMult).toFixed(4)) }
                  : {}),
                ...(src.rearOverride.modelData.Dx0 !== undefined
                  ? { Dx0: Number((src.rearOverride.modelData.Dx0 * dxMult).toFixed(4)) }
                  : {}),
                ...(src.rearOverride.modelData.dyCurve
                  ? { dyCurve: scaleLoadCurve(scaleCurve(src.rearOverride.modelData.dyCurve, dyMult), SCALE) }
                  : {}),
                ...(src.rearOverride.modelData.dxCurve
                  ? { dxCurve: scaleLoadCurve(scaleCurve(src.rearOverride.modelData.dxCurve, dxMult), SCALE) }
                  : {}),
              }
            : undefined,
          pressureData: src.rearOverride.pressureData
            ? {
                ...src.rearOverride.pressureData,
                optimalPsi: isWetOrInter ? 26 : 25,
                setPsi: isWetOrInter ? 26 : 25,
                blanketC: isWetOrInter ? 45 : 68,
                ...(src.rearOverride.pressureData.pressureSpringCurve
                  ? { pressureSpringCurve: scaleCurve(src.rearOverride.pressureData.pressureSpringCurve, SCALE) }
                  : {}),
              }
            : undefined,
        }
      : undefined,
  };
}

// Motorcycle telescopic fork (~120 mm travel) + rear monoshock (~125 mm travel): firm rebound > compression damping
const scaleDamperSettings = (d: DamperControllerData['base'], s: number) => ({
  slow_bump: Math.round(d.slow_bump * s * 0.85),
  fast_bump: Math.round(d.fast_bump * s * 0.78),
  slow_rebound: Math.round(d.slow_rebound * s * 1.45),
  fast_rebound: Math.round(d.fast_rebound * s * 1.35),
});

const scaleDamperController = (c: DamperControllerData, s: number): DamperControllerData => ({
  ...c,
  base: scaleDamperSettings(c.base, s),
  heave: { slow_bump: 0, fast_bump: 0, slow_rebound: 0, fast_rebound: 0 },
  roll: scaleDamperSettings(c.roll, s * 1.15),
  pitch: scaleDamperSettings(c.pitch, s * 1.35),
});

const SUSP_SCALE = SCALE * 0.36;

const MOTOGP_SUSPENSIONS: SuspensionsData = {
  front: {
    ...BASE_SUSP.front,
    staticCamber: 0,
    steerJacking: false,
    springs: {
      ...BASE_SUSP.front.springs,
      wheel_rate: 17_500,
      helper_rate: 0,
    },
    heave: {
      ...BASE_SUSP.front.heave,
      rate: 0,
      packerRate: 0,
    },
    bumpStop: {
      ...BASE_SUSP.front.bumpStop,
      range: 0.115,
      rate: Math.round(BASE_SUSP.front.bumpStop.rate * SUSP_SCALE * 0.55),
      progression: Math.round(BASE_SUSP.front.bumpStop.progression * SUSP_SCALE * 0.55),
    },
    droopTravel: 0.085,
    arb: Math.round(BASE_SUSP.front.arb * SCALE * 0.85),
  },
  rear: {
    ...BASE_SUSP.rear,
    staticCamber: 0,
    steerJacking: false,
    springs: {
      ...BASE_SUSP.rear.springs,
      wheel_rate: 19_500,
      helper_rate: 0,
    },
    heave: {
      ...BASE_SUSP.rear.heave,
      rate: 0,
      packerRate: 0,
    },
    bumpStop: {
      ...BASE_SUSP.rear.bumpStop,
      range: 0.125,
      rate: Math.round(BASE_SUSP.rear.bumpStop.rate * SUSP_SCALE * 0.55),
      progression: Math.round(BASE_SUSP.rear.bumpStop.progression * SUSP_SCALE * 0.55),
    },
    droopTravel: 0.080,
    arb: Math.round(BASE_SUSP.rear.arb * SCALE * 0.85),
  },
  dampers_controller: {
    front: scaleDamperController(BASE_SUSP.dampers_controller.front, SCALE * 1.15),
    rear: scaleDamperController(BASE_SUSP.dampers_controller.rear, SCALE * 1.15),
  },
};

const MOTOGP_AERO: AeroData = {
  ...BASE_AERO,
  front_lift: 0.13,
  rear_lift: 0.10,
  drag: 0.362, // MotoGP fairing Cd*A (~330 km/h sea-level terminal speed at 201 kW)
  wings: [],
  rhMap: undefined,
  cooling: undefined,
};

// Hydraulic dual-disc front dominant motorcycle brakes (`brakeByWire: false`, 80/20 front bias, steel thermal curve)
const MOTOGP_BRAKES: BrakesData = {
  ...LC26_TUNED_CONFIG.brakes,
  brakeByWire: false,
  discMaterial: 'endurance-steel',
  discStartTempC: 180,
  maxTorqueNm: 920,
  front_bias: 0.80,
  migration: { amount: 0, rampStart: 0 },
};

const BASE_TYRE_COMPOUNDS = {
  PhysicsTyreCompound_F1_Soft: buildMotoTyreCompound(BASE_TYRE.PhysicsTyreCompound_F1_Soft!, 1.01),
  PhysicsTyreCompound_F1_Medium: buildMotoTyreCompound(BASE_TYRE.PhysicsTyreCompound_F1_Medium!, 0.99),
  PhysicsTyreCompound_F1_Hard: buildMotoTyreCompound(BASE_TYRE.PhysicsTyreCompound_F1_Hard!, 0.97),
  PhysicsTyreCompound_F1_Intermediate: buildMotoTyreCompound(BASE_TYRE.PhysicsTyreCompound_F1_Intermediate!, 0.94, true),
  PhysicsTyreCompound_F1_Wet: buildMotoTyreCompound(BASE_TYRE.PhysicsTyreCompound_F1_Wet!, 0.92, true),
};

export const MOTO_GP_CONFIG: CarPhysicsConfig = {
  ...LC26_TUNED_CONFIG,
  screenName: 'BMW S1000RR MotoGP',
  isMotorcycle: true,
  motoDynamics: {
    maxLeanDeg: 58,
    maxForkDeg: 26,
    rollInertiaKgM2: 33,
    rakeDeg: 23.8,
    trailM: 0.098,
    agilityScale: 1.02,
    gyroStabilityScale: 1.05,
    antiWheelieAssist: 0.78,
    wheelbaseM: 1.455,
    cgHeightM: 0.48,
    frontWeightFraction: 0.545,
  },
  drivenAxle: 'rear',
  chassis: {
    totalMassKg: 232,
    frontWeightFraction: 0.545,
    wheelbase: 1.455,
    trackWidthFront: 1.04,
    trackWidthRear: 1.04,
    cgHeight: 0.48,
    inertia: {
      pitch: 112,
      roll: 58,
      yaw: 88,
    },
    unsprungMassFront: 9.0,
    unsprungMassRear: 11.5,
    wheelInertiaFront: 0.41,
    wheelInertiaRear: 0.58,
    maxRoadWheelDeg: 26,
    ffbMechanicalTrailM: 0.024,
    steerComplianceDegPerKN: 0,
    powerSteering: { steeringRatio: 4.5, deadbandNm: 3, rampNm: 8, maxRatio: 0.55 },
    bodyPlan: [
      [0.0, 1.05],
      [0.24, 0.90],
      [0.34, 0.25],
      [0.30, -0.75],
      [0.18, -1.04],
      [0.0, -1.06],
    ],
    chassisTorsion: {
      torsionalStiffnessNmPerDeg: 18_000,
      torsionalDampingNmsPerDeg: 120,
      frontRollInertiaShare: 0.48,
    },
  },
  engine: S1000RR_ENGINE,
  ers: MOTOGP_ERS,
  gearbox: S1000RR_GEARBOX,
  clutch: {
    maxTorqueNm: 260,
    biteRpm: 3200,
    lockRpm: 5000,
    launchRpm: 11500,
    antiStall: true,
  },
  differential: {
    type: 'LSD_Ramp',
    settings: {
      power: 0.42,
      coast: 0.14, // Slipper clutch smooth overrun on downshifts
      preload: 14,
      friction_faces: 1,
      power_ramp_deg: 45,
      coast_ramp_deg: 55,
    },
    halfshaft: { stiffnessNmPerRad: 4500, dampingNmsPerRad: 14 },
  },
  brakes: MOTOGP_BRAKES,
  suspensions: MOTOGP_SUSPENSIONS,
  aero: MOTOGP_AERO,
  tyreCompounds: BASE_TYRE_COMPOUNDS,
};

export const ZX10R_CONFIG: CarPhysicsConfig = {
  ...MOTO_GP_CONFIG,
  screenName: 'Kawasaki Ninja ZX-10R',
  motoDynamics: {
    ...MOTO_GP_CONFIG.motoDynamics,
    maxLeanDeg: 56,
    rollInertiaKgM2: 34.5,
    agilityScale: 0.99,
    gyroStabilityScale: 1.08,
    antiWheelieAssist: 0.72,
    wheelbaseM: 1.45,
    cgHeightM: 0.475,
    frontWeightFraction: 0.54,
  },
  chassis: {
    ...MOTO_GP_CONFIG.chassis,
    totalMassKg: 236,
    frontWeightFraction: 0.54,
    wheelbase: 1.45,
    cgHeight: 0.475,
  },
  engine: ZX10R_ENGINE,
  gearbox: ZX10R_GEARBOX,
  clutch: {
    ...MOTO_GP_CONFIG.clutch,
    lockRpm: 5200,
    launchRpm: 10800,
  },
  aero: {
    ...MOTOGP_AERO,
    drag: 0.388,
  },
};

export const MT09_CONFIG: CarPhysicsConfig = {
  ...MOTO_GP_CONFIG,
  screenName: 'Yamaha MT-09 SP',
  motoDynamics: {
    ...MOTO_GP_CONFIG.motoDynamics,
    maxLeanDeg: 52,
    maxForkDeg: 28,
    rollInertiaKgM2: 29.5,
    rakeDeg: 24.4,
    trailM: 0.104,
    agilityScale: 1.15,
    gyroStabilityScale: 0.94,
    antiWheelieAssist: 0.56,
    wheelbaseM: 1.43,
    cgHeightM: 0.52,
    frontWeightFraction: 0.525,
  },
  chassis: {
    ...MOTO_GP_CONFIG.chassis,
    totalMassKg: 215,
    frontWeightFraction: 0.525,
    wheelbase: 1.43,
    cgHeight: 0.52,
    maxRoadWheelDeg: 28,
    inertia: {
      pitch: 98,
      roll: 50,
      yaw: 78,
    },
  },
  engine: MT09_ENGINE,
  gearbox: MT09_GEARBOX,
  clutch: {
    maxTorqueNm: 220,
    biteRpm: 2400,
    lockRpm: 4500,
    launchRpm: 7200,
    antiStall: true,
  },
  brakes: {
    ...MOTOGP_BRAKES,
    maxTorqueNm: 820,
    front_bias: 0.78,
  },
  aero: {
    ...MOTOGP_AERO,
    front_lift: 0.04,
    rear_lift: 0.03,
    drag: 0.445, // Upright naked rider wind drag (~238 km/h terminal velocity)
  },
};
