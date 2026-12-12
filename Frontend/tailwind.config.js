/** @type {import('tailwindcss').Config} */

// Every color is a semantic token from src/styles/tokens.css (UI/UX Phase 2).
// Raw hex values don't belong here or in components (DESIGN.md, Token-Only Rule).
const token = name => `rgb(var(--color-${name}) / <alpha-value>)`

export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        ink: token('ink'),
        trust: token('trust'),
        'trust-deep': token('trust-deep'),
        'trust-night': token('trust-night'),
        'trust-mid': token('trust-mid'),
        'trust-light': token('trust-light'),
        'trust-soft': token('trust-soft'),
        signal: token('signal'),
        'signal-hover': token('signal-hover'),
        'signal-ink': token('signal-ink'),
        'signal-light': token('signal-light'),
        'signal-light-active': token('signal-light-active'),
        'signal-light-hover': token('signal-light-hover'),
        'signal-light-strong': token('signal-light-strong'),
        sky: token('sky'),
        surface: token('surface'),
        'surface-tint': token('surface-tint'),
        muted: token('muted'),
        'muted-strong': token('muted-strong'),
        success: token('success'),
        'success-light': token('success-light'),
        'success-dark': token('success-dark'),
        amber: token('amber'),
        'amber-light': token('amber-light'),
        'amber-dark': token('amber-dark'),
        danger: token('danger'),
        'danger-hover': token('danger-hover'),
        'danger-ink': token('danger-ink'),
        'danger-light': token('danger-light'),
        'danger-border': token('danger-border'),
        border: token('border'),
        'border-strong': token('border-strong'),
        'text-2': token('text-2'),
        'on-trust': token('on-trust'),
        'on-trust-soft': token('on-trust-soft'),
        'on-trust-nav': token('on-trust-nav'),
        'on-trust-muted': token('on-trust-muted'),
        camera: token('camera-bg'),
        'camera-warn': token('camera-warn'),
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
