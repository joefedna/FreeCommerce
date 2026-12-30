import { cn } from 'cn';
import type { playable } from '@/lib/video';

export const VideoFrame = ({ video, title, still }: { video: NonNullable<ReturnType<typeof playable>>; title: string; /** On the design page a click chooses the video. */ still?: boolean }) =>
  video.kind === 'file' ? (
    <video src={video.src} controls playsInline preload="metadata" className="photo aspect-video w-full bg-black" />
  ) : (
    <iframe
      src={video.src}
      title={title}
      loading="lazy"
      allow="fullscreen; picture-in-picture; encrypted-media"
      referrerPolicy="strict-origin-when-cross-origin"
      className={cn('photo aspect-video w-full bg-black', still && 'pointer-events-none')}
    />
  );
