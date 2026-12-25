import { Alert, Platform, ToastAndroid } from 'react-native';

/** Arabic destructive confirmation dialog. */
export function confirm(title: string, message: string, onConfirm: () => void, confirmLabel = 'حذف'): void {
  Alert.alert(
    title,
    message,
    [
      { text: 'إلغاء', style: 'cancel' },
      { text: confirmLabel, style: 'destructive', onPress: onConfirm },
    ],
    { cancelable: true },
  );
}

export function toast(message: string): void {
  if (Platform.OS === 'android') ToastAndroid.show(message, ToastAndroid.SHORT);
  else Alert.alert('', message);
}
