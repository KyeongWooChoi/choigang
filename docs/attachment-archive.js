"use strict";

const attachmentArchive = (() => {
  const retention = 30 * 24 * 60 * 60 * 1000;
  const selectedFiles = [];
  const pending = document.getElementById("pending-files");
  const list = document.getElementById("archive-list");
  const preview = document.getElementById("attachment-preview");
  let database;
  let kind = "media";
  let renderVersion = 0;
  let previewUrl;
  let previewExpires = 0;
  let previewVersion = 0;

  function openDatabase() {
    if (database) return database;
    database = new Promise((resolve, reject) => {
      const request = indexedDB.open("choigang-attachments", 2);
      request.onupgradeneeded = event => {
        if (event.oldVersion < 1) {
          request.result.createObjectStore("records", {keyPath: "id"}).createIndex("expires", "expires");
          request.result.createObjectStore("files");
        }
        request.result.createObjectStore("workbox", {keyPath: "id"});
      };
      request.onsuccess = () => {
        const db = request.result;
        db.onversionchange = () => {
          db.close();
          database = null;
        };
        resolve(db);
      };
      request.onerror = () => reject(request.error);
    }).catch(error => {
      database = null;
      throw error;
    });
    return database;
  }

  async function transact(stores, mode, perform) {
    const db = await openDatabase();
    return new Promise((resolve, reject) => {
      const transaction = db.transaction(stores, mode);
      transaction.onabort = () => reject(transaction.error || new Error("브라우저 저장 요청이 취소되었습니다."));
      let result;
      transaction.oncomplete = () => resolve(result?.result);
      try {
        result = perform(transaction);
      } catch (error) {
        transaction.abort();
        reject(error);
      }
    });
  }

  const recordStores = ["records", "files"];

  function purgeExpired(transaction, now) {
    const cursor = transaction.objectStore("records").index("expires").openKeyCursor(IDBKeyRange.upperBound(now));
    cursor.onsuccess = () => {
      const row = cursor.result;
      if (!row) return;
      transaction.objectStore("records").delete(row.primaryKey);
      transaction.objectStore("files").delete(row.primaryKey);
      row.continue();
    };
  }

  function extractLinks(question) {
    const candidates = question.match(/(?:https?:\/\/|www\.)[^\s<>"'\x60]+/gi) || [];
    const links = new Set();
    for (const item of candidates) {
      const clean = item.replace(/[),.!?;:，。！？…\]）]+$/u, "");
      try {
        const url = new URL(/^www\./i.test(clean) ? "https://" + clean : clean);
        if (["https:", "http:"].includes(url.protocol) && !url.username && !url.password) links.add(url.href);
      } catch {
        // A malformed URL remains ordinary question text.
      }
    }
    return [...links];
  }

  function mediaFormat(file) {
    if (file.type.startsWith("image/") || /\.(avif|bmp|gif|heic|heif|jpe?g|png|svg|webp)$/i.test(file.name)) return "image";
    if (file.type.startsWith("video/") || /\.(avi|m4v|mkv|mov|mp4|webm)$/i.test(file.name)) return "video";
    return "";
  }

  async function save(question, files) {
    const now = Date.now();
    const metadata = {created: now, expires: now + retention};
    const records = files.map(file => {
      const format = mediaFormat(file);
      return {id: crypto.randomUUID(), kind: format ? "media" : "file", format, name: file.name, ...metadata};
    });
    for (const url of extractLinks(question)) records.push({id: crypto.randomUUID(), kind: "link", name: url, url, ...metadata});
    if (!records.length) return records;
    await transact(recordStores, "readwrite", transaction => {
      purgeExpired(transaction, now);
      const entries = transaction.objectStore("records");
      const blobs = transaction.objectStore("files");
      records.forEach((record, index) => {
        entries.add(record);
        if (index < files.length) blobs.add(files[index], record.id);
      });
    });
    return records;
  }

  const button = (text, action) => {
    const control = document.createElement("button");
    control.type = "button";
    control.textContent = text;
    control.addEventListener("click", action);
    return control;
  };

  function renderPending() {
    pending.replaceChildren();
    pending.hidden = !selectedFiles.length;
    document.getElementById("attachment-note").hidden = pending.hidden;
    for (const entry of selectedFiles) {
      const remove = button(entry.name + " ×", () => {
        selectedFiles.splice(selectedFiles.indexOf(entry), 1);
        renderPending();
      });
      remove.setAttribute("aria-label", entry.name + " 첨부 제거");
      pending.append(remove);
    }
  }

  const picker = document.getElementById("attachment-input");
  document.getElementById("attach").onclick = () => picker.click();
  picker.addEventListener("change", () => {
    selectedFiles.push(...picker.files);
    picker.value = "";
    renderPending();
  });

  function markSent(files) {
    for (const file of files) {
      const index = selectedFiles.indexOf(file);
      if (index >= 0) selectedFiles.splice(index, 1);
    }
    renderPending();
  }

  function note(text) {
    const item = document.createElement("p");
    item.className = "archive-empty";
    item.textContent = text;
    return item;
  }

  function openRecord(record) {
    if (record.expires <= Date.now()) {
      showPreview(record.name, [note("30일 보관 기간이 지난 항목입니다.")]);
      return;
    }
    if (record.kind !== "link") {
      openFile(record);
      return;
    }
    previewExpires = record.expires;
    showPreview(record.name, [externalLink(record)]);
  }

  function externalLink(record) {
    const anchor = document.createElement("a");
    anchor.href = record.url;
    anchor.target = "_blank";
    anchor.rel = "noopener noreferrer";
    anchor.textContent = "링크 열기";
    return anchor;
  }

  function releasePreview() {
    previewVersion += 1;
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    previewUrl = null;
    previewExpires = 0;
    document.getElementById("preview-content").replaceChildren();
  }

  function showPreview(title, contents) {
    document.getElementById("preview-title").textContent = title;
    document.getElementById("preview-content").replaceChildren(...contents);
    if (!preview.open) preview.showModal();
  }

  async function openFile(record) {
    releasePreview();
    const version = previewVersion;
    showPreview(record.name, [note("파일을 여는 중…")]);
    try {
      const blob = await transact(["files"], "readonly", tx => tx.objectStore("files").get(record.id));
      if (!preview.open || version !== previewVersion) return;
      if (!blob || record.expires <= Date.now()) {
        showPreview(record.name, [note("보관 기간이 지났거나 파일이 없습니다.")]);
        return;
      }
      previewUrl = URL.createObjectURL(blob);
      previewExpires = record.expires;
      const download = document.createElement("a");
      download.href = previewUrl;
      download.download = record.name;
      download.textContent = "파일 내려받기";
      const contents = [];
      if (record.format) {
        const media = document.createElement(record.format === "image" ? "img" : "video");
        media.src = previewUrl;
        if (record.format === "image") media.alt = record.name;
        else {
          media.controls = true;
          media.playsInline = true;
          media.preload = "metadata";
        }
        contents.push(media);
      }
      showPreview(record.name, [...contents, download]);
    } catch {
      if (preview.open && version === previewVersion) showPreview(record.name, [note("브라우저 저장소에서 파일을 읽을 수 없습니다.")]);
    }
  }

  preview.addEventListener("close", releasePreview);

  async function renderArchive() {
    const version = ++renderVersion;
    list.replaceChildren(note("기록을 불러오는 중…"));
    try {
      const records = await transact(recordStores, "readwrite", transaction => {
        purgeExpired(transaction, Date.now());
        return transaction.objectStore("records").getAll();
      });
      if (version !== renderVersion) return;
      const items = records.filter(item => item.kind === kind && item.expires > Date.now())
        .sort((left, right) => right.created - left.created);
      list.replaceChildren(...items.map(item => {
        const row = button(item.name, () => openRecord(item));
        row.className = "archive-item";
        const time = document.createElement("time");
        time.dateTime = new Date(item.created).toISOString();
        time.textContent = new Date(item.created).toLocaleDateString("ko-KR");
        row.append(time);
        return row;
      }));
      if (!items.length) list.append(note("저장된 항목이 없습니다."));
    } catch {
      if (version === renderVersion) list.replaceChildren(note("이 브라우저의 기록 저장소를 열 수 없습니다."));
    }
  }

  function attachmentChips(records) {
    const chips = document.createElement("div");
    chips.className = "attachment-chips";
    for (const entry of records) chips.append(button(entry.name, () => openRecord(entry)));
    return chips;
  }

  const tabs = document.querySelectorAll("[data-archive-kind]");
  for (const tab of tabs) tab.onclick = () => {
    kind = tab.dataset.archiveKind;
    for (const control of tabs) control.setAttribute("aria-pressed", String(control === tab));
    renderArchive();
  };

  function cleanup() {
    if (preview.open && previewExpires && previewExpires <= Date.now()) preview.close();
    if (!document.getElementById("history-panel").hidden) renderArchive();
    else transact(recordStores, "readwrite", transaction => { purgeExpired(transaction, Date.now()); }).catch(() => {});
  }

  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") cleanup();
  });
  setInterval(cleanup, 60000);
  cleanup();
  const workbox = {
    save(record, pdf) {
      return transact(["workbox", "files"], "readwrite", transaction => {
        transaction.objectStore("workbox").add(record);
        transaction.objectStore("files").add(pdf, record.id);
      });
    },
    list() {
      return transact(["workbox"], "readonly", transaction => transaction.objectStore("workbox").getAll());
    },
    read(id) {
      return transact(["files"], "readonly", transaction => transaction.objectStore("files").get(id));
    }
  };

  return {pendingFiles: () => selectedFiles.slice(), save, markSent, renderArchive, attachmentChips, workbox};
})();
