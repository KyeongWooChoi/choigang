# 최갱

Windows에서 실행하는 개인용 AI 대화방입니다. 하단 입력창에서 세 가지 모드로 전환할 수 있습니다.

| 모드 | 동작 |
| --- | --- |
| 일반 대화 | 선택한 모델이 최갱으로 답하며, 이 앱을 실행한 뒤 성공한 최근 일반 대화 6번의 질문과 답변을 이어받습니다. |
| 단일 AI 질문 | 선택한 ChatGPT, Gemini, Claude 중 한 곳에 질문을 보내고 해당 AI의 답변을 바로 표시합니다. |
| 공동 질문 | 오른쪽에서 체크한 API 서비스에 같은 질문을 동시에 보냅니다. 진행 상태와 최종 결론이 대화방에 표시되고, 상세보기에서 개별 답변과 오류를 확인할 수 있습니다. |

대화 모드를 선택하고 **보내기**를 누르거나 `Ctrl+Enter`를 입력하세요. 방의 메시지는 앱을 닫을 때까지 유지됩니다.

## 실행

Python 3.10 이상이 필요합니다. Windows용 Python에 포함된 Tkinter를 사용하므로 별도 패키지 설치는 필요 없습니다. 압축을 새 폴더에 풀고 **Start-Choigaeng.cmd**를 더블클릭하거나 `app.py`가 있는 폴더에서 PowerShell을 열어 실행하세요. 기존 버전의 API 키 설정을 옮기려면 기존 폴더의 `.env`만 새 폴더에 복사하세요.

```powershell
python app.py
```

API 키가 없으면 첫 실행에서 공동 질문 예시를 표시합니다. 메뉴의 **도움말 → 예시 대화 보기**에서 다시 열 수 있습니다. 상단 프레임, 캐릭터 카드, 하단 아이콘은 제공된 UI 시안에서 가져왔으며, 예시의 질문과 답변은 미리 작성한 내용입니다.

## API 연결

1. 원하는 서비스의 개발자 콘솔에서 API 키를 발급합니다. [OpenAI](https://platform.openai.com/api-keys) · [Google AI Studio](https://aistudio.google.com/apikey) · [Claude Console](https://platform.claude.com/settings/keys)
2. PowerShell에서 아래 명령으로 설정 파일을 만들고 편집합니다. 기존 설정이 있으면 `notepad .env`만 실행하세요.

   ```powershell
   Copy-Item .env.example .env
   notepad .env
   ```

3. `.env`에 해당하는 키를 넣고 저장한 뒤 앱을 다시 실행하세요. 키가 없는 서비스는 자동 참여 목록에서 비활성화됩니다. 같은 이름의 환경 변수를 설정했다면 그 값이 우선합니다.
4. 원하는 모드와 모델을 선택하고 질문을 보내세요. 공동 질문은 오른쪽에서 참여 AI를 체크하고 **정리 모델**을 선택하세요.

서비스에 따라 API 결제와 사용 한도 설정이 필요할 수 있습니다. 세 서비스를 선택하면 질문 호출 3회와 최종 정리 호출 1회가 발생할 수 있습니다. `.env`는 키가 들어 있는 로컬 파일이므로 공유하거나 저장소에 올리지 마세요.

## 뮤즈와 피클

입력창에 질문을 작성하고 **뮤즈 · 피클 답변 추가**를 여세요. **질문 복사**로 각 서비스에 같은 질문을 보낸 뒤, 받은 답변을 붙여 넣어 **공동 질문에 추가**를 누르세요. 대화방에서 **보내기**를 누르면 해당 질문의 최종 정리에 포함됩니다. 두 서비스의 외부 호출용 공개 대화 API 문서를 확인하지 못해 이 단계는 수동입니다. [Meta Muse](https://about.fb.com/ko/news/2026/12/meta-muse-launch-in-korea/amp/) · [Pickle](https://www.pickle.com/)

붙여 넣은 답변만 정리하려면 자동 참여 서비스의 체크를 모두 해제하고 정리 모델을 선택하세요. 정리 모델을 호출할 API 키 하나가 필요합니다.

## 답변을 정리하는 방식

정리 모델은 공통된 주장, 근거가 강한 의견, 결론에 영향을 주는 이견을 식별합니다. 여러 AI가 같은 말을 해도 함께 틀릴 수 있습니다. 현재 버전은 웹 검색이나 출처 검증을 별도로 실행하지 않습니다. 질문은 선택한 서비스에, 질문과 수집한 답변은 정리 모델의 서비스에 전달됩니다. 앱은 질문과 답변을 파일에 저장하지 않습니다.

일부 서비스에서 오류가 발생하면 성공한 답변으로 계속 진행합니다. 응답이 하나면 교차 비교에 필요한 자료가 부족하다고 정리 모델에 알립니다. 정리 호출에 실패한 경우에도 수집한 답변은 해당 공동 질문의 **개별 답변 · 상세보기**에서 열 수 있습니다.

공식 API 문서 및 모델 목록 · [OpenAI Responses](https://developers.openai.com/api/docs/guides/migrate-to-responses) · [OpenAI 모델](https://developers.openai.com/api/docs/models) · [Gemini generateContent](https://ai.google.dev/api/generate-content) · [Gemini 가격 및 모델](https://ai.google.dev/gemini-api/docs/pricing) · [Claude Messages](https://platform.claude.com/docs/en/api/messages/create)
