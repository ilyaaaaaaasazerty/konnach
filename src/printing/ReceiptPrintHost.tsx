import React, { useEffect, useRef, useState } from 'react';
import { LayoutChangeEvent, PixelRatio, StyleSheet, View } from 'react-native';
import { captureRef } from 'react-native-view-shot';
import type { PaperWidth } from '../store/printer';
import { PAPER_DOTS } from './escpos';
import { ReceiptView } from './ReceiptView';
import type { ReceiptData } from './types';
import { LabelView } from './LabelView';
import type { LabelData } from './barcode';

type Job = {
  key: number;
  data: ReceiptData | null;
  label?: LabelData;
  paper: PaperWidth;
  resolve: (pngBase64: string) => void;
  reject: (e: Error) => void;
};

/* ---------- imperative bridge (same pattern as CashFlowHost) ---------- */

let submit: ((job: Job) => void) | null = null;
let counter = 0;
let queue: Promise<unknown> = Promise.resolve();

const CAPTURE_TIMEOUT_MS = 10000;

/**
 * Renders the receipt off-screen at exactly the paper's dot width and returns it as a base64 PNG
 * whose width is 384 (58 mm) or 576 (80 mm) pixels. Calls are serialized.
 */
export function captureReceiptPng(data: ReceiptData, paper: PaperWidth): Promise<string> {
  return captureJob(data, undefined, paper);
}

export function captureLabelPng(label: LabelData, paper: PaperWidth): Promise<string> {
  return captureJob(null, label, paper);
}

function captureJob(data: ReceiptData | null, label: LabelData | undefined, paper: PaperWidth): Promise<string> {
  const run = () =>
    new Promise<string>((resolve, reject) => {
      if (!submit) {
        reject(new Error('print host not mounted'));
        return;
      }
      const timer = setTimeout(() => reject(new Error('capture timeout')), CAPTURE_TIMEOUT_MS);
      counter += 1;
      submit({
        key: counter,
        data,
        label,
        paper,
        resolve: (v) => {
          clearTimeout(timer);
          resolve(v);
        },
        reject: (e) => {
          clearTimeout(timer);
          reject(e);
        },
      });
    });
  const p = queue.then(run, run);
  queue = p.catch(() => undefined);
  return p;
}

const nextFrame = () => new Promise<void>((r) => requestAnimationFrame(() => r()));

/** Mounted once at the app root by wiring. Invisible, never intercepts touches. */
export function ReceiptPrintHost(): React.JSX.Element {
  const [job, setJob] = useState<Job | null>(null);

  useEffect(() => {
    const handler = (j: Job) => setJob(j);
    submit = handler;
    return () => {
      if (submit === handler) submit = null;
    };
  }, []);

  return (
    <View pointerEvents="none" style={styles.host}>
      {job ? <CaptureJob key={job.key} job={job} onDone={() => setJob(null)} /> : null}
    </View>
  );
}

function CaptureJob({ job, onDone }: { job: Job; onDone: () => void }) {
  const ref = useRef<React.ComponentRef<typeof View>>(null);
  const started = useRef(false);
  const dots = PAPER_DOTS[job.paper] ?? 384;
  // 1 layout pixel = 1 printer dot, so the capture needs no resampling.
  const widthDp = dots / PixelRatio.get();

  const onLayout = async (e: LayoutChangeEvent) => {
    if (started.current) return;
    const { height } = e.nativeEvent.layout;
    if (!height) return;
    started.current = true;
    try {
      // let fonts/text finish drawing before the snapshot
      await nextFrame();
      await nextFrame();
      const pxHeight = Math.max(1, Math.round(height * PixelRatio.get()));
      const b64 = await captureRef(ref, { format: 'png', result: 'base64', width: dots, height: pxHeight });
      job.resolve(b64);
    } catch (err) {
      job.reject(err instanceof Error ? err : new Error(String(err)));
    } finally {
      onDone();
    }
  };

  return (
    <View ref={ref} collapsable={false} onLayout={onLayout} style={[styles.sheet, { width: widthDp }]}>
      {job.label ? <LabelView data={job.label} width={widthDp} dots={dots} /> : job.data ? <ReceiptView data={job.data} widthPx={widthDp} paperWidth={job.paper} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  // Zero-size anchor at the top corner; the sheet hangs outside the screen.
  host: { position: 'absolute', top: 0, start: 0, width: 0, height: 0, overflow: 'visible' },
  sheet: { position: 'absolute', top: 0, start: -10000, backgroundColor: '#FFFFFF' },
});
