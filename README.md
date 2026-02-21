# LinkedIn Helper

A Chrome Extension with Side Panel UI + Web App for authentication.

## Project Structure

```
├── extension/          # Chrome Extension (Manifest V3)
│   ├── manifest.json
│   ├── background/     # Service worker
│   ├── sidepanel/      # Side panel UI
│   ├── content-script.js
│   └── utils/          # Shared helpers
│
├── src/                # Web App (React + Vite)
│   ├── pages/
│   │   ├── Index.tsx           # Landing page
│   │   └── ExtensionConnect.tsx # Extension connection page
│   └── components/
```

## Quick Start

### Web App

```bash
npm install
npm run dev
```

Open http://localhost:5173

### Chrome Extension

1. Open `chrome://extensions/`
2. Enable **Developer mode**
3. Click **Load unpacked**
4. Select the `/extension` folder

### Test the Extension

1. Navigate to https://www.linkedin.com
2. Click the extension icon → Side Panel opens
3. Click **Ping Background** → Should log success
4. Click **Ping Content Script** → Should log success with URL

## Milestone 0 Checklist

- [x] Extension folder structure
- [x] Manifest V3 with minimal permissions
- [x] Side Panel registered and functional
- [x] Background service worker with message handling
- [x] Content script placeholder (LinkedIn only)
- [x] Web app landing page
- [x] Extension connect route placeholder
- [x] Message passing: SidePanel ↔ Background ↔ Content

## File Locations

| Purpose | Location |
|---------|----------|
| Extension manifest | `/extension/manifest.json` |
| Service worker | `/extension/background/service-worker.js` |
| Content script | `/extension/content-script.js` |
| Side panel UI | `/extension/sidepanel/` |
| Web app pages | `/src/pages/` |
| Shared components | `/src/components/` |

## Development Notes

- Extension and web app are **completely separate** codebases
- Extension uses vanilla JS (no build step required)
- Web app uses React + Vite + TypeScript
- Future: Extension will communicate with web app for auth tokens
