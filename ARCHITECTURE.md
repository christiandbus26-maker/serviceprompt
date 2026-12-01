# ARCHITECTURE.md

## 1. System Overview

```
+-------------------------------------------------------------------+
|                     RUST / TAURI CORE PROCESS                     |
|          (Window Management, Native File Dialogs, IPC)            |
+-------------------------------------------------------------------+
                  |                                 |
                  v                                 v
   +------------------------------+   +------------------------------+
   |   OPERATOR WEBVIEW WINDOW    |   |    CANVAS WEBVIEW WINDOW     |
   |   (Control Deck UI)          |   |    (Responsive Live Display) |
   +------------------------------+   +------------------------------+
                  |                                 |
                  +--- BroadcastChannel / Tauri IPC-+
                                    |
                                    v
                     +------------------------------+
                     |    IndexedDB (via Dexie.js)   |
                     | - Songs & Service Setlists   |
                     | - Imported Bible Databases   |
                     | - App Settings & Church Logo |
                     +------------------------------+
```

## 2. Storage Architecture (IndexedDB / Dexie.js)

The local storage system contains five main object stores:

| Store Name | Primary Key | Stored Data |
| :--- | :--- | :--- |
| songs | id (auto) | Title, artist, default section layout, lyrics blocks |
| services | id (auto) | Service name, date, ordered setlist array (songs, scriptures, announcements), section overrides |
| scriptures | translation_code | Verse text, book, chapter, verse index, translation metadata |
| settings | key | UI theme, canvas margins, text alignments, preview toggles, animation toggle |
| media | key | Base64 encoded church logo image and image metadata |

## 3. Communication Protocol

1. State Dispatch: When the operator clicks a setlist item, triggers an ad-hoc item, toggles the independent Clock/Timer, or presses a hotkey, the Operator View broadcasts a message payload via the BroadcastChannel (e.g., CHANNEL_SERVICEPROMPT) or Tauri's `emit` event system.
2. Payload Structure:
   ```json
   {
     "type": "RENDER_CONTENT",
     "contentType": "LYRIC",
     "mainText": "Amazing grace, how sweet the sound",
     "nextText": "Next: Verse 2",
     "styling": {
       "fontSize": "64px",
       "fontFamily": "Montserrat",
       "alignment": "center",
       "margin": "40px",
       "lineHeight": "1.3"
     }
   }
   ```
3. Canvas Execution: The Canvas Webview listens for incoming messages, scales the layout responsively to fit the current window bounds, updates its CSS properties, and triggers a smooth cross-fade transition to display the content.

## 4. Rust / Tauri Native Capabilities
* Standard Multi-Window Management: Uses Tauri's WebviewWindow API to spawn and focus a standard, resizable, draggable Canvas window that the user can position and fullscreen manually on any display or multi-window workspace without automatic monitor locking.
* Native File I/O: Uses Rust commands and tauri-plugin-dialog / tauri-plugin-fs for fast local Bible parsing and .json backup exports without browser sandbox limitations.

## 5. UI Craftsmanship & Animation Architecture
* Taste Layer: Minimalist control panels with clean contrast, high readability dark themes, and structured card blocks.
* Impeccable Layer: Responsive CSS Grid/Flexbox layouts with fluid viewport units (`clamp()`, `vw`, `vh`) and defensive styling (word wrap, ellipsis for long names, rigid aspect ratios for logo containers) so the Canvas scales cleanly at any window dimension.
* Emil Kowalski Motion System: CSS variables managing uniform transition durations (--speed-fast: 150ms, --speed-normal: 250ms) using cubic-bezier easing for elastic micro-interactions on button pushes, drawer slides, and slide fades.