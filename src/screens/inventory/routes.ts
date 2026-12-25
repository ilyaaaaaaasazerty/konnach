import type React from 'react';
import InventoryCategoriesScreen from './InventoryCategoriesScreen';
import InventoryHomeScreen from './InventoryHomeScreen';
import InventoryProductDetailScreen from './InventoryProductDetailScreen';
import InventoryProductFormScreen from './InventoryProductFormScreen';

export const inventoryRoutes: { name: string; component: React.ComponentType<any> }[] = [
  { name: 'InventoryHome', component: InventoryHomeScreen },
  { name: 'InventoryProductForm', component: InventoryProductFormScreen },
  { name: 'InventoryProductDetail', component: InventoryProductDetailScreen },
  { name: 'InventoryCategories', component: InventoryCategoriesScreen },
];
