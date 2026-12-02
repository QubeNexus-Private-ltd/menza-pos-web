'use client';

import React from 'react';

interface MenzaLogoProps {
  variant?: 'full' | 'emblem' | 'badge';
  theme?: 'dark' | 'light';
  className?: string;
  showTagline?: boolean;
}

/**
 * Crisp scalable Menza Cloche + QR Brand Logo.
 * Matches the signature Menza identity (rising steam wisps, cloche dome with
 * integrated QR mark + center orange ring, beveled serving tray, italic geometric
 * wordmark, curved swoosh, and "ORDER • DINE • DELIGHT" subtitle).
 */
export const MenzaLogo: React.FC<MenzaLogoProps> = ({
  variant = 'full',
  theme = 'dark',
  className = '',
  showTagline = true,
}) => {
  const qrFill = theme === 'dark' ? '#FFFFFF' : '#172033';
  const wordmarkColor = theme === 'dark' ? 'text-white' : 'text-[#172033] dark:text-white';
  const taglineColor = theme === 'dark' ? 'text-[#F59E0B]' : 'text-[#E87916]';

  if (variant === 'badge') {
    return (
      <div
        className={`flex items-center justify-center rounded-xl bg-gradient-to-br from-[#FF7E0F] to-[#E86D00] text-white shadow-md shadow-black/20 ${className}`}
      >
        <svg viewBox="0 0 36 36" className="h-[68%] w-[68%]" fill="none" aria-hidden="true">
          {/* Steam wisps */}
          <path d="M18 3.5 C16.5 5.5 19.5 7 18 9" stroke="#FFF7ED" strokeWidth="1.7" strokeLinecap="round" />
          <path d="M14.5 5.2 C13.5 6.8 15.5 7.8 14.5 9.2" stroke="#FDE68A" strokeWidth="1.3" strokeLinecap="round" />
          <path d="M21.5 5.2 C20.5 6.8 22.5 7.8 21.5 9.2" stroke="#FDE68A" strokeWidth="1.3" strokeLinecap="round" />
          {/* Handle ring */}
          <circle cx="18" cy="11.5" r="2" stroke="#FFFFFF" strokeWidth="1.8" />
          {/* Cloche Dome */}
          <path
            d="M7 24.5 C7 17.5 11.8 13.5 18 13.5 C24.2 13.5 29 17.5 29 24.5"
            stroke="#FFFFFF"
            strokeWidth="2.2"
            strokeLinecap="round"
          />
          {/* Minimal QR center hint */}
          <rect x="13.5" y="17.2" width="3.2" height="3.2" rx="0.6" stroke="#FFFFFF" strokeWidth="1.3" />
          <rect x="19.3" y="17.2" width="3.2" height="3.2" rx="0.6" stroke="#FFFFFF" strokeWidth="1.3" />
          <rect x="13.5" y="21.5" width="3" height="2" rx="0.4" fill="#FFFFFF" />
          <circle cx="20.9" cy="22.4" r="1.2" fill="#FDE68A" />
          {/* Curved serving tray */}
          <path
            d="M5 26.2 Q18 27.6 31 26.2 L29.4 28.4 Q18 29.6 6.6 28.4 Z"
            fill="#FFFFFF"
          />
        </svg>
      </div>
    );
  }

  return (
    <div className={`inline-flex flex-col items-center select-none ${className}`}>
      {/* Cloche + QR SVG Emblem */}
      <svg
        viewBox="0 0 180 104"
        className={variant === 'emblem' ? 'h-16 w-auto' : 'h-[82px] sm:h-[92px] w-auto drop-shadow-md'}
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-label="Menza Cloche Emblem"
      >
        <defs>
          <linearGradient id="menzaClocheGrad" x1="20" y1="6" x2="160" y2="96" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#FFA938" />
            <stop offset="50%" stopColor="#FF7E0F" />
            <stop offset="100%" stopColor="#E06500" />
          </linearGradient>
        </defs>

        {/* Three Organic Rising Steam Wisps */}
        <path
          d="M90 2 C85 9 94 14 89 22"
          stroke="url(#menzaClocheGrad)"
          strokeWidth="3.1"
          strokeLinecap="round"
        />
        <path
          d="M78 8 C74 13.5 81 17.5 77 23.5"
          stroke="url(#menzaClocheGrad)"
          strokeWidth="2.4"
          strokeLinecap="round"
          opacity="0.9"
        />
        <path
          d="M101.5 9.5 C98 14.5 104 18 100.5 23.5"
          stroke="url(#menzaClocheGrad)"
          strokeWidth="2.2"
          strokeLinecap="round"
          opacity="0.85"
        />

        {/* Handle Ring */}
        <circle cx="90" cy="31" r="5.5" stroke="url(#menzaClocheGrad)" strokeWidth="3.8" />

        {/* Graceful Dome Arc */}
        <path
          d="M34 83 C34 50.5 58 35.5 90 35.5 C122 35.5 146 50.5 146 83"
          stroke="url(#menzaClocheGrad)"
          strokeWidth="4.4"
          strokeLinecap="round"
        />

        {/* Integrated Crisp Vector QR Code centered under dome */}
        <g transform="translate(72, 46)">
          {/* Top-Left Finder */}
          <rect x="0" y="0" width="11" height="11" rx="1.6" stroke={qrFill} strokeWidth="2.2" />
          <rect x="3.5" y="3.5" width="4" height="4" rx="0.6" fill={qrFill} />

          {/* Top-Right Finder */}
          <rect x="25" y="0" width="11" height="11" rx="1.6" stroke={qrFill} strokeWidth="2.2" />
          <rect x="28.5" y="3.5" width="4" height="4" rx="0.6" fill={qrFill} />

          {/* Bottom-Left Finder */}
          <rect x="0" y="21" width="11" height="11" rx="1.6" stroke={qrFill} strokeWidth="2.2" />
          <rect x="3.5" y="24.5" width="4" height="4" rx="0.6" fill={qrFill} />

          {/* Data Matrix Modules */}
          <rect x="14.5" y="1" width="3" height="3" rx="0.5" fill={qrFill} />
          <rect x="19" y="1" width="3" height="3" rx="0.5" fill={qrFill} />
          <rect x="14.5" y="6" width="3" height="3" rx="0.5" fill={qrFill} />
          <rect x="19.5" y="7" width="2.5" height="2.5" rx="0.5" fill={qrFill} />

          <rect x="1" y="14.5" width="3" height="3" rx="0.5" fill={qrFill} />
          <rect x="6" y="14.5" width="3.5" height="3" rx="0.5" fill={qrFill} />
          <rect x="11.5" y="14.5" width="2.5" height="2.5" rx="0.5" fill={qrFill} />
          <rect x="25" y="14.5" width="3.5" height="3" rx="0.5" fill={qrFill} />
          <rect x="31" y="14.5" width="4" height="3" rx="0.5" fill={qrFill} />

          {/* Signature Center Orange Focal Ring */}
          <circle cx="18" cy="17.5" r="3.4" stroke="#FF7E0F" strokeWidth="2.2" />
          <circle cx="18" cy="17.5" r="1.1" fill={qrFill} />

          {/* Bottom-Right Modules */}
          <rect x="14.5" y="24" width="3" height="3" rx="0.5" fill={qrFill} />
          <rect x="19.5" y="24" width="3.5" height="3" rx="0.5" fill={qrFill} />
          <rect x="25" y="21" width="4" height="4" rx="0.7" stroke={qrFill} strokeWidth="2" />
          <rect x="31.5" y="21" width="3.5" height="3.5" rx="0.5" fill={qrFill} />
          <rect x="14.5" y="28.5" width="3.5" height="3.5" rx="0.5" fill={qrFill} />
          <rect x="21" y="28.5" width="3" height="3.5" rx="0.5" fill={qrFill} />
          <rect x="26.5" y="28.5" width="3.5" height="3.5" rx="0.5" fill={qrFill} />
          <rect x="32" y="28" width="3" height="4" rx="0.5" fill={qrFill} />
        </g>

        {/* Tapered Flared Serving Platter Base */}
        <path
          d="M22 86.5 Q90 90.5 158 86.5 L150 93 Q90 96.5 30 93 Z"
          fill="url(#menzaClocheGrad)"
        />
      </svg>

      {variant === 'full' && (
        <>
          {/* Slanted Bold Geometric Wordmark */}
          <span
            className={`-mt-1 text-[28px] sm:text-[32px] font-black italic tracking-tight leading-none ${wordmarkColor}`}
          >
            menza
          </span>

          {/* Subtle Curved Accent Swoosh Under Wordmark */}
          <svg
            viewBox="0 0 140 8"
            className="mt-1 h-1.5 w-28 sm:w-32"
            fill="none"
            aria-hidden="true"
          >
            <path
              d="M6 6 Q70 0.5 134 6"
              stroke="#FF7E0F"
              strokeWidth="2.4"
              strokeLinecap="round"
            />
          </svg>

          {showTagline && (
            <span
              className={`mt-1.5 text-[9.5px] sm:text-[10px] font-extrabold uppercase tracking-[0.26em] ${taglineColor}`}
            >
              Order • Dine • Delight
            </span>
          )}
        </>
      )}
    </div>
  );
};
