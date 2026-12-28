import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'io.pulsepod.trainer',
  appName: 'PulsePod',
  webDir: 'dist',
  server: {
    androidScheme: 'https',
  },
  plugins: {
    BluetoothLe: {
      displayStrings: {
        scanning: 'Scanning for BlazePod lights…',
        cancel: 'Cancel',
        availableDevices: 'Nearby Pods',
        noDeviceFound: 'No BlazePod found nearby',
      },
    },
    CapacitorUpdater: {
      // Self-hosted OTA via GitHub Pages (update.json) — no Capgo cloud servers contacted
      autoUpdate: false,
      resetWhenUpdate: true,
      statsUrl: '',
    },
  },
};

export default config;
