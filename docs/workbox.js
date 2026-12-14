"use strict";

const workbox = (() => {
  const dialog = document.getElementById("workbox-dialog");
  const list = document.getElementById("workbox-list");
  const status = document.getElementById("workbox-status");
  const storage = attachmentArchive.workbox;
  const pageWidth = 1240;
  const pageHeight = 1754;
  const margin = 94;
  const lineHeight = 42;
  const dateFormat = new Intl.DateTimeFormat("sv-SE", {timeZone: "Asia/Seoul"});
  let renderVersion = 0;

  function makePdf(pages) {
    const chunks = [];
    const offsets = [0];
    let length = 0;
    function append(part) {
      // PDF syntax is ASCII. JPEG data is carried as bytes.
      chunks.push(part);
      length += typeof part === "string" ? part.length : part.byteLength;
    }
    function object(id, content, bytes) {
      offsets[id] = length;
      append(id + " 0 obj\n" + content);
      if (bytes) {
        append("\nstream\n");
        append(bytes);
        append("\nendstream");
      }
      append("\nendobj\n");
    }

    append("%PDF-1.4\n");
    object(1, "<< /Type /Catalog /Pages 2 0 R >>");
    const kids = pages.map((_, index) => (3 + index * 3) + " 0 R").join(" ");
    object(2, "<< /Type /Pages /Count " + pages.length + " /Kids [" + kids + "] >>");
    pages.forEach((jpeg, index) => {
      const page = 3 + index * 3;
      object(page, "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /XObject << /Photo "
        + (page + 1) + " 0 R >> >> /Contents " + (page + 2) + " 0 R >>");
      object(page + 1, "<< /Type /XObject /Subtype /Image /Width " + pageWidth + " /Height " + pageHeight
        + " /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length " + jpeg.size + " >>", jpeg);
      const paint = new TextEncoder().encode("q 595 0 0 842 0 0 cm /Photo Do Q");
      object(page + 2, "<< /Length " + paint.byteLength + " >>", paint);
    });
    const xref = length;
    append("xref\n0 " + offsets.length + "\n0000000000 65535 f \n");
    for (const offset of offsets.slice(1)) append(String(offset).padStart(10, "0") + " 00000 n \n");
    append("trailer\n<< /Size " + offsets.length + " /Root 1 0 R >>\nstartxref\n" + xref + "\n%%EOF\n");
    return new Blob(chunks, {type: "application/pdf"});
  }

  async function renderPdf(date, question, answers, conclusion) {
    const canvas = document.createElement("canvas");
    canvas.width = pageWidth;
    canvas.height = pageHeight;
    const ctx = canvas.getContext("2d", {alpha: false});
    const pages = [];
    let y;
    function beginPage() {
      ctx.fillStyle = "#fff";
      ctx.fillRect(0, 0, pageWidth, pageHeight);
      ctx.textBaseline = "top";
      y = margin;
    }
    function setFont(size, bold = false) {
      ctx.font = (bold ? "bold " : "") + size + 'px "Malgun Gothic", "Apple SD Gothic Neo", "Noto Sans CJK KR", sans-serif';
      ctx.fillStyle = bold ? "#173861" : "#172334";
    }
    async function finishPage() {
      setFont(23);
      ctx.fillText(String(pages.length + 1), pageWidth - margin - 32, pageHeight - 66);
      const jpeg = await new Promise(resolve => canvas.toBlob(resolve, "image/jpeg", .91));
      if (!jpeg) throw new Error("PDF 페이지를 생성하지 못했습니다.");
      pages.push(jpeg);
    }

    beginPage();
    setFont(48, true);
    ctx.fillText("최갱 · 작업함", margin, y);
    y += 66;
    setFont(26);
    ctx.fillText(date, margin, y);
    y += 67;
    const sections = [["최갱 · 질문", question], ...answers];
    if (conclusion) sections.push(["공동 질문 · 최종 결론", conclusion]);
    for (const [title, body] of sections) {
      if (y + 2 * lineHeight > pageHeight - margin) {
        await finishPage();
        beginPage();
      }
      setFont(32, true);
      ctx.fillText(title, margin, y);
      y += lineHeight;
      const writeLine = async line => {
        if (y + lineHeight > pageHeight - margin) {
          await finishPage();
          beginPage();
        }
        setFont(30);
        ctx.fillText(line, margin, y);
        y += lineHeight;
      };
      setFont(30);
      for (const paragraph of body.replace(/\r\n?/g, "\n").split("\n")) {
        let line = "";
        for (const character of paragraph) {
          if (line && ctx.measureText(line + character).width > pageWidth - 2 * margin) {
            await writeLine(line);
            line = "";
          }
          line += character;
        }
        await writeLine(line);
      }
      y += 26;
    }
    await finishPage();
    return makePdf(pages);
  }

  async function download(record) {
    try {
      const pdf = await storage.read(record.id);
      if (!pdf) throw new Error("PDF 파일을 찾을 수 없습니다.");
      const url = URL.createObjectURL(pdf);
      const link = document.createElement("a");
      link.href = url;
      link.download = record.name;
      document.body.append(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 60000);
    } catch {
      status.textContent = "PDF를 내려받지 못했습니다.";
    }
  }

  async function render() {
    const version = ++renderVersion;
    list.replaceChildren();
    status.textContent = "불러오는 중…";
    try {
      const records = await storage.list();
      if (version !== renderVersion) return;
      status.textContent = records.length ? "" : "저장된 PDF가 없습니다.";
      records.sort((a, b) => b.created - a.created);
      for (const record of records) {
        const item = document.createElement("li");
        const link = document.createElement("button");
        link.type = "button";
        link.textContent = record.name;
        link.title = "PDF 내려받기";
        link.addEventListener("click", () => download(record));
        item.append(link);
        list.append(item);
      }
    } catch {
      if (version === renderVersion) status.textContent = "작업함을 불러오지 못했습니다.";
    }
  }

  return {
    open() {
      dialog.showModal();
      render();
    },
    async save(question, submittedAt, answers, conclusion) {
      const date = dateFormat.format(submittedAt);
      const clean = question.replace(/[<>:"/\\|?*\u0000-\u001f]/g, " ").replace(/\s+/g, " ").trim();
      const title = Array.from(clean).slice(0, 72).join("").replace(/[. ]+$/, "") || "질문";
      const pdf = await renderPdf(date, question, answers, conclusion);
      await storage.save({id: crypto.randomUUID(), created: submittedAt.getTime(), name: date + " - " + title + ".pdf"}, pdf);
      if (dialog.open) render();
    }
  };
})();
