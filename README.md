# dxdiag-parser

[![CI](https://github.com/seekflare/dxdiag-parser/actions/workflows/ci.yml/badge.svg)](https://github.com/seekflare/dxdiag-parser/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)

Zero-dependency JavaScript / ESM parser for Windows `DxDiag.txt` hardware reports. Works identically in modern browsers and Node.js (`>=20`) with full TypeScript declarations.

## Live Demo & Production Use

- **Interactive Browser Demo (GitHub Pages):** [seekflare.github.io/dxdiag-parser](https://seekflare.github.io/dxdiag-parser/) — inspect any local `DxDiag.txt` file or bundled sample directly in your browser with zero uploads.
- **Production Hardware Checker:** This local, zero-upload parsing engine powers [**Can I Run Leonida**](https://caniplayleonida.com/), a free browser-only PC hardware checker that compares desktop and gaming laptop CPU, GPU, RAM, dedicated VRAM, Windows OS, and SSD specs locally without downloads, sign-ups, or WebGL fingerprinting.

## Why parse `DxDiag.txt` locally instead of browser APIs or `.exe` scanners?

- **Browsers cannot read full PC specs accurately:** `navigator.deviceMemory` caps reported RAM at `8 GB` even on 16 GB or 32 GB systems; WebGL strings cannot identify exact CPU models, dedicated VRAM, or drive free space, and expose fingerprinting signals.
- **Native `.exe` scanners force unnecessary installs:** Asking users to run a downloaded executable just to check hardware specs creates avoidable security and trust friction.
- **Windows already ships `dxdiag`:** Users press `Win + R`, run `dxdiag`, click **Save All Information…**, and pass the resulting `DxDiag.txt` into a local browser parser—zero network uploads, zero executables, and no machine identifiers retained.

## Features

- **Automatic encoding detection:** Decodes UTF-16 LE, UTF-16 BE (with or without BOM), and UTF-8 exports via `TextDecoder`.
- **Dual-GPU laptop handling:** Keeps dedicated and shared memory per display adapter, detects integrated GPUs (including Intel Arc 130V/140T/140V, Iris Xe, UHD, and AMD 660M–890M), filters out virtual/Microsoft Basic renderers, and prioritizes the discrete GPU with `pickPrimaryAdapter()`.
- **Dedicated vs. shared VRAM clarity:** Preserves both nominal GB (`vram`) and exact MB (`dedicatedMb`) alongside `sharedVram` so integrated GPUs aren't confused with dedicated VRAM cards.
- **Largest free storage drive:** Extracts available free space across `TB`, `GB`, and `MB` entries and picks the drive with the most available space (preferring NTFS on ties).
- **Model normalization helpers:** Includes `cleanCpu()` and `modelKey()` to normalize trademarks, clock speeds, Max-Q / Laptop suffixes, and trailing VRAM annotations.
- **Privacy by design:** Ignores `Machine name`, `Machine Id`, user paths, and driver logs; parses purely in memory with zero dependencies.

## Usage

### Browser (`<input type="file">`)

```js
import { parseDxDiagBuffer, pickPrimaryAdapter } from './src/index.js';

fileInput.addEventListener('change', async (event) => {
  const file = event.target.files?.[0];
  if (!file) return;

  const buffer = await file.arrayBuffer();
  const report = parseDxDiagBuffer(buffer);
  if (!report) {
    console.error('Not a recognized DxDiag.txt report');
    return;
  }

  const primaryGpu = pickPrimaryAdapter(report.adapters);
  console.log({ report, primaryGpu });
});
```

### Node.js

```js
import { readFileSync } from 'node:fs';
import { parseDxDiagBuffer, pickPrimaryAdapter, modelKey } from './src/index.js';

const bytes = readFileSync('./examples/sample-dxdiag.txt');
const report = parseDxDiagBuffer(bytes);
const primary = pickPrimaryAdapter(report.adapters);

console.log(report);
console.log('Primary GPU key:', modelKey(primary.gpu, 'gpu'));
```

### Example output

Parsing `examples/sample-dxdiag.txt` produces:

```json
{
  "cpu": "Intel Core i7-13700H",
  "ram": 16,
  "os": "windows11",
  "adapters": [
    {
      "gpu": "Intel Iris Xe Graphics",
      "vram": 0.13,
      "dedicatedMb": 128,
      "sharedVram": 8,
      "integrated": true
    },
    {
      "gpu": "NVIDIA GeForce RTX 4060 Laptop GPU",
      "vram": 8,
      "dedicatedMb": 8031,
      "sharedVram": 8,
      "integrated": false
    }
  ],
  "storage": {
    "drive": "D:",
    "freeGb": 512
  }
}
```

## API

| Export | Description |
| --- | --- |
| `readReportText(input)` | Decodes an `ArrayBuffer` or `ArrayBufferView` (`Uint8Array`, Node `Buffer`) from UTF-16 LE, UTF-16 BE, or UTF-8 into a string. |
| `parseDxDiag(text)` | Parses a decoded `DxDiag.txt` string into `{ cpu, ram, os, adapters, storage }`, or returns `null` if no hardware fields are present. |
| `parseDxDiagBuffer(input)` | Convenience helper combining `readReportText(input)` and `parseDxDiag(...)`. |
| `pickPrimaryAdapter(adapters)` | Returns the primary display adapter, preferring discrete GPUs over integrated GPUs and breaking ties by highest dedicated VRAM. |
| `isIntegratedGpu(name)` | Returns `true` for known integrated GPU families (Intel UHD/HD/Iris/Arc iGPU, AMD Vega/660M–890M, Microsoft Basic). |
| `cleanCpu(value)` | Strips generation prefixes, trademarks, thread counts, clock speeds, and bundled iGPU suffixes from CPU strings. |
| `modelKey(value, type)` | Normalizes CPU (`'cpu'`) or GPU (`'gpu'`) names into consistent lookup keys (handles `(Laptop)`, `Max-Q`, and VRAM capacity suffixes). |
| `removeTrademark(value)` | Removes `®`, `™`, `(R)`, and `(TM)` trademark markers from hardware strings. |
| `reportMemory(value)` | Converts a MB memory string from `DxDiag.txt` into GB (snapping to nominal integer GB when within `0.25 GB`). |
| `extractSection(text, heading)` | Extracts the text body under a dashed `DxDiag.txt` section header (e.g. `Display Devices` or `Disk & DVD/CD-ROM Drives`). |
| `parseSpaceGb(value, unit?)` | Converts a numeric storage value in `TB`, `GB`, or `MB` into normalized GB. |

Full TypeScript types live in [`src/index.d.ts`](src/index.d.ts).

## Development & Tests

```bash
npm test
```

Runs the built-in Node test runner (`node --test`) with zero external dependencies.

## Scope & Independence

`dxdiag-parser` is an independent open-source text parser for Microsoft DirectX Diagnostic Tool (`dxdiag`) reports. It contains no executables, no game files, and no third-party telemetry, and is not affiliated with Microsoft or any game publisher.

## License

[MIT](LICENSE)
