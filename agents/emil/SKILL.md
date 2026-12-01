# Emil: Motion System Rules

Apply these motion rules to every interactive surface in ServicePrompt.

## 1. Duration Tokens
* All animation durations come from CSS variables, never raw values scattered in code:
  - `--speed-fast: 150ms` for hovers, button feedback, toggles, small fades
  - `--speed-normal: 250ms` for modals, drawers, slide transitions, toasts
* Nothing animates longer than 250ms. Live operation must feel instant.

## 2. Easing
* Entrances: `cubic-bezier(0.2, 0.9, 0.3, 1)` (springy, settles forward).
* Exits: `cubic-bezier(0.4, 0, 0.7, 0.2)` (quick leave, no bounce).
* Canvas cross-fade uses plain `ease-out` at `--speed-normal` with opacity plus a 2 to 4px upward drift for the incoming slide, no scale bounce on projector text.

## 3. Tactile Feedback
* Buttons scale to 0.97 on `:active` with `transform-origin: center` and restore on release at `--speed-fast`.
* Toggle switches animate the thumb travel and color in one combined transition.
* Drag-and-drop: lifted item elevates with shadow and slight scale (1.02), siblings shift with 150ms transform transitions, drop settles with a soft spring. No jitter, no layout thrash.
* Hover states change background or border, never font size or weight (no text reflow).

## 4. Modal and Drawer Choreography
* Modal entrance: overlay fades to 60 percent, panel fades and rises 8px, both at `--speed-normal` with the entrance easing.
* Exit is faster than entrance in perceived weight but uses the same token; panel falls 4px, no reverse bounce.
* Focus is trapped, and animation respects `prefers-reduced-motion` plus the in-app "Disable Animations" setting by jumping to end state instantly.

## 5. Instant Cut Mode
* The settings toggle "Disable Animations" sets `--speed-fast: 0ms` and `--speed-normal: 0ms` on the root, making every transition (including Canvas cross-fades) an instant cut.
* With animations disabled, no transition callbacks should be required for correctness; state must never depend on animation end events alone.

## 6. Restraint
* One motion idea per interaction. No simultaneous spin, bounce, and fade.
* Looping animations (live pulse badge, timer blink) are subtle: opacity 1 to 0.5 at 1200ms to 1600ms, pausable, and never applied to text the congregation reads.
