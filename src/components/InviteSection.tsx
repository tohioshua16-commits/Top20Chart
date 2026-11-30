import { useState } from 'react';
import { Copy, Check, ArrowUpRight } from 'lucide-react';
import type { ReferralEntry, UserProfile } from '../types/chart';

interface InviteSectionProps {
  user: UserProfile | null;
  referrals: ReferralEntry[];
  onRequireAuth: () => void;
}

export function InviteSection({ user, referrals, onRequireAuth }: InviteSectionProps) {
  const [copied, setCopied] = useState(false);

  const points = user?.points ?? 0;
  const progressPct = Math.min(100, Math.round((points / 1000) * 100));
  const inviteUrl = user
    ? `${window.location.origin}/?ref=${encodeURIComponent(user.inviteCode)}`
    : '';

  function handleCopy() {
    if (!inviteUrl) return;
    navigator.clipboard.writeText(inviteUrl).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    });
  }

  return (
    <section id="invite" className="py-16 border-t border-neutral-200 bg-white">
      <div className="max-w-[1200px] mx-auto px-6">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-start">
          <div className="lg:col-span-6 space-y-5">
            <p className="text-xs font-semibold uppercase tracking-widest text-[#007A33]">
              Fan Rewards Program
            </p>
            <h2 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-[#0B0D0C] text-balance">
              Invite Friends & Unlock 1,000 Points
            </h2>
            <p className="text-base text-neutral-600 leading-relaxed max-w-xl">
              Every friend who creates a Gmail account using your invite link earns you{' '}
              <span className="font-semibold text-[#0B0D0C]">+250 points</span>. Reaching{' '}
              <span className="font-semibold text-[#0B0D0C]">1,000 points</span> permanently upgrades
              your weekly chart privileges.
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
              <div className="p-5 border border-neutral-200 bg-neutral-50">
                <p className="text-xs font-semibold uppercase tracking-wider text-neutral-500">
                  Standard Account
                </p>
                <p className="mt-2 font-display text-2xl font-bold text-[#0B0D0C]">
                  2 Votes · 1 Song
                </p>
                <p className="mt-1 text-sm text-neutral-600">
                  Vote for 2 songs and submit 1 song per week.
                </p>
              </div>
              <div
                className={`p-5 border ${
                  user?.isProTier
                    ? 'border-[#007A33] bg-[#007A33]/5'
                    : 'border-[#0B0D0C] bg-[#0B0D0C] text-white'
                }`}
              >
                <p
                  className={`text-xs font-semibold uppercase tracking-wider ${
                    user?.isProTier ? 'text-[#007A33]' : 'text-[#22c55e]'
                  }`}
                >
                  1,000+ Points Unlocked
                </p>
                <p className="mt-2 font-display text-2xl font-bold">
                  5 Votes · 3 Songs
                </p>
                <p
                  className={`mt-1 text-sm ${
                    user?.isProTier ? 'text-neutral-700' : 'text-neutral-300'
                  }`}
                >
                  Vote up to 5 songs and submit up to 3 songs per week.
                </p>
              </div>
            </div>
          </div>

          <div className="lg:col-span-6 border border-neutral-200 p-6 sm:p-8 bg-white">
            {user ? (
              <div className="space-y-6">
                <div className="flex items-end justify-between gap-4">
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-wider text-neutral-500">
                      Your Points Balance
                    </p>
                    <p className="mt-1 font-mono-tabular text-4xl font-semibold text-[#0B0D0C]">
                      {points.toLocaleString()} <span className="text-base font-normal text-neutral-500">/ 1,000 pts</span>
                    </p>
                  </div>
                  <span
                    className={`text-sm font-semibold ${
                      user.isProTier ? 'text-[#007A33]' : 'text-[#CE1126]'
                    }`}
                  >
                    {user.isProTier
                      ? 'Pro Tier Active'
                      : `${Math.max(0, 1000 - points)} pts to unlock`}
                  </span>
                </div>

                <div className="w-full h-2.5 bg-neutral-200 overflow-hidden" aria-label="Points progress">
                  <div
                    className="h-full transition-all duration-300"
                    style={{
                      width: `${progressPct}%`,
                      backgroundColor: user.isProTier ? '#007A33' : '#CE1126',
                    }}
                  />
                </div>

                <div className="space-y-2">
                  <label htmlFor="referral-link-input" className="block text-sm font-semibold text-[#0B0D0C]">
                    Your Personal Invite Link
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      id="referral-link-input"
                      type="text"
                      readOnly
                      value={inviteUrl}
                      className="flex-1 px-3.5 py-2.5 border border-neutral-300 text-xs font-mono-tabular bg-neutral-50 text-[#0B0D0C]"
                    />
                    <button
                      type="button"
                      onClick={handleCopy}
                      className="inline-flex items-center gap-2 px-4 py-2.5 bg-[#0B0D0C] text-white text-xs font-semibold hover:bg-neutral-800 transition-colors whitespace-nowrap shrink-0 min-h-[40px]"
                    >
                      {copied ? <Check className="w-4 h-4 text-[#22c55e]" /> : <Copy className="w-4 h-4" />}
                      <span>{copied ? 'Copied' : 'Copy Link'}</span>
                    </button>
                  </div>
                  <p className="text-xs text-neutral-500">
                    Invite Code:{' '}
                    <span className="font-mono-tabular font-semibold text-[#0B0D0C]">
                      {user.inviteCode}
                    </span>{' '}
                    · {user.invitedCount} {user.invitedCount === 1 ? 'friend' : 'friends'} joined
                  </p>
                </div>

                <div className="pt-4 border-t border-neutral-200">
                  <p className="text-xs font-semibold uppercase tracking-wider text-neutral-500 mb-3">
                    Recent Invited Friends
                  </p>
                  {referrals.length === 0 ? (
                    <p className="text-sm text-neutral-500">
                      No friends have joined with your link yet. Share your link to start earning points.
                    </p>
                  ) : (
                    <ul className="divide-y divide-neutral-200">
                      {referrals.slice(0, 5).map((r) => (
                        <li key={r.id} className="py-2.5 flex items-center justify-between text-sm">
                          <span className="font-medium text-[#0B0D0C]">@{r.invitedUsername}</span>
                          <span className="font-mono-tabular font-semibold text-[#007A33]">
                            +{r.pointsAwarded} pts
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>
            ) : (
              <div className="space-y-4">
                <h3 className="font-display text-2xl font-bold text-[#0B0D0C]">
                  Get Your Invite Link
                </h3>
                <p className="text-sm text-neutral-600 leading-relaxed">
                  Create a Gmail account to receive your personal referral code, track your points
                  toward 1,000, and unlock 5 weekly votes plus 3 song submissions.
                </p>
                <button
                  type="button"
                  onClick={onRequireAuth}
                  className="inline-flex items-center gap-2 px-5 py-3 bg-[#CE1126] hover:bg-[#a80d1e] text-white text-sm font-bold transition-colors whitespace-nowrap min-h-[44px]"
                >
                  <span>Create Gmail Account</span>
                  <ArrowUpRight className="w-4 h-4" />
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
