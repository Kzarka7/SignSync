---
name: SignSync
description: Filipino Sign Language conversation assistant for one shared screen
colors:
  ink: "#14213D"
  trust: "#1B4B66"
  signal: "#1767DC"
  signal-hover: "#1257BF"
  signal-light: "#EAF3FB"
  signal-light-active: "#E3F1FF"
  sky: "#EAEFF5"
  surface: "#FFFFFF"
  border: "#CBD0D6"
  text-2: "#5B6B82"
  success: "#1FAA59"
  success-light: "#E7F7EE"
  success-dark: "#136B3B"
  amber: "#F2A93B"
  amber-light: "#FDF3E1"
  amber-dark: "#8A5A10"
  danger: "#C53A30"
  danger-hover: "#9C2C23"
  danger-light: "#FCEAE9"
typography:
  display:
    fontFamily: "Manrope, sans-serif"
    fontSize: "1.875rem"
    fontWeight: 700
    lineHeight: 1.2
    letterSpacing: "-0.025em"
  title:
    fontFamily: "Inter, sans-serif"
    fontSize: "1.25rem"
    fontWeight: 700
    lineHeight: 1.4
  body:
    fontFamily: "Inter, sans-serif"
    fontSize: "1rem"
    fontWeight: 400
    lineHeight: 1.625
  body-small:
    fontFamily: "Inter, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 400
    lineHeight: 1.43
  label:
    fontFamily: "Inter, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 600
    lineHeight: 1.43
  mono:
    fontFamily: "IBM Plex Mono, monospace"
    fontSize: "0.875rem"
    fontWeight: 400
rounded:
  md: "6px"
  lg: "8px"
  logo: "10px"
  xl: "12px"
  xl2: "14px"
  full: "9999px"
spacing:
  xs: "4px"
  sm: "8px"
  md: "12px"
  lg: "16px"
  xl: "20px"
  2xl: "24px"
  3xl: "32px"
components:
  button-primary:
    backgroundColor: "{colors.signal}"
    textColor: "{colors.surface}"
    rounded: "{rounded.lg}"
    padding: "8px 16px"
    height: "44px"
  button-primary-hover:
    backgroundColor: "{colors.signal-hover}"
  button-default:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    rounded: "{rounded.lg}"
    padding: "8px 16px"
    height: "44px"
  button-default-hover:
    backgroundColor: "{colors.sky}"
  button-selected:
    backgroundColor: "{colors.signal-light}"
    textColor: "{colors.signal}"
    rounded: "{rounded.lg}"
  button-danger-solid:
    backgroundColor: "{colors.danger}"
    textColor: "{colors.surface}"
    rounded: "{rounded.lg}"
  button-danger-solid-hover:
    backgroundColor: "{colors.danger-hover}"
  card:
    backgroundColor: "{colors.surface}"
    rounded: "{rounded.xl2}"
    padding: "20px"
  badge-ok:
    backgroundColor: "{colors.success-light}"
    textColor: "{colors.success-dark}"
    typography: "{typography.label}"
    rounded: "{rounded.md}"
    padding: "4px 10px"
  badge-unsure:
    backgroundColor: "{colors.amber-light}"
    textColor: "{colors.amber-dark}"
    typography: "{typography.label}"
    rounded: "{rounded.md}"
    padding: "4px 10px"
  phrase-chip:
    backgroundColor: "{colors.signal-light}"
    typography: "{typography.body}"
    rounded: "{rounded.md}"
    padding: "6px 14px"
  sidebar:
    backgroundColor: "{colors.trust}"
    textColor: "{colors.signal-light}"
    width: "256px"
  toggle-on:
    backgroundColor: "{colors.signal}"
    rounded: "{rounded.full}"
    width: "40px"
    height: "24px"
---

<!-- Phase 2 (2026-12-09): tokens, type scale and component states below are decided and implemented. Recorded from the code on 2026-12-08 (v0.3.2) as the reference before the UI/UX work in ../2026-12-08 UI UX Improvement Plan.md. PRODUCT.md says the name is fixed but the look may change: the North Star and Named Rules are confirmed; token values describe today's app and may be revised in Phase 2. -->

# Design System: SignSync

## Overview

**Creative North Star: "The Shared Counter"**

SignSync is used by two people at once, across a service counter, on one screen: a Deaf signer facing the webcam and a hearing staff member beside or opposite them. Every screen is designed to be read by both, from different distances, by someone who has never used it before. That means large and steady text, strong contrast, controls that look pressable, and nothing important hidden behind hover or small print.

On the Live screen a second idea applies, **the Clear Window**: the interface is glass between the two people. The conversation is what you see; camera framing, status and controls stay quiet and in fixed places, and anything that doesn't help the two people understand each other moves off the screen or into Developer mode.

The incumbent look is a calm, light, bordered app shell: a deep teal-navy sidebar, pale blue-white page, white cards with thin grey borders, one strong blue for actions, and green / amber / red reserved for status. It is flat and border-led rather than shadow-led.

**Key Characteristics:**
- Light, flat, border-led surfaces on a pale blue-white page.
- One action blue; status colors only for status.
- Sidebar app shell; content is a single column of cards.
- Sturdy, clearly bordered controls.
- Lucide line icons, never emoji.

## Colors

A cool, restrained palette: navy text, one confident blue for action, and three status colors that each mean one thing.

### Primary
- **Signal Blue** (`signal`): primary actions, links, the selected state of choices, the focus ring and the "on" state of toggles. Darkens to `signal-hover` on hover.
- **Signal Wash** (`signal-light`, `signal-light-active`): background of selected options, phrase chips and highlighted rows.

### Secondary
- **Deep Harbor Teal** (`trust`): the sidebar background, and the second stop of the logo gradient. Text on it uses Signal Wash.

### Neutral
- **Counter Navy** (`ink`): headings and main text; also the modal overlay at 60% opacity.
- **Slate** (`text-2`): secondary text and descriptions. (`text-3`, a near-duplicate, was merged into it in Phase 2.)
- **Morning Sky** (`sky`): page background and the hover state of default buttons.
- **Paper** (`surface`): cards, page headers, dialogs, default buttons.
- **Hairline Grey** (`border`): every card, button and input border.

### Status
- **Confirmed Green** (`success`, `success-light`, `success-dark`): recognized and confirmed signs, passed checks, "ready".
- **Unsure Amber** (`amber`, `amber-light`, `amber-dark`): medium confidence, "not sure", warnings that need attention but don't block.
- **Stop Red** (`danger`, `danger-light`, `danger-hover`): errors that block, and destructive actions.

### Named Rules
**The One Blue Rule.** Signal Blue means "you can act here" or "this is selected". It is never used for decoration or for status.

**The Status Means One Thing Rule.** Green is confirmed, amber is unsure, red is blocked or destructive. Each color appears with a word or icon too, never alone.

**The Token-Only Rule.** Colors come from the tokens above. A raw hex value in a component is a bug; a test (`tests/accessibility.test.cjs`) fails on any hex in a `.tsx` file.

### How the tokens are built (Phase 2)
`src/styles/tokens.css` holds three layers: **primitives** (`--blue-600`, `--slate-600` …, the raw palette), **semantic** tokens (`--color-ink`, `--color-signal`, `--color-border` …, what a color is for) and **component** tokens (`--color-on-trust-*`, `--color-camera-*`, `--color-message-*`, `--color-track-*`). Values are RGB channels; `tailwind.config.js` maps each Tailwind color to a semantic token, so `bg-ink/60` still works. Inline styles and SVG use `tokenColor()` from `src/styles/tokens.ts`. **High contrast** is a token override on `html.high-contrast` (darker text-2, borders, signal and status text, white page, 3 px dark focus ring); there are no per-class patches. Every text/background pair is tested at 4.5:1 or more in both modes.

## Typography

**Display Font:** Manrope (with sans-serif)
**Body Font:** Inter (with sans-serif)
**Label/Mono Font:** IBM Plex Mono, for numbers, versions and technical readouts

**Character:** Manrope gives page titles a friendly, rounded weight; Inter keeps everything else neutral and legible. Mono is for data, not for prose.

### Hierarchy (type scale, decided in Phase 2)

| Step | Tailwind | Size | Use |
|---|---|---|---|
| Display | `font-display text-3xl font-bold` | 1.875rem / 30 px | the one page title in each page header |
| Title | `text-xl font-bold` | 1.25rem / 20 px | card and dialog titles |
| Conversation | `text-lg` | 1.125rem / 18 px | message text in Live and the Summary transcript |
| Body | `text-base` | 1rem / 16 px | descriptions, dialog text, status lines, errors, chips, button labels. The default on user pages. |
| Meta | `text-sm` | 0.875rem / 14 px | timestamps, counts, badges, small (`sm`) buttons, chips on the camera image. Nothing anyone must read mid-conversation. |

Body text on the user pages moved from `text-sm` to `text-base` in Phase 2 (finding F7); developer pages keep their compact 14 px. `text-md` is not a Tailwind size and is no longer used (F1, L9).

### Named Rules
**The Across-the-Counter Rule.** Anything both people need to read during a conversation (messages, status, the current sign) is at least body size, and larger on the Live screen. Small text is only for metadata nobody needs mid-conversation.

**The Large Text Rule.** Sizes are in rem so the Large text setting (112.5% root size) scales every page. Fixed pixel font sizes are not used.

## Layout

A sidebar app shell. The sidebar is 256 px wide and collapses to a 60 px icon rail; below 1100 px wide (projectors, small laptops, Windows scaling at 125–150%) it collapses by default and opens on demand until the next page. On the capture pages below 640 px the sidebar becomes a modal drawer.

The main column has 16 px side padding, 32 px from the `lg` breakpoint, and holds a page header card followed by content cards. Spacing follows a 4 px base, mostly 8, 12 and 16 px gaps; card padding is 20 px; the page header sits 24 px above the content.

The target screens are PCs from 1024 to 1920 px wide. There is no phone layout to design for, but no page may scroll sideways at any of those widths or with Large text on.

### Named Rules
**The Clear Window Rule.** On the Live screen, the conversation takes the largest area. Camera, avatar, status and controls keep fixed positions and sizes so nothing moves while people are talking.

**The Stage Rule (Live, 2026-12-11).** Live is laid out like a stream: under a sticky topbar, the avatar stage fills one screen and the panels float over its edges with the Floating elevation: avatar and reply bottom-left, sign recognition above the camera picture-in-picture bottom-right. The avatar's own area stops above the caption so its hands are never covered. A caption bar in the middle shows whoever is talking (staff's words going to avatar signing, or the signer's signs going to text and speech). The full conversation log sits below the stage, out of view until someone scrolls to it or presses its button; its card is one screen tall, so its header stays in view. The sidebar starts as the icon rail on Live.
Pass 2 (same day): the stage is a lit **Deep Harbor Teal** backdrop (`.live-stage` in `globals.css`: teal edges, a soft Signal Blue spotlight behind the avatar, a faint floor glow), so the light mannequin stands out; panels stay Paper. The avatar's box spans the full stage width and both side columns share one fluid width (`--side: clamp(13.5rem, 23vw, 25rem)`), so the mannequin is always centred. The stage layout starts at 768 px (Windows scaling at 125–150 % on small laptops) and tightens on short windows. One wheel step moves between the stage and the conversation (a panel or the log that can still scroll gets the wheel first), and one floating button at the bottom points to the other half: "Conversation" from the stage, "Sign recognition" from the conversation.
Pass 3 (same day): every side panel (Avatar and reply, Sign recognition, Camera) folds from its header (chevron; remembered per panel on this computer). The side width is `clamp(11rem, 18vw + 2.5rem, 24rem)`, so the panels shrink with the window. The camera starts off and shows only the picture: no framing square, and its warnings (no hands, low light, camera errors) are listed in Sign recognition. The caption sits at the stage's bottom edge, so the avatar's box is taller. The Conversation / Sign recognition jump moved from a floating button into the topbar, which is one row: a Live badge, the session name over type · time · recognition state, then mode, jump and End.

**The Learn Stage (2026-12-26).** The sign card on Learn uses the same backdrop, from edge to edge of the card: the card has no padding, only the text below the stage has the usual 20 px. The avatar's box is as wide as the card and 22rem tall. The avatar keeps one size; the camera steps back (0.6 s, at once with reduced motion) only for a sign that would leave the picture. At the waist the figure fades into the backdrop (`.avatar-fade`), and the sign's name stands right under it.

## Elevation & Depth

Flat and border-led. Surfaces are separated by a 1 px Hairline Grey border and the Paper-on-Sky contrast, not by shadows. Shadows appear only where something sits above the page.

### Shadow Vocabulary
- **Header lift** (Tailwind `shadow-sm`): page header cards and a few panels; barely visible.
- **Floating** (Tailwind `shadow-lg`): the skip link and menus that open over content.
- **Modal** (Tailwind `shadow-2xl`, over a 60% Counter Navy overlay): confirmation dialogs.

### Named Rules
**The Border-First Rule.** If a surface needs separating, give it a border before you give it a shadow.

## Shapes

Gently rounded, never pill-shaped except for toggles, avatars and dots. Badges and chips use 6 px corners, buttons and inputs 8 px, the logo mark 10 px, cards, page headers and dialogs 14 px. Every card and button has a visible border.

## Components

### Buttons
Sturdy and obvious: every variant has a border, so a button looks like a button even when it isn't the primary one.
- **Shape:** 8 px corners, 1 px border.
- **Primary:** Signal Blue with white label text; hover darkens.
- **Default:** Paper with Counter Navy text and Hairline Grey border; hover turns Morning Sky.
- **Selected (primary-ghost):** Signal Wash with a Signal Blue border and text; used with `aria-pressed` for choices such as the conversation setting.
- **Danger / Danger solid:** pale red with dark red text, or solid Stop Red with white text for the final destructive confirmation.
- **Sizes:** `sm` 40 px tall, 14 px text (secondary controls); `md` 44 px, 16 px (default); `lg` 48 px, 16 px (a page's main actions, dialog buttons).
- **States (Phase 2):** hover darkens (never on a disabled button); press scales to 0.97 for 150 ms (transform only); disabled is 55% opacity with a not-allowed cursor; `loading` shows a spinner, sets `aria-busy` and blocks clicks; focus is a 3 px Signal Blue ring 2 px out (dark navy in High contrast). Default `type="button"`. Motion is off with reduced motion.

### Chips
- **Phrase chip:** Signal Wash background, dark blue text, 6 px corners. Display-only on the Dashboard, a button in Live quick phrases.
- **Badge:** small label chip in green (confirmed), amber (unsure) or grey (neutral).

### Cards / Containers
- **Corner Style:** 14 px.
- **Background:** Paper on Morning Sky.
- **Shadow Strategy:** none (see Elevation); page headers use Header lift.
- **Border:** 1 px Hairline Grey.
- **Internal Padding:** 20 px.

### Inputs / Fields
- **Style:** Paper background, 1 px Hairline Grey border, 8 px corners.
- **Focus:** the global 2 px Signal Blue focus outline with 2 px offset (3 px Counter Navy in High contrast).
- **Touch:** inputs on the capture pages use 16 px text on touch screens so the page doesn't zoom.

### Toggle
A 40 × 24 px switch inside a 44 px hit area: grey track with a slate outline when off (3:1 against the page), Signal Blue when on, white 16 px knob that moves with `transform`. Uses `role="switch"`.

### Navigation
Deep Harbor Teal sidebar with Signal Wash text and Lucide icons. The active item is highlighted; the focus outline turns white inside the sidebar. Developer pages appear only in Developer mode. Logo: a 32 px rounded square with a Signal Blue to Deep Harbor Teal gradient beside the word "SignSync" in Manrope.

### Confirmation dialog
Centered modal with a red warning icon, title, plain explanation and two equal-width `lg` buttons (Cancel first, focused by default; the confirm button shows `loading` while it works). Escape cancels, Tab stays inside, focus returns to where it was. Entrance: overlay fades in 150 ms, the panel rises from 96% scale in 200 ms with an ease-out curve; no exit animation; none with reduced motion.

### Dropdown
The one dropdown (`shared/Dropdown`): a bordered button with a chevron and a `listbox` of options. Opens on click, Enter, Space or ↓, focusing the selected option; ↑/↓/Home/End move, Escape or Tab closes and returns focus. The Learn page's native select is still to be replaced (R3).

### Cursor
One global rule in `globals.css`: anything clickable shows a pointer, disabled controls show not-allowed. Components don't set cursors (F9).

## Do's and Don'ts

### Do:
- **Do** use the color tokens; add a token before adding a new color.
- **Do** give every status a word or icon as well as a color.
- **Do** keep main actions at least 44 px tall with a visible border.
- **Do** keep text, including body and labels, at or above 4.5:1 contrast in normal and High contrast modes.
- **Do** use Lucide icons; give icon-only buttons an `aria-label`.
- **Do** keep the Live screen's camera, status and controls in fixed positions.

### Don't:
- **Don't** put raw hex values or arbitrary pixel font sizes in components.
- **Don't** use color alone to show recognition confidence or status.
- **Don't** use emoji as icons.
- **Don't** hide actions behind hover; both people must see what they can do.
- **Don't** use Signal Blue for decoration or status.
- **Don't** set conversation text below body size.
