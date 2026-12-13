# My Study Log

GitHub Pages + Jekyll로 만든 공부 기록 블로그입니다. 별도 빌드 설정 없이 GitHub Pages 기본 Jekyll로 동작합니다.

## 배포 방법

1. GitHub에 `내아이디.github.io` 저장소를 만들거나 기존 저장소를 엽니다.
2. 이 폴더의 파일을 **전부 저장소 루트**에 넣고 push 합니다.
   ```bash
   git add .
   git commit -m "공부 블로그 초기 세팅"
   git push origin main
   ```
3. 저장소 **Settings → Pages → Build and deployment**에서
   - Source: `Deploy from a branch`
   - Branch: `main` / `/ (root)`
4. 1~2분 뒤 `https://내아이디.github.io` 접속

## 처음에 바꿀 것

| 파일 | 내용 |
|---|---|
| `_config.yml` | `title`, `author`, `email`, `github_username`, `url` |
| `_data/profile.yml` | 홈 소개 영역: 이름, 직무, 한 줄 소개, 링크 버튼, 기술 스택 |
| `_data/projects.yml` | 프로젝트 카드 (`featured: true`면 홈에도 표시, `image`로 썸네일 지정) |
| `about.md` | 자기소개 페이지 |
| `_posts/` | 예시 글은 구조만 참고하고 지우기 |

프로필 사진은 비워두면 GitHub 프로필 사진을 자동으로 씁니다.

## GitHub 3D 잔디 연동

`.github/workflows/github-3d-contrib.yml`이 매일 자정(KST)에 내 GitHub 잔디를 3D SVG로 만들어 `profile-3d-contrib/` 폴더에 커밋하고, 홈 화면에 표시합니다. 라이트 모드는 초록, 다크 모드는 야경 스타일입니다.

1. 파일을 push 한 뒤 저장소 **Settings → Actions → General → Workflow permissions**를 `Read and write permissions`로 바꿉니다.
2. **Actions** 탭 → `GitHub 3D Contributions` → **Run workflow**로 처음 한 번 직접 실행합니다.
3. 몇 분 뒤 홈에 3D 잔디가 나타납니다. (생성 전에는 해당 영역이 자동으로 숨겨져요)

> 비공개 저장소 기여도까지 포함하려면 개인 액세스 토큰(PAT)을 저장소 Secret으로 등록하고 워크플로의 `GITHUB_TOKEN` 값을 그 Secret으로 바꾸세요.
> 다른 스타일을 쓰고 싶으면 `_includes/activity.html`의 SVG 파일 이름(`profile-green-animate.svg`, `profile-night-green.svg`)을 `profile-season-animate.svg`, `profile-night-rainbow.svg` 등으로 바꾸면 됩니다.

## 공부 기록 잔디 (TIL + 정리글)

홈과 TIL 페이지에 **내가 쓴 글로 채워지는 잔디**가 있습니다. GitHub 잔디(초록)와 구분되게 블로그 색(파랑)으로 표시돼요.

- `_posts/`에 글을 쓰면 **자동으로 반영**됩니다. (따로 설정할 것 없음)
- 하루에 쓴 글 수만큼 진해져요. (1개 → 4개 이상)
- 칸을 누르면 그날 쓴 TIL·정리글 목록이 아래에 나와요.
- 색은 `assets/css/style.css`의 `.cal-blue` 값(`--gh-0` ~ `--gh-4`)에서 바꿀 수 있어요.
- **월별 / 1년** 보기를 탭으로 바꿀 수 있어요. 시작한 지 6개월이 안 됐으면 월별 달력이 기본이에요.
- 1년 보기에서 블로그 시작 전 날짜는 흐린 점선 칸으로 표시돼요.
- 시작일과 기본 보기를 직접 정하고 싶으면 `_config.yml`에 추가하세요. (선택)
  ```yaml
  study_calendar:
    start: "2026-12-05"   # 기록 시작일 (비우면 첫 글 날짜)
    view: auto            # auto | month | year
  ```

## 글 쓰는 법

`_posts/` 폴더에 `YYYY-MM-DD-영문-제목.md` 파일을 만듭니다. 템플릿은 `_templates/`에 있습니다.

| 종류 | 머리말 설정 |
|---|---|
| TIL | `categories: [TIL]` |
| 정리글 | `categories: [대분류, 소분류]` (예: `[CS, 운영체제]`) |
| 시리즈 | `series: "운영체제 정리"` 추가 → Series 페이지와 글 상단에 자동으로 묶임 |
| 수식 | `math: true` 추가 → `$E=mc^2$` 사용 가능 |
| 목차 끄기 | `toc: false` |

파일 이름은 영문으로 짓는 게 좋습니다(주소가 됨). 제목(`title`)은 한글이어도 됩니다.

> ⚠️ `date`가 현재 시각보다 미래면 글이 게시되지 않습니다. 시간대(`+0900`)를 꼭 붙여 주세요.

## 기능

- 홈(포트폴리오형): 프로필 소개, 통계, 기술 스택, GitHub 3D 잔디, 대표 프로젝트, 최근 글, 최근 TIL
- Projects: 카드형 프로젝트 목록
- TIL: 월별 목록 + 최근 1년 잔디
- Categories(2단계) / Tags / Series / Archive(연도별)
- 검색 (제목·태그·본문), 다크모드, 자동 목차, 코드 복사 버튼
- RSS(`/feed.xml`), 사이트맵, SEO 메타태그
- 댓글: giscus (선택, `_config.yml`의 `giscus` 설정)

## 로컬에서 미리보기 (선택)

```bash
bundle install
bundle exec jekyll serve
# http://localhost:4000
```
