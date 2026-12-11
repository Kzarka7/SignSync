// Inline styles and SVG attributes can't use Tailwind classes; they read the
// same tokens as CSS custom properties (src/styles/tokens.css).
export type ColorToken =
  | 'ink' | 'text-2' | 'border' | 'trust' | 'signal' | 'success'
  | 'message-sign' | 'message-speech' | 'message-phrase'
  | 'track-left' | 'track-right' | 'track-shoulders' | 'track-moving' | 'track-clipped'
  | 'track-uncertain' | 'track-overlap' | 'track-occlusion' | 'track-rejected'

export const tokenColor = (name: ColorToken) => `rgb(var(--color-${name}))`
