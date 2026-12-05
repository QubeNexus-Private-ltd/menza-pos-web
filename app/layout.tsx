import '../shims/globals';
import type { Metadata, Viewport } from 'next';
import { Inter } from 'next/font/google';
import './globals.css';
import { ThemeProvider } from '../components/theme/ThemeProvider';
import { AxiomWebVitals } from 'next-axiom';

const inter = Inter({
  subsets: ['latin'],
  display: 'swap',
  variable: '--font-inter',
});

export const metadata: Metadata = {
  title: 'Menza - Smart Multi-Tenant Restaurant Suite',
  description: 'Enterprise restaurant POS, inventory, table management, KOT dispatch, and multi-outlet analytics.',
  manifest: '/manifest.webmanifest',
  appleWebApp: {
    capable: true,
    statusBarStyle: 'default',
    title: 'Menza POS',
  },
  icons: {
    icon: '/favicon.ico',
    apple: '/icon-192.png',
  },
};

export const viewport: Viewport = {
  themeColor: '#063D30',
  width: 'device-width',
  initialScale: 1,
  maximumScale: 5,
  userScalable: true,
  viewportFit: 'cover',
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body className={`${inter.variable} font-sans min-h-[100dvh] bg-[#F8F7F4] dark:bg-[#0E1217] text-[#172033] dark:text-[#F8FAFC] transition-colors duration-200 antialiased selection:bg-[#E87916]/15 selection:text-[#E87916]`}>
        <ThemeProvider>
          {children}
        </ThemeProvider>
        <AxiomWebVitals />
      </body>
    </html>
  );
}
