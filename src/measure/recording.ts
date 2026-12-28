import { Directory, Encoding, Filesystem } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';
import type { CameraFrameEvent, Layout } from './types';

export interface SweepLog {
  app: 'lumo';
  at: string;
  pods: { id: string; slot: number }[];
  commands: { tMs: number; id: string; slot: number; on: boolean }[];
  frames: CameraFrameEvent[];
}

/** Android keeps the film where no other app can open it, so it leaves through the share sheet with its log. */
export async function sendRecording(film: string, log: SweepLog | null, layout: Layout): Promise<string> {
  try {
    const { uri } = await Filesystem.writeFile({ path: 'lumo-room-log.json', data: JSON.stringify({ ...log, layout }), directory: Directory.Cache, encoding: Encoding.UTF8 });
    await Share.share({ title: 'Lumo room recording', files: [`file://${film}`, uri], dialogTitle: 'Where should it go?' });
    return '';
  } catch (e) {
    return /cancel/i.test((e as Error).message) ? '' : 'That did not send. Try again, or measure without recording.';
  }
}
