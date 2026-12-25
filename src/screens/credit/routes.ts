import type React from 'react';
import ContactDetailScreen from './ContactDetailScreen';
import ContactFormScreen from './ContactFormScreen';
import TransactionFormScreen from './TransactionFormScreen';

// Params:
//   CreditContactForm:   { id?: string; kind?: 'customer' | 'supplier' }
//   CreditContactDetail: { id: string }
//   CreditTxForm:        { contactId: string; type?: 'gave' | 'got'; id?: string }
export const creditRoutes: { name: string; component: React.ComponentType<any> }[] = [
  { name: 'CreditContactForm', component: ContactFormScreen },
  { name: 'CreditContactDetail', component: ContactDetailScreen },
  { name: 'CreditTxForm', component: TransactionFormScreen },
];
