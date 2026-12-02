'use client';

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  ShoppingBag,
  UtensilsCrossed,
  TrendingUp,
  ArrowRight,
  CheckCircle2,
  Sparkles,
} from 'lucide-react';
import { useAuthStore } from '@shared/presentation/state/useAuthStore';

const SLIDES = [
  {
    id: 1,
    badge: 'POS & KOT SYSTEM',
    title: 'Lightning-Fast POS & Instant Kitchen KOT',
    description:
      'Engineered for peak counter service, dine-in tables, and high-volume delivery. Punch orders in seconds with zero latency kitchen synchronization.',
    icon: ShoppingBag,
    gradient: 'from-amber-500/20 to-orange-500/20',
    iconColor: 'text-[#DE8626]',
  },
  {
    id: 2,
    badge: 'DIGITAL CATALOG & INVENTORY',
    title: 'Live Menu Catalog & Instant Item Toggles',
    description:
      'Update item pricing, toggle availability in real-time across counter and customer QR codes, and customize variants and modifier options effortlessly.',
    icon: UtensilsCrossed,
    gradient: 'from-emerald-500/20 to-teal-500/20',
    iconColor: 'text-emerald-500',
  },
  {
    id: 3,
    badge: 'MULTI-STORE ANALYTICS',
    title: 'Multi-Outlet Analytics & Staff Role Security',
    description:
      'Switch between locations, monitor live daily sales, track hourly heatmap spikes, and manage Cashier, Waiter, and Kitchen roles with enterprise precision.',
    icon: TrendingUp,
    gradient: 'from-blue-500/20 to-indigo-500/20',
    iconColor: 'text-blue-500',
  },
];

import { isSalesPersonUser } from '@/lib/auth/permissions';

export default function OnboardingPage() {
  const router = useRouter();
  const { setCompletedOnboarding, isAuthenticated, user } = useAuthStore();
  const [activeIndex, setActiveIndex] = useState(0);

  const currentSlide = SLIDES[activeIndex];
  const Icon = currentSlide.icon;

  const getPostOnboardRoute = () => {
    if (!isAuthenticated) return '/login';
    if (isSalesPersonUser(user?.roles)) return '/sales/earnings';
    return '/dashboard';
  };

  const handleNext = () => {
    if (activeIndex < SLIDES.length - 1) {
      setActiveIndex(activeIndex + 1);
    } else {
      setCompletedOnboarding(true);
      router.replace(getPostOnboardRoute());
    }
  };

  const handleSkip = () => {
    setCompletedOnboarding(true);
    router.replace(getPostOnboardRoute());
  };

  return (
    <div className="flex min-h-screen w-screen items-center justify-center bg-[#F8F7F4] dark:bg-[#0E1217] p-4">
      <div className="relative w-full max-w-lg rounded-3xl border border-[#E8E5DF] dark:border-[#26323E] bg-[#FFFFFF] dark:bg-[#161B22] p-8 sm:p-10 shadow-2xl shadow-[#172033]/5">
        {/* Header skip link */}
        <div className="flex items-center justify-between mb-8">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-[#FF7E0F] to-[#E86D00] text-white font-extrabold text-sm shadow-xs">
              M
            </div>
            <span className="font-bold text-sm text-[#172033] dark:text-[#F8FAFC]">Menza POS</span>
          </div>
          <button
            onClick={handleSkip}
            className="text-xs font-semibold text-[#64748B] hover:text-[#172033] dark:hover:text-[#F8FAFC] transition-colors"
          >
            Skip Intro
          </button>
        </div>

        {/* Feature Visual Hero Card */}
        <div
          className={`flex flex-col items-center justify-center rounded-3xl bg-gradient-to-br ${currentSlide.gradient} p-12 text-center transition-all duration-300 mb-8 border border-[#E8E5DF] dark:border-[#26323E]`}
        >
          <div className="flex h-20 w-20 items-center justify-center rounded-3xl bg-white dark:bg-[#11151B] shadow-lg shadow-black/5 mb-4">
            <Icon className={`h-10 w-10 ${currentSlide.iconColor}`} />
          </div>
          <span className="rounded-full bg-[#FFEBD6] dark:bg-[#11151B]/90 border border-[#E87916]/25 px-3 py-1 text-[10px] font-extrabold tracking-widest text-[#E87916] uppercase">
            {currentSlide.badge}
          </span>
        </div>

        {/* Slide Copy */}
        <div className="text-center mb-8">
          <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-[#172033] dark:text-[#F8FAFC] mb-3">
            {currentSlide.title}
          </h2>
          <p className="text-xs sm:text-sm leading-relaxed text-[#64748B] dark:text-[#94A3B8]">
            {currentSlide.description}
          </p>
        </div>

        {/* Pagination Dots */}
        <div className="flex justify-center items-center gap-2 mb-8">
          {SLIDES.map((slide, idx) => (
            <button
              key={slide.id}
              onClick={() => setActiveIndex(idx)}
              className={`h-2 rounded-full transition-all duration-300 ${
                activeIndex === idx ? 'w-8 bg-[#E87916]' : 'w-2 bg-[#E8E5DF] dark:bg-[#26323E]'
              }`}
            />
          ))}
        </div>

        {/* Action Button */}
        <button
          onClick={handleNext}
          className="flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-[#FF7E0F] to-[#E86D00] hover:from-[#F27408] hover:to-[#D66300] py-3.5 text-sm font-bold text-white shadow-md shadow-[#E87916]/25 transition-all"
        >
          <span>{activeIndex === SLIDES.length - 1 ? 'Get Started' : 'Next Step'}</span>
          <ArrowRight className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}
