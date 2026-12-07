# Research paper experiments

Continues [[2026-12-02 Research paper methodology review]].

**What was asked**
Rewrite Experiments 3–6 of Chapter 3 to describe how the team tests the system now (not yet deployed), and add the alphabet image source to Experiment 1.

**What changed**
- No project files changed. Read testing notes: `2026-11-19 Recognition Lab Live Accuracy Plan.md`, `2026-11-17 Recognition Lab FPS Plan.md`, `Session Summaries/2026-11-26 Live tracking diagnosis.md`, `Session Summaries/2026-11-27 Cloudflare remote test.md`, and `SignSync Dataset/experiments/samples_74_signs_motion_e_v4/REPORT.md` (live replay of 429 Lab segments).
- Gave revised paragraphs in chat. Alphabet source: Kaggle "FSL dataset" by japorton (link from the owner).

**Decisions and caveats**
- Experiments 3–6 are written as internal testing by the three researchers in the Recognition Lab and Live Conversation pages; user trials and the SUS are left for after deployment.
- Speech-to-sign avatar testing is described as checking the word-to-sign mapping and clip playback, since the avatar is not rigged yet.

**Not done / open**
- 100-sign final results, a new live replay with the 100-sign model, and avatar tests are still pending.

**Follow-up: research questions and Table 1**
- Rewrote the research questions (RQ 3 now functionality and reliability; ease of use dropped), Table 1, and the Experiment 1 and 3–6 paragraphs in present tense, per the owner. Objective 5 needs the same change.

**Follow-up: Machine Learning Model and Algorithm section**
- Rewrote the section in present tense. Checked architectures: alphabet = Masking → GRU(64) → Dense 32, 128 hand features, 1 or 40 frames, batch 32, up to 100 epochs, best by validation loss (`train_alphabet.py`); pronouns = GRU(64) → Dense 32, 40 × 32, batch 16, 5 epochs, 720 clips → 4,320 rows (`experiments/samples_12_signs_ix_poss_motion_v1/train_final.py`).
- Correction: the pronoun evaluation exists (`experiments/samples_12_signs_ix_poss_motion_v1/REPORT.md`): 3-fold leave-one-recording-round-out × 3 seeds, 94.4% accuracy, macro F1 0.943, threshold 0.52. Gave corrected paragraphs.
- Open: how the three models are switched or combined in the live app is not confirmed.

**Follow-up: System Design figures and text**
- New files: `SignSync/docs/paper-figures/figure1-architecture.svg/.png` (5 layers on one laptop, no Vercel) and `figure2-sitemap.svg/.png` (5 pages; page sections taken from `SettingsNav.tsx`, `FAQPage.tsx`, `SessionSetupPage.tsx` and the dashboard components). PNGs rendered with headless Edge at 2× and checked visually.
- Gave the revised System Design text in chat.

**Follow-up: desktop computer, not laptop**
- Owner: the target device is a desktop computer. Updated `figure1-architecture.svg/.png` (title, data and platform layer labels, Display → Monitor), re-rendered and checked. Gave the revised System Design text and listed the other laptop mentions in Chapters 1 and 3.

**Follow-up: Research Paper v2, components onward**
- Read `Downloads/Research Paper v2.docx` (56 pages) through Word COM, read-only. Reviewed Details of the Components (p. 39) to Ethical Considerations (p. 55) and gave revisions in chat: Tables 3–5, block diagram, flowcharts, hardware deployment, pictorial diagrams, statistical treatment, ethics.
- Also found: figure references off by one (text says Figure 1/2, captions are Figure 2/3), and the pronoun evaluation placeholder is still on p. 36.

**Follow-up: Figures 4–9 redrawn**
- New in `SignSync/docs/paper-figures/`: `figure4-block-diagram`, `figure5-session-flow`, `figure6-sign-to-speech`, `figure7-speech-to-sign`, `figure8-dataset-collection`, `figure9-model-training` (.svg and .png), plus `generate_figures.js` (Node; writes the SVGs). PNGs rendered with headless Edge at 2× and checked visually.
- Figure 10 (Recognition Lab) left unchanged; it still matches the Lab.

**Follow-up: Research Paper v3 review**
- Read `Downloads/Research Paper v3.docx` (59 pages) through Word COM, read-only, and listed wrong or outdated statements by page in chat. Biggest: System Overview (p. 28) still old; Setting and Participants (p. 29) still old plus a new Figure 1 of Gualandi Effata school; Experiment 6 paragraph missing; Hardware Deployment section and Figure 11 missing; Table 4 speech recognition still "browser service"; Statistical Treatment and Ethics still old; "SignaLink" in Chapter 2; RQs and Objective 5 not updated.

**Follow-up: Research Paper v4 final check**
- Read `Downloads/Research Paper v4.docx` (66 pages) through Word COM, read-only, including Word's spelling flags (158, almost all author names and technical terms) and a repeated-word scan. Reported typos, leftover old text and reference-list errors in chat.
- Biggest: Kaggle reference is a "Checking your browser - reCAPTCHA" title with a tracking URL; the pronoun evaluation line is a pasted shorthand note; System Overview, Setting and Participants, Statistical Treatment and Ethics are still first-draft text; RQ 3 numbered 3.1 then 3.3; several cited works missing from References.

Related: [[Project Home]]
