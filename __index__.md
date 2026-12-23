---
type: meta
---

## 규칙

- `gapmiss/cm-code-editor`의 코드, 글, 그림을 들여오지 않음: 커뮤니티 디렉터리는 원작자의 승인 없는 포크를 받지 않음. 이름·id·`description`에 「Obsidian」을 쓰지 않음 (받지 않음).
- 고친 뒤 Obsidian 안에서도 확인 (README의 「Development」), 바꾼 동작의 확인을 더함: `e2e/desktop.mjs`(데스크톱 앱과 그 모바일 흉내), `e2e/android.mjs`(모바일의 모양이나 툴바를 바꾸면 폰과 태블릿 둘 다), `e2e/code.mjs`(심볼 이동과 터미널. 터미널을 바꾸면 Windows에서도), `e2e/stress.mjs`(극한 경우와 시간. 성능을 바꾸면 전후 비교).
- 사용자의 파일을 망치지 않음: 텍스트가 아닌 파일에는 쓰지 않고, 고치지 않은 파일은 온 바이트 그대로, 고친 파일은 줄바꿈과 BOM을 되살려 돌려줌.
- 사용자의 설정을 깨지 않음: 명령(`COMMANDS`)의 id는 바꾸거나 다시 쓰지 않고, 모르는 id는 지우지 않고 쓰지만 않음. 설정은 그 자리에서 고치지 않고 `changeSettings`로 새 객체를.
- Obsidian 내부 API(공개 typings에 없는 것)는 `internals.ts`에만, 쓰는 곳마다 없을 때의 길을 둠. Obsidian 업데이트 뒤 다시 확인.
- 가볍고 언어에 매이지 않게: 심볼은 글자만으로 (언어 서버·색인 없음), 네이티브 binary 없음, 언어·테마·터미널은 처음 쓸 때 불러옴. Node.js 모듈은 `Platform.isDesktop` 안에서만.
- 테스트가 닿는 파일은 Obsidian API 없이, 서로는 `.ts`까지 적어 import (Node.js가 그대로 돌림).
- 문서에 em dash를 쓰지 않음.

## 목록

- `src/`: 플러그인 코드와 그 테스트(`*.test.ts`).
    - 플러그인과 편집기: `main.ts` 플러그인, `view.ts` 편집기 view, `extensions.ts` CodeMirror 확장과 compartment, `languages.ts` 확장자·파일 이름별 언어, `themes.ts` 테마, `lazy.ts` 처음 쓸 때 만들기, `indent.ts` Tab과 Shift+Tab, `search-panel.ts` 찾기·바꾸기.
    - 명령과 키: `commands.ts` 편집기의 명령과 그 기본 키(툴바도 여기서 고름), `shortcuts.ts` 단축키(키의 표기, 설정, 바인딩), `shortcuts-settings.ts` 단축키를 고치는 설정 페이지.
    - 코드: `symbols.ts` 글자만으로 찾는 심볼과 정의, `ide.ts` 심볼에서 심볼로 가는 명령과 플러그인에 맡기는 것, `navigator.ts` 다른 파일의 정의·사용처·구조, `places.ts` 뒤로·앞으로, `main-leaf.ts` 터미널이 아닌 지금 탭.
    - 터미널 `terminal/`: `shell.ts` 셸과 pty, `conpty.ts` Windows의 pty, `session.ts` xterm.js 화면, `view.ts` 탭, `terminals.ts` 열고 숨기기.
    - 파일: `text.ts` 바이트와 텍스트(텍스트 판별, BOM, 줄바꿈, 바뀐 구간), `file-types.ts` 확장자 등록과 어느 view가 여는지, `others.ts` 다른 데서 열지 않는 파일 받기, `file-dialogs.ts` 파일 만들기와 확장자째 이름 바꾸기.
    - 휴대폰·태블릿: `toolbar.ts` 키보드 위 툴바, `toolbar-keys.ts` 툴바에 둘 수 있는 키와 저장하는 꼴, `toolbar-settings.ts` 키를 고르는 설정 페이지, `keyboard.ts` 화면 키보드가 올라왔는지.
    - 설정: `settings.ts` 설정과 기본값, 읽기, `settings-tab.ts` 설정 탭.
    - `internals.ts` Obsidian 내부 API.
- `e2e/`: Obsidian 데스크톱 앱과 그 모바일 흉내, Android 앱 안의 시험 (`obsidian.mjs` 함께 쓰는 것, `desktop.mjs` 동작, `code.mjs` 심볼 이동과 터미널, `stress.mjs` 극한 경우와 시간, `android.mjs` Android 앱).
- `assets/`: README의 그림.
- `README.md`, `USER-GUIDE.md`, `LICENSE`.
- `manifest.json`, `versions.json`: Obsidian 플러그인의 정보와 버전별 최소 Obsidian 버전.
- `styles.css`: 플러그인의 모양 (구문 색, 툴바, 찾기 패널, 대화상자, 터미널(끝에 xterm.css 그대로), 텍스트가 아닌 파일의 안내).
- `package.json`, `package-lock.json`, `tsconfig.json`, `esbuild.config.mjs`, `eslint.config.mjs`: 빌드·검사 설정.
