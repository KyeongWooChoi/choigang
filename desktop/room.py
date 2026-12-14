"""Window chrome and live chat widgets built from the supplied mockup."""

import tkinter as tk
from datetime import datetime
from pathlib import Path
from tkinter import filedialog, messagebox, ttk

from app import BLUE, FONT, ICE, INK, LINE, MODES, NAVY, ROOM, WHITE, Choigaeng


ASSETS = Path(__file__).with_name("assets")


class ReferenceRoom(Choigaeng):
    def __init__(self):
        self.art = {}
        super().__init__()
        height = min(1120, self.winfo_screenheight() - 75)
        self.geometry(f"720x{max(620, height)}")
        self.resizable(False, True)
        self.configure(bg="#b0d7fc", highlightbackground="#1762ad", highlightthickness=2)
        self.overrideredirect(True)
        self.bind("<Map>", self.restore_chrome)
        self.bind("<Escape>", lambda _: self.focus_set())
        self.bind("<Alt-F4>", lambda _: self.destroy())

    def asset(self, name):
        if name not in self.art:
            self.art[name] = tk.PhotoImage(file=str(ASSETS / f"{name}.png"))
        return self.art[name]

    def avatar(self):
        if "portrait" not in self.art:
            original = self.asset("choigaeng")
            portrait = tk.PhotoImage(width=45, height=45)
            portrait.tk.call(str(portrait), "copy", str(original),
                             "-from", 304, 111, 754, 561, "-subsample", 10, 10)
            self.art["portrait"] = portrait
        return self.art["portrait"]

    def restore_chrome(self, event):
        if event.widget is self and self.state() == "normal":
            self.overrideredirect(True)

    def minimize(self):
        self.overrideredirect(False)
        self.iconify()

    def toggle_height(self):
        if getattr(self, "normal_geometry", ""):
            self.geometry(self.normal_geometry)
            self.normal_geometry = ""
        else:
            self.normal_geometry = self.geometry()
            self.geometry(f"720x{self.winfo_screenheight() - 45}+{self.winfo_x()}+0")

    def build_header(self):
        bar = tk.Canvas(self, height=183, bg="#c4e5ff", highlightthickness=0)
        bar.pack(fill="x")
        bar.create_image(0, 0, image=self.asset("header"), anchor="nw")
        bar.create_rectangle(25, 23, 72, 70, fill="#d0eaff", outline="#528abd")
        bar.create_image(26, 24, image=self.avatar(), anchor="nw", tags="choigaeng_portrait")

        def start_drag(event):
            self.drag_origin = (event.x_root - self.winfo_x(), event.y_root - self.winfo_y())

        def drag(event):
            left, top = self.drag_origin
            self.geometry(f"{event.x_root-left:+d}{event.y_root-top:+d}")

        self.hotspot(bar, (0, 0, 540, 71), start_drag, motion=drag)
        self.hotspot(bar, (550, 22, 594, 66), lambda _: self.minimize())
        self.hotspot(bar, (602, 22, 650, 66), lambda _: self.toggle_height())
        self.hotspot(bar, (658, 22, 706, 66), lambda _: self.destroy())

        file_menu = self.menu([("대화 기록 복사", self.copy_history), ("종료", self.destroy)])
        chat_menu = self.menu([(mode, lambda value=mode: self.choose_mode(value)) for mode in MODES])
        settings = self.menu([("API 연결 상태", self.show_settings), ("참여 AI 설정", self.participant_dialog)])
        help_menu = self.menu([("예시 대화 보기", lambda: self.demo() if not self.busy else None)])
        toolbar = [
            ((15, 77, 94, 111), file_menu), ((102, 77, 182, 111), chat_menu),
            ((192, 77, 259, 111), settings), ((274, 77, 356, 111), help_menu),
            ((590, 127, 710, 177), settings),
        ]
        for bounds, menu in toolbar:
            self.hotspot(bar, bounds, lambda event, popup=menu: popup.tk_popup(event.x_root, event.y_root))
        self.hotspot(bar, (22, 125, 156, 178), lambda _: self.question.focus_set())
        self.hotspot(bar, (164, 125, 269, 178), lambda _: self.show_history())
        self.hotspot(bar, (277, 125, 400, 178), lambda _: self.manual_dialog())
        self.hotspot(bar, (408, 125, 516, 178), lambda _: self.show_settings())

    def menu(self, entries):
        menu = tk.Menu(self, tearoff=False)
        for label, command in entries:
            menu.add_command(label=label, command=command)
        return menu

    @staticmethod
    def hotspot(canvas, bounds, command, motion=None):
        target = canvas.create_rectangle(*bounds, outline="", fill="")
        # Canvas interiors of transparent shapes do not receive pointer events.
        # Match coordinates against the underlying artwork instead.
        def handle(event):
            left, top, right, bottom = canvas.coords(target)
            if left <= event.x <= right and top <= event.y <= bottom:
                command(event)
                return "break"
        canvas.bind("<Button-1>", handle, add="+")
        if motion:
            canvas.bind("<B1-Motion>", lambda event: motion(event) if hasattr(canvas.master, "drag_origin") else None)
            canvas.bind("<ButtonRelease-1>", lambda _: canvas.master.__dict__.pop("drag_origin", None))

    def choose_mode(self, mode):
        self.mode.set(mode)
        self.update_mode()
        self.question.focus_set()

    def show_settings(self):
        statuses = [f"{name}  ·  {self.base_status(name)}" for name in self.settings]
        messagebox.showinfo("최갱 설정", "\n".join(statuses) + "\n\n.env에 키를 입력한 뒤 다시 실행하세요.", parent=self)

    def history_text(self):
        return "\n\n".join(f"{sender}\n{text.get() if isinstance(text, tk.StringVar) else text}"
                            for sender, text in self.room_messages)

    def copy_history(self):
        self.clipboard_clear()
        self.clipboard_append(self.history_text())

    def show_history(self):
        self.show_details({"현재 대화방 기록": self.history_text()}, {})

    def build_members(self, parent):
        pane = tk.Canvas(parent, bg="#dcecff", highlightthickness=1, highlightbackground=LINE)
        pane.pack(fill="both", expand=True)
        content = tk.Frame(pane, bg="#dcecff", width=167)
        pane.create_window(2, 0, window=content, anchor="nw")
        content.bind("<Configure>", lambda _: pane.configure(scrollregion=pane.bbox("all")))
        self.member_pane = pane
        heading = tk.Canvas(content, width=167, height=45, highlightthickness=0)
        heading.pack()
        heading.create_image(0, 0, image=self.asset("sidebar"), anchor="nw")
        heading.create_rectangle(8, 10, 107, 40, fill="#d5e8fc", outline="")
        heading.create_text(11, 25, text="AI 세자매", anchor="w", fill=NAVY, font=(FONT, 14, "bold"))
        self.members = {name: tk.BooleanVar(value=name in self.available or name in ("뮤즈", "피클"))
                        for name in ("ChatGPT", "Claude", "Gemini", "뮤즈", "피클")}
        self.member_status = {name: tk.StringVar(value=self.base_status(name)) for name in self.members}
        # Keep the original illustration and logo, with live controls on its bottom edge.
        for name, image in (("ChatGPT", "gpt"), ("Claude", "claude"), ("Gemini", "gemini")):
            art = self.asset(image)
            card = tk.Canvas(content, width=art.width(), height=art.height(), highlightthickness=0)
            card.pack(pady=(0, 4))
            card.create_image(0, 0, image=art, anchor="nw")
            top = {"ChatGPT": 168, "Claude": 172, "Gemini": 197}[name]
            card.create_rectangle(5, top, 81, top + 23, outline="", fill="#e5f3fd")
            state = self.label(card, "", "#e5f3fd", 8, bold=True, textvariable=self.member_status[name])
            card.create_window(7, top + 11, window=state, anchor="w")
            check = self.member_check(card, name)
            card.create_window(117, 19, window=check)
        self.button(content, "참여 AI 설정", self.participant_dialog).pack(fill="x", padx=5)
        self.demo_button = self.button(content, "예시 대화 보기", self.demo)
        self.demo_button.pack(fill="x", padx=5, pady=4)

    def scroll_chat(self, event):
        widget = event.widget
        while widget is not None:
            if widget is self.member_pane:
                self.member_pane.yview_scroll(-int(event.delta / 120), "units")
                return "break"
            widget = getattr(widget, "master", None)
        return super().scroll_chat(event)

    def member_check(self, parent, name):
        enabled = name in self.available or name in ("뮤즈", "피클")
        return ttk.Checkbutton(parent, variable=self.members[name], command=self.update_mode,
                               state="normal" if enabled else "disabled")

    def participant_dialog(self):
        dialog = tk.Toplevel(self)
        dialog.title("대화방 참여 AI")
        dialog.transient(self)
        frame = ttk.Frame(dialog, padding=14)
        frame.pack()
        for name in self.members:
            row = ttk.Frame(frame)
            row.pack(fill="x", pady=3)
            self.member_check(row, name).pack(side="left")
            ttk.Label(row, text=f"{name} · {self.base_status(name)}").pack(side="left")
        ttk.Button(frame, text="뮤즈 · 피클 답변 추가", command=lambda: (dialog.destroy(), self.manual_dialog())).pack(fill="x", pady=(7, 0))

    def build_composer(self, parent):
        super().build_composer(parent)
        composer = self.question.master
        self.send_button.destroy()
        self.question.configure(height=2, font=(FONT, 12), pady=9)
        left = tk.Canvas(composer, width=167, height=74, bg=ICE, highlightthickness=0)
        left.pack(side="left", before=self.question)
        left.create_image(0, 0, image=self.asset("footerLeft"), anchor="nw")
        self.hotspot(left, (2, 4, 64, 74), lambda _: self.question.insert("insert", "😊"))
        self.hotspot(left, (66, 4, 111, 74), lambda _: self.attach_text())
        self.hotspot(left, (112, 4, 165, 74), lambda _: self.show_local_image())
        right = tk.Canvas(composer, width=84, height=74, bg=ICE, highlightthickness=0, cursor="hand2")
        right.pack(side="right", before=self.question)
        right.create_image(0, 0, image=self.asset("footerRight"), anchor="nw")
        right.bind("<Button-1>", self.submit)
        self.send_button = self.SendImage(right)
        self.question.bind("<Return>", self.submit)
        self.question.bind("<Shift-Return>", lambda _: self.question.insert("insert", "\n") or "break")
        self.placeholder = self.label(self.question, "메시지를 입력하세요…", WHITE, 12)
        self.placeholder.configure(fg="#62748c")
        self.placeholder.bind("<Button-1>", lambda _: self.question.focus_set())
        self.question.bind("<<Modified>>", self.refresh_placeholder)
        self.refresh_placeholder()

    def refresh_placeholder(self, _event=None):
        if self.question.get("1.0", "end-1c"):
            self.placeholder.place_forget()
        else:
            self.placeholder.place(x=12, rely=0.5, anchor="w")
        self.question.edit_modified(False)

    class SendImage:
        def __init__(self, canvas):
            self.canvas = canvas

        def configure(self, *, state):
            self.canvas.configure(cursor="wait" if state == "disabled" else "hand2")

    def attach_text(self):
        filename = filedialog.askopenfilename(parent=self, filetypes=[("텍스트", "*.txt")])
        if filename:
            try:
                with open(filename, encoding="utf-8-sig") as source:
                    text = source.read(12001)
                if len(text) > 12000:
                    raise ValueError
            except (OSError, ValueError):
                messagebox.showerror("텍스트 첨부", "12,000자 이하의 UTF-8 텍스트 파일을 선택하세요.", parent=self)
                return
            self.question.insert("insert", text)

    def show_local_image(self):
        filename = filedialog.askopenfilename(parent=self, filetypes=[("이미지 미리보기", "*.png *.gif")])
        if filename:
            try:
                image = tk.PhotoImage(file=filename)
            except tk.TclError:
                messagebox.showerror("이미지 미리보기", "PNG 또는 GIF 파일을 열 수 없습니다.", parent=self)
                return
            window = tk.Toplevel(self)
            window.title("이미지 미리보기")
            window.image = image.subsample(max(1, (image.width() + 599) // 600, (image.height() + 499) // 500))
            tk.Label(window, image=window.image).pack()

    def welcome(self):
        self.room_messages = []
        if not self.available:
            self.demo()
            self.after_idle(lambda: self.canvas.yview_moveto(0))
        else:
            self.bubble("최갱", "안녕하세요! 아래에서 일반 대화, 단일 AI 질문, 공동 질문을 선택해 주세요.")

    def demo(self):
        self.bubble("나 · 예시", "이번 주 마케팅 보고서 정리해줘", outgoing=True)
        self.bubble("최갱", "네! 세 AI에 같은 질문을 보내고, 핵심 제안을 종합하겠습니다. ✨")
        examples = {
            "ChatGPT": "신규 타깃층의 유입 경로를 분석하고 유입 대비 전환율을 비교하세요.",
            "Claude": "보고서는 기존 캠페인 실적과 다음 주 실험 계획으로 구성하세요.",
            "Gemini": "SNS 소재 두 가지를 시험하고 클릭률과 전환율을 함께 비교하세요.",
        }
        self.bubble("최갱 AI 세자매 · 예시 회의",
                    "●  ChatGPT   신규 타깃층 분석\n●  Claude       전략 아이디어 검토\n●  Gemini      SNS 캠페인 제안", bg="#e2ebfb")
        self.bubble("최갱", "회의가 완료되었습니다!")
        self.bubble("최종 결론", "이번 주 보고서는 신규 타깃층 분석과 SNS 캠페인 제안으로 구성하세요. "
                    "현재 실적과 다음 주에 비교할 지표를 함께 정리하면 됩니다.",
                    details=(examples, {}), bg="#e2ebfb")
        self.status.set("예시 대화 · API를 호출하지 않았습니다.")

    def resize_chat(self, event):
        self.canvas.itemconfigure(self.transcript_id, width=event.width)
        for message in self.bubbles:
            message.configure(wraplength=max(215, int(event.width * 0.74) - 50))

    def bubble(self, sender, content, *, outgoing=False, details=None, bg=None):
        self.room_messages.append((sender, content))
        row = tk.Frame(self.transcript, bg=ROOM)
        row.pack(fill="x", pady=3)
        direction = "right" if outgoing else "left"
        icon = self.asset("user") if outgoing else self.avatar()
        tk.Label(row, image=icon, bd=0, bg=ROOM).pack(side=direction, anchor="n", padx=(3, 7))
        column = tk.Frame(row, bg=ROOM)
        column.pack(side=direction)
        self.label(column, sender, ROOM, 11, bold=True).pack(anchor="e" if outgoing else "w")
        shade = "#cde6ff" if outgoing else (bg or "#f0f4fd")
        skin = tk.Canvas(column, bg=ROOM, highlightthickness=0, bd=0)
        skin.pack()
        card = tk.Frame(skin, bg=shade)
        text_options = {"textvariable": content} if isinstance(content, tk.StringVar) else {}
        message = self.label(card, "" if text_options else content, shade, 11, **text_options,
                             justify="left", wraplength=max(215, int(self.canvas.winfo_width() * 0.74) - 50))
        message.pack(anchor="w")
        self.bubbles.append(message)
        if details:
            self.button(card, "상세보기 ›", lambda: self.show_details(*details)).pack(anchor="e", pady=(5, 0))
        skin.create_window(13, 9, window=card, anchor="nw")

        def round_card(event):
            w, h = event.width + 26, event.height + 18
            r = 16
            skin.configure(width=w, height=h)
            skin.delete("outline")
            points = (1, r, 1, 1, r, 1, w-r, 1, w-2, 1, w-2, r,
                      w-2, h-r, w-2, h-2, w-r, h-2, r, h-2, 1, h-2, 1, h-r)
            skin.create_polygon(points, smooth=True, splinesteps=16, fill=shade, outline=LINE, tags="outline")
            skin.tag_lower("outline")

        card.bind("<Configure>", round_card)
        self.label(column, datetime.now().strftime("%H:%M"), ROOM, 8).pack(anchor="e")
        self.after_idle(lambda: self.canvas.yview_moveto(1))
