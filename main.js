(function () {
  "use strict";

  const PLUGIN_ID = "com.mrjeffagency.iptvplayer";
  const STORAGE_KEY = "iptv_player_playlist";
  const POS_KEY = "iptv_player_pos";
  const DEFAULTS = [
    { title: "Big Buck Bunny (sample)", url: "https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8", type: "video" },
  ];

  const escapeHtml = (value) => String(value == null ? "" : value).replace(/[&<>"']/g, (char) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  }[char]));

  const formatTime = (seconds) => {
    if (!Number.isFinite(seconds) || seconds < 0) return "--:--";
    const total = Math.floor(seconds);
    return Math.floor(total / 60) + ":" + String(total % 60).padStart(2, "0");
  };

  const showToast = (message) => {
    try {
      if (window.toast) window.toast(String(message), 3000);
      else console.log(String(message));
    } catch (error) {
      console.log(String(message));
    }
  };

  class IptvPlayer {
    constructor(baseUrl) {
      this.baseUrl = String(baseUrl || "");
      if (this.baseUrl && !this.baseUrl.endsWith("/")) this.baseUrl += "/";
      this.panel = null;
      this.video = null;
      this.frame = null;
      this.list = [];
      this.index = -1;
      this.sideButton = null;
      this.style = null;
      this.hls = null;
      this.hlsPromise = null;
      this.hlsScript = null;
      this.mode = "auto";
      this.dragHandlers = null;
      this.destroyed = false;
      this.loaded = false;
      this.loadToken = 0;
      this.ownsHls = false;
    }

    init() {
      this.loadList();
      this.injectStyle();
      this.buildPanel();
      this.registerSideButton();
      this.renderList();
      this.restorePosition();
    }

    loadList() {
      try {
        const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || "[]");
        if (Array.isArray(saved) && saved.length) {
          this.list = saved.filter((item) => item && typeof item.url === "string" && item.url)
            .map((item) => ({ title: String(item.title || item.url), url: String(item.url), type: "video" }));
          if (this.list.length) return;
        }
      } catch (error) {
        console.warn("IPTV Player: could not read saved playlist", error);
      }
      this.list = DEFAULTS.map((item) => ({ ...item }));
      this.saveList();
    }

    saveList() {
      try { localStorage.setItem(STORAGE_KEY, JSON.stringify(this.list)); }
      catch (error) { console.warn("IPTV Player: could not save playlist", error); }
    }

    injectStyle() {
      this.style = document.createElement("style");
      this.style.textContent = `
        #iptv-panel{position:fixed;right:12px;bottom:90px;width:360px;max-width:96vw;z-index:9999;display:none;flex-direction:column;background:var(--secondary-color,#1b2230);color:var(--secondary-text-color,#eef3ff);border:1px solid var(--border-color,rgba(255,255,255,.14));border-radius:14px;box-shadow:0 10px 30px rgba(0,0,0,.45);font-family:system-ui,sans-serif;overflow:hidden}
        #iptv-panel.show{display:flex}#iptv-panel.mini .iptv-body{display:none}#iptv-panel.wide{width:min(96vw,680px)}
        .iptv-head{display:flex;align-items:center;gap:8px;padding:10px 12px;background:var(--primary-color,#24314a);touch-action:none;cursor:grab;user-select:none}
        .iptv-head .title{flex:1;font-weight:700;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
        #iptv-panel button{background:transparent;border:0;color:inherit;padding:6px 8px;border-radius:8px;cursor:pointer}#iptv-panel button:active{background:rgba(255,255,255,.12)}
        .iptv-body{display:flex;flex-direction:column;gap:8px;padding:10px}.iptv-video,.iptv-frame{width:100%;max-height:240px;background:#000;border-radius:10px;border:0}
        #iptv-panel.wide .iptv-video,#iptv-panel.wide .iptv-frame{max-height:62vh}.iptv-frame{display:none;min-height:220px}.iptv-frame.show{display:block}.iptv-video.hide{display:none}
        .iptv-now{font-size:12px;opacity:.9;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.iptv-row{display:flex;gap:6px;align-items:center}
        .iptv-row input[type=text],.iptv-row select{flex:1;min-width:0;padding:8px;border-radius:8px;border:1px solid var(--border-color,rgba(255,255,255,.14));background:var(--primary-color,#121826);color:inherit}
        .iptv-row input[type=range]{flex:1;min-width:0}.iptv-btn{background:rgba(255,255,255,.1)!important}.iptv-list{max-height:160px;overflow:auto;display:flex;flex-direction:column;gap:4px}
        .iptv-item{display:flex;gap:6px;align-items:center;padding:8px;border-radius:8px;background:rgba(255,255,255,.05);cursor:pointer}.iptv-item.active{outline:1px solid #5eead4;background:rgba(94,234,212,.12)}
        .iptv-item .name{flex:1;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;font-size:12px}.iptv-item .del{opacity:.8}.iptv-empty{font-size:12px;opacity:.7;padding:8px}
        .iptv-cmd-log{font-size:11px;opacity:.85;max-height:54px;overflow:auto;white-space:pre-wrap}
      `;
      document.head.appendChild(this.style);
    }

    buildPanel() {
      const panel = document.createElement("div");
      panel.id = "iptv-panel";
      panel.innerHTML = `
        <div class="iptv-head"><div class="title">IPTV &amp; Video Player</div><button data-action="mini" title="Minimize" aria-label="Minimize">▁</button><button data-action="close" title="Hide" aria-label="Hide">✕</button></div>
        <div class="iptv-body">
          <video class="iptv-video" controls playsinline preload="metadata"></video>
          <iframe class="iptv-frame" allow="autoplay; fullscreen; picture-in-picture; encrypted-media" allowfullscreen="allowfullscreen" referrerpolicy="no-referrer-when-downgrade" title="Embedded video"></iframe>
          <div class="iptv-now">No stream selected</div>
          <div class="iptv-row"><span class="iptv-cur">0:00</span><input type="range" class="iptv-seek" min="0" max="1000" value="0" aria-label="Seek"><span class="iptv-dur">0:00</span></div>
          <div class="iptv-row"><button class="iptv-btn" data-action="prev" aria-label="Previous">⏮</button><button class="iptv-btn" data-action="play" aria-label="Play or pause">▶</button><button class="iptv-btn" data-action="next" aria-label="Next">⏭</button><span>🔊</span><input type="range" class="iptv-vol" min="0" max="100" value="80" aria-label="Volume"></div>
          <div class="iptv-row"><select class="iptv-mode" aria-label="Playback mode"><option value="auto">Auto</option><option value="video">Direct video</option><option value="embed">Embed/Iframe</option></select><button class="iptv-btn" data-action="fullscreen">Fullscreen</button></div>
          <div class="iptv-row"><input type="text" class="iptv-url" placeholder="Paste IPTV / video / embed URL" aria-label="URL"><button class="iptv-btn" data-action="add">Add</button></div>
          <div class="iptv-row"><input type="text" class="iptv-name" placeholder="Name (optional)" aria-label="Name"><button class="iptv-btn" data-action="playurl">Play</button></div>
          <div class="iptv-row"><input type="text" class="iptv-cmd" placeholder="Command: play &lt;url&gt;, pause, next, volume 50..." aria-label="Player command"><button class="iptv-btn" data-action="cmd">Run</button></div>
          <div class="iptv-cmd-log" aria-live="polite"></div>
          <div class="iptv-row"><button class="iptv-btn" data-action="external">Open External</button><button class="iptv-btn" data-action="clear">Clear List</button></div>
          <div class="iptv-list" aria-label="Playlist"></div>
        </div>`;
      document.body.appendChild(panel);
      this.panel = panel;
      this.video = panel.querySelector(".iptv-video");
      this.frame = panel.querySelector(".iptv-frame");
      this.video.volume = 0.8;
      this.bindEvents();
    }

    bindEvents() {
      this.panel.addEventListener("click", (event) => {
        const actionButton = event.target.closest("[data-action]");
        if (actionButton && actionButton.dataset.action === "delete") {
          const row = actionButton.closest(".iptv-item");
          if (row) this.remove(Number(row.dataset.index));
          return;
        }
        if (actionButton) { this.handleAction(actionButton.dataset.action); return; }
        const item = event.target.closest(".iptv-item");
        if (!item) return;
        const index = Number(item.dataset.index);
        if (event.target.closest(".del")) this.remove(index);
        else this.select(index, true);
      });

      const urlInput = this.panel.querySelector(".iptv-url");
      const nameInput = this.panel.querySelector(".iptv-name");
      [urlInput, nameInput].forEach((input) => input.addEventListener("keydown", (event) => {
        if (event.key === "Enter") this.addFromInputs(true);
      }));
      const seek = this.panel.querySelector(".iptv-seek");
      let seeking = false;
      seek.addEventListener("input", () => { seeking = true; });
      seek.addEventListener("change", () => {
        const duration = this.video.duration;
        if (Number.isFinite(duration) && duration > 0) this.video.currentTime = (Number(seek.value) / 1000) * duration;
        seeking = false;
      });
      this.panel.querySelector(".iptv-vol").addEventListener("input", (event) => {
        this.video.volume = Math.max(0, Math.min(1, Number(event.target.value) / 100));
      });
      this.panel.querySelector(".iptv-mode").addEventListener("change", (event) => {
        this.mode = String(event.target.value || "auto");
        const item = this.list[this.index];
        if (item) this.loadSource(item.url, false);
      });
      this.panel.querySelector(".iptv-cmd").addEventListener("keydown", (event) => { if (event.key === "Enter") this.runCommand(); });
      this.video.addEventListener("timeupdate", () => {
        if (seeking) return;
        const current = this.video.currentTime || 0;
        const duration = this.video.duration;
        this.panel.querySelector(".iptv-cur").textContent = formatTime(current);
        this.panel.querySelector(".iptv-dur").textContent = Number.isFinite(duration) ? formatTime(duration) : "LIVE";
        seek.value = Number.isFinite(duration) && duration > 0 ? String((current / duration) * 1000) : "0";
        seek.disabled = !Number.isFinite(duration) || duration <= 0;
      });
      this.video.addEventListener("play", () => this.syncPlayButton());
      this.video.addEventListener("pause", () => this.syncPlayButton());
      this.video.addEventListener("error", () => {
        if (this.video.getAttribute("src")) showToast("Cannot play this URL. Try Open External or another stream.");
      });
      this.makeDraggable();
    }

    setVisible(show) {
      if (!this.panel) return;
      this.panel.classList.toggle("show", show);
      if (!show) { this.stopPlayback(); return; }
      // load the stream only now that the user opened the panel
      const index = this.index >= 0 ? this.index : (this.list.length ? 0 : -1);
      if (index >= 0 && !this.loaded) this.select(index, false);
    }

    stopPlayback() {
      this.loadToken += 1;
      this.loaded = false;
      this.destroyHls();
      if (this.video) {
        try { this.video.pause(); this.video.removeAttribute("src"); this.video.load(); } catch (error) {}
      }
      this.clearFrame();
      this.syncPlayButton();
    }

    clearFrame() {
      if (this.frame) this.frame.setAttribute("src", "about:blank");   // unloads the embedded page
    }

    handleAction(action) {
      if (action === "close") this.setVisible(false);
      else if (action === "mini") this.panel.classList.toggle("mini");
      else if (action === "add") this.addFromInputs(false);
      else if (action === "playurl") this.addFromInputs(true);
      else if (action === "prev") this.prev();
      else if (action === "next") this.next();
      else if (action === "play") this.togglePlay();
      else if (action === "external") this.openExternal();
      else if (action === "clear") this.clearList();
      else if (action === "fullscreen") this.toggleFullscreen();
      else if (action === "cmd") this.runCommand();
    }

    normalizeUrlInput(value) {
      const raw = String(value || "").trim();
      const iframeMatch = raw.match(/src=["']([^"']+)["']/i);
      if (iframeMatch) return iframeMatch[1];
      return raw;
    }

    addFromInputs(autoplay) {
      const urlInput = this.panel.querySelector(".iptv-url");
      const nameInput = this.panel.querySelector(".iptv-name");
      const url = this.normalizeUrlInput(urlInput.value);
      const name = String(nameInput.value || "").trim();
      if (!url) { showToast("Paste a video or IPTV URL first."); return; }
      if (!/^https?:\/\//i.test(url)) { showToast("Use an http or https URL."); return; }
      const existing = this.list.findIndex((item) => item.url === url);
      urlInput.value = "";
      nameInput.value = "";
      if (existing >= 0) { this.select(existing, autoplay); return; }
      this.list.push({ title: name || this.nameFromUrl(url), url, type: "video" });
      this.saveList();
      this.renderList();
      this.select(this.list.length - 1, autoplay);
    }

    nameFromUrl(url) {
      try {
        const parsed = new URL(url);
        const part = parsed.pathname.split("/").filter(Boolean).pop();
        return part ? decodeURIComponent(part).slice(0, 60) : parsed.hostname;
      } catch (error) { return "Video stream"; }
    }

    select(index, autoplay) {
      const item = this.list[index];
      if (!item) return;
      this.index = index;
      this.panel.querySelector(".iptv-now").textContent = item.title + " — " + item.url;
      this.renderList();
      this.loadSource(item.url, autoplay);
    }

    async loadSource(url, autoplay) {
      const token = ++this.loadToken;
      this.loaded = true;
      this.destroyHls();
      this.video.pause();
      this.video.removeAttribute("src");
      this.video.load();
      this.clearFrame();
      if (this.isEmbedUrl(url)) {
        this.showFrame(url);
        if (autoplay) this.logCmd("Embed loaded. If it does not play, use Open External.");
        return;
      }
      this.showVideo();
      const isHls = /\.m3u8(?:[?#]|$)/i.test(url);
      if (isHls) {
        const canNative = Boolean(this.video.canPlayType("application/vnd.apple.mpegurl") || this.video.canPlayType("application/x-mpegURL"));
        if (canNative) {
          this.video.src = url;
        } else {
          const loaded = await this.ensureHls();
          if (this.destroyed || token !== this.loadToken) return;
          if (loaded && window.Hls && window.Hls.isSupported()) {
            const hls = new window.Hls();
            this.hls = hls;
            hls.on(window.Hls.Events.ERROR, (event, data) => {
              if (data && data.fatal) showToast("HLS stream error. Try Open External.");
            });
            hls.loadSource(url);
            hls.attachMedia(this.video);
          } else {
            showToast("HLS playback is not supported by this WebView.");
            return;
          }
        }
      } else {
        this.video.src = url;
      }
      if (autoplay) {
        try {
          const playPromise = this.video.play();
          if (playPromise && typeof playPromise.catch === "function") playPromise.catch(() => showToast("Playback blocked. Press play or use Open External."));
        } catch (error) { showToast("Playback blocked. Press play or use Open External."); }
      }
      this.syncPlayButton();
    }

    ensureHls() {
      if (window.Hls) return Promise.resolve(true);
      if (this.hlsPromise) return this.hlsPromise;
      if (!this.baseUrl) {
        showToast("Bundled hls.js could not be located.");
        return Promise.resolve(false);
      }
      this.hlsPromise = new Promise((resolve) => {
        const script = document.createElement("script");
        script.src = this.baseUrl + "vendor/hls.min.js";
        script.async = true;
        script.onload = () => {
          this.ownsHls = true;
          if (this.destroyed) { this.removeHlsLibrary(); resolve(false); return; }
          resolve(Boolean(window.Hls));
        };
        script.onerror = () => {
          showToast("Could not load the bundled HLS player.");
          resolve(false);
        };
        this.hlsScript = script;
        document.head.appendChild(script);
      });
      return this.hlsPromise;
    }

    removeHlsLibrary() {
      if (this.hlsScript) { try { this.hlsScript.remove(); } catch (error) {} this.hlsScript = null; }
      if (this.ownsHls) { try { delete window.Hls; } catch (error) { window.Hls = undefined; } }
      this.ownsHls = false;
      this.hlsPromise = null;
    }

    destroyHls() {
      if (this.hls && typeof this.hls.destroy === "function") {
        try { this.hls.destroy(); } catch (error) { console.warn("IPTV Player: HLS cleanup failed", error); }
      }
      this.hls = null;
    }

    isEmbedUrl(url) {
      if (this.mode === "embed") return true;
      if (this.mode === "video") return false;
      if (/\.(mp4|m4v|webm|ogv|ogg|mp3|m4a|aac|wav|m3u8)(?:[?#]|$)/i.test(url)) return false;
      return true;
    }

    showFrame(url) {
      this.video.classList.add("hide");
      this.frame.classList.add("show");
      this.frame.src = url;
      this.syncPlayButton();
    }

    showVideo() {
      this.frame.classList.remove("show");
      this.clearFrame();
      this.video.classList.remove("hide");
    }

    togglePlay() {
      if (!this.loaded) {
        if (!this.list.length) { showToast("Add a stream URL first."); return; }
        this.select(this.index >= 0 ? this.index : 0, true);
        return;
      }
      if (this.frame.classList.contains("show")) { showToast("Use the embedded player controls to play this video."); return; }
      if (this.video.paused) {
        const result = this.video.play();
        if (result && result.catch) result.catch(() => showToast("Playback blocked. Press play or use Open External."));
      } else this.video.pause();
    }

    syncPlayButton() {
      if (!this.panel) return;
      const button = this.panel.querySelector('[data-action="play"]');
      if (button) button.textContent = this.video && !this.video.paused ? "⏸" : "▶";
    }

    prev() {
      if (!this.list.length) return;
      this.select((this.index - 1 + this.list.length) % this.list.length, true);
    }

    next() {
      if (!this.list.length) return;
      this.select((this.index + 1) % this.list.length, true);
    }

    openExternal() {
      const item = this.list[this.index];
      const url = item && item.url;
      if (!url) { showToast("Select a stream first."); return; }
      try {
        const opened = window.open(url, "_blank");
        if (!opened) showToast("External opening was blocked by the WebView.");
      } catch (error) { showToast("Could not open this URL externally."); }
    }

    async toggleFullscreen() {
      const target = this.frame.classList.contains("show") ? this.frame : this.video;
      try {
        if (document.fullscreenElement) await document.exitFullscreen();
        else if (target.requestFullscreen) await target.requestFullscreen();
        else if (target.webkitEnterFullscreen) target.webkitEnterFullscreen();
        else {
          this.panel.classList.toggle("wide");
          showToast("Expanded player. Fullscreen is not available in this WebView.");
        }
      } catch (error) {
        this.panel.classList.toggle("wide");
        showToast("Fullscreen is not available in this WebView.");
      }
    }

    remove(index) {
      if (index < 0 || index >= this.list.length) return;
      this.list.splice(index, 1);
      if (this.index === index) {
        this.index = -1;
        this.loaded = false;
        this.loadToken += 1;
        this.destroyHls();
        this.video.pause();
        this.video.removeAttribute("src");
        this.video.load();
        this.clearFrame();
        this.showVideo();
        this.panel.querySelector(".iptv-now").textContent = "No stream selected";
      } else if (this.index > index) this.index -= 1;
      this.saveList();
      this.renderList();
    }

    clearList() {
      this.list = [];
      this.index = -1;
      this.loaded = false;
      this.loadToken += 1;
      this.destroyHls();
      this.video.pause();
      this.video.removeAttribute("src");
      this.video.load();
      this.clearFrame();
      this.showVideo();
      this.panel.querySelector(".iptv-now").textContent = "No stream selected";
      this.saveList();
      this.renderList();
    }

    renderList() {
      if (!this.panel) return;
      const list = this.panel.querySelector(".iptv-list");
      if (!this.list.length) { list.innerHTML = '<div class="iptv-empty">Playlist is empty. Add a stream URL above.</div>'; return; }
      list.innerHTML = this.list.map((item, index) => `
        <div class="iptv-item${index === this.index ? " active" : ""}" data-index="${index}">
          <span class="name" title="${escapeHtml(item.url)}">${escapeHtml(item.title)}</span>
          <button class="del" data-action="delete" title="Remove" aria-label="Remove ${escapeHtml(item.title)}">✕</button>
        </div>`).join("");
    }

    logCmd(message) {
      if (!this.panel) return;
      this.panel.querySelector(".iptv-cmd-log").textContent = String(message);
    }

    runCommand() {
      const input = this.panel.querySelector(".iptv-cmd");
      const command = String(input.value || "").trim();
      if (!command) return;
      const lower = command.toLowerCase();
      if (lower === "pause" || lower === "stop") { this.video.pause(); this.logCmd("Paused."); }
      else if (lower === "play" || lower === "resume") { this.togglePlay(); this.logCmd("Play requested."); }
      else if (lower === "next") { this.next(); this.logCmd("Playing next item."); }
      else if (lower === "prev" || lower === "previous") { this.prev(); this.logCmd("Playing previous item."); }
      else if (lower === "fullscreen") { this.toggleFullscreen(); this.logCmd("Fullscreen requested."); }
      else if (lower === "open external") { this.openExternal(); this.logCmd("Opening current URL externally."); }
      else if (/^volume\s+\d{1,3}$/.test(lower)) {
        const volume = Math.max(0, Math.min(100, Number(lower.split(/\s+/)[1])));
        this.video.volume = volume / 100;
        this.panel.querySelector(".iptv-vol").value = String(volume);
        this.logCmd("Volume set to " + volume + "%.");
      } else if (lower.startsWith("play ")) {
        const url = this.normalizeUrlInput(command.slice(5).trim());
        if (!/^https?:\/\//i.test(url)) this.logCmd("Provide an http or https URL after 'play'.");
        else {
          let index = this.list.findIndex((item) => item.url === url);
          if (index < 0) {
            this.list.push({ title: this.nameFromUrl(url), url, type: "video" });
            this.saveList();
            index = this.list.length - 1;
          }
          this.select(index, true);
          this.logCmd("Playing " + url);
        }
      } else this.logCmd("Command not recognized. Try play <url>, pause, next, prev, volume 50, fullscreen, or open external.");
      input.value = "";
    }

    registerSideButton() {
      try {
        if (!window.acode || typeof window.acode.require !== "function") return;
        const SideButton = window.acode.require("sideButton");
        if (typeof SideButton !== "function") return;
        this.sideButton = SideButton({
          text: "IPTV Player",
          icon: "play_arrow",
          onclick: () => this.setVisible(!this.panel.classList.contains("show")),
          backgroundColor: "#24314a",
          textColor: "#eef3ff",
        });
        if (this.sideButton && typeof this.sideButton.show === "function") this.sideButton.show();
      } catch (error) { console.warn("IPTV Player: side button unavailable", error); }
    }

    makeDraggable() {
      const header = this.panel.querySelector(".iptv-head");
      const onDown = (event) => {
        if (event.target.closest("button")) return;
        const rect = this.panel.getBoundingClientRect();
        const startX = event.clientX;
        const startY = event.clientY;
        const startLeft = rect.left;
        const startTop = rect.top;
        this.panel.style.left = startLeft + "px";
        this.panel.style.top = startTop + "px";
        this.panel.style.right = "auto";
        this.panel.style.bottom = "auto";
        const onMove = (moveEvent) => {
          const maxLeft = Math.max(0, window.innerWidth - this.panel.offsetWidth);
          const maxTop = Math.max(0, window.innerHeight - this.panel.offsetHeight);
          const left = Math.min(maxLeft, Math.max(0, startLeft + moveEvent.clientX - startX));
          const top = Math.min(maxTop, Math.max(0, startTop + moveEvent.clientY - startY));
          this.panel.style.left = left + "px";
          this.panel.style.top = top + "px";
        };
        const onUp = () => {
          document.removeEventListener("pointermove", onMove);
          document.removeEventListener("pointerup", onUp);
          this.savePosition();
        };
        document.addEventListener("pointermove", onMove);
        document.addEventListener("pointerup", onUp);
        this.dragHandlers = { onMove, onUp };
      };
      header.addEventListener("pointerdown", onDown);
    }

    savePosition() {
      try {
        if (this.panel.style.left && this.panel.style.top) {
          localStorage.setItem(POS_KEY, JSON.stringify({ left: this.panel.style.left, top: this.panel.style.top }));
        }
      } catch (error) {}
    }

    restorePosition() {
      try {
        const position = JSON.parse(localStorage.getItem(POS_KEY) || "null");
        if (position && /^\d+(?:\.\d+)?px$/.test(position.left) && /^\d+(?:\.\d+)?px$/.test(position.top)) {
          this.panel.style.left = position.left;
          this.panel.style.top = position.top;
          this.panel.style.right = "auto";
          this.panel.style.bottom = "auto";
        }
      } catch (error) {}
    }

    destroy() {
      this.destroyed = true;
      this.loadToken += 1;
      this.destroyHls();
      this.removeHlsLibrary();
      if (this.video) {
        try { this.video.pause(); this.video.removeAttribute("src"); this.video.load(); } catch (error) {}
      }
      if (this.frame) this.clearFrame();
      if (this.dragHandlers) {
        document.removeEventListener("pointermove", this.dragHandlers.onMove);
        document.removeEventListener("pointerup", this.dragHandlers.onUp);
        this.dragHandlers = null;
      }
      if (this.sideButton && typeof this.sideButton.hide === "function") this.sideButton.hide();
      if (this.panel) this.panel.remove();
      if (this.style) this.style.remove();
      this.panel = null;
      this.video = null;
      this.frame = null;
      this.sideButton = null;
    }
  }

  let pluginInstance = null;
  if (window.acode && typeof window.acode.setPluginInit === "function") {
    window.acode.setPluginInit(PLUGIN_ID, async (baseUrl) => {
      if (pluginInstance) pluginInstance.destroy();
      pluginInstance = new IptvPlayer(baseUrl);
      pluginInstance.init();
    });
    window.acode.setPluginUnmount(PLUGIN_ID, () => {
      if (pluginInstance) pluginInstance.destroy();
      pluginInstance = null;
    });
  }
})();
