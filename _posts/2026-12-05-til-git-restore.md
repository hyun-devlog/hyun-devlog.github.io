---
title: "git restore로 변경사항 되돌리기"
date: 2026-12-05 23:30:00 +0900
categories: [TIL]
description: "git checkout 대신 restore와 switch로 역할 나눠 쓰기"
tags: [git]
toc: false
---

`git checkout -- 파일`이 하던 일을 이제는 `git restore`가 나눠서 한다.

```bash
git restore README.md          # 작업 디렉토리 변경 취소
git restore --staged README.md # add 취소 (스테이징만 해제)
```

- `checkout`은 브랜치 전환과 파일 복구를 둘 다 해서 헷갈렸음
- 브랜치 전환은 `git switch`, 파일 복구는 `git restore`로 기억하자
