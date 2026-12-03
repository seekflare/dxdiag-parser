export type DxDiagOs = 'windows11' | 'windows10' | 'windows-arm' | 'windows-other' | '';

export interface DxDiagAdapter {
  /** Cleaned GPU name with trademark symbols stripped. */
  gpu: string;
  /** Dedicated VRAM in GB (rounded to nominal integer when within 0.25 GB), or null when unavailable. */
  vram: number | null;
  /** Raw dedicated VRAM in MB from DxDiag, or null when unavailable. */
  dedicatedMb: number | null;
  /** Shared system memory reported for the GPU in GB, or null when unavailable. */
  sharedVram: number | null;
  /** True when the adapter is detected as an integrated GPU. */
  integrated: boolean;
}

export interface DxDiagStorage {
  /** Drive letter with the most free space (e.g. "D:"). */
  drive: string;
  /** Free space on that drive in GB. */
  freeGb: number;
}

export interface DxDiagReport {
  /** Cleaned CPU model string. */
  cpu: string;
  /** Installed system RAM in GB, or null when missing. */
  ram: number | null;
  /** Normalized Windows OS classification. */
  os: DxDiagOs;
  /** Deduplicated physical display adapters (virtual/basic renderers filtered out). */
  adapters: DxDiagAdapter[];
  /** Drive with the largest available free space, or null when missing. */
  storage: DxDiagStorage | null;
}

export function removeTrademark(value: string): string;
export function cleanCpu(value: string): string;
export function modelKey(value: string, type?: 'cpu' | 'gpu'): string;
export function reportMemory(value: string | null | undefined): number | null;
export function extractSection(text: string, heading: string): string;
export function parseSpaceGb(value: string | number | null | undefined, unit?: string): number | null;
export function isIntegratedGpu(name: string): boolean;
export function pickPrimaryAdapter(adapters: readonly DxDiagAdapter[]): DxDiagAdapter | null;
export function parseDxDiag(text: string): DxDiagReport | null;
export function readReportText(input: ArrayBuffer | ArrayBufferView): string;
export function parseDxDiagBuffer(input: ArrayBuffer | ArrayBufferView): DxDiagReport | null;
