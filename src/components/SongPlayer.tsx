import { useEffect, useRef, useState } from 'react';
import {
  ExternalLink,
  X,
  Volume2,
  VolumeX,
  Play,
  Pause,
  Film,
  Music,
} from 'lucide-react';
import type { ChartSong } from '../types/chart';

type ParsedMedia =
  | { kind: 'youtube'; embedUrl: string; externalUrl: string; provider: string }
  | { kind: 'spotify'; embedUrl: string; externalUrl: string; provider: string }
  | { kind: 'soundcloud'; embedUrl: string; externalUrl: string; provider: string }
  | { kind: 'audiomack'; embedUrl: string; externalUrl: string; provider: string }
  | { kind: 'audio'; srcUrl: string; externalUrl: string; provider: string }
  | { kind: 'video'; srcUrl: string; externalUrl: string; provider: string }
  | { kind: 'external'; externalUrl: string; provider: string };

export function parsePlayableMedia(rawUrl: string): ParsedMedia | null {
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;

  const isLocalMedia = trimmed.startsWith('/api/media/');
  let parsed: URL;
  try {
    parsed = isLocalMedia
      ? new URL(trimmed, typeof window !== 'undefined' ? window.location.origin : 'http://localhost')
      : new URL(trimmed);
  } catch {
    return null;
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return null;
  }

  const host = parsed.hostname.toLowerCase().replace(/^www\./, '');
  const path = parsed.pathname;
  const externalUrl = isLocalMedia ? trimmed : parsed.toString();

  // YouTube (youtube.com, m.youtube.com, music.youtube.com, youtu.be)
  if (
    host === 'youtu.be' ||
    host === 'youtube.com' ||
    host === 'm.youtube.com' ||
    host === 'music.youtube.com'
  ) {
    let videoId = '';
    if (host === 'youtu.be') {
      videoId = path.split('/').filter(Boolean)[0] || '';
    } else if (
      path.startsWith('/shorts/') ||
      path.startsWith('/live/') ||
      path.startsWith('/embed/')
    ) {
      videoId = path.split('/').filter(Boolean)[1] || '';
    } else {
      videoId = parsed.searchParams.get('v') || '';
    }

    if (videoId && /^[a-zA-Z0-9_-]{6,20}$/.test(videoId)) {
      return {
        kind: 'youtube',
        embedUrl: `https://www.youtube.com/embed/${encodeURIComponent(videoId)}?autoplay=1&rel=0`,
        externalUrl,
        provider: 'YouTube Video',
      };
    }

    const listId = parsed.searchParams.get('list');
    if (listId && /^[a-zA-Z0-9_-]+$/.test(listId)) {
      return {
        kind: 'youtube',
        embedUrl: `https://www.youtube.com/embed/videoseries?list=${encodeURIComponent(listId)}&autoplay=1`,
        externalUrl,
        provider: 'YouTube Playlist',
      };
    }
  }

  // Spotify (open.spotify.com/track|album|playlist|episode/id)
  if (host === 'open.spotify.com') {
    const parts = path.split('/').filter(Boolean);
    const cleaned = parts[0]?.startsWith('intl-') ? parts.slice(1) : parts;
    const type = cleaned[0];
    const id = cleaned[1];
    if (
      (type === 'track' || type === 'album' || type === 'playlist' || type === 'episode') &&
      id &&
      /^[a-zA-Z0-9]+$/.test(id)
    ) {
      return {
        kind: 'spotify',
        embedUrl: `https://open.spotify.com/embed/${type}/${encodeURIComponent(id)}`,
        externalUrl,
        provider: 'Spotify Preview',
      };
    }
  }

  // SoundCloud (soundcloud.com/artist/track)
  if (host === 'soundcloud.com' || host === 'm.soundcloud.com') {
    return {
      kind: 'soundcloud',
      embedUrl: `https://w.soundcloud.com/player/?url=${encodeURIComponent(
        externalUrl
      )}&color=%23007A33&auto_play=true&hide_related=true&show_comments=false&show_user=true&show_reposts=false&show_teaser=false`,
      externalUrl,
      provider: 'SoundCloud Player',
    };
  }

  // Audiomack (audiomack.com/artist/song/slug or /album/slug)
  if (host === 'audiomack.com') {
    const parts = path.split('/').filter(Boolean);
    if (parts[0] === 'embed' && parts.length >= 4) {
      return {
        kind: 'audiomack',
        embedUrl: externalUrl,
        externalUrl,
        provider: 'Audiomack Player',
      };
    }
    if (parts.length >= 3 && (parts[1] === 'song' || parts[1] === 'album')) {
      return {
        kind: 'audiomack',
        embedUrl: `https://audiomack.com/embed/${parts[0]}/${parts[1]}/${parts[2]}?background=1`,
        externalUrl,
        provider: 'Audiomack Player',
      };
    }
  }

  // Direct audio stream/file -> Built-in Website Music Player
  if (/\.(mp3|wav|ogg|m4a|aac|flac|opus)(\?.*)?$/i.test(path)) {
    return {
      kind: 'audio',
      srcUrl: externalUrl,
      externalUrl,
      provider: 'Built-in Music Player',
    };
  }

  // Direct video stream/file -> Built-in Website Video Player
  if (/\.(mp4|webm|mov|m4v)(\?.*)?$/i.test(path)) {
    return {
      kind: 'video',
      srcUrl: externalUrl,
      externalUrl,
      provider: 'Built-in Video Player',
    };
  }

  return {
    kind: 'external',
    externalUrl,
    provider: host,
  };
}

function formatTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
  const total = Math.floor(seconds);
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

function BuiltInMusicPlayer({
  srcUrl,
  song,
  darkSurface,
}: {
  srcUrl: string;
  song: ChartSong;
  darkSurface: boolean;
}) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [playing, setPlaying] = useState(false);
  const [muted, setMuted] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [loadError, setLoadError] = useState<string | null>(null);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    setCurrentTime(0);
    setDuration(0);
    setLoadError(null);
    audio
      .play()
      .then(() => setPlaying(true))
      .catch(() => setPlaying(false));
  }, [srcUrl]);

  function togglePlayPause() {
    const audio = audioRef.current;
    if (!audio) return;
    if (audio.paused) {
      audio
        .play()
        .then(() => setPlaying(true))
        .catch(() => setLoadError('Tap play again to start audio playback.'));
    } else {
      audio.pause();
      setPlaying(false);
    }
  }

  function toggleMute() {
    const audio = audioRef.current;
    if (!audio) return;
    audio.muted = !audio.muted;
    setMuted(audio.muted);
  }

  function handleSeek(nextTime: number) {
    const audio = audioRef.current;
    if (!audio || !Number.isFinite(nextTime)) return;
    audio.currentTime = nextTime;
    setCurrentTime(nextTime);
  }

  const progressPct = duration > 0 ? Math.min(100, (currentTime / duration) * 100) : 0;

  return (
    <div
      className={`border p-3 sm:p-4 ${
        darkSurface ? 'bg-[#0B0D0C] border-white/15' : 'bg-white border-neutral-200'
      }`}
    >
      <audio
        ref={audioRef}
        src={srcUrl}
        preload="metadata"
        onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime)}
        onLoadedMetadata={(e) => setDuration(e.currentTarget.duration || 0)}
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onEnded={() => setPlaying(false)}
        onError={() => setLoadError('Unable to load this audio file. Check the link or format.')}
      />

      <div className="flex items-center gap-3 sm:gap-4">
        <button
          type="button"
          onClick={togglePlayPause}
          aria-label={playing ? `Pause ${song.title}` : `Play ${song.title}`}
          className="w-11 h-11 bg-[#007A33] hover:bg-[#006228] text-white flex items-center justify-center shrink-0 transition-colors"
        >
          {playing ? (
            <Pause className="w-5 h-5 fill-current" />
          ) : (
            <Play className="w-5 h-5 fill-current ml-0.5" />
          )}
        </button>

        <div className="flex-1 min-w-0 space-y-1.5">
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="font-semibold truncate">{song.title}</span>
            <span className="font-mono-tabular opacity-75 shrink-0">
              {formatTime(currentTime)} / {formatTime(duration)}
            </span>
          </div>

          <div className="relative flex items-center">
            <input
              type="range"
              min={0}
              max={duration > 0 ? duration : 100}
              step={0.1}
              value={duration > 0 ? currentTime : 0}
              disabled={duration <= 0}
              onChange={(e) => handleSeek(Number(e.target.value))}
              aria-label="Seek track position"
              className="w-full h-2 accent-[#007A33] cursor-pointer"
            />
          </div>
          <div className="h-0.5 w-full bg-neutral-200 dark:bg-white/10 overflow-hidden">
            <div className="h-full bg-[#007A33]" style={{ width: `${progressPct}%` }} />
          </div>
        </div>

        <button
          type="button"
          onClick={toggleMute}
          aria-label={muted ? 'Unmute audio' : 'Mute audio'}
          className={`p-2.5 border min-h-[40px] min-w-[40px] flex items-center justify-center shrink-0 ${
            darkSurface
              ? 'border-white/20 text-neutral-200 hover:border-white'
              : 'border-neutral-300 text-neutral-700 hover:border-[#0B0D0C]'
          }`}
        >
          {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
        </button>
      </div>

      {loadError && <p className="mt-2 text-xs text-[#CE1126] font-medium">{loadError}</p>}
    </div>
  );
}

interface SongPlayerProps {
  song: ChartSong;
  onClose: () => void;
  darkSurface?: boolean;
}

export function SongPlayer({ song, onClose, darkSurface = false }: SongPlayerProps) {
  const media = parsePlayableMedia(song.audioPreviewUrl);
  if (!media) return null;

  const isVideo = media.kind === 'video' || media.kind === 'youtube';

  return (
    <div
      className={`mt-3 border p-3.5 sm:p-4 ${
        darkSurface
          ? 'bg-[#121513] border-white/20 text-white'
          : 'bg-neutral-50 border-neutral-300 text-[#0B0D0C]'
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2 pb-3 mb-3 border-b border-current/10">
        <div className="flex items-center gap-2 min-w-0">
          {isVideo ? (
            <Film className="w-4 h-4 text-[#CE1126] shrink-0" />
          ) : (
            <Music className="w-4 h-4 text-[#007A33] shrink-0" />
          )}
          <p className="text-xs sm:text-sm font-bold truncate">
            {song.title} <span className="font-normal opacity-75">· {song.artist}</span>
          </p>
          <span className="text-xs opacity-60 hidden sm:inline whitespace-nowrap">
            · {media.provider}
          </span>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {media.kind !== 'audio' && media.kind !== 'video' && (
            <a
              href={media.externalUrl}
              target="_blank"
              rel="noopener noreferrer"
              className={`inline-flex items-center gap-1 px-2.5 py-1.5 border text-xs font-semibold transition-colors whitespace-nowrap min-h-[34px] ${
                darkSurface
                  ? 'border-white/20 text-neutral-200 hover:border-white hover:text-white'
                  : 'border-neutral-300 bg-white text-neutral-700 hover:border-[#0B0D0C] hover:text-[#0B0D0C]'
              }`}
            >
              <ExternalLink className="w-3.5 h-3.5" />
              <span>Open Link</span>
            </a>
          )}
          <button
            type="button"
            onClick={onClose}
            aria-label={`Stop playing ${song.title}`}
            className={`inline-flex items-center justify-center p-1.5 border transition-colors min-h-[34px] min-w-[34px] ${
              darkSurface
                ? 'border-white/20 text-neutral-300 hover:border-white hover:text-white'
                : 'border-neutral-300 bg-white text-neutral-600 hover:border-[#CE1126] hover:text-[#CE1126]'
            }`}
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {media.kind === 'audio' && (
        <BuiltInMusicPlayer srcUrl={media.srcUrl} song={song} darkSurface={darkSurface} />
      )}

      {media.kind === 'video' && (
        <div className="bg-black border border-neutral-800">
          <video
            key={media.srcUrl}
            controls
            autoPlay
            playsInline
            poster={song.coverUrl || undefined}
            src={media.srcUrl}
            className="w-full max-h-[360px] bg-black"
          >
            Your browser does not support video playback.
          </video>
        </div>
      )}

      {media.kind === 'youtube' && (
        <div className="relative w-full aspect-video max-h-[360px] bg-black overflow-hidden">
          <iframe
            src={media.embedUrl}
            title={`Watch ${song.title} by ${song.artist}`}
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
            allowFullScreen
            className="absolute inset-0 w-full h-full border-0"
          />
        </div>
      )}

      {media.kind === 'spotify' && (
        <iframe
          src={media.embedUrl}
          title={`Listen to ${song.title} by ${song.artist} on Spotify`}
          allow="autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture"
          loading="lazy"
          className="w-full h-[152px] border-0 bg-transparent"
        />
      )}

      {media.kind === 'soundcloud' && (
        <iframe
          src={media.embedUrl}
          title={`Listen to ${song.title} by ${song.artist} on SoundCloud`}
          allow="autoplay"
          className="w-full h-[120px] border-0 bg-white"
        />
      )}

      {media.kind === 'audiomack' && (
        <iframe
          src={media.embedUrl}
          title={`Listen to ${song.title} by ${song.artist} on Audiomack`}
          scrolling="no"
          className="w-full h-[150px] border-0"
        />
      )}

      {media.kind === 'external' && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 py-1">
          <p className="text-xs sm:text-sm opacity-80">
            This link opens on {media.provider}. To play directly inside the website with no app
            needed, upload an MP3/M4A audio file or MP4 video clip when submitting the track.
          </p>
          <a
            href={media.externalUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2 bg-[#007A33] hover:bg-[#006228] text-white text-xs font-bold whitespace-nowrap min-h-[38px]"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            <span>Open Track</span>
          </a>
        </div>
      )}
    </div>
  );
}
