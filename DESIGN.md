---
name: claude-kit pages
description: Local browser pages for a Claude Code plugin marketplace, built as a working bench painted in candy colours.
colors:
  grape: "#8a4dff"
  on-grape: "#ffffff"
  bubblegum: "#ff4fa3"
  mint: "#12a26b"
  honey: "#c27c00"
  cherry: "#f0445a"
  sky: "#3a7dff"
  lagoon: "#0ba5a0"
  peach: "#ff8a3d"
  rainbow-1: "#ff5c8a"
  rainbow-2: "#ff9e3d"
  rainbow-3: "#ffd23f"
  rainbow-4: "#3ddc97"
  rainbow-5: "#47b8ff"
  rainbow-6: "#a66bff"
  lilac-paper: "#fdfbff"
  lavender-surface: "#f6f2ff"
  panel: "#ffffff"
  lavender-hover: "#efe9fc"
  plum-ink: "#2a2140"
  plum-ink-soft: "#43395e"
  plum-muted: "#6e6588"
  plum-subtle: "#9d95b5"
  lilac-line: "#ece6f7"
  lilac-line-strong: "#dcd3ee"
  night-plum: "#252040"
  night-panel: "#2a2445"
  night-line: "#3e3760"
  night-ink: "#faf7ff"
  night-grape: "#b38cff"
typography:
  display:
    fontFamily: "Fredoka, ui-rounded, SF Pro Rounded, Nunito, system-ui, sans-serif"
    fontSize: "32px"
    fontWeight: 600
    lineHeight: 1.15
    letterSpacing: "-0.01em"
  headline:
    fontFamily: "Fredoka, ui-rounded, SF Pro Rounded, Nunito, system-ui, sans-serif"
    fontSize: "20px"
    fontWeight: 600
    letterSpacing: "-0.01em"
  body:
    fontFamily: "Geist, Inter, ui-sans-serif, system-ui, -apple-system, Segoe UI, sans-serif"
    fontSize: "14px"
    fontWeight: 400
    lineHeight: 1.6
  label:
    fontFamily: "Geist, Inter, ui-sans-serif, system-ui, -apple-system, Segoe UI, sans-serif"
    fontSize: "12px"
    fontWeight: 500
  eyebrow:
    fontFamily: "Geist, Inter, ui-sans-serif, system-ui, -apple-system, Segoe UI, sans-serif"
    fontSize: "12px"
    fontWeight: 500
    letterSpacing: "0.06em"
  mono:
    fontFamily: "Geist Mono, ui-monospace, SF Mono, Menlo, monospace"
    fontSize: "12px"
    lineHeight: 1.5
rounded:
  control: "6px"
  sm: "8px"
  md: "12px"
  pill: "999px"
spacing:
  xs: "4px"
  sm: "8px"
  md: "12px"
  lg: "16px"
  xl: "24px"
components:
  button-primary:
    backgroundColor: "{colors.grape}"
    textColor: "{colors.on-grape}"
    rounded: "{rounded.sm}"
    height: "32px"
    padding: "0 12px"
  button-secondary:
    backgroundColor: "{colors.panel}"
    textColor: "{colors.plum-ink}"
    rounded: "{rounded.sm}"
    height: "32px"
    padding: "0 12px"
  button-secondary-hover:
    backgroundColor: "{colors.lavender-surface}"
  chip:
    backgroundColor: "{colors.panel}"
    textColor: "{colors.plum-muted}"
    rounded: "{rounded.pill}"
    height: "26px"
    padding: "0 10px"
  pill:
    backgroundColor: "{colors.lavender-surface}"
    textColor: "{colors.plum-muted}"
    rounded: "{rounded.pill}"
    height: "24px"
    padding: "0 10px"
  panel:
    backgroundColor: "{colors.panel}"
    textColor: "{colors.plum-ink}"
    rounded: "{rounded.md}"
  input:
    backgroundColor: "{colors.panel}"
    textColor: "{colors.plum-ink}"
    rounded: "{rounded.control}"
    height: "40px"
    padding: "0 12px"
  tab:
    textColor: "{colors.plum-muted}"
    rounded: "{rounded.control}"
    height: "32px"
    padding: "0 12px"
---

# Design System: claude-kit pages

## Overview

**Creative North Star: "The Candy Workbench"**

A serious tool bench painted in bright colours. The layout is a working layout: 14px body text, 32px to 40px controls, hairline borders and one column of content that scans in seconds. The paint is playful: a grape-purple accent, a six-colour rainbow stripe along the top edge, rounded Fredoka headings and a brand mark shaped like a glossy sweet.

The two halves have fixed jobs. Structure carries the work (review, watch, track, browse) and stays calm. Colour and motion carry the mood and stay at the edges: the top stripe, the topbar underline, the brand mark, the primary button and the response to a hover or press. Nothing playful sits behind text or data.

The source of truth is `theme/kit-theme.css`, a block of `--kit-*` tokens and overrides that each themed page embeds after its own styles. Where the code stands today: the draft pull request pages and the design, audit and gallery pages render this system in full. The notes viewer embeds the theme and then overrides it back to a neutral white, black and blue look. The design studio monitor keeps its own dark slate and green tokens and takes only the stripe, the heading font, the focus ring and the brand mark. The ledger, daily and verify pages do not embed the theme. Those three are drift to bring in line, not second systems.

**Key Characteristics:**
- Dense, calm structure with hairline borders; colour lives at the edges.
- One action colour (grape) and one gradient partner (bubblegum), used only on the primary button.
- Rainbow as trim: a 4px top stripe, the topbar underline and the brand mark.
- Round display type for headings and the brand, plain Geist for everything else.
- Flat at rest, springy on touch.
- Light and dark schemes follow `prefers-color-scheme`; both are tinted plum, never pure grey or black.

## Colors

A plum-tinted neutral scale with one purple action colour, bright status colours and a six-stop rainbow kept for trim.

### Primary
- **Grape** (`grape`; `night-grape` in dark): the one action and focus colour. Primary button fill, focus outline, input focus border and glow, text selection tint, form control accent, selected-row tint (13% over the panel).

### Secondary
- **Bubblegum** (`bubblegum`): the gradient partner of grape on the primary button, and the pink category colour. It never fills a surface on its own.

### Tertiary
- **Mint** (`mint`): done, passed, added.
- **Honey** (`honey`): in progress, warning.
- **Cherry** (`cherry`): blocked, failed, destructive actions.
- **Sky**, **Lagoon**, **Peach** (`sky`, `lagoon`, `peach`): category colours for labels and charts.
- **Rainbow 1 to 6** (`rainbow-1` to `rainbow-6`): the stripe, the topbar underline, the brand mark and three faint washes at the top of the page (12% to 14% opacity, fixed to the viewport).

### Neutral
- **Lilac Paper** (`lilac-paper`): page background.
- **Lavender Surface** (`lavender-surface`): sidebars, pills, secondary button hover.
- **Panel White** (`panel`): panels, cards, inputs, secondary buttons.
- **Lavender Hover** (`lavender-hover`): row and item hover.
- **Plum Ink** (`plum-ink`) and **Plum Ink Soft** (`plum-ink-soft`): body text and slightly quieter text.
- **Plum Muted** (`plum-muted`) and **Plum Subtle** (`plum-subtle`): secondary text; eyebrows and placeholders.
- **Lilac Line** (`lilac-line`) and **Lilac Line Strong** (`lilac-line-strong`): hairline borders; hover borders and scrollbars.
- **Night Plum**, **Night Panel**, **Night Line**, **Night Ink** (`night-plum`, `night-panel`, `night-line`, `night-ink`): the dark scheme's background, panel, border and text.

### Named Rules
**The One Grape Rule.** Grape is the only colour that means "act here" or "you are here". Status colours report state and never mark an action.

**The Rainbow Is Trim Rule.** The rainbow appears on the top stripe, the topbar underline, the brand mark and the faint page washes. It never fills a panel, a button or anything behind text or data.

**The Tinted Neutral Rule.** Every neutral carries a plum tint in both schemes. Pure grey, pure black and pure white text are off the palette; the only pure white is the panel fill and the text on grape.

## Typography

**Display Font:** Fredoka (with ui-rounded, SF Pro Rounded, Nunito, system-ui)
**Body Font:** Geist (with Inter, ui-sans-serif, system-ui)
**Label/Mono Font:** Geist Mono (with ui-monospace, SF Mono, Menlo)

**Character:** A round, friendly display face over a neutral engineering sans. Fredoka gives each page a face; Geist does the reading.

### Hierarchy
- **Display** (600, 32px, 1.15): the page title. One per page. The design and gallery pages scale it with `clamp(32px, 5vw, 56px)` at weight 700; it drops to 26px on narrow screens.
- **Headline** (600, 20px): section headings (`h2`).
- **Body** (400, 14px, 1.6): all running text and control labels (controls use weight 500).
- **Label** (500, 12px): pills, badges, chips and captions.
- **Eyebrow** (500, 12px, 0.06em, uppercase): the small line above a title and minor group headings.
- **Mono** (12px, 1.5): code, paths, ids and timers.

### Named Rules
**The Round Heads Rule.** Fredoka is for `h1`, `h2` and the brand name only. Body text, labels, buttons and data stay in Geist.

## Layout

One centred column. The main container is 1200px wide at most (920px for narrow reading pages) with padding of 40px above, 24px at the sides and 120px below. A sticky topbar 56px tall holds the brand mark, the page name and the page's actions. Browsing pages add a sidebar on the left (256px by default).

Spacing follows a 4px base: 4, 8, 12, 16 and 24px, with 8px the most common gap. Density is high: 14px text, 32px buttons and tabs, 40px inputs, 22px to 26px pills and chips.

There is no single breakpoint yet. Pages switch to one column between 640px and 960px, and each page picked its own value. On narrow screens the page title shrinks, sidebars become drawers and buttons grow to a 44px touch target.

## Elevation & Depth

Flat at rest, springy on touch. Hairline borders (1px, Lilac Line) separate surfaces. Panels carry one soft plum-tinted shadow that reads as paper on a desk, not as a floating layer. Stronger depth appears only as a response: a purple glow under the primary button, and under a card or toast when hovered or raised.

### Shadow Vocabulary
- **Rest** (`box-shadow: 0 1px 2px rgba(42,33,64,.04), 0 6px 20px -10px rgba(42,33,64,.14)`): panels at rest.
- **Lift** (`box-shadow: 0 16px 34px -14px rgba(138,77,255,.4)`): card hover, primary button hover, toasts.
- **Primary glow** (`box-shadow: inset 0 1px 0 rgba(255,255,255,.22), 0 6px 16px -8px #8a4dff`): the primary button at rest.
- **Focus glow** (`box-shadow: 0 0 0 3px` grape at 22%): text inputs on focus.

### Named Rules
**The Flat-At-Rest Rule.** At rest a surface has a border and at most the Rest shadow. Glow, lift and spring easing appear only on hover, press, focus or the primary action.

## Shapes

Three corners and a pill. Inputs and tabs are gently squared (6px). Buttons are a little rounder (8px). Panels, cards, comments and windows are soft (12px). Chips, badges, pills, counts and toasts are full pills (999px). Every surface edge is a 1px hairline; there are no thick or coloured side borders.

The one irregular shape is the brand mark: a 22px blob with uneven corner radii, a conic rainbow fill and a small white highlight, which tilts and squashes when its row is hovered.

**The Three Corners Rule.** Use 6px, 8px, 12px or a full pill. A 16px radius token exists in the theme and is unused; do not start using it without a reason.

## Components

### Buttons
Tactile and confident: they lift toward the pointer and squash when pressed.
- **Shape:** slightly rounded (8px), 32px tall (36px on the design pages), padding 0 12px, weight 500.
- **Primary:** a grape to bubblegum to grape gradient at 120 degrees, twice the button's width, white text, Primary glow.
- **Secondary:** Panel White fill, Plum Ink text, 1px Lilac Line border; on hover the border strengthens and the fill becomes Lavender Surface.
- **Hover / Press:** rise 1px on a spring curve (`cubic-bezier(.34,1.56,.64,1)`, 0.28s); press returns to rest and scales to 0.96. The primary gradient slides across in 0.6s and its glow becomes Lift.
- **Disabled:** 45% opacity, no motion.

### Chips, pills and badges
- **Style:** full pills with a 1px Lilac Line border and 12px text. Chips (26px tall) are clickable filters on Panel White; pills (24px) and badges (22px) are static labels on Lavender Surface.
- **State:** chips rise 1px on hover like buttons. A status badge takes its status colour on the text and border, never on the whole fill.

### Cards / Containers
- **Corner Style:** soft (12px).
- **Background:** Panel White on Lilac Paper.
- **Shadow Strategy:** Rest shadow at rest; clickable cards rise 2px and take Lift on hover (0.3s spring).
- **Border:** 1px Lilac Line.

### Inputs / Fields
- **Style:** Panel White fill, 1px Lilac Line border, gently squared (6px), 40px tall, padding 0 12px.
- **Focus:** no outline; the border turns grape and a 3px grape glow at 22% appears.
- **Everything else on focus:** a 2px grape outline with a 2px offset.

### Navigation
- **Topbar:** 56px, sticky, with the brand mark and a Fredoka brand name. Its bottom border is the rainbow, drawn as a border image.
- **Top stripe:** a fixed 4px rainbow bar across the top of the viewport, above everything.
- **Tabs:** 32px tall, 6px corners, Plum Muted text with no fill; the hovered or active tab takes a Lavender Surface fill and Plum Ink text, and the active tab adds a 1px inset Lilac Line ring.

### Brand mark
The glossy sweet described under Shapes. It is the one decorative object on a page. It rotates 16 degrees and scales to 1.12 when its row is hovered, on a 0.6s spring.

### Motion
Two curves only: an ease (`cubic-bezier(.2,.8,.2,1)`) for colour, shadow and position, and a spring (`cubic-bezier(.34,1.56,.64,1)`) for lift and squash. With `prefers-reduced-motion: reduce` every animation and transition collapses to an instant change.

## Do's and Don'ts

### Do:
- **Do** embed `theme/kit-theme.css` after a page's own styles and read colours through the `--kit-*` tokens or their aliases.
- **Do** keep grape as the only action and focus colour, with a 2px grape focus outline on every interactive element.
- **Do** keep the rainbow to the top stripe, the topbar underline, the brand mark and the faint page washes.
- **Do** set `h1`, `h2` and the brand in Fredoka and everything else in Geist or Geist Mono.
- **Do** keep surfaces flat at rest with 1px Lilac Line borders, and save glow, lift and spring for hover, press, focus and the primary button.
- **Do** ship both colour schemes, plum-tinted, and honour `prefers-reduced-motion`.

### Don't:
- **Don't** override the theme back to neutral greys and a blue accent, as the notes viewer and the ledger pages do today.
- **Don't** give a page its own palette or fonts, as the design studio monitor does today.
- **Don't** put a gradient or the rainbow behind text, data, panels or secondary buttons.
- **Don't** use a status colour to mark an action, or grape to report a state.
- **Don't** add a corner radius outside 6px, 8px, 12px and the pill.
- **Don't** add a new breakpoint value; reuse one a page already has until a single set is agreed.
