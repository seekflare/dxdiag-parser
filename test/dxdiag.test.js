import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  cleanCpu,
  isIntegratedGpu,
  modelKey,
  parseDxDiag,
  parseDxDiagBuffer,
  pickPrimaryAdapter,
  readReportText,
} from '../src/index.js';

const rootDir = join(dirname(fileURLToPath(import.meta.url)), '..');

const dualGpuReport = `
------------------
System Information
------------------
Machine name: EXAMPLE-PC
Operating System: Windows 11 Pro 64-bit (10.0, Build 26100)
Processor: 12th Gen Intel(R) Core(TM) i5-12400F (12 CPUs), ~2.5GHz
Memory: 16384MB RAM
---------------
Display Devices
---------------
Card name: Intel(R) UHD Graphics 630
Display Memory: 8256 MB
Shared Memory: 8192 MB
Card name: Microsoft Basic Display Driver
Dedicated Memory: 0 MB
Card name: Virtual Display Adapter
Device Type: n/a
D3D Status: Not Available
Dedicated Memory: 0 MB
Card name: NVIDIA GeForce RTX 4060 Laptop GPU
Dedicated Memory: 8031 MB
Shared Memory: 8192 MB
------------------------
Disk & DVD/CD-ROM Drives
------------------------
      Drive: C:
 Free Space: 120.4 GB
Total Space: 476.9 GB
File System: NTFS
      Drive: D:
 Free Space: 512.2 GB
Total Space: 953.8 GB
File System: NTFS
`;

test('parseDxDiag keeps memory per adapter, filters virtual renderers, ignores machine name, and picks largest free drive', () => {
  const result = parseDxDiag(dualGpuReport);
  assert.equal(result.cpu, 'Intel Core i5-12400F');
  assert.equal(result.os, 'windows11');
  assert.equal(result.ram, 16);
  assert.deepEqual(result.adapters, [
    { gpu: 'Intel UHD Graphics 630', vram: null, dedicatedMb: null, sharedVram: 8, integrated: true },
    { gpu: 'NVIDIA GeForce RTX 4060 Laptop GPU', vram: 8, dedicatedMb: 8031, sharedVram: 8, integrated: false },
  ]);
  assert.equal(pickPrimaryAdapter(result.adapters).gpu, 'NVIDIA GeForce RTX 4060 Laptop GPU');
  assert.deepEqual(result.storage, { drive: 'D:', freeGb: 512 });
  assert.equal(Object.hasOwn(result, 'machineName'), false);
});

test('parseDxDiag handles localized Windows 11 and integrated Arc 140T dedicated vs shared VRAM', () => {
  const arc140tReport = `
------------------
System Information
------------------
Operating System: Windows 11 家庭版 中文版 64-bit (10.0, Build 26100)
Processor: Intel(R) Core(TM) Ultra 7 255H (16 CPUs), ~2.0GHz
Memory: 32768MB RAM
---------------
Display Devices
---------------
Card name: Intel(R) Arc(TM) 140T GPU (16GB)
Device Type: Full Device (POST)
Display Memory: 18475 MB
Dedicated Memory: 128 MB
Shared Memory: 18347 MB
Hybrid Graphics GPU: Integrated
Card name: Intel(R) Arc(TM) 140T GPU (16GB)
Device Type: Full Device (POST)
Display Memory: 18475 MB
Dedicated Memory: 128 MB
Shared Memory: 18347 MB
Hybrid Graphics GPU: Integrated
Card name: Unknown
Device Type: n/a
Dedicated Memory: n/a
D3D Status: Not Available
------------------------
Disk & DVD/CD-ROM Drives
------------------------
      Drive: C:
 Free Space: 23.4 GB
File System: NTFS
      Drive: D:
 Free Space: 243.0 GB
File System: NTFS
`;
  const parsed = parseDxDiag(arc140tReport);
  assert.equal(parsed.cpu, 'Intel Core Ultra 7 255H');
  assert.equal(parsed.ram, 32);
  assert.equal(parsed.os, 'windows11');
  assert.deepEqual(parsed.adapters, [
    { gpu: 'Intel Arc 140T GPU (16GB)', vram: 0.13, dedicatedMb: 128, sharedVram: 18, integrated: true },
  ]);
  assert.deepEqual(parsed.storage, { drive: 'D:', freeGb: 243 });
});

test('isIntegratedGpu and pickPrimaryAdapter distinguish modern integrated GPUs from discrete GPUs', () => {
  assert.equal(isIntegratedGpu('Intel(R) Arc(TM) 140T GPU (16GB)'), true);
  assert.equal(isIntegratedGpu('Intel Arc 130V GPU (8GB)'), true);
  assert.equal(isIntegratedGpu('Intel(R) Arc(TM) Graphics'), true);
  assert.equal(isIntegratedGpu('AMD Radeon 890M'), true);
  assert.equal(isIntegratedGpu('Intel Arc B580'), false);
  assert.equal(isIntegratedGpu('Intel Arc A770'), false);
  assert.equal(isIntegratedGpu('Radeon RX 7600M'), false);
  assert.equal(isIntegratedGpu('NVIDIA GeForce RTX 4060 Laptop GPU'), false);

  const hybridReport = `
---------------
Display Devices
---------------
Card name: Intel(R) Arc(TM) 140T GPU (16GB)
Dedicated Memory: 128 MB
Shared Memory: 18347 MB
Hybrid Graphics GPU: Integrated
Card name: NVIDIA GeForce RTX 5060 Laptop GPU
Hybrid Graphics GPU: Discrete
`;
  const parsed = parseDxDiag(hybridReport);
  assert.equal(pickPrimaryAdapter(parsed.adapters).gpu, 'NVIDIA GeForce RTX 5060 Laptop GPU');
});

test('modelKey and cleanCpu normalize desktop/mobile GPU suffixes and CPU clock strings', () => {
  assert.equal(cleanCpu('12th Gen Intel(R) Core(TM) i5-12400F (12 CPUs), ~2.5GHz'), 'Intel Core i5-12400F');
  assert.equal(cleanCpu('AMD Ryzen 7 7840HS w/ Radeon 780M Graphics'), 'AMD Ryzen 7 7840HS');
  assert.equal(modelKey('NVIDIA GeForce RTX 4060 8GB', 'gpu'), 'rtx 4060');
  assert.equal(modelKey('GeForce RTX 3050 (8GB)', 'gpu'), 'rtx 3050');
  assert.equal(modelKey('GeForce RTX 4060 (Laptop)', 'gpu'), 'rtx 4060 laptop gpu');
  assert.equal(modelKey('GeForce RTX 4070 8 GB Mobile', 'gpu'), 'rtx 4070 laptop gpu');
  assert.equal(modelKey('NVIDIA GeForce GTX 1650 Ti', 'gpu'), 'gtx 1650 ti laptop gpu');
  assert.equal(modelKey('NVIDIA GeForce GTX 1650 with Max-Q Design', 'gpu'), 'gtx 1650 laptop gpu');
  assert.equal(modelKey('Intel(R) Arc(TM) 140T GPU (16GB)', 'gpu'), 'arc 140t');
  assert.equal(modelKey('AMD Radeon(TM) 890M Graphics', 'gpu'), '890m');
  assert.equal(modelKey('Intel Arc B580', 'gpu'), 'arc b580');
  assert.equal(modelKey('12th Gen Intel(R) Core(TM) i5-12400F (12 CPUs), ~2.5GHz', 'cpu'), 'i5-12400f');
});

test('parseDxDiag classifies Windows 10, Windows on ARM, and older/32-bit Windows accurately', () => {
  assert.equal(parseDxDiag('Operating System: Windows 10 Pro 64-bit (10.0, Build 19045)').os, 'windows10');
  assert.equal(parseDxDiag('Operating System: Windows 11 Home 64-bit\nProcessor: Snapdragon(R) X Elite').os, 'windows-arm');
  assert.equal(parseDxDiag('Operating System: Windows 10 Home 32-bit').os, 'windows-other');
  assert.equal(parseDxDiag('Operating System: Windows 7 Professional 64-bit').os, 'windows-other');
});

test('parseDxDiag returns null for unrelated text files', () => {
  assert.equal(parseDxDiag('Name: Example\nShared Memory: 9999 MB'), null);
});

test('readReportText and parseDxDiagBuffer decode UTF-16 LE, UTF-16 BE, and UTF-8 buffers', () => {
  const utf16leBom = Buffer.from('\uFEFF' + dualGpuReport, 'utf16le');
  assert.equal(parseDxDiag(readReportText(utf16leBom)).os, 'windows11');
  assert.equal(parseDxDiagBuffer(utf16leBom).ram, 16);

  const utf16leNoBom = Buffer.from(dualGpuReport, 'utf16le');
  assert.equal(parseDxDiagBuffer(utf16leNoBom).cpu, 'Intel Core i5-12400F');

  const utf16beBom = Buffer.from(utf16leBom);
  utf16beBom.swap16();
  assert.equal(parseDxDiagBuffer(utf16beBom).os, 'windows11');

  const utf8Buf = Buffer.from(dualGpuReport, 'utf8');
  assert.equal(parseDxDiagBuffer(utf8Buf).storage.freeGb, 512);
});

test('bundled examples/sample-dxdiag.txt parses with discrete GPU selected as primary', () => {
  const sample = readFileSync(join(rootDir, 'examples', 'sample-dxdiag.txt'));
  const parsed = parseDxDiagBuffer(sample);
  assert.equal(parsed.cpu, 'Intel Core i7-13700H');
  assert.equal(parsed.ram, 16);
  assert.equal(parsed.os, 'windows11');
  assert.equal(parsed.adapters.length, 2);
  assert.equal(pickPrimaryAdapter(parsed.adapters).gpu, 'NVIDIA GeForce RTX 4060 Laptop GPU');
  assert.deepEqual(parsed.storage, { drive: 'D:', freeGb: 512 });
});

test('docs/dxdiag-parser.js stays byte-for-byte in sync with src/index.js', () => {
  const src = readFileSync(join(rootDir, 'src', 'index.js'), 'utf8');
  const docsCopy = readFileSync(join(rootDir, 'docs', 'dxdiag-parser.js'), 'utf8');
  assert.equal(docsCopy, src);
});

test('docs/demo.js SAMPLE_REPORT stays in sync with examples/sample-dxdiag.txt', () => {
  const sample = readFileSync(join(rootDir, 'examples', 'sample-dxdiag.txt'), 'utf8').replace(/\r\n/g, '\n').trim();
  const demoJs = readFileSync(join(rootDir, 'docs', 'demo.js'), 'utf8').replace(/\r\n/g, '\n');
  assert.ok(demoJs.includes(sample), 'docs/demo.js SAMPLE_REPORT must match examples/sample-dxdiag.txt');
});

test('docs/index.html contains canonical metadata and a standard dofollow link to caniplayleonida.com', () => {
  const html = readFileSync(join(rootDir, 'docs', 'index.html'), 'utf8');
  assert.match(html, /<link rel="canonical" href="https:\/\/seekflare\.github\.io\/dxdiag-parser\/">/);
  const links = html.match(/<a\b[^>]*href="https:\/\/caniplayleonida\.com\/"[^>]*>/g) ?? [];
  assert.ok(links.length >= 1, 'Expected at least one link to https://caniplayleonida.com/');
  for (const tag of links) {
    assert.doesNotMatch(tag, /\bnofollow\b/i, 'GitHub Pages link should remain a standard dofollow link');
  }
});
