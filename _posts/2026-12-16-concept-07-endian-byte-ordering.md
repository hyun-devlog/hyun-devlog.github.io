---
title: "[개념 노트] 07. Endian과 Byte Ordering"
date: 2026-12-16 13:00:00 +0900
categories: [차량 SW, TIL]
description: "여러 바이트로 된 값을 메모리와 통신에서 어떤 순서로 놓는지, STM32 Vector Table과 OBD-II RPM 계산으로 정리"
tags: [차량 SW, Endian, Little Endian, Big Endian, OBD-II, CAN, C언어]
# toc: false
series: "차량 SW 개념 노트" 
---

## 들어가며 

> **💡 한 줄 요약**
> Endian은 여러 byte로 구성된 값을 메모리에 어떤 순서로 저장할지 정하는 규칙이다. STM32와 Raspberry Pi는 Little Endian을 사용하지만, OBD-II와 UDS 같은 통신 규격은 Big Endian을 사용하므로 데이터 처리 시 규격에 맞는 바이트 순서를 적용해야 한다. 

## 왜 이 개념을 정리하나 

STM32의 Vector Table을 확인했다.

```
8000000  00000220 …
```

실제 값은 `0x20020000`인데 메모리에는 `00 00 02 20`으로 저장되어 있었다. 숫자의 바이트 순서가 반대로 보이는 이유는 STM32가 Little Endian을 사용하기 때문이다.

앞으로 OBD-II에서 RPM 같은 데이터를 수신하면 여러 바이트를 하나의 값으로 조립해야 한다. 이때 바이트 순서를 잘못 해석하면 실제 엔진 회전수가 1726 rpm인데 15878 rpm으로 계산되는 문제가 발생한다.

## Endian이란?

`0x20020000` 이라는 4바이트 값을 메모리 주소 `0x08000000` 부터 저장한다고 가정하자.

| 주소 | +0 | +1 | +2 | +3 |
|---|---|---|---|---|
| Little Endian (낮은 자리부터) | 00 | 00 | 02 | 20 |
| Big Endian (높은 자리부터) | 20 | 02 | 00 | 00 |

- **Little Endian**: 가장 낮은 자리의 바이트(LSB)를 가장 낮은 메모리 주소에 저장한다.
- **Big Endian**: 가장 높은 자리의 바이트(MSB)를 가장 낮은 메모리 주소에 저장한다.
- **1 Byte 값에는 Endian이 없다.**: Endian은 2 Bytes 이상의 값을 여러 바이트로 나눠 저장할 때 의미가 있다.

## 어디가 어떤 순서인가 

| 대상 | 순서 | 프로젝트 |
|---|---|---|
| STM32F407 | Little | Vector Table `00 00 02 20` |
| Raspberry Pi | Little | C++ Scanner |
| Mac (Apple Silicon), x86 PC | Little | 개발 환경 |
| 인터넷(TCP/IP) Header | Big (네트워크 바이트 순서) | 네트워크 통신 |
| OBD-II PID 값, DTC, UDS 데이터 | 규격에 따라 Big Endian | RPM, 차속, DTC 코드 |
| CAN 신호 정의 (DBC 파일) | 둘 다 사용: Intel(Little) / Motorola(Big) | 차량별 신호 정의 |

같은 Little Endian CPU끼리 통신하더라도 통신 규격에서 Big Endian을 요구한다면, 수신한 바이트를 규격에 맞게 조립해야 한다. 

## Byte 순서 vs. Bit 순서 

Endian과 혼동하기 쉬운 개념이 Bit 순서이다. 

| 구분 | 무엇의 순서 | 예 |
|---|---|---|
| Byte 순서 | 여러 바이트 값의 바이트 배열 순서 | 메모리, 통신 데이터 필드 |
| Bit 순서 | 한 바이트 안의 비트를 전송하는 순서 | UART는 일반적으로 LSB부터, CAN은 MSB부터 |

- UART는 일반적으로 데이터 비트를 LSB부터 전송한다. 
- CAN은 프레임 필드의 비트를 정해진 순서대로 전송하며, 데이터 필드는 각 바이트의 MSB부터 전송한다. 
- 비트 순서와 바이트 순서는 서로 다른 개념이므로 구분해야 한다. 

## OBD-II에서 실제로 쓰이는 모습 

엔진 RPM을 조회하는 OBD-II PID 0x0C에 대해 ECU가 다음과 같이 응답한다고 가정하자. 

```
응답 데이터:  41 0C 1A F8
              │  │  └─┴─ A = 0x1A, B = 0xF8
              │  └ PID 0x0C (RPM)
              └ 서비스 01의 응답 (0x40 + 0x01)
```

PID 0x0C의 RPM 계산식은 다음과 같다. 

RPM = (256 x A + B) / 4

A가 높은 자리, B가 낮은 자리이므로 Big Endian 순서로 해석해야 한다.

```
(256 × 0x1A + 0xF8) / 4
= (6656 + 248) / 4
= 6904 / 4
= 1726 rpm
```

그런데 두 바이트를 메모리에서 그래도` uint16_t`로 읽으면 STM32와 Raspberry Pi는 Little Endian으로 `0xF81A`(63514)로 해석한다.

```
63514 / 4 = 15878 rpm
```
결과적으로 실제 RPM과 다른 값이 계산된다.

## C에서 안전하게 조립하는 법 

```
uint8_t a = rx[3];      /* 0x1A */
uint8_t b = rx[4];      /* 0xF8 */

/* 규격에 맞게 직접 조립: CPU 엔디언과 무관 */
uint16_t raw = (uint16_t)(((uint16_t)a << 8) | b);  /* 0x1AF8 */

/* 메모리를 그대로 해석: CPU 엔디언에 따라 결과가 달라짐 */
uint16_t bad = *(uint16_t *)&rx[3];                 /* 리틀 엔디언에서는 0xF81A */
```

- shift(<<)와 OR(|) 연산으로 직접 조립하면 CPU의 Endian과 관계없이 동일한 결과를 얻을 수 있다. 
- 포인터를 다른 자료형으로 변환해 읽는 방식은 Endian 문제 외에도 정렬되지 않은 주소 접근과 strick aliasing 규칙 위반 문제가 발생할 수 있다.
- 따라서 통신 데이터를 처리할 때는 바이트 배열을 규칙에 맞게 직접 조립하는 방식이 안전하다.

## 직접 확인해보기 

```bash
clang endian.c -o endian && ./endian
```
```
0x20020000 in memory: 00 00 02 20
wrong = 0xF81A -> 15878 rpm
right = 0x1AF8 -> 1726 rpm
```

| 실험 | 결과 | 확인된 것 |
|---|---|---|
| 1 | `00 00 02 20` | Mac(Apple silicon)도 Little Endian. STM32 벡터 테이블과 같은 순서 |
| 2 | 메모리 그대로: `0xF81A` → **15878 rpm** | Little Endian CPU가 Big Endian 데이터를 그대로 읽으면 틀린다 |
| 2 | 시프트로 조립: `0x1AF8` → **1726 rpm** | 규격 순서대로 조립하면 CPU와 상관없이 맞는다 |

같은 두 바이트인데 1726 rpm과 15878 rpm. 진단 도구에서 Endian을 틀리면 이 정도로 다른 값이 나온다.

![experience Result](/assets/img/posts/can-lab/7_experience.png)

## Q&A 

**Q1. 왜 두 가지 방식이 모두 사용될까?**

- **Little Endian**: 낮은 자리의 바이트가 낮은 주소에 저장된다. 정수의 일부 바이트를 읽거나 처리할 때 주소를 유지하면서 접근하기 편리하다. 여러 CPU가 채택한 방식이다. 
- **Big Endian**: 사람이 숫자를 읽고 쓰는 순서와 같아 메모리 덤프를 확인할 때 직관적이다. 인터넷 프로토콜과 일부 통신 규격에서 사용한다.
- 두 방식 모두 장단점이 있으며, 기존 CPU 아키텍처와 통신 규격이 서로 다르게 발전하면서 현재까지 함께 사용되고 있다.

**Q2. txData[4] = {0x01, 0x02, 0x03, 0x04}는 Endian 문제가 없을까?**

- Endian 문제는 없다. txData는 1 바이트 원소 4개로 구성된 배열이다.
- 각 원소는 배열에 선언된 순서대로 메모리에 저장되고, CAN 프레임에도 해당 순서대로 전달된다. 
- `candump`에서 `01 02 03 04`로 확인한 이유도 이 때문이다. 
- Endian은 `uint16_t`, `uint32_t`처럼 여러 바이트로 구성된 하나의 값을 바이트 단위로 저장하거나 해석할 때 고려해야 한다.

**Q3. CAN 신호 정의에 Intel과 Motorola 순서가 모두 있는 이유는?**

- CAN 프레임은 최대 8바이트의 데이터 영역을 제공하지만, 각 바이트 안에 신호를 어떤 순서로 배치할지는 CAN 자체가 정하지 않는다.
- 따라서 차량 제조사와 부품 제조사가 신호별로 서로 다른 바이트 및 비트 배치 방식을 사용한다. 
- DBC 파일에서는 Intel을 Little Endian, Motorola를 Big Endian 방식으로 구분한다. 
- 같은 CAN 프레임 안에서도 신호마다 Endian이 다를 수 있다.
- OBD-II와 UDS는 각각의 데이터 필드에 정해진 바이트 순서가 있으므로 해당 규격을 따라야 한다.

**Q4. Pi와 STM32가 모두 Little Endian이면 C++ Scanner는 변환하지 않아도 될까?**

- 변환해야 한다. 중요한 것은 두 장치의 Endian이 아니라 통신 규격에서 정의한 바이트 순서다.
- OBD-II에서 RPM을 전달할 때는 높은 바이트를 먼저 전송하고, Pi에서는 높은 바이트를 먼저 조립해야 한다.
- 두 장치가 모두 Little Endian이라고 메모리를 그대로 복사하면 자체 장치끼리는 우연히 동작할 수 있지만, 다른 ECU나 진단기와 통신할 때 문제가 발생한다. 
- 따라서 Scanner에 Byte 조립 함수를 구현하고 GoogleTest로 `{0x1A, 0xF8}`이 1726 rpm으로 계산되는지 검증할 예정이다.

**Q5. DTC P0300도 Endian과 관계가 있을까?**

- 관계가 있다. SAE J2012에서 정의하는 2바이트 DTC 인코딩은 높은 바이트부터 전달하는 순서를 사용한다.
- P0300은 2바이트 값 `0x0300`에 해당하며, 전송 시 `03 00` 순서로 표현된다. 
- 첫 번째 바이트에는 시스템 구분과 첫 번째 숫자가 포함되고, 나머지 숫자는 두 번째 바이트에 인코딩된다.
- 정확한 비트 배치는 DTC 인코딩을 다루는 개념 노트에서 확인한다.

## 한 문장으로 설명하기 

Endian은 여러 byte로 구성된 값을 낮은 자리부터 저장하는 Little Endian과 높은 자리부터 저장하는 Big Endian으로 구분하며, STM32와 Raspberry Pi는 메모리에 Little Endian을 사용하지만 OBD-II와 UDS는 규격에서 정한 byte 순서를 따라야 하므로 수신 데이터를 규격에 맞게 조립해야 한다.

## 용어 정리 

- **Endianness(인디언)**: 여러 바이트로 구성된 값의 바이트 저장 순서 
- **Little Endian**: 낮은 자리 바이트(LSB)를 낮은 메모리 주소에 저장하는 방식 
- **Big Endian**: 높은 자리 바이트(MSB)를 낮은 메모리 주소에 저장하는 방식
- **MSB/LSB**: 가장 높은 자리/가장 낮은 자리. 문맥에 따라 비트 또는 바이트를 의미한다.
- **Network Byte Order**: Internet Protocol에서 사용하는 Big Endian
- **Bit Order**: 한 byte 안의 bit를 전송하는 순서. Endian과는 다른 개념이다. 
- **Shift (<<)**: 비트를 왼쪽으로 이동하는 연산. `a<<8`은 8비트 왼쪽으로 이동하는 연산.
- **DBC**: CAN 프레임의 신호 위치, 크기, 해석 방식 등을 정의하는 파일 형식.
- **Intel/Motorola 순서**: DBC에서 각각 Little Endian / Big Endian 신호를 구분하는 명칭.
- **Strict Aliasing**: 서로 호환되지 않는 자료형의 포인터로 동일한 메모리를 접근할 때 발생할 수 있는 C 언어 규칙 위반 문제.

## 참고 자료
- [Wikipedia: Endianness](https://en.wikipedia.org/wiki/Endianness)
- [Wikipedia: OBD-II PIDs (PID 0x0C RPM 계산식)](https://en.wikipedia.org/wiki/OBD-II_PIDs)
- [Arm 개발자 문서: Cortex-M4 메모리 엔디언](https://developer.arm.com/documentation/dui0553/latest/)
- [CSS Electronics: CAN DBC 파일 설명 (Intel/Motorola 바이트 순서)](https://www.csselectronics.com/pages/can-dbc-file-database-intro)
- [Rob Pike: The byte order fallacy (시프트로 조립하는 이유)](https://commandcenter.blogspot.com/2012/04/byte-order-fallacy.html)
