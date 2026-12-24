import { gifPainter, parseGif } from '../../utils/gif';

/** One GIF playing: decoded once, drawn on every canvas that shows it. */
export interface GifPlayer {
  width: number;
  height: number;
  /** Draws the animation on `view` until the returned function is called. */
  attach: (view: CanvasRenderingContext2D) => () => void;
}

/** This far behind (the tab was in the background): carry on from here, don't catch up. */
const MAX_BEHIND_MS = 500;

function createPlayer(buffer: ArrayBuffer): GifPlayer {
  const gif = parseGif(buffer);
  const source = document.createElement('canvas');
  source.width = gif.width;
  source.height = gif.height;
  const context = source.getContext('2d');
  if (!context) throw new Error('Canvas is not available');
  const image = context.createImageData(gif.width, gif.height);
  const paint = gifPainter(gif, image.data);
  // Now, not on a timer: a GIF that can't be decoded must fail while loading.
  paint(0);

  const views = new Set<CanvasRenderingContext2D>();
  let index = 0;
  let played = 0;
  let due = 0;
  let request = 0;

  const drawOn = (view: CanvasRenderingContext2D) => {
    const { width, height } = view.canvas;
    view.clearRect(0, 0, width, height);
    view.imageSmoothingQuality = 'high';
    view.drawImage(source, 0, 0, width, height);
  };

  const show = () => {
    context.putImageData(image, 0, 0);
    views.forEach(drawOn);
  };

  const tick = (now: number) => {
    if (now - due > MAX_BEHIND_MS) due = now;
    let changed = false;
    while (now >= due) {
      if (index === gif.frames.length - 1) {
        played += 1;
        // Played out: the last frame stays, as in an <img>.
        if (played >= gif.plays) {
          request = 0;
          if (changed) show();
          return;
        }
      }
      index = (index + 1) % gif.frames.length;
      paint(index);
      due += gif.frames[index]!.delay;
      changed = true;
    }
    if (changed) show();
    request = requestAnimationFrame(tick);
  };

  const start = () => {
    index = 0;
    played = 0;
    paint(0);
    show();
    if (gif.frames.length === 1) return;
    due = performance.now() + gif.frames[0]!.delay;
    request = requestAnimationFrame(tick);
  };

  return {
    width: gif.width,
    height: gif.height,
    attach: (view) => {
      views.add(view);
      if (views.size === 1) start();
      else drawOn(view);
      return () => {
        views.delete(view);
        if (views.size > 0) return;
        cancelAnimationFrame(request);
        request = 0;
      };
    }
  };
}

const read = async (src: string, init?: RequestInit) => {
  const response = await fetch(src, init);
  if (!response.ok) throw new Error(`GIF failed to load (${response.status})`);
  return response.arrayBuffer();
};

const players = new Map<string, Promise<GifPlayer>>();

/** The player for a GIF, shared by every icon showing it. Rejects when it can't be played. */
export const loadGifPlayer = (src: string): Promise<GifPlayer> => {
  const known = players.get(src);
  if (known) return known;
  const loading = read(src)
    // A copy cached by an <img> may lack the CORS header: ask the server again.
    .catch(() => read(src, { cache: 'reload' }))
    .then(createPlayer);
  players.set(src, loading);
  loading.catch(() => players.delete(src));
  return loading;
};
