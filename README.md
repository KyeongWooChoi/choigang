# 최갱

파란색 메신저 화면에서 일반 대화, 단일 AI 질문, 공동 질문을 한 곳에서 사용합니다. 기존 Windows 앱은 `desktop/`, GitHub Pages에서 서비스할 웹 화면은 `docs/`에 있습니다.

## GitHub Pages

이 폴더를 GitHub 저장소에 푸시합니다. 저장소의 **Settings → Pages → Deploy from a branch**에서 **main /docs**를 선택하면 웹 화면이 게시됩니다. 웹 화면은 서버 연결 전에는 예시 모드로 실행됩니다.

## 실제 AI 연결

공식 API 호출은 함께 제공하는 파이썬 서버에서 처리합니다. `desktop/.env.example`을 `desktop/.env`로 복사해 쓸 서비스의 API 키를 작성하거나 서버 환경 변수로 등록하세요. 실제 키 파일과 서버 접속 토큰은 GitHub에 올리지 마세요.

로컬에서 테스트하려면 Python 3.10 이상에서 다음을 실행하세요.

```powershell
$env:CHOIGAENG_TOKEN = python -c "import secrets; print(secrets.token_urlsafe(32))"
Write-Host $env:CHOIGAENG_TOKEN
python server.py
```

[로컬 최갱](http://127.0.0.1:8765)을 연 다음 **연결 설정**에 서버 주소와 위에서 생성한 접속 토큰을 입력합니다. **이 브라우저에서 연결 기억하기**를 선택하면 같은 브라우저에서 다시 열 때 연결을 복원합니다. 서버 접속 토큰과 주소만 해당 사이트의 브라우저 저장소에 보관합니다. 공유 기기에서는 체크를 해제하거나 사용 후 **연결 해제**를 누르세요.

GitHub Pages에서 실제 AI 요청을 보내려면 별도 HTTPS 서버에 `server.py`를 배포하고 `CHOIGAENG_ORIGIN`을 Pages 사이트의 출처로 설정하세요. 예를 들어 Pages 주소가 `https://account.github.io/choigaeng/`라면 허용 값은 `https://account.github.io`입니다. 호스팅 환경에서 요구하면 `CHOIGAENG_HOST=0.0.0.0`과 제공된 `PORT`를 설정합니다. API 호출과 비용은 서버에 등록한 계정에 귀속됩니다. 뮤즈와 피클은 수동으로 답변을 추가합니다.

## GitHub 계정으로 사용하기

공개 Pages 화면의 **GitHub로 로그인**은 실제 대화가 실행되는 Render 주소로 연결됩니다. Render 주소에서 사용하면 모바일 브라우저에서도 제3자 쿠키 없이 로그인 세션이 유지됩니다. 로그인은 지정된 GitHub 계정에만 열려 있으며, 세션은 브라우저별로 최대 30일 유지됩니다.

GitHub OAuth App의 콜백 주소를 `https://choigang.onrender.com/auth/github/callback`으로 등록하고 Render의 환경 변수에 `GITHUB_CLIENT_ID`와 `GITHUB_CLIENT_SECRET`을 추가합니다. 계정을 바꾸려면 `CHOIGAENG_GITHUB_USER_ID`에 사용할 GitHub 계정의 숫자 ID를 지정하세요. Render 이외의 서버에서는 서버의 HTTPS 출처를 `CHOIGAENG_PUBLIC_ORIGIN`으로 설정할 수 있습니다.
