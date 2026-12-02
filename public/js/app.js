/* IntraShare dashboard */
(() => {
  const state = {
    user: null,
    files: [],
    query: "",
    sort: "newest",
  };

  const $ = (id) => document.getElementById(id);

  const els = {
    grid: $("grid"),
    empty: $("empty"),
    fileCount: $("fileCount"),
    statFiles: $("statFiles"),
    statSize: $("statSize"),
    search: $("search"),
    sort: $("sort"),
    dropzone: $("dropzone"),
    fileInput: $("fileInput"),
    browseBtn: $("browseBtn"),
    queue: $("queue"),
    refreshBtn: $("refreshBtn"),
    logoutBtn: $("logoutBtn"),
    activityBtn: $("activityBtn"),
    avatar: $("avatar"),
    userName: $("userName"),
    userRole: $("userRole"),
    serverLabel: $("serverLabel"),
    limitLabel: $("limitLabel"),
    modal: $("modal"),
    modalCard: document.querySelector(".modal-card"),
    modalTitle: $("modalTitle"),
    modalSub: $("modalSub"),
    modalBody: $("modalBody"),
    modalFoot: $("modalFoot"),
    modalClose: $("modalClose"),
    toasts: $("toasts"),
  };

  const ICONS = {
    preview:
      '<svg viewBox="0 0 24 24"><path d="M2.5 12S6 5.8 12 5.8 21.5 12 21.5 12 18 18.2 12 18.2 2.5 12 2.5 12Z" fill="none" stroke="currentColor" stroke-width="1.6"/><circle cx="12" cy="12" r="3" fill="none" stroke="currentColor" stroke-width="1.6"/></svg>',
    download:
      '<svg viewBox="0 0 24 24"><path d="M12 4v11m0 0 4-4m-4 4-4-4" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/><path d="M5 19h14" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/></svg>',
    rename:
      '<svg viewBox="0 0 24 24"><path d="m4 20 4.2-1 9.6-9.6a2.1 2.1 0 0 0-3-3L5.2 15.9 4 20Z" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/></svg>',
    trash:
      '<svg viewBox="0 0 24 24"><path d="M5 7h14M10 7V5h4v2m-7 0 1 13h8l1-13" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    play:
      '<svg viewBox="0 0 24 24"><path d="M8 5.5v13l10-6.5-10-6.5Z" fill="currentColor"/></svg>',
    file:
      '<svg viewBox="0 0 24 24"><path d="M6 3h7l5 5v13H6V3Z" fill="none" stroke="currentColor" stroke-width="1.5"/><path d="M13 3v5h5" fill="none" stroke="currentColor" stroke-width="1.5"/></svg>',
    shield:
      '<svg viewBox="0 0 24 24"><path d="m12 3 7 3v6c0 4.4-3 7.6-7 9-4-1.4-7-4.6-7-9V6l7-3Z" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="m9 12 2 2 4-4" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    alert:
      '<svg viewBox="0 0 24 24"><path d="M12 4 2.8 20h18.4L12 4Z" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/><path d="M12 10v4m0 3h.01" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>',
  };

  /* ------------------------------------------------------------- utilities */

  function el(tag, options = {}, children = []) {
    const node = document.createElement(tag);
    if (options.class) node.className = options.class;
    if (options.text != null) node.textContent = options.text;
    if (options.html != null) node.innerHTML = options.html;
    if (options.attrs) {
      for (const [key, value] of Object.entries(options.attrs)) {
        if (value != null) node.setAttribute(key, value);
      }
    }
    for (const child of children) {
      if (child) node.appendChild(child);
    }
    return node;
  }

  function formatBytes(bytes) {
    if (!bytes) return "0 B";
    const units = ["B", "KB", "MB", "GB", "TB"];
    const i = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
    const value = bytes / Math.pow(1024, i);
    return `${value >= 10 || i === 0 ? Math.round(value) : value.toFixed(1)} ${units[i]}`;
  }

  function formatDate(iso) {
    const date = new Date(iso);
    if (Number.isNaN(date.getTime())) return "unknown";
    return date.toLocaleString(undefined, {
      day: "2-digit",
      month: "short",
      hour: "2-digit",
      minute: "2-digit",
    });
  }

  function toast(message, kind = "") {
    const node = el("div", { class: `toast ${kind}`.trim() }, [
      el("span", { class: "bar" }),
      el("span", { text: message }),
    ]);
    els.toasts.appendChild(node);
    setTimeout(() => {
      node.style.opacity = "0";
      node.style.transform = "translateY(6px)";
      node.style.transition = "opacity .25s, transform .25s";
      setTimeout(() => node.remove(), 260);
    }, 3600);
  }

  async function api(path, options = {}) {
    const response = await fetch(path, { credentials: "same-origin", ...options });
    if (response.status === 401) {
      window.location.replace("/login?expired=1");
      throw new Error("Session expired");
    }
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || "Request failed");
    return data;
  }

  /* ---------------------------------------------------------------- session */

  async function boot() {
    els.serverLabel.textContent = window.location.host;
    try {
      const data = await fetch("/api/me", { credentials: "same-origin" });
      if (data.status === 401) return window.location.replace("/login");
      const payload = await data.json();
      state.user = payload.user;
    } catch {
      return window.location.replace("/login");
    }

    els.userName.textContent = state.user.username;
    els.userRole.textContent = state.user.role === "admin" ? "Administrator" : "Standard user";
    els.avatar.textContent = state.user.username.slice(0, 1);
    if (state.user.role === "admin") els.activityBtn.hidden = false;

    await loadFiles();
  }

  /* ------------------------------------------------------------------ files */

  async function loadFiles() {
    try {
      const data = await api("/api/files");
      state.files = data.files;
      els.statFiles.textContent = data.stats.count;
      els.statSize.textContent = formatBytes(data.stats.totalBytes);
      render();
    } catch (error) {
      if (error.message !== "Session expired") toast(error.message, "err");
    }
  }

  function visibleFiles() {
    const query = state.query.trim().toLowerCase();
    let items = state.files.filter((file) => !query || file.name.toLowerCase().includes(query));

    const sorters = {
      newest: (a, b) => new Date(b.uploadedAt) - new Date(a.uploadedAt),
      oldest: (a, b) => new Date(a.uploadedAt) - new Date(b.uploadedAt),
      name: (a, b) => a.name.localeCompare(b.name),
      size: (a, b) => b.size - a.size,
    };
    return items.sort(sorters[state.sort] || sorters.newest);
  }

  function render() {
    const files = visibleFiles();
    els.grid.textContent = "";
    els.fileCount.textContent = files.length;
    els.empty.hidden = files.length > 0;

    if (!state.files.length) {
      els.empty.querySelector("h3").textContent = "No files yet";
      els.empty.querySelector("p").textContent = "Upload a document, image or video to get started.";
    } else if (!files.length) {
      els.empty.querySelector("h3").textContent = "No matches";
      els.empty.querySelector("p").textContent = "Try a different search term.";
    }
    if (!files.length) els.empty.hidden = false;

    for (const file of files) {
      els.grid.appendChild(buildCard(file));
    }
  }

  function buildCard(file) {
    const thumb = el("div", { class: "thumb" });
    const isImage = file.mime.startsWith("image/");
    const isVideo = file.mime.startsWith("video/");

    if (isImage) {
      const img = el("img", {
        attrs: {
          src: `/api/files/${encodeURIComponent(file.id)}/raw`,
          alt: file.name,
          loading: "lazy",
          decoding: "async",
        },
      });
      thumb.appendChild(img);
    } else {
      const badge = el("div", { class: "type-badge" }, [
        el("span", { class: "glyph", html: ICONS.file }),
        el("span", { class: "ext", text: (file.ext || "file").replace(".", "").toUpperCase() || "FILE" }),
      ]);
      thumb.appendChild(badge);
      if (isVideo) {
        thumb.appendChild(el("div", { class: "play" }, [el("span", { html: ICONS.play })]));
      }
    }

    const body = el("div", { class: "card-body" }, [
      el("h3", { class: "file-name", text: file.name, attrs: { title: file.name } }),
      el("div", { class: "file-meta" }, [
        el("span", { text: formatBytes(file.size) }),
        el("span", { class: "dot" }),
        el("span", { text: formatDate(file.uploadedAt) }),
      ]),
    ]);

    const actions = el("div", { class: "card-actions" }, [
      actionButton("preview", "Preview", () => openPreview(file), !file.previewable),
      actionButton("download", "Download", () => downloadFile(file)),
      actionButton("rename", "Rename", () => openRename(file)),
      actionButton("delete", "Delete", () => deleteFile(file), false, "danger"),
    ]);

    const card = el("article", { class: "file-card" }, [thumb, body, actions]);
    thumb.addEventListener("click", () => (file.previewable ? openPreview(file) : downloadFile(file)));
    thumb.style.cursor = "pointer";
    return card;
  }

  function actionButton(kind, label, handler, disabled = false, extra = "") {
    const button = el("button", {
      class: `action-btn ${extra}`.trim(),
      attrs: { type: "button", title: label, "aria-label": label },
      html: ICONS[kind],
    });
    if (disabled) button.disabled = true;
    button.addEventListener("click", handler);
    return button;
  }

  function downloadFile(file) {
    const link = el("a", { attrs: { href: `/api/files/${encodeURIComponent(file.id)}/download` } });
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(loadFiles, 600);
  }

  /* ---------------------------------------------------------------- preview */

  function openModal({ title, subtitle, body, footer, slim = false }) {
    els.modalTitle.textContent = title;
    els.modalSub.textContent = subtitle || "";
    els.modalBody.textContent = "";
    els.modalBody.className = "modal-body";
    els.modalFoot.textContent = "";
    els.modalCard.classList.toggle("slim", slim);

    if (body) els.modalBody.appendChild(body);
    if (footer) for (const node of footer) els.modalFoot.appendChild(node);

    els.modal.hidden = false;
    document.body.style.overflow = "hidden";
    els.modalClose.focus();
  }

  function closeModal() {
    els.modal.hidden = true;
    els.modalBody.textContent = "";
    els.modalFoot.textContent = "";
    document.body.style.overflow = "";
  }

  function openPreview(file) {
    const url = `/api/files/${encodeURIComponent(file.id)}/raw`;
    let body;

    if (file.mime.startsWith("image/")) {
      body = el("img", { attrs: { src: url, alt: file.name } });
    } else if (file.mime.startsWith("video/")) {
      body = el("video", { attrs: { src: url, controls: "", preload: "metadata" } });
    } else if (file.mime.startsWith("audio/")) {
      body = el("audio", { attrs: { src: url, controls: "" } });
    } else if (file.mime === "application/pdf") {
      body = el("iframe", { attrs: { src: url, title: file.name } });
    } else if (file.mime.startsWith("text/")) {
      body = el("pre", { text: "Loading…" });
      fetch(url, { credentials: "same-origin" })
        .then((response) => response.text())
        .then((text) => (body.textContent = text.slice(0, 50000)))
        .catch(() => (body.textContent = "Could not load text preview."));
    } else {
      els.modalBody.classList.add("center");
      body = el("div", { class: "type-badge", style: "padding:30px" }, [
        el("span", { class: "glyph", html: ICONS.file }),
        el("span", {
          class: "ext",
          text: "No inline preview for this format — download to open it.",
        }),
      ]);
    }

    openModal({
      title: file.name,
      subtitle: `${formatBytes(file.size)} · ${file.mime} · uploaded by ${file.uploadedBy}`,
      body,
      footer: [
        el("button", {
          class: "btn",
          attrs: { type: "button" },
          text: "Rename",
        }),
        el("a", {
          class: "btn primary",
          html: `${ICONS.download}<span>Download</span>`,
          attrs: { href: `/api/files/${encodeURIComponent(file.id)}/download` },
        }),
        el("button", {
          class: "btn danger",
          attrs: { type: "button" },
          text: "Delete",
        }),
      ],
    });

    const [renameBtn, , deleteBtn] = els.modalFoot.children;
    renameBtn.addEventListener("click", () => openRename(file));
    deleteBtn.addEventListener("click", () => deleteFile(file));
  }

  function openRename(file) {
    const input = el("input", {
      attrs: { type: "text", value: file.name, maxlength: "120", id: "renameInput" },
    });
    input.style.width = "100%";
    input.style.padding = "12px 14px";
    input.style.borderRadius = "10px";
    input.style.border = "1px solid rgba(148,163,184,.3)";
    input.style.background = "rgba(6,11,22,.85)";
    input.style.color = "#e8edf7";
    input.style.fontSize = "14px";

    const save = el("button", { class: "btn primary", attrs: { type: "button" }, text: "Save name" });
    const cancel = el("button", { class: "btn", attrs: { type: "button" }, text: "Cancel" });

    save.addEventListener("click", async () => {
      const name = input.value.trim();
      if (!name) return toast("Name cannot be empty.", "err");
      save.disabled = true;
      try {
        await api(`/api/files/${encodeURIComponent(file.id)}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ name }),
        });
        closeModal();
        toast("File renamed.", "ok");
        loadFiles();
      } catch (error) {
        toast(error.message, "err");
        save.disabled = false;
      }
    });

    cancel.addEventListener("click", closeModal);
    input.addEventListener("keydown", (event) => {
      if (event.key === "Enter") save.click();
    });

    openModal({
      title: "Rename file",
      subtitle: "The stored bytes and SHA-256 fingerprint stay unchanged.",
      body: input,
      footer: [cancel, save],
      slim: true,
    });
    input.focus();
    input.select();
  }

  async function deleteFile(file) {
    const confirmed = window.confirm(`Delete "${file.name}"?\n\nThis cannot be undone.`);
    if (!confirmed) return;
    try {
      await api(`/api/files/${encodeURIComponent(file.id)}`, { method: "DELETE" });
      closeModal();
      toast("File deleted.", "ok");
      loadFiles();
    } catch (error) {
      toast(error.message, "err");
    }
  }

  /* ---------------------------------------------------------------- uploads */

  function queueRow(name) {
    const stateLabel = el("span", { class: "queue-state", text: "Waiting…" });
    const fill = el("span");
    const bar = el("div", { class: "queue-bar" }, [fill]);
    const row = el("div", { class: "queue-item" }, [
      el("span", { class: "queue-name", text: name, attrs: { title: name } }),
      stateLabel,
      bar,
    ]);
    els.queue.hidden = false;
    els.queue.appendChild(row);
    return { row, stateLabel, fill };
  }

  function uploadOne(file) {
    const ui = queueRow(file.name);
    return new Promise((resolve) => {
      const xhr = new XMLHttpRequest();
      const form = new FormData();
      form.append("file", file);

      xhr.upload.addEventListener("progress", (event) => {
        if (!event.lengthComputable) return;
        const percent = Math.round((event.loaded / event.total) * 100);
        ui.fill.style.width = `${percent}%`;
        ui.stateLabel.textContent = `${percent}%`;
      });

      xhr.addEventListener("load", () => {
        ui.fill.style.width = "100%";
        if (xhr.status >= 200 && xhr.status < 300) {
          ui.stateLabel.textContent = "Uploaded";
          ui.stateLabel.className = "queue-state done";
          resolve(true);
        } else {
          let message = "Upload failed";
          try {
            message = JSON.parse(xhr.responseText).error || message;
          } catch {
            /* ignore */
          }
          ui.stateLabel.textContent = message;
          ui.stateLabel.className = "queue-state fail";
          resolve(false);
        }
      });

      xhr.addEventListener("error", () => {
        ui.stateLabel.textContent = "Network error";
        ui.stateLabel.className = "queue-state fail";
        resolve(false);
      });

      xhr.open("POST", "/api/files");
      xhr.withCredentials = true;
      xhr.send(form);
    });
  }

  async function handleFiles(fileList) {
    const files = Array.from(fileList || []);
    if (!files.length) return;

    const results = [];
    for (const file of files) {
      results.push(await uploadOne(file));
    }

    const okCount = results.filter(Boolean).length;
    if (okCount) toast(`${okCount} file${okCount > 1 ? "s" : ""} uploaded.`, "ok");
    if (okCount < files.length) toast(`${files.length - okCount} upload(s) failed.`, "err");

    await loadFiles();
    setTimeout(() => {
      els.queue.textContent = "";
      els.queue.hidden = true;
    }, 2600);

    els.fileInput.value = "";
  }

  /* ------------------------------------------------------------- audit logs */

  const LOG_KIND = {
    LOGIN_SUCCESS: "ok",
    FTP_LOGIN: "ok",
    DOWNLOAD: "ok",
    LOGIN_FAILED: "bad",
    FTP_LOGIN_FAILED: "bad",
    DELETE: "bad",
    RENAME: "warn",
    LOGOUT: "info",
    UPLOAD: "info",
    SERVER_START: "info",
  };

  async function openActivity() {
    els.modalBody.textContent = "Loading activity…";
    openModal({ title: "Activity log", subtitle: "Hash-chained audit trail", body: null, slim: false });

    try {
      const data = await api("/api/logs?limit=150");
      els.modalBody.textContent = "";

      const note = el("div", { class: `chain-note ${data.chain.valid ? "" : "bad"}`.trim() }, [
        el("span", { html: ICONS.shield }),
        el("span", {
          text: data.chain.valid
            ? `Chain verified — ${data.chain.entries} entries, no tampering detected.`
            : `Integrity warning — chain broken at entry #${data.chain.brokenAt}.`,
        }),
      ]);
      els.modalBody.appendChild(note);

      if (!data.entries.length) {
        els.modalBody.appendChild(el("p", { text: "No activity recorded yet." }));
        return;
      }

      const tbody = el("tbody");
      for (const entry of data.entries) {
        tbody.appendChild(
          el("tr", {}, [
            el("td", { class: "mono", text: `#${entry.seq}` }),
            el("td", { text: new Date(entry.ts).toLocaleString() }),
            el("td", {}, [
              el("span", {
                class: `log-badge ${LOG_KIND[entry.action] || "info"}`,
                text: entry.action,
              }),
            ]),
            el("td", { text: entry.user }),
            el("td", { text: entry.target || "—" }),
            el("td", { class: "mono", text: entry.ip }),
          ])
        );
      }

      const table = el("table", { class: "log-table" }, [
        el("thead", {}, [
          el("tr", {}, [
            el("th", { text: "#" }),
            el("th", { text: "Time" }),
            el("th", { text: "Action" }),
            el("th", { text: "User" }),
            el("th", { text: "Target" }),
            el("th", { text: "IP" }),
          ]),
        ]),
        tbody,
      ]);
      els.modalBody.appendChild(table);
    } catch (error) {
      els.modalBody.textContent = error.message;
    }
  }

  /* ------------------------------------------------------------------ wiring */

  els.browseBtn.addEventListener("click", () => els.fileInput.click());
  els.fileInput.addEventListener("change", () => handleFiles(els.fileInput.files));

  ["dragenter", "dragover"].forEach((event) => {
    els.dropzone.addEventListener(event, (e) => {
      e.preventDefault();
      els.dropzone.classList.add("dragging");
    });
  });

  ["dragleave", "drop"].forEach((event) => {
    els.dropzone.addEventListener(event, (e) => {
      e.preventDefault();
      els.dropzone.classList.remove("dragging");
    });
  });

  els.dropzone.addEventListener("drop", (e) => {
    if (e.dataTransfer && e.dataTransfer.files) handleFiles(e.dataTransfer.files);
  });

  els.search.addEventListener("input", () => {
    state.query = els.search.value;
    render();
  });

  els.sort.addEventListener("change", () => {
    state.sort = els.sort.value;
    render();
  });

  els.refreshBtn.addEventListener("click", () => {
    loadFiles();
    toast("Library refreshed.", "ok");
  });

  els.activityBtn.addEventListener("click", openActivity);
  els.modalClose.addEventListener("click", closeModal);
  els.modal.addEventListener("click", (event) => {
    if (event.target === els.modal) closeModal();
  });
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && !els.modal.hidden) closeModal();
  });

  els.logoutBtn.addEventListener("click", async () => {
    try {
      await fetch("/api/logout", { method: "POST", credentials: "same-origin" });
    } finally {
      window.location.replace("/login");
    }
  });

  els.limitLabel.textContent = `Max ${els.limitLabel.textContent.replace("Max ", "").replace(" per file", "")}`;

  boot();
})();
