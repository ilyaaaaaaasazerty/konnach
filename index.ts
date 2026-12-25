import 'react-native-gesture-handler';
import { I18nManager } from 'react-native';
import { registerRootComponent } from 'expo';

// Arabic-only app: force right-to-left layout before anything renders.
// (On the very first launch after install the native side applies it on the next start.)
I18nManager.allowRTL(true);
I18nManager.forceRTL(true);

import App from './App';

registerRootComponent(App);
