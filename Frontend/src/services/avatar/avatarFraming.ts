// How close the camera may stand to the avatar on the Learn page. Pure numbers
// (no three.js), so the tests can check that every sign stays in the picture.
//
// The camera looks level at the figure and the lower edge of the picture lies on
// the waist line, where the figure ends (it fades out there: .avatar-fade).
// Distances are metres from the plane of the hips.

/** A point of the figure, in metres: sideways from its middle, above the waist line, in front of the hips. */
export interface FigurePoint { side: number; up: number; ahead: number }

/** Free rim around the outermost point, as a share of its distance from the middle. */
const RIM = 0.025

/** The nearest place from which all points are in the picture. `tan` = tangent of half the vertical view angle, `aspect` = width / height. */
export function distanceFor(points: readonly FigurePoint[], tan: number, aspect: number) {
  let distance = 0
  for (const { side, up, ahead } of points) {
    const across = ahead + Math.abs(side) * (1 + RIM) / (tan * aspect)
    const above = (up * (1 + RIM) + ahead * tan) / (2 * tan)
    distance = Math.max(distance, across, above)
  }
  return distance
}

/**
 * What the picture always holds, so the avatar has the same size for nearly all
 * signs: the resting figure and the highest hand (HELLO). `torso` = height of
 * the head joint above the hips.
 */
export function restingRoom(torso: number): FigurePoint[] {
  return [
    { side: 0.62 * torso, up: 0, ahead: 0 },
    { side: 0, up: 1.3 * torso, ahead: 0.48 * torso },
  ]
}

/** The camera's step back for a wide sign, and forward again: soft at both ends. */
export function easeStep(p: number) {
  const x = Math.min(1, Math.max(0, p))
  return x < 0.5 ? 4 * x ** 3 : 1 - (2 - 2 * x) ** 3 / 2
}
