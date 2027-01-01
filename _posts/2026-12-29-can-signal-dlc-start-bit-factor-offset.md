---
title: "[CAN] 시그널과 DLC, Start Bit / Length, Factor와 Offset"
date: 2026-12-29 08:50:00 +0900
categories: [차량 SW, TIL]
description: "CAN 메시지의 Signal과 DLC 개념, CAN DB의 시그널 속성(Start Bit, Length, Unit), Factor와 Offset을 활용한 물리값의 정수 인코딩 방식 정리"
tags: [차량 SW, CAN]
series: "CAN 통신 공부 기록"
---

## 1. 시그널 (Signal)

CAN DB에 정의된 메시지 이름은 메시지를 식별하기 위한 명칭이며, 실제 CAN 프레임에 포함되어 전송되지는 않는다.

**Signal(시그널)**은 CAN 메시지의 Data 영역에 포함되는 개별 정보의 단위를 의미한다.

| 메시지 | 시그널 (예시) | 물리값 (예시) |
|---|---|---|
| 0x123 Battery_Status | 배터리 전압 | 5 V |
| 0x123 Battery_Status | 최대 허용 전류 | 10 A |
| 0x123 Battery_Status | 배터리 용량 | 300 Wh |
| 0x500 Engine_Status | 최대 RPM, 현재 RPM, 엔진 온도 | ... |

각 시그널의 값은 CAN DB에 정의된 인코딩 규칙에 따라 CAN 메시지의 Data 영역에 배치되어 전송된다.

## 2. DLC (Data Length Code)

Classical CAN 프레임의 Data 영역은 0~8바이트의 가변 길이를 가진다.

**DLC(Data Length Code)**는 CAN 프레임의 데이터 길이를 나타내는 4비트 필드다.

```text
| ID | ... | DLC (4 bits) | Data (0~8 Bytes) | ... |
```

Classical CAN에서 DLC 값이 0~8인 경우 해당 값은 실제 Data 영역의 바이트 수와 일치한다.

메시지별 데이터 길이는 CAN DB에 정의된다.

| ID | 메시지 | 데이터 길이 | 송신 ECU | 수신 ECU |
|---|---|---|---|---|
| 0x123 | Battery_Status | 4 Bytes | BMS | 엔진 ECU, 에어백 ECU |

위와 같이 정의된 경우 BMS는 메시지 ID `0x123`, DLC `4`, Data 4바이트로 구성된 CAN 프레임을 전송한다.

## 3. 시그널 레이아웃: Start Bit와 Length

수신 ECU가 CAN 메시지의 Data 영역을 수신하더라도, 각 시그널의 위치와 크기를 알지 못하면 데이터를 올바르게 해석할 수 없다.

따라서 CAN DB에는 각 시그널의 시작 위치와 데이터 크기를 비트 단위로 정의한다.

다음은 4바이트(32비트) 크기의 `Battery_Status` 메시지에 대한 시그널 레이아웃 예시다.

이 예시는 Intel(Little Endian) 방식의 시그널 배치를 기준으로 한다.

```text
          Bit 7  6    5    4    3    2    1    0
Byte 0 :   [C]  [V]  [V]  [V]  [V]  [V]  [V]  [V]
Byte 1 :   [Q]  [Q]  [C]  [C]  [C]  [C]  [C]  [C]
Byte 2 :   [Q]  [Q]  [Q]  [Q]  [Q]  [Q]  [Q]  [Q]
Byte 3 :   [Q]  [Q]  [Q]  [Q]  [Q]  [Q]  [Q]  [Q]

V : Battery Voltage  (Bit  0 ~  6,  7 bits)
C : Maximum Current  (Bit  7 ~ 13,  7 bits)
Q : Battery Capacity (Bit 14 ~ 31, 18 bits)
```

**CAN DB의 시그널 속성**

| 시그널 | Start Bit | Length (bits) | Unit | Factor | Offset | Comment |
|---|---|---|---|---|---|---|
| 배터리 전압 | 0 | 7 | V | | | (선택) |
| 최대 허용 전류 | 7 | 7 | A | | | |
| 배터리 용량 | 14 | 18 | Wh | | | |

- **Start Bit**: Data 영역에서 시그널의 시작 위치를 나타내는 비트 번호
- **Length**: 시그널이 차지하는 데이터 크기 (비트 단위)
- **Unit**: 시그널이 나타내는 물리값의 단위
- **Comment**: 시그널의 의미 및 사용 목적에 대한 추가 설명 (선택 사항)

Start Bit의 해석과 시그널의 비트 배치 방식은 Byte Order(Intel 또는 Motorola)에 따라 달라질 수 있으므로, 실제 데이터를 인코딩하거나 디코딩할 때는 Byte Order도 함께 확인해야 한다.

### 시그널의 송수신 과정

```text
[BMS: 송신 ECU]

CAN DB에서 메시지 정의 확인
  - Message ID: 0x123
  - DLC: 4

        ↓

Start Bit와 Length에 따라 각 시그널을 Data 영역에 배치
        ↓
CAN 프레임 전송


[에어백 ECU: 수신 ECU]

CAN 프레임 수신
        ↓
Message ID 0x123에 해당하는 Battery_Status 메시지 식별
        ↓
Start Bit와 Length를 기준으로 각 시그널 추출
        ↓
시그널별 데이터 해석
```

### 정리: CAN DB에 정의되는 정보

| 구분 | 주요 정보 |
|---|---|
| 메시지 (Message) | ID, 이름, 데이터 길이, 송신 ECU, 수신 ECU, 전송 주기 등 |
| 시그널 (Signal) | 이름, Start Bit, Length, Byte Order, Signed/Unsigned, Unit, Factor, Offset, Comment 등 |

## 4. Factor와 Offset

### 실수형 데이터 전송의 한계

12.4 V와 같은 물리값을 일반적인 32비트 `float` 형식으로 전송하면 하나의 시그널에 4바이트가 필요하다.

Classical CAN의 최대 데이터 길이는 8바이트이므로, 하나의 CAN 프레임에는 이러한 시그널을 최대 2개까지 포함할 수 있다.

전송해야 하는 시그널의 수가 증가하면 필요한 CAN 메시지의 수도 증가할 수 있으며, 이는 Bus Load 증가로 이어질 수 있다.

### Factor와 Offset을 활용한 정수 인코딩

물리값을 일정한 해상도의 정수값으로 변환하면 데이터 표현에 필요한 비트 수를 줄일 수 있다.

```text
송신 ECU (Encoding):

Raw Value = (Physical Value - Offset) / Factor

수신 ECU (Decoding):

Physical Value = Raw Value × Factor + Offset
```

| 항목 | 의미 |
|---|---|
| Physical Value | 실제 물리값 |
| Raw Value | CAN 메시지에 포함되는 인코딩된 정수값 |
| Factor | Raw Value와 Physical Value 간의 변환 계수 |
| Offset | Physical Value 변환 시 적용하는 보정값 |

Factor와 Offset은 시그널별로 CAN DB에 정의되며, 송신 ECU와 수신 ECU는 동일한 변환 규칙을 사용한다.

정수 인코딩 과정에서 소수점이 발생하는 경우에는 정의된 반올림 또는 절삭 규칙을 적용한다.

이하의 예시는 양수 Factor와 Unsigned Raw Value를 기준으로 한다.

### 활용 1: 소수점이 포함된 물리값 전송

배터리 전압 12.4 V를 Factor `0.1`, Offset `0`으로 인코딩하는 경우를 가정한다.

```text
Physical Value : 12.4 V
Factor         : 0.1
Offset         : 0

Encoding:
Raw Value = (12.4 - 0) / 0.1
          = 124

Decoding:
Physical Value = 124 × 0.1 + 0
               = 12.4 V
```

Raw Value `124`는 7비트 Unsigned 정수로 표현할 수 있다.

따라서 해당 값은 32비트 실수형 데이터 대신 7비트 정수형 데이터로 전송할 수 있다.

다만 Factor는 표현 가능한 물리값의 최소 변화 단위인 **해상도(Resolution)**를 결정한다.

다음은 소수점 이하를 절삭하는 경우의 예시다.

| 물리값 | Factor | Raw Value | 복원된 물리값 | Raw Value 표현에 필요한 비트 수 |
|---|---|---|---|---|
| 12.43 | 0.1 | 124.3 → 124 | 12.4 | 7비트 |
| 12.43 | 0.01 | 1243 | 12.43 | 11비트 |

Factor가 `0.1`인 경우 0.03의 양자화 오차(Quantization Error)가 발생한다.

동일한 물리값 범위를 표현하는 경우 Factor를 작게 설정할수록 해상도가 높아지지만, 더 많은 비트가 필요할 수 있다.

### 활용 2: 큰 물리값 전송

물리값 152,000을 Factor `1000`, Offset `0`으로 인코딩하는 경우를 가정한다.

```text
Physical Value : 152000
Factor         : 1000
Offset         : 0

Encoding:
Raw Value = 152000 / 1000
          = 152

Decoding:
Physical Value = 152 × 1000
               = 152000
```

Raw Value `152`는 8비트 Unsigned 정수로 표현할 수 있다.

| Factor | Raw Value | Raw Value 표현에 필요한 비트 수 | 해상도 |
|---|---|---|---|
| 1 | 152000 | 18비트 | 1 |
| 1000 | 152 | 8비트 | 1000 |
| 100 | 1520 | 11비트 | 100 |

Factor가 `1000`인 경우 물리값을 1000 단위로 표현하므로, 절삭 방식을 적용하면 152,200은 152,000으로 복원된다.

Factor가 `100`인 경우에는 152,200을 정확하게 표현할 수 있다.

### 활용 3: 음수 물리값 전송 (Offset 활용)

Offset을 음수로 설정하면 음수 범위를 포함하는 물리값을 Unsigned Raw Value로 표현할 수 있다.

다음과 같은 시그널을 가정한다.

| 항목 | 설정값 |
|---|---|
| Physical Value 범위 | -300000 ~ +300000 |
| Factor | 1000 |
| Offset | -300000 |
| 전송할 물리값 | -152000 |

```text
Encoding:

Raw Value = (-152000 - (-300000)) / 1000
          = 148000 / 1000
          = 148

Decoding:

Physical Value = 148 × 1000 + (-300000)
               = -152000
```

정의된 물리값 범위에 대응하는 Raw Value의 범위는 다음과 같다.

```text
Minimum Raw Value = (-300000 - (-300000)) / 1000
                  = 0

Maximum Raw Value = (300000 - (-300000)) / 1000
                  = 600

Required Bits = 10 bits
```

9비트 Unsigned 정수의 최대값은 511이고, 10비트 Unsigned 정수의 최대값은 1023이므로 해당 물리값 범위를 표현하려면 최소 10비트가 필요하다.

음수 물리값은 Offset을 활용하는 방식뿐 아니라 Signed Raw Value를 사용하는 방식으로도 표현할 수 있다.

### Factor 선정 기준

동일한 물리값 범위를 표현하는 경우 Factor에 따라 해상도와 필요한 데이터 크기가 달라진다.

| 구분 | Factor가 작은 경우 | Factor가 큰 경우 |
|---|---|---|
| 해상도 | 높음 | 낮음 |
| 표현 가능한 최소 변화 단위 | 작음 | 큼 |
| 양자화 오차 | 상대적으로 작음 | 상대적으로 큼 |
| 필요한 Raw Value 범위 | 넓음 | 좁음 |
| 필요한 비트 수 | 증가할 수 있음 | 감소할 수 있음 |

시그널의 Factor와 Length는 다음 사항을 고려하여 결정해야 한다.

- 표현해야 하는 물리값의 전체 범위
- 시스템에서 요구하는 데이터 해상도
- 허용 가능한 양자화 오차
- CAN 메시지에서 사용할 수 있는 비트 수

특정 물리값 하나를 표현하는 데 필요한 비트 수와 실제 시그널에 할당해야 하는 비트 수는 다를 수 있다. 실제 시그널의 Length는 정의된 전체 물리값 범위를 기준으로 결정해야 한다.

> **💡 한 줄 요약**
>
> CAN 메시지의 Data 영역에는 여러 시그널이 포함되며, DLC는 데이터 길이를 나타낸다. 각 시그널은 CAN DB에 정의된 Start Bit, Length 및 Byte Order를 기반으로 배치되고 해석된다. Factor와 Offset을 활용하면 물리값을 정수형 Raw Value로 변환하여 데이터 크기를 줄일 수 있으며, 시그널 설계 시에는 표현 범위, 해상도, 양자화 오차 및 필요한 비트 수를 함께 고려해야 한다.

## 참고 자료

- 인프런: CAN 통신 - 자동차 신입이 알아야 할 모든 것