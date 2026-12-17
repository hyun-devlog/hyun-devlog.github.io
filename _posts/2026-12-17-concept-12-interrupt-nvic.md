---
title: "[개념 노트] 12. Interrupt와 NVIC"
date: 2026-12-17 08:55:00 +0900
categories: [차량 SW, TIL]
description: "CAN frame 수신 시 CPU가 실행 흐름을 전환하는 과정을 Cortex-M4 NVIC와 STM32 HAL callback을 기준으로 정리"
tags: [차량 SW, STM32, Interrupt, NVIC, CAN, HAL]
# toc: false
series: "차량 SW 개념 노트" 
---

## 들어가며 

> **💡 한 줄 요약**
> Interrupt는 장치가 CPU에 이벤트 발생을 알리는 신호이며, NVIC는 각 Interrupt의 Priority를 관리하고 Vector Table에 등록된 Handler로 CPU의 실행 흐름을 전환한다.

## 왜 정리하나

지금까지 STM32는 CAN frame을 **송신하는 기능만** 구현했다. 수신 기능을 구현하려면 frame이 언제 도착할지 알 수 없다는 문제를 해결해야 한다.

이를 위해 프로그램이 주기적으로 수신 여부를 확인하는 Polling 방식이나, 장치가 이벤트 발생 시 CPU에 알리는 Interrupt 방식을 사용할 수 있다.

## Polling vs Interrupt

| 구분 | Polling | Interrupt |
|---|---|---|
| 동작 방식 | Main Loop에서 수신 여부를 반복적으로 확인 | 장치가 이벤트 발생 시 CPU에 알림 |
| 장점 | 구현이 단순함 | 이벤트 발생 시 처리할 수 있으며, CPU가 다른 작업 수행 가능 |
| 단점 | `HAL_Delay(1000)` 등으로 Main Loop가 지연되면 수신 처리가 늦어져 FIFO Overrun 발생 가능 | 공유 변수 관리가 필요하며, Interrupt Handler를 짧게 유지해야 함 |

## CAN frame 수신 과정 (STM32 HAL)

```
    CAN frame → Filter 통과 → FIFO 0
      → bxCAN이 Interrupt 요청
      → NVIC: Priority 확인 및 실행 Context 저장
      → Vector Table의 CAN1_RX0 항목 참조
      → CAN1_RX0_IRQHandler()                         (stm32f4xx_it.c)
      → HAL_CAN_IRQHandler(&hcan1)                     (HAL)
      → HAL_CAN_RxFifo0MsgPendingCallback(&hcan1)      (Weak Callback 재정의)
      → Interrupt 처리 완료 후 기존 작업으로 복귀
```

Vector Table의 CAN1 RX0 항목은 기본적으로 `Default_Handler`를 가리킨다.

CubeMX에서 CAN1 RX0 Interrupt를 활성화하면 해당 항목이 `CAN1_RX0_IRQHandler`를 가리키도록 설정된다.

## NVIC Priority

| 항목 | 내용 |
|---|---|
| Priority 값 | **숫자가 작을수록 우선순위가 높음**. `0`이 가장 높음 |
| Preemption | 높은 Priority의 Interrupt는 낮은 Priority의 Interrupt 실행 중에도 선점 가능 (Nesting) |
| Priority Group | 이 프로젝트는 4 bits Preemption Priority, 0 bits Subpriority 사용 (`0~15`) |
| SysTick (`HAL_Delay`, `HAL_GetTick`의 1 ms Tick) | CubeMX 기본 설정인 `15` 사용 (가장 낮은 우선순위) |
| CAN1 RX0 | `5`로 설정 (SysTick보다 높은 우선순위) |

```
    CAN1 RX0 (Priority 5) > SysTick (Priority 15)

    → CAN Callback 실행 중에는 SysTick이 선점할 수 없음
```

## Q&A

### Q1. Interrupt Callback에서 수신한 frame을 바로 UART로 출력하면 왜 안 될까?

- `HAL_UART_Transmit()`은 Blocking 방식으로 동작하며, 한 줄(약 30바이트)을 출력하는 데 **약 2.6 ms**가 걸린다 (개념 노트 02의 계산).
- UART 출력이 진행되는 동안 동일하거나 낮은 Priority의 Interrupt는 대기해야 한다. 이때 CAN frame이 계속 수신되면 FIFO 3칸이 가득 차 Overrun이 발생할 수 있다.
- 따라서 Callback에서는 **FIFO에서 frame을 꺼내 변수에 복사하고 Flag만 설정**한다. 실제 출력은 Main Loop에서 수행한다.
- Interrupt Handler는 가능한 한 짧게 유지해야 한다.


### Q2. CubeMX에서 NVIC를 활성화하지 않고 Callback 함수만 구현하면 어떻게 될까?

- Callback은 호출되지 않는다. Callback이 실행되려면 `CAN1_RX0_IRQHandler`에서 `HAL_CAN_IRQHandler()`를 거쳐야 하는데, NVIC가 비활성화되어 있으면 CPU가 해당 Handler로 진입하지 못한다.
- 또한 `HAL_CAN_ActivateNotification(…, CAN_IT_RX_FIFO0_MSG_PENDING)`을 호출해 CAN 주변장치에서도 해당 Interrupt를 발생시키도록 설정해야 한다.
- 따라서 **CAN 주변장치의 Interrupt Notification과 NVIC의 Interrupt Enable을 모두 활성화**해야 한다.
- 둘 중 하나라도 빠지면 frame은 FIFO에 쌓이지만 Callback이 실행되지 않아 FIFO Overrun이 발생할 수 있다.
- 대표적인 증상은 "Filter 설정은 정상인데 수신 Callback이 실행되지 않는 상황"이다.

### Q3. Callback 안에서 `HAL_Delay()`를 사용하면 어떻게 될까?

- `HAL_Delay()`는 SysTick Interrupt가 1 ms마다 증가시키는 `uwTick` 값을 기준으로 대기한다.
- STM32 프로젝트에서는 SysTick Priority가 `15`, CAN1 RX0 Priority가 `5`로 설정되어 있다.
- 따라서 CAN Callback 실행 중에는 SysTick이 선점할 수 없어 `uwTick`이 증가하지 않는다. 이 상태에서 `HAL_Delay()`를 호출하면 대기가 끝나지 않아 무한 대기 상태에 빠질 수 있다.
- Timeout을 사용하는 HAL 함수(`HAL_UART_Transmit(..., 20)` 등)도 동일한 이유로 Callback 내부에서 정상적으로 Timeout이 진행되지 않을 수 있다.
- 이 경우 POST 코드는 `AA`까지 정상적으로 출력된 뒤 진행이 멈추므로 원인을 파악하기 어렵다.
- SysTick Priority를 `0`으로 높이면 Interrupt 내부에서도 Tick이 진행되도록 할 수 있다. 하지만 이 프로젝트에서는 CubeMX 기본 설정(`15`)을 유지하고, **Interrupt 내부에서 대기하지 않는 규칙**을 적용한다.


## 한 문장으로 설명하기

Interrupt는 장치가 CPU에 이벤트 발생을 알리는 방식이며, NVIC는 Priority에 따라 Vector Table에 등록된 Handler로 CPU의 실행 흐름을 전환한다. STM32 HAL에서는 `IRQHandler → HAL_CAN_IRQHandler → Callback` 순서로 수신 처리가 이루어지므로 Callback은 짧게 유지하고, 무거운 작업과 대기 처리는 Main Loop에서 수행한다.

## 용어 정리

- **Interrupt (IRQ)**: 장치가 CPU에 이벤트 발생을 알리는 신호. IRQ는 Interrupt ReQuest(Interrupt 요청)의 줄임말.
- **NVIC**: Cortex-M의 Interrupt Controller. Interrupt Priority와 Enable/Disable을 관리.
- **ISR / IRQHandler**: Interrupt가 오면 CPU가 vector table을 보고 바로 실행하는 함수. ISR은 일반적인 이름이고, STM32에서는 `CAN1_RX0_IRQHandler`처럼 `<장치>_IRQHandler` 이름으로 `startup_stm32f407xx.s`의 vector table에 등록된다. CubeMX가 `stm32f4xx_it.c`에 만들어 주고, 안에서 `HAL_CAN_IRQHandler()`를 불러 HAL이 원인(FIFO 0 수신 등)을 확인한 뒤 callback을 부른다. 직접 정의하지 않으면 `Default_Handler`(무한 루프)로 간다.
- **Callback**: HAL이 특정 이벤트 발생 시 호출하는 사용자 정의 함수. Weak 함수 정의를 재정의하여 구현.
- **Priority**: Interrupt의 우선순위. 숫자가 작을수록 우선순위가 높음.
- **Preemption**: 높은 Priority의 Interrupt가 낮은 Priority의 실행을 중단시키고 먼저 처리되는 것.
- **Nesting**: Interrupt 처리 중 다른 Interrupt가 중첩되어 실행되는 것.
- **Polling**: 프로그램이 장치의 상태를 반복적으로 확인하는 방식.
- **FIFO Overrun**: FIFO가 가득 찬 상태에서 새로운 데이터가 수신되어 발생하는 넘침 현상.

## 참고 자료

- [Arm 개발자 문서: Cortex-M4 NVIC, Exception Priority](https://developer.arm.com/documentation/dui0553/latest/)
- [UM1725: STM32F4 HAL — CAN Interrupt Mode, Callback, `TICK_INT_PRIORITY`](https://www.st.com/resource/en/user_manual/um1725-description-of-stm32f4-hal-and-lowlayer-drivers-stmicroelectronics.pdf)
- [AUTOSAR: Specification of CAN Interface (`CanIf_RxIndication`)](https://www.autosar.org/fileadmin/standards/R22-11/CP/AUTOSAR_SWS_CANInterface.pdf)