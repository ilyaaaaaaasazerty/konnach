import {
  AudioQuality,
  getRecordingPermissionsAsync,
  IOSOutputFormat,
  requestRecordingPermissionsAsync,
  setAudioModeAsync,
  useAudioRecorder,
  useAudioRecorderState,
  type RecordingOptions,
} from 'expo-audio';
import { File } from 'expo-file-system';
import { useCallback, useEffect, useRef, useState } from 'react';

/** Compact speech format: mono, 16 kHz, AAC in an m4a container (about 4 KB per second). */
const SPEECH_OPTIONS: RecordingOptions = {
  extension: '.m4a',
  sampleRate: 16000,
  numberOfChannels: 1,
  bitRate: 32000,
  isMeteringEnabled: true,
  android: { outputFormat: 'mpeg4', audioEncoder: 'aac', audioSource: 'voice_recognition' },
  ios: { outputFormat: IOSOutputFormat.MPEG4AAC, audioQuality: AudioQuality.MEDIUM },
  web: { mimeType: 'audio/webm', bitsPerSecond: 32000 },
};

export const MAX_RECORD_SECONDS = 60;

export type MicPermission = 'granted' | 'ask' | 'blocked';

/** Removes a recording once it is no longer needed. Never throws. */
export function deleteRecording(uri: string | null | undefined): void {
  if (!uri) return;
  try {
    const file = new File(uri);
    if (file.exists) file.delete();
  } catch {
    // already gone, or not a local file
  }
}

export async function checkMicPermission(): Promise<MicPermission> {
  try {
    const p = await getRecordingPermissionsAsync();
    if (p.granted) return 'granted';
    return p.canAskAgain ? 'ask' : 'blocked';
  } catch {
    return 'ask';
  }
}

export async function requestMicPermission(): Promise<MicPermission> {
  try {
    const p = await requestRecordingPermissionsAsync();
    if (p.granted) return 'granted';
    return p.canAskAgain ? 'ask' : 'blocked';
  } catch {
    return 'blocked';
  }
}

/**
 * Tap-to-start / tap-to-stop recorder.
 * `start` resolves false when the recorder could not start (the caller checks the permission first).
 * `stop` resolves the file URI (the caller deletes it after transcription); `cancel` deletes it.
 * `onMaxReached` fires once when the cap is hit: the caller should then call `stop`.
 */
export function useVoiceRecorder(onMaxReached?: () => void) {
  const recorder = useAudioRecorder(SPEECH_OPTIONS);
  const state = useAudioRecorderState(recorder, 120);
  const [recording, setRecording] = useState(false);
  const activeRef = useRef(false);
  const busyRef = useRef(false);
  const maxRef = useRef(onMaxReached);
  maxRef.current = onMaxReached;

  const start = useCallback(async (): Promise<boolean> => {
    if (activeRef.current || busyRef.current) return false;
    busyRef.current = true;
    try {
      await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
      await recorder.prepareToRecordAsync();
      recorder.record();
      activeRef.current = true;
      setRecording(true);
      return true;
    } catch {
      activeRef.current = false;
      setRecording(false);
      return false;
    } finally {
      busyRef.current = false;
    }
  }, [recorder]);

  const stop = useCallback(async (): Promise<string | null> => {
    if (!activeRef.current) return null;
    activeRef.current = false;
    setRecording(false);
    let uri: string | null = null;
    try {
      await recorder.stop();
      uri = recorder.uri ?? null;
    } catch {
      uri = null;
    }
    setAudioModeAsync({ allowsRecording: false }).catch(() => {});
    return uri;
  }, [recorder]);

  const cancel = useCallback(async (): Promise<void> => {
    deleteRecording(await stop());
  }, [stop]);

  const seconds = recording ? Math.floor((state.durationMillis ?? 0) / 1000) : 0;

  useEffect(() => {
    if (recording && (state.durationMillis ?? 0) >= MAX_RECORD_SECONDS * 1000 && activeRef.current) {
      maxRef.current?.();
    }
  }, [recording, state.durationMillis]);

  // Leaving the screen while recording: stop and throw the file away.
  useEffect(
    () => () => {
      if (!activeRef.current) return;
      activeRef.current = false;
      try {
        const uri = recorder.uri;
        recorder
          .stop()
          .then(() => deleteRecording(uri ?? recorder.uri))
          .catch(() => {});
      } catch {
        // recorder already released
      }
    },
    [recorder],
  );

  // Metering is in dBFS (about -60 = silence, 0 = loudest). Map to 0..1.
  const db = typeof state.metering === 'number' ? state.metering : -60;
  const level = recording ? Math.max(0, Math.min(1, (db + 55) / 50)) : 0;

  return { recording, seconds, level, start, stop, cancel };
}

export function formatTimer(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/**
 * Permission-aware start: `begin()` starts right away when the microphone is allowed,
 * otherwise opens the Arabic explanation sheet (spread `sheet` into `MicPermissionSheet`).
 */
export function useMicStart(start: () => Promise<boolean>, onFailed: () => void) {
  const [sheetVisible, setSheetVisible] = useState(false);
  const [status, setStatus] = useState<MicPermission>('ask');

  const run = useCallback(async () => {
    if (!(await start())) onFailed();
  }, [start, onFailed]);

  const begin = useCallback(async () => {
    const p = await checkMicPermission();
    setStatus(p);
    if (p === 'granted') await run();
    else setSheetVisible(true);
  }, [run]);

  const onAllow = useCallback(async () => {
    const p = await requestMicPermission();
    setStatus(p);
    if (p === 'granted') {
      setSheetVisible(false);
      await run();
    }
  }, [run]);

  const onClose = useCallback(() => setSheetVisible(false), []);

  return { begin, sheet: { visible: sheetVisible, status, onClose, onAllow } };
}
