import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.mkjmkalt.logisticsshuttlemap',
  appName: '물류센터 셔틀맵',
  webDir: 'dist',
  server: {
    androidScheme: 'https',
  },
  ios: {
    // CSS accounts for safe areas on both fixed and scrollable tabs.
    contentInset: 'never',
  },
};

export default config;
