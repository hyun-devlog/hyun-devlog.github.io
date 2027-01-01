---
title: "[MCU] 레퍼런스 매뉴얼을 활용한 GPIO 출력 구현 (STM32)"
date: 2026-12-21 07:50:00 +0900
categories: [차량 SW, TIL]
description: "STM32 레퍼런스 매뉴얼을 기반으로 GPIO 레지스터의 비트 필드와 주소(Base Address + Offset)를 확인하고, LED 점멸 구현 과정 및 ATmega128과의 차이점 정리"
tags: [차량 SW, MCU, GPIO, STM32]
series: "MCU 프로그래밍 공부 기록"
---

## 목표

ATmega128에서 구현한 GPIO 기반 LED 점멸 기능을 STM32에서도 동일하게 구현한다.

이를 통해 MCU마다 Peripheral의 구성과 레지스터 사용 방법은 다르지만, **매뉴얼을 기반으로 기능을 구현하는 개발 과정은 동일한 원리를 따른다**는 점을 이해한다.

> 본 글은 STM32F4 계열 중 STM32F407을 기준으로 작성한다. GPIO 포트 구성 및 레지스터 주소는 MCU 모델에 따라 다를 수 있다.

## 1단계: 제어할 핀 찾기

데이터시트의 **Pinout 또는 Pin Configuration**에서 LED가 연결된 핀을 확인한다.

이번 예제에서는 **PA1** 핀을 사용한다.

## 2단계: 핀을 출력 모드로 설정하기 (GPIOx_MODER)

GPIO 핀을 사용하기 위해서는 먼저 해당 핀의 동작 모드를 설정해야 한다.

**레퍼런스 매뉴얼 내용**

- 레지스터 이름: `GPIOx_MODER` (GPIO Port Mode Register)
- `x`: GPIO 포트를 나타내는 알파벳
- 레지스터 크기: 32비트
- 비트 필드 구성: 핀 하나당 2비트 (`MODER0` ~ `MODER15`)

```text
GPIOA_MODER

Bit   31:30    ...    5:4      3:2      1:0
     +---------+---+--------+--------+--------+
     | MODER15 |...| MODER2 | MODER1 | MODER0 |
     +---------+---+--------+--------+--------+
                                ^
                               PA1
```

각 비트 필드의 값에 따라 해당 핀의 동작 모드가 결정된다.

| MODERy 값 (2진수) | 동작 모드 |
|---|---|
| `00` | 입력 모드 (Input Mode) |
| **`01`** | **출력 모드 (General-purpose Output Mode)** |
| `10` | 대체 기능 모드 (Alternate Function Mode) |
| `11` | 아날로그 모드 (Analog Mode) |

따라서 PA1을 출력으로 사용하려면 **GPIOA_MODER의 MODER1 필드(비트 3:2)를 `01`로 설정**해야 한다.

## 3단계: 전압 출력 상태 변경하기 (GPIOx_ODR)

핀을 출력 모드로 설정한 이후에는 출력 데이터 레지스터를 통해 핀의 출력 상태를 변경할 수 있다.

**레퍼런스 매뉴얼 내용**

- 레지스터 이름: `GPIOx_ODR` (GPIO Port Output Data Register)
- 레지스터 크기: 32비트
- 유효 비트: 하위 16비트 (비트 15:0)
- 각 비트 번호는 해당 GPIO 포트의 핀 번호와 대응한다.

일반적인 Push-pull 출력 모드에서는 다음과 같이 동작한다.

| ODRy 값 | 핀 출력 상태 |
|---|---|
| `1` | High |
| `0` | Low |

```text
GPIOA_ODR

Bit     15     ...     2       1       0
      +------+-----+-------+-------+-------+
      | ODR15| ... | ODR2  | ODR1  | ODR0  |
      +------+-----+-------+-------+-------+
                               ^
                              PA1
```

따라서 **GPIOA_ODR의 1번 비트를 1 또는 0으로 변경**하여 PA1의 출력 상태를 제어할 수 있다.

## 4단계: 레지스터 주소 찾기 (Base Address + Offset)

STM32 레퍼런스 매뉴얼에서는 각 Peripheral의 기준 주소와 개별 레지스터의 주소 오프셋을 구분하여 제공한다.

- **Base Address:** Peripheral에 할당된 기준 메모리 주소
- **Offset:** Peripheral의 기준 주소로부터 개별 레지스터까지의 상대적인 주소

Peripheral의 Base Address는 레퍼런스 매뉴얼의 **Memory Map**에서 확인하고, 각 레지스터의 Offset은 해당 Peripheral의 레지스터 설명에서 확인한다.

실제 레지스터 주소는 다음과 같이 계산한다.

```text
Register Address = Base Address + Offset
```

| 레지스터 | Base Address (GPIOA) | Offset | 실제 레지스터 주소 |
|---|---|---|---|
| `GPIOA_MODER` | `0x40020000` | `0x00` | **`0x40020000`** |
| `GPIOA_ODR` | `0x40020000` | `0x14` | **`0x40020014`** |

```text
GPIOA Base Address: 0x40020000

0x40020000 + 0x00 = 0x40020000 (GPIOA_MODER)
0x40020000 + 0x14 = 0x40020014 (GPIOA_ODR)
```

## 5단계: 코드 구현

STM32에서는 GPIO Peripheral을 사용하기 전에 해당 Peripheral에 클럭을 공급해야 한다.

이를 위해 RCC(Reset and Clock Control)의 `RCC_AHB1ENR` 레지스터를 사용한다.

| 항목 | 값 |
|---|---|
| RCC Base Address | `0x40023800` |
| AHB1ENR Offset | `0x30` |
| RCC_AHB1ENR 주소 | `0x40023830` |
| GPIOA 클럭 활성화 비트 | `GPIOAEN` (bit 0) |

앞에서 확인한 레지스터 주소와 비트 필드를 기반으로 GPIO 출력 기능을 구현한다.

```c
#include <stdint.h>

int main(void) {
    volatile uint32_t *rcc_ahb1enr = (volatile uint32_t *)0x40023830;
    volatile uint32_t *gpioa_moder = (volatile uint32_t *)0x40020000;
    volatile uint32_t *gpioa_odr   = (volatile uint32_t *)0x40020014;

    // GPIOA Peripheral 클럭 활성화
    *rcc_ahb1enr |= (1u << 0);
    (void)*rcc_ahb1enr;

    // MODER1 필드를 01로 설정 (PA1 출력 모드)
    *gpioa_moder &= ~(3u << (1 * 2));
    *gpioa_moder |=  (1u << (1 * 2));

    while (1) {
        // PA1 High → LED ON
        *gpioa_odr |= (1u << 1);

        for (volatile int i = 0; i < 500000; i++);

        // PA1 Low → LED OFF
        *gpioa_odr &= ~(1u << 1);

        for (volatile int i = 0; i < 500000; i++);
    }
}
```

> 위 코드는 PA1이 기본 Push-pull 출력 설정을 유지하고 있으며, LED가 전류 제한 저항을 포함한 Active-high 방식으로 연결되어 있다고 가정한다.

**코드 해석**

| 코드 | 동작 |
|---|---|
| `*rcc_ahb1enr \|= (1u << 0)` | GPIOA Peripheral 클럭 활성화 |
| `(void)*rcc_ahb1enr` | 클럭 활성화 이후 레지스터 Read-back 수행 |
| `*gpioa_moder &= ~(3u << (1 * 2))` | MODER1 필드의 기존 값 초기화 |
| `*gpioa_moder \|= (1u << (1 * 2))` | MODER1 필드를 `01`로 설정 |
| `*gpioa_odr \|= (1u << 1)` | ODR의 1번 비트를 1로 설정하여 PA1을 High 상태로 변경 |
| `*gpioa_odr &= ~(1u << 1)` | ODR의 1번 비트를 0으로 설정하여 PA1을 Low 상태로 변경 |

**MODER1 비트 필드 설정 과정**

```text
MODER1 Mask

3u << (1 * 2)
= 3u << 2
= 0b0000 1100

MODER1 Output Mode

1u << (1 * 2)
= 1u << 2
= 0b0000 0100
```

MODER1은 2비트로 구성되어 있으므로, 기존 비트 값을 먼저 제거한 후 원하는 동작 모드에 해당하는 값을 기록한다.

**주의할 점: 레지스터 전체 쓰기와 비트 필드 단위 쓰기**

강의에서는 다음과 같이 레지스터 전체에 값을 기록하는 방식을 사용하였다.

```c
*gpioa_moder = 4;
*gpioa_odr = 2;
```

- `4` = `0b0000 0100` → MODER1 = `01`
- `2` = `0b0000 0010` → ODR의 1번 비트 = `1`

기본적인 동작 원리는 동일하다.

다만 레지스터 전체에 값을 기록하면 PA1 이외의 다른 GPIO 핀 설정 및 출력 상태도 변경될 수 있다.

따라서 다른 핀의 설정을 유지해야 하는 경우에는 비트 마스크를 활용하여 **대상 비트 필드만 변경하는 방식**을 사용한다.

```c
*gpioa_moder = (*gpioa_moder & ~(3u << 2)) | (1u << 2);
```

> Read-Modify-Write 방식은 다른 실행 문맥에서 동일한 레지스터를 변경하는 경우 주의해야 한다. STM32에서는 GPIO 출력 비트를 독립적으로 설정하거나 해제하기 위해 `GPIOx_BSRR` 레지스터도 제공한다.

## ATmega128 vs STM32

| 구분 | ATmega128 | STM32F407 |
|---|---|---|
| 핀 정보 확인 | 데이터시트의 Pinout | 데이터시트의 Pinout |
| 레지스터 사용 방법 확인 | 데이터시트 | 레퍼런스 매뉴얼 |
| 사전 준비 | 기본 상태에서 별도의 GPIO 클럭 활성화 불필요 | RCC를 통한 GPIO Peripheral 클럭 활성화 |
| 핀 방향 및 모드 설정 | `DDRA` | `GPIOA_MODER` |
| 핀별 설정 비트 수 | 1비트 | 2비트 |
| 출력 상태 설정 | `PORTA` | `GPIOA_ODR` |
| 레지스터 크기 | 8비트 (`uint8_t`) | 32비트 (`uint32_t`) |
| 주소 표기 방식 | I/O 주소 및 데이터 메모리 주소 | Base Address + Offset |

ATmega128과 STM32는 Peripheral의 구성, 레지스터 이름, 비트 필드 크기 및 주소 표기 방식에서 차이가 있다.

그러나 GPIO 출력 기능을 구현하기 위한 기본적인 개발 과정은 동일하다.

```text
1. Identify the target pin
              |
              v
2. Identify the required peripheral
              |
              v
3. Read the datasheet and reference manual
              |
              v
4. Check register addresses and bit fields
              |
              v
5. Configure the peripheral and implement code
              |
              v
6. Verify hardware behavior
```

즉, 특정 MCU의 레지스터 이름이나 주소를 암기하는 것보다 **제조사가 제공하는 기술 문서를 기반으로 Peripheral의 사용 방법을 파악하고 구현하는 능력**이 중요하다.

> **💡 한 줄 요약**
>
> STM32에서도 ATmega128과 동일한 개발 원리를 적용하여 GPIO 출력을 구현할 수 있다. 레퍼런스 매뉴얼에서 Peripheral의 클럭 활성화 조건, MODER와 ODR의 비트 필드, Base Address와 Offset을 확인하고, 해당 레지스터에 접근하여 GPIO 핀의 동작을 제어한다.

## 참고 자료

- 인프런: MCU SW 직무 기초 개념완성