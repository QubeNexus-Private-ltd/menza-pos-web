/** @type {import('tailwindcss').Config} */
module.exports = {
  darkMode: 'class',
  content: [
    './app/**/*.{js,ts,jsx,tsx,mdx}',
    './components/**/*.{js,ts,jsx,tsx,mdx}',
    './shared/**/*.{js,ts,jsx,tsx,mdx}',
    './lib/**/*.{js,ts,jsx,tsx,mdx}',
    './utils/**/*.{js,ts,jsx,tsx,mdx}',
    './services/**/*.{js,ts,jsx,tsx,mdx}',
    './src/**/*.{js,ts,jsx,tsx,mdx}',
    '../src/**/*.{js,ts,jsx,tsx,mdx}',
  ],
  theme: {
    extend: {
      screens: {
        xs: '400px',
        '3xl': '1800px',
      },
      colors: {
        menza: {
          bg: '#F8F7F4',
          card: '#FFFFFF',
          darkBg: '#0E1217',
          darkCard: '#161B22',
          forest: '#063D30',
          emerald: '#087A50',
          primary: '#E87916',
          primaryHover: '#D1690F',
          primaryLight: '#FFF5EB',
          accent: '#F59E0B',
          gold: '#C98A2C',
          text: '#172033',
          textSecondary: '#64748B',
          border: '#E8E5DF',
          darkBorder: '#26323E',
          success: '#16A34A',
          warning: '#F59E0B',
          danger: '#DC2626',
          info: '#0284C7',
        },
      },
      boxShadow: {
        'card': '0 1px 2px rgba(23, 32, 51, 0.04), 0 4px 12px rgba(23, 32, 51, 0.025)',
        'card-hover': '0 4px 14px rgba(23, 32, 51, 0.07), 0 1px 3px rgba(23, 32, 51, 0.04)',
        'glow-primary': '0 0 16px rgba(232, 121, 22, 0.20)',
      },
      fontFamily: {
        sans: ['var(--font-inter)', 'Inter', 'system-ui', '-apple-system', 'sans-serif'],
      },
    },
  },
  plugins: [],
};
