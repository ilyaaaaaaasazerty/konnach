import type React from 'react';
import CashEntryFormScreen from './CashEntryFormScreen';
import CashReportScreen from './CashReportScreen';

export type CashEntryFormParams = { type?: 'in' | 'out'; id?: string; date?: number };

export const cashRoutes: { name: string; component: React.ComponentType<any> }[] = [
  { name: 'CashEntryForm', component: CashEntryFormScreen },
  { name: 'CashReport', component: CashReportScreen },
];
