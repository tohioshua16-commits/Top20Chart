import { useState, type FormEvent } from 'react';
import { X, Upload, Check } from 'lucide-react';
import { chartApi, resizeImageFileToDataUrl } from '../lib/api';
import { isSupabaseConfigured, supabase } from '../lib/supabase';
import type { UserProfile, WeeklyQuota } from '../types/chart';

interface AuthModalProps {
  open: boolean;
  initialMode?: 'register' | 'login';
  initialInviteCode?: string;
  onClose: () => void;
  onSuccess: (user: UserProfile, quota: WeeklyQuota) => void;
}

const AVATAR_PRESETS = [
  '/src/assets/images/cover_kundu_beats_1796041547220.jpg',
  '/src/assets/images/cover_highlands_soul_1796041547729.jpg',
  '/src/assets/images/cover_coral_acoustic_1796041549459.jpg',
  '/src/assets/images/cover_moresby_nights_1796041549682.jpg',
];

export function AuthModal({
  open,
  initialMode = 'register',
  initialInviteCode = '',
  onClose,
  onSuccess,
}: AuthModalProps) {
  const [mode, setMode] = useState<'register' | 'login'>(initialMode);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [username, setUsername] = useState('');
  const [avatarUrl, setAvatarUrl] = useState(AVATAR_PRESETS[0]);
  const [inviteCode, setInviteCode] = useState(initialInviteCode);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  if (!open) return null;

  async function handleAvatarUpload(files: FileList | null) {
    const file = files?.[0];
    if (!file) return;
    try {
      const resized = await resizeImageFileToDataUrl(file, 256);
      setAvatarUrl(resized);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to process profile picture.');
    }
  }

  async function handleGoogleOAuth() {
    if (!supabase) return;
    setError(null);
    const { error: oauthErr } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo: window.location.origin },
    });
    if (oauthErr) {
      setError(oauthErr.message);
    }
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);

    const normalizedEmail = email.trim().toLowerCase();
    if (!/^[a-z0-9._%+-]+@gmail\.com$/.test(normalizedEmail)) {
      setError('A valid @gmail.com address is required to create or access an account.');
      return;
    }

    setSubmitting(true);
    try {
      if (mode === 'register') {
        const res = await chartApi.register({
          email: normalizedEmail,
          password,
          username,
          avatarUrl,
          inviteCode: inviteCode.trim() || undefined,
        });
        onSuccess(res.user, res.quota);
      } else {
        const res = await chartApi.login({
          email: normalizedEmail,
          password,
        });
        onSuccess(res.user, res.quota);
      }
      onClose();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Authentication failed.';
      if (msg.startsWith('CONFIRM_EMAIL:')) {
        setNotice(msg.replace('CONFIRM_EMAIL:', '').trim());
        setMode('login');
      } else {
        setError(msg);
      }
    } finally {
      setSubmitting(false);
    }
  }

  const googleOAuthEnabled =
    isSupabaseConfigured && import.meta.env.VITE_ENABLE_GOOGLE_OAUTH === 'true';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-3 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="auth-modal-title"
    >
      <div className="w-full max-w-lg bg-white text-[#0B0D0C] border border-[#0B0D0C] overflow-hidden">
        <div className="flex items-center justify-between gap-3 px-4 py-3.5 sm:px-6 sm:py-4 bg-[#0B0D0C] text-white">
          <div className="min-w-0">
            <h2 id="auth-modal-title" className="font-display text-xl sm:text-2xl font-bold tracking-tight">
              {mode === 'register' ? 'Create Your Gmail Chart Account' : 'Sign In with Gmail'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close account modal"
            className="p-2 text-white/80 hover:text-white transition-colors min-h-[40px] min-w-[40px] flex items-center justify-center shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-4 sm:p-6 space-y-4 sm:space-y-5 max-h-[85vh] overflow-y-auto">
          <div className="flex border border-neutral-200 p-1 bg-neutral-100">
            <button
              type="button"
              onClick={() => {
                setMode('register');
                setError(null);
              }}
              className={`flex-1 py-2 px-3 sm:px-4 text-xs sm:text-sm font-semibold whitespace-nowrap transition-colors ${
                mode === 'register'
                  ? 'bg-[#0B0D0C] text-white'
                  : 'text-neutral-600 hover:text-[#0B0D0C]'
              }`}
            >
              Create Gmail Account
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('login');
                setError(null);
              }}
              className={`flex-1 py-2 px-3 sm:px-4 text-xs sm:text-sm font-semibold whitespace-nowrap transition-colors ${
                mode === 'login'
                  ? 'bg-[#0B0D0C] text-white'
                  : 'text-neutral-600 hover:text-[#0B0D0C]'
              }`}
            >
              Sign In
            </button>
          </div>

          {googleOAuthEnabled && (
            <button
              type="button"
              onClick={handleGoogleOAuth}
              className="w-full py-2.5 px-4 border border-[#0B0D0C] text-sm font-semibold text-[#0B0D0C] hover:bg-neutral-100 transition-colors"
            >
              Continue with Google OAuth
            </button>
          )}

          {notice && (
            <div className="p-3 bg-[#007A33]/10 border border-[#007A33] text-sm text-[#007A33] font-medium">
              {notice}
            </div>
          )}

          {error && (
            <div className="p-3 bg-[#CE1126]/10 border border-[#CE1126] text-sm text-[#CE1126] font-medium">
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label htmlFor="auth-gmail" className="block text-sm font-semibold text-[#0B0D0C] mb-1.5">
                Gmail Address
              </label>
              <input
                id="auth-gmail"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="yourname@gmail.com"
                className="w-full px-3.5 py-2.5 border border-neutral-300 text-sm focus:outline-none focus:border-[#0B0D0C]"
              />
              <p className="mt-1 text-xs text-neutral-500">
                Only @gmail.com accounts are eligible to vote and submit songs.
              </p>
            </div>

            {mode === 'register' && (
              <>
                <div>
                  <label
                    htmlFor="auth-username"
                    className="block text-sm font-semibold text-[#0B0D0C] mb-1.5"
                  >
                    Username
                  </label>
                  <input
                    id="auth-username"
                    type="text"
                    required
                    minLength={3}
                    maxLength={24}
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder="png_music_fan"
                    className="w-full px-3.5 py-2.5 border border-neutral-300 text-sm focus:outline-none focus:border-[#0B0D0C]"
                  />
                </div>

                <div>
                  <span className="block text-sm font-semibold text-[#0B0D0C] mb-2">
                    Profile Picture
                  </span>
                  <div className="flex items-start gap-3 sm:gap-4">
                    <img
                      src={avatarUrl}
                      alt="Selected profile picture"
                      referrerPolicy="no-referrer"
                      className="w-14 h-14 sm:w-16 sm:h-16 object-cover border border-neutral-300 bg-neutral-100 shrink-0"
                    />
                    <div className="flex-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        {AVATAR_PRESETS.map((preset) => (
                          <button
                            key={preset}
                            type="button"
                            onClick={() => setAvatarUrl(preset)}
                            className={`relative w-10 h-10 overflow-hidden border transition-all shrink-0 ${
                              avatarUrl === preset
                                ? 'border-[#007A33] ring-2 ring-[#007A33]'
                                : 'border-neutral-300 opacity-75 hover:opacity-100'
                            }`}
                            aria-label="Choose avatar preset"
                          >
                            <img
                              src={preset}
                              alt="Avatar option"
                              referrerPolicy="no-referrer"
                              className="w-full h-full object-cover"
                            />
                            {avatarUrl === preset && (
                              <span className="absolute inset-0 bg-black/30 flex items-center justify-center text-white">
                                <Check className="w-4 h-4" />
                              </span>
                            )}
                          </button>
                        ))}
                        <label className="inline-flex items-center gap-1.5 px-3 py-2 border border-neutral-300 text-xs font-semibold cursor-pointer hover:bg-neutral-50 whitespace-nowrap">
                          <Upload className="w-3.5 h-3.5" />
                          <span>Upload</span>
                          <input
                            type="file"
                            accept="image/*"
                            onChange={(e) => handleAvatarUpload(e.target.files)}
                            className="sr-only"
                          />
                        </label>
                      </div>
                    </div>
                  </div>
                </div>
              </>
            )}

            <div>
              <label
                htmlFor="auth-password"
                className="block text-sm font-semibold text-[#0B0D0C] mb-1.5"
              >
                Password
              </label>
              <input
                id="auth-password"
                type="password"
                required
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Minimum 6 characters"
                className="w-full px-3.5 py-2.5 border border-neutral-300 text-sm focus:outline-none focus:border-[#0B0D0C]"
              />
            </div>

            {mode === 'register' && (
              <div>
                <label
                  htmlFor="auth-invite"
                  className="block text-sm font-semibold text-[#0B0D0C] mb-1.5"
                >
                  Friend Invite Code (Optional)
                </label>
                <input
                  id="auth-invite"
                  type="text"
                  value={inviteCode}
                  onChange={(e) => setInviteCode(e.target.value.toUpperCase())}
                  placeholder="Enter code to reward your friend +250 pts"
                  className="w-full px-3.5 py-2.5 border border-neutral-300 text-sm font-mono-tabular focus:outline-none focus:border-[#0B0D0C]"
                />
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="w-full py-3 px-6 bg-[#CE1126] hover:bg-[#a80d1e] disabled:opacity-60 text-white text-sm font-bold tracking-wide transition-colors min-h-[44px]"
            >
              {submitting
                ? 'Please wait...'
                : mode === 'register'
                ? 'Create Account & Start Voting'
                : 'Sign In to Vote'}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
