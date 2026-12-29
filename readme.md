# IPTV & Video Player

Play IPTV streams, direct video URLs, and web video embeds from inside the Acode editor.

## Features

- Play direct video URLs (`mp4`, `webm`, `ogg`, and similar formats).
- Play HLS `.m3u8` streams using native HLS support or the bundled `hls.js` player.
- Play embed/iframe URLs (paste a URL or full `<iframe ...>` code).
- Use the command box (type `play <url>`, `pause`, etc.) for quick actions such as `play <url>`, `pause`, `next`, `prev`, `volume 50`, `fullscreen`, and `open external`.
- Save links to a local playlist.
- Expand the player or request fullscreen, subject to Android/WebView support.
- Open a stream in the external browser if the embedded player cannot play it.

## How to use

1. Install the plugin ZIP in Acode (requires an Acode version with version code 1034 or newer).
2. Tap the **IPTV Player** side button. Nothing is loaded until you open the panel, and playback stops when you hide it.
3. Paste a URL (or iframe code) and press **Add** or **Play**.
4. Choose **Auto**, **Direct video**, or **Embed/Iframe** mode if needed.

## Notes

- The `hls.js` browser bundle is included in the plugin ZIP; runtime playback does not fetch it from a CDN.
- Some streams block embedding or require DRM, tokens, or request headers that a simple WebView player cannot provide.
- If a stream does not play inside Acode, use **Open External**.
- Fullscreen depends on Android/WebView and the embedded site.
- Source code: https://github.com/MrJeffAgency/iptv-player
- This plugin is MIT-licensed (see `LICENSE`). The bundled `hls.js` library is distributed under Apache-2.0; see `vendor/HLS-LICENSE`.
