// Plan E6 (owner, 2026-12-20): a reply that arrives while the avatar is signing waits its turn.
// The avatar finishes the reply it is signing, then plays the next, in order. A quick phrase that is
// already playing or waiting is not added again (pressing it twice signs it once).

export interface QueuedReply {
  text: string
  // A quick phrase; only these are dropped as duplicates (two spoken replies can say the same thing).
  phrase: boolean
}

export function enqueueReply(queue: readonly QueuedReply[], reply: QueuedReply, playing: QueuedReply | null): QueuedReply[] {
  const same = (other: QueuedReply | null) => other?.phrase === true && other.text === reply.text
  if (reply.phrase && (same(playing) || queue.some(same))) return [...queue]
  return [...queue, reply]
}
