import { useEffect, useState, useCallback, type FormEvent } from 'react';
import {
  Search,
  ChevronUp,
  ChevronDown,
  Minus,
  Play,
  Square,
  Check,
  Plus,
  Share2,
  Trash2,
} from 'lucide-react';
import { chartApi } from './lib/api';
import { isSupabaseConfigured, supabase } from './lib/supabase';
import { CoverArt } from './components/CoverArt';
import { AuthModal } from './components/AuthModal';
import { SubmitSongModal } from './components/SubmitSongModal';
import { InviteSection } from './components/InviteSection';
import { ProfileSection } from './components/ProfileSection';
import { SiteRatingSection } from './components/SiteRatingSection';
import { LegalModal } from './components/LegalModal';
import { SongPlayer, parsePlayableMedia } from './components/SongPlayer';
import type {
  ChartSong,
  PublicChartResponse,
  ReferralEntry,
  SiteRatingsSummary,
  UserProfile,
  WeeklyQuota,
} from './types/chart';

export default function App() {
  const [charts, setCharts] = useState<PublicChartResponse | null>(null);
  const [loadingCharts, setLoadingCharts] = useState(true);
  const [user, setUser] = useState<UserProfile | null>(null);
  const [quota, setQuota] = useState<WeeklyQuota | null>(null);
  const [referrals, setReferrals] = useState<ReferralEntry[]>([]);

  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authInitialInvite, setAuthInitialInvite] = useState('');
  const [submitModalOpen, setSubmitModalOpen] = useState(false);
  const [legalTab, setLegalTab] = useState<'about' | 'privacy' | null>(null);
  const [siteRatings, setSiteRatings] = useState<SiteRatingsSummary | null>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<ChartSong[]>([]);
  const [searching, setSearching] = useState(false);
  const [hasSearched, setHasSearched] = useState(false);

  const [highlightedSong, setHighlightedSong] = useState<ChartSong | null>(null);
  const [playingTrack, setPlayingTrack] = useState<{
    song: ChartSong;
    zone: 'spotlight' | 'shared' | 'search' | 'top20' | 'predictions';
  } | null>(null);
  const [votingId, setVotingId] = useState<string | null>(null);
  const [confirmClearDemo, setConfirmClearDemo] = useState(false);
  const [clearingDemo, setClearingDemo] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [feedbackBanner, setFeedbackBanner] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  const refreshReferrals = useCallback(async () => {
    try {
      const res = await chartApi.getReferrals();
      setReferrals(res.referrals);
    } catch {
      setReferrals([]);
    }
  }, []);

  const loadInitialData = useCallback(async () => {
    setLoadingCharts(true);
    try {
      const chartData = await chartApi.getCharts();
      setCharts(chartData);
    } catch (err) {
      setFeedbackBanner({
        type: 'error',
        text: err instanceof Error ? err.message : 'Unable to load chart data.',
      });
    } finally {
      setLoadingCharts(false);
    }

    try {
      const session = await chartApi.getSession();
      setUser(session.user);
      setQuota(session.quota);
      refreshReferrals();
    } catch {
      setUser(null);
      setQuota(null);
    }

    chartApi
      .getSiteRatings()
      .then(setSiteRatings)
      .catch(() => {});
  }, [refreshReferrals]);

  useEffect(() => {
    loadInitialData();

    const params = new URLSearchParams(window.location.search);
    const oauthError = params.get('error_description') || params.get('error');
    if (oauthError) {
      setFeedbackBanner({
        type: 'error',
        text: decodeURIComponent(oauthError.replace(/\+/g, ' ')),
      });
      window.history.replaceState({}, '', window.location.pathname);
    }

    const refParam = params.get('ref');
    if (refParam) {
      const normalizedRef = refParam.toUpperCase();
      setAuthInitialInvite(normalizedRef);
      localStorage.setItem('png_chart_pending_invite', normalizedRef);
    }
    const songParam = params.get('song');
    if (songParam) {
      chartApi
        .getSong(songParam)
        .then((res) => setHighlightedSong(res.song))
        .catch(() => {});
    }

    if (isSupabaseConfigured && supabase) {
      const { data: sub } = supabase.auth.onAuthStateChange((event) => {
        if (event === 'SIGNED_IN' || event === 'TOKEN_REFRESHED') {
          chartApi
            .getSession()
            .then((session) => {
              setUser(session.user);
              setQuota(session.quota);
              setAuthModalOpen(false);
              refreshReferrals();
              chartApi.getSiteRatings().then(setSiteRatings).catch(() => {});
            })
            .catch((err) => {
              setUser(null);
              setQuota(null);
              setFeedbackBanner({
                type: 'error',
                text: err instanceof Error ? err.message : 'Unable to complete sign-in.',
              });
            });
        } else if (event === 'SIGNED_OUT') {
          setUser(null);
          setQuota(null);
          setReferrals([]);
          chartApi.getSiteRatings().then(setSiteRatings).catch(() => {});
        }
      });
      return () => sub.subscription.unsubscribe();
    }
  }, [loadInitialData, refreshReferrals]);

  function showNotice(type: 'success' | 'error', text: string) {
    setFeedbackBanner({ type, text });
    setTimeout(() => {
      setFeedbackBanner((prev) => (prev?.text === text ? null : prev));
    }, 4500);
  }

  async function handleVote(songId: string) {
    if (!user) {
      setAuthModalOpen(true);
      return;
    }
    setVotingId(songId);
    try {
      const res = await chartApi.voteSong(songId);
      setCharts(res.charts);
      setQuota(res.quota);
      setSearchResults((prev) =>
        prev.map((item) => (item.id === songId ? res.votedSong : item))
      );
      if (highlightedSong?.id === songId) {
        setHighlightedSong(res.votedSong);
      }
      showNotice(
        'success',
        `Vote counted for "${res.votedSong.title}". (${res.quota.votesUsed}/${res.quota.votesLimit} weekly votes used)`
      );
    } catch (err) {
      showNotice('error', err instanceof Error ? err.message : 'Could not cast vote.');
    } finally {
      setVotingId(null);
    }
  }

  async function handleSearch(e: FormEvent) {
    e.preventDefault();
    setSearching(true);
    setHasSearched(true);
    try {
      const res = await chartApi.searchSongs(searchQuery);
      setSearchResults(res.songs);
    } catch (err) {
      showNotice('error', err instanceof Error ? err.message : 'Search failed.');
    } finally {
      setSearching(false);
    }
  }

  async function handleAdminDeleteSong(song: ChartSong) {
    if (!user?.isAdmin) return;
    setDeletingId(song.id);
    try {
      const res = await chartApi.adminDeleteSong(song.id);
      setCharts(res.charts);
      setSearchResults((prev) => prev.filter((item) => item.id !== song.id));
      if (highlightedSong?.id === song.id) {
        setHighlightedSong(null);
      }
      if (playingTrack?.song.id === song.id) {
        setPlayingTrack(null);
      }
      setConfirmDeleteId(null);
      showNotice('success', `Removed "${song.title}" from the chart.`);
    } catch (err) {
      showNotice('error', err instanceof Error ? err.message : 'Could not remove song.');
    } finally {
      setDeletingId(null);
    }
  }

  async function handleAdminClearDemo() {
    if (!user?.isAdmin) return;
    setClearingDemo(true);
    try {
      const res = await chartApi.adminClearDemoSongs();
      setCharts(res.charts);
      setConfirmClearDemo(false);
      if (hasSearched) {
        const refreshed = await chartApi.searchSongs(searchQuery);
        setSearchResults(refreshed.songs);
      }
      showNotice('success', 'Sample tracks cleared. Add your 20 real songs to fill the Top 20.');
    } catch (err) {
      showNotice('error', err instanceof Error ? err.message : 'Could not clear sample tracks.');
    } finally {
      setClearingDemo(false);
    }
  }

  function handleShareSong(song: ChartSong) {
    const shareUrl = `${window.location.origin}/?song=${encodeURIComponent(song.id)}`;
    navigator.clipboard.writeText(shareUrl).then(() => {
      showNotice('success', `Direct vote link copied for "${song.title}".`);
    });
  }

  function togglePlay(
    song: ChartSong,
    zone: 'spotlight' | 'shared' | 'search' | 'top20' | 'predictions'
  ) {
    setPlayingTrack((prev) =>
      prev && prev.song.id === song.id && prev.zone === zone ? null : { song, zone }
    );
  }

  function renderMovement(song: ChartSong) {
    if (song.isNew) {
      return (
        <span className="font-mono-tabular text-xs font-bold text-[#CE1126] tracking-wider">
          NEW
        </span>
      );
    }
    if (song.movement === null || song.movement === 0) {
      return (
        <span className="inline-flex items-center gap-0.5 font-mono-tabular text-xs text-neutral-400">
          <Minus className="w-3.5 h-3.5" />
          <span>0</span>
        </span>
      );
    }
    if (song.movement > 0) {
      return (
        <span className="inline-flex items-center gap-0.5 font-mono-tabular text-xs font-semibold text-[#007A33]">
          <ChevronUp className="w-4 h-4" />
          <span>+{song.movement}</span>
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-0.5 font-mono-tabular text-xs font-semibold text-[#CE1126]">
        <ChevronDown className="w-4 h-4" />
        <span>{song.movement}</span>
      </span>
    );
  }

  const top20List = Array.isArray(charts?.top20) ? charts.top20 : [];
  const hitPredictionsList = Array.isArray(charts?.hitPredictions) ? charts.hitPredictions : [];
  const numberOne = top20List[0] || null;
  const remainingVotes = quota ? Math.max(0, quota.votesLimit - quota.votesUsed) : null;

  return (
    <div className="min-h-screen flex flex-col bg-white text-[#0B0D0C] overflow-x-hidden">
      {/* Top Bar Contract: 3 zones separated by gap-8, single-line controls */}
      <header className="sticky top-0 z-40 bg-[#0B0D0C] text-white border-b border-white/10">
        <div className="max-w-[1200px] mx-auto px-6 h-16 flex items-center justify-between gap-8">
          {/* Zone 1: Single-line brand wordmark */}
          <a
            href="#top"
            className="font-display text-xl sm:text-2xl font-extrabold tracking-tight text-white whitespace-nowrap shrink-0"
          >
            PNG TOP 20 MUSIC CHART
          </a>

          {/* Zone 2: 5 concise single-line nav links */}
          <nav className="hidden lg:flex items-center gap-6 text-sm font-medium text-neutral-300">
            <a
              href="#top-20"
              className="hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              Top 20
            </a>
            <a
              href="#hit-predictions"
              className="hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              Hit Predictions
            </a>
            <a
              href="#search-vote"
              className="hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              Search &amp; Vote
            </a>
            <a
              href="#invite"
              className="hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              Invite &amp; Points
            </a>
            <a
              href="#profile"
              className="hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              Profile
            </a>
          </nav>

          {/* Zone 3: 1 primary CTA */}
          <div className="flex items-center shrink-0">
            {user ? (
              <button
                type="button"
                onClick={() => setSubmitModalOpen(true)}
                className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#007A33] hover:bg-[#006228] text-white text-xs font-bold tracking-wide transition-colors whitespace-nowrap shrink-0 min-h-[40px]"
              >
                <Plus className="w-4 h-4" />
                <span>Submit Song</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setAuthModalOpen(true)}
                className="px-4 py-2 bg-[#CE1126] hover:bg-[#a80d1e] text-white text-xs font-bold tracking-wide transition-colors whitespace-nowrap shrink-0 min-h-[40px]"
              >
                Join with Gmail
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Non-intrusive Feedback Toast */}
      {feedbackBanner && (
        <div className="fixed bottom-5 right-5 z-50 max-w-md border px-4 py-3 shadow-lg bg-white text-[#0B0D0C] border-[#0B0D0C]">
          <div className="flex items-start justify-between gap-4">
            <p
              className={`text-sm font-semibold ${
                feedbackBanner.type === 'success' ? 'text-[#007A33]' : 'text-[#CE1126]'
              }`}
            >
              {feedbackBanner.text}
            </p>
            <button
              type="button"
              onClick={() => setFeedbackBanner(null)}
              className="text-xs font-bold text-neutral-500 hover:text-[#0B0D0C]"
            >
              Dismiss
            </button>
          </div>
        </div>
      )}

      <main id="top" className="flex-1">
        {/* Hero Marquee */}
        <section className="relative bg-[#0B0D0C] text-white overflow-hidden">
          <div className="absolute inset-0">
            <img
              src="/src/assets/images/hero_png_stage_1796041547016.jpg"
              alt="Papua New Guinea live music performance on stage"
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover opacity-55"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-[#0B0D0C] via-[#0B0D0C]/75 to-[#0B0D0C]/45" />
          </div>

          <div className="relative max-w-[1200px] mx-auto px-6 py-14 lg:py-20">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-stretch">
              <div className="lg:col-span-7 flex flex-col justify-between space-y-6">
                <div className="space-y-4">
                  <p className="text-xs font-semibold uppercase tracking-widest text-neutral-300">
                    {charts?.stats?.weekLabel || 'Official Fan-Voted Chart'}
                  </p>
                  <h1 className="font-display text-4xl sm:text-5xl lg:text-6xl font-extrabold tracking-tight leading-[1.02] text-white text-balance">
                    Papua New Guinea&apos;s Official Fan-Powered Top 20
                  </h1>
                  <p className="text-base sm:text-lg text-neutral-300 max-w-2xl leading-relaxed">
                    Submit your tracks to the Top 100 pool, rally fans to break into Hit
                    Predictions (21st–25th), and climb into the official Top 20 ranking.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-3 pt-2">
                  <a
                    href="#top-20"
                    className="px-6 py-3 bg-[#CE1126] hover:bg-[#a80d1e] text-white text-sm font-bold tracking-wide transition-colors whitespace-nowrap min-h-[44px] inline-flex items-center"
                  >
                    Vote on Top 20
                  </a>
                  <button
                    type="button"
                    onClick={() => (user ? setSubmitModalOpen(true) : setAuthModalOpen(true))}
                    className="px-6 py-3 bg-white text-[#0B0D0C] hover:bg-neutral-200 text-sm font-bold tracking-wide transition-colors whitespace-nowrap min-h-[44px]"
                  >
                    {user ? 'Submit a Song' : 'Sign In to Submit'}
                  </button>
                </div>

                {/* Compact Operational Allowance Strip */}
                <div className="pt-4 border-t border-white/15 flex flex-wrap items-center gap-x-6 gap-y-2 text-xs text-neutral-300">
                  {user && quota ? (
                    <>
                      <span>
                        Signed in as <strong className="text-white">@{user.username}</strong>
                        {user.isAdmin && (
                          <strong className="ml-2 text-[#22c55e]">· Admin (Unlimited Songs)</strong>
                        )}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono-tabular">
                        Votes Left: <strong className="text-white">{remainingVotes}</strong> /{' '}
                        {quota.votesLimit}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono-tabular">
                        Points: <strong className="text-[#22c55e]">{user.points}</strong> / 1,000
                      </span>
                    </>
                  ) : (
                    <>
                      <span>Standard: 2 Votes &amp; 1 Submission / Week</span>
                      <span aria-hidden="true">·</span>
                      <span>1,000+ Invite Points: 5 Votes &amp; 3 Submissions / Week</span>
                    </>
                  )}
                </div>
              </div>

              {/* #1 Chart Leader Spotlight */}
              <div className="lg:col-span-5 flex">
                {numberOne ? (
                  <div className="w-full bg-white text-[#0B0D0C] p-6 border border-white/20 flex flex-col justify-between gap-5">
                    <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-widest">
                      <span className="text-[#CE1126]">Number 1 This Week</span>
                      <span className="font-mono-tabular text-neutral-500">
                        {numberOne.weeksOnChart} wks on chart
                      </span>
                    </div>

                    <div className="flex items-center gap-4">
                      <CoverArt
                        coverUrl={numberOne.coverUrl}
                        title={numberOne.title}
                        artist={numberOne.artist}
                        variant={numberOne.coverVariant}
                        className="w-24 h-24"
                      />
                      <div className="min-w-0 flex-1 space-y-1">
                        <h2 className="font-display text-3xl font-extrabold tracking-tight text-[#0B0D0C] truncate">
                          {numberOne.title}
                        </h2>
                        <p className="text-sm font-semibold text-neutral-700 truncate">
                          {numberOne.artist}
                        </p>
                        <p className="text-xs text-neutral-500 truncate">
                          {numberOne.genre} · {numberOne.province}
                        </p>
                      </div>
                    </div>

                    <div className="pt-4 border-t border-neutral-200 flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <p className="text-xs text-neutral-500">Total Fan Votes</p>
                        <p className="font-mono-tabular text-2xl font-bold text-[#0B0D0C]">
                          {numberOne.votesCount.toLocaleString()}
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        {parsePlayableMedia(numberOne.audioPreviewUrl) && (
                          <button
                            type="button"
                            onClick={() => togglePlay(numberOne, 'spotlight')}
                            className={`inline-flex items-center gap-1.5 px-4 py-2.5 border text-xs font-bold transition-colors whitespace-nowrap min-h-[40px] ${
                              playingTrack?.zone === 'spotlight' &&
                              playingTrack.song.id === numberOne.id
                                ? 'bg-[#007A33] border-[#007A33] text-white'
                                : 'bg-white border-[#0B0D0C] text-[#0B0D0C] hover:bg-neutral-100'
                            }`}
                          >
                            {playingTrack?.zone === 'spotlight' &&
                            playingTrack.song.id === numberOne.id ? (
                              <>
                                <Square className="w-3.5 h-3.5 fill-current" />
                                <span>Stop</span>
                              </>
                            ) : (
                              <>
                                <Play className="w-3.5 h-3.5 fill-current" />
                                <span>Listen</span>
                              </>
                            )}
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={
                            votingId === numberOne.id ||
                            Boolean(quota?.votedSongIds.includes(numberOne.id))
                          }
                          onClick={() => handleVote(numberOne.id)}
                          className={`px-5 py-2.5 text-xs font-bold tracking-wide transition-colors whitespace-nowrap min-h-[40px] ${
                            quota?.votedSongIds.includes(numberOne.id)
                              ? 'bg-[#007A33]/10 text-[#007A33] border border-[#007A33]'
                              : 'bg-[#0B0D0C] hover:bg-[#CE1126] text-white'
                          }`}
                        >
                          {quota?.votedSongIds.includes(numberOne.id) ? 'Voted' : 'Vote #1'}
                        </button>
                      </div>
                    </div>
                    {playingTrack?.zone === 'spotlight' &&
                      playingTrack.song.id === numberOne.id && (
                        <SongPlayer song={numberOne} onClose={() => setPlayingTrack(null)} />
                      )}
                  </div>
                ) : (
                  <div className="w-full bg-white/10 p-6 flex items-center justify-center text-sm text-neutral-300">
                    Loading #1 track...
                  </div>
                )}
              </div>
            </div>
          </div>
        </section>

        {/* Direct Shared Song Spotlight (when opened via ?song=id) */}
        {highlightedSong && (
          <section className="border-b border-neutral-200 bg-[#007A33]/5">
            <div className="max-w-[1200px] mx-auto px-6 py-5">
              <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
                <div className="flex items-center gap-4 min-w-0">
                  <CoverArt
                    coverUrl={highlightedSong.coverUrl}
                    title={highlightedSong.title}
                    artist={highlightedSong.artist}
                    variant={highlightedSong.coverVariant}
                    className="w-14 h-14"
                  />
                  <div className="min-w-0">
                    <p className="text-xs font-semibold uppercase tracking-wider text-[#007A33]">
                      {highlightedSong.rank !== null
                        ? `Chart Position #${highlightedSong.rank}`
                        : 'Submitted Track · Rising in Top 100 Pool'}
                    </p>
                    <p className="font-display text-2xl font-bold text-[#0B0D0C] truncate">
                      {highlightedSong.title} — {highlightedSong.artist}
                    </p>
                    <p className="text-xs text-neutral-600">
                      {highlightedSong.genre} · {highlightedSong.province} ·{' '}
                      <span className="font-mono-tabular font-semibold">
                        {highlightedSong.votesCount.toLocaleString()} votes
                      </span>
                    </p>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                  {parsePlayableMedia(highlightedSong.audioPreviewUrl) && (
                    <button
                      type="button"
                      onClick={() => togglePlay(highlightedSong, 'shared')}
                      className={`inline-flex items-center gap-1.5 px-4 py-2.5 border text-xs font-bold transition-colors whitespace-nowrap min-h-[40px] ${
                        playingTrack?.zone === 'shared' &&
                        playingTrack.song.id === highlightedSong.id
                          ? 'bg-[#007A33] border-[#007A33] text-white'
                          : 'bg-white border-[#0B0D0C] text-[#0B0D0C] hover:bg-neutral-100'
                      }`}
                    >
                      {playingTrack?.zone === 'shared' &&
                      playingTrack.song.id === highlightedSong.id ? (
                        <>
                          <Square className="w-3.5 h-3.5 fill-current" />
                          <span>Stop</span>
                        </>
                      ) : (
                        <>
                          <Play className="w-3.5 h-3.5 fill-current" />
                          <span>Listen</span>
                        </>
                      )}
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={
                      votingId === highlightedSong.id ||
                      Boolean(quota?.votedSongIds.includes(highlightedSong.id))
                    }
                    onClick={() => handleVote(highlightedSong.id)}
                    className="px-5 py-2.5 bg-[#CE1126] hover:bg-[#a80d1e] disabled:opacity-60 text-white text-xs font-bold transition-colors whitespace-nowrap min-h-[40px]"
                  >
                    {quota?.votedSongIds.includes(highlightedSong.id)
                      ? 'Voted This Week'
                      : 'Vote for This Song'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setHighlightedSong(null)}
                    className="px-3 py-2 text-xs font-semibold text-neutral-600 hover:text-[#0B0D0C]"
                  >
                    Close
                  </button>
                </div>
              </div>
              {playingTrack?.zone === 'shared' &&
                playingTrack.song.id === highlightedSong.id && (
                  <SongPlayer song={highlightedSong} onClose={() => setPlayingTrack(null)} />
                )}
            </div>
          </section>
        )}

        {/* Search & Vote for Submitted Songs (including hidden Top 100 entries) */}
        <section id="search-vote" className="border-b border-neutral-200 bg-neutral-50 py-8">
          <div className="max-w-[1200px] mx-auto px-6 space-y-5">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div>
                <h2 className="font-display text-2xl font-bold text-[#0B0D0C]">
                  Find &amp; Vote for Any Submitted Track
                </h2>
                <p className="text-sm text-neutral-600">
                  Newly submitted tracks enter the hidden Top 100 pool. Search by song title or
                  artist to vote them into Hit Predictions and the Top 20.
                </p>
              </div>
              <form onSubmit={handleSearch} className="flex items-center gap-2 w-full md:w-[440px]">
                <div className="relative flex-1">
                  <Search className="w-4 h-4 text-neutral-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="search"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search song title, artist, or province..."
                    className="w-full pl-10 pr-3.5 py-2.5 bg-white border border-neutral-300 text-sm focus:outline-none focus:border-[#0B0D0C]"
                  />
                </div>
                <button
                  type="submit"
                  disabled={searching}
                  className="px-5 py-2.5 bg-[#0B0D0C] hover:bg-neutral-800 text-white text-sm font-bold transition-colors whitespace-nowrap shrink-0 min-h-[42px]"
                >
                  {searching ? 'Searching...' : 'Search'}
                </button>
              </form>
            </div>

            {hasSearched && (
              <div className="bg-white border border-neutral-200">
                {searchResults.length === 0 ? (
                  <div className="p-6 text-sm text-neutral-600 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <span>No matching song found in the active chart pool.</span>
                    <button
                      type="button"
                      onClick={() => (user ? setSubmitModalOpen(true) : setAuthModalOpen(true))}
                      className="text-sm font-bold text-[#007A33] hover:underline self-start sm:self-auto"
                    >
                      Submit this song to the chart
                    </button>
                  </div>
                ) : (
                  <div className="divide-y divide-neutral-200">
                    {searchResults.map((song) => {
                      const alreadyVoted = Boolean(quota?.votedSongIds.includes(song.id));
                      const playable = Boolean(parsePlayableMedia(song.audioPreviewUrl));
                      const isPlaying =
                        playingTrack?.zone === 'search' && playingTrack.song.id === song.id;
                      return (
                        <div key={song.id} className="p-4">
                          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                            <div className="flex items-center gap-3.5 min-w-0">
                              <CoverArt
                                coverUrl={song.coverUrl}
                                title={song.title}
                                artist={song.artist}
                                variant={song.coverVariant}
                                className="w-12 h-12"
                              />
                              <div className="min-w-0">
                                <p className="font-semibold text-sm text-[#0B0D0C] truncate">
                                  {song.title}
                                </p>
                                <p className="text-xs text-neutral-600 truncate">
                                  {song.artist} · {song.genre} · {song.province}
                                </p>
                                <p className="text-xs text-neutral-500 mt-0.5">
                                  {song.chartZone === 'top20'
                                    ? `Top 20 · Rank #${song.rank}`
                                    : song.chartZone === 'hit_predictions'
                                    ? `Hit Predictions · Rank #${song.rank}`
                                    : 'Rising Submission (Hidden Top 100 Pool)'}
                                </p>
                              </div>
                            </div>

                            <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                              <span className="font-mono-tabular text-sm font-semibold text-[#0B0D0C] mr-1">
                                {song.votesCount.toLocaleString()} votes
                              </span>
                              {playable && (
                                <button
                                  type="button"
                                  onClick={() => togglePlay(song, 'search')}
                                  aria-label={
                                    isPlaying ? `Stop ${song.title}` : `Listen to ${song.title}`
                                  }
                                  className={`inline-flex items-center gap-1.5 px-3 py-2 border text-xs font-bold transition-colors min-h-[40px] whitespace-nowrap ${
                                    isPlaying
                                      ? 'bg-[#007A33] border-[#007A33] text-white'
                                      : 'border-neutral-300 text-[#0B0D0C] hover:border-[#0B0D0C]'
                                  }`}
                                >
                                  {isPlaying ? (
                                    <>
                                      <Square className="w-3.5 h-3.5 fill-current" />
                                      <span>Stop</span>
                                    </>
                                  ) : (
                                    <>
                                      <Play className="w-3.5 h-3.5 fill-current" />
                                      <span>Listen</span>
                                    </>
                                  )}
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => handleShareSong(song)}
                                aria-label={`Copy vote link for ${song.title}`}
                                className="p-2 border border-neutral-300 text-neutral-600 hover:text-[#0B0D0C] hover:border-[#0B0D0C] min-h-[40px] min-w-[40px] flex items-center justify-center"
                              >
                                <Share2 className="w-4 h-4" />
                              </button>
                              {user?.isAdmin &&
                                (confirmDeleteId === song.id ? (
                                  <button
                                    type="button"
                                    disabled={deletingId === song.id}
                                    onClick={() => handleAdminDeleteSong(song)}
                                    className="px-3 py-2 bg-[#CE1126] text-white text-xs font-bold min-h-[40px] whitespace-nowrap"
                                  >
                                    {deletingId === song.id ? '...' : 'Confirm'}
                                  </button>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteId(song.id)}
                                    aria-label={`Remove ${song.title}`}
                                    className="p-2 border border-neutral-300 text-neutral-500 hover:text-[#CE1126] hover:border-[#CE1126] min-h-[40px] min-w-[40px] flex items-center justify-center"
                                  >
                                    <Trash2 className="w-4 h-4" />
                                  </button>
                                ))}
                              <button
                                type="button"
                                disabled={votingId === song.id || alreadyVoted}
                                onClick={() => handleVote(song.id)}
                                className={`px-4 py-2 text-xs font-bold transition-colors whitespace-nowrap min-h-[40px] ${
                                  alreadyVoted
                                    ? 'bg-[#007A33]/10 text-[#007A33] border border-[#007A33]'
                                    : 'bg-[#CE1126] hover:bg-[#a80d1e] text-white'
                                }`}
                              >
                                {alreadyVoted ? 'Voted' : 'Vote'}
                              </button>
                            </div>
                          </div>
                          {isPlaying && (
                            <SongPlayer song={song} onClose={() => setPlayingTrack(null)} />
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </div>
        </section>

        {/* Official Top 20 Chart Table */}
        <section id="top-20" className="py-14 bg-white">
          <div className="max-w-[1200px] mx-auto px-6">
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-6 border-b-2 border-[#0B0D0C]">
              <div>
                <p className="text-xs font-semibold uppercase tracking-widest text-[#CE1126]">
                  Official Ranking · Positions 01 to 20
                </p>
                <h2 className="font-display text-4xl sm:text-5xl font-extrabold tracking-tight text-[#0B0D0C]">
                  PNG TOP 20 MUSIC CHART
                </h2>
              </div>
              <div className="text-xs sm:text-sm text-neutral-600 font-mono-tabular">
                {charts?.stats
                  ? `${(charts.stats.totalVotesCast ?? 0).toLocaleString()} total fan votes recorded`
                  : 'Loading chart totals...'}
              </div>
            </div>

            {user?.isAdmin && (
              <div className="mt-5 p-4 bg-neutral-50 border border-[#0B0D0C] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="text-xs sm:text-sm text-[#0B0D0C]">
                  <span className="font-bold text-[#007A33]">Admin Mode:</span>{' '}
                  Songs you add automatically replace sample tracks on the Top 20 until fans submit and vote.
                </div>
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => setSubmitModalOpen(true)}
                    className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#007A33] hover:bg-[#006228] text-white text-xs font-bold whitespace-nowrap min-h-[38px]"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Add Song</span>
                  </button>
                  {confirmClearDemo ? (
                    <>
                      <button
                        type="button"
                        disabled={clearingDemo}
                        onClick={handleAdminClearDemo}
                        className="px-3.5 py-2 bg-[#CE1126] hover:bg-[#a80d1e] text-white text-xs font-bold whitespace-nowrap min-h-[38px]"
                      >
                        {clearingDemo ? 'Clearing...' : 'Confirm Clear Sample Songs'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmClearDemo(false)}
                        className="px-3 py-2 border border-neutral-300 bg-white text-xs font-semibold text-neutral-700 hover:text-[#0B0D0C] min-h-[38px]"
                      >
                        Cancel
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmClearDemo(true)}
                      className="px-3.5 py-2 border border-neutral-300 bg-white hover:border-[#CE1126] hover:text-[#CE1126] text-xs font-semibold text-[#0B0D0C] whitespace-nowrap min-h-[38px]"
                    >
                      Clear Sample Songs
                    </button>
                  )}
                </div>
              </div>
            )}

            {loadingCharts ? (
              <div className="py-16 text-center text-sm text-neutral-500">
                Loading official Top 20 rankings...
              </div>
            ) : top20List.length === 0 ? (
              <div className="py-12 border-b border-neutral-200 text-sm text-neutral-600 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <span>
                  {user?.isAdmin
                    ? 'No active songs on the chart yet. Add your real PNG songs and artists to launch the Top 20.'
                    : 'No chart entries are loaded yet. If you just connected Supabase, run supabase/schema.sql in your Supabase SQL Editor.'}
                </span>
                {user?.isAdmin && (
                  <button
                    type="button"
                    onClick={() => setSubmitModalOpen(true)}
                    className="px-5 py-2.5 bg-[#007A33] hover:bg-[#006228] text-white text-xs font-bold whitespace-nowrap self-start sm:self-auto"
                  >
                    Add First Song
                  </button>
                )}
              </div>
            ) : (
              <div className="divide-y divide-neutral-200">
                {top20List.map((song) => {
                  const alreadyVoted = Boolean(quota?.votedSongIds.includes(song.id));
                  const isTopThree = (song.rank ?? 99) <= 3;
                  const playable = Boolean(parsePlayableMedia(song.audioPreviewUrl));
                  const isPlaying =
                    playingTrack?.zone === 'top20' && playingTrack.song.id === song.id;

                  return (
                    <div
                      key={song.id}
                      className="py-4 hover:bg-neutral-50/80 transition-colors px-2 -mx-2"
                    >
                      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                        <div className="flex items-center gap-4 sm:gap-5 min-w-0 flex-1">
                          {/* Rank Number */}
                          <div className="w-12 sm:w-14 shrink-0 text-center">
                            <span
                              className={`font-display font-extrabold leading-none font-mono-tabular ${
                                isTopThree
                                  ? 'text-3xl sm:text-4xl text-[#CE1126]'
                                  : 'text-2xl sm:text-3xl text-[#0B0D0C]'
                              }`}
                            >
                              {String(song.rank).padStart(2, '0')}
                            </span>
                            <div className="mt-1 flex justify-center">{renderMovement(song)}</div>
                          </div>

                          {/* Cover Art */}
                          <CoverArt
                            coverUrl={song.coverUrl}
                            title={song.title}
                            artist={song.artist}
                            variant={song.coverVariant}
                            className="w-14 h-14 sm:w-16 sm:h-16"
                          />

                          {/* Title & Unboxed Inline Metadata */}
                          <div className="min-w-0 flex-1">
                            <h3 className="font-display text-xl sm:text-2xl font-bold text-[#0B0D0C] truncate">
                              {song.title}
                            </h3>
                            <p className="text-sm font-semibold text-neutral-800 truncate">
                              {song.artist}
                            </p>
                            <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-neutral-500">
                              <span>{song.genre}</span>
                              <span aria-hidden="true">·</span>
                              <span>{song.province}</span>
                              <span aria-hidden="true">·</span>
                              <span className="font-mono-tabular">
                                Peak #{song.peakRank} · {song.weeksOnChart} wks
                              </span>
                            </div>
                          </div>
                        </div>

                        {/* Votes & Action */}
                        <div className="flex items-center justify-between md:justify-end gap-4 pl-16 md:pl-0 shrink-0">
                          <div className="text-left md:text-right">
                            <p className="font-mono-tabular text-lg font-bold text-[#0B0D0C]">
                              {song.votesCount.toLocaleString()}
                            </p>
                            <p className="text-xs text-neutral-500">votes</p>
                          </div>

                          <div className="flex items-center gap-2">
                            {playable && (
                              <button
                                type="button"
                                onClick={() => togglePlay(song, 'top20')}
                                aria-label={
                                  isPlaying ? `Stop ${song.title}` : `Listen to ${song.title}`
                                }
                                className={`inline-flex items-center gap-1.5 px-3.5 py-2.5 border text-xs font-bold transition-colors whitespace-nowrap min-h-[40px] ${
                                  isPlaying
                                    ? 'bg-[#007A33] border-[#007A33] text-white'
                                    : 'border-neutral-300 bg-white text-[#0B0D0C] hover:border-[#0B0D0C]'
                                }`}
                              >
                                {isPlaying ? (
                                  <>
                                    <Square className="w-3.5 h-3.5 fill-current" />
                                    <span>Stop</span>
                                  </>
                                ) : (
                                  <>
                                    <Play className="w-3.5 h-3.5 fill-current" />
                                    <span>Listen</span>
                                  </>
                                )}
                              </button>
                            )}

                            <button
                              type="button"
                              onClick={() => handleShareSong(song)}
                              aria-label={`Share ${song.title}`}
                              className="p-2.5 border border-neutral-200 text-neutral-500 hover:text-[#0B0D0C] hover:border-[#0B0D0C] transition-colors min-h-[40px] min-w-[40px] flex items-center justify-center"
                            >
                              <Share2 className="w-4 h-4" />
                            </button>

                            {user?.isAdmin &&
                              (confirmDeleteId === song.id ? (
                                <button
                                  type="button"
                                  disabled={deletingId === song.id}
                                  onClick={() => handleAdminDeleteSong(song)}
                                  className="px-3 py-2.5 bg-[#CE1126] text-white text-xs font-bold min-h-[40px] whitespace-nowrap"
                                >
                                  {deletingId === song.id ? '...' : 'Confirm'}
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteId(song.id)}
                                  aria-label={`Remove ${song.title}`}
                                  className="p-2.5 border border-neutral-200 text-neutral-500 hover:text-[#CE1126] hover:border-[#CE1126] transition-colors min-h-[40px] min-w-[40px] flex items-center justify-center"
                                >
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              ))}

                            <button
                              type="button"
                              disabled={votingId === song.id || alreadyVoted}
                              onClick={() => handleVote(song.id)}
                              className={`inline-flex items-center justify-center gap-1.5 px-5 py-2.5 text-xs font-bold tracking-wide transition-colors whitespace-nowrap min-w-[96px] min-h-[40px] ${
                                alreadyVoted
                                  ? 'bg-[#007A33]/10 text-[#007A33] border border-[#007A33]'
                                  : 'bg-[#0B0D0C] hover:bg-[#007A33] text-white'
                              }`}
                            >
                              {alreadyVoted ? (
                                <>
                                  <Check className="w-3.5 h-3.5" />
                                  <span>Voted</span>
                                </>
                              ) : votingId === song.id ? (
                                <span>Voting...</span>
                              ) : (
                                <span>Vote</span>
                              )}
                            </button>
                          </div>
                        </div>
                      </div>

                      {isPlaying && (
                        <SongPlayer song={song} onClose={() => setPlayingTrack(null)} />
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </section>

        {/* Hit Predictions: Always 5 Songs Ranked #21 to #25 */}
        <section id="hit-predictions" className="py-16 bg-[#0B0D0C] text-white">
          <div className="max-w-[1200px] mx-auto px-6">
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-8 border-b border-white/15">
              <div>
                <p className="text-xs font-semibold uppercase tracking-widest text-[#22c55e]">
                  Positions 21st to 25th · Next in Line for Top 20
                </p>
                <h2 className="font-display text-4xl sm:text-5xl font-extrabold tracking-tight text-white">
                  Hit Predictions
                </h2>
              </div>
              <p className="text-sm text-neutral-300 max-w-md">
                Always featuring 5 rising tracks on the doorstep of the Top 20. Cast your vote to
                push one into the official Top 20 chart.
              </p>
            </div>

            {hitPredictionsList.length === 0 ? (
              <div className="pt-8 text-sm text-neutral-400">
                Hit Predictions (positions 21st–25th) will appear automatically once more than 20 tracks are active on the chart.
              </div>
            ) : (
            <>
              {playingTrack?.zone === 'predictions' && (
                <div className="pt-6">
                  <SongPlayer
                    song={playingTrack.song}
                    darkSurface
                    onClose={() => setPlayingTrack(null)}
                  />
                </div>
              )}
              <div className="grid grid-cols-1 md:grid-cols-5 gap-4 pt-8">
                {hitPredictionsList.slice(0, 5).map((song) => {
                  const alreadyVoted = Boolean(quota?.votedSongIds.includes(song.id));
                  const playable = Boolean(parsePlayableMedia(song.audioPreviewUrl));
                  const isPlaying =
                    playingTrack?.zone === 'predictions' && playingTrack.song.id === song.id;
                  return (
                    <article
                      key={song.id}
                      className="bg-white text-[#0B0D0C] p-4 flex flex-col justify-between gap-4 border border-white/10"
                    >
                      <div className="space-y-3">
                        <div className="flex items-center justify-between">
                          <span className="font-display text-3xl font-extrabold text-[#CE1126] font-mono-tabular">
                            #{song.rank}
                          </span>
                          {renderMovement(song)}
                        </div>

                        <CoverArt
                          coverUrl={song.coverUrl}
                          title={song.title}
                          artist={song.artist}
                          variant={song.coverVariant}
                          className="w-full aspect-square"
                        />

                        <div className="space-y-1">
                          <h3 className="font-display text-xl font-bold text-[#0B0D0C] leading-tight line-clamp-1">
                            {song.title}
                          </h3>
                          <p className="text-xs font-semibold text-neutral-700 truncate">
                            {song.artist}
                          </p>
                          <p className="text-xs text-neutral-500 truncate">
                            {song.genre} · {song.province}
                          </p>
                        </div>
                      </div>

                      <div className="pt-3 border-t border-neutral-200 flex items-center justify-between gap-2">
                        <span className="font-mono-tabular text-xs font-semibold text-[#0B0D0C]">
                          {song.votesCount.toLocaleString()} votes
                        </span>
                        <div className="flex items-center gap-1.5">
                          {playable && (
                            <button
                              type="button"
                              onClick={() => togglePlay(song, 'predictions')}
                              aria-label={
                                isPlaying ? `Stop ${song.title}` : `Listen to ${song.title}`
                              }
                              className={`p-2 border transition-colors min-h-[40px] min-w-[40px] flex items-center justify-center ${
                                isPlaying
                                  ? 'bg-[#007A33] border-[#007A33] text-white'
                                  : 'border-neutral-300 text-[#0B0D0C] hover:border-[#0B0D0C]'
                              }`}
                            >
                              {isPlaying ? (
                                <Square className="w-3.5 h-3.5 fill-current" />
                              ) : (
                                <Play className="w-3.5 h-3.5 fill-current" />
                              )}
                            </button>
                          )}
                          {user?.isAdmin &&
                            (confirmDeleteId === song.id ? (
                              <button
                                type="button"
                                disabled={deletingId === song.id}
                                onClick={() => handleAdminDeleteSong(song)}
                                className="px-2.5 py-2 bg-[#CE1126] text-white text-xs font-bold min-h-[40px] whitespace-nowrap"
                              >
                                {deletingId === song.id ? '...' : 'Confirm'}
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(song.id)}
                                aria-label={`Remove ${song.title}`}
                                className="p-2 border border-neutral-200 text-neutral-500 hover:text-[#CE1126] hover:border-[#CE1126] min-h-[40px] min-w-[40px] flex items-center justify-center"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            ))}
                          <button
                            type="button"
                            disabled={votingId === song.id || alreadyVoted}
                            onClick={() => handleVote(song.id)}
                            className={`px-3.5 py-2 text-xs font-bold transition-colors whitespace-nowrap min-h-[40px] ${
                              alreadyVoted
                                ? 'bg-[#007A33]/10 text-[#007A33] border border-[#007A33]'
                                : 'bg-[#007A33] hover:bg-[#006228] text-white'
                            }`}
                          >
                            {alreadyVoted ? 'Voted' : 'Vote'}
                          </button>
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            </>
            )}
          </div>
        </section>

        {/* Invite Friends & Points */}
        <InviteSection
          user={user}
          referrals={referrals}
          onRequireAuth={() => setAuthModalOpen(true)}
        />

        {/* Member Profile & Weekly Allowances */}
        <ProfileSection
          user={user}
          quota={quota}
          onRequireAuth={() => setAuthModalOpen(true)}
          onUpdated={(updatedUser, updatedQuota) => {
            setUser(updatedUser);
            setQuota(updatedQuota);
          }}
          onLogout={async () => {
            await chartApi.logout();
            setUser(null);
            setQuota(null);
            setReferrals([]);
            chartApi.getSiteRatings().then(setSiteRatings).catch(() => {});
            showNotice('success', 'Signed out of your Gmail chart account.');
          }}
        />

        {/* Website Rating */}
        <SiteRatingSection
          user={user}
          summary={siteRatings}
          onRequireAuth={() => setAuthModalOpen(true)}
          onRated={(nextSummary) => setSiteRatings(nextSummary)}
        />
      </main>

      {/* Quiet Footer */}
      <footer className="bg-[#0B0D0C] text-neutral-400 border-t border-white/10">
        <div className="max-w-[1200px] mx-auto px-6 py-10 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-6">
          <div className="space-y-1">
            <p className="font-display text-lg font-bold text-white tracking-tight">
              PNG TOP 20 MUSIC CHART
            </p>
            <p className="text-xs text-neutral-400">
              Fan-driven rankings · Submitted tracks enter the Top 100 before reaching
              Hit Predictions and Top 20.
            </p>
            <p className="text-xs text-neutral-500 pt-1">
              © {new Date().getFullYear()} BITACATS INC. All rights reserved.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-6 text-xs text-neutral-300">
            <a href="#top-20" className="hover:text-white transition-colors">
              Top 20
            </a>
            <a href="#hit-predictions" className="hover:text-white transition-colors">
              Hit Predictions
            </a>
            <a href="#invite" className="hover:text-white transition-colors">
              Invite &amp; Points
            </a>
            <a href="#rate-site" className="hover:text-white transition-colors">
              Rate Site
            </a>
            <button
              type="button"
              onClick={() => setLegalTab('about')}
              className="hover:text-white transition-colors cursor-pointer"
            >
              About
            </button>
            <button
              type="button"
              onClick={() => setLegalTab('privacy')}
              className="hover:text-white transition-colors cursor-pointer"
            >
              Privacy
            </button>
          </div>
        </div>
      </footer>

      <AuthModal
        open={authModalOpen}
        initialInviteCode={authInitialInvite}
        onClose={() => setAuthModalOpen(false)}
        onSuccess={(loggedInUser, userQuota) => {
          setUser(loggedInUser);
          setQuota(userQuota);
          refreshReferrals();
          chartApi.getSiteRatings().then(setSiteRatings).catch(() => {});
          showNotice('success', `Welcome to PNG TOP 20 MUSIC CHART, @${loggedInUser.username}.`);
        }}
      />

      <SubmitSongModal
        open={submitModalOpen}
        user={user}
        quota={quota}
        onClose={() => setSubmitModalOpen(false)}
        onRequireAuth={() => {
          setSubmitModalOpen(false);
          setAuthModalOpen(true);
        }}
        onSubmitted={(_song, nextQuota) => {
          setQuota(nextQuota);
          chartApi.getCharts().then(setCharts).catch(() => {});
        }}
      />

      <LegalModal
        tab={legalTab}
        onChangeTab={(nextTab) => setLegalTab(nextTab)}
        onClose={() => setLegalTab(null)}
      />
    </div>
  );
}
