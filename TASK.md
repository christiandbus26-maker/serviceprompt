# TASKS.md

## Phase 1: Project Setup & Shell
- [x] Initialize Rust / Tauri project structure (`src-tauri/`) with two Webview window configurations (operator.html and canvas.html).
- [x] Configure Tauri capabilities and permissions for standard multi-window creation and local file dialogs.
- [x] Install Dexie.js and bundle Lucide SVG icons locally in the frontend assets directory.
- [x] Configure BroadcastChannel and Tauri event communication between the Operator window and Canvas pop-out window.
- [x] Implement Dark Mode stylesheet as default with a header toggle switch for Light Mode (apply `./agents/taste/` principles).

## Phase 2: Local Storage & Scripture Engine
- [x] Set up Dexie.js database schema for songs, services, scriptures, settings, and media.
- [x] Pre-load public domain Bible translations (WEB, KJV) into IndexedDB.
- [x] Build the Local File Import Engine using Tauri file dialogs and Rust/JS parsers to load .json, .sqlite, .xml, and .usfm Bible files offline.
- [x] Implement custom Church Logo upload with local IndexedDB storage and clear canvas background render logic.

## Phase 3: Operator UI & Setlist Management
- [x] Build Song Library interface with search, edit, create, and section anchor capabilities.
- [x] Add a Lyrics Preview pane in the Operator View to inspect formatted lyric slides and song sections before pushing to the Canvas.
- [x] Build Service Plan builder supporting songs, scriptures, and announcements with drag-and-drop reordering for setlist items and individual song sections.
- [x] Implement Song Library Update modal with options: Update Existing, Save as New, and Service Only.
- [x] Add ad-hoc "Send to Canvas" controls across Song Library, Scripture Search, and Announcements modules.
- [x] Apply `./agents/emil/` motion skill to drag-and-drop sorting feedback and modal appearances.

## Phase 4: Canvas Display & Presentation Controls
- [x] Build a fully responsive Canvas View renderer using fluid CSS scaling so lyrics, scripture, announcements, timers, clocks, and the logo adapt cleanly to any window size or resolution.
- [x] Implement Go Live button to open/focus a draggable, resizable Canvas window with visual active/offline status indicator badges, and support manual fullscreen toggling.
- [x] Implement independent "Show Clock" toggle and "Create Timer" modal/controls in the Operator utility bar so time displays operate separately from the setlist.
- [x] Build Clear Canvas functionality to clear content and render the centered church logo background.
- [x] Implement "Up Next" preview generation and optional Canvas lyric line preview beneath the active stanza for worship singers.
- [x] Add alignment (Left, Center, Right), text margin, and line-height sliders in settings.
- [x] Validate `./agents/impeccable/` skill standards: ensure zero text overflow bugs across windowed and fullscreen dimensions.

## Phase 5: Backup, Utilities & Final Polish
- [x] Build Data Backup and Restore module using native Tauri save/open dialogs with .json export and import options (Merge vs Overwrite).
- [x] Create Hotkey Cheat Sheet modal triggered by pressing ? or clicking the help button.
- [x] Implement subtle CSS slide transitions (150ms to 250ms) and add a toggle switch in settings to disable animations for instant cuts.
- [x] Review full UI across Operator and Canvas views against `./agents/taste/`, `./agents/impeccable/`, and `./agents/emil/` standards.
- [ ] Compile and test native Rust/Tauri offline installers for Windows (.msi/.exe), macOS (.dmg), and Linux (.AppImage/.deb).
  - Blocked in this environment: the Rust toolchain (rustup/cargo) and Windows MSVC build tools are not installed. All source files are in place; run `npm install` then `npm run tauri build` on a machine with Rust and the platform build tools to produce installers.