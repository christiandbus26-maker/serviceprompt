# Taste: Visual Hierarchy, Typography, and Color Rules

Apply these rules to every layout, theme, and component in ServicePrompt.

## 1. Dark Mode First
* Dark Mode is the default theme. Light Mode is a secondary, fully supported theme via the header toggle.
* Dark surfaces are layered, never pure black. Use a 3 level ramp:
  - `--bg-root` (deepest, app background)
  - `--bg-panel` (cards, sidebars, panels)
  - `--bg-elevated` (modals, popovers, inputs on panels)
* Light mode mirrors the same ramp with soft off-whites, never pure white.
* Borders are 1px hairlines derived from the surface ramp (slightly lighter than the panel), not gray text.

## 2. Color Discipline
* One accent color drives all primary actions and live states. Everything else is neutral.
* Semantic colors are reserved and never decorative: green = live/active, red = offline/alert, amber = warning/timer running.
* Text contrast must meet or exceed WCAG AA: primary text at least 4.5:1, secondary text no lower than 4.5:1 on its surface, muted text used sparingly for labels only.
* Never use low opacity gray text for critical information.

## 3. Typography
* One sans-serif system stack for UI; a dedicated display stack for Canvas lyrics with generous weight (600 to 700) for projector legibility.
* Type scale is limited: caption, body, section title, page title, display. No ad hoc sizes outside the scale.
* Line height: 1.4 for UI body text, 1.2 to 1.4 for Canvas display text (user adjustable 1.0 to 2.0).
* Letter spacing on uppercase micro labels (buttons, badges) at 0.04em to 0.08em for crisp hierarchy.

## 4. Spacing and Rhythm
* Use an 8px base grid: 4, 8, 12, 16, 24, 32, 48. Never arbitrary values.
* Panels get 16px internal padding minimum; cards get 12px to 16px gaps between siblings.
* Section headers include breathing room (24px above, 12px below).
* Alignment is strict: shared left edge for panel content, consistent icon to text gaps of 8px.

## 5. Hierarchy Rules
* One primary action per view region. Primary button uses the accent fill; secondary actions are quiet (outline or ghost).
* Destructive actions are red tinted but never the primary button.
* Empty states are designed: icon, one sentence, one action. No blank voids.

## 6. Dark Mode Aesthetics Specifics
* Shadows are nearly invisible in dark mode; rely on surface elevation and hairline borders instead.
* Avoid large saturated fills; tint accent surfaces at 10 to 16 percent opacity for selected states.
* Focus rings use the accent color at 2px with a 2px offset, always visible on keyboard navigation.
