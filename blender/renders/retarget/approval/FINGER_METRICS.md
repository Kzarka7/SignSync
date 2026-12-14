# Finger metrics

Per active hand: finger inside the palm (mm), finger inside another finger (mm, with the
deepest pair), held-shape drift (largest finger-joint movement inside a gesture, deg; lead-in/out
left out) and the number of handshape changes. Flags: penetration > 1 mm, drift > 10 deg.
Made by `motion_metrics.finger_table` (SIGN_FIX_PLAN.md stage 1).

Frames are action frames (@f); "lead" marks a value inside the lead-in/out. Lead unknown (source
sample moved since the bake): drift is measured over the whole action.

| Sign | Hand | Lead in/out | Palm mm | Finger mm | Deepest pair | Drift deg | Changes | Flags |
|---|---|---|---|---|---|---|---|---|
| A | R | 29 / 32 | 0 | 0 |  | 0 | 0 | — |
| AGAIN | L | 20 / 27 | 0 | 0 |  | 0 | 0 | — |
| AGAIN | R | 20 / 27 | 5.9 @f64 (thumb_02.R) | 4.4 @f81 | ring_01.R in middle_01.R | 67.8 (21-90 middle_01.R) | 0 | palm, fingers, drift |
| B | R | 25 / 24 | 0 | 0 |  | 0 | 0 | — |
| BAD | L | 24 / 21 | 0 | 0 |  | 0 | 0 | — |
| BAD | R | 24 / 21 | 0 | 0 |  | 0 | 0 | — |
| BOY | R | 36 / 36 | 5.9 @f73 (thumb_02.R) | 1.6 @f72 | ring_01.R in middle_01.R | 19.6 (37-93 pinky_01.R) | 0 | palm, fingers, drift |
| C | R | 35 / 25 | 0 | 0 |  | 0 | 0 | — |
| CAN | L | 19 / 19 | 0 | 0 |  | 0 | 0 | — |
| CAN | R | 19 / 19 | 0 | 0 |  | 0 | 0 | — |
| CANT | L | 20 / 18 | 0 | 0 |  | 0 | 0 | — |
| CANT | R | 20 / 18 | 0 | 0 |  | 0 | 0 | — |
| COME | L | 25 / 22 | 0 | 0 |  | 0 | 0 | — |
| COME | R | 25 / 22 | 0 | 0 |  | 0 | 0 | — |
| COMMUNICATION | L | 35 / 36 | 0 | 0 |  | 0 | 0 | — |
| COMMUNICATION | R | 35 / 36 | 0 | 0 |  | 0 | 0 | — |
| CORRECT | L | 36 / 36 | 0 | 0 |  | 0 | 0 | — |
| CORRECT | R | 36 / 36 | 0 | 0 |  | 0 | 0 | — |
| D | R | 21 / 20 | 0 | 0.5 @f19 lead | thumb_03.R in middle_03.R | 0.5 (22-66 thumb_01.R) | 0 | — |
| DAY | L | 36 / 36 | 0 | 0 |  | 0 | 0 | — |
| DAY | R | 36 / 36 | 0 | 0 |  | 0 | 0 | — |
| DEAF | R | 19 / 25 | 0 | 0 |  | 0 | 0 | — |
| DONT_KNOW | R | 36 / 31 | 0 | 0 |  | 0 | 0 | — |
| DONT_UNDERSTAND | R | 29 / 23 | 0 | 0 |  | 29.4 (30-85 index_01.R) | 1 | drift |
| DOWN | R | 27 / 21 | 0 | 0.7 @f24 lead | thumb_03.R in middle_03.R | 0.5 (28-70 thumb_01.R) | 0 | — |
| DRINK | R | 23 / 26 | 0 | 0 |  | 0 | 0 | — |
| E | R | 26 / 25 | 0 | 0 |  | 0 | 0 | — |
| EAT | R | 22 / 24 | 0 | 0.7 @f81 lead | thumb_03.R in index_03.R | 0.2 (23-80 thumb_01.R) | 0 | — |
| EIGHT | R | 22 / 24 | 0 | 1.0 @f20 lead | thumb_03.R in middle_03.R | 0.6 (23-164 thumb_01.R) | 0 | — |
| F | R | 20 / 21 | 0 | 0 |  | 0.1 (21-107 thumb_02.R) | 0 | — |
| FAMILY | L | 24 / 24 | 0 | 0 |  | 0.1 (25-97 thumb_01.L) | 0 | — |
| FAMILY | R | 24 / 24 | 0 | 0 |  | 0.1 (25-97 thumb_01.R) | 0 | — |
| FAST | R | 36 / 36 | 3.4 @f118 lead (thumb_02.R) | 0 |  | 0 | 0 | palm |
| FATHER | R | 30 / 36 | 0 | 0 |  | 0 | 0 | — |
| FINE | R | 24 / 19 | 0 | 0 |  | 0 | 0 | — |
| FIVE | R | 23 / 21 | 0 | 0 |  | 21.0 (30-153 thumb_03.R) | 1 | drift |
| FOUR | R | 20 / 20 | 11.2 @f90 (thumb_02.R) | 0 |  | 40.2 (31-127 thumb_02.R) | 1 | palm, drift |
| FRIDAY | R | 22 / 19 | 0 | 0 |  | 0.1 (23-129 thumb_02.R) | 0 | — |
| FRIEND | L | 36 / 36 | 0 | 0 |  | 0 | 0 | — |
| FRIEND | R | 36 / 36 | 0 | 0 |  | 0 | 0 | — |
| G | R | 22 / 24 | 0 | 0 |  | 0 | 0 | — |
| GIRL | R | 24 / 23 | 26.3 @f13 lead (middle_03.R) | 11.0 @f36 | middle_02.R in ring_01.R | 30.3 (25-55 ring_01.R) | 1 | palm, fingers, drift |
| GO | L | 23 / 23 | 0 | 0 |  | 0 | 0 | — |
| GO | R | 23 / 23 | 0 | 0 |  | 0 | 0 | — |
| GOOD | L | 23 / 22 | 0 | 0 |  | 0 | 0 | — |
| GOOD | R | 23 / 22 | 0 | 0 |  | 0 | 0 | — |
| GOOD_AFTERNOON | R | 21 / 21 | 0 | 2.0 @f65 | ring_01.R in middle_01.R | 68.9 (22-64 index_02.R) | 1 | fingers, drift |
| GOOD_EVENING | R | 20 / 21 | 0 | 1.9 @f104 lead | index_03.R in thumb_03.R | 24.7 (39-99 pinky_01.R) | 1 | fingers, drift |
| GOOD_MORNING | R | 22 / 23 | 0 | 2.6 @f58 | index_01.R in middle_01.R | 16.4 (58-68 pinky_03.R) | 2 | fingers, drift |
| GRANDFATHER | R | 31 / 30 | 7.0 @f32 (middle_03.R) | 2.7 @f41 | pinky_01.R in ring_01.R | 59.3 (64-77 index_02.R) | 2 | palm, fingers, drift |
| GRANDMOTHER | R | 36 / 27 | 0.8 @f89 (thumb_02.R) | 1.9 @f44 | index_01.R in middle_01.R | 79.3 (73-100 pinky_02.R) | 3 | fingers, drift |
| H | R | 25 / 26 | 0 | 0 |  | 0 | 0 | — |
| HAPPY | L | 36 / 36 | 0 | 0 |  | 0 | 0 | — |
| HAPPY | R | 36 / 36 | 0 | 0 |  | 0 | 0 | — |
| HARD_OF_HEARING | R | 36 / 36 | 0 | 0 |  | 12.4 (37-87 index_01.R) | 0 | drift |
| HAVE | L | 19 / 19 | 0 | 0 |  | 9.0 (20-76 thumb_01.L) | 0 | — |
| HAVE | R | 19 / 19 | 0 | 0 |  | 5.2 (20-76 thumb_03.R) | 0 | — |
| HEARING | R | 36 / 36 | 6.2 @f70 (thumb_02.R) | 1.1 @f89 | ring_01.R in middle_01.R | 36.0 (37-97 pinky_01.R) | 0 | palm, fingers, drift |
| HELLO | R | 31 / 28 | 0 | 0 |  | 0 | 0 | — |
| HELP | L | 36 / 36 | 0 | 0 |  | 0 | 0 | — |
| HELP | R | 36 / 36 | 0 | 0 |  | 0 | 0 | — |
| HOW | L | 23 / 24 | 0 | 0 |  | 0 | 0 | — |
| HOW | R | 23 / 24 | 0 | 0 |  | 0 | 0 | — |
| I | R | 21 / 22 | 0 | 0 |  | 0 | 0 | — |
| IX-1 | R | 20 / 19 | 0 | 0 |  | 0 | 0 | — |
| IX-1pl | R | 22 / 26 | 0 | 0 |  | 0 | 0 | — |
| IX-2 | R | 21 / 20 | 0 | 0 |  | 0 | 0 | — |
| IX-2pl | R | 20 / 25 | 0 | 0 |  | 0 | 0 | — |
| IX-3 | R | 32 / 25 | 0 | 0 |  | 0 | 0 | — |
| IX-3pl | R | 20 / 25 | 0 | 0 |  | 0 | 0 | — |
| J | R | 31 / 22 | 0 | 0 |  | 0 | 0 | — |
| K | R | 21 / 24 | 0 | 0 |  | 0 | 0 | — |
| KNOW | R | 30 / 30 | 0 | 0 |  | 0 | 0 | — |
| L | R | 25 / 36 | 0 | 0 |  | 0 | 0 | — |
| LEARN | L | 23 / 30 | 0 | 0 |  | 0 | 0 | — |
| LEARN | R | 23 / 30 | 0 | 0.7 @f60 | thumb_03.R in index_03.R | 0.3 (37-61 thumb_01.R) | 1 | — |
| LEFT | R | 25 / 25 | 0 | 2.7 @f31 | pinky_01.R in ring_01.R | 15.8 (26-55 pinky_01.R) | 0 | fingers, drift |
| M | R | 34 / 24 | 0 | 0 |  | 0 | 0 | — |
| MAYBE | L | 36 / 22 | 0 | 0 |  | 0 | 0 | — |
| MAYBE | R | 36 / 22 | 0 | 0 |  | 0 | 0 | — |
| MONDAY | R | 23 / 36 | 0 | 0 |  | 0 | 0 | — |
| MONEY | L | 36 / 36 | 0 | 0 |  | 0 | 0 | — |
| MONEY | R | 36 / 36 | 0 | 0.5 @f98 | thumb_03.R in index_03.R | 0.4 (37-99 thumb_01.R) | 0 | — |
| MOTHER | L | 24 / 36 | 0 | 0 |  | 0 | 0 | — |
| N | R | 25 / 25 | 0 | 0 |  | 0 | 0 | — |
| NAME | L | 22 / 21 | 0 | 0 |  | 0 | 0 | — |
| NAME | R | 22 / 21 | 0 | 0 |  | 0 | 0 | — |
| NEED | R | 20 / 20 | 0 | 0 |  | 0 | 0 | — |
| NINE | R | 27 / 23 | 0 | 0 |  | 0.1 (28-177 thumb_02.R) | 0 | — |
| NO | R | 24 / 27 | 0 | 0 |  | 46.4 (46-59 thumb_01.R) | 3 | drift |
| NOT_FINE | R | 25 / 20 | 8.8 @f62 (middle_02.R) | 8.7 @f58 | middle_01.R in index_01.R | 25.1 (26-71 index_01.R) | 1 | palm, fingers, drift |
| NUMBER | L | 20 / 19 | 0 | 0.5 @f23 | thumb_03.L in index_03.L | 0.9 (21-74 thumb_01.L) | 0 | — |
| NUMBER | R | 20 / 19 | 0 | 0.5 @f72 | thumb_03.R in index_03.R | 0.9 (21-74 thumb_01.R) | 0 | — |
| O | R | 24 / 24 | 0 | 2.8 @f75 lead | index_03.R in thumb_03.R | 0 | 0 | fingers |
| ONE | R | 22 / 21 | 0 | 0 |  | 0 | 0 | — |
| P | R | 29 / 36 | 0 | 0 |  | 0 | 0 | — |
| PARENTS | R | 31 / 24 | 0 | 0 |  | 0 | 0 | — |
| PERSON | L | 19 / 18 | 0 | 0 |  | 0 | 0 | — |
| PERSON | R | 19 / 18 | 0 | 0 |  | 0 | 0 | — |
| PLEASE | R | 23 / 23 | 0 | 0 |  | 0 | 0 | — |
| POSS-1 | R | 21 / 21 | 0 | 0 |  | 0 | 0 | — |
| POSS-1pl | R | 18 / 24 | 0 | 0 |  | 0 | 0 | — |
| POSS-2 | R | 19 / 18 | 0 | 0 |  | 0 | 0 | — |
| POSS-2pl | R | 24 / 30 | 0 | 0 |  | 0 | 0 | — |
| POSS-3 | R | 25 / 26 | 0 | 0 |  | 0 | 0 | — |
| POSS-3pl | R | 28 / 30 | 0 | 0 |  | 0 | 0 | — |
| Q | R | 31 / 26 | 0 | 0 |  | 0 | 0 | — |
| R | R | 24 / 24 | 0 | 0 |  | 0 | 0 | — |
| RIGHT | L | 24 / 28 | 0 | 0 |  | 0 | 0 | — |
| ROOM | L | 19 / 19 | 0 | 0 |  | 0 | 0 | — |
| ROOM | R | 19 / 19 | 0 | 0 |  | 0 | 0 | — |
| S | R | 25 / 24 | 0 | 0 |  | 0 | 0 | — |
| SAD | L | 36 / 26 | 0 | 0 |  | 0 | 0 | — |
| SAD | R | 36 / 26 | 0 | 0 |  | 0 | 0 | — |
| SATURDAY | L | 21 / 23 | 0 | 0 |  | 0 | 0 | — |
| SATURDAY | R | 21 / 23 | 0 | 0 |  | 0 | 0 | — |
| SCHOOL | L | 36 / 36 | 0 | 0 |  | 0 | 0 | — |
| SCHOOL | R | 36 / 36 | 0 | 0 |  | 0 | 0 | — |
| SEVEN | R | 23 / 24 | 0 | 0 |  | 0 | 0 | — |
| SICK | L | 36 / 30 | 0 | 0 |  | 0 | 0 | — |
| SICK | R | 36 / 30 | 0 | 0 |  | 0 | 0 | — |
| SIGN | L | 24 / 21 | 0 | 0 |  | 0 | 0 | — |
| SIGN | R | 24 / 21 | 0 | 0 |  | 0 | 0 | — |
| SIX | R | 35 / 26 | 0 | 0 |  | 0 | 0 | — |
| SLOW | L | 25 / 31 | 0 | 0 |  | 0 | 0 | — |
| SLOW | R | 25 / 31 | 0 | 0 |  | 0 | 0 | — |
| SORRY | R | 24 / 24 | 0 | 0 |  | 0 | 0 | — |
| STAY | L | 23 / 22 | 7.2 @f37 (middle_02.L) | 3.2 @f94 lead | pinky_01.L in ring_01.L | 15.3 (24-89 ring_01.L) | 0 | palm, fingers, drift |
| STAY | R | 23 / 22 | 7.2 @f46 (middle_02.R) | 1.8 @f49 | index_01.R in middle_01.R | 13.5 (24-89 index_01.R) | 0 | palm, fingers, drift |
| STOP | L | 27 / 20 | 0 | 0 |  | 0 | 0 | — |
| STOP | R | 27 / 20 | 0 | 0 |  | 0 | 0 | — |
| STUDENT | L | 25 / 20 | 7.0 @f66 (thumb_02.L) | 1.9 @f38 | ring_01.L in middle_01.L | 70.7 (26-98 middle_01.L) | 0 | palm, fingers, drift |
| STUDENT | R | 25 / 20 | 6.5 @f20 lead (thumb_02.R) | 0 |  | 35.0 (26-98 thumb_01.R) | 0 | palm, drift |
| SUNDAY | L | 21 / 22 | 0 | 0 |  | 0 | 0 | — |
| SUNDAY | R | 21 / 22 | 0 | 0 |  | 0 | 0 | — |
| T | R | 21 / 20 | 0 | 0 |  | 0 | 0 | — |
| TEACHER | L | 36 / 22 | 0 | 0.7 @f38 | thumb_03.L in index_03.L | 10.6 (50-90 thumb_01.L) | 1 | drift |
| TEACHER | R | 36 / 22 | 0 | 0 |  | 4.3 (37-47 thumb_01.R) | 1 | — |
| TEN | R | 20 / 20 | 0 | 0 |  | 0 | 0 | — |
| THANK_YOU | L | 36 / 36 | 0 | 0 |  | 0 | 0 | — |
| THANK_YOU | R | 36 / 36 | 0 | 0 |  | 0 | 0 | — |
| THREE | R | 24 / 25 | 1.4 @f51 (thumb_02.R) | 1.3 @f34 | pinky_01.R in ring_01.R | 28.6 (44-133 pinky_01.R) | 1 | palm, fingers, drift |
| THURSDAY | R | 34 / 26 | 0 | 0 |  | 0 | 0 | — |
| TIRED | R | 30 / 27 | 0 | 0 |  | 0 | 0 | — |
| TODAY | L | 19 / 20 | 0 | 0 |  | 0 | 0 | — |
| TODAY | R | 19 / 20 | 0 | 0 |  | 0 | 0 | — |
| TOMORROW | R | 26 / 22 | 0 | 0 |  | 0 | 0 | — |
| TUESDAY | R | 24 / 25 | 0 | 0 |  | 0 | 0 | — |
| TWO | R | 22 / 20 | 0 | 0 |  | 0 | 0 | — |
| U | R | 24 / 24 | 0 | 0 |  | 0 | 0 | — |
| UNDERSTAND | R | 29 / 26 | 7.4 @f55 (thumb_02.R) | 2.8 @f93 | ring_01.R in middle_01.R | 57.0 (60-117 index_03.R) | 1 | palm, fingers, drift |
| UP | R | 22 / 33 | 0 | 0 |  | 0 | 0 | — |
| V | R | 24 / 23 | 0 | 0 |  | 0 | 0 | — |
| W | R | 22 / 22 | 0 | 0 |  | 0 | 0 | — |
| WAIT | R | 26 / 24 | 0 | 0 |  | 0 | 0 | — |
| WANT | L | 20 / 20 | 0 | 0 |  | 45.4 (21-77 pinky_02.L) | 0 | drift |
| WANT | R | 20 / 20 | 0 | 0 |  | 45.4 (21-77 pinky_02.R) | 0 | drift |
| WATER | R | 24 / 22 | 0 | 0 |  | 0 | 0 | — |
| WAVE_GREETING | R | 23 / 22 | 0 | 0 |  | 13.7 (24-113 thumb_03.R) | 0 | drift |
| WEDNESDAY | R | 22 / 24 | 0 | 0 |  | 0 | 0 | — |
| WEEK | L | 25 / 19 | 0 | 0 |  | 0 | 0 | — |
| WEEK | R | 25 / 19 | 0 | 0 |  | 0 | 0 | — |
| WELCOME | R | 25 / 20 | 0 | 0 |  | 0 | 0 | — |
| WHAT | R | 23 / 21 | 0 | 0 |  | 0 | 0 | — |
| WHEN | R | 27 / 21 | 0 | 0.7 @f73 | thumb_03.R in index_03.R | 30.3 (28-68 pinky_01.R) | 1 | drift |
| WHERE | L | 36 / 36 | 0 | 0 |  | 0 | 0 | — |
| WHERE | R | 36 / 36 | 0 | 0 |  | 0 | 0 | — |
| WHICH | L | 21 / 21 | 0 | 0 |  | 0 | 0 | — |
| WHICH | R | 21 / 21 | 0 | 0 |  | 0 | 0 | — |
| WHO | R | 23 / 28 | 6.6 @f58 (thumb_02.R) | 0.7 @f94 | thumb_03.R in index_03.R | 30.8 (24-74 index_01.R) | 1 | palm, drift |
| WHY | R | 36 / 23 | 0 | 0.9 @f78 | ring_01.R in middle_01.R | 59.6 (69-108 index_02.R) | 1 | drift |
| WITH | L | 22 / 26 | 0 | 0 |  | 0 | 0 | — |
| WITH | R | 22 / 26 | 0 | 0 |  | 0 | 0 | — |
| WITHOUT | L | 26 / 36 | 0 | 0.6 @f46 | ring_01.L in pinky_01.L | 38.9 (47-74 ring_02.L) | 2 | drift |
| WITHOUT | R | 26 / 36 | 0 | 0.5 @f46 | ring_01.R in middle_01.R | 34.5 (27-47 thumb_03.R) | 2 | drift |
| WRONG | R | 36 / 36 | 0 | 0 |  | 0 | 0 | — |
| X | R | 24 / 24 | 2.3 @f108 lead (thumb_02.R) | 0.9 @f32 | middle_02.R in thumb_03.R | 14.0 (25-103 ring_01.R) | 0 | palm, drift |
| Y | R | 22 / 22 | 0 | 0 |  | 0 | 0 | — |
| YES | L | 30 / 34 | 0 | 0 |  | 0 | 0 | — |
| YESTERDAY | R | 36 / 24 | 8.7 @f88 (middle_03.R) | 7.5 @f88 | index_03.R in thumb_01.R | 17.0 (37-101 index_01.R) | 1 | palm, fingers, drift |
| Z | R | 36 / 21 | 0 | 0 |  | 0 | 0 | — |
