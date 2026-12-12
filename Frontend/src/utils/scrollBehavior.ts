// Smooth scrolling only when the user has not asked for reduced motion.
// The CSS reduced-motion rule does not reach scrollIntoView({ behavior: 'smooth' }).
export function scrollBehavior(): ScrollBehavior {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth'
}
