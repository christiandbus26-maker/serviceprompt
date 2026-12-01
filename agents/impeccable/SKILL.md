# Impeccable: Pixel Perfection and Defensive Layout Rules

Apply these rules to every component and screen in ServicePrompt.

## 1. Zero Overflow Mandate
* No text may overflow, clip, or shift layout at any window size from 320px wide to 8K fullscreen.
* Every truncatable text node uses `min-width: 0` on its flex parent, `overflow: hidden`, and `text-overflow: ellipsis` with `white-space: nowrap` where truncation is intended.
* Canvas lyric text uses fluid sizing: `clamp()` on viewport units with per content length scaling so the longest line always fits.
* Long unbroken strings (URLs, filenames) use `overflow-wrap: anywhere`.

## 2. Responsive Canvas Integrity
* The Canvas renderer must adapt cleanly to any aspect ratio: use `100dvh`/`100dvw` containers, `clamp()` typography, and safe margins as a percentage of viewport (`max(24px, 4vmin)`).
* Fixed aspect ratio containers (logo, preview thumbnails) use `aspect-ratio` and never distort their contents (`object-fit: contain`).
* Test matrix: windowed small (640x360), windowed tall (600x1000), fullscreen 1080p, fullscreen ultrawide, fullscreen 4K.

## 3. Defensive Component Structure
* Every interactive element has default, hover, active, focus-visible, disabled, and loading states defined explicitly.
* Buttons never collapse below 32px height and have minimum 8px label padding.
* Lists handle four states: empty, one item, many items (scrollable), and extremely long single names (ellipsis with `title` attribute for full text).
* Modals clamp to viewport: `max-height: min(85dvh, ...)` with internal scroll regions, never page scroll.

## 4. Error Free Structure
* No layout shift on state change: reserve space for badges and status indicators; use fixed height rows in setlist items.
* z-index is layered by contract: base 0, sticky 10, dropdown 20, modal 30, toast 40. No arbitrary values.
* Form controls align on a shared grid; labels never wrap into inputs.
* Scrollbars are styled and slim in dark mode but remain visible and keyboard scrollable.

## 5. Edge Case Text Handling
* Scripture references, song titles, and timers use tabular numbers (`font-variant-numeric: tabular-nums`) so digits do not jitter.
* Emphasis and quotes in verses must not break line height rhythm.
* Two character locale codes and short labels get `min-width` protection so they never wrap mid word.

## 6. Validation Checklist (must pass before task completion)
1. Resize across the test matrix: zero clipped text, zero horizontal scrollbars.
2. Long content pass: 200 character song title, 60 character verse, 10 digit timer.
3. Keyboard pass: full tab order, visible focus, Enter and Space activate controls, Escape closes modal.
4. Contrast pass on both themes.
5. No element overlaps at any size; badges never push siblings.
