/**
 * A small GIF decoder that keeps real transparency, for playing a GIF on a
 * canvas where the browser's own GIF playback can't be trusted (see
 * components/reactions/AnimatedIcon).
 */

export interface GifFrame {
  x: number;
  y: number;
  width: number;
  height: number;
  /** How long the frame shows, in ms. */
  delay: number;
  /** What happens to the frame's area afterwards: 2 = cleared, 3 = put back as it was. */
  disposal: number;
  /** The colour index that is see-through; -1 = none. */
  transparent: number;
  interlaced: boolean;
  /** RGB triplets. */
  palette: Uint8Array;
  minCodeSize: number;
  data: Uint8Array;
}

export interface Gif {
  width: number;
  height: number;
  /** Times the animation plays; Infinity = for ever. */
  plays: number;
  frames: GifFrame[];
}

/** Browsers show a frame with (almost) no delay for 100ms. */
const delayMs = (hundredths: number) => (hundredths <= 1 ? 100 : hundredths * 10);

/** Reads the GIF's frames, still compressed. Throws when the bytes aren't a usable GIF. */
export function parseGif(buffer: ArrayBuffer): Gif {
  const b = new Uint8Array(buffer);
  if (b[0] !== 0x47 || b[1] !== 0x49 || b[2] !== 0x46) throw new Error('Not a GIF');
  const u16 = (at: number) => b[at]! | (b[at + 1]! << 8);

  let at = 13;
  const readPalette = (flags: number) => {
    const size = 3 * (2 << (flags & 7));
    at += size;
    return b.subarray(at - size, at);
  };
  /** The data sub-blocks at `at`, joined. */
  const readBlocks = () => {
    const parts: Uint8Array[] = [];
    let total = 0;
    while (b[at]) {
      const part = b.subarray(at + 1, at + 1 + b[at]!);
      parts.push(part);
      total += part.length;
      at += 1 + b[at]!;
    }
    at += 1;
    const out = new Uint8Array(total);
    let to = 0;
    for (const part of parts) {
      out.set(part, to);
      to += part.length;
    }
    return out;
  };

  const globalPalette = b[10]! & 0x80 ? readPalette(b[10]!) : null;
  const frames: GifFrame[] = [];
  let plays = 1;
  let control = { delay: 100, disposal: 0, transparent: -1 };

  while (at < b.length) {
    const block = b[at];
    if (block === 0x21) {
      const label = b[at + 1];
      at += 2;
      if (label === 0xf9) {
        const flags = b[at + 1]!;
        control = {
          delay: delayMs(u16(at + 2)),
          disposal: (flags >> 2) & 7,
          transparent: flags & 1 ? b[at + 4]! : -1
        };
        readBlocks();
      } else {
        const body = readBlocks();
        // NETSCAPE2.0: how many times to repeat after the first play (0 = for ever).
        if (label === 0xff && body.length >= 14 && body[0] === 0x4e && body[11] === 1) {
          const repeats = body[12]! | (body[13]! << 8);
          plays = repeats === 0 ? Infinity : repeats + 1;
        }
      }
    } else if (block === 0x2c) {
      const [x, y, width, height] = [u16(at + 1), u16(at + 3), u16(at + 5), u16(at + 7)];
      const flags = b[at + 9]!;
      at += 10;
      const palette = flags & 0x80 ? readPalette(flags) : globalPalette;
      if (!palette) throw new Error('GIF frame without colours');
      const minCodeSize = b[at]!;
      at += 1;
      const interlaced = (flags & 0x40) !== 0;
      const data = readBlocks();
      frames.push({ x, y, width, height, ...control, interlaced, palette, minCodeSize, data });
      control = { delay: 100, disposal: 0, transparent: -1 };
    } else {
      break;
    }
  }

  const [width, height] = [u16(6), u16(8)];
  if (!width || !height || frames.length === 0) throw new Error('Empty GIF');
  return { width, height, plays, frames };
}

/** Decompresses (LZW) one frame to a colour index per pixel. */
function readIndexes({ width, height, transparent, minCodeSize, data }: GifFrame): Uint8Array {
  const total = width * height;
  const out = new Uint8Array(total);
  // Pixels missing from a cut-off file stay see-through.
  if (transparent > 0) out.fill(transparent);
  if (minCodeSize < 1 || minCodeSize > 8) throw new Error('Bad GIF data');

  const clear = 1 << minCodeSize;
  const prefix = new Uint16Array(4096);
  const suffix = new Uint8Array(4096);
  const stack = new Uint8Array(4097);
  for (let i = 0; i < clear; i += 1) suffix[i] = i;

  let codeSize = minCodeSize + 1;
  let next = clear + 2;
  let previous = -1;
  let first = 0;
  let bits = 0;
  let held = 0;
  let read = 0;
  let written = 0;

  while (written < total) {
    while (held < codeSize) {
      if (read >= data.length) return out;
      bits |= data[read]! << held;
      read += 1;
      held += 8;
    }
    const code = bits & ((1 << codeSize) - 1);
    bits >>>= codeSize;
    held -= codeSize;

    if (code === clear) {
      codeSize = minCodeSize + 1;
      next = clear + 2;
      previous = -1;
      continue;
    }
    if (code === clear + 1) break;
    if (code > next || (previous < 0 && code >= clear)) throw new Error('Bad GIF data');

    let depth = 0;
    let walk = code;
    // A code not in the table yet: the previous run plus its own first pixel.
    if (code === next) {
      stack[depth] = first;
      depth += 1;
      walk = previous;
    }
    while (walk >= clear) {
      stack[depth] = suffix[walk]!;
      depth += 1;
      walk = prefix[walk]!;
    }
    first = walk;
    out[written] = first;
    written += 1;
    while (depth > 0 && written < total) {
      depth -= 1;
      out[written] = stack[depth]!;
      written += 1;
    }

    if (previous >= 0 && next < 4096) {
      prefix[next] = previous;
      suffix[next] = first;
      next += 1;
      if (next === 1 << codeSize && codeSize < 12) codeSize += 1;
    }
    previous = code;
  }
  return out;
}

/** The row each stored row of an interlaced frame belongs to. */
function interlacedRows(height: number): number[] {
  const rows: number[] = [];
  for (const [start, step] of [
    [0, 8],
    [4, 8],
    [2, 4],
    [1, 2]
  ] as const) {
    for (let y = start; y < height; y += step) rows.push(y);
  }
  return rows;
}

/**
 * Paints the frames into `pixels` (RGBA, the GIF's full size). Each frame
 * builds on the one before, so call it with 0, 1, 2… in order; 0 starts over.
 */
export function gifPainter(gif: Gif, pixels: Uint8ClampedArray): (index: number) => void {
  let kept: Uint8ClampedArray | null = null;

  const clearArea = ({ x, y, width, height }: GifFrame) => {
    const right = Math.min(x + width, gif.width);
    for (let row = y; row < Math.min(y + height, gif.height); row += 1) {
      pixels.fill(0, (row * gif.width + x) * 4, (row * gif.width + right) * 4);
    }
  };

  return (index) => {
    const frame = gif.frames[index]!;
    const before = gif.frames[index - 1];
    if (!before) pixels.fill(0);
    else if (before.disposal === 2) clearArea(before);
    else if (before.disposal === 3 && kept) pixels.set(kept);
    if (frame.disposal === 3) kept = pixels.slice();

    const indexes = readIndexes(frame);
    const { x, y, width, height, palette, transparent } = frame;
    const rows = frame.interlaced ? interlacedRows(height) : null;
    for (let stored = 0; stored < height; stored += 1) {
      const row = y + (rows ? rows[stored]! : stored);
      if (row >= gif.height) continue;
      for (let col = 0; col < width && x + col < gif.width; col += 1) {
        const color = indexes[stored * width + col]!;
        if (color === transparent) continue;
        const to = (row * gif.width + x + col) * 4;
        pixels[to] = palette[color * 3]!;
        pixels[to + 1] = palette[color * 3 + 1]!;
        pixels[to + 2] = palette[color * 3 + 2]!;
        pixels[to + 3] = 255;
      }
    }
  };
}
