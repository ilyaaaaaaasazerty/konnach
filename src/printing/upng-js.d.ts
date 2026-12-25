// Minimal typings for the parts of upng-js used by the printing module (the package ships none).
declare module 'upng-js' {
  export type UpngImage = {
    width: number;
    height: number;
    depth: number;
    ctype: number;
    frames: unknown[];
    tabs: Record<string, unknown>;
    data: ArrayBuffer;
  };
  const UPNG: {
    decode(buffer: ArrayBuffer | Uint8Array): UpngImage;
    toRGBA8(img: UpngImage): ArrayBuffer[];
    encode(imgs: ArrayBuffer[], w: number, h: number, cnum: number, dels?: number[]): ArrayBuffer;
  };
  export default UPNG;
}
