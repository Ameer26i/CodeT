import { useEffect, useState } from 'react';
import { Music2, X } from 'lucide-react';
import { useI18n } from '../../i18n';

type Song = { id: string; title: string };

// Add your songs here. The id is the 11 characters after "v=" in the YouTube link.
const SONGS: Song[] = [
  // { id: 'XXXXXXXXXXX', title: 'Song name' },
];

const validId = (value: string | null | undefined) =>
  value && /^[\w-]{11}$/.test(value) ? value : null;

const parseYouTubeId = (input: string): string | null => {
  const text = input.trim();
  if (validId(text)) return text;
  try {
    const url = new URL(text);
    if (url.hostname.includes('youtu.be')) {
      return validId(url.pathname.slice(1, 12));
    }
    const v = url.searchParams.get('v');
    if (v) return validId(v.slice(0, 11));
    const m = url.pathname.match(/\/(?:shorts|embed|live)\/([\w-]{11})/);
    return validId(m?.[1]);
  } catch {
    return null;
  }
};

const parsePlaylistId = (input: string): string | null => {
  try {
    const list = new URL(input.trim()).searchParams.get('list');
    return list && /^[\w-]+$/.test(list) ? list : null;
  } catch {
    return null;
  }
};

export function MusicOrb({
  onPlayingChange,
}: {
  onPlayingChange?: (playing: boolean) => void;
}) {
  const { lang } = useI18n();
  const ar = lang === 'ar';
  const [open, setOpen] = useState(false);
  const [track, setTrack] = useState<string | null>(null);
  const [link, setLink] = useState('');
  const [bad, setBad] = useState(false);
  const [leaving, setLeaving] = useState(false);

  useEffect(() => {
    return () => onPlayingChange?.(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const play = (id: string) => {
    setTrack(`video:${id}`);
    onPlayingChange?.(true);
  };
  const stop = () => {
    setTrack(null);
    onPlayingChange?.(false);
  };
  const toggle = () => {
    if (leaving) return;
    if (!open) {
      setOpen(true);
      return;
    }
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      stop();
      setOpen(false);
      return;
    }
    setLeaving(true);
  };
  const onPanelAnimationEnd = (e: React.AnimationEvent<HTMLDivElement>) => {
    if (e.target !== e.currentTarget || !leaving) return;
    stop();
    setOpen(false);
    setLeaving(false);
  };
  const submit = () => {
    const id = parseYouTubeId(link);
    const list = parsePlaylistId(link);
    if (!id && !list) {
      setBad(true);
      return;
    }
    setBad(false);
    setLink('');
    setTrack(id ? `video:${id}` : `list:${list}`);
    onPlayingChange?.(true);
  };

  return (
    <div
      dir={ar ? 'rtl' : 'ltr'}
      className="absolute bottom-[10vh] left-1/2 z-20 flex -translate-x-1/2 flex-col items-center gap-3"
    >
      <style>{`
        @keyframes orb-magnet-in {
          0% {
            transform: translateY(var(--orb-shift)) scale(0.3);
            clip-path: inset(calc(100% - 32px) calc(50% - 32px) 0 calc(50% - 32px) round 32px);
            opacity: 0;
          }
          20% { opacity: 1; }
          100% {
            transform: translateY(0) scale(1);
            clip-path: inset(0 0 0 0 round 16px);
            opacity: 1;
          }
        }
        @keyframes orb-magnet-out {
          0% {
            transform: translateY(0) scale(1);
            clip-path: inset(0 0 0 0 round 16px);
            opacity: 1;
          }
          80% { opacity: 1; }
          100% {
            transform: translateY(var(--orb-shift)) scale(0.3);
            clip-path: inset(calc(100% - 32px) calc(50% - 32px) 0 calc(50% - 32px) round 32px);
            opacity: 0;
          }
        }
      `}</style>
      {open && (
        <div
          onAnimationEnd={onPanelAnimationEnd}
          style={
            {
              '--orb-shift': '40px',
              transformOrigin: '50% 100%',
              animation: leaving
                ? 'orb-magnet-out 0.5s cubic-bezier(0.65, 0, 0.35, 1) forwards'
                : 'orb-magnet-in 0.8s cubic-bezier(0.65, 0, 0.35, 1) both',
            } as React.CSSProperties
          }
          className={`w-[min(92vw,320px)] rounded-2xl border border-line bg-surface/95 p-3 shadow-xl backdrop-blur motion-reduce:animate-none! ${
            leaving ? 'pointer-events-none' : ''
          }`}
        >
          {track ? (
            <iframe
              title={ar ? 'مشغّل الموسيقى' : 'Music player'}
              src={
                track.startsWith('list:')
                  ? `https://www.youtube-nocookie.com/embed/videoseries?list=${track.slice(5)}&autoplay=1&rel=0&playsinline=1`
                  : `https://www.youtube-nocookie.com/embed/${track.replace('video:', '')}?autoplay=1&rel=0&playsinline=1`
              }
              allow="autoplay; encrypted-media; picture-in-picture"
              referrerPolicy="strict-origin-when-cross-origin"
              allowFullScreen
              // @ts-expect-error credentialless is not in React's iframe types yet
              credentialless={true}
              className="h-50 w-full rounded-lg border-0 bg-black"
            />
          ) : (
            <p className="rounded-lg bg-page p-3 text-center text-sm text-muted">
              {ar
                ? 'الصق رابط أغنية من يوتيوب وابدأ الاستماع'
                : 'Paste a YouTube song link to start listening'}
            </p>
          )}

          {SONGS.length > 0 && (
            <ul className="mt-2 flex max-h-32 flex-col gap-1 overflow-y-auto">
              {SONGS.map((song) => (
                <li key={song.id}>
                  <button
                    type="button"
                    onClick={() => play(song.id)}
                    className={`w-full rounded-md px-2 py-1.5 text-start text-sm transition hover:bg-line ${
                      track === song.id ? 'bg-accent/10 font-semibold' : ''
                    }`}
                  >
                    {song.title}
                  </button>
                </li>
              ))}
            </ul>
          )}

          <div className="mt-2 flex gap-2">
            <input
              dir="ltr"
              value={link}
              onChange={(e) => {
                setLink(e.target.value);
                setBad(false);
              }}
              onKeyDown={(e) => e.key === 'Enter' && submit()}
              placeholder="https://youtu.be/..."
              className={`min-w-0 flex-1 rounded-lg border bg-page px-3 py-2 text-sm outline-none focus:border-ring ${
                bad ? 'border-danger' : 'border-line'
              }`}
            />
            <button
              type="button"
              onClick={submit}
              className="rounded-lg bg-accent px-3 py-2 text-sm font-medium text-accent-fg transition hover:opacity-90"
            >
              {ar ? 'شغّل' : 'Play'}
            </button>
          </div>
          {bad && (
            <p className="mt-1 text-xs text-danger">
              {ar ? 'الرابط غير صالح' : 'Invalid link'}
            </p>
          )}
        </div>
      )}

      <button
        type="button"
        onClick={toggle}
        aria-label={ar ? 'مشغّل الموسيقى' : 'Music player'}
        aria-expanded={open}
        className="relative grid size-16 place-items-center rounded-full bg-accent text-accent-fg shadow-lg transition hover:scale-105"
      >
        {track && (
          <span
            aria-hidden
            className="absolute inset-0 animate-ping rounded-full bg-accent/50 motion-reduce:animate-none"
          />
        )}
        <Music2
          aria-hidden
          className="absolute size-6 transition-all duration-500 ease-[cubic-bezier(0.65,0,0.35,1)] motion-reduce:transition-none"
          style={{
            opacity: open && !leaving ? 0 : 1,
            transform:
              open && !leaving
                ? 'rotate(90deg) scale(0.4)'
                : 'rotate(0deg) scale(1)',
          }}
        />
        <X
          aria-hidden
          className="absolute size-6 transition-all duration-500 ease-[cubic-bezier(0.65,0,0.35,1)] motion-reduce:transition-none"
          style={{
            opacity: open && !leaving ? 1 : 0,
            transform:
              open && !leaving
                ? 'rotate(0deg) scale(1)'
                : 'rotate(-90deg) scale(0.4)',
          }}
        />
      </button>
    </div>
  );
}
