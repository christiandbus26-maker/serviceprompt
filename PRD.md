# PRD.md (Product Requirements Document)

## 1. Product Name & Purpose
ServicePrompt is a lightweight, cross-platform teleprompter application powered by a Rust (Tauri) backend and web frontend, designed for church operators, worship leaders, singers, and preachers. It works completely offline, consumes minimal system memory, and supports flexible single-monitor or multi-monitor setups.

## 2. Core Functional Requirements

### 2.1 Display & Window Management
* Go Live Control: A prominent button in the Operator View launches or focuses a standalone, standard desktop Canvas window. The app does not auto-detect or lock to external monitors; users can freely drag the window anywhere and fullscreen it on any screen or multi-window setup.
* Responsive Live Display: The Canvas window adapts fluidly to any window size, aspect ratio, or monitor resolution, scaling typography, margins, widgets, and the centered church logo cleanly whether windowed or fullscreen.
* Live Status Indicator: The Go Live button displays a clear active status badge (such as a green badge or pulsating red indicator) when the Canvas window is open, and updates to an offline badge when closed.
* Blank Canvas & Custom Logo: The Clear Canvas button blanks the presentation screen and shows a custom church logo centered on the canvas (if uploaded in settings). Sending new content automatically hides the logo.

### 2.2 Content & Service Management
* Service Plans: Operators can create, rename, and manage service plans containing strictly songs, scripture readings, and announcements.
* Independent Clock & Timer Controls: Live Clock and Timer displays are decoupled from the service setlist. Operators trigger them independently via dedicated "Show Clock" and "Create Timer" buttons in the control bar at any time without interrupting setlist progress.
* Drag-and-Drop Editor: Reorder setlist items and individual song sections (Verse 1, Chorus, Bridge) using drag-and-drop. Users can also add custom sections directly into a song.
* Song Library Update Options: Modifying a song within a setlist gives three saving options:
  1. Update Existing: Overwrite the original library song template.
  2. Save as New: Create a new library entry with a custom title.
  3. Service Only: Keep changes isolated to the current service plan.
* Ad-Hoc Projection Mode: Operators can send any song from the library, scripture verse, or announcement directly to the Canvas display without creating a pre-built service plan first.

### 2.3 Scripture Engine (Offline Local Import)
* Pre-loaded Translations: Comes out of the box with public-domain Bibles (WEB, KJV).
* Local File Parser: Allows users to import custom or copyrighted translations offline using standard database and file formats (.json, .sqlite, .xml, .usfm) via native Rust file dialogs.

### 2.4 Visuals, Styling & UI Craftsmanship
* Dark / Light Modes: Dark Mode is enabled by default. A theme toggle switch is available in the top bar.
* Text Formatting: Custom font sizes, line heights, text margins, and alignment (Left, Center, Right) apply only to Lyrics, Announcements, and Scripture.
* Lucide Icons & Animations: Includes locally bundled Lucide SVG icons. Canvas slide changes feature smooth CSS cross-fade transitions with an option in settings to disable animations for instant slide cuts.
* UI Craftsmanship Standards (Taste, Impeccable, Emil Kowalski):
  * Taste: Clean dark mode aesthetics, balanced margins, crisp hierarchy, and high contrast typography.
  * Impeccable: Zero visual alignment bugs, resilient layout handling for long text, and polished button states.
  * Emil Kowalski: Smooth tactile feedback on button clicks, subtle hover effects, and springy modal transitions (150ms to 250ms).

### 2.5 Operational Aids & Utilities
* Lyrics Preview Option: Operators can preview formatted lyric slides inside the Operator View before projecting them live, inspect full song lyrics from the library or setlist without interrupting the active Canvas, and optionally enable an upcoming lyric line preview on the Canvas display.
* Next Slide Preview: The Operator View displays an "Up Next" preview card. An optional setting allows a subtle preview line (such as Next: Chorus 1) at the bottom of the Canvas.
* Data Backup & Restore: Export all songs, service plans, settings, and imported Bibles into a single .json file. Support importing backup files with Merge or Overwrite modes.
* Hotkey Cheat Sheet: An in-app help modal listing all active keyboard shortcuts, opened by pressing ? or clicking the help button.