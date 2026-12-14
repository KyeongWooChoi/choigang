"""The local Choigaeng chat room."""

import queue
import threading
import tkinter as tk
import webbrowser
from datetime import datetime
from tkinter import ttk
from tkinter.scrolledtext import ScrolledText

from engine import ANSWER_RULE, DEMO_ANSWERS, DEMO_FINAL, DEMO_QUESTION, ApiError, ask, compare, load_settings


NAVY = "#15335d"
BLUE = "#0876c8"
ICE = "#e4f1ff"
LINE = "#acc9e8"
INK = "#172842"
WHITE = "#ffffff"
ROOM = "#f8fbff"
FONT = "Malgun Gothic"
MODES = ("일반 대화", "단일 AI 질문", "공동 질문")
BADGES = {
    "ChatGPT": ("GPT", "#007957"), "Claude": ("C", "#ac4921"),
    "Gemini": ("G", "#3866cc"), "뮤즈": ("M", "#075cb2"), "피클": ("P", "#56753b"),
}
MANUAL = {"뮤즈": "https://muse.ai/", "피클": "https://www.pickle.com/"}


class Choigaeng(tk.Tk):
    def __init__(self):
        super().__init__()
        self.title("최갱 · AI 대화방")
        self.geometry("720x790")
        self.minsize(720, 580)
        self.configure(bg=ICE)
        self.option_add("*Font", (FONT, 10))
        self.settings = load_settings()
        self.available = tuple(name for name, (key, _) in self.settings.items() if key)
        self.events = queue.Queue()
        self.history = []
        self.drafts = {}
        self.draft_question = ""
        self.busy = False
        self.bubbles = []

        self.build_header()

        shell = tk.Frame(self, bg=ICE, padx=12, pady=10)
        shell.pack(fill="both", expand=True)
        body = tk.Frame(shell, bg=ICE)
        body.pack(fill="both", expand=True)
        sidebar = tk.Frame(body, bg=ICE, width=174)
        sidebar.pack(side="right", fill="y", padx=(10, 0))
        sidebar.pack_propagate(False)
        self.build_members(sidebar)
        self.build_chat(body)
        self.build_composer(shell)
        self.welcome()
        if self.available or not self.status.get():
            self.update_mode()
        self.poll_timer = self.after(70, self.poll)

    def destroy(self):
        self.after_cancel(self.poll_timer)
        super().destroy()

    def build_header(self):
        header = tk.Frame(self, bg="#c9e5fe", padx=18, pady=9)
        header.pack(fill="x")
        self.label(header, "★  최갱", "#c9e5fe", 23, bold=True).pack(side="left")

    def welcome(self):
        self.bubble("최갱", "일반 대화로 이야기하거나, 한 AI에게 질문하거나, 참여 AI의 답변을 함께 비교할 수 있어요.")

    @staticmethod
    def label(parent, text, bg, size=10, bold=False, **kwargs):
        return tk.Label(parent, text=text, bg=bg, fg=NAVY,
                        font=(FONT, size, "bold" if bold else "normal"), **kwargs)

    def button(self, parent, text, command, primary=False):
        return tk.Button(
            parent, text=text, command=command, relief="flat", cursor="hand2",
            fg=WHITE if primary else NAVY, bg=BLUE if primary else "#d4eaff",
            activeforeground=WHITE, activebackground="#0965a6", padx=10, pady=4,
            font=(FONT, 10, "bold"),
        )

    def build_members(self, parent):
        self.label(parent, "대화방 참여 AI", ICE, 13, bold=True).pack(anchor="w", pady=(3, 7))
        self.members = {}
        self.member_status = {}
        for name, (badge, color) in BADGES.items():
            card = tk.Frame(parent, bg=WHITE, padx=8, pady=6, highlightbackground=LINE, highlightthickness=1)
            card.pack(fill="x", pady=(0, 6))
            icon = tk.Label(card, text=badge, font=(FONT, 11, "bold"), width=3, fg=WHITE, bg=color)
            icon.grid(row=0, column=0, rowspan=2, padx=(0, 6), sticky="ns")
            self.label(card, name, WHITE, 10, bold=True).grid(row=0, column=1, sticky="w")
            enabled = name in self.available or name in MANUAL
            self.members[name] = tk.BooleanVar(value=enabled)
            ttk.Checkbutton(
                card, variable=self.members[name], command=self.update_mode,
                state="normal" if enabled else "disabled",
            ).grid(row=0, column=2, rowspan=2, sticky="e")
            card.columnconfigure(2, weight=1)
            self.member_status[name] = tk.StringVar(value=self.base_status(name))
            self.label(card, "", WHITE, 9, textvariable=self.member_status[name]).grid(row=1, column=1, sticky="w")
        self.button(parent, "뮤즈 · 피클 답변 추가", self.manual_dialog).pack(fill="x", pady=(1, 5))
        self.demo_button = self.button(parent, "예시 대화 보기", self.demo)
        self.demo_button.pack(fill="x")

    def base_status(self, name):
        if name in MANUAL:
            return "답변 붙여넣기"
        return "API 키 등록됨" if name in self.available else "API 키 필요"

    def build_chat(self, parent):
        panel = tk.Frame(parent, bg=ROOM, highlightbackground=LINE, highlightthickness=1)
        panel.pack(side="left", fill="both", expand=True)
        self.canvas = tk.Canvas(panel, bg=ROOM, highlightthickness=0)
        scrollbar = ttk.Scrollbar(panel, command=self.canvas.yview)
        scrollbar.pack(side="right", fill="y")
        self.canvas.pack(side="left", fill="both", expand=True)
        self.canvas.configure(yscrollcommand=scrollbar.set)
        self.transcript = tk.Frame(self.canvas, bg=ROOM, padx=12, pady=8)
        self.transcript_id = self.canvas.create_window(0, 0, anchor="nw", window=self.transcript)
        self.transcript.bind("<Configure>", lambda _: self.canvas.configure(scrollregion=self.canvas.bbox("all")))
        self.canvas.bind("<Configure>", self.resize_chat)
        self.bind("<MouseWheel>", self.scroll_chat, add="+")

    def scroll_chat(self, event):
        widget = event.widget
        while widget is not None:
            if widget is self.canvas:
                self.canvas.yview_scroll(-int(event.delta / 120), "units")
                return "break"
            widget = getattr(widget, "master", None)

    def resize_chat(self, event):
        self.canvas.itemconfigure(self.transcript_id, width=event.width)
        for message in self.bubbles:
            message.configure(wraplength=max(220, int(event.width * 0.76)))

    def build_composer(self, parent):
        controls = tk.Frame(parent, bg=ICE)
        controls.pack(fill="x", pady=(8, 5))
        self.mode = tk.StringVar(value=MODES[0])
        for mode in MODES:
            tk.Radiobutton(
                controls, text=mode, value=mode, variable=self.mode, command=self.update_mode,
                indicatoron=False, bg="#d4eaff", fg=NAVY, selectcolor=WHITE,
                activebackground=WHITE, relief="flat", padx=10, pady=4, cursor="hand2",
            ).pack(side="left", padx=(0, 5))
        self.target_caption = self.label(controls, "대화 모델", ICE)
        self.target_caption.pack(side="left", padx=(8, 5))
        self.target = ttk.Combobox(controls, values=self.available, state="readonly", width=11)
        self.target.pack(side="left")
        if self.available:
            self.target.current(0)
        self.status = tk.StringVar()
        self.label(parent, "", ICE, 9, textvariable=self.status, anchor="w").pack(fill="x")
        composer = tk.Frame(parent, bg=ICE)
        composer.pack(fill="x", pady=(4, 0))
        self.question = tk.Text(composer, height=3, wrap="word", bg=WHITE, fg=INK, padx=9, pady=7,
                                relief="flat", highlightbackground=LINE, highlightthickness=1)
        self.question.pack(side="left", fill="x", expand=True)
        self.question.bind("<Control-Return>", self.submit)
        self.send_button = self.button(composer, "➤  보내기", self.submit, primary=True)
        self.send_button.pack(side="right", fill="y", padx=(8, 0))
        self.question.focus_set()

    def update_mode(self):
        mode = self.mode.get()
        captions = dict(zip(MODES, ("대화 모델", "질문 대상", "정리 모델")))
        hints = dict(zip(MODES, (
            "최갱과 이어서 대화합니다.",
            "선택한 AI에만 질문합니다.",
            "오른쪽에서 체크한 AI의 답변을 모아 최종 결론을 표시합니다.",
        )))
        self.target_caption.configure(text=captions[mode])
        if not self.busy:
            self.status.set(hints[mode] if self.available else "API 키를 등록하거나 오른쪽의 예시 대화를 열어보세요.")

    @staticmethod
    def read(box):
        return box.get("1.0", "end-1c").strip()

    def bubble(self, sender, content, *, outgoing=False, details=None, bg=None):
        row = tk.Frame(self.transcript, bg=ROOM)
        row.pack(fill="x", pady=5)
        stack = tk.Frame(row, bg=ROOM)
        stack.pack(side="right" if outgoing else "left")
        anchor = "e" if outgoing else "w"
        stamp = datetime.now().strftime("%H:%M")
        self.label(stack, f"{sender}  ·  {stamp}", ROOM, 9, bold=True).pack(anchor=anchor, pady=(0, 3))
        shade = bg or ("#d0e8ff" if outgoing else WHITE)
        card = tk.Frame(stack, bg=shade, padx=12, pady=8, highlightbackground=LINE, highlightthickness=1)
        card.pack(anchor=anchor)
        text = {"textvariable": content} if isinstance(content, tk.StringVar) else {}
        message = self.label(
            card, "" if text else content, shade, 11, **text, justify="left", anchor="w",
            wraplength=max(220, int(self.canvas.winfo_width() * 0.76)),
        )
        message.pack(anchor="w")
        self.bubbles.append(message)
        if details:
            self.button(card, "개별 답변 · 상세보기 ›", lambda: self.show_details(*details)).pack(anchor="e", pady=(7, 0))
        self.after_idle(lambda: self.canvas.yview_moveto(1))

    def manual_dialog(self):
        question = self.read(self.question)
        if not question:
            self.status.set("먼저 입력창에 공동 질문을 작성하세요.")
            return
        window = tk.Toplevel(self)
        window.title("뮤즈 · 피클 답변 추가")
        window.transient(self)
        window.grab_set()
        frame = ttk.Frame(window, padding=14)
        frame.pack(fill="both", expand=True)
        ttk.Label(frame, text="같은 질문을 보내고 받은 답변을 붙여 넣으세요.").pack(anchor="w")

        def copy():
            self.clipboard_clear()
            self.clipboard_append(question)

        ttk.Button(frame, text="질문 복사", command=copy).pack(anchor="w", pady=5)
        boxes = {}
        for name, url in MANUAL.items():
            ttk.Button(frame, text=f"{name} 열기", command=lambda link=url: webbrowser.open(link)).pack(anchor="w")
            box = ScrolledText(frame, width=58, height=4, wrap="word")
            box.pack(fill="both", expand=True, pady=(3, 8))
            boxes[name] = box
            if self.draft_question == question:
                box.insert("1.0", self.drafts.get(name, ""))

        def attach():
            self.draft_question = question
            self.drafts = {name: answer for name, box in boxes.items() if (answer := self.read(box))}
            for name in self.drafts:
                self.members[name].set(True)
            self.mode.set(MODES[2])
            self.update_mode()
            self.status.set(f"이 질문에 추가한 답변 {len(self.drafts)}개")
            window.destroy()

        ttk.Button(frame, text="공동 질문에 추가", command=attach).pack(anchor="e")

    def show_details(self, answers, errors):
        window = tk.Toplevel(self)
        window.title("개별 답변과 오류")
        window.geometry("670x510")
        box = ScrolledText(window, wrap="word", padx=12, pady=10)
        box.pack(fill="both", expand=True)
        entries = [f"{name}\n{value}" for name, value in answers.items()]
        entries.extend(f"{name} · 오류\n{value}" for name, value in errors.items())
        box.insert("1.0", "\n\n".join(entries))
        box.configure(state="disabled")

    def submit(self, _event=None):
        if self.busy:
            return "break"
        question = self.read(self.question)
        target = self.target.get()
        mode = self.mode.get()
        if not question or target not in self.available:
            self.status.set("질문을 입력하고 API 키가 등록된 모델을 선택하세요.")
            return "break"
        selected = [name for name in self.available if self.members[name].get()]
        manual = {}
        if mode == MODES[2]:
            if self.draft_question == question:
                manual = {name: answer for name, answer in self.drafts.items() if self.members[name].get()}
            if not selected and not manual:
                self.status.set("공동 질문에 참여할 AI를 체크하거나 뮤즈·피클 답변을 추가하세요.")
                return "break"
            self.drafts = {}
            self.draft_question = ""
        self.busy = True
        self.send_button.configure(state="disabled")
        self.demo_button.configure(state="disabled")
        self.question.delete("1.0", "end")
        self.bubble(f"나 · {mode}", question, outgoing=True)
        self.progress = {}
        self.progress_text = tk.StringVar()
        if mode == MODES[2]:
            self.progress = dict.fromkeys(selected, "응답 대기")
            self.progress.update(dict.fromkeys(manual, "직접 추가됨"))
            self.refresh_progress("AI 공동 질문 진행 중")
            self.bubble("최갱", self.progress_text, bg=ICE)
        else:
            self.member_status[target].set("답변 작성 중")
        self.status.set("답변을 기다리는 중…")
        history = tuple(self.history[-12:]) if mode == MODES[0] else ()
        threading.Thread(
            target=self.work, args=(mode, question, target, selected, manual, history),
            daemon=True,
        ).start()
        return "break"

    def work(self, mode, question, target, selected, manual, history):
        try:
            if mode == MODES[2]:
                result = compare(
                    question, selected, manual, self.settings, target,
                    lambda name: self.events.put(("review", name)),
                    lambda name, ok: self.events.put(("answer", (name, ok))),
                )
            else:
                instruction = "당신은 최갱입니다. 대화 맥락을 이어 자연스럽게 답하세요. " + ANSWER_RULE if mode == MODES[0] else ANSWER_RULE
                result = (ask(target, self.settings[target], instruction, question, history), {}, {})
        except ApiError as error:
            result = ("", {}, {target: str(error)})
        except Exception:
            result = ("", {}, {target: "응답을 처리하는 중 오류가 발생했습니다."})
        self.events.put(("done", (mode, question, target, result)))

    def refresh_progress(self, title):
        self.progress_text.set("\n".join([title, *(f"{name}  ·  {state}" for name, state in self.progress.items())]))
        for name, state in self.progress.items():
            self.member_status[name].set(state)

    def poll(self):
        try:
            while True:
                event, data = self.events.get_nowait()
                if event == "answer":
                    name, ok = data
                    self.progress[name] = "답변 도착" if ok else "응답 실패"
                    self.refresh_progress("AI 공동 질문 진행 중")
                elif event == "review":
                    self.refresh_progress(f"{data}에서 최종 답변 정리 중")
                else:
                    self.complete(*data)
        except queue.Empty:
            pass
        self.poll_timer = self.after(70, self.poll)

    def complete(self, mode, question, target, result):
        final, answers, errors = result
        if mode == MODES[0] and final:
            self.history.extend([{"role": "user", "content": question}, {"role": "assistant", "content": final}])
            self.history = self.history[-12:]
        if mode == MODES[2]:
            self.refresh_progress("AI 공동 질문 완료" if final else "AI 공동 질문 종료")
            summary = f"최종 결론\n{final}" if final else "최종 결론을 만들지 못했습니다. 상세보기에서 답변과 오류를 확인하세요."
            self.bubble("최갱", summary, details=(answers, errors), bg="#e8f4ff")
        else:
            sender = f"최갱 · {target}" if mode == MODES[0] else target
            self.bubble(sender, final or errors.get(target, "응답을 받지 못했습니다."))
        for name, status in self.member_status.items():
            status.set(self.base_status(name))
        self.busy = False
        self.send_button.configure(state="normal")
        self.demo_button.configure(state="normal")
        self.status.set("답변 완료" if final else "응답 처리 중 오류가 발생했습니다.")

    def demo(self):
        self.bubble("나 · 공동 질문 예시", DEMO_QUESTION, outgoing=True)
        self.bubble("최갱 · 예시", "AI 공동 질문 완료\nChatGPT · Claude · Gemini · 뮤즈 · 피클", bg=ICE)
        self.bubble("최갱 · 예시", f"최종 결론\n{DEMO_FINAL}", details=(DEMO_ANSWERS, {}), bg="#e8f4ff")
        self.status.set("미리 작성한 예시입니다. API 호출 없이 표시했습니다.")


if __name__ == "__main__":
    from room import ReferenceRoom

    ReferenceRoom().mainloop()
