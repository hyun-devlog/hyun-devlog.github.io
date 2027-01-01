---
title: "[MCU] MCU와 Peripheral"
date: 2026-12-19 22:07:00 +0900
categories: [차량 SW, TIL]
description: "MCU가 제공하는 다양한 기능과 이를 담당하는 Peripheral, MCU마다 다른 구성과 설명 자료를 찾는 방법 정리"
tags: [차량 SW, MCU, Peripheral]
series: "MCU 프로그래밍 공부 기록"
---

## MCU가 제공하는 기능

MCU는 내부에 다양한 하드웨어 기능을 갖추고 있으며, MCU 소프트웨어 개발자는 이러한 기능을 활용해 전자 장치를 제어한다.

| 기능 | 설명 |
|---|---|
| **GPIO** (General Purpose Input/Output) | 핀의 전압 상태를 읽거나(입력), 핀에 전압을 출력(출력) |
| **ADC** (Analog-to-Digital Converter) | 아날로그 전압을 디지털 값으로 변환 |
| **DAC** (Digital-to-Analog Converter) | 디지털 값을 아날로그 전압으로 변환 |
| **통신** (UART, SPI, I2C, CAN 등) | 외부 MCU, 센서, 통신 칩 등과 데이터 송수신 |
| **Timer** | 시간 측정, 일정 주기마다 이벤트 발생 |
| **PWM** (Pulse Width Modulation) | 펄스의 듀티 사이클을 조절해 모터 속도, LED 밝기 등을 제어 |
| **Interrupt** | 특정 이벤트가 발생하면 CPU에 알리고 우선적으로 처리하도록 함 |
| **DMA** (Direct Memory Access) | CPU의 개입을 최소화하여 메모리와 Peripheral 사이에서 데이터를 전송 |
| **Watchdog** | 프로그램이 정상적으로 동작하지 않는 상황을 감지하고 MCU를 리셋 |

> 각 기능의 자세한 동작 원리와 사용 방법은 별도 글에서 다룬다.

### 사용 예시

**GPIO 출력: LED 제어**

```text
MCU GPIO 핀 ──── 저항 ──── LED(+) ──── LED(-) ──── MCU GND 핀
```

- GPIO 핀을 HIGH로 출력하면 전류가 흐르면서 LED가 켜진다.
- GPIO 핀을 LOW로 출력하면 전류가 흐르지 않아 LED가 꺼진다.

> 실제 회로에서는 LED의 허용 전류를 고려해 적절한 저항을 연결해야 한다. 또한 GPIO의 출력 전류와 전압 사양을 확인해야 한다.

**ADC: 배터리 전압 측정**

```text
배터리(+) ──── 전압 분배 회로 ──── MCU ADC 핀
배터리(-) ───────────────────── MCU GND
```

- ADC를 사용해 배터리 전압을 디지털 값으로 변환한다.
- MCU 소프트웨어는 변환 결과를 바탕으로 실제 배터리 전압을 계산한다.
- 계산한 전압을 이용해 배터리 잔량을 표시하거나, 전압이 일정 수준 이하로 떨어지면 경고음을 발생시킬 수 있다.

> 배터리 전압이 ADC의 입력 허용 범위를 초과하지 않도록 전압 분배 회로 등을 사용해야 한다.

## Peripheral

**Peripheral(주변장치)**은 CPU의 연산 기능과 별도로 특정 하드웨어 기능을 수행하는 MCU 내부의 장치를 의미한다.

대표적인 Peripheral에는 GPIO Port, ADC, CAN Controller, UART, Timer, DMA 등이 있다.

```text
+-------------------------- MCU --------------------------+
|                                                         |
|   +-------+       +-------------------------------+     |
|   |  CPU  |       |          Memory               |     |
|   +-------+       |       Flash / RAM             |     |
|                   +-------------------------------+     |
|                                                         |
|   +------+  +-----+  +-----+  +-------+  +------+       |
|   | GPIO |  | ADC |  | CAN |  | UART  |  | Timer|       |
|   +------+  +-----+  +-----+  +-------+  +------+       |
|                                                         |
|   +------+  +-------------------------------+           |
|   | DMA  |  |       Other Peripherals       |           |
|   +------+  +-------------------------------+           |
|                                                         |
+---------------------------------------------------------+
```

- GPIO 기능 → GPIO Port Peripheral
- ADC 기능 → ADC Peripheral
- CAN 통신 → CAN Controller Peripheral
- UART 통신 → UART Peripheral
- 시간 측정 및 주기 제어 → Timer Peripheral

이러한 Peripheral은 MCU 칩 내부에 함께 집적되어 있으며, CPU는 각 Peripheral의 레지스터(Register)를 읽고 쓰면서 동작을 제어한다.

즉, **Peripheral은 MCU가 특정 기능을 수행할 수 있도록 제공하는 하드웨어 구성 요소**다.

## MCU마다 Peripheral이 다르다

MCU는 제조사와 제품군에 따라 내부 Peripheral의 종류, 개수, 성능 및 동작 방식이 다르다.

| 차이 | 설명 | 예시 |
|---|---|---|
| **이름 및 구조** | 동일한 기능을 제공하더라도 Peripheral의 명칭과 내부 구조가 다를 수 있음 | CAN Controller가 MultiCAN, MCMCAN 등으로 구분 |
| **기능 구성** | 하나의 Peripheral이 여러 기능을 지원하거나 기능별로 분리되어 있을 수 있음 | UART와 SPI를 모두 지원하는 USART |
| **지원 여부** | 특정 Peripheral이 내장되지 않은 MCU도 있음 | CAN Controller가 없는 ATmega128 |
| **개수 및 성능** | Peripheral의 개수와 처리 성능이 다름 | Timer의 개수, 16-bit / 32-bit 지원 여부 |

> 💡 같은 기능을 구현하더라도 MCU마다 Peripheral의 구조와 사용 방법이 다를 수 있다. 따라서 개발을 시작하기 전에 사용하는 MCU의 Peripheral 구성을 파악해야 한다.

## 제품에 맞는 MCU 선정

제품에 필요한 Peripheral이 MCU에 내장되어 있지 않거나 개수가 부족하면 원하는 기능을 구현하기 어렵다.

예를 들어 제품에서 Timer 6개가 필요한데 MCU가 Timer 3개만 제공한다면, 다른 MCU를 선택하거나 외부 하드웨어를 추가하는 방법을 검토해야 한다.

**예시: CAN 통신이 필요한데 ATmega128을 사용하는 경우**

ATmega128의 Block Diagram을 확인하면 CAN Controller가 내장되어 있지 않다는 것을 알 수 있다.

이때 고려할 수 있는 방법은 다음과 같다.

| 방법 | 설명 |
|---|---|
| **MCU 교체** | CAN Controller가 내장된 MCU로 변경한다. (예: AT90CAN128) |
| **외부 CAN Controller 추가** | MCU는 그대로 사용하고 외부 CAN Controller를 연결한다. |

외부 CAN Controller를 사용하는 경우 다음과 같은 구조로 연결할 수 있다.

```text
[ATmega128]
     |
    SPI
     |
     v
[외부 CAN Controller]
     |
    TX/RX
     |
     v
[CAN Transceiver]
     |
     v
  CAN Bus
```

- ATmega128은 SPI를 통해 외부 CAN Controller를 제어한다.
- 외부 CAN Controller는 CAN 프레임의 생성과 수신 등 CAN 프로토콜 처리를 담당한다.
- CAN Transceiver는 Controller의 논리 신호를 CAN 버스의 차동 신호로 변환한다.

> 참고: CAN Controller와 CAN Transceiver는 서로 다른 역할을 수행한다. 외부 CAN Controller를 사용하는 경우 일반적으로 CAN Transceiver도 함께 필요하다.

## MCU 설명 자료

MCU 제조사는 개발자가 제품의 구조와 기능을 이해하고 사용할 수 있도록 다양한 기술 문서를 제공한다.

문서의 종류와 명칭, 포함된 내용은 제조사와 제품군에 따라 다르다.

| 문서 | 주요 내용 |
|---|---|
| **Datasheet** | MCU 주요 사양, 동작 전압, 클럭, 메모리 용량, 핀 구성 및 전기적 특성 |
| **Reference Manual** | Peripheral의 내부 구조, 레지스터 구성, 동작 원리 및 설정 방법 |
| **User Manual** | MCU 사용 방법과 기능 설명. 제품에 따라 Reference Manual과 내용이 겹칠 수 있음 |
| **Programming Manual** | CPU 명령어, 프로그래밍 모델, 메모리 구조 등 프로세서 관련 내용 |
| **Errata** | 하드웨어 설계상 알려진 오류와 제약 사항 및 대응 방법 |

> 💡 같은 Datasheet라는 이름이라도 제조사마다 문서의 구성과 상세 수준이 다를 수 있다. 문서의 제목뿐 아니라 목차와 실제 내용을 확인하는 것이 중요하다.

### 문서 읽는 법

**1. Datasheet에서 MCU의 전체 구성 파악하기**

- CPU 코어 및 동작 주파수
- Flash와 RAM 용량
- 지원하는 Peripheral 종류와 개수
- 핀 배치 및 전기적 특성

**2. Reference Manual에서 필요한 Peripheral 확인하기**

Reference Manual은 일반적으로 Peripheral별로 챕터가 구분되어 있다.

예를 들어 다음과 같이 필요한 기능에 해당하는 챕터를 찾아 읽는다.

| 구현하려는 기능 | 확인할 챕터 |
|---|---|
| GPIO 제어 | GPIO / I/O Port |
| ADC 전압 측정 | ADC |
| CAN 통신 | CAN Controller |
| UART 통신 | USART / UART |
| 인터럽트 처리 | Interrupt / NVIC |
| 타이머 제어 | Timer |
| DMA 전송 | DMA Controller |

**3. 필요한 레지스터와 설정 순서 확인하기**

Peripheral을 실제로 사용하려면 다음 항목을 확인해야 한다.

- Clock Enable: Peripheral에 클럭 공급
- GPIO Alternate Function: 핀과 Peripheral 기능 연결
- Register Configuration: Peripheral 동작 설정
- Interrupt Configuration: 필요한 경우 인터럽트 설정
- Status Register: 동작 상태 및 오류 확인

### 자료 받는 곳

- **제조사 홈페이지**에서 MCU 모델명 검색 → Documentation 메뉴에서 다운로드
  - ATmega128 → Microchip
  - AURIX TC38x → Infineon
  - STM32F407 → STMicroelectronics
- 제조사에서 제공하는 개발 환경 및 SDK 문서 확인
- 필요한 경우 제조사 기술 지원 담당자에게 문의

> 💡 MCU를 개발할 때는 Datasheet로 전체 사양을 파악하고, Reference Manual로 필요한 Peripheral의 동작 원리와 설정 방법을 확인하는 것이 기본이다.

## 정리

| 구분 | 핵심 내용 |
|---|---|
| MCU 기능 | GPIO, ADC, CAN, UART, Timer 등 다양한 기능 제공 |
| Peripheral | MCU 내부에서 특정 기능을 수행하는 하드웨어 장치 |
| MCU별 차이 | Peripheral의 종류, 개수, 성능 및 동작 방식이 다름 |
| MCU 선정 | 제품에 필요한 Peripheral과 성능을 고려해야 함 |
| 설명 자료 | Datasheet와 Reference Manual 등을 통해 확인 |

> **💡 한 줄 요약**
> MCU의 다양한 기능은 내부 Peripheral이 제공하며, Peripheral의 종류와 개수, 동작 방식은 MCU마다 다르다. 따라서 제품에 적합한 MCU를 선정하고, 제조사가 제공하는 Datasheet와 Reference Manual을 통해 하드웨어 구조와 사용 방법을 정확하게 파악해야 한다.

## 참고 자료

- 인프런: MCU SW 직무 기초 개념완성
