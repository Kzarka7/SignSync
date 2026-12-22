# Avatar review priorities · 22 December 2026

Blender 5.3 measured all 139 sign actions in the saved stage 7 scene. Every motion record matched the December 14 export audit. The table uses those earlier finger and contact measurements alongside the fresh motion measurements. Six signed-off clips are excluded from the shortlist. [Full CSV](renders/metrics_2026-12-22.csv) · [Approval notes](renders/retarget/approval/APPROVAL_LIST.md)

Open each linked review video for the front and side views. Select three to five signs after checking the movement against the original notes. The scores prioritize inspection. A note can describe an issue already addressed in an earlier bake.

| Sign and video | Score | Peak flags across active hands | Review focus |
|---|---:|---|---|
| [YESTERDAY](renders/review/YESTERDAY_review.mp4) | 10 | wrist accel 27.4, twist speed 13.24, finger accel 34.63, elbow accel 50.62, palm depth 8.7, finger depth 7.5, drift 17.0, jerk 51.87, reversals 29 | Check the downward turn after the head touch and watch the tucked fingers. |
| [NOT_FINE](renders/review/NOT_FINE_review.mp4) | 6 | wrist accel 22.84, finger accel 33.88, palm depth 8.8, finger depth 8.7, drift 25.1 | Check thumb contact below the chin and the following handshape. |
| [AGAIN](renders/review/AGAIN_review.mp4) | 6 | wrist accel 24.87, twist speed 15.19, palm depth 5.9, finger depth 4.4, drift 67.8 | Check the right fingertips meet the open left palm near its center. |
| [SCHOOL](renders/review/SCHOOL_review.mp4) | 6 | wrist accel 43.0, twist speed 13.18, elbow accel 29.15, jerk 81.41, reversals 41 | Check both flat hands meet cleanly without passing through one another. |
| [GRANDFATHER](renders/review/GRANDFATHER_review.mp4) | 5 | finger accel 39.28, palm depth 7.0, finger depth 2.7, drift 59.3 | Watch the return to rest for a pause or reversal. |
| [WHO](renders/review/WHO_review.mp4) | 5 | twist speed 19.99, finger accel 37.67, palm depth 6.6, drift 30.8 | Check the transition into the second gesture. |
| [BOY](renders/review/BOY_review.mp4) | 5 | elbow accel 21.1, palm depth 5.9, finger depth 1.6, drift 19.6 | Check the hand height against the intended eye line. Preserve the motion. |
| [GOOD_MORNING](renders/review/GOOD_MORNING_review.mp4) | 5 | twist speed 15.45, finger accel 35.87, finger depth 2.6, drift 16.4 | Compare the first gesture with GOOD_AFTERNOON and check the finger spacing. |
| [LEARN](renders/review/LEARN_review.mp4) | 5 | wrist accel 38.63, twist speed 18.22, elbow accel 38.64, jerk 42.63 | Check the right fingers start open and gather together. |
| [MONEY](renders/review/MONEY_review.mp4) | 5 | wrist accel 141.48, elbow accel 305.49, jerk 219.08, reversals 69 | Watch for movement of the supporting left hand. |

## How the ranking works

One point per exceeded threshold across either active hand, plus one for a recorded owner note. Ties use the deepest finger penetration, then peak wrist jerk and alphabetical order. The CSV includes approval status and the existing warnings about contact and anatomy.

The project thresholds are wrist and elbow acceleration above 15 and 18 mm/frame² respectively, twist speed above 12°/frame, finger acceleration above 30°/frame², palm or finger penetration above 1 mm each, and held-shape drift above 10°. For the two measures without project thresholds, this review uses the 90th percentile across 139 clips. Peak jerk above 29.38 mm/frame³ and more than 23 summed axis reversals per active hand each add one point. Repeated movements can be intentional.

## Playback checks

The shipped manifest supplies both leads for all 139 clips. The shortest core is LEFT at 0.967 s, above the 0.4 s fallback. The sequence runner emitted every expected sign index in order at both speeds with a simulated 60 Hz clock. Each internal join used a crossfade and skipped the incoming rest lead.

| Sequence | 0.5× seconds | 1× seconds |
|---|---:|---:|
| IX-1 SICK | 12.15 | 6.08 |
| THANK_YOU HELP | 12.82 | 6.42 |
| GOOD_MORNING TEACHER | 11.82 | 5.92 |
| TWO FRIEND | 16.07 | 8.03 |
| MARIA | 18.33 | 9.17 |
| JUAN | 17.42 | 8.72 |
| SSS | 11.28 | 5.65 |
| GOOD_MORNING IX-2 HOW IX-1 FINE THANK_YOU IX-1 NEED HELP PLEASE | 45.93 | 22.97 |

Visible playback still needs review for snapping, letter readability, distinct repeated beats, and caption synchronization. The timings above measure the scheduler. No sign has been approved by this report.
