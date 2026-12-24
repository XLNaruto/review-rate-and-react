import { useEffect, useRef, useState, type ImgHTMLAttributes } from 'react';
import { loadGifPlayer } from './gifPlayer';

/**
 * Safari, and every browser on an iPhone or iPad, now and then draws a frame of
 * a see-through GIF on solid white, so the thumbs up / down icons blink.
 */
const BLINKS_GIFS = typeof navigator !== 'undefined' && /apple/i.test(navigator.vendor ?? '');

const isGif = (src?: string): src is string => !!src && /\.gif(?:$|[?#])/i.test(src);

type IconProps = ImgHTMLAttributes<HTMLImageElement>;

const GifCanvas = ({
  src,
  onFail,
  alt,
  title,
  className,
  style,
  width,
  height
}: Pick<IconProps, 'alt' | 'title' | 'className' | 'style' | 'width' | 'height'> & {
  src: string;
  onFail: () => void;
}) => {
  const ref = useRef<HTMLCanvasElement>(null);
  const fail = useRef(onFail);
  // Kept current after each render (not during it) so the load effect below
  // calls the latest handler without restarting when it changes.
  useEffect(() => {
    fail.current = onFail;
  });

  useEffect(() => {
    let live = true;
    let detach: (() => void) | undefined;
    loadGifPlayer(src)
      .then((player) => {
        const canvas = ref.current;
        if (!live || !canvas) return;
        const view = canvas.getContext('2d');
        if (!view) throw new Error('Canvas is not available');
        // As many pixels as the icon shows on this screen, never more than the GIF has.
        const shown = Math.max(canvas.clientWidth, canvas.clientHeight) * window.devicePixelRatio;
        const scale = shown > 0 ? Math.min(1, shown / Math.max(player.width, player.height)) : 1;
        canvas.width = Math.max(1, Math.round(player.width * scale));
        canvas.height = Math.max(1, Math.round(player.height * scale));
        detach = player.attach(view);
      })
      .catch(() => {
        if (live) fail.current();
      });
    return () => {
      live = false;
      detach?.();
    };
  }, [src]);

  return (
    <canvas
      ref={ref}
      title={title}
      className={className}
      style={{ width, height, ...style }}
      {...(alt ? { role: 'img', 'aria-label': alt } : { 'aria-hidden': true })}
    />
  );
};

/**
 * An `<img>` for reaction icons, with the same props. Where the browser makes
 * GIFs blink, it plays the GIF on a canvas instead; if that isn't possible it
 * is the plain `<img>` again, `onError` included.
 */
export const AnimatedIcon = (props: IconProps) => {
  const { src, alt, title, className, style, width, height } = props;
  const [failed, setFailed] = useState<string | null>(null);
  if (!BLINKS_GIFS || !isGif(src) || failed === src) return <img {...props} />;
  return (
    <GifCanvas
      src={src}
      onFail={() => setFailed(src)}
      {...{ alt, title, className, style, width, height }}
    />
  );
};
