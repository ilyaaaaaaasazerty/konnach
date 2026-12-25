import type React from 'react';
import WebsiteSettingsScreen from '../screens/website/WebsiteSettingsScreen';

export {
  startAutoSync,
  syncNow,
  importFromWebsite,
  linkWebsite,
  unlinkWebsite,
  computeSyncCounts,
} from './engine';
export type { SyncCounts } from './engine';
export { WebsiteError, normalizeServerUrl } from './api';

export const websiteRoutes: { name: string; component: React.ComponentType<any> }[] = [
  { name: 'WebsiteSettings', component: WebsiteSettingsScreen },
];
