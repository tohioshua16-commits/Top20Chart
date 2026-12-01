import { useState, type FormEvent } from 'react';
import { X, Upload, Copy, Check, Music } from 'lucide-react';
import { chartApi, resizeImageFileToDataUrl } from '../lib/api';
import type { ChartSong, UserProfile, WeeklyQuota } from '../types/chart';

interface SubmitSongModalProps {
  open: boolean;
  user: UserProfile | null;
  quota: WeeklyQuota | null;
  onClose: () => void;
  onRequireAuth: () => void;
  onSubmitted: (song: ChartSong, quota: WeeklyQuota) => void;
}

const GENRES = [
  'PNG Local',
  'Pacific Reggae',
  'Pacific Afro Fusion',
  'PNG International',
  'Hip Hop',
  'Contemporary',
];

const PROVINCES = [
  'NCD · Port Moresby',
  'Morobe',
  'Western Highlands',
  'Eastern Highlands',
  'East New Britain',
  'West New Britain',
  'Madang',
  'East Sepik',
  'West Sepik',
  'Milne Bay',
  'Central Province',
  'Simbu',
  'New Ireland',
  'Manus',
  'Bougainville',
  'Northern (Oro)',
  'Southern Highlands',
  'Enga',
  'Hela',
  'Gulf',
  'Western Province',
  'Jiwaka',
  'Solomon Islands',
  'Other Pacific Island',
];

export function SubmitSongModal({
  open,
  user,
  quota,
  onClose,
  onRequireAuth,
  onSubmitted,
}: SubmitSongModalProps) {
  const [title, setTitle] = useState('');
  const [artist, setArtist] = useState('');
  const [genre, setGenre] = useState(GENRES[0]);
  const [province, setProvince] = useState(PROVINCES[0]);
  const [audioPreviewUrl, setAudioPreviewUrl] = useState('');
  const [uploadedMediaName, setUploadedMediaName] = useState('');
  const [uploadingMedia, setUploadingMedia] = useState(false);
  const [coverUrl, setCoverUrl] = useState('');
  const [initialVotes, setInitialVotes] = useState('1');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [createdSong, setCreatedSong] = useState<ChartSong | null>(null);
  const [copiedLink, setCopiedLink] = useState(false);

  if (!open) return null;

  const isAdmin = Boolean(user?.isAdmin);
  const remainingSubmissions = isAdmin
    ? 999999
    : quota
    ? Math.max(0, quota.submissionsLimit - quota.submissionsUsed)
    : 1;

  async function handleCoverUpload(files: FileList | null) {
    const file = files?.[0];
    if (!file) return;
    try {
      const resized = await resizeImageFileToDataUrl(file, 320);
      setCoverUrl(resized);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to process cover image.');
    }
  }

  async function handleMediaUpload(files: FileList | null) {
    const file = files?.[0];
    if (!file) return;
    if (!user) {
      onRequireAuth();
      return;
    }
    setError(null);
    setUploadingMedia(true);
    try {
      const res = await chartApi.uploadMedia(file);
      setAudioPreviewUrl(res.url);
      setUploadedMediaName(file.name);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to upload audio or video file.');
    } finally {
      setUploadingMedia(false);
    }
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!user) {
      onRequireAuth();
      return;
    }

    setError(null);
    setSubmitting(true);
    try {
      const parsedVotes = Number.parseInt(initialVotes, 10);
      const res = await chartApi.submitSong({
        title,
        artist,
        genre,
        province,
        audioPreviewUrl,
        coverUrl,
        initialVotes:
          isAdmin && Number.isFinite(parsedVotes) && parsedVotes > 1 ? parsedVotes : undefined,
      });
      setCreatedSong(res.song);
      onSubmitted(res.song, res.quota);
      setTitle('');
      setArtist('');
      setAudioPreviewUrl('');
      setUploadedMediaName('');
      setCoverUrl('');
      setInitialVotes('1');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to submit song.');
    } finally {
      setSubmitting(false);
    }
  }

  function handleCopySongLink() {
    if (!createdSong) return;
    const url = `${window.location.origin}/?song=${encodeURIComponent(createdSong.id)}`;
    navigator.clipboard.writeText(url).then(() => {
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2000);
    });
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-3 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="submit-song-title"
    >
      <div className="w-full max-w-lg bg-white text-[#0B0D0C] border border-[#0B0D0C] overflow-hidden">
        <div className="flex items-center justify-between gap-3 px-4 py-3.5 sm:px-6 sm:py-4 bg-[#0B0D0C] text-white">
          <h2 id="submit-song-title" className="font-display text-xl sm:text-2xl font-bold tracking-tight">
            Submit a Song to the Chart
          </h2>
          <button
            type="button"
            onClick={() => {
              setCreatedSong(null);
              onClose();
            }}
            aria-label="Close submission modal"
            className="p-2 text-white/80 hover:text-white transition-colors min-h-[40px] min-w-[40px] flex items-center justify-center shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-4 sm:p-6 space-y-5 max-h-[85vh] overflow-y-auto">
          {createdSong ? (
            <div className="space-y-4">
              <div className="p-4 bg-[#007A33]/10 border border-[#007A33] text-[#0B0D0C]">
                <p className="text-sm font-bold text-[#007A33]">
                  Track Registered in the Chart System
                </p>
                <p className="mt-1 text-base font-bold">
                  {createdSong.title} — {createdSong.artist}
                </p>
                <p className="mt-2 text-sm text-neutral-700 leading-relaxed">
                  {createdSong.rank !== null
                    ? `Live on the chart now at position #${createdSong.rank}. Share the vote link below so fans can vote for it.`
                    : 'Your song has been placed in the hidden Top 100 pool. As fans vote using search or your direct vote link, it will enter Hit Predictions (21st–25th) and then the Top 20 Chart.'}
                </p>
              </div>

              <div className="flex items-center gap-2">
                <input
                  type="text"
                  readOnly
                  value={`${window.location.origin}/?song=${createdSong.id}`}
                  className="flex-1 px-3 py-2 border border-neutral-300 text-xs font-mono-tabular bg-neutral-50"
                />
                <button
                  type="button"
                  onClick={handleCopySongLink}
                  className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#0B0D0C] text-white text-xs font-semibold hover:bg-neutral-800 whitespace-nowrap shrink-0 min-h-[40px]"
                >
                  {copiedLink ? <Check className="w-4 h-4 text-[#22c55e]" /> : <Copy className="w-4 h-4" />}
                  <span>{copiedLink ? 'Copied' : 'Copy Vote Link'}</span>
                </button>
              </div>

              <div className="flex flex-col sm:flex-row gap-2.5">
                {(isAdmin || remainingSubmissions > 0) && (
                  <button
                    type="button"
                    onClick={() => {
                      setCreatedSong(null);
                      setError(null);
                    }}
                    className="flex-1 py-2.5 px-4 border border-[#0B0D0C] bg-white text-[#0B0D0C] text-sm font-bold hover:bg-neutral-100 transition-colors min-h-[42px]"
                  >
                    Add Another Song
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setCreatedSong(null);
                    onClose();
                  }}
                  className="flex-1 py-2.5 px-4 bg-[#007A33] text-white text-sm font-bold hover:bg-[#006228] transition-colors min-h-[42px]"
                >
                  Done
                </button>
              </div>
            </div>
          ) : (
            <>
              <div className="flex items-center justify-between gap-3 text-xs text-neutral-600 border-b border-neutral-200 pb-3">
                <span>
                  {!user
                    ? 'Sign in with Gmail to submit 1 song per week'
                    : isAdmin
                    ? `Submitted this week: ${quota?.submissionsUsed ?? 0}`
                    : `Weekly Allowance: ${quota?.submissionsUsed ?? 0} of ${quota?.submissionsLimit ?? 1} used`}
                </span>
                <span className="font-mono-tabular font-semibold text-[#007A33] whitespace-nowrap">
                  {isAdmin
                    ? 'Admin · Unlimited'
                    : user?.isProTier
                    ? 'Pro Tier · 3/week'
                    : 'Standard · 1/week'}
                </span>
              </div>

              {error && (
                <div className="p-3 bg-[#CE1126]/10 border border-[#CE1126] text-sm text-[#CE1126] font-medium">
                  {error}
                </div>
              )}

              <form onSubmit={handleSubmit} className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label htmlFor="song-title" className="block text-sm font-semibold mb-1.5">
                      Song Title
                    </label>
                    <input
                      id="song-title"
                      type="text"
                      required
                      maxLength={100}
                      value={title}
                      onChange={(e) => setTitle(e.target.value)}
                      placeholder="e.g. Garamut Sunrise"
                      className="w-full px-3.5 py-2.5 border border-neutral-300 text-sm focus:outline-none focus:border-[#0B0D0C]"
                    />
                  </div>
                  <div>
                    <label htmlFor="song-artist" className="block text-sm font-semibold mb-1.5">
                      Artist / Band
                    </label>
                    <input
                      id="song-artist"
                      type="text"
                      required
                      maxLength={80}
                      value={artist}
                      onChange={(e) => setArtist(e.target.value)}
                      placeholder="e.g. Tari Collective"
                      className="w-full px-3.5 py-2.5 border border-neutral-300 text-sm focus:outline-none focus:border-[#0B0D0C]"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label htmlFor="song-genre" className="block text-sm font-semibold mb-1.5">
                      Genre
                    </label>
                    <select
                      id="song-genre"
                      value={genre}
                      onChange={(e) => setGenre(e.target.value)}
                      className="w-full px-3.5 py-2.5 border border-neutral-300 text-sm bg-white focus:outline-none focus:border-[#0B0D0C]"
                    >
                      {GENRES.map((g) => (
                        <option key={g} value={g}>
                          {g}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label htmlFor="song-province" className="block text-sm font-semibold mb-1.5">
                      Province / Region
                    </label>
                    <select
                      id="song-province"
                      value={province}
                      onChange={(e) => setProvince(e.target.value)}
                      className="w-full px-3.5 py-2.5 border border-neutral-300 text-sm bg-white focus:outline-none focus:border-[#0B0D0C]"
                    >
                      {PROVINCES.map((p) => (
                        <option key={p} value={p}>
                          {p}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="space-y-2.5">
                  <label htmlFor="song-link" className="block text-sm font-semibold">
                    Audio / Video Clip (Optional)
                  </label>

                  {uploadedMediaName ? (
                    <div className="p-3 bg-[#007A33]/10 border border-[#007A33] flex items-center justify-between gap-3">
                      <div className="flex items-center gap-2 min-w-0">
                        <Music className="w-4 h-4 text-[#007A33] shrink-0" />
                        <span className="text-xs font-semibold text-[#0B0D0C] truncate">
                          {uploadedMediaName}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setUploadedMediaName('');
                          setAudioPreviewUrl('');
                        }}
                        className="text-xs font-bold text-[#CE1126] hover:underline shrink-0"
                      >
                        Remove
                      </button>
                    </div>
                  ) : (
                    <>
                      <input
                        id="song-link"
                        type="url"
                        value={audioPreviewUrl}
                        onChange={(e) => setAudioPreviewUrl(e.target.value)}
                        placeholder="https://... (.mp3, .mp4, YouTube, SoundCloud, Audiomack, Spotify)"
                        className="w-full px-3.5 py-2.5 border border-neutral-300 text-sm focus:outline-none focus:border-[#0B0D0C]"
                      />
                      <div className="flex flex-wrap items-center gap-3">
                        <label className="inline-flex items-center gap-2 px-3.5 py-2 border border-neutral-300 text-xs font-semibold cursor-pointer hover:bg-neutral-50">
                          <Upload className="w-4 h-4" />
                          <span>
                            {uploadingMedia
                              ? 'Uploading Song / Video...'
                              : 'Upload MP3 / Audio or MP4 Video Clip'}
                          </span>
                          <input
                            type="file"
                            accept="audio/*,video/*,.mp3,.m4a,.wav,.ogg,.aac,.flac,.mp4,.webm,.mov"
                            disabled={uploadingMedia}
                            onChange={(e) => handleMediaUpload(e.target.files)}
                            className="sr-only"
                          />
                        </label>
                        <span className="text-xs text-neutral-500">Max 25 MB</span>
                      </div>
                    </>
                  )}

                  <p className="text-xs text-neutral-500">
                    Uploaded files and direct .mp3 / .mp4 links play in the website&apos;s own
                    Music &amp; Video Players with no external apps required.
                  </p>
                </div>

                <div>
                  <span className="block text-sm font-semibold mb-1.5">
                    Single Cover Art (Optional)
                  </span>
                  <div className="flex items-center gap-3">
                    {coverUrl && (
                      <img
                        src={coverUrl}
                        alt="Uploaded single cover"
                        referrerPolicy="no-referrer"
                        className="w-12 h-12 object-cover border border-neutral-300"
                      />
                    )}
                    <label className="inline-flex items-center gap-2 px-3.5 py-2 border border-neutral-300 text-xs font-semibold cursor-pointer hover:bg-neutral-50">
                      <Upload className="w-4 h-4" />
                      <span>{coverUrl ? 'Replace Cover Image' : 'Upload Cover Image'}</span>
                      <input
                        type="file"
                        accept="image/*"
                        onChange={(e) => handleCoverUpload(e.target.files)}
                        className="sr-only"
                      />
                    </label>
                    {coverUrl && (
                      <button
                        type="button"
                        onClick={() => setCoverUrl('')}
                        className="text-xs text-neutral-500 hover:text-[#CE1126]"
                      >
                        Remove
                      </button>
                    )}
                  </div>
                </div>

                {isAdmin && (
                  <div>
                    <label htmlFor="song-initial-votes" className="block text-sm font-semibold mb-1.5">
                      Starting Votes (Admin Only)
                    </label>
                    <input
                      id="song-initial-votes"
                      type="number"
                      min={1}
                      max={100000}
                      value={initialVotes}
                      onChange={(e) => setInitialVotes(e.target.value)}
                      className="w-full px-3.5 py-2.5 border border-neutral-300 text-sm font-mono-tabular focus:outline-none focus:border-[#0B0D0C]"
                    />
                    <p className="mt-1 text-xs text-neutral-500">
                      Leave at 1 after clearing sample tracks, or set a vote count to order your launch Top 20.
                    </p>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={
                    submitting ||
                    uploadingMedia ||
                    (user !== null && !isAdmin && remainingSubmissions === 0)
                  }
                  className="w-full py-3 px-6 bg-[#007A33] hover:bg-[#006228] disabled:opacity-50 text-white text-sm font-bold tracking-wide transition-colors min-h-[44px]"
                >
                  {!user
                    ? 'Sign In with Gmail to Submit'
                    : !isAdmin && remainingSubmissions === 0
                    ? 'Weekly Submission Limit Reached'
                    : submitting
                    ? 'Submitting Track...'
                    : 'Submit Track to Chart Pool'}
                </button>
              </form>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
