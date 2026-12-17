# Recognition test list v1

Record the same test after every update, so the scores can be compared ([[2026-12-17 Sign Recognition Improvement Plan]]). Your test recordings also become training data for joint v4.

## Before you start
- **Where:** Recognition Lab, model **Joint v3 All**, camera. Settings → Recognition at the defaults (**90%, 50 ms**) unless the update says otherwise.
- **Setup:** same seat, light and distance every time. Both hands in view when lowered.
- **Pace:**
  - **With pauses:** hands down, or a clear stop, between signs.
  - **Fluent:** no rest; go straight from one sign to the next, as in conversation.
- **Saving:** after each run, **Stop → Export** and save the file into `Downloads/Recognition Tests/<date>/`. Put the run letter at the start of the name, e.g. `A signsync-camera-diagnostics-….json`.
- **Mistakes:** if you sign something by mistake, keep going. Note it in the file name, e.g. `A (signed GO twice) signsync-….json`.

## Run A: single signs (~8 min)
Each sign **3 times**, hands down between each try, in this order:

RUN_A_LIST

## Run B: sentences with pauses (~5 min)
Each line once, with a short rest between signs and hands down between lines:

1. GOOD_MORNING HOW CAN IX-1 HELP IX-2
2. IX-1 NEED HELP
3. POSS-2 NAME WHAT
4. IX-1 DEAF
5. IX-2 GO WHERE
6. IX-1 GO SCHOOL
7. IX-2 SAD WHY
8. IX-1 NO GOOD SICK
9. CAN IX-2 HELP IX-1
10. IX-1 CAN HELP IX-2
11. WHAT IX-2 WANT
12. IX-1 WANT WATER
13. WHEN IX-2 COME
14. TOMORROW IX-1 COME
15. IX-2 COME WHERE
16. IX-1 COME SCHOOL
17. IX-2 STUDENT
18. YES IX-1 STUDENT
19. THANK_YOU HELP
20. WELCOME

## Run C: the same 20 sentences, fluent (~5 min)
The same lines as run B, but **no rest between signs** inside a line. Hands down only between lines.

## Run D: repeats and fingerspelling (~3 min)
Keep the hand up inside each line:

1. R R
2. O O
3. FOUR FOUR
4. C F C
5. POSS-1 POSS-1
6. THANK_YOU THANK_YOU
7. NO NO
8. POSS-1 NAME J O H N
9. IX-1 DEAF, then M A R I A

## After recording
Tell Claude the folder name. Or score it yourself (see [[Recognition Tests/README]]).
