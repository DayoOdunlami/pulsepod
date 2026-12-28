import { Capacitor } from '@capacitor/core';
import { Directory, Encoding, Filesystem } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';
import { downloadTextFile, makeBackup } from '../storage/store';

// Android has no downloads from inside an app, so the copy goes through the share sheet: Drive, email, anywhere.
export async function saveCopy(): Promise<string> {
  const path = `lumo-${new Date().toISOString().slice(0, 10)}.json`;
  if (!Capacitor.isNativePlatform()) { downloadTextFile(path, makeBackup(), 'application/json'); return 'Saved to your downloads.'; }
  try {
    const { uri } = await Filesystem.writeFile({ path, data: makeBackup(), directory: Directory.Cache, encoding: Encoding.UTF8 });
    await Share.share({ title: 'Lumo copy', files: [uri], dialogTitle: 'Where should the copy go?' });
    return '';
  } catch (e) { return /cancel/i.test((e as Error).message) ? '' : 'That did not work, so no copy was saved. Try again.'; }
}
