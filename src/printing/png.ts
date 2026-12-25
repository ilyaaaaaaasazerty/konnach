import UPNG from 'upng-js';
import { base64ToBytes, RgbaImage } from './escpos';

/** Decodes a base64 PNG (as returned by react-native-view-shot with result "base64") to RGBA8 pixels. */
export function decodePngBase64(b64: string): RgbaImage {
  const bytes = base64ToBytes(b64);
  // UPNG wants an ArrayBuffer that starts at the PNG signature.
  const buf = bytes.byteOffset === 0 && bytes.byteLength === bytes.buffer.byteLength
    ? (bytes.buffer as ArrayBuffer)
    : (bytes.slice().buffer as ArrayBuffer);
  const img = UPNG.decode(buf);
  const frames = UPNG.toRGBA8(img);
  if (!frames.length || !img.width || !img.height) throw new Error('empty png');
  return { width: img.width, height: img.height, data: new Uint8Array(frames[0]) };
}
