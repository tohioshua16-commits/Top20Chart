import { useState, useEffect, type FormEvent } from 'react';
import { Upload, LogOut, Check } from 'lucide-react';
import { chartApi, resizeImageFileToDataUrl } from '../lib/api';
import type { UserProfile, WeeklyQuota } from '../types/chart';

interface ProfileSectionProps {
  user: UserProfile | null;
  quota: WeeklyQuota | null;
  onRequireAuth: () => void;
  onUpdated: (user: UserProfile, quota: WeeklyQuota) => void;
  onLogout: () => void;
}

export function ProfileSection({
  user,
  quota,
  onRequireAuth,
  onUpdated,
  onLogout,
}: ProfileSectionProps) {
  const [username, setUsername] = useState(user?.username || '');
  const [avatarUrl, setAvatarUrl] = useState(user?.avatarUrl || '');
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setUsername(user?.username || '');
    setAvatarUrl(user?.avatarUrl || '');
  }, [user]);

  async function handleAvatarUpload(files: FileList | null) {
    const file = files?.[0];
    if (!file) return;
    try {
      const resized = await resizeImageFileToDataUrl(file, 256);
      setAvatarUrl(resized);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to process image.');
    }
  }

  async function handleSave(e: FormEvent) {
    e.preventDefault();
    if (!user) return;
    setSaving(true);
    setError(null);
    setMessage(null);
    try {
      const res = await chartApi.updateProfile({ username, avatarUrl });
      onUpdated(res.user, res.quota);
      setMessage('Profile updated.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save profile.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <section id="profile" className="py-16 border-t border-neutral-200 bg-neutral-50">
      <div className="max-w-[1200px] mx-auto px-6">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-8">
          <div>
            <p className="text-xs font-semibold uppercase tracking-widest text-[#CE1126]">
              Member Profile
            </p>
            <h2 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-[#0B0D0C]">
              Your Chart Account & Weekly Allowance
            </h2>
          </div>
          {user && (
            <button
              type="button"
              onClick={onLogout}
              className="inline-flex items-center gap-2 px-4 py-2 border border-neutral-300 bg-white text-sm font-semibold text-[#0B0D0C] hover:border-[#0B0D0C] transition-colors whitespace-nowrap shrink-0 self-start sm:self-auto min-h-[40px]"
            >
              <LogOut className="w-4 h-4" />
              <span>Sign Out</span>
            </button>
          )}
        </div>

        {!user ? (
          <div className="p-8 bg-white border border-neutral-200 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-6">
            <div className="space-y-1.5 max-w-xl">
              <h3 className="font-display text-2xl font-bold text-[#0B0D0C]">
                Sign in with Gmail to Customize Your Profile
              </h3>
              <p className="text-sm text-neutral-600">
                Set your public username, upload a profile picture, track weekly votes and song
                submissions, and manage your referral points.
              </p>
            </div>
            <button
              type="button"
              onClick={onRequireAuth}
              className="px-5 py-3 bg-[#0B0D0C] hover:bg-neutral-800 text-white text-sm font-bold transition-colors whitespace-nowrap shrink-0 min-h-[44px]"
            >
              Sign In / Create Account
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
            <form
              onSubmit={handleSave}
              className="lg:col-span-7 bg-white border border-neutral-200 p-6 sm:p-8 space-y-5"
            >
              <div className="flex items-center gap-5">
                <div className="w-20 h-20 border border-neutral-300 bg-[#0B0D0C] overflow-hidden shrink-0 flex items-center justify-center text-white font-display text-2xl font-bold">
                  {avatarUrl ? (
                    <img
                      src={avatarUrl}
                      alt={`${user.username} profile picture`}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    user.username.slice(0, 2).toUpperCase()
                  )}
                </div>
                <div className="space-y-2">
                  <p className="text-sm font-bold text-[#0B0D0C]">@{user.username}</p>
                  <p className="text-xs text-neutral-500">{user.email}</p>
                  <label className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-neutral-300 text-xs font-semibold cursor-pointer hover:bg-neutral-50">
                    <Upload className="w-3.5 h-3.5" />
                    <span>Change Profile Picture</span>
                    <input
                      type="file"
                      accept="image/*"
                      onChange={(e) => handleAvatarUpload(e.target.files)}
                      className="sr-only"
                    />
                  </label>
                </div>
              </div>

              {error && (
                <div className="p-3 bg-[#CE1126]/10 border border-[#CE1126] text-sm text-[#CE1126]">
                  {error}
                </div>
              )}
              {message && (
                <div className="p-3 bg-[#007A33]/10 border border-[#007A33] text-sm text-[#007A33] flex items-center gap-2">
                  <Check className="w-4 h-4" />
                  <span>{message}</span>
                </div>
              )}

              <div>
                <label htmlFor="profile-username" className="block text-sm font-semibold mb-1.5">
                  Username
                </label>
                <input
                  id="profile-username"
                  type="text"
                  required
                  minLength={3}
                  maxLength={24}
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  className="w-full px-3.5 py-2.5 border border-neutral-300 text-sm focus:outline-none focus:border-[#0B0D0C]"
                />
              </div>

              <button
                type="submit"
                disabled={saving}
                className="px-6 py-2.5 bg-[#007A33] hover:bg-[#006228] disabled:opacity-60 text-white text-sm font-bold transition-colors min-h-[40px]"
              >
                {saving ? 'Saving...' : 'Save Profile'}
              </button>
            </form>

            <div className="lg:col-span-5 bg-white border border-neutral-200 p-6 sm:p-8 space-y-6">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-neutral-500">
                  Weekly Activity · {quota?.weekKey}
                </p>
                <h3 className="mt-1 font-display text-2xl font-bold text-[#0B0D0C]">
                  {user.isAdmin
                    ? 'Admin Account · Unlimited Songs'
                    : user.isProTier
                    ? '1,000+ Points Pro Tier'
                    : 'Standard Fan Tier'}
                </h3>
              </div>

              <div className="space-y-4">
                <div>
                  <div className="flex justify-between text-sm mb-1.5">
                    <span className="font-medium text-neutral-700">Weekly Votes Used</span>
                    <span className="font-mono-tabular font-semibold text-[#0B0D0C]">
                      {quota?.votesUsed ?? 0} / {quota?.votesLimit ?? 2}
                    </span>
                  </div>
                  <div className="w-full h-2 bg-neutral-200">
                    <div
                      className="h-full bg-[#CE1126] transition-all duration-300"
                      style={{
                        width: `${Math.min(
                          100,
                          Math.round(((quota?.votesUsed ?? 0) / (quota?.votesLimit ?? 2)) * 100)
                        )}%`,
                      }}
                    />
                  </div>
                </div>

                <div>
                  <div className="flex justify-between text-sm mb-1.5">
                    <span className="font-medium text-neutral-700">Weekly Song Submissions</span>
                    <span className="font-mono-tabular font-semibold text-[#0B0D0C]">
                      {user.isAdmin
                        ? `${quota?.submissionsUsed ?? 0} / Unlimited`
                        : `${quota?.submissionsUsed ?? 0} / ${quota?.submissionsLimit ?? 1}`}
                    </span>
                  </div>
                  <div className="w-full h-2 bg-neutral-200">
                    <div
                      className="h-full bg-[#007A33] transition-all duration-300"
                      style={{
                        width: user.isAdmin
                          ? '100%'
                          : `${Math.min(
                              100,
                              Math.round(
                                ((quota?.submissionsUsed ?? 0) / (quota?.submissionsLimit ?? 1)) *
                                  100
                              )
                            )}%`,
                      }}
                    />
                  </div>
                </div>
              </div>

              {quota && quota.submittedSongsThisWeek.length > 0 && (
                <div className="pt-4 border-t border-neutral-200">
                  <p className="text-xs font-semibold uppercase tracking-wider text-neutral-500 mb-2">
                    Submitted This Week
                  </p>
                  <ul className="space-y-1.5 text-sm">
                    {quota.submittedSongsThisWeek.map((s) => (
                      <li key={s.id} className="text-[#0B0D0C]">
                        <span className="font-semibold">{s.title}</span> — {s.artist}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
