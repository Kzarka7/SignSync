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
  sky: "#F5F9FD"
  surface: "#FFFFFF"
  border: "#CBD0D6"
  text-2: "#5B6B82"
  text-3: "#5C6B83"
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
    padding: "10px 10px"
  button-primary-hover:
    backgroundColor: "{colors.signal-hover}"
  button-default:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    rounded: "{rounded.lg}"
    padding: "10px 10px"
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
    typography: "{typography.body-small}"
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
    height: "23px"
---

<!-- Recorded from the code on 2026-12-08 (v0.3.2) as the reference before the UI/UX work in ../2026-12-08 UI UX Improvement Plan.md. PRODUCT.md says the name is fixed but the look may change: the North Star and Named Rules are confirmed; token values describe today's app and may be revised in Phase 2. -->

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
- **Slate** (`text-2`): secondary text and descriptions. `text-3` is almost the same value and is a duplicate to merge (finding F4).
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

**The Token-Only Rule.** Colors come from the tokens above. A raw hex value in a component is a bug (finding F3: 42 such values today).

## Typography

**Display Font:** Manrope (with sans-serif)
**Body Font:** Inter (with sans-serif)
**Label/Mono Font:** IBM Plex Mono, for numbers, versions and technical readouts

**Character:** Manrope gives page titles a friendly, rounded weight; Inter keeps everything else neutral and legible. Mono is for data, not for prose.

### Hierarchy
- **Display** (Manrope 700, 1.875rem, tight tracking): the one page title in each page header.
- **Title** (Inter 700, 1.25rem): card and dialog titles.
- **Body** (Inter 400, 1rem, line height 1.625): descriptions, dialog text, conversation text. Keep prose to about 70 characters per line.
- **Body small** (Inter 400, 0.875rem): today the most common size in the app (about 250 uses against about 60 of body). Too small for reading across a counter (finding F7).
- **Label** (Inter 600, 0.875rem): buttons, badges, field labels.

### Named Rules
**The Across-the-Counter Rule.** Anything both people need to read during a conversation (messages, status, the current sign) is at least body size, and larger on the Live screen. Small text is only for metadata nobody needs mid-conversation.

**The Large Text Rule.** Sizes are in rem so the Large text setting (112.5% root size) scales every page. Fixed pixel font sizes are not used.

## Layout

A sidebar app shell. The sidebar is 256 px wide and collapses to a 60 px icon rail; below 1100 px wide (projectors, small laptops, Windows scaling at 125–150%) it collapses by default and opens on demand until the next page. On the capture pages below 640 px the sidebar becomes a modal drawer.

The main column has 16 px side padding, 32 px from the `lg` breakpoint, and holds a page header card followed by content cards. Spacing follows a 4 px base, mostly 8, 12 and 16 px gaps; card padding is 20 px; the page header sits 24 px above the content.

The target screens are PCs from 1024 to 1920 px wide. There is no phone layout to design for, but no page may scroll sideways at any of those widths or with Large text on.

### Named Rules
**The Clear Window Rule.** On the Live screen, the conversation takes the largest area. Camera, avatar, status and controls keep fixed positions and sizes so nothing moves while people are talking.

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
- **States today:** color change on hover only (`transition-colors`). Pressing gives no feedback except in the confirmation dialog (`scale 0.97`); there is no loading state; the medium size sets no font size (finding F1). Phase 2 adds these.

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
A 40 × 23 px switch: grey track when off, Signal Blue when on, white 17 px knob. Uses `role="switch"`.

### Navigation
Deep Harbor Teal sidebar with Signal Wash text and Lucide icons. The active item is highlighted; the focus outline turns white inside the sidebar. Developer pages appear only in Developer mode. Logo: a 32 px rounded square with a Signal Blue to Deep Harbor Teal gradient beside the word "SignSync" in Manrope.

### Confirmation dialog
Centered modal with a red warning icon, title, plain explanation and two equal-width buttons (Cancel first, focused by default). Escape cancels, Tab stays inside, focus returns to where it was.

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
