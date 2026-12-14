"use strict";

(() => {
  const search = document.getElementById("history-search");
  const toggle = document.getElementById("search-toggle");
  const query = document.getElementById("search-query");
  const result = document.getElementById("search-result");
  const previous = document.getElementById("previous-match");
  const next = document.getElementById("next-match");
  let current = null;

  function clearHit() {
    if (!current) return;
    current.classList.remove("search-hit");
    for (const mark of current.querySelectorAll("mark[data-chat-search]")) {
      const parent = mark.parentNode;
      mark.replaceWith(document.createTextNode(mark.textContent));
      parent.normalize();
    }
    current = null;
  }

  function textNodes(row) {
    const walker = document.createTreeWalker(row.querySelector(".message"), NodeFilter.SHOW_TEXT);
    const nodes = [];
    while (walker.nextNode()) nodes.push(walker.currentNode);
    return nodes;
  }

  function find(direction = 0) {
    const prior = current;
    clearHit();
    const word = query.value.trim().toLowerCase();
    const rows = word ? Array.from(document.querySelectorAll("#messages .row"))
      .filter(row => textNodes(row).some(node => node.data.toLowerCase().includes(word))) : [];
    previous.disabled = next.disabled = rows.length === 0;
    if (!rows.length) {
      result.textContent = word ? "0건" : "";
      return;
    }

    const priorIndex = rows.indexOf(prior);
    const index = !direction || priorIndex < 0 ? 0 : (priorIndex + direction + rows.length) % rows.length;
    current = rows[index];
    current.classList.add("search-hit");
    result.textContent = (index + 1) + "/" + rows.length;
    for (const node of textNodes(current)) {
      const value = node.data;
      const lower = value.toLowerCase();
      let match = lower.indexOf(word);
      if (match < 0) continue;
      const details = node.parentElement.closest("details");
      if (details) details.open = true;
      const parts = document.createDocumentFragment();
      let start = 0;
      while (match >= 0) {
        parts.append(value.slice(start, match));
        const mark = document.createElement("mark");
        mark.dataset.chatSearch = "";
        mark.textContent = value.slice(match, match + word.length);
        parts.append(mark);
        start = match + word.length;
        match = lower.indexOf(word, start);
      }
      parts.append(value.slice(start));
      node.replaceWith(parts);
    }
    (current.querySelector("mark[data-chat-search]") || current).scrollIntoView({block: "nearest"});
  }

  function closeSearch() {
    search.hidden = true;
    toggle.setAttribute("aria-expanded", "false");
    clearHit();
    toggle.focus();
  }

  toggle.addEventListener("click", () => {
    if (!search.hidden) {
      closeSearch();
      return;
    }
    search.hidden = false;
    toggle.setAttribute("aria-expanded", "true");
    query.focus();
    find();
  });
  query.addEventListener("input", () => find());
  search.addEventListener("submit", event => {
    event.preventDefault();
    find(1);
  });
  search.addEventListener("keydown", event => {
    if (event.key === "Escape") closeSearch();
  });
  previous.addEventListener("click", () => find(-1));
  document.getElementById("close-search").addEventListener("click", closeSearch);
})();

(() => {
  const button = document.getElementById("voice-question");
  const input = document.getElementById("question");
  const status = document.getElementById("voice-status");
  const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  let active = null;

  function setStatus(text) {
    status.hidden = !text;
    status.textContent = text;
  }

  function idle() {
    active = null;
    button.setAttribute("aria-pressed", "false");
    button.setAttribute("aria-label", "음성 질문");
  }

  button.addEventListener("click", () => {
    if (active) {
      active.stop();
      return;
    }
    if (!SpeechRecognition) {
      setStatus("이 브라우저에서 음성 입력을 지원하지 않습니다. 기기의 키보드 음성 입력을 이용해 주세요.");
      return;
    }
    try {
      const recognition = new SpeechRecognition();
      recognition.lang = "ko-KR";
      recognition.interimResults = false;
      let finished = false;
      recognition.onresult = event => {
        const spoken = Array.from(event.results).slice(event.resultIndex)
          .filter(entry => entry.isFinal).map(entry => entry[0].transcript.trim()).join(" ").trim();
        if (!spoken) return;
        const separator = input.value && !/\s$/.test(input.value) ? " " : "";
        input.value = (input.value + separator + spoken).slice(0, input.maxLength);
        finished = true;
        setStatus("음성을 입력했습니다. 내용을 확인한 뒤 보내세요.");
        input.focus();
      };
      recognition.onerror = event => {
        finished = true;
        const messages = {
          "not-allowed": "브라우저에서 마이크 사용을 허용해 주세요.",
          "service-not-allowed": "이 브라우저에서 음성 인식 서비스를 사용할 수 없습니다.",
          "audio-capture": "사용할 수 있는 마이크를 찾지 못했습니다.",
          "no-speech": "음성이 들리지 않았습니다. 다시 시도해 주세요.",
          network: "음성 인식 서비스에 연결하지 못했습니다. 다시 시도해 주세요."
        };
        setStatus(messages[event.error] || "음성 입력을 마치지 못했습니다. 다시 시도해 주세요.");
      };
      recognition.onend = () => {
        idle();
        if (!finished) setStatus("인식된 음성이 없습니다. 다시 시도해 주세요.");
      };
      recognition.start();
      active = recognition;
      button.setAttribute("aria-pressed", "true");
      button.setAttribute("aria-label", "음성 질문 녹음 중지");
      setStatus("마이크에 말씀해 주세요. 다시 누르면 음성 입력을 멈춥니다.");
    } catch {
      idle();
      setStatus("마이크를 시작하지 못했습니다. 브라우저의 마이크 설정을 확인하세요.");
    }
  });
})();
