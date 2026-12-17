---
title: "[개념 노트] 14. 비트 연산과 레지스터 조작"
date: 2026-12-18 08:20:00 +0900
categories: [차량 SW, TIL]
description: "비트 연산을 통한 비트 필드 추출 및 설정 방법과 DTC 인코딩·디코딩, CAN 필터 설정, STM32 레지스터 조작 방식 정리"
tags: [차량 SW, C, C++, 비트 연산, STM32, DTC]
# toc: false
series: "차량 SW 개념 노트" 
---

## 들어가며 

> **💡 한 줄 요약**
> 하나의 정수에 여러 값이 비트 단위로 저장되어 있을 때, **Shift(`<<`, `>>`)와 Mask(`&`)를 통해 필요한 비트 필드를 추출하고, OR(`|`) 연산을 통해 각 비트 필드를 결합한다.**

## 학습 목적

DTC의 2바이트 인코딩 구조, CAN 필터의 ID 설정(`ID << 5`), STM32 레지스터는 모두 하나의 정수에 여러 비트 필드(Bit Field)가 포함된 구조를 사용한다.

Step 06·07에서 구현하는 `decodeDtc()`와 `encodeDtc()` 역시 이러한 비트 연산을 기반으로 동작한다.

이를 위해 비트 연산자의 동작 원리와 비트 필드 추출 및 설정 방법을 이해한다.

## 비트 연산자

| 연산 | 용도 | 연산 예시 |
|---|---|---|
| `a & b` | AND: Mask를 적용하여 필요한 비트 추출 | `1101_0110 & 0000_1111` = `0000_0110` |
| `a \| b` | OR: 특정 비트 설정 또는 비트 필드 결합 | `0001_0000 \| 0000_0011` = `0001_0011` |
| `a ^ b` | XOR: 특정 비트 반전 | `1100 ^ 0101` = `1001` |
| `~a` | NOT: 전체 비트 반전 | `~0000_1000` = `1111_0111` (8 bit 기준) |
| `a << n` | Left Shift: 비트를 왼쪽으로 n자리 이동 | `0x7DF << 5` = `0xFBE0` |
| `a >> n` | Right Shift: 비트를 오른쪽으로 n자리 이동 | `0xC123 >> 14` = `3` |

## 주요 비트 연산 패턴

| 목적 | 코드 |
|---|---|
| 비트 필드 추출 | `(x >> pos) & mask` |
| 비트 필드 결합 (대상 필드가 0인 경우) | `x \|= (value & mask) << pos` |
| 특정 비트 설정 (Set) | `reg \|= (1u << n)` |
| 특정 비트 해제 (Clear) | `reg &= ~(1u << n)` |
| 특정 비트 상태 확인 | `if (reg & (1u << n))` |
| 2개의 바이트를 16 bit 값으로 결합 | `(uint16_t)((hi << 8) \| lo)` |

### DTC 인코딩 및 디코딩

DTC 디코딩에서는 Right Shift와 Mask 연산을 통해 각 비트 필드의 값을 추출한다.

```c
uint8_t sys = (dtc >> 14) & 0x3;   /* 0=P, 1=C, 2=B, 3=U */
uint8_t d1  = (dtc >> 12) & 0x3;
uint8_t d2  = (dtc >>  8) & 0xF;
uint8_t d3  = (dtc >>  4) & 0xF;
uint8_t d4  =  dtc        & 0xF;
```

DTC 인코딩에서는 Left Shift를 통해 각 값을 지정된 비트 위치로 이동한 후, OR 연산을 통해 하나의 16 bit 값으로 결합한다.

```c
dtc = (sys << 14) | (d1 << 12) | (d2 << 8) | (d3 << 4) | d4;
```

### STM32 레지스터 조작

STM32에서는 레지스터 조작을 위해 `SET_BIT`, `CLEAR_BIT`, `READ_BIT`, `MODIFY_REG` 등의 매크로와 `CAN_FMR_FINIT`과 같이 정의된 레지스터 비트 이름을 사용한다.

비트 위치나 Mask 값을 직접 작성하는 대신 정의된 매크로와 비트 이름을 사용하면 코드의 가독성을 높이고 설정 오류를 줄일 수 있다.

## Q&A

### Q1. Bit 3을 해제하기 위해 `reg &= (0 << 3);`을 실행하면 어떻게 되는가?

- `0 << 3`의 연산 결과는 `0`이다.
- 따라서 `reg &= 0`과 동일한 연산이 수행되며, 레지스터의 모든 비트가 0으로 설정된다.
- 특정 비트만 해제하려면 해당 비트는 0, 나머지 비트는 1인 Mask를 사용해야 한다.

```c
reg &= ~(1u << 3);
```

### Q2. `uint8_t a = 0x0F;`일 때 `if (~a == 0xF0)`의 결과는 참인가?

**거짓이다.**

C/C++에서는 `uint8_t`와 같이 `int`보다 작은 정수 타입에 비트 연산을 수행할 때 Integer Promotion이 적용된다.

32 bit `int` 환경에서의 연산 과정은 다음과 같다.

```text
a       = 0x0F
(int)a  = 0x0000000F
~a      = 0xFFFFFFF0
```

따라서 `~a`의 연산 결과는 `0xF0`과 일치하지 않는다.

8 bit 결과가 필요한 경우에는 명시적인 타입 변환을 통해 결과를 제한한다.

```c
(uint8_t)~a
```

또한 signed 정수에 대한 Shift 연산은 피연산자의 값과 이동 범위 등에 따라 정의되지 않은 동작(Undefined Behavior)이 발생할 수 있다.

따라서 비트 연산에서는 `1u`와 같은 unsigned 정수 상수 및 적절한 unsigned 정수 타입을 사용하고, Integer Promotion에 따른 실제 연산 타입에도 유의해야 한다.

### Q3. `reg |= (1u << n);`은 단일 연산으로 처리되는가?

아니다. 일반적인 레지스터 접근에서는 **Read-Modify-Write(RMW)** 방식으로 처리된다.

```text
1. Read   : 레지스터의 현재 값 읽기
2. Modify : OR 연산을 통해 지정된 비트 설정
3. Write  : 변경된 값을 레지스터에 쓰기
```

레지스터 값을 읽은 이후 다시 쓰기 전에 인터럽트가 발생하여 동일한 레지스터를 변경하면, 인터럽트에서 수행한 변경 사항이 덮어써질 수 있다.

STM32에서는 GPIO의 `BSRR(Bit Set/Reset Register)`과 같이 쓰기 연산만으로 지정된 비트를 설정하거나 해제할 수 있는 전용 레지스터를 제공한다.

공유 자원에 대한 동시 접근 문제는 경쟁 상태와 임계 구역에서 다룬다.

## 한 문장으로 설명하기

하나의 정수에 포함된 비트 필드는 `(x >> pos) & mask`를 통해 추출하고, `(value & mask) << pos`의 결과를 OR 연산으로 결합하며, C/C++에서는 Integer Promotion과 Read-Modify-Write에 유의하여 적절한 unsigned 타입과 전용 레지스터 및 매크로를 사용한다.

**AUTOSAR Classic 관점**

레지스터에 대한 직접적인 비트 조작은 MCAL(Microcontroller Abstraction Layer)의 드라이버 내부에서 처리한다.

상위 소프트웨어 계층에서는 하드웨어 레지스터에 직접 접근하는 대신 `Dio_WriteChannel()`과 같이 정의된 API를 사용한다.

## 용어 정리

| 용어 | 설명 |
|---|---|
| Mask | 특정 비트를 선택하거나 변경하기 위해 사용하는 비트 패턴 |
| Bit Field | 하나의 정수 또는 레지스터 내에서 특정 의미를 가지는 연속된 비트 영역. 예: DTC의 계통을 나타내는 상위 2 bit |
| Integer Promotion | 작은 정수 타입이 연산 과정에서 `int` 또는 `unsigned int`로 변환되는 C/C++의 정수 승격 규칙 |
| Read-Modify-Write (RMW) | 레지스터 값을 읽고(Read), 일부 비트를 변경한 후(Modify), 변경된 값을 다시 쓰는(Write) 연산 방식 |
| CMSIS (Cortex Microcontroller Software Interface Standard) | Arm Cortex-M 기반 시스템의 소프트웨어 인터페이스와 코어 및 주변장치 접근 방식을 표준화한 규격 |
| Register Access Macro | `SET_BIT`, `CLEAR_BIT`, `READ_BIT`, `MODIFY_REG` 등 STM32에서 제공하는 레지스터 조작 매크로 |

## 참고 자료

- [cppreference: Integral promotion](https://en.cppreference.com/w/cpp/language/implicit_conversion#Integral_promotion)
- [Barr Group: Embedded C Coding Standard — bitwise operators](https://barrgroup.com/embedded-systems/books/embedded-c-coding-standard)
- [Arm CMSIS-Core: Peripheral access](https://arm-software.github.io/CMSIS_6/latest/Core/index.html)