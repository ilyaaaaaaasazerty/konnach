import type React from 'react';
import StaffHomeScreen from './StaffHomeScreen';
import StaffEmployeeFormScreen from './StaffEmployeeFormScreen';
import StaffEmployeeDetailScreen from './StaffEmployeeDetailScreen';

export const staffRoutes: { name: string; component: React.ComponentType<any> }[] = [
  { name: 'StaffHome', component: StaffHomeScreen },
  { name: 'StaffEmployeeForm', component: StaffEmployeeFormScreen },
  { name: 'StaffEmployeeDetail', component: StaffEmployeeDetailScreen },
];
