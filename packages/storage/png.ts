import { crc32 } from "node:zlib";
import { StorageError } from "./store.ts";

function requirePng(ok: boolean): asserts ok {
  if (!ok) throw new StorageError("INVALID_IMAGE");
}

const signature = Buffer.from("89504e470d0a1a0a", "hex");
const channels = new Map([[0, 1], [2, 3], [4, 2], [6, 4]]);

export class PngValidator {
  private phase: "header" | "before" | "pixels" | "end" = "header";
  private color = 0;
  private metadata = new Set<string>();
  private pending = Buffer.alloc(0);
  private chunk?: { type: string; remaining: number; crc: number };
  private stride = 0;
  private expected = 0;
  private decoded = 0;
  private stream = new DecompressionStream("deflate");
  private writer = this.stream.writable.getWriter();
  private complete = this.stream.readable.pipeTo(new WritableStream({
    write: data => {
      const start = this.decoded;
      this.decoded += data.length;
      requirePng(this.decoded <= this.expected);
      for (let i = (this.stride - start % this.stride) % this.stride; i < data.length; i += this.stride) {
        requirePng(data[i] <= 4);
      }
    },
  })).then(() => true, () => false);

  private header(data: Buffer) {
    requirePng(data.subarray(0, 8).equals(signature) && data.readUInt32BE(8) === 13
      && data.toString("latin1", 12, 16) === "IHDR" && crc32(data.subarray(12, 29)) === data.readUInt32BE(29));
    const width = data.readUInt32BE(16);
    const height = data.readUInt32BE(20);
    this.color = data[25];
    const count = channels.get(this.color);
    requirePng(width > 0 && height > 0 && width <= 16384 && height <= 16384 && width * height <= 16_777_216);
    requirePng(count !== undefined && data[24] === 8 && data.readUIntBE(26, 3) === 0);
    this.stride = width * count + 1;
    this.expected = this.stride * height;
    this.phase = "before";
  }

  private optional(type: string, data: Buffer) {
    requirePng(this.phase === "before" && !this.metadata.has(type));
    const beforePalette = !this.metadata.has("PLTE");
    switch (type) {
      case "PLTE":
        requirePng((this.color === 2 || this.color === 6) && !this.metadata.has("tRNS")
          && data.length > 0 && data.length % 3 === 0);
        break;
      case "tRNS":
        requirePng((this.color === 0 && data.length === 2) || (this.color === 2 && data.length === 6));
        for (let i = 0; i < data.length; i += 2) requirePng(data[i] === 0);
        break;
      case "sRGB": requirePng(beforePalette && data.length === 1 && data[0] <= 3); break;
      case "gAMA": requirePng(beforePalette && data.length === 4 && data.readUInt32BE() > 0); break;
      case "cHRM": requirePng(beforePalette && data.length === 32); break;
      case "pHYs": requirePng(data.length === 9 && data[8] <= 1); break;
      default: throw new StorageError("INVALID_IMAGE");
    }
    this.metadata.add(type);
  }

  async write(input: Buffer<ArrayBuffer>) {
    let data = this.pending.length ? Buffer.concat([this.pending, input]) : input;
    while (data.length) {
      requirePng(this.phase !== "end");
      if (this.phase === "header") {
        if (data.length < 33) break;
        this.header(data);
        data = data.subarray(33);
      } else if (!this.chunk) {
        if (data.length < 8) break;
        const remaining = data.readUInt32BE();
        const type = data.toString("latin1", 4, 8);
        if (type === "IDAT") this.phase = "pixels";
        else if (type === "IEND") requirePng(remaining === 0 && this.phase === "pixels");
        else {
          requirePng(remaining <= 768);
          if (data.length < 8 + remaining) break;
          this.optional(type, data.subarray(8, 8 + remaining));
        }
        this.chunk = { type, remaining, crc: crc32(data.subarray(4, 8)) };
        data = data.subarray(8);
      } else if (this.chunk.remaining) {
        const part = data.subarray(0, this.chunk.remaining);
        this.chunk.remaining -= part.length;
        this.chunk.crc = crc32(part, this.chunk.crc);
        if (this.chunk.type === "IDAT") {
          try {
            await this.writer.write(part);
          } catch {
            throw new StorageError("INVALID_IMAGE");
          }
        }
        data = data.subarray(part.length);
      } else {
        if (data.length < 4) break;
        requirePng(this.chunk.crc === data.readUInt32BE());
        if (this.chunk.type === "IEND") this.phase = "end";
        this.chunk = undefined;
        data = data.subarray(4);
      }
    }
    this.pending = data;
  }

  async finish() {
    requirePng(this.phase === "end");
    await this.writer.close().catch(() => { throw new StorageError("INVALID_IMAGE"); });
    requirePng(await this.complete && this.decoded === this.expected);
  }

  close() {
    void this.writer.abort().catch(() => {});
  }
}
