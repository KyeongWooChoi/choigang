"use strict";

const get = id => document.getElementById(id);
const providers = {
  ChatGPT: {name: "지니", image: "gpt"},
  Claude: {name: "로디", image: "claude"},
  Gemini: {name: "미나", image: "gemini"}
};
const displayName = value => value.split(" · ").map(part => providers[part]?.name || part).join(" · ");
const examples = {
  ChatGPT: "신규 타깃층의 유입 경로를 분석하고 채널별 전환율을 비교하세요.",
  Claude: "보고서를 캠페인 실적과 다음 주 실험 계획으로 구성하세요.",
  Gemini: "SNS 소재 두 가지를 시험하고 클릭률과 전환율을 비교하세요."
};
const modes = {chat: "일반 대화", single: "단일 AI 질문", team: "공동 질문"};
const storageKey = "choigang.connection.v1";
const hostedOrigin = "https://choigang.onrender.com";
const pages = location.hostname === "kyeongwoochoi.github.io";
const defaultOrigin = pages || location.origin === hostedOrigin ? hostedOrigin : "";
const selected = {};
let history = [];
let draft = null;
let connection = null;
let remembered = readConnection();
let busy = false;
const mode = () => document.querySelector('input[name="mode"]:checked').value;

function element(tag, text, className) {
  const value = document.createElement(tag);
  if (text) value.textContent = text;
  if (className) value.className = className;
  return value;
}

function message(sender, text, {user = false, model = "", answers = {}, errors = {}, attachments = []} = {}) {
  const row = element("article", "", user ? "row user" : "row");
  const icon = user ? element("img", "", "avatar host") : element("span", model || "AI", "avatar ai");
  if (user) {
    icon.src = "./assets/choigaeng.png";
    icon.alt = "";
  }
  icon.setAttribute("aria-hidden", "true");
  const column = element("div", "", "message");
  const label = element("span", sender, "sender");
  const bubble = element("div", "", "bubble");
  const body = element("div", text);
  bubble.append(body);
  if (attachments.length) bubble.append(attachmentArchive.attachmentChips(attachments));
  const entries = [...Object.entries(answers), ...Object.entries(errors).map(([name, error]) => [name, "오류 · " + error])];
  if (entries.length) {
    const details = element("details");
    details.append(element("summary", "개별 답변 · 상세보기"));
    for (const [name, answer] of entries) {
      const paragraph = element("p");
      paragraph.append(element("strong", displayName(name)), document.createElement("br"), document.createTextNode(answer));
      details.append(paragraph);
    }
    bubble.append(details);
  }
  column.append(label, bubble);
  row.append(icon, column);
  get("messages").append(row);
  get("messages").scrollTop = get("messages").scrollHeight;
  return body;
}

for (const [id, {name, image}] of Object.entries(providers)) {
  const card = element("div", "", "member");
  const slot = element("div", "", "portrait-slot");
  const frame = element("div", "", "portrait-frame");
  const portrait = element("img");
  portrait.src = new URL("./assets/" + image + ".png", document.baseURI).href;
  portrait.alt = name;
  const nameplate = element("span", name, "member-name");
  nameplate.setAttribute("aria-hidden", "true");
  frame.append(portrait, nameplate);
  const check = element("input", "", "member-toggle");
  check.type = "checkbox";
  check.setAttribute("aria-label", name + " 대화 참여");
  const state = element("span", "오프라인", "member-availability");
  const member = {check, state, available: false, picked: null};
  selected[id] = member;
  check.addEventListener("change", () => {
    member.picked = check.checked;
    updateParticipation();
  });
  frame.append(state, check);
  slot.append(frame);
  card.append(slot);
  get("members").append(card);
}
const participantsButton = get("participants");
const participantPanel = get("participant-panel");
const participantHome = participantPanel.parentElement;
const participantNote = get("participant-note");
const closeParticipantsButton = get("close-participants");
const participantHostImage = participantPanel.querySelector(".participant-host img");
participantHostImage.src = participantHostImage.src;
let participantWindow = null;
let followParticipantWindow = null;

function participantWindowPosition(width) {
  const screenLeft = screen.availLeft ?? 0;
  const screenRight = screenLeft + screen.availWidth;
  // Chrome app windows can report the containing browser width as outerWidth.
  const chatRight = screenX + Math.min(outerWidth || innerWidth, innerWidth + 16);
  const left = chatRight + width <= screenRight
    ? chatRight
    : Math.max(screenLeft, screenX - width);
  return {left, top: screenY};
}

function dockParticipantWindow(popup) {
  let previousPosition = "";
  const dock = () => {
    if (popup.closed) {
      restoreParticipants();
      return;
    }
    const {left, top} = participantWindowPosition(popup.outerWidth || 314);
    const position = `${left},${top}`;
    if (position === previousPosition) return;
    previousPosition = position;
    popup.moveTo(left, top);
  };
  dock();
  followParticipantWindow = window.setInterval(dock, 250);
  // Reapply after Chrome finishes creating and placing the native window.
  window.setTimeout(() => {
    if (participantWindow === popup) {
      previousPosition = "";
      dock();
    }
  }, 350);
}

function restoreParticipants() {
  window.clearInterval(followParticipantWindow);
  followParticipantWindow = null;
  participantHome.append(participantPanel);
  participantPanel.hidden = true;
  participantsButton.setAttribute("aria-expanded", "false");
  participantWindow = null;
}

function closeParticipants() {
  const popup = participantWindow;
  restoreParticipants();
  popup?.close();
  participantsButton.focus();
}

function openParticipants() {
  if (matchMedia("(any-pointer: fine)").matches) {
    const width = 314;
    const height = Math.min(620, screen.availHeight);
    const {left, top} = participantWindowPosition(width + 16);
    const popup = window.open("", "_blank",
      `popup,width=${width},height=${height},left=${left},top=${top}`);
    if (popup) {
      participantWindow = popup;
      const doc = popup.document;
      doc.documentElement.lang = "ko";
      doc.documentElement.dataset.skin = document.documentElement.dataset.skin;
      doc.title = "최갱 · 대화방 참여자";
      doc.body.className = "participant-window";
      const styles = doc.createElement("link");
      styles.rel = "stylesheet";
      styles.href = document.querySelector('link[rel="stylesheet"]').href;
      doc.head.append(styles);
      doc.body.append(participantPanel);
      popup.addEventListener("pagehide", () => {
        if (participantWindow === popup) restoreParticipants();
      }, {once: true});
      popup.focus();
      dockParticipantWindow(popup);
    }
  }
  participantPanel.hidden = false;
  participantsButton.setAttribute("aria-expanded", "true");
  closeParticipantsButton.focus();
}

participantsButton.onclick = () => {
  if (participantWindow?.closed) restoreParticipants();
  if (participantPanel.hidden) openParticipants();
  else closeParticipants();
};
closeParticipantsButton.onclick = closeParticipants;
participantPanel.addEventListener("keydown", event => {
  if (event.key === "Escape") closeParticipants();
});
window.addEventListener("focus", () => {
  if (participantWindow?.closed) restoreParticipants();
});
window.addEventListener("pagehide", () => {
  const popup = participantWindow;
  if (popup) {
    restoreParticipants();
    popup.close();
  }
});

const activeMembers = () => Object.keys(selected).filter(name => selected[name].check.checked && selected[name].available);

function updateParticipation() {
  const members = activeMembers();
  const checked = Object.keys(selected).filter(name => selected[name].check.checked);
  for (const member of Object.values(selected)) {
    member.state.textContent = member.check.checked ? "온라인" : "오프라인";
  }
  const dropdown = get("model");
  const previous = dropdown.value;
  dropdown.replaceChildren(...members.map(name => new Option(displayName(name), name)));
  if (members.includes(previous)) dropdown.value = previous;
  if (!members.length) {
    dropdown.add(new Option("참여 AI 선택", ""));
    dropdown.value = "";
  }
  get("participant-count").textContent = checked.length + 1;
  const unavailable = checked.filter(name => !selected[name].available);
  const note = participantNote;
  note.hidden = !unavailable.length;
  note.textContent = unavailable.length
    ? unavailable.map(displayName).join("·") + (connection ? "의 실제 답변을 받으려면 API 키를 연결하세요." : "의 실제 답변을 받으려면 AI 서버에 연결하세요.")
    : "";
}

function updateModels(available) {
  for (const name of Object.keys(providers)) {
    const usable = available.includes(name);
    const member = selected[name];
    member.check.checked = member.picked ?? usable;
    member.available = usable;
    member.check.title = usable ? "" : "선택할 수 있습니다. 실제 답변에는 API 연결이 필요합니다.";
  }
  updateParticipation();
}

function readConnection() {
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey));
    if (typeof saved?.token === "string" && saved.token && typeof saved.origin === "string") {
      const url = new URL(saved.origin);
      if (url.origin === saved.origin && (url.protocol === "https:" || (url.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)))) {
        return saved;
      }
    }
  } catch {
    // Storage can be disabled in private or restricted browser contexts.
  }
  return null;
}

function saveConnection(value) {
  try {
    if (value) localStorage.setItem(storageKey, JSON.stringify(value));
    else localStorage.removeItem(storageKey);
    remembered = value;
    return true;
  } catch {
    return false;
  }
}

function readyStatus() {
  get("status").textContent = connection ? "AI 서버 연결됨" :
    remembered ? "저장한 연결을 확인할 수 없습니다. 연결 설정에서 다시 확인하세요." :
      "예시 모드 · 실제 AI에 질문하려면 연결 설정을 열어 주세요.";
}

function showDemo() {
  message("최갱 · 공동 질문 예시", "이번 주 마케팅 보고서 정리해줘", {user: true});
  message("AI 세자매 · 예시 회의", "지니 · 타깃층 분석\n로디 · 전략 검토\n미나 · SNS 캠페인 제안");
  message("AI 세자매 · 최종 결론", "신규 타깃층 분석과 SNS 캠페인 제안을 중심으로 구성하고, 현재 실적과 다음 주 비교 지표를 함께 정리하세요.", {answers: examples});
}

async function callServer(config, path, payload) {
  const headers = config.token ? {Authorization: "Bearer " + config.token} : {};
  const request = {headers, signal: AbortSignal.timeout(175000)};
  if (payload) {
    request.method = "POST";
    request.headers["Content-Type"] = "application/json";
    request.body = JSON.stringify(payload);
  }
  const response = await fetch(config.origin + path, request);
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || "서버 요청이 실패했습니다.");
  return result;
}

async function restoreGitHubLogin() {
  if (pages) {
    get("account-bar").hidden = false;
    return false;
  }
  if (location.origin !== hostedOrigin) return false;

  const config = {origin: location.origin};
  try {
    const session = await callServer(config, "/api/session");
    if (!session.enabled) {
      if (new URLSearchParams(location.search).get("login") === "unavailable") {
        get("status").textContent = "GitHub 로그인 설정을 아직 완료하지 않았습니다.";
        return true;
      }
      return false;
    }
    get("account-bar").hidden = false;
    get("github-sign-in").hidden = session.signedIn;
    get("github-logout").hidden = !session.signedIn;
    if (session.signedIn) {
      const health = await callServer(config, "/api/providers");
      connection = config;
      updateModels(health.providers);
      get("send").disabled = !health.providers.length;
      get("status").textContent = health.providers.length ? "AI 서버 연결됨 · GitHub 로그인 유지 중" : "GitHub 로그인됨 · 서버에 AI API 키가 필요합니다.";
      return true;
    }
    if (remembered) return false;
    updateModels([]);
    get("send").disabled = true;
    const error = new URLSearchParams(location.search).get("login");
    const status = {
      denied: "최갱 소유자 GitHub 계정으로 로그인해 주세요.",
      expired: "로그인 요청이 만료되었습니다. 다시 시도해 주세요.",
      failed: "GitHub 로그인에 실패했습니다. 다시 시도해 주세요.",
    };
    get("status").textContent = status[error] || "GitHub로 로그인하면 실제 AI에 질문할 수 있습니다.";
    return true;
  } catch {
    get("status").textContent = "로그인 상태를 확인하지 못했습니다. 잠시 뒤 다시 열어 주세요.";
    return true;
  }
}

const skinKey = "choigang.skin";
const skinOptions = get("skin-options");

function applySkin(value) {
  const skin = value === "dark" ? "dark" : "light";
  document.documentElement.dataset.skin = skin;
  document.querySelector('meta[name="theme-color"]').content = skin === "dark" ? "#151515" : "#8fbdf2";
  skinOptions.querySelector(`input[value="${skin}"]`).checked = true;
  if (participantWindow && !participantWindow.closed) {
    participantWindow.document.documentElement.dataset.skin = skin;
  }
}

try {
  applySkin(localStorage.getItem(skinKey));
} catch {
  applySkin("light");
}
skinOptions.addEventListener("change", event => {
  applySkin(event.target.value);
  try {
    localStorage.setItem(skinKey, document.documentElement.dataset.skin);
  } catch {
    // The current window can still use the selected skin.
  }
});
window.addEventListener("storage", event => {
  if (event.key === skinKey) applySkin(event.newValue);
});
get("open-skins").onclick = () => {
  roomMenu.hidePopover();
  get("skins").showModal();
};

get("connect").onclick = () => {
  get("github-dialog").close();
  const githubSession = Boolean(connection && !connection.token);
  get("settings-description").textContent = githubSession
    ? "GitHub 로그인으로 AI 서버에 연결되어 있습니다."
    : "연결을 비워 두면 예시 모드로 작동합니다.";
  get("server-fields").hidden = githubSession;
  get("settings-confirm").hidden = githubSession;
  get("endpoint").value = connection?.origin || remembered?.origin || defaultOrigin;
  get("token").value = "";
  get("token").placeholder = connection || remembered ? "같은 서버의 기존 토큰을 사용하려면 비워 두세요" : "";
  get("remember").checked = Boolean(remembered || !connection);
  get("forget-connection").hidden = githubSession || !(connection || remembered);
  get("setting-error").textContent = "";
  get("settings").showModal();
};
get("settings").querySelector("form").addEventListener("submit", async event => {
  if (event.submitter?.value === "disconnect") {
    connection = null;
    history = [];
    const cleared = saveConnection(null);
    remembered = null;
    get("token").value = "";
    updateModels(Object.keys(providers));
    get("send").disabled = false;
    readyStatus();
    if (!cleared) get("status").textContent = "연결을 해제했습니다. 저장된 연결을 지우려면 브라우저의 사이트 데이터를 삭제하세요.";
    return;
  }
  if (event.submitter?.value !== "save") {
    get("token").value = "";
    return;
  }
  event.preventDefault();
  const button = event.submitter;
  button.disabled = true;
  const endpoint = get("endpoint").value.trim();
  try {
    let saved = true;
    if (endpoint) {
      const url = new URL(endpoint);
      const local = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
      if ((!local || url.protocol !== "http:") && url.protocol !== "https:") throw new Error("HTTPS 서버 주소를 입력하세요.");
      if (url.username || url.password || url.pathname !== "/" || url.search || url.hash) throw new Error("서버의 기본 주소를 입력하세요.");
      const prior = connection || remembered;
      const token = get("token").value.trim() || (prior?.origin === url.origin ? prior.token : "");
      if (!token) throw new Error("서버 접속 토큰을 입력하세요.");
      const config = {origin: url.origin, token};
      const health = await callServer(config, "/api/providers");
      if (!health.providers?.length) throw new Error("서버에 연결된 AI API 키가 없습니다.");
      connection = config;
      saved = saveConnection(get("remember").checked ? config : null);
      updateModels(health.providers);
    } else {
      connection = null;
      saved = saveConnection(null);
      updateModels(Object.keys(providers));
    }
    history = [];
    get("token").value = "";
    get("settings").close();
    get("send").disabled = false;
    readyStatus();
    if (!saved) get("status").textContent = "브라우저가 연결 정보 저장을 허용하지 않습니다. 현재 탭에서만 설정이 적용됩니다.";
  } catch (error) {
    get("setting-error").textContent = error instanceof TypeError ? "서버 주소, 실행 상태와 CORS 허용 설정을 확인하세요." : error.message;
  } finally {
    button.disabled = false;
  }
});

get("focus-chat").onclick = () => get("question").focus();
get("refresh").onclick = () => location.reload();
const roomMenu = get("room-menu");
const historyPanel = get("history-panel");
const historyButton = get("view-history");
function positionRoomMenu() {
  const anchor = get("open-room-menu").getBoundingClientRect();
  const screen = document.documentElement;
  const top = Math.ceil(anchor.bottom) + 4;
  const widthLimit = Math.max(1, screen.clientWidth - 12);
  const availableHeight = Math.max(1, screen.clientHeight - top - 18);
  const expanded = !historyPanel.hidden;
  const beside = expanded && widthLimit >= 274;
  const gap = 6;
  const historyWidth = Math.min(265, widthLimit - (beside ? 122 + gap : 0));
  const menuLimit = beside ? widthLimit - historyWidth - gap : widthLimit;
  const heightLimit = expanded && !beside ? Math.min(availableHeight, Math.max(90, availableHeight / 2)) : availableHeight;
  const count = roomMenu.querySelectorAll(":scope > button").length;
  const rowsAtFullSize = Math.max(1, Math.floor(heightLimit / 36));
  const columns = Math.min(Math.ceil(count / rowsAtFullSize), Math.max(1, Math.floor(menuLimit / 132)));
  const rows = Math.ceil(count / columns);
  const rowHeight = Math.min(36, Math.floor(heightLimit / rows));
  const width = Math.min(menuLimit, Math.max(168, columns * 148 + 12));
  const totalWidth = !expanded ? width : beside ? width + historyWidth + gap : Math.max(width, historyWidth);
  roomMenu.style.setProperty("--menu-top", top + "px");
  roomMenu.style.setProperty("--menu-left", Math.max(6, Math.min(anchor.right - totalWidth, screen.clientWidth - totalWidth - 6)) + "px");
  roomMenu.style.setProperty("--menu-width", width + "px");
  roomMenu.style.setProperty("--menu-rows", rows);
  roomMenu.style.setProperty("--menu-columns", columns);
  roomMenu.style.setProperty("--menu-row-height", rowHeight + "px");
  if (expanded) {
    const historyTop = beside ? Math.min(historyButton.offsetTop, Math.max(0, availableHeight - 180)) : roomMenu.offsetHeight + gap;
    roomMenu.style.setProperty("--history-left", (beside ? width + gap : 0) + "px");
    roomMenu.style.setProperty("--history-top", historyTop + "px");
    roomMenu.style.setProperty("--history-width", historyWidth + "px");
    roomMenu.style.setProperty("--history-height", Math.max(54, screen.clientHeight - top - historyTop - 8) + "px");
  }
}
function hideHistory() {
  historyPanel.hidden = true;
  historyButton.setAttribute("aria-expanded", "false");
}
roomMenu.addEventListener("beforetoggle", event => {
  if (event.newState === "open") positionRoomMenu();
  else hideHistory();
});
window.addEventListener("resize", () => {
  if (roomMenu.matches(":popover-open")) positionRoomMenu();
});
get("open-github").onclick = () => {
  roomMenu.hidePopover();
  get("github-unavailable").hidden = !get("account-bar").hidden;
  get("github-dialog").showModal();
};
historyButton.onclick = () => {
  if (!historyPanel.hidden) {
    hideHistory();
    positionRoomMenu();
    return;
  }
  historyPanel.hidden = false;
  historyButton.setAttribute("aria-expanded", "true");
  positionRoomMenu();
  historyPanel.querySelector("[data-archive-kind]").focus();
  attachmentArchive.renderArchive();
};
get("close-history").onclick = () => {
  hideHistory();
  positionRoomMenu();
  historyButton.focus();
};
get("workbox").onclick = () => {
  roomMenu.hidePopover();
  workbox.open();
};
get("composer").addEventListener("change", () => {
  get("manual").hidden = mode() !== "team";
});
get("manual").onclick = () => {
  const question = get("question").value.trim();
  get("manual-hint").textContent = question
    ? "각 앱에 입력창과 같은 질문을 보내고 답변을 붙여 넣으세요."
    : "뮤즈·피클 답변을 추가하려면 대화방 입력창에 공동 질문을 먼저 작성하세요.";
  get("manual-fields").hidden = !question;
  get("manual-save").hidden = !question;
  get("muse").value = draft?.question === question ? draft.answers["뮤즈"] || "" : "";
  get("pickle").value = draft?.question === question ? draft.answers["피클"] || "" : "";
  get("manual-dialog").returnValue = "";
  get("manual-dialog").showModal();
};
get("manual-dialog").addEventListener("close", event => {
  if (event.target.returnValue !== "save") return;
  const answers = Object.fromEntries([["뮤즈", get("muse").value.trim()], ["피클", get("pickle").value.trim()]].filter(([, text]) => text));
  draft = {question: get("question").value.trim(), answers};
  get("status").textContent = "공동 질문에 추가한 답변 " + Object.keys(answers).length + "개";
});

get("question").addEventListener("keydown", event => {
  if (event.key === "Enter" && !event.shiftKey && !event.isComposing && event.keyCode !== 229) {
    event.preventDefault();
    get("composer").requestSubmit(get("send"));
  }
});

get("composer").addEventListener("submit", async event => {
  event.preventDefault();
  if (busy || (remembered && !connection)) return;
  const currentInput = get("question").value;
  const question = currentInput.trim();
  const files = attachmentArchive.pendingFiles();
  const currentMode = mode();
  const submittedAt = new Date();
  const model = get("model").value;
  const members = activeMembers();
  const manual = currentMode === "team" && draft?.question === question ? draft.answers : {};
  if (!question && !files.length) return;
  if (question && !members.includes(model)) {
    get("status").textContent = "참여 인원에서 대화할 AI를 먼저 체크하세요.";
    return;
  }
  busy = get("send").disabled = get("connect").disabled = true;
  let attachments;
  try {
    attachments = await attachmentArchive.save(question, files);
  } catch (error) {
    busy = get("send").disabled = get("connect").disabled = false;
    get("status").textContent = error.name === "QuotaExceededError"
      ? "브라우저 저장 공간이 부족합니다. 첨부 파일을 줄인 뒤 다시 보내세요."
      : "첨부나 링크를 기록에 저장하지 못했습니다. 브라우저 저장소 설정을 확인하세요.";
    return;
  }
  if (get("question").value === currentInput) get("question").value = "";
  attachmentArchive.markSent(files);
  message("최갱 · " + modes[currentMode], question, {user: true, attachments});
  if (!question) {
    busy = get("send").disabled = get("connect").disabled = false;
    get("status").textContent = "첨부를 기록에 보관했습니다.";
    return;
  }
  const team = currentMode === "team";
  const nickname = displayName(model);
  const badge = {model: team ? "" : nickname};
  const progress = message(team ? "AI 세자매" : nickname, connection ? "답변을 기다리는 중…" : "예시 모드", badge);
  try {
    if (!connection) {
      if (currentMode === "team") {
        const answers = Object.fromEntries(members.map(name => [name, examples[name]]));
        message("AI 세자매 · 공동 질문 예시", "이 답변은 마케팅 보고서를 주제로 작성한 예시입니다. 실제 질문의 답변을 받으려면 서버를 연결하세요.", {answers: {...answers, ...manual}});
      }
      else message(nickname + " · 예시", examples[model], badge);
      return;
    }
    const result = await callServer(connection, "/api/chat", {mode: currentMode, question, model, members, manual, history});
    progress.textContent = currentMode === "team" ? "공동 질문 처리 완료" : "응답 수신";
    const sender = team ? "AI 세자매 · 최종 결론" : nickname;
    message(sender, result.final || "답변을 받지 못했습니다. 상세보기를 확인하세요.", {...result, ...badge});
    if (currentMode === "chat" && result.final) {
      history = [...history, {role: "user", content: question}, {role: "assistant", content: result.final}].slice(-12);
    }
    if (team) draft = null;
    const expected = team ? [...members, ...Object.keys(manual)] : [model];
    const answers = team ? result.answers : {[model]: result.final};
    if (expected.every(name => typeof answers?.[name] === "string" && answers[name].trim())) {
      try {
        await workbox.save(question, submittedAt, expected.map(name => [displayName(name), answers[name]]), team ? result.final : "");
        progress.textContent += " · 작업함에 PDF 저장됨";
      } catch {
        progress.textContent += " · 작업함에 PDF를 저장하지 못했습니다.";
      }
    } else {
      progress.textContent += " · 일부 답변을 받지 못해 PDF 저장이 생략되었습니다.";
    }
  } catch (error) {
    progress.textContent = error.message;
    if (!get("question").value) get("question").value = question;
  } finally {
    busy = get("send").disabled = get("connect").disabled = false;
    readyStatus();
  }
});

async function initialize() {
  if (await restoreGitHubLogin()) return;
  if (!remembered) {
    updateModels(Object.keys(providers));
    showDemo();
    readyStatus();
    return;
  }
  get("send").disabled = get("connect").disabled = true;
  get("status").textContent = "저장한 AI 서버 연결을 확인하는 중…";
  try {
    const health = await callServer(remembered, "/api/providers");
    if (!health.providers?.length) throw new Error("등록한 AI API 키가 없습니다.");
    connection = remembered;
    updateModels(health.providers);
  } catch {
    updateModels([]);
  } finally {
    get("connect").disabled = false;
    get("send").disabled = !connection;
    readyStatus();
  }
}

initialize();
