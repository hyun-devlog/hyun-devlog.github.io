---
title: "[MCU] 드라이버 SW의 개념과 활용 (STM32 HAL 예시)"
date: 2026-12-21 08:50:00 +0900
categories: [차량 SW, TIL]
description: "레지스터 직접 제어 방식의 한계와 이를 API로 추상화하는 드라이버 SW의 개념 및 STM32 HAL, C2000Ware, Arduino API 비교"
tags: [차량 SW, MCU, STM32]
series: "MCU 프로그래밍 공부 기록"
---

## 레지스터를 직접 제어하는 방식의 한계

앞서 STM32의 레지스터에 직접 접근하여 구현한 GPIO 출력 코드를 살펴보자.

```c
volatile uint32_t *gpioa_moder = (volatile uint32_t *)0x40020000;
volatile uint32_t *gpioa_odr   = (volatile uint32_t *)0x40020014;

*gpioa_moder = 4;
while (1) {
    *gpioa_odr = 2;
    /* 대기 */
    *gpioa_odr = 0;
    /* 대기 */
}
```

> 위 코드는 레지스터 직접 제어 방식을 설명하기 위한 예시로, GPIO 클럭 활성화 등의 초기화 과정은 생략하였다.

레지스터에 직접 접근하는 방식은 하드웨어를 세부적으로 제어할 수 있지만, 다음과 같은 한계가 있다.

| 문제 | 설명 |
|---|---|
| 주소 관리의 어려움 | 레퍼런스 매뉴얼에서 레지스터 주소와 비트 필드 정보를 직접 확인해야 함 |
| 낮은 가독성 | 주석이나 별도의 설명이 없으면 `4`, `2`와 같은 값의 의미를 파악하기 어려움 |
| 낮은 재사용성 | 핀 번호나 동작 모드를 변경할 때 레지스터의 비트 위치와 설정값을 다시 계산해야 함 |

## 해결 방법: API를 통한 레지스터 제어

레지스터 제어 로직을 함수 형태로 미리 구현하고, 필요한 기능을 API(Application Programming Interface)를 통해 호출하는 방식으로 이러한 한계를 개선할 수 있다.

```c
/* 개념 설명을 위한 가상의 API */

#define GPIO_MODE_INPUT    0
#define GPIO_MODE_OUTPUT   1
#define GPIO_LOW           0
#define GPIO_HIGH          1

void GPIO_SetMode(char portName, int pinNumber, int mode);
void GPIO_Write(char portName, int pinNumber, int level);
```

| 파라미터 | 의미 | 예시 |
|---|---|---|
| `portName` | GPIO 포트를 나타내는 알파벳 | PA → `'A'` |
| `pinNumber` | GPIO 핀 번호 | PA1 → `1` |
| `mode` | GPIO 동작 모드 | `GPIO_MODE_OUTPUT` |
| `level` | GPIO 출력 논리 상태 | `GPIO_HIGH`, `GPIO_LOW` |

**동일한 기능을 API로 구현한 코드**

```c
GPIO_SetMode('A', 1, GPIO_MODE_OUTPUT);

while (1) {
    GPIO_Write('A', 1, GPIO_HIGH);
    /* 대기 */

    GPIO_Write('A', 1, GPIO_LOW);
    /* 대기 */
}
```

API를 사용하면 레지스터의 주소와 비트 설정값을 직접 다루지 않고도 동일한 기능을 구현할 수 있다.

- **가독성 향상:** 함수 이름과 파라미터를 통해 PA1을 출력 모드로 설정하고 High와 Low 상태를 반복적으로 변경하는 코드임을 파악할 수 있다.
- **재사용성 향상:** PA2를 사용하려는 경우 핀 번호를 `2`로 변경하여 동일한 API를 활용할 수 있다.

이처럼 하드웨어의 세부적인 제어 방식을 내부에 감추고, 상위 소프트웨어에 일관된 인터페이스를 제공하는 것을 **하드웨어 추상화(Hardware Abstraction)**라고 한다.

## 드라이버 SW

**드라이버 SW(Driver Software)**는 하드웨어의 초기화, 설정, 제어 및 상태 확인 등을 수행하고, 상위 소프트웨어에서 해당 기능을 사용할 수 있도록 인터페이스를 제공하는 소프트웨어다.

MCU용 Peripheral 드라이버는 레지스터 접근 및 제어 로직을 내부적으로 구현하고, 개발자가 API를 통해 Peripheral을 제어할 수 있도록 지원한다.

```text
+----------------------------------+
|       Application Software       |
+----------------------------------+
                 |
                 | API Call
                 v
+----------------------------------+
|         Driver Software          |
+----------------------------------+
                 |
                 | Register Access
                 v
+----------------------------------+
|        Peripheral Hardware       |
+----------------------------------+
```

- 많은 MCU 제조사가 자사 MCU에 적합한 드라이버 SW를 제공한다.
- 드라이버 SW의 사용이 필수적인 것은 아니지만, 개발 생산성과 유지보수성을 높이기 위해 실제 제품 개발에서도 활용된다.
- 일반적으로 API의 기능과 파라미터를 설명하는 문서 및 예제 코드를 함께 제공한다.
- GPIO뿐 아니라 ADC, UART, SPI, CAN, Timer 등 다양한 Peripheral에 대한 API를 제공한다.

**대표적인 드라이버 라이브러리 및 하드웨어 제어 API**

| 구분 | 지원 대상 |
|---|---|
| **STM32 HAL (Hardware Abstraction Layer)** | STMicroelectronics의 STM32 MCU |
| C2000Ware DriverLib | Texas Instruments의 C2000 MCU |
| Arduino Core API | Arduino 플랫폼에서 지원하는 MCU 및 개발 보드 |

## 실제 예시: STM32 HAL을 활용한 GPIO 출력 구현

STM32 HAL에서 제공하는 API를 사용하여 PA1에 연결된 LED를 주기적으로 점멸시키는 기능을 구현한다.

```c
#include "stm32f4xx_hal.h"

int main(void) {
    HAL_Init();

    // GPIOA Peripheral 클럭 활성화
    __HAL_RCC_GPIOA_CLK_ENABLE();

    // GPIO 초기화 설정 구조체
    GPIO_InitTypeDef GPIO_InitStruct = {0};

    GPIO_InitStruct.Pin   = GPIO_PIN_1;
    GPIO_InitStruct.Mode  = GPIO_MODE_OUTPUT_PP;
    GPIO_InitStruct.Pull  = GPIO_NOPULL;
    GPIO_InitStruct.Speed = GPIO_SPEED_FREQ_LOW;

    // GPIO 초기화 및 동작 모드 설정
    HAL_GPIO_Init(GPIOA, &GPIO_InitStruct);

    while (1) {
        // PA1 High → LED ON
        HAL_GPIO_WritePin(GPIOA, GPIO_PIN_1, GPIO_PIN_SET);
        HAL_Delay(500);

        // PA1 Low → LED OFF
        HAL_GPIO_WritePin(GPIOA, GPIO_PIN_1, GPIO_PIN_RESET);
        HAL_Delay(500);
    }
}
```

> 위 코드는 HAL의 시간 기준(Time Base)이 정상적으로 구성되어 있으며, LED가 전류 제한 저항을 포함한 Active-high 방식으로 연결되어 있다고 가정한다.

| 역할 | HAL API 및 정의 |
|---|---|
| HAL 초기화 | `HAL_Init()` |
| GPIOA 클럭 활성화 | `__HAL_RCC_GPIOA_CLK_ENABLE()` |
| GPIO 초기화 및 동작 모드 설정 | `HAL_GPIO_Init()`, `GPIO_InitTypeDef` |
| GPIO 출력 상태 변경 | `HAL_GPIO_WritePin()` |
| GPIO 포트 및 핀 지정 | `GPIOA`, `GPIO_PIN_1` |
| 출력 모드 지정 | `GPIO_MODE_OUTPUT_PP` |
| 출력 논리 상태 지정 | `GPIO_PIN_SET`, `GPIO_PIN_RESET` |
| 지연 시간 설정 | `HAL_Delay()` |

GPIO 초기화에 필요한 구조체, 매크로 및 자료형은 HAL과 관련 디바이스 헤더 파일에서 제공한다.

개발자는 이러한 API를 사용하여 레지스터의 주소와 비트 필드를 직접 설정하지 않고도 Peripheral을 제어할 수 있다.

HAL 내부에서는 앞서 살펴본 레지스터 직접 제어 방식과 마찬가지로 **Peripheral 레지스터에 접근하여 필요한 값을 읽고 쓰는 동작**이 수행된다.

## 드라이버 SW마다 API가 다르다

동일한 GPIO 출력 제어 기능을 제공하더라도 드라이버 SW마다 API의 이름, 파라미터 구성 및 사용 방법이 다를 수 있다.

| 구분 | GPIO 출력 제어 API | 파라미터 수 |
|---|---|---|
| STM32 HAL | `HAL_GPIO_WritePin(GPIOx, GPIO_Pin, PinState)` | 3개 |
| C2000Ware DriverLib | `GPIO_writePin(pin, outVal)` | 2개 |
| Arduino Core API | `digitalWrite(pin, value)` | 2개 |

- 사용하는 드라이버 SW의 API 문서와 예제 코드를 참고하여 함수의 역할, 파라미터 및 사용 조건을 확인해야 한다.
- API의 형태는 서로 다르지만, Peripheral의 초기화, 동작 설정 및 상태 제어라는 기본적인 원리는 동일하다.
- 따라서 하나의 MCU에서 Peripheral의 동작 원리와 드라이버 SW의 구조를 이해하면 다른 MCU 및 개발 환경에도 해당 지식을 활용할 수 있다.

> **💡 한 줄 요약**
>
> 드라이버 SW는 하드웨어의 세부적인 레지스터 제어 로직을 추상화하고 API를 통해 제공함으로써 코드의 가독성, 재사용성 및 유지보수성을 높이는 소프트웨어다. 제조사와 개발 환경에 따라 API의 형태는 다르지만, 내부적으로 Peripheral을 제어하는 기본 원리는 동일하다.

## 참고 자료

- 인프런: MCU SW 직무 기초 개념완성