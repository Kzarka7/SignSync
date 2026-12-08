# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

- **Deaf Filipino Sign Language (FSL) signers** who need to talk with a hearing person at a public-service counter. They sign to the webcam and read the hearing person's replies as text and as an avatar signing.
- **Hearing staff** at that counter (clinic, school office, government office or similar). They know no FSL. They start the conversation, read or hear what was signed, and reply by speaking or typing.
- Both use **one shared screen**: one PC with one webcam. The signer faces the camera, and both people read the same screen during the conversation.
- **Developers and researchers** on the team use separate developer pages (Recognition Lab, Dataset Collector, Live test run). These are hidden unless Developer mode is on and are not the product's main audience.

## Product Purpose

SignSync lets a Deaf FSL signer and a hearing person hold a short conversation without an interpreter. Signs become text and speech; speech becomes text and avatar signing. Success means the pair finishes a real exchange (a greeting, a question, an answer, a correction) without help from the team. The usability test tasks T1–T8 in `../2026-12-08 Usability Test Kit.md` define that success.

## Positioning

Built for Filipino Sign Language specifically, not ASL, and for two-way conversation on a single shared screen. It runs as a program on the PC itself (not an internet service): camera video and microphone audio are not recorded or saved.

## Operating Context

- A PC or laptop with a webcam, sometimes shown on a projector. Screen widths from about 1024 to 1920 px, often with Windows display scaling at 125–150%.
- Release build runs with `npm start` at `http://127.0.0.1:8000`; see `../DEPLOYMENT.md`.
- Settings: Medical, School, Government and Other. All four are equally important; none gets a special design.
- Flow: Dashboard → Session Setup (setting, camera and device check) → Live conversation → Session Summary (transcript, print) → History.
- Lighting and background affect recognition; the app guides the signer on framing.

## Capabilities and Constraints

- Recognition of a set vocabulary: the capstone target is 100 signs, A–Z fingerspelling and 12 pronoun signs. Signs outside the vocabulary are not recognized, and the UI must say "not sure" rather than guess.
- Fingerspelling mode for names and words outside the vocabulary.
- Users can correct a wrong sign (pencil button); corrections are saved for model improvement.
- Speech-to-sign uses an avatar whose animations are a placeholder for now.
- English and Filipino UI. The Filipino text is a draft that still needs review.
- Display settings: Large text, High contrast. The system "reduce motion" setting is respected.
- History and corrections are saved in the browser and copied to the local SignSync server on the same PC. Users can delete everything from the Privacy page.
- Not a PWA, not installable, not a phone app.

## Brand Commitments

- The name **SignSync** is fixed.
- The visual look (colors, fonts, shapes) is not a binding commitment and may change.

## Evidence on Hand

- A working app with real recognition models, real session history and real corrections.
- A usability test kit with consent, tasks and observation sheet (`../2026-12-08 Usability Test Kit.md`). The test has **not** been run yet: there are no user results, quotes or scores to cite.
- No testimonials, partner organizations, accuracy claims for the public, or certifications. Don't invent any.

## Product Principles

1. **The conversation comes first.** Anything on the Live screen that doesn't help the two people understand each other is secondary.
2. **Honest about uncertainty.** Show confidence and "not sure" states plainly; never present a guess as certain.
3. **Readable by both people at once.** Text sizes, contrast and layout must work for someone reading from across a counter.
4. **No help needed.** Every step, error and empty state says what to do next in plain words.
5. **Private by default.** Say what is kept and where; make deleting it easy.

## Accessibility & Inclusion

- Primary users are Deaf: never rely on sound alone; every spoken output also appears as text.
- WCAG 2.1 AA contrast (4.5:1 for text) in normal and High contrast modes.
- Full keyboard use with visible focus; skip link to main content.
- Large text must scale every page without breaking it.
- Respect "reduce motion".
- Plain language in English and Filipino; short sentences.
