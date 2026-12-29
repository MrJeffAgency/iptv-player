# Changelog

## 1.3.0
- Requires Acode version code 1034 or newer (older versions let websites in an iframe reach Acode's native features)
- No stream is loaded when Acode starts; the player loads only after you open the panel or press play
- Playback stops when the panel is hidden (video paused, embedded page unloaded)
- On unmount the hls.js script and `window.Hls` are removed
- Renamed "Boss AI" to "Command box" (it is a command box, not AI)
- Added LICENSE (MIT) and a `repository` link in plugin.json

## 1.2.1
- Repaired the incomplete plugin source and restored the required Acode init/unmount lifecycle registrations.
- Bundled hls.js locally and removed the CDN runtime dependency.
- Fixed direct-video versus HLS playback selection, playlist removal, and mode switching.
- Added cleanup for playback, UI, side button, and drag handlers when the plugin is unloaded.

## 1.2.0
- Intended release; rejected because the submitted main.js was truncated and could not load.

## 1.1.0
- Added embed/iframe playback support (including pasted iframe code).
- Added fullscreen button and expanded-player fallback.
- Added command box for quick playback commands.
- Better handling of streams that fail to play inside WebView.

## 1.0.0
- Initial release.
- Play IPTV and direct video URLs.
- Saved playlist, floating panel, side button, external open fallback.
