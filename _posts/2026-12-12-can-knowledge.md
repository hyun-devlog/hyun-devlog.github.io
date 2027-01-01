---
title: "[CAN] CAN과 전반적인 지식"
date: 2026-12-12 15:31:00 +0900
categories: [차량 SW, TIL]
description: "CAN 통신과 전반적인 지식"
tags: [차량 SW, CAN]
series: "CAN 통신 공부 기록"
---

## CAN 통신 기초 

### 1. Bus Topology와 Bus Off

CAN은 **버스형 토폴로지**이며 항상 **브로드캐스트** 방식으로 통신한다. 

**단점**: 제어기 하나가 고장 나서 이상한 메시지를 계속 보내면, 정상인 제어기들끼리도 통신할 수 없게 된다.
**해결**: **Bus Off** 기능 

- 각 제어기는 송신/수신 에러 횟수를 센다. (TEC: 송신 에러 카운터, REC: 수신 에러 카운터)
- 에러가 쌓이면 상태가 바뀌고, 심하면 **스스로 버스에서 빠진다**.

| 상태 | 조건 | 동작 |
|---|---|---|
| Error Active | 정상 | 정상 통신 |
| Error Passive | TEC 또는 REC > 127 | 통신은 하지만 에러를 알리는 동작이 제한됨 |
| **Bus Off** | TEC > 255 | **송신 중단** → 다른 제어기의 통신을 방해하지 않음 |

### 2. 물리 계층 

**커넥터**
- D-Sub 9핀 커넥터를 쓰며, 핀 배치 규칙도 표준을 따른다.
- **CAN_H: 7번 핀**, **CAN_L: 2번 핀**
- (차량의 진단 포트인 OBD-II 16핀에서는 CAN_H 6번, CAN_L 14번)

**종단 저항**
- 버스 **양 끝에 120Ω 저항**을 하나씩 단다.
- 목적: 선 끝에서 신호가 되돌아오는 **반사파 때문에 생기는 신호 왜곡을 방지**
- 120Ω 저항이 내장된 커넥터를 쓰기도 한다.

> 💡 저항 2개가 병렬로 연결되므로, CAN_H와 CAN_L 사이를 측정하면 **약 60Ω**이 나와야 정상이다.

**Dominant와 Recessive**

CAN_H와 CAN_L의 **전압 차이**로 0과 1을 구분한다. (차동 신호 → **노이즈에 강함**)

| 논리값 | 이름 | CAN_H - CAN_L (수신 판단 기준) | 일반적인 값 |
|---|---|---|---|
| 0 | **Dominant** (우세) | 0.9V 이상 | 약 2V (CAN_H 3.5V, CAN_L 1.5V) |
| 1 | Recessive (열세) | 0.5V 이하 | 약 0V (둘 다 2.5V) |

- **Dominant > Recessive**: 여러 제어기가 동시에 다른 값을 보내면 **버스에는 0(Dominant)이 남는다**.
- 이 성질 덕분에 **ID가 적은 메시지가 우선권**을 가진다. (중재, Arbitration)

### 3. CAN Controller와 CAN Transceiver

```
+-------- MCU ----------+           
|   제어 SW              |        TX         +----------------+    CAN_H
|     |                 | ----------------> |      CAN       |  ===========
|  CAN Controller       | <---------------- |  Transceiver   |  ===========
|   (Peripheral)        |        RX         +----------------+    CAN_L
+-----------------------+
  0 / 3.3V (또는 5V) 신호                       실제 버스 전압 출력
```

| 구성 | 위치 | 역할 | 계층 |
|---|---|---|---|
| **CAN Controller** | MCU 내부 Peripheral | 메시지의 **값**(ID, 데이터 등)을 처리 | Data Link Layer |
| **CAN Transceiver** | MCU 외부 칩 (**반드시 필요**) | MCU 핀의 0/1 신호를 버스 **전압**으로 변환 | Physical Layer |

- **TX**: Controller → Transceiver (보낼 데이터 전달)
- **RX**: Transceiver → Controller (받은 데이터 전달)
- MCU 핀 전압을 1 = 5V(또는 3V), 0 = 0V라서 그대로는 CAN 버스에 쓸 수 없다. 그래서 Transceiver가 필요하다.

**동작 모드**

| 모드 | 송신(TX) | 수신(RX) |
|---|---|---|
| Normal | O | O |
| Listen Only | X | O |
| Sleep | X | X |

### 4. 통신 속도 (Baud Rate)

- 단위: **bps** (bit per second)
- 버스의 **모든 제어기는 같은 Baud Rate**를 써야 한다.
- OEM이 Baud Rate를 정해 **CAN DB**에 명시한다.

| 종류 | 최대 속도 | 표준 |
|---|---|---|
| Low-Speed CAN (Fault-Tolerant) | 125 kbps | ISO 11898-3 |
| High-Speed CAN | 1 Mbps | ISO 11898-2 |
| CAN FD (Flexible Data-Rate) | 데이터 구간 최대 약 8 Mbps | ISO 11898-1 |

**속도와 선 길이**: 속도가 빠를수록 **선 길이는 짧아야** 한다.

| 속도 | 최대 선 길이 (참고 값) |
|---|---|
| 1 Mbps | 40 m |
| 500 kbps | 100 m |
| 125 kbps | 500 m |

### 5. Bit Timing 

**Timing Quantum (tq)**: 비트 시간을 나누는 **가장 작은 시간 단위** (MCU 클럭을 분주해서 만듦)

한 비트는 여러 개의 tq로 구성된다.

```
|<--------------------------- 1 Bit Time ----------------------------->|
| Sync |                TSEG1                   |       TSEG2          |
| 1 tq |    (Prop_Seg + Phase_Seg1)             |   (Phase_Seg2)       |

                                                |
                                            Sampling Point
```

| 용어 | 설명 |
|---|---|
| Sync Segment | 비트의 시작. 신호가 바뀌는 엣지가 여기 오기를 기대함 (1 tq 고정) |
| TSEG1 (Time Segment 1) | 신호 전달 지연을 보상하는 구간. 필요하면 **늘어남** |
| TSEG2 (Time Segment 2) | Sampling Point 이후 구간. 필요하면 **줄어듦** |
| **Sampling Point** | 비트가 0인지 1인지 **판단하는 지점** (비트 시간 대비 %, 보통 75~87.5%) |
| SJW (Synchronization Jump Width) | 한 번에 늘리거나 줄일 수 있는 **최대 tq 수** |

**재동기화 (Resynchronization)** : 제어기마다 클럭이 조금씩 달라서 비트 시간을 맞춰야 한다. 
- 상대(송신 제어기)가 **느려서** 엣지가 늦게 오면 → **TSEG1을 늘림**
- 상대가 **빨라서** 엣지가 일찍 오면 → **TSEG2를 줄임**
- 늘리고 줄이는 양은 최대 **SJW**까지 

**Sampling Point 계산**

```
Sampling Point(%) = (1 + TSEG1) / (1 + TSEG1 + TSEG2) x 100
예) TSEG1 = 13 tq, TSEG2 = 2 tq → 14 / 16 = 87.5%
```

> 💡 Sampling Point는 OEM이 Spec으로 정해 준다. CAN 시뮬레이션 Tool을 쓸 때도 **Baud Rate와 Sampling Point를 함께** 맞춰야 정상적으로 통신된다. 

### ACK 

- 메시지를 **정상적으로 받은 제어기가** ACK Slot(**1 bit**)에 Dominant(0)을 보낸다.
- 송신자는 이를 보고 **적어도 하나의 제어기가 제대로 받았음**을 확인한다. 


> **💡 한 줄 요약**
> CAN은 120Ω 종단 저항을 단 2선 버스에서 전압 차(Dominant/Recessive)로 데이터를 보내는 통신으로, MCU의 CAN Controller와 외부 Transceiver가 함께 동작하고, 모든 제어기가 같은 Baud Rate와 Sampling Point로 비트를 맞춰 통신한다.

## 참고 자료

- 인프런: CAN 통신 - 자동차 신입이 알아야 할 모든 것