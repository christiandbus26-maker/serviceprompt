# AGENTS.md

## Project Overview
ServicePrompt is a 100% offline desktop church teleprompter application built using Rust (Tauri framework) for the native backend and HTML5, CSS3, and jQuery (Vanilla JS) for the frontend. It uses a dual-window system: an Operator View (control desk) and a Canvas View (responsive presentation display for singers and preachers).

## Development Rules & Principles
* Desktop Runtime: Use Rust with the Tauri framework for cross-platform desktop packaging, standard multi-window management, and native file dialogs. Do not implement automatic external monitor detection; the Canvas window must be a standard draggable, resizable window that users can position and fullscreen manually anywhere.
* Frontend Technology Limits: Use HTML5, CSS3, jQuery, and Vanilla JavaScript. Do not introduce modern web frameworks like React, Vue, or Angular.
* Offline Requirement: All assets, libraries, and fonts must be bundled locally inside the Tauri application bundle. Never use external CDN links for scripts, stylesheets, or icons (for example, Lucide icons must be bundled locally as SVGs).
* Communication Protocol: Primary window synchronization must use the BroadcastChannel API or Tauri Event/IPC commands.
* Database Management: Use Dexie.js as an abstraction layer over IndexedDB for local storage, or Tauri SQL/FS plugins where native file access is required.
* User Interface Guidelines: Default theme is Dark Mode. Font styling options (size, alignment, margins) apply strictly to Lyrics, Announcements, and Scripture. Live Clock and Timer widgets use dedicated visual layouts and operate independently of the service setlist.
* Punctuation Guideline: Do not use em dashes anywhere in user interface labels, notification messages, or system code comments.

## Mandatory Skill Directory Integration
Whenever creating or editing designs, CSS layouts, visual components, or micro-interactions, the AI Coding Agent MUST locate and load the local skills stored in the project directory under `./agents/`:

* `./agents/taste/` : Read and follow these rules for visual hierarchy, typography, color balance, and dark mode aesthetics.
* `./agents/impeccable/` : Read and follow these rules for pixel perfection, defensive layout spacing, error-free component structure, and edge-case text handling.
* `./agents/emil/` : Read and follow these rules for fluid animations, spring transitions (150ms to 250ms), hover states, and tactile button feedback.

### Execution Workflow for AI Coding Agents
1. Before writing any frontend code (HTML, CSS, or UI JavaScript), inspect the skill files inside `./agents/taste/`, `./agents/impeccable/`, and `./agents/emil/`.
2. Apply the guidelines from all three skill folders to every layout and design decision.
3. Ensure every component meets the criteria in these local skill directories before marking a task complete.