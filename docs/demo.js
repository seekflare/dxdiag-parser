import { modelKey, parseDxDiag, parseDxDiagBuffer, pickPrimaryAdapter } from './dxdiag-parser.js';

const SAMPLE_REPORT = `------------------
System Information
------------------
      Time of this report: 12/3/2026, 14:20:00
             Machine name: DEMO-LAPTOP
               Machine Id: {00000000-0000-0000-0000-000000000000}
         Operating System: Windows 11 Home 64-bit (10.0, Build 26100)
                 Language: English (Regional Setting: English)
      System Manufacturer: Example Systems
             System Model: Gaming Laptop 16
                Processor: 13th Gen Intel(R) Core(TM) i7-13700H (20 CPUs), ~2.4GHz
                   Memory: 16384MB RAM
      Available OS Memory: 16024MB RAM

---------------
Display Devices
---------------
           Card name: Intel(R) Iris(R) Xe Graphics
        Manufacturer: Intel Corporation
         Device Type: Full Device (POST)
      Display Memory: 8140 MB
    Dedicated Memory: 128 MB
       Shared Memory: 8012 MB
 Hybrid Graphics GPU: Integrated

           Card name: Microsoft Basic Display Driver
        Manufacturer: (Standard display types)
         Device Type: Render-Only Device
    Dedicated Memory: 0 MB

           Card name: NVIDIA GeForce RTX 4060 Laptop GPU
        Manufacturer: NVIDIA
         Device Type: Full Device
      Display Memory: 16043 MB
    Dedicated Memory: 8031 MB
       Shared Memory: 8012 MB
 Hybrid Graphics GPU: Discrete

------------------------
Disk & DVD/CD-ROM Drives
------------------------
      Drive: C:
 Free Space: 118.4 GB
Total Space: 476.9 GB
File System: NTFS
      Model: NVMe SSD 512GB

      Drive: D:
 Free Space: 512.2 GB
Total Space: 953.8 GB
File System: NTFS
      Model: NVMe SSD 1TB`;

const fileInput = document.getElementById('dxdiag-file');
const loadSampleBtn = document.getElementById('load-sample');
const clearBtn = document.getElementById('clear-demo');
const copyBtn = document.getElementById('copy-json');
const statusEl = document.getElementById('status');
const summaryGrid = document.getElementById('summary-grid');
const jsonOutput = document.getElementById('json-output');

const outCpu = document.getElementById('out-cpu');
const outGpu = document.getElementById('out-gpu');
const outVram = document.getElementById('out-vram');
const outRam = document.getElementById('out-ram');
const outOs = document.getElementById('out-os');
const outStorage = document.getElementById('out-storage');

const osLabels = {
  windows11: 'Windows 11 (x64)',
  windows10: 'Windows 10 (x64)',
  'windows-arm': 'Windows on ARM',
  'windows-other': 'Older / 32-bit Windows',
};

let lastJson = '';

function renderReport(report, label) {
  if (!report) {
    summaryGrid.hidden = true;
    copyBtn.hidden = true;
    lastJson = '';
    statusEl.textContent = 'Could not recognize hardware fields in that file. Make sure it is a Windows DxDiag.txt export.';
    jsonOutput.textContent = '// No recognized DxDiag hardware fields found.';
    return;
  }

  const primary = pickPrimaryAdapter(report.adapters);
  const payload = {
    ...report,
    primaryAdapter: primary,
    normalizedKeys: {
      cpu: report.cpu ? modelKey(report.cpu, 'cpu') : '',
      gpu: primary ? modelKey(primary.gpu, 'gpu') : '',
    },
  };

  outCpu.textContent = report.cpu || 'Not found';
  outGpu.textContent = primary
    ? `${primary.gpu}${report.adapters.length > 1 ? ` (+${report.adapters.length - 1} other)` : ''}`
    : 'Not found';
  if (primary && primary.vram !== null) {
    outVram.textContent = primary.vram < 1 && primary.dedicatedMb !== null
      ? `${primary.vram} GB (${primary.dedicatedMb} MB)`
      : `${primary.vram} GB`;
  } else if (primary && primary.integrated && primary.sharedVram) {
    outVram.textContent = `Shared RAM only (~${primary.sharedVram} GB)`;
  } else {
    outVram.textContent = 'Not reported';
  }
  outRam.textContent = report.ram !== null ? `${report.ram} GB` : 'Not found';
  outOs.textContent = osLabels[report.os] ?? 'Unknown';
  outStorage.textContent = report.storage ? `${report.storage.drive} · ${report.storage.freeGb} GB free` : 'Not found';

  summaryGrid.hidden = false;
  lastJson = JSON.stringify(payload, null, 2);
  jsonOutput.textContent = lastJson;
  copyBtn.hidden = false;
  copyBtn.textContent = 'Copy JSON';
  statusEl.textContent = `Parsed ${label} locally in browser memory (${report.adapters.length} physical GPU${report.adapters.length === 1 ? '' : 's'} detected, zero bytes uploaded).`;
}

fileInput.addEventListener('change', async (event) => {
  const file = event.target.files?.[0];
  if (!file) return;
  try {
    const buffer = await file.arrayBuffer();
    renderReport(parseDxDiagBuffer(buffer), file.name);
  } catch {
    renderReport(null, file.name);
  }
  fileInput.value = '';
});

loadSampleBtn.addEventListener('click', () => {
  renderReport(parseDxDiag(SAMPLE_REPORT), 'bundled dual-GPU sample');
});

clearBtn.addEventListener('click', () => {
  summaryGrid.hidden = true;
  copyBtn.hidden = true;
  lastJson = '';
  jsonOutput.textContent = '// Import a DxDiag.txt file or click "Load sample" to inspect parsed output.';
  statusEl.textContent = 'Cleared. Ready for a new DxDiag.txt file or sample report.';
});

copyBtn.addEventListener('click', async () => {
  if (!lastJson) return;
  try {
    await navigator.clipboard.writeText(lastJson);
    copyBtn.textContent = 'Copied';
  } catch {
    copyBtn.textContent = 'Copy failed';
  }
});
