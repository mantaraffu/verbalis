/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['"Inter Variable"', 'Inter', 'system-ui', '-apple-system', 'Segoe UI', 'sans-serif'],
        display: ['"Space Grotesk Variable"', 'Space Grotesk', '"Inter Variable"', 'system-ui', 'sans-serif'],
        mono: ['"JetBrains Mono"', 'ui-monospace', 'SFMono-Regular', 'Consolas', 'monospace'],
      },
      colors: {
        ink: {
          950: '#08090B',
          900: '#0B0D10',
          850: '#0E1116',
          800: '#12161C',
          750: '#171C24',
          700: '#1D232D',
          600: '#2A323E',
        },
        mist: {
          100: '#F2F5F8',
          200: '#DDE3EA',
          300: '#B9C2CE',
          400: '#8E99A8',
          500: '#74808F',
          600: '#707C8C',
        },
        toxic: {
          calm: '#2FD8A8',
          low: '#9BE564',
          caution: '#F4C95D',
          moderate: '#F59E5B',
          high: '#F0654E',
          critical: '#E23D5A',
        },
      },
      boxShadow: {
        panel: '0 1px 0 0 rgba(255,255,255,0.04) inset, 0 24px 60px -32px rgba(0,0,0,0.9)',
        glow: '0 0 0 1px rgba(47,216,168,0.25), 0 0 40px -8px rgba(47,216,168,0.35)',
      },
      animation: {
        'pulse-soft': 'pulseSoft 2.2s ease-in-out infinite',
        'rise': 'rise 0.45s cubic-bezier(0.22,1,0.36,1) both',
        'fade': 'fade 0.3s ease both',
        'scan': 'scan 2.8s linear infinite',
        'blink': 'blink 1.3s steps(2, start) infinite',
      },
      keyframes: {
        pulseSoft: {
          '0%, 100%': { opacity: '0.55', transform: 'scale(1)' },
          '50%': { opacity: '0.15', transform: 'scale(1.18)' },
        },
        rise: {
          '0%': { opacity: '0', transform: 'translateY(10px)' },
          '100%': { opacity: '1', transform: 'translateY(0)' },
        },
        fade: { '0%': { opacity: '0' }, '100%': { opacity: '1' } },
        scan: {
          '0%': { transform: 'translateY(-100%)' },
          '100%': { transform: 'translateY(600%)' },
        },
        blink: { '0%, 100%': { opacity: '1' }, '50%': { opacity: '0.15' } },
      },
    },
  },
  plugins: [],
};
