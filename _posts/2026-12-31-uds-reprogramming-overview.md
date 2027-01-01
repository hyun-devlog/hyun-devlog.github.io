---
title: "[리프로그래밍] MCU에 SW가 다운로드되는 원리 (메모리 주소, Erase & Program, Flash API)"
date: 2026-12-31 07:50:00 +0900
categories: [차량 SW, TIL]
description: "진단통신으로 SW를 업데이트하기 전에 알아야 할 배경: 빌드와 HEX 파일, Flash와 RAM, 디버거 다운로드, 메모리 주소, Flash Erase 후 Program, Flash 제어 API와 부트로더"
tags: [차량 SW, MCU, 리프로그래밍, 부트로더]
series: "차량 SW 업데이트 공부 기록"
---

> 진단통신으로 SW를 업데이트하는 과정을 이해하려면, 먼저 **MCU에 SW가 어떻게 기록되는지** 알아야 한다.

## 1. SW가 MCU에서 실행되기까지

### 제어기(ECU)와 MCU

- 자동차 부품 대부분은 **SW를 통해 제어**된다.
- SW를 실행하는 컴퓨터 역할의 하드웨어 = **제어기(ECU)**
- 제어기 내부에 장착된 칩 = **MCU** (내부에 CPU, 메모리 등이 포함됨)

### 빌드: C 코드 → 기계어

**SW** = 컴퓨터의 동작을 지시하는 **명령어의 집합**

```c
    int a = 3;      // a에 3을 저장
    int b = 4;      // b에 4를 저장
    int c = a + b;  // a와 b를 더한 결과를 c에 저장
```

- CPU는 C 코드를 직접 실행하지 못하며, **0과 1로 구성된 기계어**를 실행한다.
- 따라서 **컴파일러**를 사용해 C 코드를 기계어로 변환한다. → **빌드**
- 빌드 결과는 **HEX 파일**에 기록된다.

    HEX 파일 (16진수 표기, 2자리 = 1바이트)
    20 08 00 03  20 09 00 04  00 00 50 20  01 09 50 20    → 16바이트

> - 동일한 C 코드라도 **대상 MCU에 따라 빌드 결과가 달라진다.** (MCU마다 실행하는 기계어가 다름)
> - C 코드 한 줄이 여러 개의 기계어 명령어로 변환될 수 있다.

### HEX 파일은 어디에 기록할까? → Flash

빌드한 HEX 파일은 **개발자 PC**에 저장된다. 이를 **MCU의 메모리**로 전송해야 실행할 수 있다.

| 메모리 | 전원을 끄면 | SW 저장 적합성 |
|---|---|---|
| **Flash** | **데이터 유지** (전원을 껐다 켜도 저장된 데이터가 유지됨) | **적합** |
| RAM | 데이터 삭제 | 부적합 (전원을 끄면 SW가 사라짐) |

| 읽고 쓰는 방법 | RAM | Flash |
|---|---|---|
| CPU 접근 | 기계어 명령어로 직접 읽고 쓰기 | **Flash Controller**를 제어해야 함 |

### 디버거를 통한 다운로드

```text
    [개발자 PC] ──USB── [디버거] ──JTAG / SWD── [MCU 디버그 핀] → Flash Controller → Flash에 기록
    (HEX 파일)
```

1. 개발자가 C 코드를 작성하고 **빌드**하여 HEX 파일을 생성한다.
2. HEX 파일을 **USB**를 통해 **디버거**로 전달한다.
3. 디버거가 **JTAG** 또는 **SWD(Serial Wire Debug)** 를 통해 MCU의 **Flash Controller**를 제어한다.
4. HEX 파일의 기계어를 **Flash에 기록**한다.
5. MCU 전원을 켜면 CPU가 Flash에 저장된 명령어를 가져와 **실행**한다.

> SW를 수정하거나 기능을 추가하면 **다시 빌드**하여 새로운 HEX 파일을 생성하고, 이를 다시 다운로드하는 과정을 반복한다.

## 2. 메모리 주소

### Flash는 바이트마다 주소를 가진다

```text
주소:  0   1   2   3   4   5   6   7   8   9
    [  ][  ][  ][  ][  ][  ][  ][  ][  ][  ]      ← 10바이트 Flash
```

- CPU가 Flash Controller에 명령을 전달할 때는 **"6번지에 1을 기록하라"** 와 같이 정확한 위치(주소)를 지정해야 한다.
- 메모리는 각 바이트를 구분하기 위해 **바이트 단위의 고유 주소**를 가진다.
- 하나의 MCU 메모리 주소 공간에서 동일한 주소는 서로 다른 위치를 가리키지 않는다.
- 메모리 주소는 **MCU 제조사가 정의**하며, 데이터시트와 사용자 매뉴얼의 Memory Map을 통해 확인할 수 있다.

| MCU (예) | Flash 시작 주소 |
|---|---|
| Infineon AURIX | Program Flash 0: **0x8000 0000**부터 3 MB (PF0, PF1, PF2 등 여러 영역으로 구성) |
| ST STM32 | **0x0800 0000**부터 |

### HEX 파일에는 메모리 주소도 포함된다

디버거는 HEX 파일의 데이터를 임의의 위치에 기록하지 않는다. HEX 파일에는 **각 기계어를 기록할 메모리 주소**가 함께 포함되어 있다.

```text
    HEX 파일 내용 (예 1)              Flash
    0번지부터 4바이트: AA BB CC DD   → 0 ~ 3번지
    4번지부터 4바이트: 11 22 33 44   → 4 ~ 7번지

    HEX 파일 내용 (예 2)
    2번지부터 4바이트                → 2 ~ 5번지
    6번지부터 4바이트                → 6 ~ 9번지
```

## 3. Flash의 특징: Erase 후 Program

### 기존 데이터를 덮어쓸 수 없다

> **Flash에 데이터를 기록하려면 먼저 해당 영역을 지워야(Erase) 한다.**

```text
    ① Erase  : 기록할 영역의 기존 데이터를 삭제
    ② Program: 삭제된 영역에 새로운 데이터 기록
```

- 기존 데이터가 남아 있는 영역에 Erase 없이 데이터를 기록하려고 하면 **실패(에러)** 할 수 있다.
- 디버거를 통한 다운로드 과정에서도 기본적으로 **Erase → Program** 순서로 동작한다.

> 참고: Flash는 일반적으로 **섹터(블록) 단위**로 삭제하며, 삭제된 상태의 값은 대개 **0xFF**이다.

### "Program" = Flash에 데이터 기록

| 용어 | 일반적인 의미 | Flash 문맥에서의 의미 |
|---|---|---|
| Program | 소프트웨어 | **Flash에 데이터를 기록하는 작업** (= Write) |

- MCU 매뉴얼의 관련 항목
  - TI 매뉴얼: **"Flash Erase and Program"** 챕터 → Erase 후 Program 수행
  - ST 매뉴얼: Flash Controller를 통해 Flash를 **Erase하고 Program**하는 과정 설명

> 자동차 업계에서는 MCU에 새로운 SW를 기록하는 작업을 **리프로그래밍(Reprogramming)**, 줄여서 **리프로**라고 부른다.

## 4. Flash API: CPU가 Flash를 직접 제어하기

- 디버거뿐만 아니라 **CPU도** Flash Controller를 통해 Flash를 삭제하고 데이터를 기록할 수 있다.
- 이를 위해 MCU 제조사는 **Flash 제어 API**를 제공하는 경우가 많다. (표준 API는 아님)

**예: STM32 HAL**

```c
    HAL_FLASH_Unlock();                                         /* Flash 쓰기 잠금 해제 */

    /* 쓰기 (Program) */
    HAL_FLASH_Program(FLASH_TYPEPROGRAM_WORD,   /* 쓸 크기 */
                      0x08010000,               /* 쓸 주소 (Target Address) */
                      0x00000001);              /* 쓸 데이터 */

    /* 지우기 (Erase) */
    FLASH_EraseInitTypeDef erase = {0};
    uint32_t error;
    erase.TypeErase = FLASH_TYPEERASE_MASSERASE;                /* Flash 전체 지우기 */
    HAL_FLASHEx_Erase(&erase, &error);

    HAL_FLASH_Lock();                                           /* 다시 잠금 */
```

> - 위 예시는 Flash 전체를 삭제하는 방식이지만, API를 사용하면 **특정 영역만 선택적으로 삭제**할 수도 있다.
> - 실제 메모리 주소, 기록 단위 및 API 함수는 MCU와 제품 계열에 따라 다르므로 **해당 매뉴얼을 확인해야 한다.**

### 왜 중요할까? → 부트로더

```text
    진단기 ── 진단통신으로 새 SW 전송 ──→ [ECU]
                                          부트로더 SW가
                                          ① Flash API로 기존 제어 SW 영역 Erase
                                          ② 수신한 새 SW를 Flash API로 Program
```

> 진단통신을 통한 SW 업데이트의 핵심인 **부트로더**는 Flash API를 사용하여 기존 SW 영역을 삭제하고, 새로 수신한 SW를 직접 기록하도록 구현한 SW다.

## 정리

| 키워드 | 내용 |
|---|---|
| **빌드** | C 코드 → 기계어 (컴파일러) |
| **HEX 파일** | 기계어 + **기록할 메모리 주소** |
| **Flash** | 전원이 꺼져도 데이터 유지 → SW 저장에 적합, **Flash Controller**를 통해 제어 |
| **디버거** | PC(USB) ↔ MCU(JTAG / SWD)를 통해 HEX 파일을 Flash에 기록 |
| **메모리 주소** | 바이트마다 고유 주소를 가지며, MCU 제조사가 정의 |
| **Erase & Program** | Flash는 **삭제한 후 기록**하며, Program은 데이터를 쓰는 작업 → **리프로그래밍** |
| **Flash API** | CPU가 Flash를 삭제하고 데이터를 기록하는 API → **부트로더**의 기반 |

> **💡 한 줄 요약**
> C 코드는 빌드를 통해 기계어로 변환되고, 기록할 메모리 주소가 포함된 HEX 파일로 생성된다. 디버거는 JTAG / SWD를 통해 Flash Controller를 제어하여 HEX 파일의 데이터를 Flash에 Erase 후 Program 방식으로 기록한다. CPU 역시 Flash API를 통해 Flash를 직접 제어할 수 있으며, 이를 활용해 진단통신으로 수신한 SW를 자체적으로 기록하는 소프트웨어가 부트로더다.

## 참고 자료

- 인프런: UDS 진단통신을 통한 SW 업데이트