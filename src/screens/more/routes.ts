import type React from 'react';
import BackupScreen from './BackupScreen';
import BusinessCardScreen from './BusinessCardScreen';
import CardEditScreen from './CardEditScreen';
import MoreHubScreen from './MoreHubScreen';
import SettingsScreen from './SettingsScreen';

export const moreRoutes: { name: string; component: React.ComponentType<any> }[] = [
  { name: 'MoreBusinessCard', component: BusinessCardScreen },
  { name: 'MoreCardEdit', component: CardEditScreen },
  { name: 'MoreHub', component: MoreHubScreen },
  { name: 'MoreSettings', component: SettingsScreen },
  { name: 'MoreBackup', component: BackupScreen },
];
