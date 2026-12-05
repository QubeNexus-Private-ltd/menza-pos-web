'use client';

import React, { useEffect } from 'react';
import { useRouter, usePathname } from 'next/navigation';
import { useAuthStore } from '@shared/presentation/state/useAuthStore';
import { isOwnerUser, isSuperAdminUser } from '@shared/core/auth/rolePermissions';
import { isSalesPersonUser } from '@/lib/auth/permissions';
import { Loader2 } from 'lucide-react';
import { PinLockView } from './PinLockView';

export const AuthGuard: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const router = useRouter();
  const pathname = usePathname();
  const { isHydrating, isAuthenticated, isPinLocked, hasCompletedOnboarding, hasAcceptedTerms, hydrateSession, user, activeRestaurant } = useAuthStore();

  useEffect(() => {
    if (!isAuthenticated || isHydrating) {
      hydrateSession();
    }
  }, [isAuthenticated, isHydrating, hydrateSession]);

  useEffect(() => {
    if (isHydrating) return;

    // SuperAdmin exemption: SuperAdmins have root platform privileges and are exempt from onboarding carousels and owner T&C consent locks
    const isSuperAdmin = isSuperAdminUser(user, activeRestaurant);
    if (isSuperAdmin) {
      if (!isAuthenticated && pathname !== '/login') {
        router.replace('/login');
      }
      return;
    }

    // SalesPerson exemption & routing: Sales persons go to earnings dashboard, exempt from store onboarding & owner T&C
    const isSalesPerson = isSalesPersonUser(user?.roles);
    if (isSalesPerson) {
      if (!isAuthenticated && pathname !== '/login') {
        router.replace('/login');
        return;
      }
      if (pathname === '/dashboard' || pathname === '/') {
        router.replace('/sales/earnings');
        return;
      }
      return;
    }

    if (!hasCompletedOnboarding && pathname !== '/onboarding') {
      router.replace('/onboarding');
      return;
    }

    if (!isAuthenticated && pathname !== '/login' && pathname !== '/onboarding') {
      router.replace('/login');
      return;
    }

    // Unconsented owners cannot access any page other than /dashboard where the consent card is presented
    const isOwner = isOwnerUser(user, activeRestaurant);
    if (isAuthenticated && isOwner && !hasAcceptedTerms && pathname !== '/dashboard' && pathname !== '/login') {
      router.replace('/dashboard');
      return;
    }
  }, [isHydrating, isAuthenticated, hasCompletedOnboarding, hasAcceptedTerms, user, activeRestaurant, pathname, router]);

  if (isHydrating) {
    return (
      <div className="flex min-h-[100dvh] w-full items-center justify-center bg-[#FAF7F2] dark:bg-[#111418]">
        <div className="flex flex-col items-center gap-3">
          <Loader2 className="h-8 w-8 animate-spin text-[#DE8626]" />
          <p className="text-sm font-medium text-[#667085] dark:text-[#94A3B8]">Validating session...</p>
        </div>
      </div>
    );
  }

  if (!isAuthenticated && pathname !== '/login' && pathname !== '/onboarding') {
    return null;
  }

  if (isAuthenticated && isPinLocked && pathname !== '/login') {
    return (
      <PinLockView
        isOverlay={false}
        onSuccess={() => {
          if (typeof window !== 'undefined' && window.sessionStorage) {
            try {
              window.sessionStorage.setItem('menza_pos_unlocked', 'true');
            } catch {}
          }
          useAuthStore.setState({ isPinLocked: false });
        }}
        onForgotPin={(prefilledMobile) => {
          const query = prefilledMobile
            ? `/login?mode=forgot-pin&mobile=${prefilledMobile}`
            : '/login?mode=forgot-pin';
          router.push(query);
        }}
        onSwitchToOtp={() => {
          router.push('/login?mode=otp');
        }}
      />
    );
  }

  return <>{children}</>;
};
