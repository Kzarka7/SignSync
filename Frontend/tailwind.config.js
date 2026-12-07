/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        ink: '#14213D',
        trust: '#1B4B66',
        // signal, danger and text-3 darkened 2026-12-08 so text meets WCAG AA (4.5:1).
        signal: '#1767DC',
        'signal-light': '#EAF3FB',
        'signal-light-active': '#e3f1ff',
        sky: '#F5F9FD',
        success: '#1FAA59',
        'success-light': '#E7F7EE',
        'success-dark': '#136B3B',
        amber: '#F2A93B',
        'amber-light': '#FDF3E1',
        'amber-dark': '#8A5A10',
        danger: '#C53A30',
        'danger-light': '#FCEAE9',
        border: '#CBD0D6',
        'text-2': '#5B6B82',
        'text-3': '#5C6B83',
      },
      fontFamily: {
        display: ['Manrope', 'sans-serif'],
        sans: ['Inter', 'sans-serif'],
        mono: ['"IBM Plex Mono"', 'monospace'],
      },
      borderRadius: { xl2: '14px' },
    },
  },
  plugins: [],
}
