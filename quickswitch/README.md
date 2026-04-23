# QuickSwitch

QuickSwitch is a multi-account session switcher Chrome extension that lets you save and restore login sessions across sites like Claude.ai, ChatGPT, Gemini, and Perplexity.

## Features

- **Multi-Account Support**: Save multiple sessions for each supported site.
- **Easy Switching**: Switch between accounts with a single click.
- **Privacy First**: All data is stored locally in your browser. Zero telemetry, no external requests.
- **Data-Driven**: Easily add support for new sites by contributing a JSON config.

## Installation (Developer Mode)

1. Clone this repository or download the source code.
2. Open Chrome and navigate to `chrome://extensions/`.
3. Enable "Developer mode" in the top right corner.
4. Click "Load unpacked" and select the `quickswitch` directory.

## Contributing a New Site

To add support for a new site, create a new JSON file in the `sites/` directory.

### Config Schema

```json
{
  "id": "site-id",
  "name": "Site Name",
  "domain": "site.com",
  "domains": ["site.com", "sub.site.com"],
  "loginUrl": "https://site.com/login",
  "capture": {
    "cookies": "*",
    "localStorage": ["key1", "key2"]
  },
  "hooks": {
    "postRestore": "reload"
  },
  "detection": {
    "loggedInSelector": ".user-profile-icon"
  }
}
```

- `id`: Unique identifier for the site.
- `domain`: Primary domain shown in the UI.
- `domains`: List of domains to capture cookies from.
- `capture.cookies`: `"*"` to capture all cookies or an array of specific cookie names.
- `capture.localStorage`: Array of localStorage keys to capture.
- `hooks.postRestore`: Action to perform after restoring (e.g., `"reload"`).
- `detection.loggedInSelector`: CSS selector to check if a user is logged in.

## Privacy Guarantee

QuickSwitch respects your privacy.
- All session data (cookies, localStorage) is stored using `chrome.storage.local`.
- Data never leaves your machine.
- No analytics or tracking.
