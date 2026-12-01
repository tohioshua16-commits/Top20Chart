import { X } from 'lucide-react';

interface LegalModalProps {
  tab: 'about' | 'privacy' | null;
  onChangeTab: (tab: 'about' | 'privacy') => void;
  onClose: () => void;
}

export function LegalModal({ tab, onChangeTab, onClose }: LegalModalProps) {
  if (!tab) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-3 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="legal-modal-title"
    >
      <div className="w-full max-w-2xl bg-white text-[#0B0D0C] border border-[#0B0D0C] overflow-hidden">
        <div className="flex items-center justify-between gap-3 px-4 py-3.5 sm:px-6 sm:py-4 bg-[#0B0D0C] text-white">
          <h2 id="legal-modal-title" className="font-display text-xl sm:text-2xl font-bold tracking-tight">
            {tab === 'about' ? 'About PNG TOP 20 MUSIC CHART' : 'Privacy Policy'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close information modal"
            className="p-2 text-white/80 hover:text-white transition-colors min-h-[40px] min-w-[40px] flex items-center justify-center shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-4 sm:p-6 space-y-5 max-h-[82vh] overflow-y-auto">
          <div className="flex border border-neutral-200 p-1 bg-neutral-100">
            <button
              type="button"
              onClick={() => onChangeTab('about')}
              className={`flex-1 py-2 px-4 text-xs sm:text-sm font-semibold transition-colors ${
                tab === 'about'
                  ? 'bg-[#0B0D0C] text-white'
                  : 'text-neutral-600 hover:text-[#0B0D0C]'
              }`}
            >
              About
            </button>
            <button
              type="button"
              onClick={() => onChangeTab('privacy')}
              className={`flex-1 py-2 px-4 text-xs sm:text-sm font-semibold transition-colors ${
                tab === 'privacy'
                  ? 'bg-[#0B0D0C] text-white'
                  : 'text-neutral-600 hover:text-[#0B0D0C]'
              }`}
            >
              Privacy Policy
            </button>
          </div>

          {tab === 'about' ? (
            <div className="space-y-4 text-sm text-neutral-700 leading-relaxed">
              <p>
                <strong className="text-[#0B0D0C]">PNG TOP 20 MUSIC CHART</strong> is an official
                fan-powered music ranking platform owned and operated by{' '}
                <strong className="text-[#0B0D0C]">BITACATS INC.</strong> It spotlights music across
                Papua New Guinea, the Solomon Islands, and neighboring Pacific Islands across PNG
                Local, Pacific Reggae, Pacific Afro Fusion, PNG International, Hip Hop, and
                Contemporary sounds.
              </p>

              <div className="border-t border-neutral-200 pt-4 space-y-2">
                <h3 className="font-display text-lg font-bold text-[#0B0D0C]">
                  How the Chart Works
                </h3>
                <ul className="space-y-1.5 list-disc pl-5">
                  <li>
                    <strong className="text-[#0B0D0C]">Top 20 (#1–#20):</strong> Ranked live by
                    verified fan votes cast each chart week.
                  </li>
                  <li>
                    <strong className="text-[#0B0D0C]">Hit Predictions (#21–#25):</strong> Five
                    rising tracks sitting just outside the Top 20, ready for fan votes to push them
                    into the main chart.
                  </li>
                  <li>
                    <strong className="text-[#0B0D0C]">Top 100 Pool:</strong> Newly submitted
                    tracks enter the Top 100 pool and can be discovered via Search or direct share
                    links so fans can vote them upward.
                  </li>
                  <li>
                    <strong className="text-[#0B0D0C]">Weekly Fan Allowances:</strong> Standard
                    Gmail members receive 2 votes and 1 song submission per week. Inviting friends
                    earns +250 points each, unlocking Pro Tier at 1,000 points (5 votes and 3 song
                    submissions per week).
                  </li>
                </ul>
              </div>

              <div className="border-t border-neutral-200 pt-4 text-xs text-neutral-500">
                Owned and operated by <strong className="text-[#0B0D0C]">BITACATS INC.</strong>
              </div>
            </div>
          ) : (
            <div className="space-y-4 text-sm text-neutral-700 leading-relaxed">
              <p>
                <strong className="text-[#0B0D0C]">BITACATS INC.</strong> respects your privacy and
                collects only the information needed to run fair fan voting on{' '}
                <strong className="text-[#0B0D0C]">PNG TOP 20 MUSIC CHART</strong>.
              </p>

              <div className="border-t border-neutral-200 pt-4 space-y-2">
                <h3 className="font-display text-lg font-bold text-[#0B0D0C]">
                  Information We Collect
                </h3>
                <ul className="space-y-1.5 list-disc pl-5">
                  <li>
                    <strong className="text-[#0B0D0C]">Gmail Account &amp; Profile:</strong> Your
                    @gmail.com address (used strictly for account verification and preventing
                    duplicate voting), chosen username, and optional profile picture.
                  </li>
                  <li>
                    <strong className="text-[#0B0D0C]">Chart Activity:</strong> Your weekly votes,
                    song submissions, referral invite rewards, and optional website ratings.
                  </li>
                </ul>
              </div>

              <div className="border-t border-neutral-200 pt-4 space-y-2">
                <h3 className="font-display text-lg font-bold text-[#0B0D0C]">
                  How Your Data Is Protected
                </h3>
                <ul className="space-y-1.5 list-disc pl-5">
                  <li>
                    Your Gmail address, personal vote history, and account controls are kept private
                    and are never sold or shared with third-party advertisers.
                  </li>
                  <li>
                    Only public chart entries (song titles, artists, genres, provinces, and aggregate
                    vote totals) and optional website feedback under your public username are visible
                    to other visitors.
                  </li>
                  <li>
                    You may update your username or profile picture at any time from the Profile
                    section.
                  </li>
                </ul>
              </div>

              <div className="border-t border-neutral-200 pt-4 text-xs text-neutral-500">
                Data controller: <strong className="text-[#0B0D0C]">BITACATS INC.</strong>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
