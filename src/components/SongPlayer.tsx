import { ExternalLink, X, Volume2 } from 'lucide-react';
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

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return null;
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return null;
  }

  const host = parsed.hostname.toLowerCase().replace(/^www\./, '');
  const path = parsed.pathname;
  const externalUrl = parsed.toString();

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
    } else if (path.startsWith('/shorts/') || path.startsWith('/live/') || path.startsWith('/embed/')) {
      videoId = path.split('/').filter(Boolean)[1] || '';
    } else {
      videoId = parsed.searchParams.get('v') || '';
    }

    if (videoId && /^[a-zA-Z0-9_-]{6,20}$/.test(videoId)) {
      return {
        kind: 'youtube',
        embedUrl: `https://www.youtube.com/embed/${encodeURIComponent(videoId)}?autoplay=1&rel=0`,
        externalUrl,
        provider: 'YouTube',
      };
    }

    const listId = parsed.searchParams.get('list');
    if (listId && /^[a-zA-Z0-9_-]+$/.test(listId)) {
      return {
        kind: 'youtube',
        embedUrl: `https://www.youtube.com/embed/videoseries?list=${encodeURIComponent(listId)}&autoplay=1`,
        externalUrl,
        provider: 'YouTube',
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
        provider: 'Spotify',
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
      provider: 'SoundCloud',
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
        provider: 'Audiomack',
      };
    }
    if (parts.length >= 3 && (parts[1] === 'song' || parts[1] === 'album')) {
      return {
        kind: 'audiomack',
        embedUrl: `https://audiomack.com/embed/${parts[0]}/${parts[1]}/${parts[2]}?background=1`,
        externalUrl,
        provider: 'Audiomack',
      };
    }
  }

  // Direct audio stream/file
  if (/\.(mp3|wav|ogg|m4a|aac|flac|opus)(\?.*)?$/i.test(path)) {
    return {
      kind: 'audio',
      srcUrl: externalUrl,
      externalUrl,
      provider: 'Audio Track',
    };
  }

  // Direct video stream/file
  if (/\.(mp4|webm|mov|m4v)(\?.*)?$/i.test(path)) {
    return {
      kind: 'video',
      srcUrl: externalUrl,
      externalUrl,
      provider: 'Video Stream',
    };
  }

  return {
    kind: 'external',
    externalUrl,
    provider: host,
  };
}

interface SongPlayerProps {
  song: ChartSong;
  onClose: () => void;
  darkSurface?: boolean;
}

export function SongPlayer({ song, onClose, darkSurface = false }: SongPlayerProps) {
  const media = parsePlayableMedia(song.audioPreviewUrl);
  if (!media) return null;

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
          <Volume2 className="w-4 h-4 text-[#007A33] shrink-0" />
          <p className="text-xs sm:text-sm font-bold truncate">
            {song.title} <span className="font-normal opacity-75">· {song.artist}</span>
          </p>
          <span className="text-xs opacity-60 hidden sm:inline whitespace-nowrap">
            · {media.provider}
          </span>
        </div>

        <div className="flex items-center gap-2 shrink-0">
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
            <span>Open Original</span>
          </a>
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

      {media.kind === 'youtube' && (
        <div className="relative w-full aspect-video max-h-[360px] bg-black overflow-hidden">
          <iframe
            src={media.embedUrl}
            title={`Listen to ${song.title} by ${song.artist}`}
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

      {media.kind === 'audio' && (
        <audio
          key={media.srcUrl}
          controls
          autoPlay
          preload="metadata"
          src={media.srcUrl}
          className="w-full h-11"
        >
          Your browser does not support audio playback.
        </audio>
      )}

      {media.kind === 'video' && (
        <video
          key={media.srcUrl}
          controls
          autoPlay
          playsInline
          src={media.srcUrl}
          className="w-full max-h-[320px] bg-black"
        >
          Your browser does not support video playback.
        </video>
      )}

      {media.kind === 'external' && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 py-1">
          <p className="text-xs sm:text-sm opacity-80">
            This track plays on its external music page ({media.provider}).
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
