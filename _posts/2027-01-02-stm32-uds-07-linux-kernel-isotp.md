---
title: "[진단 프로젝트] 7. 리눅스 커널 ISO-TP와 직접 구현한 ISO-TP 비교"
date: 2027-01-02 19:11:14 +0900
categories: [차량 SW, 프로젝트]
description: "리눅스 커널 can-isotp의 상태 전이 및 타이머 처리 방식을 직접 구현한 ISO-TP와 비교하고, 기록되지 않던 오류를 계수하도록 개선한 기록"
tags: [차량 SW, CAN, ISO-TP, Linux, SocketCAN, 커널]
series: "STM32 UDS 진단 프로젝트"
---

## 궁금했던 것

2편에서는 직접 구현한 ISO-TP를 리눅스 커널의 ISO-TP 구현과 연동하여 검증하였다. 당시에는 외부에서 관찰할 수 있는 동작만 비교하였으며, 커널 내부의 오류 처리 방식은 추정에 그쳤다. 이번에는 커널 소스 코드를 직접 분석하여 두 구현의 차이를 정리하였다.

이번에 확인한 질문은 다음과 같다.

1. FC 송신에 실패하면 커널은 재시도를 수행하는가?
2. CF 수신 대기 시간이 초과되면 사용자 프로그램에 어떤 오류가 전달되는가?
3. 다음 CF의 전송을 시작하는 조건은 무엇인가?

## 실험 환경

| 구분 | 구성 |
|---|---|
| 비교 대상 | 리눅스 커널 `net/can/isotp.c` (버전: `uname -r` 결과) |
| 직접 구현 | `firmware/Core/Src/app/isotp.c` |
| 시험 환경 | macOS 호스트 단위 테스트 |

## 가설

| 질문 | 실험 전 예상 |
|---|---|
| FC 송신에 실패하면 커널은 재시도를 수행하는가? | FC 재전송 |
| CF 수신 대기 시간이 초과되면 사용자 프로그램에 어떤 오류가 전달되는가? | 타임아웃 오류 |
| 다음 CF의 전송을 시작하는 조건은 무엇인가? | 이전 CF의 송신 완료를 확인한 뒤 다음 CF 전송 |

## 매뉴얼에서 확인한 것

### 1. FC 송신에 실패하면 커널은 재시도를 수행하는가?

재시도하지 않는다. FC 송신에 실패하면 오류 로그를 기록하고, 1초의 수신 타이머를 시작한 뒤 후속 프레임의 수신을 기다린다.

직접 구현한 `firmware/Core/Src/app/isotp.c`의 FC 송신 로직과 비교한다. (개발 단계의 `look_isotp` 실험 결과 기록 예정)

- 근거: `raspberrypi/linux`, `rpi-6.12.y` 브랜치, `net/can/isotp.c`, `isotp_send_fc()`, 331~346행

### 2. CF 수신 대기 시간이 초과되면 사용자 프로그램에 어떤 오류가 전달되는가?

사용자 프로그램에 `ETIMEDOUT` 오류가 전달된다. Python 소켓에서는 `recv()` 호출 시 `OSError` 계열의 예외로 나타난다.

직접 구현한 ISO-TP 모듈에서는 `err_timeout_cr` 카운터가 증가한다 (`firmware/Core/Src/app/isotp.c`).

- 근거: `raspberrypi/linux`, `rpi-6.12.y` 브랜치, `net/can/isotp.c`, `isotp_rx_timer_handler()`, 264~283행

### 3. 다음 CF의 전송을 시작하는 조건은 무엇인가?

이전에 송신한 CF의 에코(Echo)를 수신하면 다음 CF의 전송을 진행한다. `STmin`이 0이면 즉시 전송하고, 0이 아니면 타이머를 통해 `STmin`만큼 대기한 뒤 전송한다.

직접 구현한 ISO-TP 모듈에서는 에코 수신을 기다리지 않고, 송신 메일박스의 가용 여부와 `STmin` 충족 여부를 기준으로 다음 CF의 전송 시점을 결정한다 (`firmware/Core/Src/app/isotp.c`).

- 근거: `raspberrypi/linux`, `rpi-6.12.y` 브랜치, `net/can/isotp.c`, `isotp_rcv_echo()`, 968행부터

## 양산 구조와 다른 점

- 확장 주소 지정(Extended Addressing), CAN FD 및 32비트 메시지 길이 표현을 지원하지 않는다.
- 수신 메시지를 하나만 보관하며, 별도의 메시지 큐를 사용하지 않는다.


## 실습 저장소

- [stm32-uds-diagnostics](https://github.com/hyun-devlog/stm32-uds-diagnostics)
  - 매뉴얼 노트: `docs/manual/kernel-isotp.md`
  - 작업 이슈: [#28](https://github.com/hyun-devlog/stm32-uds-diagnostics/issues/28)

## 참고자료

- [리눅스 커널 ISO 15765-2 문서](https://docs.kernel.org/networking/iso15765-2.html)

## 용어 정리

| 용어 | 뜻 |
|---|---|
| FC (Flow Control) | 수신 측에서 송신 측으로 전송 조건을 전달하는 흐름 제어 프레임 |
| 에코 (Echo) | 송신한 CAN 프레임의 전송 완료를 확인하는 데 사용되는 SocketCAN의 로컬 프레임 복사본 |
| hrtimer | 리눅스 커널에서 정밀한 시간 제어를 위해 사용하는 고해상도 타이머(High-Resolution Timer) |