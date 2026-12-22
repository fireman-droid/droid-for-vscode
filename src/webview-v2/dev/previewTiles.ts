function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i += 1) {
    crc ^= bytes[i]!;
    for (let bit = 0; bit < 8; bit += 1) {
      crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function adler32(bytes: Uint8Array): number {
  let a = 1;
  let b = 0;
  for (let i = 0; i < bytes.length; i += 1) {
    a = (a + bytes[i]!) % 65521;
    b = (b + a) % 65521;
  }
  return ((b << 16) | a) >>> 0;
}

function pngChunk(type: string, data: Uint8Array): Uint8Array {
  const chunk = new Uint8Array(12 + data.length);
  const view = new DataView(chunk.buffer);
  view.setUint32(0, data.length, false);
  for (let i = 0; i < 4; i += 1) chunk[4 + i] = type.charCodeAt(i);
  chunk.set(data, 8);
  view.setUint32(8 + data.length, crc32(chunk.subarray(4, 8 + data.length)), false);
  return chunk;
}

export function previewTilePng(
  topLeft: readonly [number, number, number],
  bottomRight: readonly [number, number, number],
): { readonly data: string; readonly byteLength: number } {
  const width = 48;
  const height = 27;
  const rowBytes = 1 + width * 3;
  const raw = new Uint8Array(height * rowBytes);
  for (let y = 0; y < height; y += 1) {
    const offset = y * rowBytes;
    raw[offset] = 0;
    for (let x = 0; x < width; x += 1) {
      const t = (x / (width - 1)) * 0.65 + (y / (height - 1)) * 0.35;
      const highlight = Math.hypot(x - width * 0.78, y - height * 0.25) < 7 ? 28 : 0;
      const band = y > height * 0.72 && x > 4 && x < width * 0.56 ? -18 : 0;
      const idx = offset + 1 + x * 3;
      raw[idx] = Math.max(0, Math.min(255, Math.round(topLeft[0] + (bottomRight[0] - topLeft[0]) * t + highlight + band)));
      raw[idx + 1] = Math.max(0, Math.min(255, Math.round(topLeft[1] + (bottomRight[1] - topLeft[1]) * t + highlight + band)));
      raw[idx + 2] = Math.max(0, Math.min(255, Math.round(topLeft[2] + (bottomRight[2] - topLeft[2]) * t + highlight + band)));
    }
  }
  const deflate = new Uint8Array(2 + 5 + raw.length + 4);
  deflate[0] = 0x78;
  deflate[1] = 0x01;
  deflate[2] = 0x01;
  deflate[3] = raw.length & 0xff;
  deflate[4] = (raw.length >> 8) & 0xff;
  deflate[5] = (~raw.length) & 0xff;
  deflate[6] = ((~raw.length) >> 8) & 0xff;
  deflate.set(raw, 7);
  new DataView(deflate.buffer).setUint32(7 + raw.length, adler32(raw), false);

  const ihdr = new Uint8Array(13);
  const ihdrView = new DataView(ihdr.buffer);
  ihdrView.setUint32(0, width, false);
  ihdrView.setUint32(4, height, false);
  ihdr[8] = 8;
  ihdr[9] = 2;

  const chunks = [
    new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]),
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', deflate),
    pngChunk('IEND', new Uint8Array(0)),
  ];
  const total = chunks.reduce((sum, item) => sum + item.length, 0);
  const out = new Uint8Array(total);
  let pos = 0;
  for (const chunk of chunks) {
    out.set(chunk, pos);
    pos += chunk.length;
  }
  let binary = '';
  for (let i = 0; i < out.length; i += 1) binary += String.fromCharCode(out[i]!);
  return { data: btoa(binary), byteLength: out.length };
}
