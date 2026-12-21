import { crc32 } from "node:zlib";
import { StorageError } from "./store.ts";

function requirePng(ok: boolean): asserts ok {
  if (!ok) throw new StorageError("INVALID_IMAGE");
}

const signature = Buffer.from("89504e470d0a1a0a", "hex");
const channels = new Map([[0, 1], [2, 3], [4, 2], [6, 4]]);

export class PngValidator {
  private phase: "header" | "before" | "pixels" | "after" | "end" = "header";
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
    const count = channels.get(data[25]);
    requirePng(width > 0 && height > 0 && width <= 16384 && height <= 16384 && width * height <= 16_777_216);
    requirePng(count !== undefined && data[24] === 8 && data.readUIntBE(26, 3) === 0);
    this.stride = width * count + 1;
    this.expected = this.stride * height;
    this.phase = "before";
  }

  private begin(data: Buffer) {
    const remaining = data.readUInt32BE();
    const type = data.toString("latin1", 4, 8);
    if (type === "IDAT") {
      requirePng(this.phase === "before" || this.phase === "pixels");
      this.phase = "pixels";
    } else if (type === "IEND") {
      requirePng(remaining === 0 && (this.phase === "pixels" || this.phase === "after"));
    } else {
      requirePng(/^[a-z][a-zA-Z][A-Z][a-zA-Z]$/.test(type) && !["acTL", "fcTL", "fdAT"].includes(type));
      if (this.phase === "pixels") this.phase = "after";
    }
    this.chunk = { type, remaining, crc: crc32(data.subarray(4, 8)) };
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
        this.begin(data);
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
