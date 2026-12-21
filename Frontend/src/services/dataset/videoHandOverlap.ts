import type { DatasetFrame } from '../../types/dataset'
import type { LandmarkPoint } from '../../types/landmarks'

export type HandContact = 'overlap' | 'possible-occlusion'

// Finger bones plus the palm outline and diagonals. Measuring these segments
// avoids treating all empty space inside a hand's bounding box as occupied.
const edges = [[0,1],[1,2],[2,3],[3,4],[0,5],[5,6],[6,7],[7,8],[5,9],[9,10],
  [10,11],[11,12],[9,13],[13,14],[14,15],[15,16],[13,17],[0,17],[17,18],
  [18,19],[19,20],[0,9],[0,13],[5,17]]

function distance(a: LandmarkPoint, b: LandmarkPoint, aspect: number) {
  return Math.hypot((a.x - b.x) * aspect, a.y - b.y)
}

function pointToSegment(point: LandmarkPoint, a: LandmarkPoint, b: LandmarkPoint, aspect: number) {
  const dx = (b.x - a.x) * aspect, dy = b.y - a.y
  const x = (point.x - a.x) * aspect, y = point.y - a.y
  const lengthSquared = dx * dx + dy * dy
  const t = lengthSquared ? Math.max(0, Math.min(1, (x * dx + y * dy) / lengthSquared)) : 0
  return Math.hypot(x - dx * t, y - dy * t)
}

type Bounds = { minX: number; maxX: number; minY: number; maxY: number }

function separated(a: Bounds, b: Bounds, xGap: number, yGap: number) {
  return a.maxX + xGap < b.minX || b.maxX + xGap < a.minX || a.maxY + yGap < b.minY || b.maxY + yGap < a.minY
}

function segment(hand: LandmarkPoint[], [a, b]: number[]) {
  const start = hand[a], end = hand[b]
  return { start, end, minX: Math.min(start.x, end.x), maxX: Math.max(start.x, end.x),
    minY: Math.min(start.y, end.y), maxY: Math.max(start.y, end.y) }
}

function cross(p: LandmarkPoint, q: LandmarkPoint, r: LandmarkPoint) {
  return (q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x)
}

function closest(a: number, b: number) {
  return Number.isNaN(a) || b < a ? b : a
}

function segmentDistance(a: LandmarkPoint, b: LandmarkPoint, c: LandmarkPoint, d: LandmarkPoint, stopAt: number, aspect: number) {
  if (cross(a, b, c) * cross(a, b, d) < 0 && cross(c, d, a) * cross(c, d, b) < 0) return 0
  let nearest = pointToSegment(a, c, d, aspect)
  if (nearest <= stopAt) return nearest
  nearest = closest(nearest, pointToSegment(b, c, d, aspect))
  if (nearest <= stopAt) return nearest
  nearest = closest(nearest, pointToSegment(c, a, b, aspect))
  if (nearest <= stopAt) return nearest
  return closest(nearest, pointToSegment(d, a, b, aspect))
}

export function handProximity(left: LandmarkPoint[], right: LandmarkPoint[], aspect: number) {
  const palm = (hand: LandmarkPoint[]) => Math.max(distance(hand[0], hand[9], aspect), distance(hand[5], hand[17], aspect))
  const gap = Math.max(.004, Math.min(.022, Math.min(palm(left), palm(right)) * .2))
  const margin = gap * 2.5
  const nearX = margin / aspect
  const bounds = (hand: LandmarkPoint[]) => {
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity
    for (const { x, y } of hand) {
      minX = Math.min(minX, x); maxX = Math.max(maxX, x)
      minY = Math.min(minY, y); maxY = Math.max(maxY, y)
    }
    return { minX, maxX, minY, maxY }
  }
  if (separated(bounds(left), bounds(right), nearX, margin)) return undefined
  const overlapX = gap / aspect

  // First look for contact. Save only the pairs whose bounds allow proximity
  // but rule out contact, so their exact distances can wait until needed.
  const rightSegments: ReturnType<typeof segment>[] = []
  const nearCandidates: number[] = []
  let near = false
  for (let leftIndex = 0; leftIndex < edges.length; leftIndex++) {
    const first = segment(left, edges[leftIndex])
    for (let rightIndex = 0; rightIndex < edges.length; rightIndex++) {
      const second = rightSegments[rightIndex] ??= segment(right, edges[rightIndex])
      if (separated(first, second, overlapX, gap)) {
        if (!near && !separated(first, second, nearX, margin)) nearCandidates.push(leftIndex * edges.length + rightIndex)
        continue
      }
      const distance = segmentDistance(first.start, first.end, second.start, second.end, gap, aspect)
      if (distance <= gap) return 'overlap'
      if (!near && distance <= margin && !separated(first, second, nearX, margin)) near = true
    }
  }
  if (near) return 'near'
  // A stored index identifies one pair in the left-by-right segment grid.
  for (const index of nearCandidates) {
    const [a, b] = edges[Math.floor(index / edges.length)]
    const { start, end } = rightSegments[index % edges.length]
    if (segmentDistance(left[a], left[b], start, end, margin, aspect) <= margin) return 'near'
  }
  return undefined
}

export function detectVideoHandContact(frames: DatasetFrame[], aspect: number): (HandContact | undefined)[] {
  const proximity = frames.map(({ raw }) => raw.leftHand && raw.rightHand
    ? handProximity(raw.leftHand, raw.rightHand, aspect) : undefined)
  const contact: (HandContact | undefined)[] = proximity.map(value => value === 'overlap' ? value : undefined)
  const hasBoth = ({ raw }: DatasetFrame) => !!(raw.leftHand && raw.rightHand)
  let before = -1
  for (let after = 0; after < frames.length; after++) {
    if (!hasBoth(frames[after])) continue
    // A brief one-hand gap needs observations on both ends and evidence that
    // the hands were close. Missing landmarks stay missing during the gap.
    if (before >= 0 && after > before + 1 && frames[after].timestamp - frames[before].timestamp <= 200 &&
        (proximity[before] || proximity[after])) {
      const missing = frames.slice(before + 1, after)
      if (missing.every(({ raw }) => !!(raw.leftHand || raw.rightHand))) {
        contact.fill('possible-occlusion', before + 1, after)
      }
    }
    before = after
  }
  return contact
}
