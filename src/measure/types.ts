import type { PodState } from '../ble/types';
import type { SessionRecord } from '../domain/drills';

export interface LayoutPod {
  id: string;
  slot: number;
  x: number;
  y: number;
  z: number;
  sureCm: number;
}

export interface Layout {
  id: string;
  name: string;
  at: number;
  /** Metres. x is right, y is up, z is towards the person who started. Pod 1 is the origin. */
  pods: LayoutPod[];
}

export type MeasureSupport = 'yes' | 'needs-install' | 'no';

export type HitSource = 'depth' | 'plane' | 'point' | 'instant' | 'manual';

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface Sighting {
  x: number;
  y: number;
  z: number;
  source: HitSource;
  /** Camera-to-point distance in metres at the time of sighting. */
  distM: number;
  /** Timestamp in ms. */
  tMs: number;
}

export interface CameraPeak {
  /** Normalized screen coordinates [0..1], origin top-left. */
  u: number;
  v: number;
  /** Luma intensity [0..255]. */
  luma: number;
  /** Colour match score [0..1] against the active flash hue (rejects white/warm lamps). */
  chroma: number;
  /** Optional 3D world point in ARCore coordinates (metres, Y-up). */
  world?: Vec3;
  source?: HitSource;
  distM?: number;
}

export interface ProjectedTarget {
  id: string;
  u: number;
  v: number;
  inFront: boolean;
  distM: number;
}

export interface CameraFrameEvent {
  tMs: number;
  tracking: 'tracking' | 'limited' | 'stopped';
  reason: 'none' | 'dark' | 'fast' | 'features' | 'init';
  camera?: {
    x: number;
    y: number;
    z: number;
    /** Camera forward yaw around Y in radians (ARCore world). */
    yaw: number;
  };
  peaks: CameraPeak[];
  projected?: ProjectedTarget[];
}

export interface MeasureRoomProps {
  pods: PodState[];
  onDone: (layout: Layout) => void;
  onCancel: () => void;
}

export type TravelledResult = {
  metres: number;
  perSecond: number;
} | null;

export type TravelledFn = (run: SessionRecord, layout: Layout) => TravelledResult;
