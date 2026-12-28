import { createHash } from "node:crypto";
import { crc32, deflateSync } from "node:zlib";
import type { Evidence } from "../../packages/storage/store.ts";

export function evidence(png: Buffer): Evidence {
  return { sha256: createHash("sha256").update(png).digest("hex"), bytes: png.length, mediaType: "image/png" };
}

export function chunk(type: string, data: Buffer) {
  const result = Buffer.alloc(12 + data.length);
  result.writeUInt32BE(data.length);
  result.write(type, 4);
  data.copy(result, 8);
  result.writeUInt32BE(crc32(result.subarray(4, -4)), 8 + data.length);
  return result;
}

export function png(width: number, height: number, pixels: Buffer) {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width);
  header.writeUInt32BE(height, 4);
  header[8] = 8;
  header[9] = 2;
  const data = deflateSync(pixels, { level: 1 });
  return Buffer.concat([
    Buffer.from("89504e470d0a1a0a", "hex"), chunk("IHDR", header),
    chunk("IDAT", data.subarray(0, 3)), chunk("IDAT", data.subarray(3)), chunk("IEND", Buffer.alloc(0)),
  ]);
}

export function screenshot(seed: number) {
  const stride = 1280 * 3 + 1;
  const pixels = Buffer.alloc(stride * 720);
  for (let i = 0; i < stride * 270; i++) {
    seed ^= seed << 13;
    seed ^= seed >>> 17;
    seed ^= seed << 5;
    if (i % stride) pixels[i] = seed;
  }
  return png(1280, 720, pixels);
}
