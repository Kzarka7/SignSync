# Sign approval list

One row per baked sign (`sign_<NAME>` in the Action list). Sheets in this folder show each sign at its
middle frame: front view (name in the corner), side view (from the avatar's right) + hand close-up.
Finger penetration and held-shape drift per hand: `FINGER_METRICS.md`. Front | side videos per sign:
`renders/review/<SIGN>_review.mp4` (`review_render.review_video`).
**2026-12-09 (stage 7):** all 113 signs re-baked with `sign_overrides.json` (95 changed signs) and the finger clamp; every column below is from that bake (status `renders/stage7/bake_status_all.json`, metrics `renders/stage7/metrics.json`). **Auto flags** are measured
warnings to look at first, not verdicts. Fill in **Notes** with what to improve; tick **OK** when approved.

**2026-12-14:** A–Z added (sheets `13_A-M`, `14_N-Z`; takes in `blender/clips/alphabet/`, one handshape preset per letter). 53 signs re-baked: the 12 IX/POSS pronouns (IX `POINT`, IX-1 `POINT_IN`, POSS `FLAT_B`, POSS-1pl new take `2fecaa55`) and 41 "fingers together" signs (FLAT_B / U / bent-B / CUP_C / F presets rebuilt with touching fingers; 17 signs given a together shape; `no_pass` two-way on GOOD, DAY, SCHOOL, NAME, ROOM, BAD). Their rows, the letter rows and sheets 01–11 are from that bake (status `renders/alphabet/approval_status_2026-12-14.json`, metrics `renders/alphabet/approval_metrics_2026-12-14.json`, measured on all 139 signs). Previous versions are in the .blend as `_pre9_sign_*` / `_pre10_sign_*`.

Flag thresholds: body penetration > 4 mm (upper arm: past its 1.5 cm allowance); hand inside the other arm > 15 mm off contact frames; > 20 armpit vertices over 1 cm; peak wrist accel > 15 mm/frame²;
wrist twist > 12°/frame; finger accel > 30°/frame²; elbow accel > 18 mm/frame²; source take < 40 frames.

## 01_AGAIN-DEAF

Sheet: `01_AGAIN-DEAF.png`

| Sign | Take | Hands | Frames | Contact (hand / face) | Auto flags | Notes | OK |
|---|---|---|---|---|---|---|---|
| AGAIN | AGAIN-again-34 | both | 70 → 117 | 22 / 0 | hand in other arm 18 mm; armpit overlap 24 verts; L wrist twist 15°/frame; R wrist accel 25; R wrist twist 13°/frame; R finger in palm 5.9 mm; R finger in finger 4.4 mm; R held shape drift 67.8°; hands overlap 2.8 mm (3 frames) | 2026-12-08: The right hand that goes to the left open palm is missed, if you looked closely the fingers of the right hand are going to the wrist instead of the open palm. Then the left hand open palm must be raised/rotate a bit upward so that in the camera we can barely see the palm of the left hand and make sure it is straight along the wrist. | [ ] |
| BAD | BAD-df449f42 | both | 52 → 97 | 28 / 17 | L wrist twist 16°/frame; impossible twist frames {'L': 4}; hands overlap 1.5 mm (5 frames) | 2026-12-08: The sign motion is correct, but the left hand passes to the stand by right hand. The fix would be the left hand won't pass through the right hand, then after rotating the left hand it should be quick enough that once it rotates the open palm would face to the front. | [ ] |
| BOY | BOY-bf26c6ba | R | 57 → 129 | 0 / 25 | R elbow accel 21; R finger in palm 5.9 mm; R finger in finger 1.6 mm; R held shape drift 19.6°; impossible twist frames {'R': 1} | 2026-12-08: The sign is correct, but the position where it signs should be a bit lowered align with the imaginary eye, but don't add eye just the position that it would align with it. | [ ] |
| CAN | CAN-2f2966f7 | both | 58 → 96 | 0 / 0 | — | 2026-12-08: The sign or hand motion is correct, but the fingers should always be tucked in and not moving or opening and closing. | [ ] |
| CANT | CANT-b15d5619 | both | 54 → 92 | 0 / 0 | armpit overlap 25 verts; L wrist accel 45; L elbow accel 22 | 2026-12-08: Everything is correct, but you can add more detail with the stationary right hand, once the left point finger hits with the stationary right point finger, the right point finger should wobble just a little bit that it would feel like both fingers touched, don't overly do it. Then the other fingers should be tucked in cleanly, since some of the fingers gets opened or moved for a bit. | [ ] |
| COME | COME-2256e511 | both | 45 → 92 | 0 / 0 | — | 2026-12-08: Improvement, fingers trucked in besides the point finger. Make sure the point finger is always straight, if you looked closely once the finger is near to the chest the finger is curled just a little bit. | [ ] |
| COMMUNICATION | COMMUNICATION-071eaa6e | both | 61 → 132 | 50 / 11 | armpit overlap 28 verts; hands overlap 1.9 mm (7 frames) | 2026-12-08: The hand and finger form visually is already correct, only the motion is barely moving. The fix would be each hand would go back and forth but make sure they're not moving the at the same time, one hand is in front the other hand is close to the chin, then both hand is moving back and forth. | [ ] |
| CORRECT | CORRECT-3b9ef12e | both | 84 → 156 | 14 / 0 | L wrist accel 22; R wrist accel 40; R elbow accel 19 | 2026-12-08: Everything is wrong. First is hand and finger form, all fingers are tucked in for both hands except for the pointy finger, so the form would looked like its pointing. Then dominant hand should be above to the non-dominant hand meaning both hands are touching. Let's say the dominant hand is right hand, the right hand should point to the left and the left hand should point to the right. The motion would be the non-dominant hand is stationary and the dominant hand would bump above the non-dominant hand and should stay above. Make sure all fingers are tucked in and not opening and closing except the point finger. | [ ] |
| DAY | DAY-0ac1f74e | both | 60 → 132 | 0 / 0 | hand in other arm 36 mm; L wrist accel 15; R wrist accel 27; R wrist twist 27°/frame; R elbow accel 25; hands overlap 3.2 mm (6 frames) | 2026-12-08: Its wrong. The fix would be the non-dominant hand would be stationary and it should pose like a straight L align with the chest or it should curved at 45 angles and the hand should be a bit open or close, or to be exact close hand but you can see its open a bit. Then, the dominant hand should be pointing above then twist it so it would rest above the non-dominant hand or meaning the dominant hand is pointing above then after moving it should point to the left side (if dominant hand is right hand) align with the non-dominant hand. | [ ] |
| DEAF | DEAF-51e1736d | R | 90 → 134 | 0 / 0 | body penetration 18 mm; R wrist accel 22 | 2026-12-08: All fingers must be tucked in except point finger. The finger is pointed to the chin first, then would point to the ear. When pointing to chin and ear, it should touch or super close to the part. Make the motion be natural and the hand shouldn't passed through the body. | [ ] |

## 02_DONT_KNOW-FINE

Sheet: `02_DONT_KNOW-FINE.png`

| Sign | Take | Hands | Frames | Contact (hand / face) | Auto flags | Notes | OK |
|---|---|---|---|---|---|---|---|
| DONT_KNOW | DONT_KNOW-5f1bf5fe | R | 48 → 115 | 0 / 13 | R wrist twist 19°/frame | 2026-12-08: Its almost perfect. A bit improvement should be all the four fingers except the thumb would be super closed to the 45 degree side of the forehead. Don't change the motion. | [ ] |
| DONT_UNDERSTAND | DONT_UNDERSTAND-06f0906f | R | 82 → 134 | 0 / 43 | R wrist twist 20°/frame; R held shape drift 29.4° | 2026-12-08: Good enough. The fingers should be tucked in besides the point finger, the point finger should touched 45 degree side of the fore head, should be not in front of the forehead. Don't change the curl of the point finger, its already correct. | [ ] |
| DOWN | DOWN-1ef35807 | R | 43 → 91 | 0 / 0 | — | 2026-12-08: So far everything is good. Bit improvement would be the thumb and the other fingers should touch, don't include the point finger and it should stay pointing above. Don't change the motion. | [ ] |
| DRINK | DRINK-d788c3f8 | R | 58 → 107 | 0 / 24 | — | 2026-12-08: The motion is good, but it's a bit wobbly. Curl the fingers a bit so that it should looked like its holding a cup, then rotate the hand a bit more so we can see the imaginary mouth. | [ ] |
| EAT | EAT-b00e2d0c | R | 58 → 104 | 0 / 42 | R wrist accel 34; R elbow accel 31; touch mouth 9 mm off | 2026-12-08: All the fingers should be touching, then its moving a bit back and forth so that it would look like its eating. | [ ] |
| EIGHT | EIGHT-c54bff01 | R | 142 → 188 | 0 / 0 | — | 2026-12-08: The thumb and middle finger should touched. | [ ] |
| FAMILY | FAMILY-93265ca6 | both | 73 → 121 | 34 / 0 | armpit overlap 29 verts; R wrist accel 15; R wrist twist 15°/frame; hands overlap 1.4 mm (4 frames) | 2026-12-08: If you review how to model signs this, the hand form should stay the same in front and after moving, meaning the thumb and point finger should always touched. The three fingers middle, ring, and pinky should stick together it should be touching without fingers passing through each other. Then after circling and rotating, both hand should be touching and straight. | [ ] |
| FAST | FAST-3a8e4244 | R | 72 → 144 | 0 / 0 | R elbow accel 69; R finger in palm 3.4 mm | 2026-12-08: Let's do the other variation. All fingers are tucked except the point finger, and curl the point finger. The motion would be rocking it to the front back and forth. | [ ] |
| FATHER | FATHER-FATHER-16 | R | 74 → 140 | 0 / 55 | — | 2026-12-08: The thumb looks like a broken finger, make sure all fingers are straight or a slightest bit of curl. Then the point of the thumb finger should touch the center of the forehead and move the hand back in forth to the front, meaning the hand is touching and releasing on the forehead. | [ ] |
| FINE | FINE-bbe5f946 | R | 57 → 100 | 0 / 0 | R wrist twist 15°/frame | 2026-12-08: Same with the father, from what it looks like the hand are not straight. Please do follow everything on the father. | [ ] |

## 03_FIVE-GOOD_MORNING

Sheet: `03_FIVE-GOOD_MORNING.png`

| Sign | Take | Hands | Frames | Contact (hand / face) | Auto flags | Notes | OK |
|---|---|---|---|---|---|---|---|
| FIVE | FIVE-170a9d13 | R | 130 → 174 | 0 / 0 | R held shape drift 21.0° | 2026-12-08: No corrections. | [x] |
| FOUR | FOUR-edcdd9ec | R | 107 → 147 | 0 / 0 | R finger in palm 11.2 mm; R held shape drift 40.2° | 2026-12-08: No corrections | [x] |
| FRIDAY | FRIDAY-278bae17 | R | 107 → 148 | 0 / 0 | — | 2026-12-08: The thumb and point finger should be touching. Then the hand should only circle for about 2-3 times. So far the motion is correct. | [ ] |
| FRIEND | FRIEND-3e3ec0eb | both | 68 → 140 | 56 / 0 | armpit overlap 28 verts; L wrist twist 19°/frame | 2026-12-08: Tuck the fingers more except the point finger. Then place the hand in front center of the chest. | [ ] |
| GIRL | GIRL-7a77584a | R | 55 → 102 | 0 / 0 | R finger in palm 26.3 mm; R finger in finger 11.0 mm; R held shape drift 30.3° | 2026-12-08: Don't rotate the hand more after it passes to the head. If you looked closely after it touches to the head, then it would rotate more making the palm visible. | [ ] |
| GO | GO-17cda58d | both | 34 → 80 | 0 / 0 | L wrist twist 16°/frame; R wrist accel 17; R wrist twist 16°/frame; short take 34 frames | 2026-12-08: The motion is correct. All the fingers must be tucked in or close besides the point finger. Replace how to finger rotates on the right hand, make sure its mirrored on the left. | [ ] |
| GOOD | GOOD-f19f180e | both | 57 → 102 | 42 / 15 | armpit overlap 22 verts; R wrist accel 16; hands overlap 1.9 mm (2 frames) | 2026-12-08: The motion is good, just make the hand won't passed through the stationary hand. | [ ] |
| GOOD_AFTERNOON | GOOD_AFTERNOON-5bdf2802 | R | 87 → 129 | 0 / 0 | R finger in finger 2.0 mm; R held shape drift 68.9° | 2026-12-08: The first sign is pointing a bit above, make sure its pointing on front with the first gesture that should looked like "LIKE". Don't change the transition to the second gesture. | [ ] |
| GOOD_EVENING | GOOD_EVENING-f3cd6674 | R | 79 → 120 | 0 / 0 | R wrist twist 103°/frame; R finger in finger 1.9 mm; R held shape drift 24.7° | 2026-12-08: The first gesture follow the GOOD_AFTERNOON. The second gesture should transition the same way as GOOD_AFTERNOON, but with thumb and the other fingers are touching, it should looked like an O with the shape of OVAL, then make it so that it would face in the front. | [ ] |
| GOOD_MORNING | GOOD_MORNING-20a32d58 | R | 87 → 132 | 0 / 0 | R wrist twist 15°/frame; R finger accel 36; R finger in finger 2.6 mm; R held shape drift 16.4° | 2026-12-08: Follow the first gesture with the GOOD_AFTERNOON. The second gesture is already okay. | [ ] |

## 04_GRANDFATHER-IX-1

Sheet: `04_GRANDFATHER-IX-1.png`

| Sign | Take | Hands | Frames | Contact (hand / face) | Auto flags | Notes | OK |
|---|---|---|---|---|---|---|---|
| GRANDFATHER | GRANDFATHER-69e2f903 | R | 49 → 110 | 0 / 29 | R finger accel 39; R finger in palm 7.0 mm; R finger in finger 2.7 mm; R held shape drift 59.3° | 2026-12-08: Just make the motion more natural and stable. If you looked closely after it sign, the hand looks like going to rest but hesitates then proceeds to rest, cut this part. | [ ] |
| GRANDMOTHER | GRANDMOTHER-4a1158ac | R | 64 → 127 | 0 / 48 | R finger in finger 1.9 mm; R held shape drift 79.3° | 2026-12-08: Make the motion more natural and stable. If you looked closely after it sign, the hand looks like going to rest but hesitates then proceeds to rest, cut this part. | [ ] |
| HAPPY | HAPPY-34cf8f04 | both | 47 → 119 | 35 / 0 | R wrist accel 30; R elbow accel 68 | 2026-12-08: The arm on the left hand looks like it bends, follow the armature motion on the left arm and apply it to the right arm. Create a bit distancing on both hands, make the right hand a bit distanced to the right. The motion is good, but when signing you can rotate the hand a bit so that it would look like breathing fresh air. | [ ] |
| HARD_OF_HEARING | HARD_OF_HEARING-d9d3ad50 | R | 51 → 123 | 0 / 0 | R elbow accel 310; R held shape drift 12.4° | 2026-12-08: On the first few frames the arm is slightly above and it looks like it bends then suddenly lowered, make sure it never went above more so we the model can sign in a one swift motion. Then when signing the hand placement should be a bit lowered to the chest more like 1 cm lowered, then make sure the fingers are tucked in besides point and middle finger. Then the two fingers that aren't tucked in should've motion the same as cutting. Pointing to left, then the two fingers cut, pointing to right, the two fingers cut. | [ ] |
| HAVE | HAVE-2d8eed6d | both | 57 → 95 | 5 / 0 | armpit overlap 27 verts | 2026-12-08: The fingers should be straight perpendicular with the four fingers pointing to the chest, then the thumb is already good. Make sure all the four fingers have similar form and gesture. | [ ] |
| HEARING | HEARING-250d1de1 | R | 61 → 133 | 0 / 0 | R finger in palm 6.2 mm; R finger in finger 1.1 mm; R held shape drift 36.0° | 2026-12-08: Hand placement only, make sure it near and align to the ears. Don't change the motion or anything just hand placement or positioning. | [ ] |
| HELLO | HELLO-64c692b7 | R | 41 → 100 | 0 / 0 | R wrist accel 16 | 2026-12-08: The thumb finger should be tucked in, rotate a bit the palm so we can reduce how we see the palm more. Then make the motion a bit quicker, more like once it reaches to the forehead it suddenly did a quick sign. | [ ] |
| HELP | HELP-e9713fc5 | both | 67 → 139 | 23 / 0 | L wrist accel 28; L elbow accel 358; R elbow accel 62; hands overlap 3.5 mm (13 frames) | 2026-12-08: The right hand stationary is already okay, only the left hand should looked like "LIKE" and point in front. Then the left hand should bump one time to the stationary right hand, after bumping the right hand should stay. | [ ] |
| HOW | HOW-2ebda074 | both | 71 → 118 | 71 / 0 | R wrist twist 16°/frame; hands overlap 3.2 mm (6 frames) | 2026-12-08: Keep the four fingers on both hands tucked in, if you look closely the finger is rotating anywhere. The motion is correct make sure you keep the fingers tucked so that it won't close and open all of a sudden. | [ ] |
| IX-1 | IX-1-fc5555cc | R | 62 → 101 | 0 / 0 | — | | [ ] |

## 05_IX-1pl-MONDAY

Sheet: `05_IX-1pl-MONDAY.png`

| Sign | Take | Hands | Frames | Contact (hand / face) | Auto flags | Notes | OK |
|---|---|---|---|---|---|---|---|
| IX-1pl | IX-1pl-8ee1c424 | R | 60 → 108 | 0 / 0 | — | | [ ] |
| IX-2 | IX-2-83aaa28e | R | 85 → 126 | 0 / 0 | — | | [ ] |
| IX-2pl | IX-2pl-5602d284 | R | 60 → 105 | 0 / 0 | R wrist accel 32 | | [ ] |
| IX-3 | IX-3-f6d73d47 | R | 79 → 136 | 0 / 0 | — | | [ ] |
| IX-3pl | IX-3pl-e48c2dee | R | 60 → 105 | 0 / 0 | — | | [ ] |
| KNOW | KNOW-959f13dd | R | 48 → 108 | 0 / 0 | R wrist accel 22; R wrist twist 35°/frame; touch forehead 9 mm off | 2026-12-08: Make sure the hand touches the forehead, and taps it twice. The motion and hand form is correct. | [ ] |
| LEARN | LEARN-48a6b0e0 | both | 38 → 91 | 9 / 0 | L wrist twist 17°/frame; R wrist accel 39; R wrist twist 18°/frame; R elbow accel 39; short take 38 frames; impossible twist frames {'L': 11}; touch forehead 6 mm off | 2026-12-08: The right hand should have open fingers at first, then all the fingers were suddenly closed it should looked like it grabs something. After that, make sure all fingers touching the forehead, the hand or fingers form should look the same as EAT sign. | [ ] |
| LEFT | LEFT-2835750a | R | 30 → 80 | 0 / 0 | R finger in finger 2.7 mm; R held shape drift 15.8°; short take 30 frames | 2026-12-08: Improved how the sign transitions from REST to SIGN | [ ] |
| MAYBE | MAYBE-da00a4eb | both | 80 → 138 | 0 / 0 | armpit overlap 24 verts | 2026-12-08: Make the hand flat upside down pointing above. Then the hand should move above and below separately. | [ ] |
| MONDAY | MONDAY-0d0d003f | R | 73 → 132 | 0 / 0 | — | 2026-12-08: Make the thumb finger shouldn't passed through the hand, then tucked the thumb finger in between the gap of the pinky and ring finger. Circle the hand a bit more, if you look closely on the motion the hand looks like its barely moving or circling. | [ ] |

## 06_MONEY-PARENTS

Sheet: `06_MONEY-PARENTS.png`

| Sign | Take | Hands | Frames | Contact (hand / face) | Auto flags | Notes | OK |
|---|---|---|---|---|---|---|---|
| MONEY | MONEY-8af34e10 | both | 63 → 135 | 27 / 0 | hand in other arm 24 mm; armpit overlap 24 verts; L elbow accel 305; R wrist accel 141; R elbow accel 64; impossible twist frames {'R': 3}; hands overlap 6.3 mm (19 frames) | 2026-12-08: The first form of the left hand is good, but it suddenly moves a bit. Make sure the left hand is stationary and barely moving. Then all the fingers of the right hand is all touching, and bumping to the stationary left hand. | [ ] |
| MOTHER | MOTHER-MOTHER-7 | L | 72 → 132 | 0 / 59 | L wrist accel 34 | 2026-12-08: Spread the fingers just a little bit, like 5-10mm, but make sure the thumb is separate even more. After that, the motion would be the thumb is hitting on the chin 1-2 times back and forth. If sign correctly it should look like FATHER and FINE with the only thing hitting is the chin. | [ ] |
| NAME | NAME-2ec550d7 | both | 43 → 86 | 27 / 6 | armpit overlap 25 verts; L wrist accel 46; L elbow accel 37; hands overlap 1.9 mm (5 frames) | 2026-12-08: Tucked all three fingers besides the point and middle finger, make sure the two fingers that weren't tucked are touching each other. The motion would be the same as CAN'T but it shouldn't passed, and once the fingers of both hands touch it should stay the same. For additional info, the other hand would be stationary and the other hand would initiate the motion. | [ ] |
| NEED | NEED-1d757564 | R | 58 → 98 | 0 / 0 | — | 2026-12-08: The motion and hand form is correct, just tucked the fingers except the point finger. | [ ] |
| NINE | NINE-28798968 | R | 150 → 200 | 0 / 0 | — | 2026-12-08: Make the point and thumb touched. Then reduce the gap of the three fingers so that it would look like its sticking together. | [ ] |
| NO | NO-2408897e | R | 70 → 121 | 0 / 0 | R held shape drift 46.4° | 2026-12-08: Improve how the fingers look, so far the motions are correct. | [ ] |
| NOT_FINE | NOT_FINE-ef5b2cf5 | R | 76 → 121 | 0 / 30 | R wrist accel 23; R finger accel 34; R finger in palm 8.8 mm; R finger in finger 8.7 mm; R held shape drift 25.1°; touch under_chin 64 mm off | 2026-12-08: On the first gesture, make the thumb touches the bottom of the chin. After that, the transition is correct but make the fingers spread a bit more especially with the thumb finger. You can follow how the motion on the second gesture works on the signs FATHER, MOTHER, and FINE. Since this is the four sign that has similar gesture. | [ ] |
| NUMBER | NUMBER-b6d87330 | both | 54 → 93 | 22 / 0 | armpit overlap 28 verts; R wrist accel 24; hands overlap 1.6 mm (7 frames) | 2026-12-08: Make sure all the fingers on each hand is stick closely before touching each other's hand. | [ ] |
| ONE | ONE-0c1d3e97 | R | 95 → 138 | 0 / 0 | — | 2026-12-08: Improve the tucked in fingers. | [ ] |
| PARENTS | PARENTS-2cbce1d0 | R | 79 → 134 | 0 / 57 | — | 2026-12-08: The hand form is wrong, the motion is correct. The hand more should be similar to FATHER, and MOTHER. | [ ] |

## 07_PERSON-ROOM

Sheet: `07_PERSON-ROOM.png`

| Sign | Take | Hands | Frames | Contact (hand / face) | Auto flags | Notes | OK |
|---|---|---|---|---|---|---|---|
| PERSON | PERSON-5e521ad5 | both | 58 → 95 | 0 / 0 | armpit overlap 28 verts | 2026-12-08: The motion is correct. Don't make the arm of the right hand bend more, make it the same way how the left hand moves and apply it to the right hand. Angle how it sign to be in front, instead of a bit to the side. | [ ] |
| PLEASE | PLEASE-03d79eed | R | 98 → 144 | 0 / 0 | touch @front 10 mm off | 2026-12-08: Everything is correct. Just make the palm a bit closer to the chest without the hand passing through the chest. | [ ] |
| POSS-1 | POSS-1-ce805df3 | R | 73 → 115 | 0 / 0 | — | | [ ] |
| POSS-1pl | POSS-1pl-2fecaa55 | R | 45 → 87 | 0 / 0 | — | | [ ] |
| POSS-2 | POSS-2-a5af3d6c | R | 41 → 78 | 0 / 0 | impossible twist frames {'R': 11} | | [ ] |
| POSS-2pl | POSS-2pl-6c8b0d27 | R | 65 → 119 | 0 / 0 | — | | [ ] |
| POSS-3 | POSS-3-c3a30fb4 | R | 79 → 130 | 0 / 0 | — | | [ ] |
| POSS-3pl | POSS-3pl-4419fe07 | R | 45 → 103 | 0 / 0 | impossible twist frames {'R': 11} | | [ ] |
| RIGHT | RIGHT-1aedde80 | L | 48 → 100 | 0 / 0 | — | 2026-12-08: Make the two fingers point and middle be straighten and crossed at each other. Tucked the pinky and ring finger, and tucked the thumb finger above the two fingers pinky and ring. | [ ] |
| ROOM | ROOM-7818235e | both | 58 → 96 | 38 / 0 | hands overlap 1.5 mm (6 frames) | 2026-12-08: The right dominant hand should be in front of the left hand, make sure the left hand won't passed through the right hand. The motion is correct, but make sure the motion is consistent and natural. If you looked closely on the early frames, the motion of both left and right hand before closing is different. | [ ] |

## 08_SAD-STAY

Sheet: `08_SAD-STAY.png`

| Sign | Take | Hands | Frames | Contact (hand / face) | Auto flags | Notes | OK |
|---|---|---|---|---|---|---|---|
| SAD | SAD-290361e1 | both | 67 → 129 | 0 / 123 | armpit overlap 22 verts | 2026-12-08: Review the hand form of the second gesture of the AFTERNOON is. Then use that form, the motion would be the two hands are align with the mouth, then rotates each hand more like 10 degrees, and make sure each hands are rotating differently or mirrored. After rotating, the hand should move a bit lower down below more like 10 cm. | [ ] |
| SATURDAY | SATURDAY-3658e08e | both | 101 → 145 | 0 / 0 | armpit overlap 29 verts | 2026-12-08: Closed palm and tucked fingers. Make the thumb finger above the four tucked fingers and make sure the fingers won't passed through each other. | [ ] |
| SCHOOL | SCHOOL-eaa38e88 | both | 64 → 136 | 64 / 0 | armpit overlap 25 verts; L wrist accel 43; L wrist twist 13°/frame; L elbow accel 29; hands overlap 2.1 mm (2 frames) | 2026-12-08: Make the two hands flat, and touching each other. More like the sign looks like its clapping elegantly. Make sure both hands touch each other without passing through. | [ ] |
| SEVEN | SEVEN-0eed6afd | R | 58 → 105 | 0 / 0 | — | 2026-12-08: The thumb and the ring finger should be touching. | [ ] |
| SICK | SICK-51b4043e | both | 78 → 144 | 0 / 53 | L wrist accel 15 | 2026-12-08: Make the middle finger of both hands curled even more and it should be touching either forehead or chest depending on which hand is touching that. Make sure the other four fingers are the same in form, not curled but should be straight. | [ ] |
| SIGN | SIGN-99cdd8cb | both | 58 → 103 | 0 / 0 | — | 2026-12-08: Tucked all fingers except the point finger. The motion is already correct. | [ ] |
| SIX | SIX-b1c21521 | R | 58 → 119 | 0 / 0 | — | 2026-12-08: Make the thumb and pinky finger touch each other without passing through. | [ ] |
| SLOW | SLOW-1ff46fd0 | both | 58 → 114 | 41 / 0 | armpit overlap 27 verts; L elbow accel 19; R wrist accel 22; R elbow accel 21 | 2026-12-08: The stationary right hand make it more flat, then the right hand should start moving at the fingers of the left hand then moves to the wrist or the forearm of the left hand. Make sure the hand won't passed each other. Then make the right hand a bit flat. | [ ] |
| SORRY | SORRY-fbeb5f31 | R | 92 → 140 | 0 / 0 | — | 2026-12-08: Tucked the fingers even more, so it would looked like closed palm. The motion is correct. | [ ] |
| STAY | STAY-6cafe94d | both | 66 → 111 | 0 / 0 | armpit overlap 22 verts; L finger in palm 7.2 mm; L finger in finger 3.2 mm; L held shape drift 15.3°; R finger in palm 7.2 mm; R finger in finger 1.8 mm; R held shape drift 13.5° | 2026-12-08: So far its correct. Don't change anything of this sign. | [x] |

## 09_STOP-TODAY

Sheet: `09_STOP-TODAY.png`

| Sign | Take | Hands | Frames | Contact (hand / face) | Auto flags | Notes | OK |
|---|---|---|---|---|---|---|---|
| STOP | STOP-fbb0ea82 | both | 46 → 93 | 4 / 0 | R wrist twist 13°/frame; hands overlap 1.4 mm (1 frames) | 2026-12-08: Make the right hand more flat and straight, the palm should be facing above and straight. | [ ] |
| STUDENT | STUDENT-f1a80c21 | both | 73 → 118 | 10 / 0 | armpit overlap 29 verts; L finger in palm 7.0 mm; L finger in finger 1.9 mm; L held shape drift 70.7°; R finger in palm 6.5 mm; R held shape drift 35.0° | 2026-12-08: Don't change anything to this sign. | [x] |
| SUNDAY | SUNDAY-90143b88 | both | 131 → 174 | 3 / 0 | armpit overlap 24 verts; L wrist accel 28; L elbow accel 19; R wrist accel 61; R elbow accel 45 | 2026-12-08: Make the circling motion smooth and consistent. | [ ] |
| TEACHER | TEACHER-936e3e83 | both | 54 → 112 | 0 / 0 | armpit overlap 30 verts; R wrist accel 16; L held shape drift 10.6° | 2026-12-08: Make the fingers of the second gesture straight. | [ ] |
| TEN | TEN-791f6a57 | R | 120 → 160 | 0 / 0 | R wrist twist 16°/frame | 2026-12-08: The fist should face should face in front, not slightly above. The motion is correct so don't change it. | [ ] |
| THANK_YOU | THANK_YOU-a55460f1 | both | 61 → 133 | 61 / 0 | armpit overlap 27 verts; L wrist twist 16°/frame; L elbow accel 107; R wrist twist 17°/frame; R elbow accel 63; hands overlap 1.5 mm (4 frames) | 2026-12-08: Use the two hand variation. | [ ] |
| THREE | THREE-ce5c859f | R | 109 → 158 | 0 / 0 | R finger in palm 1.4 mm; R finger in finger 1.3 mm; R held shape drift 28.6° | 2026-12-08: This sign is correct, don't change this. | [x] |
| THURSDAY | THURSDAY-6ae8eb53 | R | 82 → 142 | 0 / 0 | — | 2026-12-08: The palm shouldn't be visible in front, meaning the palm should be facing sideways. Then, all the fingers must be tucked in except point and thumb, the thumb should be visible in front, then place the point finger above the thumb. The second gesture, rotate it a bit so it would look straight up front. | [ ] |
| TIRED | TIRED-5ba4be23 | R | 69 → 126 | 0 / 0 | — | 2026-12-08: Rotate the hand in front so we can see all fingers. | [ ] |
| TODAY | TODAY-f980dc58 | both | 54 → 93 | 0 / 0 | armpit overlap 23 verts | 2026-12-08: Tucked all fingers, and make sure everything is consistent on each hand. | [ ] |

## 10_TOMORROW-WEDNESDAY

Sheet: `10_TOMORROW-WEDNESDAY.png`

| Sign | Take | Hands | Frames | Contact (hand / face) | Auto flags | Notes | OK |
|---|---|---|---|---|---|---|---|
| TOMORROW | TOMORROW-a59436ec | R | 71 → 119 | 0 / 39 | — | 2026-12-08: Make the thumb finger touch the lower side of the face. Fix the point finger suddenly opens on the last frames. Meaning, all fingers we're tucked and keep besides the thumb finger. | [ ] |
| TUESDAY | TUESDAY-6d11c2cd | R | 115 → 164 | 0 / 0 | — | 2026-12-08: The two fingers point and thumb we're almost correct, a bit of improvement would be the thumb should be visible in front, then align the point finger on top of the thumb and make sure it won't passed at each other. After that, the palm should be barely visible, meaning the palm is on the side and make sure it is closed besides the point and thumb fingers. | [ ] |
| TWO | TWO-1d8aa736 | R | 123 → 165 | 0 / 0 | — | 2026-12-08: So far its good, just place the thumb in in front of the pinky and ring finger. | [ ] |
| UNDERSTAND | UNDERSTAND-3f646f5b | R | 88 → 143 | 0 / 0 | R finger in palm 7.4 mm; R finger in finger 2.8 mm; R held shape drift 57.0° | 2026-12-08: Rotate the hand, meaning the backhand should be in front. | [ ] |
| UP | UP-11b15a44 | R | 43 → 98 | 0 / 0 | — | 2026-12-08: Make the fingers more stick or compressed. | [ ] |
| WAIT | WAIT-7f827762 | R | 80 → 130 | 0 / 0 | R wrist accel 68; R wrist twist 13°/frame; R elbow accel 69; touch shoulder_front 61 mm off | 2026-12-08: Each of the four fingers should have consistent and similar forms with the other four fingers. While the thumb should be almost perpendicular in form with the four fingers. Place the hand above the shoulders, and the motion would be the thumb is hitting on the shoulder while the form of the fingers are perpendicular. | [ ] |
| WANT | WANT-0d225c30 | both | 57 → 97 | 0 / 0 | armpit overlap 29 verts; L wrist twist 12°/frame; L held shape drift 45.4°; R held shape drift 45.4°; impossible twist frames {'L': 9} | 2026-12-08: Improve how the hand works. The first few frames is the two hands are flatly opened and facing above then the next frames it should almost looks like its closing while maintaining the above facing. | [ ] |
| WATER | WATER-65501474 | R | 68 → 114 | 0 / 55 | — | 2026-12-08: Check closely the hand form of the THREE sign. | [ ] |
| WAVE_GREETING | WAVE_GREETING-8b1f23f5 | R | 90 → 135 | 0 / 0 | R held shape drift 13.7° | 2026-12-08: Don't change anything to this sign. It's already correct. | [x] |
| WEDNESDAY | WEDNESDAY-675342a2 | R | 87 → 133 | 0 / 0 | — | 2026-12-08: Make the pinky and thumb touch each other without passing through. And reduce how many times the hand circles, it should circle around 2-3 times. | [ ] |

## 11_WEEK-WITHOUT

Sheet: `11_WEEK-WITHOUT.png`

| Sign | Take | Hands | Frames | Contact (hand / face) | Auto flags | Notes | OK |
|---|---|---|---|---|---|---|---|
| WEEK | WEEK-497eea23 | both | 57 → 101 | 20 / 0 | armpit overlap 21 verts; R wrist twist 14°/frame; hands overlap 2.1 mm (2 frames) | 2026-12-08: The stationary hand should be flatly facing above, while the other hand I closed palm besides the point finger only. The left hand palm should be facing downwards, but make sure the left hand is always above to the stationary right hand. The motion is correct, just make it more natural especially with the arm twisting and bending unnecessarily. | [ ] |
| WELCOME | WELCOME-82761458 | R | 59 → 104 | 0 / 36 | R wrist twist 16°/frame | 2026-12-08: In side view, make sure the motion looks like semi-circle going from chin to the middle of stomach and chest. | [ ] |
| WHAT | WHAT-b69b6734 | R | 89 → 133 | 0 / 0 | — | 2026-12-08: Tucked and compressed all fingers beside the point finger. Put the thumb finger above the three tucked fingers. | [ ] |
| WHEN | WHEN-66c4fd28 | R | 73 → 121 | 0 / 0 | R wrist twist 14°/frame; R held shape drift 30.3° | 2026-12-08: Use the other variation where the hand on the second gesture looks like the hand form of EATING sign. | [ ] |
| WHERE | WHERE-364df4ef | both | 92 → 164 | 0 / 0 | armpit overlap 25 verts | 2026-12-08: Open palm flatly facing above. Position the hand in front of the in between of stomach and chest. The motion would be moving back in forth side to side with each hand same motion but mirrored. | [ ] |
| WHICH | WHICH-5bc472a3 | both | 97 → 139 | 0 / 0 | — | 2026-12-08: The fingers should be closed besides the thumb. The motion would be above and below back and forth with both hands are separately moving. | [ ] |
| WHO | WHO-8ed960fb | R | 71 → 122 | 0 / 59 | R wrist twist 20°/frame; R finger accel 38; R finger in palm 6.6 mm; R held shape drift 30.8°; impossible twist frames {'R': 1} | 2026-12-08: The first gesture Is okay, improve the transition. The second gesture should look like the EAT sign. | [ ] |
| WHY | WHY-56006938 | R | 72 → 131 | 0 / 33 | R elbow accel 44; R held shape drift 59.6° | 2026-12-08: Rotate the hand even more so that the backhand is visible at the front. The first gesture would be the compressed palm facing to the face should touch the side of the chin. Make sure it won't passed through the head. | [ ] |
| WITH | WITH-14be4794 | both | 57 → 105 | 27 / 0 | armpit overlap 28 verts; hands overlap 1.3 mm (2 frames) | 2026-12-08: The hand for should looked like fist or closed palm with the thumb finger visible. The palm should be facing to the side, then both hands are touching each other. The hand form looks like a "LIKE" but with a bit tucked thumb finger. | [ ] |
| WITHOUT | WITHOUT-3e3689c4 | both | 55 → 117 | 14 / 0 | L wrist twist 13°/frame; L finger accel 37; L held shape drift 38.9°; R held shape drift 34.5° | 2026-12-08: The first gesture should be the same hand form with the "WITH" sign. The second gesture transition is correct, but you can prolong it just a little bit and face it a bit downward. | [ ] |

## 12_WRONG-YESTERDAY

Sheet: `12_WRONG-YESTERDAY.png`

| Sign | Take | Hands | Frames | Contact (hand / face) | Auto flags | Notes | OK |
|---|---|---|---|---|---|---|---|
| WRONG | WRONG-92095890 | R | 78 → 150 | 0 / 13 | — | 2026-12-08: The finger form should be closed to the palm with the thumb on the side. Then the closed palm should face below the chin, then move it side to side by just rotating. | [ ] |
| YES | YES-5b468acb | L | 73 → 137 | 0 / 0 | impossible twist frames {'L': 1} | 2026-12-08: Compress the fingers even more. | [ ] |
| YESTERDAY | YESTERDAY-8b98a9fd | R | 87 → 147 | 0 / 45 | R wrist accel 27; R wrist twist 13°/frame; R finger accel 35; R elbow accel 51; R finger in palm 8.7 mm; R finger in finger 7.5 mm; R held shape drift 17.0° | 2026-12-08: The second gesture after touching the head should rotate even more to downward. Then the position of the hand should be align with the shoulder with the thumb finger hitting the shoulder twice repeatedly. | [ ] |

## 13_A-M

Sheet: `13_A-M.png`

| Sign | Take | Hands | Frames | Contact (hand / face) | Auto flags | Notes | OK |
|---|---|---|---|---|---|---|---|
| A | A-92197eea | R | 45 → 106 | 0 / 0 | — | — | [ ] |
| B | B-773d4101 | R | 116 → 165 | 0 / 0 | — | — | [ ] |
| C | C-5fe58e8f | R | 45 → 105 | 0 / 0 | — | — | [ ] |
| D | D-d9d6a06f | R | 45 → 86 | 0 / 0 | — | — | [ ] |
| E | E-0264daea | R | 87 → 138 | 0 / 0 | — | — | [ ] |
| F | F-1fe7a7e1 | R | 87 → 128 | 0 / 0 | — | — | [ ] |
| G | G-2ee257fb | R | 45 → 91 | 0 / 0 | — | — | [ ] |
| H | H-84df78d6 | R | 51 → 102 | 0 / 0 | — | — | [ ] |
| I | I-16429aa4 | R | 45 → 88 | 0 / 0 | — | — | [ ] |
| J | J-20f5b01c | R | 58 → 111 | 0 / 0 | R wrist twist 15°/frame | — | [ ] |
| K | K-59306697 | R | 44 → 89 | 0 / 0 | — | — | [ ] |
| L | L-311c4bcb | R | 110 → 171 | 0 / 0 | — | — | [ ] |
| M | M-d86d4f21 | R | 58 → 116 | 0 / 0 | — | — | [ ] |

## 14_N-Z

Sheet: `14_N-Z.png`

| Sign | Take | Hands | Frames | Contact (hand / face) | Auto flags | Notes | OK |
|---|---|---|---|---|---|---|---|
| N | N-44b7d41e | R | 45 → 95 | 0 / 0 | — | — | [ ] |
| O | O-45bdb4d8 | R | 45 → 93 | 0 / 0 | R finger in finger 2.8 mm | — | [ ] |
| P | P-38700212 | R | 45 → 110 | 0 / 0 | — | — | [ ] |
| Q | Q-9bccfa60 | R | 45 → 102 | 0 / 0 | — | — | [ ] |
| R | R-b558a225 | R | 45 → 93 | 0 / 0 | — | — | [ ] |
| S | S-e6bed70d | R | 45 → 94 | 0 / 0 | — | — | [ ] |
| T | T-f23788d6 | R | 45 → 86 | 0 / 0 | — | — | [ ] |
| U | U-ededdbbe | R | 79 → 127 | 0 / 0 | — | — | [ ] |
| V | V-f1947f2b | R | 76 → 123 | 0 / 0 | — | — | [ ] |
| W | W-506bad5d | R | 73 → 117 | 0 / 0 | — | — | [ ] |
| X | X-55381178 | R | 79 → 127 | 0 / 0 | R finger in palm 2.3 mm; R held shape drift 14.0° | — | [ ] |
| Y | Y-a058547e | R | 45 → 89 | 0 / 0 | — | — | [ ] |
| Z | Z-f6975472 | R | 45 → 102 | 0 / 0 | — | — | [ ] |
