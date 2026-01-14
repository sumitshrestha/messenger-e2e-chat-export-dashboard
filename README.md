# Messenger Archive Viewer

A lightweight Electron app to browse Facebook Messenger end‑to‑end encrypted (E2EE) archive exports locally on your desktop. Select a folder containing your exported JSON and media, and quickly navigate conversations with caching for fast subsequent loads.

## Features
- Local-first viewer: Reads JSON and media directly from a chosen folder.
- Fast incremental loads: Caches processed chats into a `.cache` directory (with `index.json`).
- Link previews: Fetches Open Graph (title/description/image) for shared links.
- Media on demand: Loads images/videos only when needed for efficiency.
- Safety by default: `contextIsolation: true`, `nodeIntegration: false`, and a restrictive CSP.

## Requirements
- Node.js 18+ and npm (for development)
- Windows for packaged builds (electron-builder configuration targets Windows/NSIS)

## Getting Started
1. Install dependencies:
   ```bash
   npm install
   ```
2. Run in development:
   ```bash
   npm start
   ```
3. In the app, click "Open Messenger Folder" and select the root of your Messenger archive export.

## Scripts
- Start the app in development:
  ```bash
  npm start
  ```
- Build a Windows installer (outputs to `dist/`):
  ```bash
  npm run build
  ```

## Build/Packaging
- Uses `electron-builder` with NSIS target for Windows (`x64`).
- Output artifacts are written to `dist/`.
- Configuration is defined under the `build` key in `package.json`.

## Usage Tips
- Chat list is sorted by most recent message. Select a chat to view messages.
- The app attempts to detect avatars from image files in the archive (e.g., files with name hints like `avatar`/`profile`).
- Link previews fetch metadata from the internet when rendering messages that contain URLs.

## Archive Folder Expectations
- The folder should include JSON files exported from Messenger. Expected keys within each chat JSON include:
  - `participants`: Array of participant names.
  - `messages`: Array of message objects (text, media references, timestamps, etc.).
  - `threadName`: Optional display name for group chats.
- Media files (images/videos) are discovered alongside JSON and loaded on demand.

## Caching
- On first load, processed JSON is written to `.cache/` inside the selected archive folder.
- `.cache/index.json` tracks cached threads for faster startup and sorting.
- Cache entries are refreshed automatically if the source JSON is newer than the cached file.

## Privacy & Network
- All parsing and viewing of your archive occurs locally.
- If a message includes a URL, the app may request Open Graph metadata and a preview image from the internet for that URL.
- If you prefer no network activity, avoid opening messages with links or use a network-restricted environment.

## Security
- Renderer runs with `contextIsolation: true` and `nodeIntegration: false`.
- A strict Content Security Policy (CSP) is applied in the renderer HTML to restrict sources.

## Troubleshooting
- Nothing appears after selecting a folder:
  - Ensure the folder contains Messenger JSON files at the top level or within subfolders.
  - Invalid or partially exported JSON files will be skipped.
- Slow first load:
  - Initial parsing can take time on large archives. Subsequent runs will be faster due to caching.
- Link previews not showing:
  - Some sites do not provide Open Graph data, or the preview image may fail to load.
- Windows SmartScreen on installer:
  - Unsigned builds may trigger SmartScreen. You can proceed after acknowledging the warning (or sign the build).

## Project Structure
- [index.html](index.html): UI for sidebar, chat list, and messages.
- [main.js](main.js): Electron main process, folder selection, file walking, caching, and link preview fetching.
- [preload.js](preload.js): Secure bridge exposing minimal APIs to the renderer.
- [package.json](package.json): App metadata, scripts, and `electron-builder` configuration.

## Notes
- This project currently targets Windows builds via `electron-builder --win`. To target other platforms, extend the `build` configuration accordingly.
