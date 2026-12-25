import React from 'react';
import { I18nManager, View } from 'react-native';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { createNativeStackNavigator } from '@react-navigation/native-stack';

import { useSettingsHydrated, useSettingsStore } from '../store/settings';
import { colors } from '../theme';
import { TabBar } from './TabBar';

import CreditHomeScreen from '../screens/credit/CreditHomeScreen';
import CashHomeScreen from '../screens/cash/CashHomeScreen';
import InvoiceHomeScreen from '../screens/invoice/InvoiceHomeScreen';
import MoreHomeScreen from '../screens/more/MoreHomeScreen';
import OnboardingScreen from '../screens/onboarding/OnboardingScreen';

import { creditRoutes } from '../screens/credit/routes';
import { cashRoutes } from '../screens/cash/routes';
import { invoiceRoutes } from '../screens/invoice/routes';
import AssistantHomeScreen from '../screens/assistant/AssistantHomeScreen';
import { assistantRoutes } from '../screens/assistant/routes';
import { moreRoutes } from '../screens/more/routes';
import { inventoryRoutes } from '../screens/inventory/routes';
import { staffRoutes } from '../screens/staff/routes';
import { printingRoutes } from '../printing';
import { websiteRoutes } from '../sync';

type FeatureRoute = { name: string; component: React.ComponentType<any> };

const Stack = createNativeStackNavigator();
const Tab = createBottomTabNavigator();

const featureRoutes: FeatureRoute[] = [
  ...creditRoutes,
  ...cashRoutes,
  // InvoiceHome is a tab, so it is not registered as a stack route.
  ...invoiceRoutes.filter((r) => r.name !== 'InvoiceHome'),
  ...printingRoutes,
  ...websiteRoutes,
  ...moreRoutes,
  ...inventoryRoutes,
  ...staffRoutes,
  ...assistantRoutes.filter((r) => r.name !== 'AssistantHome'),
];

function Tabs() {
  return (
    <Tab.Navigator
      tabBar={(props) => <TabBar {...props} />}
      screenOptions={{ headerShown: false, sceneStyle: { backgroundColor: colors.bg } }}
    >
      <Tab.Screen name="CreditHome" component={CreditHomeScreen} options={{ title: 'دفتر الديون' }} />
      <Tab.Screen name="CashHome" component={CashHomeScreen} options={{ title: 'دفتر الصندوق' }} />
      <Tab.Screen name="AssistantHome" component={AssistantHomeScreen} options={{ title: 'المساعد' }} />
      <Tab.Screen name="InvoiceHome" component={InvoiceHomeScreen} options={{ title: 'الفواتير' }} />
      <Tab.Screen name="MoreHome" component={MoreHomeScreen} options={{ title: 'المزيد' }} />
    </Tab.Navigator>
  );
}

export default function RootNavigator() {
  const hydrated = useSettingsHydrated();
  const onboarded = useSettingsStore((s) => s.onboarded);

  // Wait for persisted settings so onboarding never flashes for returning users.
  if (!hydrated) return <View style={{ flex: 1, backgroundColor: colors.bg }} />;

  return (
    <Stack.Navigator
      screenOptions={{
        headerShown: false,
        contentStyle: { backgroundColor: colors.bg },
        // new screens come in from the leading edge's opposite side, which is the left in RTL
        animation: I18nManager.isRTL ? 'slide_from_left' : 'slide_from_right',
        animationDuration: 220,
      }}
    >
      {onboarded ? (
        <>
          <Stack.Screen name="Tabs" component={Tabs} />
          {featureRoutes.map((r) => (
            <Stack.Screen key={r.name} name={r.name} component={r.component} />
          ))}
        </>
      ) : (
        <Stack.Screen name="Onboarding" component={OnboardingScreen} options={{ animation: 'fade' }} />
      )}
    </Stack.Navigator>
  );
}

export { RootNavigator };
