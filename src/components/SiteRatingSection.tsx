import { useState, useEffect, type FormEvent } from 'react';
import { Star, Check } from 'lucide-react';
import { chartApi } from '../lib/api';
import type { SiteRatingsSummary, UserProfile } from '../types/chart';

interface SiteRatingSectionProps {
  user: UserProfile | null;
  summary: SiteRatingsSummary | null;
  onRequireAuth: () => void;
  onRated: (nextSummary: SiteRatingsSummary) => void;
}

export function SiteRatingSection({
  user,
  summary,
  onRequireAuth,
  onRated,
}: SiteRatingSectionProps) {
  const [selectedStars, setSelectedStars] = useState<number>(summary?.userRating?.rating || 5);
  const [hoverStars, setHoverStars] = useState<number>(0);
  const [comment, setComment] = useState<string>(summary?.userRating?.comment || '');
  const [submitting, setSubmitting] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (summary?.userRating) {
      setSelectedStars(summary.userRating.rating);
      setComment(summary.userRating.comment);
    }
  }, [summary?.userRating]);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!user) {
      onRequireAuth();
      return;
    }
    setError(null);
    setMessage(null);
    setSubmitting(true);
    try {
      const next = await chartApi.submitSiteRating({
        rating: selectedStars,
        comment: comment.trim(),
      });
      onRated(next);
      setMessage('Thank you! Your website rating has been saved.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save rating.');
    } finally {
      setSubmitting(false);
    }
  }

  const avgDisplay = summary ? summary.averageRating.toFixed(1) : '0.0';
  const totalRatings = summary?.totalRatings ?? 0;
  const activeStars = hoverStars || selectedStars;

  return (
    <section id="rate-site" className="py-16 border-t border-neutral-200 bg-white">
      <div className="max-w-[1200px] mx-auto px-6 grid grid-cols-1 lg:grid-cols-12 gap-10 items-start">
        <div className="lg:col-span-5 space-y-4">
          <p className="text-xs font-semibold uppercase tracking-widest text-[#007A33]">
            Community Feedback
          </p>
          <h2 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-[#0B0D0C]">
            Rate PNG TOP 20 MUSIC CHART
          </h2>
          <p className="text-sm text-neutral-600 leading-relaxed">
            Share how your experience has been voting, discovering artists, and tracking the chart.
            Your rating helps BITACATS INC. improve the platform for fans and musicians.
          </p>

          <div className="pt-2 flex items-baseline gap-4">
            <span className="font-display text-5xl font-extrabold text-[#0B0D0C] font-mono-tabular">
              {avgDisplay}
            </span>
            <div>
              <div className="flex items-center gap-1" aria-label={`Average rating ${avgDisplay} out of 5`}>
                {[1, 2, 3, 4, 5].map((star) => (
                  <Star
                    key={star}
                    className={`w-4 h-4 ${
                      star <= Math.round(summary?.averageRating ?? 0)
                        ? 'fill-[#CE1126] text-[#CE1126]'
                        : 'text-neutral-300'
                    }`}
                  />
                ))}
              </div>
              <p className="mt-1 text-xs text-neutral-500 font-mono-tabular">
                {totalRatings} {totalRatings === 1 ? 'fan rating' : 'fan ratings'}
              </p>
            </div>
          </div>

          {summary && summary.recentRatings.length > 0 && (
            <div className="pt-4 border-t border-neutral-200 space-y-3">
              <p className="text-xs font-semibold uppercase tracking-wider text-neutral-500">
                Recent Fan Reviews
              </p>
              <div className="space-y-3">
                {summary.recentRatings.slice(0, 3).map((item) => (
                  <div key={item.id} className="p-3 bg-neutral-50 border border-neutral-200 space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-[#0B0D0C]">@{item.username}</span>
                      <span className="font-mono-tabular text-xs font-semibold text-[#CE1126]">
                        {item.rating}/5 ★
                      </span>
                    </div>
                    {item.comment && (
                      <p className="text-xs text-neutral-600 leading-relaxed">{item.comment}</p>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        <form
          onSubmit={handleSubmit}
          className="lg:col-span-7 bg-neutral-50 border border-neutral-200 p-6 sm:p-8 space-y-5"
        >
          <div>
            <span className="block text-sm font-semibold text-[#0B0D0C] mb-2">
              Your Star Rating
            </span>
            <div className="flex items-center gap-2">
              {[1, 2, 3, 4, 5].map((star) => (
                <button
                  key={star}
                  type="button"
                  onMouseEnter={() => setHoverStars(star)}
                  onMouseLeave={() => setHoverStars(0)}
                  onClick={() => setSelectedStars(star)}
                  aria-label={`Rate ${star} ${star === 1 ? 'star' : 'stars'}`}
                  className="p-2 border border-neutral-300 bg-white hover:border-[#0B0D0C] transition-colors min-h-[44px] min-w-[44px] flex items-center justify-center"
                >
                  <Star
                    className={`w-5 h-5 ${
                      star <= activeStars
                        ? 'fill-[#CE1126] text-[#CE1126]'
                        : 'text-neutral-300'
                    }`}
                  />
                </button>
              ))}
              <span className="ml-2 font-mono-tabular text-sm font-bold text-[#0B0D0C]">
                {selectedStars} / 5
              </span>
            </div>
          </div>

          <div>
            <label htmlFor="site-rating-comment" className="block text-sm font-semibold text-[#0B0D0C] mb-1.5">
              Review or Suggestion (Optional)
            </label>
            <textarea
              id="site-rating-comment"
              rows={3}
              maxLength={240}
              value={comment}
              onChange={(e) => setComment(e.target.value)}
              placeholder="Tell us what you think of the chart..."
              className="w-full px-3.5 py-2.5 bg-white border border-neutral-300 text-sm focus:outline-none focus:border-[#0B0D0C]"
            />
          </div>

          {error && (
            <div className="p-3 bg-[#CE1126]/10 border border-[#CE1126] text-sm text-[#CE1126]">
              {error}
            </div>
          )}
          {message && (
            <div className="p-3 bg-[#007A33]/10 border border-[#007A33] text-sm text-[#007A33] flex items-center gap-2">
              <Check className="w-4 h-4 shrink-0" />
              <span>{message}</span>
            </div>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="px-6 py-3 bg-[#0B0D0C] hover:bg-[#007A33] disabled:opacity-60 text-white text-sm font-bold tracking-wide transition-colors min-h-[44px]"
          >
            {!user
              ? 'Sign In with Gmail to Rate'
              : submitting
              ? 'Saving Rating...'
              : summary?.userRating
              ? 'Update My Rating'
              : 'Submit Website Rating'}
          </button>
        </form>
      </div>
    </section>
  );
}
