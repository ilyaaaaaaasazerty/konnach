import React, { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { DarkTheme, NavigationContainer, Theme } from '@react-navigation/native';
import { Cairo_400Regular, Cairo_600SemiBold, Cairo_700Bold, useFonts } from '@expo-google-fonts/cairo';

import RootNavigator from './src/navigation';
import { CashFlowHost } from './src/components/CashFlowAnimation';
import { ReceiptPrintHost } from './src/printing';
import { startAutoSync } from './src/sync';
import { colors, fonts } from './src/theme';
import * as SplashScreen from 'expo-splash-screen';

// Keep the native splash visible while the app fonts load.
SplashScreen.preventAutoHideAsync().catch(() => {});

const navTheme: Theme = {
  ...DarkTheme,
  dark: true,
  colors: {
    ...DarkTheme.colors,
    primary: colors.primary,
    background: colors.bg,
    card: colors.surface,
    text: colors.text,
    border: colors.border,
    notification: colors.primary,
  },
  fonts: {
    regular: { fontFamily: fonts.regular, fontWeight: '400' },
    medium: { fontFamily: fonts.semibold, fontWeight: '600' },
    bold: { fontFamily: fonts.bold, fontWeight: '700' },
    heavy: { fontFamily: fonts.bold, fontWeight: '700' },
  },
};

export default function App() {
  const [fontsLoaded, fontError] = useFonts({ Cairo_400Regular, Cairo_600SemiBold, Cairo_700Bold });
  const ready = fontsLoaded || !!fontError;

  useEffect(() => startAutoSync(), []);
  useEffect(() => {
    if (ready) SplashScreen.hideAsync().catch(() => {});
  }, [ready]);

  return (
    <GestureHandlerRootView style={styles.root}>
      <StatusBar style="light" />
      {ready ? (
        <SafeAreaProvider>
          <NavigationContainer theme={navTheme}>
            <RootNavigator />
          </NavigationContainer>
          {/* Money animation overlay, drawn above every screen. */}
          <CashFlowHost />
          <ReceiptPrintHost />
        </SafeAreaProvider>
      ) : (
        // Same colour as the native splash, so loading the fonts looks like one continuous splash.
        <View style={styles.root} />
      )}
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
});
