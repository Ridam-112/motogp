import type { BuiltTrackData } from '@/lib/track-data';
import type * as THREE from 'three';
import {
  type CarSimProfile,
  F12026CarSim,
  F12026_ELECTRONICS,
  F1_ASSIST_DIALS,
  F1_AUTOPILOT_ABS,
  F1_AUTOPILOT_TC,
} from '../f12026-car/F12026CarSim';
import type { CarPhysicsConfig } from '../f12026-car/F12026CarConfig';
import type { CarSoundSource } from '../CarAudio';
import type { SpeedProfileCarModel } from '../speed-profile';
import { tcLevelsForPeak } from '../tc-levels';
import { MOTO_GP_CONFIG, MT09_CONFIG, ZX10R_CONFIG } from './MotoGpConfig';

const C = MOTO_GP_CONFIG;
const TYRE = C.tyreCompounds.PhysicsTyreCompound_F1_Soft!;
const AIR = 0.5 * C.aero.airDensity;

function profileCarFromConfig(cfg: CarPhysicsConfig, vMaxMs: number, muLat: number, muLong: number): SpeedProfileCarModel {
  const tyre = cfg.tyreCompounds.PhysicsTyreCompound_F1_Soft!;
  return {
    massKg: cfg.chassis.totalMassKg,
    downforceCoef: AIR * (cfg.aero.front_lift + cfg.aero.rear_lift),
    dragCoef: AIR * cfg.aero.drag,
    rearDownforceShare: cfg.aero.rear_lift / Math.max(0.01, cfg.aero.front_lift + cfg.aero.rear_lift),
    rearWeightFraction: 1 - cfg.chassis.frontWeightFraction,
    muLat,
    muLong,
    maxBrakeForceN:
      0.9 *
      ((2 * cfg.brakes.maxTorqueNm * cfg.brakes.front_bias) / tyre.front.radius +
        (2 * cfg.brakes.maxTorqueNm * (1 - cfg.brakes.front_bias)) / tyre.rear.radius),
    maxDrivePowerW: Math.max(...cfg.engine.powerCurve.map(([, kw]) => kw)) * 1000 * cfg.gearbox.efficiency,
    vMaxMs,
  };
}

/**
 * MotoGP audio source: scales the bundled high-revving engine bank to 16,500 rpm.
 */
export const MOTO_GP_SOUND: CarSoundSource = {
  id: 'motogp',
  assetDir: '',
  limiterRpm: C.gearbox.gears.redline_rpm,
  physicsLimiterRpm: C.gearbox.gears.redline_rpm,
};

export const MOTO_GP_PROFILE_CAR: SpeedProfileCarModel = profileCarFromConfig(C, 92.2, 1.52, 1.44);

function buildMotoSimProfile(
  cfg: CarPhysicsConfig,
  vMaxMs: number,
  muLat: number,
  muLong: number,
  keyboardSteer: { lowSpeedRate: number; highSpeedRate: number; returnRate: number }
): CarSimProfile {
  return {
    id: 'motogp',
    config: cfg,
    hasErs: false,
    hasDrs: false,
    cockpitDiff: false,
    turbo: false,
    coldPsiRange: [22, 36],
    setupPressureRefC: 20,
    frontCamberRange: [0, 0],
    rearCamberRange: [0, 0],
    tcMinSpeedMs: 3,
    electronics: {
      ...F12026_ELECTRONICS,
      tcLevels: tcLevelsForPeak(0.115),
      absDefault: 0.08,
      tcDefault: 0.11,
    },
    assistDials: F1_ASSIST_DIALS,
    autopilotTc: F1_AUTOPILOT_TC,
    autopilotAbs: F1_AUTOPILOT_ABS,
    aeroPackagesDeg: { low_downforce: [0, 0], balanced: [0, 0], high_downforce: [0, 0] },
    padLateralMu: muLat + 0.12,
    steerRatio: 4.0,
    braking: { lowG: 1.38, aeroG: 0.08, refMs: 65 },
    understeerRadPerMs2: 0.0012,
    speedProfile: profileCarFromConfig(cfg, vMaxMs, muLat, muLong),
    racingLine: 'f1',
    aiOwnKerbShare: 0.38,
    aiPlanRimSpeedDegS: 2400,
    fuelLPerS1000Rpm: 0.0018,
    keyboardSteer,
  };
}

export const MOTO_GP_SIM_PROFILE: CarSimProfile = buildMotoSimProfile(C, 92.2, 1.52, 1.44, {
  lowSpeedRate: 1.38,
  highSpeedRate: 0.72,
  returnRate: 1.48,
});

export const ZX10R_SIM_PROFILE: CarSimProfile = buildMotoSimProfile(ZX10R_CONFIG, 84.8, 1.46, 1.38, {
  lowSpeedRate: 1.32,
  highSpeedRate: 0.70,
  returnRate: 1.45,
});

export const MT09_SIM_PROFILE: CarSimProfile = buildMotoSimProfile(MT09_CONFIG, 66.2, 1.34, 1.28, {
  lowSpeedRate: 1.52,
  highSpeedRate: 0.80,
  returnRate: 1.60,
});

export function createMotoGpSim(
  track: BuiltTrackData,
  root?: THREE.Object3D | null,
  bodyPlan?: readonly (readonly [number, number])[]
): F12026CarSim {
  const profile = bodyPlan ? { ...MOTO_GP_SIM_PROFILE, bodyPlan } : MOTO_GP_SIM_PROFILE;
  return new F12026CarSim(track, root, profile);
}
