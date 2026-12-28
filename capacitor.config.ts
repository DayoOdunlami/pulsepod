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
  },
};

export default config;
