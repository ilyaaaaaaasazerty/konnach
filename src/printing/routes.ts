import type React from 'react';
import PrinterSettingsScreen from '../screens/printing/PrinterSettingsScreen';

export const printingRoutes: { name: string; component: React.ComponentType<any> }[] = [
  { name: 'PrinterSettings', component: PrinterSettingsScreen },
];
