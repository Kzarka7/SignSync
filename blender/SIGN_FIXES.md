# Sign fixes: owner review of 2026-12-08

The owner reviewed the 113 baked `sign_*` actions (approval sheets + Blender) and wrote a fix note per
sign. **Status: recorded only. No bake, action or mesh has been changed for these notes yet.**
The owner's words are kept verbatim in the appendix and copied into the Notes column of
`renders/retarget/approval/APPROVAL_LIST.md`. This file adds the global rules, the reading of the
vocabulary, what the current pipeline can't do yet, and the open questions.

## Global rules (every sign)

1. **Check every sign from the front and the side.** Approval sheets need a side view, not only body + hand close-up.
2. **Tucked fingers stay tucked:** curled into the palm for the whole sign: no opening/closing, no drifting
   or rotating, and **never passing through the palm or through each other**.
3. **Pointing finger (index) stays straight** unless a note says to curl it (FAST, DONT_UNDERSTAND keeps its curl).
4. **No pass-through:** a hand never goes through the other hand, the other arm or the body. Contact means surfaces touching.
5. **Stationary hand stays stationary:** in two-handed signs the base hand barely moves.
6. **Face spots are positions only:** "imaginary eye / mouth" means placing the hand where it would be. Never add facial features ([[mannequin-no-facial-features]]).
7. **Lead-out goes straight to rest:** no hesitation (GRANDFATHER, GRANDMOTHER).
8. **"Don't change the motion" means it.** Where a note fixes only the handshape or placement, the path and timing stay as baked.

## Vocabulary (how the notes are read)

| Owner's word | Meaning for the rig |
|---|---|
| point finger / pointy finger | index finger |
| tucked / closed palm | finger fully curled into the palm (fist) |
| compressed / stick together / closed (fingers) | fingers side by side with no gaps, not crossing |
| "LIKE" | thumbs-up: fist with the thumb up |
| EAT / EATING form | flattened O: all fingertips touching the thumb tip |
| flat / straight hand | B hand: four fingers straight and together |
| backhand | back of the hand (dorsum) |
| 45° side of the forehead | temple area, between the front and the side of the forehead |
| bump | short touch and release |

## What the pipeline can't do yet (why these notes need new code)

`retarget_landmarks.py` copies everything from one MediaPipe take: handshape per frame, hand orientation,
path and timing. Contact is generic: the nearest landmark pair for hand to hand, and a head-only,
nose-relative spot for the face. The notes need six things it doesn't have:

| Gap | What it needs | Signs (main ones) |
|---|---|---|
| A. Held handshapes | Per-sign handshape presets (per side, per phase) that replace the landmark fingers and stay fixed; finger-to-palm and finger-to-finger collision clamp | ~60 signs: CAN, CANT, COME, CORRECT, DEAF, DOWN, EIGHT, FAMILY, FRIEND, GO, HOW, NEED, NINE, NO, ONE, RIGHT, SATURDAY, SEVEN, SIGN, SIX, SORRY, TODAY, TOMORROW, TWO, UP, WHAT, WITH, YES, … |
| B. Named body spots | Contact spots on the avatar (forehead centre, forehead 45° side, eye level, ear, chin, under the chin, side of chin, lower face side, mouth, shoulder top, chest centre) and per-sign targets | BOY, DEAF, DONT_KNOW, DONT_UNDERSTAND, FATHER, FINE, FRIEND, HEARING, HELLO, KNOW, LEARN, MOTHER, NOT_FINE, PLEASE, SAD, TOMORROW, WAIT, WHY, YESTERDAY |
| C. Hand-to-hand contact spec | Which part touches which (fingertips on palm, not wrist), which hand stays on top, hold after contact, never through | AGAIN, BAD, CANT, CORRECT, DAY, FAMILY, GOOD, HELP, MONEY, NAME, NUMBER, ROOM, SCHOOL, SLOW, WEEK, WITH |
| D. Motion edits | Repetition count (taps, circles), alternating / mirrored two-hand motion, amplitude, speed, small reaction wobble, lower/move the signing spot, side-view arc, cut lead-out hesitation | CANT, COMMUNICATION, EAT, FATHER, FINE, FRIDAY, GRANDFATHER, GRANDMOTHER, HARD_OF_HEARING, HELLO, HELP, KNOW, MAYBE, MONDAY, MOTHER, SAD, SUNDAY, WEDNESDAY, WELCOME, WHERE, WHICH, WRONG, YESTERDAY |
| E. Orientation offsets | Per-hand palm rotation offsets (more up, sideways, backhand to front, fist facing front) | AGAIN, DRINK, GOOD_AFTERNOON/EVENING/MORNING, HELLO, STOP, THURSDAY, TIRED, TEN, TUESDAY, UNDERSTAND, WHY, WITHOUT |
| F. Arm fixes | Copy one arm's motion mirrored onto the other; stop extra elbow bend / forearm twist | HAPPY, PERSON, WEEK, HARD_OF_HEARING (start) |

Plus **G. Variant or re-authored signs**, where the take shows another variant or the wrong sign: CORRECT
("everything is wrong"), DAY, FAST (other variant), THANK_YOU (two-hand variant), WHEN (EAT-form variant),
PARENTS (handshape like FATHER/MOTHER). Options per sign: find a take of the right variant (P4 reference
first), or key the sign by hand on the rig from the note.

## Signs by kind of fix

- **Approved, don't touch:** FIVE, FOUR, THREE, STAY, STUDENT, WAVE_GREETING.
- **No notes (unchanged):** IX-1, IX-2, IX-3, POSS-1, POSS-2, POSS-3.
- **Handshape only, motion kept:** CAN, COME, DOWN, EIGHT, GO (+ mirror the finger rotation of the right on the left), HOW, NEED, NINE, NO, ONE, SEVEN, SIGN, SIX, SORRY, TWO, UP, YES, WHAT, SATURDAY, RIGHT, WATER (THREE form), TEACHER (2nd gesture straight), TODAY, NUMBER, SICK, HAVE, PARENTS.
- **Placement / orientation, motion kept:** BOY, DONT_KNOW, DONT_UNDERSTAND, GIRL (no extra roll after the head), GOOD_AFTERNOON / GOOD_MORNING (1st gesture), HEARING, PLEASE, STOP, TEN, TIRED, UNDERSTAND.
- **Handshape + placement/orientation:** FRIEND, THURSDAY, TUESDAY, TOMORROW, WHY, WITH, GOOD_EVENING.
- **Contact (no pass-through):** AGAIN, BAD, CANT, GOOD, HELP, MONEY, NAME, ROOM, SCHOOL, SLOW, WEEK, FAMILY.
- **Motion changes:** COMMUNICATION, EAT, FATHER, FINE, MOTHER, NOT_FINE, FRIDAY, WEDNESDAY, MONDAY, SUNDAY, GRANDFATHER, GRANDMOTHER, HAPPY, HARD_OF_HEARING, HELLO, KNOW, LEARN, MAYBE, WHICH, WHERE, WRONG, WELCOME, SAD, WANT, WAIT, WHO, WITHOUT, YESTERDAY, PERSON, DRINK, LEFT (rest to sign transition), DEAF.
- **Re-author / other variant:** CORRECT, DAY, FAST, THANK_YOU, WHEN.

## Proposed order (no code yet)

1. **Override layer:** a per-sign override file read by `bake_sample` after the landmark solve and
   before keying: handshape per side and phase, orientation offsets, location offsets, contact spec,
   motion edits, variant source. Signs without an entry bake exactly as now.
   *Done when:* re-baking an approved sign with no entry gives identical keys.
2. **Handshape library + finger collision:** presets (fist, index point, thumbs-up, flat B, flattened O,
   F, H/U, crossed R, number shapes 1–10, open 5 with thumb apart, C/cup, bent B), held per phase,
   with a clamp that stops fingers going into the palm or each other.
   *Done when:* tucked fingers have no penetration and don't move during a held phase, on every sign.
3. **Body contact spots** on the avatar and per-sign targets (B), then the hand-to-hand spec (C).
4. **Motion edits** (D), **orientation offsets** (E) and **arm fixes** (F).
5. **Variant signs** (G): screen takes for the right variant; key by hand where none exists.
6. **Review:** approval sheets with front + side; the owner ticks OK in `APPROVAL_LIST.md`; GLB re-export.

Work goes sign by sign through the list above, starting with the global handshape/collision fix,
because most notes depend on it.

## Open questions for the owner

1. **Left/right: answered 2026-12-08: the avatar's own hands** (avatar's right = `.R` bones, on screen left
   in the front view). So HELP: right hand flat and stationary, left hand thumbs-up bumps it; BAD, CANT, WEEK:
   right hand stationary, left hand moves. Two notes still contradict themselves under any reading and are
   checked against the render before fixing: SLOW ("stationary right hand", then "the right hand should start
   moving at the fingers of the left hand") and HAPPY ("the arm on the left hand looks like it bends", then
   "apply [the left arm] to the right arm").
   Follow-up answer: notes are applied **by role** (moving hand vs base); no sign swaps hands. HAPPY and
   PERSON: fix the right arm by mirroring the left.
2. **SAD:** answered: GOOD_AFTERNOON's second-gesture form (flat, fingers together, slightly bent knuckles).
3. **FAST, THANK_YOU, WHEN (and CORRECT, DAY):** answered: keyframe from the notes.

The per-sign implementation plan is in [SIGN_FIX_PLAN.md](SIGN_FIX_PLAN.md).

## Appendix: owner's notes (verbatim, 2026-12-08)

General: "Check every signs from front and side view. From what I meant on tucking fingers, make sure the finger won't passed through inside the hand."

- **AGAIN** – The right hand that goes to the left open palm is missed, if you looked closely the fingers of the right hand are going to the wrist instead of the open palm. Then the left hand open palm must be raised/rotate a bit upward so that in the camera we can barely see the palm of the left hand and make sure it is straight along the wrist.
- **BAD** – The sign motion is correct, but the left hand passes to the stand by right hand. The fix would be the left hand won't pass through the right hand, then after rotating the left hand it should be quick enough that once it rotates the open palm would face to the front.
- **BOY** – The sign is correct, but the position where it signs should be a bit lowered align with the imaginary eye, but don't add eye just the position that it would align with it.
- **CAN** – The sign or hand motion is correct, but the fingers should always be tucked in and not moving or opening and closing.
- **CANT** – Everything is correct, but you can add more detail with the stationary right hand, once the left point finger hits with the stationary right point finger, the right point finger should wobble just a little bit that it would feel like both fingers touched, don't overly do it. Then the other fingers should be tucked in cleanly, since some of the fingers gets opened or moved for a bit.
- **COME** – Improvement, fingers trucked in besides the point finger. Make sure the point finger is always straight, if you looked closely once the finger is near to the chest the finger is curled just a little bit.
- **COMMUNICATION** – The hand and finger form visually is already correct, only the motion is barely moving. The fix would be each hand would go back and forth but make sure they're not moving the at the same time, one hand is in front the other hand is close to the chin, then both hand is moving back and forth.
- **CORRECT** – Everything is wrong. First is hand and finger form, all fingers are tucked in for both hands except for the pointy finger, so the form would looked like its pointing. Then dominant hand should be above to the non-dominant hand meaning both hands are touching. Let's say the dominant hand is right hand, the right hand should point to the left and the left hand should point to the right. The motion would be the non-dominant hand is stationary and the dominant hand would bump above the non-dominant hand and should stay above. Make sure all fingers are tucked in and not opening and closing except the point finger.
- **DAY** – Its wrong. The fix would be the non-dominant hand would be stationary and it should pose like a straight L align with the chest or it should curved at 45 angles and the hand should be a bit open or close, or to be exact close hand but you can see its open a bit. Then, the dominant hand should be pointing above then twist it so it would rest above the non-dominant hand or meaning the dominant hand is pointing above then after moving it should point to the left side (if dominant hand is right hand) align with the non-dominant hand.
- **DEAF** – All fingers must be tucked in except point finger. The finger is pointed to the chin first, then would point to the ear. When pointing to chin and ear, it should touch or super close to the part. Make the motion be natural and the hand shouldn't passed through the body.
- **DONT_KNOW** – Its almost perfect. A bit improvement should be all the four fingers except the thumb would be super closed to the 45 degree side of the forehead. Don't change the motion.
- **DONT_UNDERSTAND** – Good enough. The fingers should be tucked in besides the point finger, the point finger should touched 45 degree side of the fore head, should be not in front of the forehead. Don't change the curl of the point finger, its already correct.
- **DOWN** – So far everything is good. Bit improvement would be the thumb and the other fingers should touch, don't include the point finger and it should stay pointing above. Don't change the motion.
- **DRINK** – The motion is good, but it's a bit wobbly. Curl the fingers a bit so that it should looked like its holding a cup, then rotate the hand a bit more so we can see the imaginary mouth.
- **EAT** – All the fingers should be touching, then its moving a bit back and forth so that it would look like its eating.
- **EIGHT** – The thumb and middle finger should touched.
- **FAMILY** – If you review how to model signs this, the hand form should stay the same in front and after moving, meaning the thumb and point finger should always touched. The three fingers middle, ring, and pinky should stick together it should be touching without fingers passing through each other. Then after circling and rotating, both hand should be touching and straight.
- **FAST** – Let's do the other variation. All fingers are tucked except the point finger, and curl the point finger. The motion would be rocking it to the front back and forth.
- **FATHER** – The thumb looks like a broken finger, make sure all fingers are straight or a slightest bit of curl. Then the point of the thumb finger should touch the center of the forehead and move the hand back in forth to the front, meaning the hand is touching and releasing on the forehead.
- **FINE** – Same with the father, from what it looks like the hand are not straight. Please do follow everything on the father.
- **FIVE** – No corrections.
- **FOUR** – No corrections
- **FRIDAY** – The thumb and point finger should be touching. Then the hand should only circle for about 2-3 times. So far the motion is correct.
- **FRIEND** – Tuck the fingers more except the point finger. Then place the hand in front center of the chest.
- **GIRL** – Don't rotate the hand more after it passes to the head. If you looked closely after it touches to the head, then it would rotate more making the palm visible.
- **GO** – The motion is correct. All the fingers must be tucked in or close besides the point finger. Replace how to finger rotates on the right hand, make sure its mirrored on the left.
- **GOOD** – The motion is good, just make the hand won't passed through the stationary hand.
- **GOOD_AFTERNOON** – The first sign is pointing a bit above, make sure its pointing on front with the first gesture that should looked like "LIKE". Don't change the transition to the second gesture.
- **GOOD_EVENING** – The first gesture follow the GOOD_AFTERNOON. The second gesture should transition the same way as GOOD_AFTERNOON, but with thumb and the other fingers are touching, it should looked like an O with the shape of OVAL, then make it so that it would face in the front.
- **GOOD_MORNING** – Follow the first gesture with the GOOD_AFTERNOON. The second gesture is already okay.
- **GRANDFATHER** – Just make the motion more natural and stable. If you looked closely after it sign, the hand looks like going to rest but hesitates then proceeds to rest, cut this part.
- **GRANDMOTHER** – Make the motion more natural and stable. If you looked closely after it sign, the hand looks like going to rest but hesitates then proceeds to rest, cut this part.
- **HAPPY** – The arm on the left hand looks like it bends, follow the armature motion on the left arm and apply it to the right arm. Create a bit distancing on both hands, make the right hand a bit distanced to the right. The motion is good, but when signing you can rotate the hand a bit so that it would look like breathing fresh air.
- **HARD_OF_HEARING** – On the first few frames the arm is slightly above and it looks like it bends then suddenly lowered, make sure it never went above more so we the model can sign in a one swift motion. Then when signing the hand placement should be a bit lowered to the chest more like 1 cm lowered, then make sure the fingers are tucked in besides point and middle finger. Then the two fingers that aren't tucked in should've motion the same as cutting. Pointing to left, then the two fingers cut, pointing to right, the two fingers cut.
- **HAVE** – The fingers should be straight perpendicular with the four fingers pointing to the chest, then the thumb is already good. Make sure all the four fingers have similar form and gesture.
- **HEARING** – Hand placement only, make sure it near and align to the ears. Don't change the motion or anything just hand placement or positioning.
- **HELLO** – The thumb finger should be tucked in, rotate a bit the palm so we can reduce how we see the palm more. Then make the motion a bit quicker, more like once it reaches to the forehead it suddenly did a quick sign.
- **HELP** – The right hand stationary is already okay, only the left hand should looked like "LIKE" and point in front. Then the left hand should bump one time to the stationary right hand, after bumping the right hand should stay.
- **HOW** – Keep the four fingers on both hands tucked in, if you look closely the finger is rotating anywhere. The motion is correct make sure you keep the fingers tucked so that it won't close and open all of a sudden.
- **KNOW** – Make sure the hand touches the forehead, and taps it twice. The motion and hand form is correct.
- **LEARN** – The right hand should have open fingers at first, then all the fingers were suddenly closed it should looked like it grabs something. After that, make sure all fingers touching the forehead, the hand or fingers form should look the same as EAT sign.
- **LEFT** – Improved how the sign transitions from REST to SIGN
- **MAYBE** – Make the hand flat upside down pointing above. Then the hand should move above and below separately.
- **MONDAY** – Make the thumb finger shouldn't passed through the hand, then tucked the thumb finger in between the gap of the pinky and ring finger. Circle the hand a bit more, if you look closely on the motion the hand looks like its barely moving or circling.
- **MONEY** – The first form of the left hand is good, but it suddenly moves a bit. Make sure the left hand is stationary and barely moving. Then all the fingers of the right hand is all touching, and bumping to the stationary left hand.
- **MOTHER** – Spread the fingers just a little bit, like 5-10mm, but make sure the thumb is separate even more. After that, the motion would be the thumb is hitting on the chin 1-2 times back and forth. If sign correctly it should look like FATHER and FINE with the only thing hitting is the chin.
- **NAME** – Tucked all three fingers besides the point and middle finger, make sure the two fingers that weren't tucked are touching each other. The motion would be the same as CAN'T but it shouldn't passed, and once the fingers of both hands touch it should stay the same. For additional info, the other hand would be stationary and the other hand would initiate the motion.
- **NEED** – The motion and hand form is correct, just tucked the fingers except the point finger.
- **NINE** – Make the point and thumb touched. Then reduce the gap of the three fingers so that it would look like its sticking together.
- **NO** – Improve how the fingers look, so far the motions are correct.
- **NOT_FINE** – On the first gesture, make the thumb touches the bottom of the chin. After that, the transition is correct but make the fingers spread a bit more especially with the thumb finger. You can follow how the motion on the second gesture works on the signs FATHER, MOTHER, and FINE. Since this is the four sign that has similar gesture.
- **NUMBER** – Make sure all the fingers on each hand is stick closely before touching each other's hand.
- **ONE** – Improve the tucked in fingers.
- **PARENTS** – The hand form is wrong, the motion is correct. The hand more should be similar to FATHER, and MOTHER.
- **PERSON** – The motion is correct. Don't make the arm of the right hand bend more, make it the same way how the left hand moves and apply it to the right hand. Angle how it sign to be in front, instead of a bit to the side.
- **PLEASE** – Everything is correct. Just make the palm a bit closer to the chest without the hand passing through the chest.
- **RIGHT** – Make the two fingers point and middle be straighten and crossed at each other. Tucked the pinky and ring finger, and tucked the thumb finger above the two fingers pinky and ring.
- **ROOM** – The right dominant hand should be in front of the left hand, make sure the left hand won't passed through the right hand. The motion is correct, but make sure the motion is consistent and natural. If you looked closely on the early frames, the motion of both left and right hand before closing is different.
- **SAD** – Review the hand form of the second gesture of the AFTERNOON is. Then use that form, the motion would be the two hands are align with the mouth, then rotates each hand more like 10 degrees, and make sure each hands are rotating differently or mirrored. After rotating, the hand should move a bit lower down below more like 10 cm.
- **SATURDAY** – Closed palm and tucked fingers. Make the thumb finger above the four tucked fingers and make sure the fingers won't passed through each other.
- **SCHOOL** – Make the two hands flat, and touching each other. More like the sign looks like its clapping elegantly. Make sure both hands touch each other without passing through.
- **SEVEN** – The thumb and the ring finger should be touching.
- **SICK** – Make the middle finger of both hands curled even more and it should be touching either forehead or chest depending on which hand is touching that. Make sure the other four fingers are the same in form, not curled but should be straight.
- **SIGN** – Tucked all fingers except the point finger. The motion is already correct.
- **SIX** – Make the thumb and pinky finger touch each other without passing through.
- **SLOW** – The stationary right hand make it more flat, then the right hand should start moving at the fingers of the left hand then moves to the wrist or the forearm of the left hand. Make sure the hand won't passed each other. Then make the right hand a bit flat.
- **SORRY** – Tucked the fingers even more, so it would looked like closed palm. The motion is correct.
- **STAY** – So far its correct. Don't change anything of this sign.
- **STOP** – Make the right hand more flat and straight, the palm should be facing above and straight.
- **STUDENT** – Don't change anything to this sign.
- **SUNDAY** – Make the circling motion smooth and consistent.
- **TEACHER** – Make the fingers of the second gesture straight.
- **TEN** – The fist should face should face in front, not slightly above. The motion is correct so don't change it.
- **THANK_YOU** – Use the two hand variation.
- **THREE** – This sign is correct, don't change this.
- **THURSDAY** – The palm shouldn't be visible in front, meaning the palm should be facing sideways. Then, all the fingers must be tucked in except point and thumb, the thumb should be visible in front, then place the point finger above the thumb. The second gesture, rotate it a bit so it would look straight up front.
- **TIRED** – Rotate the hand in front so we can see all fingers.
- **TODAY** – Tucked all fingers, and make sure everything is consistent on each hand.
- **TOMORROW** – Make the thumb finger touch the lower side of the face. Fix the point finger suddenly opens on the last frames. Meaning, all fingers we're tucked and keep besides the thumb finger.
- **TUESDAY** – The two fingers point and thumb we're almost correct, a bit of improvement would be the thumb should be visible in front, then align the point finger on top of the thumb and make sure it won't passed at each other. After that, the palm should be barely visible, meaning the palm is on the side and make sure it is closed besides the point and thumb fingers.
- **TWO** – So far its good, just place the thumb in in front of the pinky and ring finger.
- **UNDERSTAND** – Rotate the hand, meaning the backhand should be in front.
- **UP** – Make the fingers more stick or compressed.
- **WAIT** – Each of the four fingers should have consistent and similar forms with the other four fingers. While the thumb should be almost perpendicular in form with the four fingers. Place the hand above the shoulders, and the motion would be the thumb is hitting on the shoulder while the form of the fingers are perpendicular.
- **WANT** – Improve how the hand works. The first few frames is the two hands are flatly opened and facing above then the next frames it should almost looks like its closing while maintaining the above facing.
- **WATER** – Check closely the hand form of the THREE sign.
- **WAVE_GREETING** – Don't change anything to this sign. It's already correct.
- **WEDNESDAY** – Make the pinky and thumb touch each other without passing through. And reduce how many times the hand circles, it should circle around 2-3 times.
- **WEEK** – The stationary hand should be flatly facing above, while the other hand I closed palm besides the point finger only. The left hand palm should be facing downwards, but make sure the left hand is always above to the stationary right hand. The motion is correct, just make it more natural especially with the arm twisting and bending unnecessarily.
- **WELCOME** – In side view, make sure the motion looks like semi-circle going from chin to the middle of stomach and chest.
- **WHAT** – Tucked and compressed all fingers beside the point finger. Put the thumb finger above the three tucked fingers.
- **WHEN** – Use the other variation where the hand on the second gesture looks like the hand form of EATING sign.
- **WHERE** – Open palm flatly facing above. Position the hand in front of the in between of stomach and chest. The motion would be moving back in forth side to side with each hand same motion but mirrored.
- **WHICH** – The fingers should be closed besides the thumb. The motion would be above and below back and forth with both hands are separately moving.
- **WHO** – The first gesture Is okay, improve the transition. The second gesture should look like the EAT sign.
- **WHY** – Rotate the hand even more so that the backhand is visible at the front. The first gesture would be the compressed palm facing to the face should touch the side of the chin. Make sure it won't passed through the head.
- **WITH** – The hand for should looked like fist or closed palm with the thumb finger visible. The palm should be facing to the side, then both hands are touching each other. The hand form looks like a "LIKE" but with a bit tucked thumb finger.
- **WITHOUT** – The first gesture should be the same hand form with the "WITH" sign. The second gesture transition is correct, but you can prolong it just a little bit and face it a bit downward.
- **WRONG** – The finger form should be closed to the palm with the thumb on the side. Then the closed palm should face below the chin, then move it side to side by just rotating.
- **YES** – Compress the fingers even more.
- **YESTERDAY** – The second gesture after touching the head should rotate even more to downward. Then the position of the hand should be align with the shoulder with the thumb finger hitting the shoulder twice repeatedly.
