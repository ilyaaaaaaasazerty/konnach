/** The assistant engine (CONTRACT-3.md). Screens import everything from here. */

export type {
  ProductRef,
  ProposedAction,
  ActionKind,
  ActionCard,
  ChatMessage,
  ActionView,
  ExecuteResult,
  ProductMatch,
  AssistantErrorCode,
} from './types';

export {
  AssistantError,
  ASSISTANT_MSG,
  transcribe,
  ask,
  listModels,
  testConnection,
  setApiKey,
  hasApiKey,
  normalizeBaseUrl,
  isChatModelId,
  isSpeechModelId,
} from './provider';

export {
  describeAction,
  executeAction,
  matchProducts,
  resolveActionRefs,
  setActionProduct,
  findContactByName,
} from './engine';

export { normalizeText, normalizeKey } from './normalize';
export { makeCards } from '../store/assistant';
