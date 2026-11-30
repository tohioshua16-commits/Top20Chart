import { useState } from 'react';

interface CoverArtProps {
  coverUrl?: string;
  title: string;
  artist: string;
  variant?: number;
  className?: string;
}

const VARIANT_PALETTES = [
  { bg: '#0B0D0C', primary: '#CE1126', secondary: '#007A33', ink: '#FFFFFF' },
  { bg: '#007A33', primary: '#0B0D0C', secondary: '#FFFFFF', ink: '#FFFFFF' },
  { bg: '#CE1126', primary: '#0B0D0C', secondary: '#FFFFFF', ink: '#FFFFFF' },
  { bg: '#F4F5F4', primary: '#0B0D0C', secondary: '#007A33', ink: '#0B0D0C' },
  { bg: '#0B0D0C', primary: '#007A33', secondary: '#FFFFFF', ink: '#FFFFFF' },
  { bg: '#161A18', primary: '#FFFFFF', secondary: '#CE1126', ink: '#FFFFFF' },
];

export function CoverArt({
  coverUrl,
  title,
  artist,
  variant = 0,
  className = 'w-14 h-14',
}: CoverArtProps) {
  const [imgFailed, setImgFailed] = useState(false);

  if (coverUrl && !imgFailed) {
    return (
      <div className={`relative overflow-hidden bg-[#0B0D0C] shrink-0 ${className}`}>
        <img
          src={coverUrl}
          alt={`${title} by ${artist} cover art`}
          referrerPolicy="no-referrer"
          onError={() => setImgFailed(true)}
          className="w-full h-full object-cover"
        />
      </div>
    );
  }

  const palette = VARIANT_PALETTES[Math.abs(variant) % VARIANT_PALETTES.length];
  const initials = artist
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((word) => word[0]?.toUpperCase() || '')
    .join('');

  return (
    <div
      className={`relative overflow-hidden shrink-0 flex items-center justify-center border border-black/10 ${className}`}
      style={{ backgroundColor: palette.bg }}
      aria-label={`${title} by ${artist} sleeve`}
    >
      <svg
        viewBox="0 0 100 100"
        className="w-full h-full"
        role="img"
        aria-hidden="true"
      >
        <rect width="100" height="100" fill={palette.bg} />
        {variant % 3 === 0 && (
          <>
            <polygon points="0,100 100,25 100,100" fill={palette.primary} />
            <circle cx="34" cy="34" r="18" fill={palette.secondary} />
          </>
        )}
        {variant % 3 === 1 && (
          <>
            <rect x="0" y="54" width="100" height="46" fill={palette.primary} />
            <rect x="64" y="0" width="36" height="54" fill={palette.secondary} />
            <circle cx="34" cy="34" r="14" fill={palette.ink} />
          </>
        )}
        {variant % 3 === 2 && (
          <>
            <circle cx="50" cy="50" r="36" fill="none" stroke={palette.primary} strokeWidth="10" />
            <circle cx="50" cy="50" r="14" fill={palette.secondary} />
          </>
        )}
        <text
          x="10"
          y="88"
          fill={palette.ink}
          fontFamily="Barlow Condensed, sans-serif"
          fontWeight="700"
          fontSize="18"
          letterSpacing="1"
        >
          {initials}
        </text>
      </svg>
    </div>
  );
}
