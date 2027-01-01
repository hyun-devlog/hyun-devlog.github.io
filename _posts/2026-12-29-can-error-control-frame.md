---
title: "[CAN] 에러 처리: Error Active / Passive / Bus Off, Error Frame 및 5가지 에러 유형"
date: 2026-12-29 09:50:00 +0900
categories: [차량 SW, TIL]
description: "CAN의 에러 처리 메커니즘(TEC, REC, 에러 상태 전환), Bit Stuffing과 Active/Passive Error Frame, Bit/Stuff/CRC/ACK/Form Error 및 Bus Off 대응 방식 정리"
tags: [차량 SW, CAN]
series: "CAN 통신 공부 기록"
---

## CAN 에러 처리의 필요성

차량 내 전자제어기의 오작동은 운전자와 탑승자의 안전에 영향을 미칠 수 있으므로, 차량 통신에서는 높은 신뢰성을 확보해야 한다.

CAN은 물리 계층의 노이즈 내성과 데이터 링크 계층의 에러 처리 메커니즘을 통해 통신 신뢰성을 확보한다.

| 구분 | 방식 |
|---|---|
| 에러 발생 방지 | CAN_H와 CAN_L의 전압 차이를 이용하는 차동 신호(Differential Signaling)를 사용하여 공통 모드 노이즈의 영향을 줄임 |
| 에러 감지 및 처리 | 통신 과정에서 발생하는 에러를 감지하고, 에러 발생 빈도에 따라 노드의 통신 참여 상태를 제어함 |

에러 감지, 에러 카운터 관리, 상태 전환 및 Error Frame 전송은 CAN Controller에서 자동으로 수행한다.

SW 개발자는 이러한 하드웨어의 에러 처리 메커니즘을 이해하고, 에러 상태에 따른 시스템 수준의 대응 및 통신 복구 로직을 구현해야 한다.

## 1. CAN 에러 상태

CAN Controller는 에러 발생 이력에 따라 세 가지 에러 상태를 관리한다.

각 상태는 네트워크 전체가 아닌 개별 CAN Controller 단위로 관리된다.

| 상태 | 에러 감지 시 동작 | 특징 |
|---|---|---|
| **Error Active** | Active Error Flag 전송 | 정상적인 통신 참여 상태 |
| **Error Passive** | Passive Error Flag 전송 | 통신 참여는 가능하지만 에러 통보 및 연속 송신에 제한이 적용됨 |
| **Bus Off** | Error Frame을 전송하지 않음 | 버스에서 논리적으로 분리되어 정상적인 통신 참여가 중단됨 |

Error Active는 CAN Controller가 정상적으로 초기화된 이후의 기본 에러 상태다.

Error Passive 상태에서도 메시지의 송수신 및 Arbitration에 참여할 수 있으며, 메시지 ID에 따른 중재 우선순위 자체는 변경되지 않는다.

## 2. 에러 카운터: TEC와 REC

CAN Controller는 송신 및 수신 과정에서 발생하는 에러를 관리하기 위해 두 가지 에러 카운터를 사용한다.

| 카운터 | 명칭 | 역할 |
|---|---|---|
| **TEC** | Transmit Error Counter | 송신 과정에서 발생하는 에러 관리 |
| **REC** | Receive Error Counter | 수신 과정에서 발생하는 에러 관리 |

에러 카운터의 대표적인 증감 규칙은 다음과 같다.

| 상황 | 카운터 변화 |
|---|---|
| 송신 에러 발생 | 일반적으로 TEC +8 |
| 수신 에러 발생 | 일반적으로 REC +1 |
| 정상적인 메시지 송신 | TEC -1 (TEC가 0보다 큰 경우) |
| 정상적인 메시지 수신 | REC 감소 |

에러 카운터는 각 CAN Controller에서 독립적으로 관리한다.

구체적인 증감 규칙에는 에러 발생 조건 및 현재 에러 상태에 따른 예외가 존재한다.

### 에러 상태 전환

```text
                  TEC >= 128 or REC >= 128
+--------------+ --------------------------> +---------------+
| Error Active |                             | Error Passive |
+--------------+ <-------------------------- +---------------+
       ^           TEC < 128 and REC < 128           |
       |                                             | TEC > 255
       |                                             v
       |                                      +---------------+
       +--------------------------------------|    Bus Off    |
              Bus-Off Recovery Complete       +---------------+
```

| 상태 | 판정 조건 |
|---|---|
| Error Active | TEC < 128 및 REC < 128 |
| Error Passive | TEC ≥ 128 또는 REC ≥ 128 (Bus Off 조건 미충족) |
| Bus Off | TEC > 255 |

Error Active 상태에서 TEC 또는 REC가 128 이상이 되면 Error Passive 상태로 전환된다.

이후 정상적인 통신을 통해 TEC와 REC가 모두 128 미만으로 감소하면 Error Active 상태로 복귀한다.

TEC가 255를 초과하면 Bus Off 상태로 전환되며, 규정된 복구 절차를 완료한 이후 Error Active 상태로 복귀할 수 있다.

> Bus Off 상태의 전환 조건은 TEC를 기준으로 한다. REC 증가만으로는 Bus Off 상태에 진입하지 않는다.

## 3. Error Frame

### Bit Stuffing

CAN은 비트 동기화를 유지하기 위해 **Bit Stuffing**을 사용한다.

Classical CAN의 일반적인 Bit Stuffing 적용 구간은 SOF(Start of Frame)부터 CRC Sequence까지다.

- 동일한 논리값의 비트가 5개 연속되면 CAN Controller는 반대 논리값의 비트 1개를 삽입한다.
- 삽입된 비트를 Stuff Bit라고 한다.
- 수신 측 CAN Controller는 Stuff Bit를 제거하여 원래의 데이터를 복원한다.

다음은 11비트 ID `0x081`의 비트열을 이용한 Bit Stuffing 예시다.

```text
Original Bits : 0 0 0 1 0 0 0 0 0 0 1

Bus Bits      : 0 0 0 1 0 0 0 0 0 [1] 0 1
                                   |
                                   +-- Stuff Bit

Decoded Bits  : 0 0 0 1 0 0 0 0 0 0 1
```

위 예시는 Bit Stuffing의 원리를 설명하기 위해 해당 ID 비트열만을 기준으로 구성한 것이다.

실제 CAN 프레임에서는 SOF부터 이어지는 비트열을 기준으로 Stuff Bit의 삽입 위치가 결정된다.

Bit Stuffing이 적용되는 구간에서 동일한 논리값의 비트가 6개 연속으로 검출되면 Stuff Error로 판단한다.

> Bit Stuffing 규칙은 CAN 프레임의 모든 구간에 적용되는 것은 아니다. CRC Delimiter, ACK Field, EOF 및 Error Frame 등에는 별도의 비트 형식이 정의되어 있다.

### Active Error Frame

Error Active 상태의 CAN Controller가 에러를 감지하면 Active Error Flag를 전송한다.

```text
+----------------------+----------------------+
| Active Error Flag    | Error Delimiter      |
+----------------------+----------------------+
| Dominant (0) x 6     | Recessive (1) x 8    |
+----------------------+----------------------+
```

- Active Error Flag는 6개의 연속된 Dominant 비트로 구성된다.
- 정상적인 프레임의 비트 형식을 위반하여 다른 CAN Controller가 에러를 감지하도록 한다.
- Dominant 비트는 Recessive 비트보다 우선하므로 현재 전송 중인 프레임을 무효화할 수 있다.

다른 노드가 에러를 감지하여 추가로 Active Error Flag를 전송하면 여러 Error Flag가 중첩될 수 있다.

따라서 실제 버스에서 관찰되는 연속된 Dominant 비트의 수는 6개보다 많을 수 있다.

### Passive Error Frame

Error Passive 상태의 CAN Controller가 에러를 감지하면 Passive Error Flag를 전송한다.

```text
+----------------------+----------------------+
| Passive Error Flag   | Error Delimiter      |
+----------------------+----------------------+
| Recessive (1) x 6    | Recessive (1) x 8    |
+----------------------+----------------------+
```

Passive Error Flag는 6개의 연속된 Recessive 비트로 구성된다.

그러나 다른 노드가 Dominant 비트를 전송하면 Passive Error Flag의 Recessive 비트가 덮어써질 수 있다.

```text
ECU 2 (Passive) : 1 1 1 1 1 1
ECU 1 (Sender)  : 1 0 1 1 0 1
Bus             : 1 0 1 1 0 1
```

이 경우 Passive Error Flag가 다른 노드에 의해 감지되지 않을 수 있다.

Active Error Flag와 달리 Passive Error Flag는 다른 노드의 정상적인 프레임 전송에 미치는 영향이 제한적이다.

### 에러 상태를 구분하는 이유

특정 CAN Controller에서 에러가 반복적으로 발생하는 경우 해당 노드 또는 관련 통신 경로에 문제가 존재할 가능성이 있다.

CAN은 이러한 노드가 전체 네트워크에 미치는 영향을 제한하기 위해 단계적인 에러 격리(Error Confinement) 메커니즘을 적용한다.

| 상태 | 에러 격리 방식 |
|---|---|
| Error Active | Active Error Flag를 통해 다른 노드에 에러를 전달함 |
| Error Passive | Passive Error Flag를 사용하여 다른 노드의 통신에 미치는 영향을 제한함 |
| Bus Off | 해당 노드의 통신 참여를 중단하여 네트워크에 미치는 영향을 차단함 |

이를 통해 특정 노드에서 반복적으로 발생하는 에러가 전체 CAN 네트워크의 통신 장애로 확산되는 것을 방지한다.

### Error Passive 상태의 송신 제한 (Suspend Transmission)

Error Passive 상태의 CAN Controller가 메시지를 송신한 이후 다음 메시지를 연속해서 송신하려는 경우, 일반적인 Intermission 이후 추가로 8비트 시간 동안 대기해야 한다.

이를 **Suspend Transmission**이라고 한다.

```text
Error Passive ECU:

| Frame Transmission | Intermission | Suspend Transmission |
                           3 bits             8 bits

Error Active ECU:

                     | Intermission | Next Transmission ...
                           3 bits
```

Error Passive 노드가 Suspend Transmission 구간에서 대기하는 동안 다른 노드는 메시지 전송을 시작할 수 있다.

다른 노드가 메시지 전송을 시작하면 Error Passive 노드는 해당 메시지의 수신에 참여할 수 있으며, 이후 버스 접근 조건을 충족하면 다시 Arbitration에 참여할 수 있다.

이러한 송신 제한은 Error Passive 상태의 노드가 연속적으로 버스를 점유하는 것을 제한하기 위한 메커니즘이다.

## 4. Bus Off 대응

CAN Controller는 CAN 프로토콜에 정의된 에러 처리 메커니즘을 하드웨어 수준에서 수행한다.

SW에서는 CAN Controller의 에러 상태를 확인하고, 시스템 요구사항에 따른 대응 및 복구 절차를 구현해야 한다.

| CAN Controller의 역할 | SW 개발자의 역할 |
|---|---|
| CAN 프로토콜 에러 감지 | 에러 상태 및 TEC/REC 모니터링 |
| TEC 및 REC 관리 | Bus Off 상태 감지 및 진단 정보 기록 |
| Error Active / Passive / Bus Off 상태 전환 | 통신 장애에 따른 기능 제한 및 안전 상태 전환 |
| Error Frame 전송 및 Suspend Transmission 처리 | Bus Off 복구 정책 및 통신 재시작 로직 구현 |

CAN Controller의 Bus Off 상태는 상태 레지스터 또는 인터럽트를 통해 확인할 수 있다.

Bus Off 이후의 복구 방식은 CAN Controller의 하드웨어 기능과 ECU별 통신 및 안전 요구사항에 따라 달라진다.

다음은 SW 기반 Bus Off 대응 절차의 예시다.

```text
Bus Off Detection
        |
        v
Communication Fault Handling
        |
        v
Function Limitation / Safe State
        |
        v
Recovery Waiting
        |
        v
CAN Controller Recovery
        |
        v
Communication Recovery Verification
```

1. Bus Off 상태를 감지한다.
2. 통신 장애에 대한 진단 정보를 기록한다.
3. 필요한 경우 통신에 의존하는 기능을 제한하거나 안전 상태로 전환한다.
4. 사전에 정의된 복구 대기 시간을 적용한다.
5. CAN Controller의 Bus Off 복구 절차를 수행한다.
6. 정상적인 통신 복구 여부를 확인한다.

### Bus Off 복구 조건

CAN 프로토콜에서는 Bus Off 복구를 위해 11개의 연속된 Recessive 비트로 구성된 구간을 128회 관찰하는 절차를 정의한다.

CAN Controller에 따라 자동 복구 기능을 제공하거나, SW에서 복구 절차를 시작하도록 구성할 수 있다.

따라서 CAN Controller를 단순히 리셋하는 것만으로 Bus Off 복구 조건을 충족했다고 판단해서는 안 된다.

구체적인 복구 절차는 MCU의 Reference Manual 및 ECU별 진단 사양을 확인해야 한다.

## 5. CAN Controller가 감지하는 5가지 에러 유형

CAN Controller는 다음과 같은 다섯 가지 프로토콜 에러를 감지한다.

| 에러 유형 | 주요 감지 주체 | 설명 |
|---|---|---|
| **Bit Error** | 송신 노드 | 전송한 비트와 실제 버스에서 감지한 비트가 일치하지 않음 |
| **Stuff Error** | 수신 노드 | Bit Stuffing 적용 구간에서 동일한 논리값의 비트가 6개 연속으로 검출됨 |
| **CRC Error** | 수신 노드 | 수신 데이터로 계산한 CRC와 수신한 CRC 값이 일치하지 않음 |
| **ACK Error** | 송신 노드 | ACK Slot에서 Dominant 비트를 감지하지 못함 |
| **Form Error** | 송수신 노드 | 고정된 비트 형식이 정의된 프레임 영역에서 형식 위반이 발생함 |

### Bit Error

CAN Controller는 비트를 전송하는 동시에 실제 버스의 논리 상태를 모니터링한다.

자신이 전송한 비트와 버스에서 감지한 비트가 일치하지 않으면 일반적으로 Bit Error로 판단한다.

다만 다음과 같은 경우에는 비트 불일치를 정상적인 프로토콜 동작으로 처리한다.

| 예외 상황 | 설명 |
|---|---|
| Arbitration | 중재 과정에서 Recessive 비트를 전송했으나 Dominant 비트를 감지한 경우 Arbitration Loss로 처리함 |
| ACK Slot | 송신 노드가 Recessive 비트를 전송하고 수신 노드의 Dominant ACK를 감지한 경우 정상 수신 확인으로 처리함 |
| Passive Error Flag | Passive Error Flag의 Recessive 비트가 다른 노드의 Dominant 비트에 의해 덮어써지는 경우 Bit Error로 처리하지 않음 |

### Stuff Error

Bit Stuffing이 적용되는 프레임 영역에서 동일한 논리값의 비트가 6개 연속으로 검출되는 경우 Stuff Error로 판단한다.

이는 정상적인 Bit Stuffing 규칙을 위반한 상태로, CAN Controller가 자동으로 감지한다.

### CRC Error

**CRC(Cyclic Redundancy Check)**는 데이터 전송 과정에서 발생한 비트 오류를 검출하기 위한 기술이다.

CRC의 기본 목적은 체크섬(Checksum)의 동작 원리를 통해 이해할 수 있다.

```text
Original Data : 10, 20
Checksum      : 10 + 20 = 30

Transmitted Data:

[10] [20] [30]


Normal Reception:

10 + 20 = 30
Calculated Checksum == Received Checksum

Result: OK


Corrupted Reception:

10 + 45 = 55
Calculated Checksum != Received Checksum

Result: Error
```

CRC는 단순한 데이터의 합이 아닌 생성 다항식(Generator Polynomial)을 기반으로 계산하며, 다양한 비트 오류 패턴을 검출할 수 있다.

CAN 프레임에는 CRC Field가 포함되며, CRC 계산 및 비교는 CAN Controller에서 자동으로 수행한다.

### ACK Error

ACK(Acknowledgement)는 CAN 프레임이 하나 이상의 수신 노드에서 정상적으로 수신되었는지를 확인하기 위한 메커니즘이다.

```text
| ... | Data | CRC Sequence | CRC Delimiter | ACK Slot | ACK Delimiter | ... |
```

| 노드 | ACK Slot에서의 동작 |
|---|---|
| 송신 노드 | Recessive 비트(`1`) 전송 |
| 정상적으로 프레임을 수신한 노드 | Dominant 비트(`0`) 전송 |

하나 이상의 수신 노드가 Dominant 비트를 전송하면 버스의 ACK Slot은 Dominant 상태가 된다.

송신 노드는 자신이 Recessive 비트를 전송했더라도 Dominant 비트를 감지하면 정상적인 ACK를 수신한 것으로 판단한다.

반대로 ACK Slot에서 Recessive 비트가 유지되면 ACK Error로 판단한다.

```text
Normal ACK:

Sender   : 1
Receiver : 0
Bus      : 0

Result   : ACK Received


ACK Error:

Sender   : 1
Receiver : -
Bus      : 1

Result   : ACK Error
```

CRC Error를 감지한 수신 노드는 ACK를 전송하지 않으며, 규정된 시점에 Error Flag를 전송한다.

> ACK는 하나 이상의 노드가 CAN 프레임을 정상적으로 수신했음을 의미한다. 특정 ECU가 해당 데이터를 수신했거나 애플리케이션에서 정상적으로 처리했음을 보장하지는 않는다.

#### 수신 노드가 존재하지 않는 경우

CAN 버스에 송신 노드만 연결되어 있거나 다른 노드가 모두 비활성화된 경우, 송신 노드는 정상적인 프레임을 전송하더라도 ACK를 수신할 수 없다.

이러한 상황이 반복되면 TEC가 증가하여 Error Passive 상태로 전환될 수 있다.

다만 Error Passive 상태의 송신 노드가 ACK Error를 감지하고, Passive Error Flag를 전송하는 동안 Dominant 비트를 감지하지 않은 경우에는 TEC를 증가시키지 않는 예외 규칙이 적용된다.

```text
No ACK
   |
   v
ACK Error Repeated
   |
   v
TEC Increase
   |
   v
Error Passive
   |
   v
ACK Error Counter Exception
   |
   v
Remain in Error Passive
```

따라서 다른 에러가 발생하지 않고 ACK Error만 반복되는 해당 조건에서는 Bus Off 상태로 전환되지 않을 수 있다.

이후 정상적인 수신 노드가 연결되어 ACK를 제공하면 성공적인 메시지 전송을 통해 TEC가 감소하고, Error Active 상태로 복귀할 수 있다.

### Form Error

CAN 프레임에는 특정 논리값으로 고정된 비트 영역이 존재한다.

대표적인 예는 다음과 같다.

- CRC Delimiter
- ACK Delimiter
- EOF (End of Frame)

이러한 영역에서 정의된 비트 형식이 위반되면 CAN Controller는 Form Error로 판단한다.

## 6. 실제 MCU에서의 에러 처리 (AURIX 예시)

AURIX의 CAN 모듈은 CAN 프로토콜에 정의된 에러 감지 및 에러 상태 관리 기능을 하드웨어 수준에서 제공한다.

| 구성 요소 | 역할 |
|---|---|
| Error Handling Unit | CAN 프로토콜의 에러 처리 및 상태 관리 |
| TEC, REC | 송신 및 수신 에러 카운터 관리 |
| Bit Stream Processor | CAN 비트열 처리 및 프로토콜 에러 감지 |
| Error Active / Passive / Bus Off | 에러 카운터에 따른 통신 참여 상태 관리 |
| Bus Off Notification | Bus Off 상태를 SW에서 확인할 수 있도록 상태 정보 제공 |

### 관련 레지스터

다음은 M_CAN 계열 CAN Controller의 관련 레지스터 예시다.

| 레지스터 | 명칭 | 역할 |
|---|---|---|
| ECR | Error Counter Register | 현재 TEC 및 REC 값 확인 |
| PSR | Protocol Status Register | CAN 프로토콜의 현재 상태 확인 |
| PSR.BO | Bus Off Status | Bus Off 상태 확인 (`1`: Bus Off, `0`: Bus Off 아님) |

레지스터의 명칭과 세부 비트 구성은 MCU 및 CAN 모듈에 따라 달라질 수 있다.

### SW에서 Bus Off를 감지하는 방법

| 방식 | 설명 |
|---|---|
| Polling | 상태 레지스터의 Bus Off 관련 비트를 주기적으로 확인 |
| Interrupt | Bus Off 상태 전환 시 인터럽트가 발생하도록 설정하여 상태 변화를 감지 |

SW 개발자는 시스템의 응답 시간 요구사항과 실행 구조를 고려하여 적절한 감지 방식을 적용해야 한다.

## 정리

| 개념 | 내용 |
|---|---|
| 에러 유형 | Bit Error, Stuff Error, CRC Error, ACK Error, Form Error |
| 에러 카운터 | TEC(송신 에러 카운터), REC(수신 에러 카운터) |
| Error Active | TEC와 REC가 모두 128 미만인 상태 |
| Error Passive | TEC 또는 REC가 128 이상이며 Bus Off 조건을 충족하지 않은 상태 |
| Bus Off | TEC가 255를 초과하여 정상적인 통신 참여가 중단된 상태 |
| Active Error Flag | 6개의 연속된 Dominant 비트를 통해 에러 전달 |
| Passive Error Flag | 6개의 연속된 Recessive 비트를 사용하며 다른 노드의 통신에 미치는 영향이 제한적임 |
| Error Delimiter | 8개의 연속된 Recessive 비트 |
| Suspend Transmission | Error Passive 송신 노드에 적용되는 추가 8비트 시간의 송신 대기 |
| SW 개발자의 역할 | 에러 상태 모니터링, 진단 정보 기록, Bus Off 대응 및 통신 복구 로직 구현 |

> **💡 한 줄 요약**
>
> CAN Controller는 Bit, Stuff, CRC, ACK 및 Form Error를 자동으로 감지하고, TEC와 REC를 기반으로 Error Active, Error Passive 및 Bus Off 상태를 관리한다. 이러한 에러 격리 메커니즘은 특정 노드의 반복적인 에러가 전체 네트워크에 미치는 영향을 제한하며, SW 개발자는 에러 상태 모니터링과 시스템 수준의 장애 대응 및 통신 복구 로직을 구현해야 한다.

## 참고 자료

- 인프런: CAN 통신 - 자동차 신입이 알아야 할 모든 것