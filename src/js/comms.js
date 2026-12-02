(function () {
  "use strict";

  const CHANNEL = "CHANNEL_SERVICEPROMPT";
  const PREVIEW_CHANNEL = CHANNEL + "_PREVIEW";
  const seen = new Set();
  let seq = 0;

  const bus = typeof BroadcastChannel !== "undefined" ? new BroadcastChannel(CHANNEL) : null;
  const previewBus =
    typeof BroadcastChannel !== "undefined" ? new BroadcastChannel(PREVIEW_CHANNEL) : null;
  const BUILD = "b" + Date.now();
  let canvasWin = null;

  const isTauri = () =>
    typeof window.__TAURI__ !== "undefined" && typeof window.__TAURI__.core !== "undefined";

  function hasCanvasWindow() {
    return !!(canvasWin && !canvasWin.closed);
  }

  function post(msg) {
    const payload = Object.assign(
      { id: "m" + ++seq + "-" + Date.now(), ts: Date.now() },
      msg
    );
    if (bus) {
      try {
        bus.postMessage(payload);
      } catch (e) {
        /* ignore */
      }
    }
    if (isTauri()) {
      try {
        window.__TAURI__.event.emit("serviceprompt://message", payload);
      } catch (e) {
        /* ignore */
      }
    }
    return payload;
  }

  function onMessage(fn) {
    const wrapped = (data) => {
      if (!data || !data.id) return;
      if (seen.has(data.id)) return;
      seen.add(data.id);
      fn(data);
    };
    if (bus) {
      bus.addEventListener("message", (e) => wrapped(e.data));
    }
    if (isTauri()) {
      try {
        window.__TAURI__.event.listen("serviceprompt://message", (e) => wrapped(e.payload));
      } catch (e) {
        /* ignore */
      }
    }
  }

  function previewPost(msg) {
    const payload = Object.assign(
      { id: "p" + ++seq + "-" + Date.now(), ts: Date.now() },
      msg
    );
    if (previewBus) {
      try {
        previewBus.postMessage(payload);
      } catch (e) {
        /* ignore */
      }
    }
    return payload;
  }

  function onPreviewMessage(fn) {
    if (!previewBus) return;
    previewBus.addEventListener("message", (e) => {
      const data = e.data;
      if (!data || !data.id) return;
      if (seen.has(data.id)) return;
      seen.add(data.id);
      fn(data);
    });
  }

  function invoke(cmd, args) {
    if (isTauri()) {
      return window.__TAURI__.core.invoke(cmd, args || {});
    }
    return Promise.reject(new Error("tauri-unavailable"));
  }

  async function openCanvas() {
    try {
      return await invoke("open_canvas");
    } catch (e) {
      const url = "canvas.html?v=" + BUILD;
      if (canvasWin && !canvasWin.closed) {
        try {
          if (canvasWin.location.href.indexOf("v=" + BUILD) === -1) canvasWin.location.href = url;
          canvasWin.focus();
        } catch (err) {
          /* ignore */
        }
        return true;
      }
      canvasWin = window.open(url, "serviceprompt-canvas");
      if (canvasWin) {
        try {
          canvasWin.focus();
        } catch (err) {
          /* ignore */
        }
      }
      return true;
    }
  }

  async function closeCanvas() {
    post({ type: "CANVAS_CLOSE" });
    try {
      return await invoke("close_canvas");
    } catch (e) {
      if (canvasWin && !canvasWin.closed) {
        try {
          canvasWin.close();
        } catch (err) {
          /* ignore */
        }
      }
      canvasWin = null;
      return true;
    }
  }

  async function canvasStatus() {
    try {
      return await invoke("canvas_status");
    } catch (e) {
      return false;
    }
  }

  window.SP = window.SP || {};
  window.SP.comms = {
    CHANNEL,
    PREVIEW_CHANNEL,
    post,
    onMessage,
    previewPost,
    onPreviewMessage,
    invoke,
    openCanvas,
    closeCanvas,
    hasCanvasWindow,
    canvasStatus,
    isTauri
  };
})();
