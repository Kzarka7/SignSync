# Usability test kit (Phase 4)

Everything needed to run the usability test of SignSync with Deaf FSL users and hearing staff. The test itself is for the team to run; nothing here has been run yet. See [[Project Home]] and [[DEPLOYMENT]].

## Goals

1. Can a Deaf signer and a hearing staff member hold a short conversation with SignSync, with no help from the team?
2. Which steps fail or confuse people: setup, signing, correcting, speaking, reading the avatar, the summary?
3. How usable do people find it? Measured with the System Usability Scale (SUS).

## Participants

- **Deaf FSL users:** at least 5, not P1–P4 (they recorded the training data). Mix ages and how much they use phones and computers.
- **Hearing staff:** at least 5, from the setting the app is for, e.g. front desk or clinic staff. No FSL needed.
- An **FSL interpreter** for every session with a Deaf participant: for the briefing, consent and debrief, not during tasks.
- Run in pairs (one Deaf participant with one staff member) where possible, since that is how the app is used.

## Before each session

- [ ] The PC runs the release build (`npm start`, see [[DEPLOYMENT]]). Developer mode is off.
- [ ] Settings → Privacy and your data → **Delete conversation history and corrections**, so earlier sessions don't show.
- [ ] Settings → **Reset settings and learning progress**.
- [ ] Front lighting, plain background, the camera at chest-to-head height.
- [ ] A screen recording runs (Win+Alt+R) **only if the participant agreed to it** on the consent form.
- [ ] Observation sheet printed, one per participant.

## Consent (read or interpret, then sign)

> This is a test of the SignSync app, not of you. We'll ask you to do a few tasks and tell us what was hard. You can stop at any time, with no reason needed. SignSync does not record camera video or microphone audio. With your permission, we'll record the screen to review later; the recording stays with the research team and is deleted after the study. Your name will not appear in any report.

- [ ] I agree to take part.
- [ ] I agree to a screen recording (optional).
- Name / signature / date. Keep the forms separate from the results, which use only P-codes (U1, U2…).

## Tasks

Give each task as a card, in English or Filipino for staff and interpreted into FSL for Deaf participants. Don't demonstrate first. Help only after 2 minutes stuck, and record it as "assisted".

| # | Who | Task card | Success when |
|---|---|---|---|
| T1 | Staff | "Start a new conversation for a clinic visit." | Live page open after Session Setup, camera check passed |
| T2 | Deaf | "Greet the staff member and ask where the restroom is." (HELLO, WHERE, …) | Staff can read or hear the meaning |
| T3 | Staff | "Answer by speaking." | The spoken reply shows as text and the avatar plays it |
| T4 | Deaf | "One of your signs came out wrong. Fix it." (prompt after a real misrecognition) | Sign corrected with the pencil button |
| T5 | Deaf | "Spell your first name." (Fingerspelling mode) | Name readable |
| T6 | Staff | "End the conversation and find what was said." | Summary page with the transcript open |
| T7 | Either | "Find this conversation again and print or save it as PDF." | Print dialog shown from History |
| T8 | Either | "Find where you can delete everything SignSync saved." | Privacy and your data page open |

## Observation sheet (one row per task)

| Task | Done? (yes / assisted / no) | Time (mm:ss) | Wrong signs (count) | What went wrong, in their words | Severity (1 cosmetic – 4 blocks the task) |
|---|---|---|---|---|---|
| T1 | | | | | |
| T2 | | | | | |
| T3 | | | | | |
| T4 | | | | | |
| T5 | | | | | |
| T6 | | | | | |
| T7 | | | | | |
| T8 | | | | | |

## After the tasks: SUS questionnaire

System Usability Scale (Brooke, 1996). Score each item 1 (strongly disagree) to 5 (strongly agree). Interpret it into FSL for Deaf participants. The Filipino version must be checked by a fluent speaker before use.

1. I think that I would like to use this system frequently.
2. I found the system unnecessarily complex.
3. I thought the system was easy to use.
4. I think that I would need the support of a technical person to be able to use this system.
5. I found the various functions in this system were well integrated.
6. I thought there was too much inconsistency in this system.
7. I would imagine that most people would learn to use this system very quickly.
8. I found the system very cumbersome to use.
9. I felt very confident using the system.
10. I needed to learn a lot of things before I could get going with this system.

**Scoring:** odd items count (score − 1), even items count (5 − score). Add them and multiply by 2.5, for a total from 0 to 100. A score of about 68 is average.

## Debrief questions

1. What was the hardest part? What would you change first?
2. (Deaf) Did the app understand your signing? When it didn't, could you tell, and could you fix it?
3. (Deaf) Was the avatar's signing clear? *(It's still a placeholder; note reactions but don't score it.)*
4. (Staff) Did you trust the text on the screen enough to act on it?
5. Would you use this at work or at the clinic? What would stop you?
6. Was anything about privacy a concern?

## Results template

| Code | Role | T1 | T2 | T3 | T4 | T5 | T6 | T7 | T8 | Wrong signs | SUS | Top problem |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| U1 | Deaf | | | | | | | | | | | |
| U2 | Staff | | | | | | | | | | | |

**Report:** task completion rate per task, median time, mean SUS per group (Deaf, staff), and the problems ranked by how many people hit them × severity. Put fixes for severity 3–4 problems in the plan before release.
