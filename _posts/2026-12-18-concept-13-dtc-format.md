---
title: "[개념 노트] 13. DTC 형식"
date: 2026-12-18 07:47:00 +0900
categories: [차량 SW, TIL]
description: "P0301 같은 DTC 문자열이 CAN frame 안에서 2bytes 인코딩 구조, 계통별 분류 및 디코딩 방식 정리"
tags: [차량 SW, OBD-II, DTC, CAN, 진단]
# toc: false
series: "차량 SW 개념 노트" 
---

## 들어가며 

> **💡 한 줄 요약**
> OBD-II DTC는 `P0301`과 같은 5자리 문자열로 표현되며, 전송 시에는 **2바이트(16 bit)**로 인코딩된다. 상위 2 bit는 계통(P/C/B/U)을 나타내고, 나머지 14 bit는 4자리의 코드 값을 나타낸다.

## 학습 목적

Step 06에서는 진단기(C++)가 ECU로부터 수신한 DTC 데이터를 `P0301`과 같은 문자열로 변환하는 `decodeDtc()` 함수를 구현한다.

이를 위해 사람이 읽을 수 있는 DTC 문자열과 실제 전송 데이터 간의 변환 규칙을 이해한다.

## DTC 인코딩 구조: 2바이트 → 5자리 문자열

```text
 Byte 0 (High Byte)             Byte 1 (Low Byte)
 15 14 | 13 12 | 11 10 9 8 |  7 6 5 4 | 3 2 1 0
 계통   | 문자 1 | 문자 2    |  문자 3  | 문자 4
 (2 bit)| (0~3) | (Hex)     |  (Hex)   | (Hex)
```

### 계통 분류

상위 2 bit(bit 15~14)는 DTC가 속하는 계통을 나타낸다.

| Bit 15~14 | 계통 | DTC 예시 |
|---|---|---|
| `00` | **P** — Powertrain (엔진, 변속기) | `P0301` |
| `01` | **C** — Chassis (ABS, 조향) | `C0035` |
| `10` | **B** — Body (에어백, 도어) | `B0001` |
| `11` | **U** — Network (CAN 통신 등) | `U0100` |

예를 들어, `0x0301`을 DTC 문자열로 변환하는 과정은 다음과 같다.

```text
0x0301 = 00 00 0011 0000 0001
          P  0   3    0    1

→ P0301
```

### 코드 값의 구성

| 위치 | 의미 |
|---|---|
| 문자 1 | 표준 정의 및 제조사 정의 코드 구분. `0`~`3`의 값을 가지며, 세부 분류는 계통에 따라 달라짐 |
| 문자 2 (P 계통) | 하위 시스템 분류. 예: `3` = 점화 및 실화(Misfire) 관련 |
| 문자 3~4 | 개별 장애 식별. 예: `P0300` = 무작위·다중 실린더 실화, `P0301` = 1번 실린더 실화 |

## OBD-II Service 03 응답 구조 (CAN)

OBD-II Service 03의 응답 데이터는 Positive Response SID, DTC 개수 및 DTC 데이터로 구성된다.

```text
43  02  01 33  C1 23
│   │   └DTC1┘ └DTC2┘
│   └ DTC 개수
└ Positive Response SID (0x03 + 0x40)
```

- 각 DTC는 High Byte가 먼저 전송되는 **Big-endian** 방식으로 표현된다. 
- UDS Service 0x19에서는 DTC를 **3바이트**로 처리한다. SAE J2012 기반 DTC 형식에서는 2바이트의 기본 DTC와 1바이트의 Failure Type Byte로 구성된다. Step U3에서 OBD-II Service 03과 비교한다.

## Q&A

### Q1. `0xC123`을 DTC 문자열로 변환하면?

- `0xC1` = `1100 0001`
  - 상위 2 bit `11`: **U** (Network 계통)
  - 다음 2 bit `00`: `0`
  - 하위 4 bit `0001`: `1`
- `0x23`
  - 상위 4 bit: `2`
  - 하위 4 bit: `3`

따라서 변환 결과는 **`U0123`**이다.


### Q2. `43 02 01 33 C1 23`의 응답 데이터를 해석하면?

- `43`: Service 03의 Positive Response SID
- `02`: DTC 개수 (2개)
- `01 33`: `P0133`
- `C1 23`: `U0123`

CAN 기반 OBD-II Service 03 응답에는 DTC 개수가 명시되어 있으므로, 해당 개수만큼 DTC 데이터를 읽는다.

### Q3. `0x0000`은 `P0000`으로 해석해야 하는가?

- DTC 변환 규칙을 적용하면 `P0000`이지만, 실제 장애를 나타내는 DTC로 사용하지 않는다.
- CAN 이전의 OBD-II 통신 방식에서는 메시지의 빈 영역을 채우기 위해 `00 00`을 사용하였으며, 이를 DTC가 없는 것으로 해석하였다.
- CAN 기반 OBD-II Service 03 응답에는 DTC 개수가 명시되어 있으므로, 해당 개수에 포함되지 않는 Padding 데이터는 DTC로 해석하지 않는다.

이는 Step 07의 `decodeDtcList()` 함수 설계에 반영한다.

## 한 문장으로 설명하기

OBD-II DTC는 2바이트 데이터의 상위 2 bit로 계통(P/C/B/U)을, 나머지 14 bit로 4자리의 코드 값을 표현하며, CAN 기반 Service 03 응답에서는 Positive Response SID(`0x43`), DTC 개수, DTC 데이터 순서로 구성된다.

**AUTOSAR Classic 관점**

- **Dem (Diagnostic Event Manager)**: Diagnostic Event와 DTC 간의 매핑 및 DTC 관리
- **Dcm (Diagnostic Communication Manager)**: 진단기 요청에 따라 DTC 데이터를 진단 응답 형식으로 구성하여 전송

## 용어 정리

| 용어 | 설명 |
|---|---|
| DTC (Diagnostic Trouble Code) | ECU가 감지한 장애를 식별하기 위한 진단 장애 코드 |
| Service 03 | 저장된 DTC를 조회하는 OBD-II 진단 서비스. Positive Response SID는 `0x43` |
| Positive Response | 진단 요청이 정상적으로 처리되었음을 나타내는 응답. Positive Response SID는 Request SID에 `0x40`을 더한 값 |
| SAE J2012 / ISO 15031-6 | DTC의 형식 및 정의를 규정하는 표준 |
| Failure Type Byte (FTB) | SAE J2012 기반 3바이트 DTC의 세 번째 바이트로, 단락 및 단선 등 세부 장애 유형을 구분하는 데 사용 |

## 참고 자료

- [Wikipedia: OBD-II PIDs — Service 03 (DTC 형식)](https://en.wikipedia.org/wiki/OBD-II_PIDs#Service_03_-_Show_stored_Diagnostic_Trouble_Codes_(DTCs))
- [SAE J2012: Diagnostic Trouble Code Definitions](https://www.sae.org/standards/content/j2012_201612/)
- [ISO 15031-6: Diagnostic trouble code definitions](https://www.iso.org/standard/66369.html)