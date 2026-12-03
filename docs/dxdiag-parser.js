export function removeTrademark(value) {
  return String(value ?? '').replace(/[®™]/g, '').replace(/\((?:R|TM)\)/gi, '');
}

export function cleanCpu(value) {
  return removeTrademark(value)
    .replace(/^\d{1,2}(?:st|nd|rd|th) Gen\s+/i, '')
    .replace(/\s*\(\d+ CPUs?\).*$/i, '')
    .replace(/\s+@.*$/, '')
    .replace(/\s+(?:with|w\/)\s+Radeon.*$/i, '')
    .replace(/\s+(?:\d+-core\s+)?(?:processor|cpu)$/i, '')
    .trim();
}

export function modelKey(value, type = 'gpu') {
  const text = type === 'cpu' ? cleanCpu(value) : removeTrademark(String(value ?? '').trim());
  let normalized = text.toLowerCase()
    .replace(/^(?:intel|amd|nvidia)\s+/, '')
    .replace(/^(?:core|geforce|radeon)\s+/, '')
    .replace(/\s*\((?:laptop|mobile)\)\s*$/i, ' laptop gpu')
    .replace(/\s+mobile(?:\s+gpu)?$/, ' laptop gpu')
    .replace(/\s+laptop$/, ' laptop gpu')
    .replace(/^(\d{3,4}m)\s+graphics$/, '$1')
    .replace(/\s+/g, ' ')
    .trim();
  if (type === 'gpu') {
    normalized = normalized
      .replace(/\s*\(\s*\d+\s*gb\s*\)(?=\s+(?:(?:with\s+)?max-q(?:\s+design)?|(?:laptop\s+)?gpu)$|$)/, '')
      .replace(/\s+\d+\s*gb(?=\s+(?:(?:with\s+)?max-q(?:\s+design)?|(?:laptop\s+)?gpu)$|$)/, '')
      .replace(/\s+(?:with\s+)?max-q(?:\s+design)?$/, ' laptop gpu')
      .replace(/^gtx 1650 ti$/, 'gtx 1650 ti laptop gpu')
      .replace(/^(arc\s+1[34]0[tv])\s+gpu$/, '$1')
      .replace(/^(\d{3,4}m)\s+graphics$/, '$1');
  }
  return normalized;
}

export function reportMemory(value) {
  if (!value) return null;
  const gb = Number(String(value).replace(/,/g, '')) / 1024;
  if (!Number.isFinite(gb)) return null;
  const nominal = Math.round(gb);
  return nominal > 0 && Math.abs(nominal - gb) <= 0.25 ? nominal : Number(gb.toFixed(2));
}

export function extractSection(text, heading) {
  const escaped = heading.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const start = String(text ?? '').match(new RegExp(`^-{3,}\\r?\\n${escaped}\\r?\\n-{3,}\\r?\\n`, 'im'));
  if (!start) return '';
  const rest = String(text ?? '').slice(start.index + start[0].length);
  const next = rest.match(/^-{3,}\r?\n[^\r\n]+\r?\n-{3,}\r?$/m);
  return next ? rest.slice(0, next.index) : rest;
}

export function parseSpaceGb(value, unit = 'GB') {
  const num = Number(String(value ?? '').replace(/,/g, ''));
  if (!Number.isFinite(num) || num < 0) return null;
  const u = String(unit ?? 'GB').toUpperCase();
  const gb = u === 'TB' ? num * 1024 : u === 'MB' ? num / 1024 : num;
  return gb >= 10 ? Math.round(gb) : Number(gb.toFixed(1));
}

export function isIntegratedGpu(name) {
  const text = removeTrademark(String(name ?? '')).trim();
  return /\b(?:uhd graphics|hd graphics|iris xe|iris plus|vega\s*\d+|radeon\s+graphics|660m|680m|740m|760m|780m|840m|860m|880m|890m|microsoft basic)\b/i.test(text)
    || /^(?:intel\s+)?arc\s+(?:graphics|1[34]0[tv])(?:\s+gpu)?(?:\s*\(\s*\d+\s*gb\s*\))?$/i.test(text);
}

export function pickPrimaryAdapter(adapters) {
  if (!Array.isArray(adapters) || adapters.length === 0) return null;
  if (adapters.length === 1) return adapters[0];
  const discrete = adapters.filter((adapter) => !(adapter.integrated ?? isIntegratedGpu(adapter.gpu)));
  const pool = discrete.length ? discrete : adapters;
  return [...pool].sort((a, b) => (b.vram ?? -1) - (a.vram ?? -1))[0];
}

export function parseDxDiag(text) {
  const source = String(text ?? '');
  const rawCpu = source.match(/^[\t ]*Processor:[\t ]*(.+)$/im)?.[1] ?? '';
  const rawOs = source.match(/^[\t ]*Operating System:[\t ]*(.+)$/im)?.[1] ?? '';
  const ram = reportMemory(source.match(/^[\t ]*Memory:[\t ]*([\d,]+)[\t ]*MB\b/im)?.[1]);

  const displaySection = extractSection(source, 'Display Devices') || source;
  const cards = Array.from(displaySection.matchAll(/^[\t ]*Card name:[\t ]*(.+)$/gim));

  const adapters = new Map();
  cards.forEach((match, index) => {
    const gpu = removeTrademark(match[1]).trim();
    if (!gpu || /^(?:unknown|n\/a|none)$/i.test(gpu) || /microsoft basic (?:display|render)/i.test(gpu)) return;
    const section = displaySection.slice(match.index, cards[index + 1]?.index);
    if (/^[\t ]*Device Type:[\t ]*n\/a$/im.test(section) && /^[\t ]*D3D Status:[\t ]*Not Available$/im.test(section)) return;
    const memory = section.match(/^[\t ]*Dedicated Memory:[\t ]*([\d,]+)[\t ]*MB\b/im)?.[1]
      ?? section.match(/^[\t ]*Display Memory \(VRAM\):[\t ]*([\d,]+)[\t ]*MB\b/im)?.[1];
    const parsedMb = memory ? Number(memory.replace(/,/g, '')) : null;
    const dedicatedMb = Number.isFinite(parsedMb) ? parsedMb : null;
    const vram = reportMemory(memory);
    const sharedRaw = section.match(/^[\t ]*Shared Memory:[\t ]*([\d,]+)[\t ]*MB\b/im)?.[1];
    const sharedVram = reportMemory(sharedRaw);
    const hybrid = section.match(/^[\t ]*Hybrid Graphics GPU:[\t ]*(.+)$/im)?.[1]?.trim() ?? '';
    const integrated = /^integrated\b/i.test(hybrid) || (!/^discrete\b/i.test(hybrid) && isIntegratedGpu(gpu));
    const existing = adapters.get(gpu);
    if (
      !existing
      || (existing.vram === null && vram !== null)
      || (vram !== null && existing.vram !== null && vram > existing.vram)
      || (existing.sharedVram === null && sharedVram !== null)
    ) {
      adapters.set(gpu, { gpu, vram, dedicatedMb, sharedVram, integrated });
    }
  });

  if (!rawCpu && !rawOs && ram === null && adapters.size === 0) return null;

  let os = '';
  if (/windows/i.test(rawOs)) {
    if (/arm64|snapdragon|qualcomm/i.test(`${rawOs} ${rawCpu}`)) os = 'windows-arm';
    else if (/64-bit|x64/i.test(rawOs) && /Windows 11\b/i.test(rawOs)) os = 'windows11';
    else if (/64-bit|x64/i.test(rawOs) && /Windows 10\b/i.test(rawOs)) os = 'windows10';
    else if (!/Windows (?:10|11)\b/i.test(rawOs) || /32-bit/i.test(rawOs)) os = 'windows-other';
  }

  let storage = null;
  const diskSection = extractSection(source, 'Disk & DVD/CD-ROM Drives');
  if (diskSection) {
    const drives = Array.from(diskSection.matchAll(/^[\t ]*Drive:[\t ]*([A-Z]:)/gim));
    drives.forEach((match, index) => {
      const letter = match[1].toUpperCase();
      const block = diskSection.slice(match.index, drives[index + 1]?.index);
      const freeMatch = block.match(/^[\t ]*Free Space:[\t ]*([\d,.]+)[\t ]*(TB|GB|MB)\b/im);
      if (!freeMatch) return;
      const freeGb = parseSpaceGb(freeMatch[1], freeMatch[2]);
      if (freeGb === null) return;
      const ntfs = /^[\t ]*File System:[\t ]*NTFS\b/im.test(block);
      if (!storage || freeGb > storage.freeGb || (freeGb === storage.freeGb && ntfs && !storage.ntfs)) {
        storage = { drive: letter, freeGb, ntfs };
      }
    });
  }

  return {
    cpu: cleanCpu(rawCpu),
    ram,
    os,
    adapters: Array.from(adapters.values()),
    storage: storage ? { drive: storage.drive, freeGb: storage.freeGb } : null,
  };
}

export function readReportText(input) {
  const bytes = input instanceof Uint8Array
    ? input
    : ArrayBuffer.isView(input)
      ? new Uint8Array(input.buffer, input.byteOffset, input.byteLength)
      : new Uint8Array(input);
  const littleEndian = (bytes[0] === 0xff && bytes[1] === 0xfe) || (bytes[0] > 0 && bytes[1] === 0);
  const bigEndian = (bytes[0] === 0xfe && bytes[1] === 0xff) || (bytes[0] === 0 && bytes[1] > 0);
  const encoding = littleEndian ? 'utf-16le' : bigEndian ? 'utf-16be' : 'utf-8';
  return new TextDecoder(encoding).decode(bytes);
}

export function parseDxDiagBuffer(input) {
  return parseDxDiag(readReportText(input));
}
