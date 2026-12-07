---
title: "[AUTOSAR] 프로세스와 스레드의 차이"
date: 2026-12-07 20:45:00 +0900
categories: [차량 SW]
description: "메모리 구조 관점에서 본 프로세스와 스레드, 그리고 스레드가 Stack만 따로 갖는 이유"
tags: [차량 SW, AUTOSAR]
series: "AUTOSAR 공부 기록"
---

## 배경 / 왜 공부했나

면접 단골 질문인데, 막상 "메모리 구조 관점에서" 설명하려니 막혀서 다시 정리했다.

## 핵심 개념

| 구분 | 프로세스 | 스레드 |
|---|---|---|
| 정의 | 실행 중인 프로그램 | 프로세스 내 실행 흐름 |
| 메모리 | Code, Data, Heap, Stack 독립 | **Stack만 독립**, 나머지 공유 |
| 생성/전환 비용 | 큼 | 작음 |
| 통신 | IPC 필요 | 공유 메모리로 바로 가능 |

> **💡 한 줄 요약**
> 스레드는 같은 집(프로세스)에 사는 룸메이트, 프로세스는 각자 다른 집이다.

## 예제 / 실습

```java
public class Main {
    public static void main(String[] args) {
        Runnable task = () ->
            System.out.println(Thread.currentThread().getName() + " 실행");

        new Thread(task, "worker-1").start();
        new Thread(task, "worker-2").start();
    }
}
```

## 헷갈렸던 점

- 스레드가 Stack을 따로 갖는 이유: 각자 **함수 호출 흐름**이 다르기 때문
- 멀티 스레드가 항상 빠른 건 아니다. 공유 자원 동기화 비용이 생김
{: .warning }

## 정리 (3줄 요약)

1. 프로세스는 독립된 메모리 공간을 가진다.
2. 스레드는 Stack만 따로 갖고 Heap·Data·Code를 공유한다.
3. 공유하기 때문에 빠르지만, 동기화 문제가 생긴다.

## 참고 자료

- Operating System Concepts (공룡책) 4장
