// Two stretches of one reply (before and after a restart or a change of engine).
export const joinWords = (before: string, after: string) => [before.trim(), after.trim()].filter(Boolean).join(' ')
