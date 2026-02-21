# LinkedIn Helper Extension

## Milestone 2 - LinkedIn Post Detection

This extension detects LinkedIn posts and provides a "Suggest" button to generate comment suggestions.

## Installation (Development)

1. Open Chrome and navigate to `chrome://extensions/`
2. Enable "Developer mode" (toggle in top-right)
3. Click "Load unpacked"
4. Select the `/extension` folder from this project
5. The extension icon should appear in your toolbar

## Usage

### On LinkedIn
1. Go to LinkedIn feed (linkedin.com/feed) or any post page
2. Look for the blue "Suggest" button on each post
3. Click "Suggest" to extract the post text and open the side panel
4. Select a tone and click "Generate suggestions"
5. Select a suggestion and edit it as needed

### Manual Usage
1. Click the extension icon to open the side panel
2. Paste LinkedIn post text in the textarea
3. Select a tone from the dropdown
4. Click "Generate suggestions"
5. Edit and use a suggestion

## Features

- **Post Detection**: Automatically detects posts on LinkedIn feed and post pages
- **One-Click Extract**: Blue "Suggest" button extracts post text automatically
- **Tone Selection**: Choose from Supportive, Insightful, Curious, or Contrarian tones
- **Mock Suggestions**: Placeholder suggestions (API integration coming later)
- **Edit Before Use**: Edit any suggestion before using it
- **Resilient Selectors**: Multiple fallback selectors for LinkedIn's dynamic DOM

## Permissions

- `storage`: For saving preferences (future use)
- `sidePanel`: For the side panel UI
- `host_permissions`: Access to linkedin.com for post detection

## File Structure

```
extension/
├── manifest.json          # Extension configuration
├── background/
│   └── service-worker.js  # Background script & message routing
├── content-script.js      # LinkedIn post detection & button injection
├── content-styles.css     # Styles for injected elements
├── sidepanel/
│   ├── sidepanel.html     # Side panel markup
│   ├── sidepanel.css      # Side panel styles
│   └── sidepanel.js       # Side panel logic
├── utils/
│   └── messaging.js       # Shared messaging utilities
└── icons/                 # Extension icons
```

## Keyboard Shortcuts

- **Ctrl+Enter** (or Cmd+Enter): Generate suggestions from post text

## Troubleshooting

- **Button not appearing**: Scroll to load posts, or refresh the page
- **Text extraction failed**: LinkedIn's DOM may have changed; try pasting text manually
- **Side panel won't open**: Click the extension icon in the toolbar

## What's Next (Future Milestones)

- Milestone 3: Comment pasting into LinkedIn
- API integration for AI-generated suggestions
- Authentication flow
