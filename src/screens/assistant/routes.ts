import type React from 'react';
import AssistantHomeScreen from './AssistantHomeScreen';
import AssistantSettingsScreen from './AssistantSettingsScreen';
import AssistantSpokenNamesScreen from './AssistantSpokenNamesScreen';

/** `AssistantHome` is also a bottom tab: the navigator filters it out when spreading these into the stack. */
export const assistantRoutes: { name: string; component: React.ComponentType<any> }[] = [
  { name: 'AssistantHome', component: AssistantHomeScreen },
  { name: 'AssistantSettings', component: AssistantSettingsScreen },
  { name: 'AssistantSpokenNames', component: AssistantSpokenNamesScreen },
];
