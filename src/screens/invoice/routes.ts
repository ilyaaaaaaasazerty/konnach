import type React from 'react';
import InvoiceCreateScreen from './InvoiceCreateScreen';
import InvoiceDetailScreen from './InvoiceDetailScreen';
import InvoiceHomeScreen from './InvoiceHomeScreen';

export type { InvoiceDetailParams } from './shared';

/** `InvoiceHome` is also a bottom tab: the navigator filters it out when spreading these into the stack. */
export const invoiceRoutes: { name: string; component: React.ComponentType<any> }[] = [
  { name: 'InvoiceHome', component: InvoiceHomeScreen },
  { name: 'InvoiceCreate', component: InvoiceCreateScreen },
  { name: 'InvoiceDetail', component: InvoiceDetailScreen },
];
