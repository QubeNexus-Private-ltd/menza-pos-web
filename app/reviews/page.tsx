'use client';

import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  MessageSquare,
  RefreshCw,
  Search,
  Send,
  Star,
  UtensilsCrossed,
} from 'lucide-react';
import { AuthGuard } from '@/components/auth/AuthGuard';
import { AppShell } from '@/components/layout/AppShell';
import { useAuthStore } from '@shared/presentation/state/useAuthStore';
import {
  ItemRatingSummaryDTO,
  OrderReviewDTO,
  OrderReviewSummaryDTO,
  ReviewService,
} from '@/services/reviewService';

const QUICK_REPLIES = [
  'Thank you for your wonderful feedback! We look forward to serving you again.',
  'Sorry for the inconvenience! We have shared your feedback with our kitchen team and will do better next time.',
  'Thanks for letting us know! Please mention your order # on your next visit so we can make it up to you.',
];

function StarRow({ rating }: { rating: number }) {
  return (
    <div className="inline-flex items-center gap-0.5">
      {[1, 2, 3, 4, 5].map((n) => (
        <Star
          key={n}
          className={`w-4 h-4 ${
            n <= rating ? 'fill-amber-400 text-amber-400' : 'text-zinc-300 dark:text-zinc-600'
          }`}
        />
      ))}
    </div>
  );
}

const EMPTY_SUMMARY: OrderReviewSummaryDTO = {
  averageRating: 0,
  totalReviews: 0,
  repliedCount: 0,
  responseRatePercent: 0,
  lowRatingCount: 0,
  fiveStarCount: 0,
  fourStarCount: 0,
  threeStarCount: 0,
  twoStarCount: 0,
  oneStarCount: 0,
};

export default function ReviewsPage() {
  const { activeRestaurant, restaurants } = useAuthStore();
  const restaurantId =
    activeRestaurant?.restaurantId || (restaurants.length > 0 ? restaurants[0].restaurantId : 0);

  const [tab, setTab] = useState<'reviews' | 'items'>('reviews');
  const [summary, setSummary] = useState<OrderReviewSummaryDTO>(EMPTY_SUMMARY);
  const [reviews, setReviews] = useState<OrderReviewDTO[]>([]);
  const [itemRatings, setItemRatings] = useState<ItemRatingSummaryDTO[]>([]);
  const [loading, setLoading] = useState(false);

  const [ratingFilter, setRatingFilter] = useState<'all' | 'low' | 'mid' | 'high'>('all');
  const [channelFilter, setChannelFilter] = useState<'all' | '1' | '2' | '3'>('all');
  const [unrepliedOnly, setUnrepliedOnly] = useState(false);
  const [search, setSearch] = useState('');

  const [replyingId, setReplyingId] = useState<number | null>(null);
  const [replyDraft, setReplyDraft] = useState('');
  const [savingReply, setSavingReply] = useState(false);

  const loadData = useCallback(async () => {
    if (!restaurantId) return;
    setLoading(true);
    try {
      const ratingParams =
        ratingFilter === 'low'
          ? { maxRating: 2 }
          : ratingFilter === 'mid'
          ? { minRating: 3, maxRating: 3 }
          : ratingFilter === 'high'
          ? { minRating: 4 }
          : {};

      const [reviewsRes, itemsRes] = await Promise.all([
        ReviewService.getRestaurantReviews(restaurantId, {
          ...ratingParams,
          orderTypeId: channelFilter !== 'all' ? Number(channelFilter) : undefined,
          unrepliedOnly,
          search: search.trim() || undefined,
          page: 1,
          pageSize: 50,
        }),
        ReviewService.getItemRatings(restaurantId),
      ]);

      setSummary(reviewsRes?.summary || EMPTY_SUMMARY);
      setReviews(Array.isArray(reviewsRes?.items) ? reviewsRes.items : []);
      setItemRatings(itemsRes);
    } catch {
      // keep existing state cleanly
    } finally {
      setLoading(false);
    }
  }, [restaurantId, ratingFilter, channelFilter, unrepliedOnly, search]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleSaveReply = async (reviewId: number) => {
    if (!restaurantId || !replyDraft.trim()) return;
    setSavingReply(true);
    try {
      const updated = await ReviewService.replyToReview(reviewId, restaurantId, replyDraft.trim());
      setReviews((prev) => prev.map((r) => (r.id === reviewId ? updated : r)));
      setReplyingId(null);
      setReplyDraft('');
      void loadData();
    } finally {
      setSavingReply(false);
    }
  };

  return (
    <AuthGuard>
      <AppShell>
        <div className="p-4 sm:p-6 max-w-6xl mx-auto space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-black text-[#172033] dark:text-white">
            Ratings &amp; Customer Feedback
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Track order reviews, dish ratings, and reply directly to customers.
          </p>
        </div>

        <button
          type="button"
          onClick={() => void loadData()}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-bold hover:bg-slate-50 cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>Refresh</span>
        </button>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 space-y-1">
          <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
            Average Rating
          </span>
          <div className="flex items-baseline gap-2">
            <span className="text-2xl font-black text-[#172033] dark:text-white">
              {summary.totalReviews > 0 ? summary.averageRating.toFixed(2) : '—'}
            </span>
            {summary.totalReviews > 0 && <Star className="w-5 h-5 fill-amber-400 text-amber-400" />}
          </div>
        </div>

        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 space-y-1">
          <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
            Total Reviews
          </span>
          <div className="text-2xl font-black text-[#172033] dark:text-white">
            {summary.totalReviews}
          </div>
        </div>

        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-red-200 dark:border-red-900/50 p-4 space-y-1">
          <span className="text-[11px] font-bold uppercase tracking-wider text-red-600 flex items-center gap-1">
            <AlertTriangle className="w-3.5 h-3.5" />
            Low Ratings (1–2★)
          </span>
          <div className="text-2xl font-black text-red-600">{summary.lowRatingCount}</div>
        </div>

        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 space-y-1">
          <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
            Response Rate
          </span>
          <div className="text-2xl font-black text-emerald-600">
            {summary.responseRatePercent.toFixed(0)}%
          </div>
        </div>
      </div>

      {/* Tabs */}
      <div className="inline-flex rounded-xl bg-slate-100 dark:bg-slate-800 p-1 gap-1">
        <button
          type="button"
          onClick={() => setTab('reviews')}
          className={`px-4 py-2 rounded-lg text-xs font-extrabold cursor-pointer transition ${
            tab === 'reviews'
              ? 'bg-white dark:bg-slate-900 text-[#063D30] dark:text-emerald-400 shadow-xs'
              : 'text-slate-600 dark:text-slate-300'
          }`}
        >
          Customer Reviews ({reviews.length})
        </button>
        <button
          type="button"
          onClick={() => setTab('items')}
          className={`px-4 py-2 rounded-lg text-xs font-extrabold cursor-pointer transition ${
            tab === 'items'
              ? 'bg-white dark:bg-slate-900 text-[#063D30] dark:text-emerald-400 shadow-xs'
              : 'text-slate-600 dark:text-slate-300'
          }`}
        >
          Dish Ratings ({itemRatings.length})
        </button>
      </div>

      {tab === 'reviews' ? (
        <div className="space-y-4">
          {/* Filters */}
          <div className="flex flex-wrap items-center gap-2.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-3">
            <div className="relative flex-1 min-w-[200px]">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search order #, dish, comment..."
                className="w-full pl-9 pr-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-transparent focus:outline-none focus:border-[#063D30]"
              />
            </div>

            <select
              value={ratingFilter}
              onChange={(e) => setRatingFilter(e.target.value as any)}
              className="px-3 py-2 text-xs font-bold rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
            >
              <option value="all">All Ratings</option>
              <option value="low">1–2 Stars (Urgent)</option>
              <option value="mid">3 Stars</option>
              <option value="high">4–5 Stars</option>
            </select>

            <select
              value={channelFilter}
              onChange={(e) => setChannelFilter(e.target.value as any)}
              className="px-3 py-2 text-xs font-bold rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
            >
              <option value="all">All Channels</option>
              <option value="1">Dine-In</option>
              <option value="2">Self Pickup</option>
              <option value="3">Delivery</option>
            </select>

            <label className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-600 dark:text-slate-300 px-2 cursor-pointer">
              <input
                type="checkbox"
                checked={unrepliedOnly}
                onChange={(e) => setUnrepliedOnly(e.target.checked)}
              />
              Unreplied only
            </label>
          </div>

          {reviews.length === 0 ? (
            <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-10 text-center space-y-2">
              <Star className="w-8 h-8 text-slate-300 mx-auto" />
              <p className="text-sm font-bold text-slate-700 dark:text-slate-300">
                No reviews match your filters yet
              </p>
              <p className="text-xs text-slate-500">
                Completed orders rated by customers will appear here automatically.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {reviews.map((rev) => (
                <article
                  key={rev.id}
                  className={`rounded-2xl bg-white dark:bg-slate-900 border p-4 space-y-3 ${
                    rev.overallRating <= 2
                      ? 'border-red-200 dark:border-red-900/60'
                      : 'border-slate-200 dark:border-slate-800'
                  }`}
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <StarRow rating={rev.overallRating} />
                        <span className="text-xs font-black text-[#172033] dark:text-white">
                          Order #{rev.orderId}
                        </span>
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                          {rev.orderTypeLabel}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-500">
                        {rev.customerName || 'Verified Guest'}
                        {rev.maskedMobile ? ` · ${rev.maskedMobile}` : ''} ·{' '}
                        {new Date(rev.createdDateUtc).toLocaleString('en-IN')}
                      </p>
                    </div>

                    {!rev.ownerReply && replyingId !== rev.id && (
                      <button
                        type="button"
                        onClick={() => {
                          setReplyingId(rev.id);
                          setReplyDraft('');
                        }}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#063D30] text-white text-xs font-bold hover:opacity-90 cursor-pointer"
                      >
                        <MessageSquare className="w-3.5 h-3.5" />
                        Reply
                      </button>
                    )}
                  </div>

                  {rev.tags.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {rev.tags.map((t) => (
                        <span
                          key={t}
                          className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-amber-50 text-amber-800 border border-amber-200"
                        >
                          {t}
                        </span>
                      ))}
                    </div>
                  )}

                  {rev.comment && (
                    <p className="text-xs text-slate-700 dark:text-slate-200 leading-relaxed">
                      {rev.comment}
                    </p>
                  )}

                  {rev.itemRatings.length > 0 && (
                    <div className="flex flex-wrap gap-2 pt-1">
                      {rev.itemRatings.map((ir) => (
                        <span
                          key={ir.itemId}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-[11px] font-semibold"
                        >
                          <UtensilsCrossed className="w-3 h-3 text-slate-400" />
                          <span>{ir.itemName || `Item #${ir.itemId}`}</span>
                          <span className="font-black text-amber-600">{ir.rating}★</span>
                          {ir.comment && <span className="text-slate-500 italic">— &ldquo;{ir.comment}&rdquo;</span>}
                        </span>
                      ))}
                    </div>
                  )}

                  {rev.ownerReply && replyingId !== rev.id && (
                    <div className="rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900 p-3 text-xs space-y-1">
                      <div className="flex items-center justify-between">
                        <span className="font-extrabold text-emerald-800 dark:text-emerald-300">
                          Your Reply
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            setReplyingId(rev.id);
                            setReplyDraft(rev.ownerReply || '');
                          }}
                          className="text-[11px] font-bold text-emerald-700 hover:underline cursor-pointer"
                        >
                          Edit
                        </button>
                      </div>
                      <p className="text-emerald-900 dark:text-emerald-100">{rev.ownerReply}</p>
                    </div>
                  )}

                  {replyingId === rev.id && (
                    <div className="rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 p-3 space-y-2">
                      <div className="flex flex-wrap gap-1.5">
                        {QUICK_REPLIES.map((tpl, i) => (
                          <button
                            key={i}
                            type="button"
                            onClick={() => setReplyDraft(tpl)}
                            className="text-[10px] font-bold px-2.5 py-1 rounded-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:border-[#063D30] cursor-pointer"
                          >
                            Quick Reply #{i + 1}
                          </button>
                        ))}
                      </div>
                      <textarea
                        value={replyDraft}
                        onChange={(e) => setReplyDraft(e.target.value)}
                        rows={2}
                        maxLength={1000}
                        placeholder="Write a helpful response visible to the customer..."
                        className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 focus:outline-none focus:border-[#063D30]"
                      />
                      <div className="flex justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setReplyingId(null);
                            setReplyDraft('');
                          }}
                          className="px-3 py-1.5 text-xs font-bold rounded-lg border border-slate-200 dark:border-slate-700 cursor-pointer"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          disabled={savingReply || !replyDraft.trim()}
                          onClick={() => void handleSaveReply(rev.id)}
                          className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-bold rounded-lg bg-[#063D30] text-white disabled:opacity-50 cursor-pointer"
                        >
                          <Send className="w-3 h-3" />
                          {savingReply ? 'Saving...' : 'Send Reply'}
                        </button>
                      </div>
                    </div>
                  )}
                </article>
              ))}
            </div>
          )}
        </div>
      ) : (
        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-x-auto">
          {itemRatings.length === 0 ? (
            <div className="p-10 text-center text-xs text-slate-500">
              No dish-level ratings collected yet.
            </div>
          ) : (
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="bg-slate-50 dark:bg-slate-800 border-b border-slate-200 dark:border-slate-700 text-slate-500 uppercase text-[10px] tracking-wider">
                  <th className="py-3 px-4">Dish</th>
                  <th className="py-3 px-4">Avg Rating</th>
                  <th className="py-3 px-4">Ratings</th>
                  <th className="py-3 px-4">Latest Feedback</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {itemRatings.map((it) => (
                  <tr key={it.itemId}>
                    <td className="py-3 px-4 font-bold text-[#172033] dark:text-white">
                      {it.itemName}
                    </td>
                    <td className="py-3 px-4">
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full font-black ${
                          it.averageRating < 3
                            ? 'bg-red-50 text-red-700'
                            : it.averageRating < 4
                            ? 'bg-amber-50 text-amber-800'
                            : 'bg-emerald-50 text-emerald-700'
                        }`}
                      >
                        <Star className="w-3 h-3 fill-current" />
                        {it.averageRating.toFixed(2)}
                      </span>
                    </td>
                    <td className="py-3 px-4 font-semibold text-slate-600 dark:text-slate-300">
                      {it.ratingCount}
                    </td>
                    <td className="py-3 px-4 text-slate-500 max-w-sm truncate">
                      {it.latestComment || '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}
        </div>
      </AppShell>
    </AuthGuard>
  );
}
