// ── Минимальный PNG-энкодер без нативных зависимостей ───────────────────────
// Один и тот же код работает в Node (long polling) и Deno (Supabase Edge).
// Используется только для карточек бота: RGBA → PNG.
//
// Важно: CompressionStream в Deno 2.x блокируется на writer.write(), если
// читатель не запущен заранее. В Edge Function это выглядело как тихий отказ
// карточки — ход доходил до sent-сообщений, но три PNG не отправлялись.
// Поэтому сжатие делается синхронно: stored DEFLATE + zlib-обвязка + Adler-32.

const CRC_TABLE = (() => {
  const table = new Uint32Array(256)
  for (let n = 0; n < 256; n++) {
    let c = n
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    table[n] = c >>> 0
  }
  return table
})()

function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff
  for (const byte of bytes) c = CRC_TABLE[(c ^ byte) & 0xff] ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}

function adler32(bytes: Uint8Array): number {
  let a = 1
  let b = 0
  for (const byte of bytes) {
    a = (a + byte) % 65521
    b = (b + a) % 65521
  }
  return ((b << 16) | a) >>> 0
}

function ascii(text: string): Uint8Array {
  return Uint8Array.from(text, (char) => char.charCodeAt(0))
}

function chunk(type: string, data: Uint8Array): Uint8Array {
  const out = new Uint8Array(12 + data.length)
  const view = new DataView(out.buffer)
  view.setUint32(0, data.length)
  out.set(ascii(type), 4)
  out.set(data, 8)
  view.setUint32(8 + data.length, crc32(out.subarray(4, 8 + data.length)))
  return out
}

function concat(parts: Uint8Array[]): Uint8Array {
  const total = parts.reduce((sum, part) => sum + part.length, 0)
  const out = new Uint8Array(total)
  let at = 0
  for (const part of parts) {
    out.set(part, at)
    at += part.length
  }
  return out
}

const STORED_BLOCK = 65_535

/** zlib-поток с несжатыми DEFLATE-блоками: детерминирован и не зависит от рантайма. */
function zlibStored(data: Uint8Array): Uint8Array {
  const blocks: Uint8Array[] = [Uint8Array.from([0x78, 0x01])]
  for (let at = 0; at < data.length; at += STORED_BLOCK) {
    const slice = data.subarray(at, Math.min(at + STORED_BLOCK, data.length))
    const last = at + slice.length >= data.length
    const head = new Uint8Array(5)
    head[0] = last ? 1 : 0 // BFINAL=1, BTYPE=00 (stored)
    new DataView(head.buffer).setUint16(1, slice.length, true)
    new DataView(head.buffer).setUint16(3, ~slice.length & 0xffff, true)
    blocks.push(head, slice)
  }
  if (data.length === 0) blocks.push(Uint8Array.from([1, 0, 0, 0xff, 0xff]))
  const checksum = new Uint8Array(4)
  new DataView(checksum.buffer).setUint32(0, adler32(data))
  blocks.push(checksum)
  return concat(blocks)
}

/** Кодирует RGBA-пиксели в PNG. Фильтр строк = 0, color type = 6 (RGBA). */
export function encodePng(width: number, height: number, rgba: Uint8Array): Uint8Array {
  if (rgba.length !== width * height * 4) throw new Error('PNG: wrong RGBA length')
  const stride = width * 4 + 1
  const raw = new Uint8Array(stride * height)
  for (let y = 0; y < height; y++) {
    raw[y * stride] = 0
    raw.set(rgba.subarray(y * width * 4, (y + 1) * width * 4), y * stride + 1)
  }
  const ihdr = new Uint8Array(13)
  const view = new DataView(ihdr.buffer)
  view.setUint32(0, width)
  view.setUint32(4, height)
  ihdr[8] = 8 // bit depth
  ihdr[9] = 6 // RGBA
  return concat([
    Uint8Array.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', ihdr),
    chunk('IDAT', zlibStored(raw)),
    chunk('IEND', new Uint8Array()),
  ])
}
