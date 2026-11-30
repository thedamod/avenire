import { useEffect, useRef } from "react";
import { cn } from "@avenire/ui/lib/utils";

type VideoFrameProps = {
  src: string;
  poster: string;
  alt: string;
  className?: string;
};

/**
 * A muted loop with no controls. It loads and plays only while on screen and pauses when
 * scrolled away. With reduced motion it stays on its poster.
 */
export default function VideoFrame({ src, poster, alt, className }: VideoFrameProps) {
  const ref = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    const video = ref.current;
    if (!video) return;
    const reduced = matchMedia("(prefers-reduced-motion: reduce)");
    let visible = false;
    // Browsers require a muted media element for automatic playback.
    video.muted = true;
    const sync = () => {
      if (visible && !document.hidden && !reduced.matches) {
        // A pause can interrupt a pending play request; the poster remains the fallback.
        void video.play().catch(() => {});
      } else video.pause();
    };
    const observer = new IntersectionObserver(([entry]) => {
      visible = entry?.isIntersecting ?? false;
      sync();
    });
    observer.observe(video);
    document.addEventListener("visibilitychange", sync);
    reduced.addEventListener("change", sync);
    return () => {
      observer.disconnect();
      document.removeEventListener("visibilitychange", sync);
      reduced.removeEventListener("change", sync);
      video.pause();
    };
  }, []);

  return (
    <video
      ref={ref}
      src={src}
      poster={poster}
      muted
      loop
      playsInline
      preload="none"
      disablePictureInPicture
      aria-label={alt}
      className={cn("size-full object-cover", className)}
    />
  );
}
