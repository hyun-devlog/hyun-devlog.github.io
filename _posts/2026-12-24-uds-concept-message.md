---
title: "[UDS] UDS의 기본 개념과 메시지 구조 (SID, Response, NRC, Suppress 비트)"
date: 2026-12-24 08:50:00 +0900
categories: [차량 SW, TIL]
description: "UDS의 Request/Response 구조, 서비스와 SID, Physical 및 Functional Addressing, Positive/Negative Response와 NRC, Suppress Positive Response 비트의 동작 원리 정리"
tags: [차량 SW, UDS, CAN]
series: "UDS 진단통신"
---

## UDS의 기본 동작: Request / Response

UDS(Unified Diagnostic Services)는 ISO 14229에서 정의하는 차량 진단 통신 프로토콜로, 기본적으로 요청(Request)과 응답(Response) 구조를 기반으로 동작한다.

```text
Tester                              ECU
   |                                |
   |----------- Request ----------> |
   |                                | Process Request
   |<---------- Response -----------|
   |                                |
```

- 진단기(Tester)는 ECU에 수행할 진단 서비스를 요청한다.
- ECU는 수신한 요청을 해석하고, 해당 서비스의 처리 조건에 따라 동작을 수행한 후 처리 결과를 응답한다.

## 서비스와 SID

ISO 14229에서는 개별 진단 기능을 **서비스(Service)**라고 정의한다.

각 서비스는 고유한 식별자인 **SID(Service Identifier)**를 가지며, SID는 1바이트 크기의 값으로 일반적으로 16진수로 표현한다.

| SID | 서비스 | 설명 |
|---|---|---|
| `0x10` | DiagnosticSessionControl | 진단 세션 변경 |
| `0x11` | ECUReset | ECU 리셋 |
| `0x14` | ClearDiagnosticInformation | DTC 및 관련 진단 정보 삭제 |
| `0x19` | ReadDTCInformation | DTC 및 관련 진단 정보 조회 |
| `0x22` | ReadDataByIdentifier | DID(Data Identifier) 기반 데이터 읽기 |
| `0x27` | SecurityAccess | 보안 접근 권한 획득 |
| `0x28` | CommunicationControl | ECU의 메시지 송수신 제어 |
| `0x2E` | WriteDataByIdentifier | DID 기반 데이터 쓰기 |
| `0x31` | RoutineControl | 사전에 정의된 루틴 실행 및 제어 |
| `0x34` / `0x36` / `0x37` | RequestDownload / TransferData / RequestTransferExit | 다운로드 요청, 데이터 전송 및 전송 종료 |
| `0x3E` | TesterPresent | 진단기의 연결 상태 유지 및 진단 세션 타임아웃 방지 |
| `0x85` | ControlDTCSetting | DTC 상태 갱신 제어 |

> **16진수 표기**
>
> `0x`는 해당 값이 16진수임을 나타내는 접두사다.
>
> - `0x10` = 1 × 16 + 0 = 16
> - `0x11` = 1 × 16 + 1 = 17
> - `0x27` = 2 × 16 + 7 = 39

### SID가 0x10부터 할당되는 이유

- `0x00 ~ 0x0F` 범위는 ISO 15031-5 등의 배출가스 관련 OBD 진단 서비스와의 구분을 위해 UDS 요청 서비스에 할당하지 않는다.
- UDS와 기존 OBD 진단 서비스는 메시지 내 서비스 식별자 위치가 동일하므로, 서비스 식별자 범위를 구분하여 충돌을 방지한다.

### SID의 위치

UDS 요청 메시지의 첫 번째 바이트에는 SID가 위치한다.

```text
+--------+-----------------------+
|  SID   | Service Parameters    |
+--------+-----------------------+
| 1 byte | Variable Length       |
+--------+-----------------------+
```

SID 이후의 데이터 구성은 각 서비스의 요청 메시지 형식에 따라 달라진다.

## 진단 대상 지정: Physical / Functional Addressing

CAN은 버스에 연결된 노드가 전송된 프레임을 수신할 수 있는 브로드캐스트 기반의 통신 방식이다.

UDS on CAN에서는 ISO-TP의 주소 지정 방식과 CAN ID 매핑을 기반으로 진단 요청의 대상을 구분한다.

일반적으로 OEM은 차량의 진단 통신 사양을 정의할 때 ECU별 요청 및 응답 CAN ID와 Functional 요청에 사용할 CAN ID를 지정한다.

| CAN ID (예시) | 용도 | 주소 지정 방식 |
|---|---|---|
| `0x004` | 조향 ECU에 대한 진단 요청 | Physical |
| `0x005` | 제동 ECU에 대한 진단 요청 | Physical |
| `0x006` | 지정된 ECU 그룹에 대한 진단 요청 | Functional |

| 주소 지정 방식 | 요청 대상 | 활용 예시 |
|---|---|---|
| **Physical Addressing** | 특정 ECU 하나 (1:1) | 조향 ECU의 특정 데이터 조회 |
| **Functional Addressing** | 해당 Functional 주소를 지원하는 ECU 그룹 (1:N) | 여러 ECU에 TesterPresent 요청 전송 |

```text
Physical Request (CAN ID: 0x004)

Tester
   |
   +----> Steering ECU  : Accept
   +----> Brake ECU     : Ignore
   +----> Lamp ECU      : Ignore


Functional Request (CAN ID: 0x006)

Tester
   |
   +----> Steering ECU  : Accept
   +----> Brake ECU     : Accept
   +----> Lamp ECU      : Accept
```

Functional Addressing은 모든 ECU가 반드시 요청을 처리한다는 의미가 아니다. 해당 Functional 주소를 지원하고, 요청된 서비스의 처리 조건을 충족하는 ECU가 요청을 처리한다.

> 11비트 CAN ID 기반의 OBD 진단 통신에서는 일반적으로 다음과 같은 CAN ID를 사용한다.
>
> - Functional Request: `0x7DF`
> - Physical Request: `0x7E0 ~ 0x7E7`
> - Physical Response: `0x7E8 ~ 0x7EF`
>
> 실제 차량의 UDS 진단 통신에 사용되는 CAN ID는 OEM 및 ECU별 진단 통신 사양에 따라 달라질 수 있다.

## ECU의 진단 요청 수신 처리

조향 ECU를 개발한다고 가정하고, 진단 요청의 주소 지정 방식과 SID를 기반으로 서비스를 분기하는 과정을 살펴본다.

```c
#define DIAG_REQ_PHYS_STEERING   0x004u
#define DIAG_REQ_FUNCTIONAL      0x006u

void Diag_RequestParsing(uint32_t id,
                         const uint8_t *rxData,
                         uint16_t length)
{
    /* 1. 진단 요청 주소 확인 */
    if (id != DIAG_REQ_PHYS_STEERING &&
        id != DIAG_REQ_FUNCTIONAL)
    {
        return;
    }

    /* 2. UDS 메시지 유효성 확인 */
    if (rxData == NULL || length == 0u)
    {
        return;
    }

    /* 3. SID 기반 서비스 분기 */
    uint8_t sid = rxData[0];

    switch (sid)
    {
        case 0x10:
            Diag_SessionControl(rxData);
            break;

        case 0x11:
            Diag_EcuReset(rxData);
            break;

        case 0x22:
            Diag_ReadDataById(rxData);
            break;

        default:
            /* serviceNotSupported */
            if (id == DIAG_REQ_PHYS_STEERING)
            {
                Diag_SendNegative(sid, 0x11);
            }
            break;
    }
}
```

진단 요청의 처리 과정은 다음과 같다.

1. 요청의 CAN ID를 기반으로 해당 ECU가 처리할 진단 요청인지 확인한다.
2. 수신한 UDS 메시지의 유효성을 확인한다.
3. 메시지의 첫 번째 바이트에서 SID를 추출한다.
4. SID에 대응하는 서비스 처리 함수로 요청을 전달한다.
5. 지원하지 않는 서비스에 대해서는 주소 지정 방식에 따라 Negative Response를 전송하거나 응답을 생략한다.

> 위 코드는 서비스 분기 구조를 설명하기 위해 단순화한 예시다.
>
> `rxData`는 ISO-TP 계층에서 PCI 제거 및 메시지 재조립을 완료한 UDS Payload를 가정한다. 실제 구현에서는 서비스별 메시지 길이, 진단 세션, 보안 접근 권한 및 주소 지정 방식에 따른 처리 조건 등을 추가로 검증해야 한다.

## 응답: Positive Response / Negative Response

ECU는 진단 요청의 처리 결과를 Positive Response 또는 Negative Response로 전달한다.

다만 주소 지정 방식, 응답 억제 설정 및 서비스별 처리 규칙에 따라 응답이 생략될 수 있다.

| 응답 유형 | 응답 조건 | 메시지 형식 |
|---|---|---|
| **Positive Response** | 요청을 정상적으로 처리한 경우 | `[SID + 0x40] [Response Parameters ...]` |
| **Negative Response** | 요청을 정상적으로 처리할 수 없거나 추가 처리 시간이 필요한 경우 | `[0x7F] [Request SID] [NRC]` |

### 예시: ReadDataByIdentifier (`0x22`)

| 처리 결과 | 응답 메시지 | 해석 |
|---|---|---|
| Positive Response | `62 F1 90 ...` | `0x22 + 0x40 = 0x62`, 요청한 DID의 데이터 반환 |
| Negative Response | `7F 22 11` | `0x22` 서비스에 대한 Negative Response, NRC는 `0x11` |

Negative Response를 통해 진단기는 요청을 처리할 수 없는 원인이나 ECU의 처리 상태를 확인할 수 있다.

응답이 수신되지 않는 경우에는 진단 타임아웃과 응답 억제 조건 등을 고려하여 통신 상태를 판단해야 한다.

### NRC (Negative Response Code)

**NRC(Negative Response Code)**는 ECU가 진단 요청을 정상적으로 처리할 수 없는 원인 또는 추가 처리 시간이 필요한 상태를 나타내는 코드다.

ISO 14229에서는 다양한 요청 처리 조건에 대응하는 NRC를 정의한다.

| NRC | 이름 | 의미 |
|---|---|---|
| `0x10` | generalReject | 다른 구체적인 NRC를 적용하기 어려운 경우 요청 거부 |
| `0x11` | serviceNotSupported | 요청한 서비스를 지원하지 않음 |
| `0x12` | subFunctionNotSupported | 요청한 Sub-function을 지원하지 않음 |
| `0x13` | incorrectMessageLengthOrInvalidFormat | 요청 메시지의 길이 또는 형식이 올바르지 않음 |
| `0x22` | conditionsNotCorrect | 서비스 실행에 필요한 조건을 충족하지 않음 |
| `0x24` | requestSequenceError | 정의된 서비스 요청 순서를 충족하지 않음 |
| `0x31` | requestOutOfRange | 요청한 파라미터가 지원 범위 또는 허용 범위를 벗어남 |
| `0x33` | securityAccessDenied | 서비스 실행에 필요한 보안 접근 권한을 충족하지 않음 |
| `0x78` | requestCorrectlyReceived-ResponsePending | 요청을 정상적으로 수신하였으나 처리가 완료되지 않아 추가 응답 시간이 필요함 |
| `0x7F` | serviceNotSupportedInActiveSession | 현재 활성화된 진단 세션에서 해당 서비스를 지원하지 않음 |

예를 들어 `7F 22 11` 응답을 수신한 경우 다음과 같이 해석할 수 있다.

```text
7F : Negative Response SID
22 : Requested Service SID (ReadDataByIdentifier)
11 : NRC (serviceNotSupported)
```

이를 통해 해당 ECU가 `0x22` 서비스를 지원하지 않는다고 응답했음을 확인할 수 있으며, 진단 사양과 실제 서비스 구현의 일치 여부를 검토할 수 있다.

> Negative Response의 첫 번째 바이트인 `0x7F`와 NRC로 사용되는 `0x7F`는 값은 동일하지만, 메시지 내 위치와 의미가 서로 다르다.

## Suppress Positive Response 비트

Functional Addressing을 통해 여러 ECU에 진단 요청을 전송하면, 각 ECU의 응답으로 인해 CAN 버스의 통신 부하가 증가할 수 있다.

Positive Response가 필요하지 않은 경우에는 **Suppress Positive Response Message Indication Bit(SPRMIB)**를 사용하여 정상 응답을 억제할 수 있다.

- 위치: Sub-function 바이트의 최상위 비트(bit 7)
- `0`: Positive Response 전송
- `1`: Positive Response 전송 억제

```text
+--------+----------------------------------+
|  SID   |           Sub-function           |
+--------+----------------------------------+
         | Bit 7 | Bits 6:0                 |
         +-------+--------------------------+
         | SPRMIB| Sub-function Value       |
         +-------+--------------------------+
```

Sub-function 바이트의 하위 7비트는 실제 Sub-function 값을 나타내며, 최상위 비트는 Positive Response의 억제 여부를 나타낸다.

### 예시: ECUReset (`0x11`)

Hard Reset에 해당하는 Sub-function 값은 `0x01`이다.

| 요청 메시지 | SPRMIB | Sub-function | 동작 |
|---|---|---|---|
| `11 01` | `0` | `0x01` | Hard Reset 요청, Positive Response 전송 |
| `11 81` | `1` | `0x01` | Hard Reset 요청, Positive Response 억제 |

```text
0x01 | 0x80 = 0x81
```

ECU는 Sub-function 바이트에서 SPRMIB와 실제 Sub-function 값을 분리하여 해석한다.

```c
uint8_t suppressPositiveResponse = (rxData[1] & 0x80u) != 0u;
uint8_t subFunction = rxData[1] & 0x7Fu;
```

SPRMIB는 Positive Response를 억제하기 위한 비트이며, Negative Response를 직접 억제하지는 않는다.

다만 다음과 같은 응답 처리 규칙을 함께 고려해야 한다.

- Functional Addressing에서는 특정 NRC(`0x11`, `0x12`, `0x31`, `0x7E`, `0x7F`)에 대한 Negative Response가 억제된다.
- ECU가 NRC `0x78`(ResponsePending)을 전송한 경우에는 SPRMIB 설정과 관계없이 최종 응답을 전송해야 한다.

> SPRMIB는 Sub-function 파라미터를 사용하는 서비스에 적용할 수 있으며, Physical Addressing과 Functional Addressing 모두에서 사용할 수 있다.

## 참고: 실제 CAN 프레임에서 SID의 위치

UDS 메시지를 CAN으로 전송할 때는 ISO 15765-2(ISO-TP)에 정의된 전송 프로토콜을 사용한다.

ISO-TP는 UDS Payload에 PCI(Protocol Control Information)를 추가하여 프레임 유형, 메시지 길이 및 전송 제어 정보 등을 표현한다.

다음은 Classical CAN의 Normal Addressing 환경에서 Single Frame으로 UDS 요청을 전송하는 예시다.

```text
UDS Payload:

+------+------+------+
|  22  |  F1  |  90  |
+------+------+------+


CAN Frame Data:

+------+------+------+------+------+------+------+------+
|  03  |  22  |  F1  |  90  |  00  |  00  |  00  |  00  |
+------+------+------+------+------+------+------+------+
  PCI    SID        DID               Padding
```

| 필드 | 값 | 의미 |
|---|---|---|
| PCI | `0x03` | Single Frame, UDS Payload 길이 3바이트 |
| SID | `0x22` | ReadDataByIdentifier |
| DID | `0xF190` | VIN(Vehicle Identification Number) |
| Padding | `00 00 00 00` | CAN 프레임의 나머지 데이터 영역을 채우기 위한 값 |

위 예시에서는 CAN 프레임 데이터의 첫 번째 바이트가 PCI이며, 두 번째 바이트가 SID다.

| 처리 계층 | 데이터 | SID 위치 |
|---|---|---|
| CAN 수신 계층 | `03 22 F1 90 00 00 00 00` | `rxData[1]` |
| ISO-TP 처리 이후 UDS 계층 | `22 F1 90` | `rxData[0]` |

실제 CAN 프레임 내 SID의 위치는 ISO-TP의 주소 지정 방식과 프레임 유형에 따라 달라질 수 있다.

따라서 UDS 서비스 처리 계층에서는 CAN 프레임을 직접 해석하기보다, ISO-TP 계층에서 전달한 UDS Payload를 기반으로 SID를 식별하는 것이 적절하다.

## 정리

| 개념 | 핵심 내용 |
|---|---|
| Request / Response | 진단기의 서비스 요청과 ECU의 처리 결과 응답 |
| Service / SID | 진단 기능 및 해당 기능을 식별하는 1바이트 서비스 식별자 |
| Physical Addressing | 특정 ECU를 대상으로 하는 1:1 진단 요청 |
| Functional Addressing | 지정된 ECU 그룹을 대상으로 하는 1:N 진단 요청 |
| Positive Response | `SID + 0x40`을 기반으로 정상 처리 결과 전달 |
| Negative Response | `0x7F + Request SID + NRC`를 기반으로 요청 처리 상태 및 실패 원인 전달 |
| NRC | 요청 거부 원인 또는 추가 처리 시간이 필요한 상태를 나타내는 코드 |
| SPRMIB | Sub-function의 bit 7을 사용하여 Positive Response 전송 억제 |
| ISO-TP | CAN 환경에서 UDS 메시지의 전송 및 재조립을 담당하는 전송 프로토콜 |

> **💡 한 줄 요약**
>
> UDS는 진단기가 SID로 식별되는 진단 서비스를 요청하고, ECU가 Positive Response 또는 Negative Response를 통해 처리 결과를 전달하는 진단 통신 프로토콜이다. Physical 및 Functional Addressing을 통해 요청 대상을 구분하며, NRC를 통해 요청 처리 상태를 전달하고, SPRMIB를 통해 불필요한 Positive Response를 억제할 수 있다.

## 참고 자료

- 인프런: UDS 진단통신 정복하기
