---
title: "[MCU] Register로 Peripheral 제어하기"
date: 2026-12-20 08:35:00 +0900
categories: [차량 SW, TIL]
description: "Peripheral 내부의 레지스터 개념과 MCU 매뉴얼을 참고해 C 포인터로 레지스터 값을 읽고 쓰는 방법 정리"
tags: [차량 SW, MCU, Peripheral]
series: "MCU 프로그래밍 공부 기록"
---

## 들어가기 전에: 두 종류의 레지스터

MCU에서 사용하는 레지스터는 크게 CPU 레지스터와 Peripheral 레지스터로 구분할 수 있다.

| 구분 | CPU 레지스터 | **Peripheral 레지스터** |
|---|---|---|
| 위치 | CPU 내부 | Peripheral 내부 |
| 역할 | 연산, 데이터 저장, 명령어 실행 등에 사용 | Peripheral의 동작 설정 및 상태 확인 |
| 접근 방법 | CPU 명령어를 통해 접근 | 메모리 맵에 할당된 주소를 통해 접근 |
| 이 글에서 | 다루지 않음 | **이 글의 주제** |

- **CPU 레지스터:** CPU가 연산하거나 명령어를 실행하는 과정에서 사용하는 작은 저장 공간이다.
- **Peripheral 레지스터:** GPIO, ADC, CAN 등의 하드웨어 기능을 제어하거나 상태를 확인하기 위한 저장 공간이다.

> 이 글에서는 MCU 소프트웨어 개발자가 직접 다루는 **Peripheral 레지스터**를 중심으로 설명한다.

## CPU가 할 수 있는 일

CPU가 프로그램을 실행하면서 수행하는 작업을 단순화하면 다음과 같다.

1. 메모리에서 값을 **읽기**
2. 읽은 값으로 **연산**하기
3. 연산 결과에 따라 **조건 판단**하기
4. 명령어를 **반복 실행**하기
5. 결과를 메모리에 **쓰기**

C 언어의 다음 문장들도 결국 이러한 CPU 명령어로 변환된다.

```c
int a = 10;
int b = 20;
int c = a + b;

if (c > 20) {
    c = 0;
}
```

그렇다면 CPU가 직접 연산하는 것 외에 GPIO 핀의 전압을 변경하거나 ADC 값을 읽으려면 어떻게 해야 할까?

바로 **Peripheral 레지스터를 읽고 쓰면 된다.**

## 레지스터: Peripheral의 리모컨

각 Peripheral에는 특정 기능을 제어하거나 상태를 확인하기 위한 여러 개의 레지스터가 있다.

```text
+------ GPIO Peripheral ------+
|                             |
|  Register A                 |
|  Register B                 |
|  Register C                 |
|                             |
+-----------------------------+

+------ ADC Peripheral -------+
|                             |
|  Register X                 |
|  Register Y                 |
|  Register Z                 |
|                             |
+-----------------------------+
```

레지스터는 Peripheral의 동작을 제어하는 일종의 리모컨과 같다.

| 에어컨 | MCU |
|---|---|
| 에어컨 | Peripheral |
| 리모컨 | 레지스터 |
| 리모컨 버튼 조작 | 레지스터에 값 쓰기 |
| 리모컨 화면 확인 | 레지스터 값 읽기 |
| 리모컨 설명서 | MCU 매뉴얼 |

- 에어컨 사용자는 내부 회로의 동작 원리를 모두 알지 못해도 리모컨을 사용할 수 있다.
- 마찬가지로 MCU 소프트웨어 개발자는 Peripheral의 모든 내부 회로를 직접 구현하지 않아도 된다.
- 대신 **어떤 레지스터에 어떤 값을 쓰거나 읽어야 하는지** 알아야 한다.
- 이러한 정보는 MCU 제조사가 제공하는 Reference Manual 등에 정의되어 있다.

### Peripheral 레지스터의 주소

Peripheral 레지스터도 메모리와 마찬가지로 고유한 주소를 가진다.

이처럼 Peripheral의 레지스터를 메모리 주소 공간에 배치하여 CPU가 일반적인 메모리 접근 방식으로 제어하는 구조를 **Memory-Mapped I/O**라고 한다.

```text
MCU Memory Map

+---------------------------+
| Flash                     |
+---------------------------+
| RAM                       |
+---------------------------+
|                           |
| Peripheral Register       |
|                           |
|  GPIO Register            |
|  ADC Register             |
|  CAN Register             |
|  UART Register            |
|                           |
+---------------------------+
```

CPU는 해당 주소를 통해 Peripheral 레지스터에 접근할 수 있다.

## 예시 1: 레지스터에 값 쓰기 (LED 번갈아 깜빡이기)

**상황**

- 1번 핀에 빨간 LED가 연결되어 있다.
- 2번 핀에 파란 LED가 연결되어 있다.
- 두 LED를 번갈아 깜빡이게 만들고 싶다.

**매뉴얼 내용 (설명을 위한 가상의 예)**

GPIO Peripheral 안에 출력 데이터 레지스터(ODR)가 있다고 가정한다.

- ODR 주소: `0x40020014`
- bit 0: 1번 핀의 출력 상태
- bit 1: 2번 핀의 출력 상태
- 해당 비트에 `1`을 쓰면 HIGH 출력
- 해당 비트에 `0`을 쓰면 LOW 출력

| ODR 값 | 1번 핀 | 2번 핀 |
|---|---|---|
| `0x0001` | HIGH | LOW |
| `0x0002` | LOW | HIGH |
| `0x0000` | LOW | LOW |
| `0x0003` | HIGH | HIGH |

**구현**

```c
#include <stdint.h>

#define GPIO_ODR_ADDR  0x40020014u

#define LED_RED       (1u << 0)
#define LED_BLUE      (1u << 1)

#define GPIO_ODR \
    (*(volatile uint32_t *)GPIO_ODR_ADDR)

void delay(void)
{
    for (volatile uint32_t i = 0; i < 100000; i++);
}

int main(void)
{
    while (1)
    {
        GPIO_ODR = LED_RED;   // 빨간 LED ON, 파란 LED OFF
        delay();

        GPIO_ODR = LED_BLUE;  // 빨간 LED OFF, 파란 LED ON
        delay();
    }
}
```

- `GPIO_ODR_ADDR`: GPIO 출력 데이터 레지스터의 주소
- `volatile`: 컴파일러가 레지스터 접근을 임의로 생략하거나 최적화하지 않도록 지정
- `uint32_t`: 32비트 정수형으로 레지스터의 크기와 접근 폭을 맞춤
- `GPIO_ODR = LED_RED`: 출력 데이터 레지스터에 값을 기록

> 실제 MCU에서는 GPIO 클럭 활성화, 핀의 출력 모드 설정 및 Alternate Function 설정 등이 선행되어야 한다. 또한 실제 레지스터 주소와 비트 구성은 사용하는 MCU의 매뉴얼을 확인해야 한다.

## 예시 2: 레지스터 값 읽기 (MCU 온도 확인)

레지스터는 소프트웨어가 값을 기록하여 Peripheral을 제어하는 용도뿐 아니라, **Peripheral이 측정하거나 처리한 결과를 소프트웨어에 전달하는 용도**로도 사용된다.

**상황**

- Infineon AURIX MCU를 사용한다.
- MCU 내부 온도를 측정한다.
- 온도가 40℃를 초과하면 빨간 LED를 켠다.

**User Manual 내용 (개념 설명)**

AURIX에는 MCU 내부 온도를 측정하는 DTS(Digital Temperature Sensor)가 있다.

동작 과정은 다음과 같다.

1. DTS가 MCU 내부 온도를 측정한다.
2. 측정 결과가 DTS 결과 레지스터에 기록된다.
3. CPU가 해당 레지스터를 읽는다.
4. 레지스터에서 온도 측정 결과에 해당하는 비트를 추출한다.
5. 제조사가 제공하는 변환 공식으로 실제 온도를 계산한다.

```text
+DTS Peripheral----------------+
|                              |
|  Temperature Sensor          |
|          |                   |
|          v                   |
|  DTS Result Register         |
|                              |
+------------------------------+
               |
               | Register Read
               v
             CPU
               |
               | 온도 변환 공식 적용
               v
          온도 비교
               |
        +------+------+
        |             |
      40℃ 초과       40℃ 이하
        |             |
        v             v
     LED ON         LED OFF
```

**구현 (개념 설명용 의사 코드)**

```c
#include <stdint.h>

#define DTS_RESULT_ADDR  0x00000000u  // 실제 주소로 대체
#define PORT_REG_ADDR    0x00000000u  // 실제 주소로 대체

#define RESULT_MASK      0x0000FFFFu  // 실제 비트 필드에 맞게 수정

#define DTS_RESULT \
    (*(volatile uint32_t *)DTS_RESULT_ADDR)

#define PORT_REG \
    (*(volatile uint32_t *)PORT_REG_ADDR)

int main(void)
{
    float temperature;

    while (1)
    {
        // 1. DTS 결과 레지스터 읽기
        uint32_t result = DTS_RESULT & RESULT_MASK;

        // 2. 측정 결과를 실제 온도로 변환
        temperature = result / 7.50f - 273.15f;

        // 3. 온도에 따라 LED 제어
        if (temperature > 40.0f)
        {
            PORT_REG = 1u;  // LED ON
        }
        else
        {
            PORT_REG = 0u;  // LED OFF
        }
    }
}
```

> 위 코드는 레지스터 접근과 온도 변환 과정을 설명하기 위한 예시다. 실제 AURIX 제품에서는 MCU 모델별 DTS 레지스터 주소, RESULT 비트 필드, 온도 변환 계수 및 보정값을 해당 User Manual에서 확인해야 한다.

### 레지스터 값을 읽고 쓸 때 알아야 할 것

| 구분 | 설명 |
|---|---|
| 레지스터 주소 | CPU가 접근할 메모리 주소 |
| 레지스터 크기 | 8bit, 16bit, 32bit 등 |
| Bit Field | 각 비트 또는 비트 영역이 의미하는 기능 |
| Access Type | 읽기 전용(RO), 쓰기 전용(WO), 읽기/쓰기(RW) 등 |
| Reset Value | MCU 초기화 또는 리셋 이후 레지스터의 기본값 |

특히 모든 레지스터가 자유롭게 읽고 쓸 수 있는 것은 아니다.

예를 들어 다음과 같은 접근 방식이 존재한다.

- **RO (Read Only):** 값을 읽을 수 있지만 쓸 수 없다.
- **WO (Write Only):** 값을 쓸 수 있지만 읽을 수 없다.
- **RW (Read/Write):** 값을 읽고 쓸 수 있다.
- **W1C (Write 1 to Clear):** 해당 비트에 1을 쓰면 상태 플래그가 해제된다.

따라서 레지스터에 값을 쓰기 전에 반드시 매뉴얼에서 접근 권한과 비트별 동작을 확인해야 한다.

## 정리

1. MCU에는 CPU 레지스터와 Peripheral 레지스터가 있다.
2. Peripheral 내부에는 여러 개의 레지스터가 존재한다.
3. Peripheral 레지스터는 Memory Map에 주소가 할당되어 있다.
4. C 언어에서는 포인터를 사용해 해당 주소의 값을 읽고 쓸 수 있다.
5. `volatile`은 레지스터 접근이 컴파일러에 의해 임의로 최적화되는 것을 방지하기 위해 사용한다.
6. 어떤 레지스터에 어떤 값을 쓰거나 읽어야 하는지는 제조사의 매뉴얼에서 확인한다.

> **💡 한 줄 요약**
> MCU 소프트웨어는 Memory-Mapped I/O 방식으로 Peripheral 레지스터에 접근하며, C 포인터를 이용해 레지스터 값을 읽고 쓰면서 GPIO, ADC, CAN 등의 하드웨어 기능을 제어한다. 어떤 주소에 어떤 값을 사용해야 하는지는 MCU 제조사의 매뉴얼을 통해 확인한다.

## 참고 자료

- 인프런: MCU SW 직무 기초 개념완성
