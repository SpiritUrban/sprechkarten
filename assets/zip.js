const CRC_TABLE = new Uint32Array(256);
for (let n = 0; n < 256; n += 1) {
  let crc = n;
  for (let k = 0; k < 8; k += 1) crc = crc & 1 ? 0xedb88320 ^ (crc >>> 1) : crc >>> 1;
  CRC_TABLE[n] = crc >>> 0;
}

export function crc32(bytes) {
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i += 1) crc = CRC_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

function writeUint16(view, offset, value) {
  view.setUint16(offset, value, true);
}

function writeUint32(view, offset, value) {
  view.setUint32(offset, value, true);
}

export function zipStored(files, date = new Date()) {
  const encoder = new TextEncoder();
  const time = (date.getHours() << 11) | (date.getMinutes() << 5) | (date.getSeconds() >> 1);
  const day = ((date.getFullYear() - 1980) << 9) | ((date.getMonth() + 1) << 5) | date.getDate();
  const parts = [];
  const central = [];
  let offset = 0;

  for (const file of files) {
    const name = encoder.encode(file.name);
    const data = file.data;
    const crc = crc32(data);
    const local = new DataView(new ArrayBuffer(30));
    writeUint32(local, 0, 0x04034b50);
    writeUint16(local, 4, 20);
    writeUint16(local, 6, 0x0800);
    writeUint16(local, 8, 0);
    writeUint16(local, 10, time);
    writeUint16(local, 12, day);
    writeUint32(local, 14, crc);
    writeUint32(local, 18, data.length);
    writeUint32(local, 22, data.length);
    writeUint16(local, 26, name.length);
    writeUint16(local, 28, 0);
    const localBytes = new Uint8Array(local.buffer);
    parts.push(localBytes, name, data);

    const entry = new DataView(new ArrayBuffer(46));
    writeUint32(entry, 0, 0x02014b50);
    writeUint16(entry, 4, 20);
    writeUint16(entry, 6, 20);
    writeUint16(entry, 8, 0x0800);
    writeUint16(entry, 10, 0);
    writeUint16(entry, 12, time);
    writeUint16(entry, 14, day);
    writeUint32(entry, 16, crc);
    writeUint32(entry, 20, data.length);
    writeUint32(entry, 24, data.length);
    writeUint16(entry, 28, name.length);
    writeUint16(entry, 30, 0);
    writeUint16(entry, 32, 0);
    writeUint16(entry, 34, 0);
    writeUint16(entry, 36, 0);
    writeUint32(entry, 38, 0);
    writeUint32(entry, 42, offset);
    central.push(new Uint8Array(entry.buffer), name);
    offset += localBytes.length + name.length + data.length;
  }

  const centralOffset = offset;
  let centralSize = 0;
  for (const part of central) centralSize += part.length;
  const end = new DataView(new ArrayBuffer(22));
  writeUint32(end, 0, 0x06054b50);
  writeUint16(end, 4, 0);
  writeUint16(end, 6, 0);
  writeUint16(end, 8, files.length);
  writeUint16(end, 10, files.length);
  writeUint32(end, 12, centralSize);
  writeUint32(end, 16, centralOffset);
  writeUint16(end, 20, 0);

  const chunks = [...parts, ...central, new Uint8Array(end.buffer)];
  const out = new Uint8Array(chunks.reduce((sum, chunk) => sum + chunk.length, 0));
  let cursor = 0;
  for (const chunk of chunks) {
    out.set(chunk, cursor);
    cursor += chunk.length;
  }
  return out;
}
