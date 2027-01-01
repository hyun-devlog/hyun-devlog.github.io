---
title: "[UDS] DTC Status Byte (8비트의 의미)"
date: 2026-12-27 08:50:00 +0900
categories: [차량 SW, TIL]
description: "DTC Status Byte를 구성하는 8개 비트(testFailed, pendingDTC, confirmedDTC 등)의 의미와 Operation Cycle 및 ClearDiagnosticInformation에 따른 상태 전이 정리"
tags: [차량 SW, UDS, DTC]
series: "UDS 진단통신"
---

## DTC Status Byte란?

**DTC Status Byte**는 각 DTC의 현재 고장 상태, 진단 테스트 이력 및 경고 표시 요청 상태를 나타내는 1바이트 데이터다.

| DTC | 고장 내용 | Status Byte |
|---|---|---|
| `P0138` | 산소 센서 회로 전압 높음 | 1 Byte |
| `P0137` | 산소 센서 회로 전압 낮음 | 1 Byte |
| ... | ... | 1 Byte |

DTC Status Byte는 DTC별로 독립적으로 관리되며, 각 비트는 서로 다른 진단 상태를 나타낸다.

| Bit | 명칭 | 의미 |
|---|---|---|
| 0 | **testFailed** | 가장 최근에 완료된 진단 테스트 결과가 Fail임 |
| 1 | testFailedThisOperationCycle | 현재 Operation Cycle에서 한 번 이상 Fail이 발생함 |
| 2 | **pendingDTC** | 현재 또는 이전 Operation Cycle에서 발생한 고장이 아직 해소 조건을 충족하지 않음 |
| 3 | **confirmedDTC** | 고장 확정 조건을 충족하여 DTC가 확정된 상태임 |
| 4 | testNotCompletedSinceLastClear | 마지막 DTC 삭제 이후 진단 테스트가 완료되지 않음 |
| 5 | testFailedSinceLastClear | 마지막 DTC 삭제 이후 한 번 이상 Fail이 발생함 |
| 6 | testNotCompletedThisOperationCycle | 현재 Operation Cycle에서 진단 테스트가 완료되지 않음 |
| 7 | warningIndicatorRequested | 해당 DTC에 대한 경고 표시가 요청된 상태임 |

## 주요 용어

### Operation Cycle

ECU는 센서 데이터 및 시스템 상태를 주기적으로 확인하여 고장 여부를 판단한다.

예를 들어 100 ms 주기로 센서 전압을 측정하고, 측정값이 사전에 정의된 임계값을 벗어나는지 확인할 수 있다.

이러한 진단 테스트의 수행 이력과 고장 상태를 관리하기 위해 **Operation Cycle**을 사용한다.

```text
         Cycle Start              Cycle End
              |                       |
              v                       v
--------------+-----------------------+--------------
              | Test  Test  Test      |
              |                       |
              |<-- Operation Cycle -->|
```

- Operation Cycle은 사전에 정의된 시작 조건과 종료 조건을 기준으로 구분되는 진단 상태 관리 단위다.
- 대표적인 예로 이그니션 ON부터 OFF까지의 구간이 있다.
- 각 고장 항목에는 관련 Operation Cycle이 정의되며, 여러 고장 항목이 동일한 Operation Cycle을 공유할 수 있다.
- Operation Cycle의 시작 및 종료 조건은 ECU별 진단 사양에 따라 정의한다.

> Operation Cycle과 진단 테스트의 실행 조건은 서로 다른 개념이다. Operation Cycle이 활성화되어 있더라도 진단 테스트의 실행 조건을 충족하지 않으면 해당 테스트가 수행되지 않을 수 있다.

### Test / Pass / Fail

| 용어 | 의미 | 동작 예시에서의 표기 |
|---|---|---|
| **Test** | 특정 고장 조건을 확인하기 위한 진단 테스트 | - |
| **Test Failed** | 진단 테스트 결과가 고장 판정 조건을 충족함 | `X` |
| **Test Passed** | 진단 테스트 결과가 정상 판정 조건을 충족함 | `O` |

이후의 동작 예시에서 Pass와 Fail은 필요한 디바운싱(Debouncing) 및 고장 판정 절차를 완료한 진단 테스트 결과를 의미한다.

## 비트별 동작

이하의 예시에서 `|`는 Operation Cycle의 경계, `X`는 Fail, `O`는 Pass를 나타낸다.

### Bit 0: testFailed

가장 최근에 완료된 진단 테스트의 결과를 나타낸다.

- Fail로 판정되면 `1`로 설정한다.
- Pass로 판정되면 `0`으로 해제한다.
- Operation Cycle이 종료되더라도 새로운 테스트 결과가 발생하기 전까지 기존 상태를 유지한다.

```text
Test  : | X  X  O  X |    | O |
Bit 0 : | 1  1  0  1 | 1  | 0 |
```

위 예시에서는 첫 번째 Operation Cycle의 마지막 테스트 결과가 Fail이므로 사이클 종료 이후에도 Bit 0이 `1`로 유지된다.

다음 Operation Cycle에서 테스트 결과가 Pass로 판정되면 Bit 0은 `0`으로 변경된다.

### Bit 1: testFailedThisOperationCycle

현재 Operation Cycle에서 Fail이 한 번 이상 발생했는지를 나타낸다.

- 새로운 Operation Cycle이 시작되면 `0`으로 초기화한다.
- 해당 사이클에서 한 번이라도 Fail이 발생하면 `1`로 설정한다.
- 이후 테스트 결과가 Pass로 변경되더라도 해당 사이클에서는 `1`을 유지한다.

```text
Test  : | O  X  O  O |    | O  O |
Bit 0 : | 0  1  0  0 |    | 0  0 |
Bit 1 : | 0  1  1  1 | 1  | 0  0 |
```

Bit 0은 가장 최근 테스트 결과에 따라 변경되지만, Bit 1은 현재 Operation Cycle 내에서 발생한 고장 이력을 유지한다.

### Bit 2: pendingDTC

현재 또는 이전 Operation Cycle에서 발생한 고장이 아직 해소 조건을 충족하지 않았음을 나타낸다.

- 진단 테스트 결과가 Fail로 판정되면 `1`로 설정한다.
- 새로운 Operation Cycle이 시작되더라도 기존 상태를 유지한다.
- 이후 Operation Cycle에서 진단 테스트가 한 번 이상 완료되고 Fail이 발생하지 않은 상태로 사이클이 종료되면 `0`으로 해제한다.

```text
Test  : | O  X |    | No Test |    | O  O  O |
Bit 1 : | 0  1 |    |    0    |    | 0  0  0 |
Bit 2 : | 0  1 |    |    1    |    | 1  1  1 | -> 0
```

두 번째 Operation Cycle에서는 진단 테스트가 완료되지 않았으므로 Bit 2가 `1`로 유지된다.

세 번째 Operation Cycle에서는 진단 테스트가 완료되었으며 Fail이 발생하지 않았으므로, 사이클 종료 시 Bit 2가 `0`으로 해제된다.

> Bit 1과 달리 Bit 2는 새로운 Operation Cycle이 시작되더라도 즉시 초기화되지 않는다.

### Bit 3: confirmedDTC

사전에 정의된 고장 확정 조건을 충족한 DTC임을 나타낸다.

일시적인 고장은 발생 이후 정상 상태로 복구될 수 있다. 이 경우 Bit 0 ~ 2가 해제되면 현재 상태만으로는 과거에 발생한 고장을 확인하기 어려울 수 있다.

Bit 3은 이러한 고장 이력을 유지하고, 이후 진단 및 정비 과정에서 활용하기 위한 상태 비트다.

| 동작 | 설명 | 조건 예시 |
|---|---|---|
| **Confirmation** | 고장 확정 조건을 충족하면 Bit 3을 `1`로 설정 | 3회 연속 Operation Cycle에서 Fail 발생 또는 최초 Fail 발생 시 즉시 확정 |
| **Aging** | 사전에 정의된 고장 해소 조건을 충족하면 Bit 3을 `0`으로 해제 | 40회 또는 100회의 유효한 Aging Cycle 동안 고장 미발생 |

```text
Cycle : [ X ] [ X ] [ X ] [ O ] [ O ] ... [ O ]
Bit 3 :   0     0     1     1     1   ...   1 -> 0
                      |                         |
                 Confirmation                 Aging
```

위 예시는 3회 연속 Operation Cycle에서 Fail이 발생하면 DTC를 확정하고, 이후 정의된 Aging 조건을 충족하면 확정 상태를 해제하는 경우를 가정한다.

Confirmation 및 Aging의 구체적인 판정 조건과 사이클 횟수는 관련 표준의 요구사항 및 OEM의 진단 사양에 따라 정의한다.

Aging에 사용하는 사이클은 고장 확정에 사용하는 Operation Cycle과 동일하거나 별도로 정의될 수 있다.

### Bit 4: testNotCompletedSinceLastClear

마지막 DTC 삭제 이후 해당 진단 테스트가 완료되었는지를 나타낸다.

DTC 삭제 직후에는 고장 상태를 나타내는 비트가 초기화되므로, 진단 테스트를 완료하여 정상으로 판정된 상태와 아직 진단 테스트가 완료되지 않은 상태를 구분할 필요가 있다.

- DTC 삭제 직후 `1`로 설정한다.
- 이후 진단 테스트가 한 번 이상 완료되면 결과가 Pass인지 Fail인지와 관계없이 `0`으로 해제한다.

### Bit 5: testFailedSinceLastClear

마지막 DTC 삭제 이후 Fail이 한 번 이상 발생했는지를 나타낸다.

- DTC 삭제 직후 `0`으로 초기화한다.
- 이후 Operation Cycle과 관계없이 한 번이라도 Fail이 발생하면 `1`로 설정한다.
- 이후 테스트 결과가 Pass로 변경되더라도 기존 고장 발생 이력을 유지한다.

Bit 5의 추가적인 해제 조건은 적용되는 표준 및 진단 사양에 따라 달라질 수 있다.

### Bit 6: testNotCompletedThisOperationCycle

현재 Operation Cycle에서 해당 진단 테스트가 완료되었는지를 나타낸다.

- 새로운 Operation Cycle이 시작되면 `1`로 설정한다.
- 현재 사이클에서 진단 테스트가 한 번 이상 완료되면 `0`으로 해제한다.

```text
Test  : |    O  X |  |    X |  |         |
Bit 6 : | 1  0  0 |  | 1  0 |  | 1  1  1 |
```

진단 테스트가 완료되지 않은 Operation Cycle에서는 Bit 6이 `1`로 유지된다.

### Bit 7: warningIndicatorRequested

해당 DTC와 관련된 경고 표시 장치(Warning Indicator)의 활성화 요청 상태를 나타낸다.

Bit 7이 `1`이라는 것은 해당 고장에 대해 경고 표시가 요청되었음을 의미하며, 실제 경고등이 점등되었음을 직접 나타내는 것은 아니다.

경고 표시의 활성화 및 해제 조건은 관련 법규, 표준 요구사항 및 OEM의 진단 사양에 따라 정의한다.

## ClearDiagnosticInformation(0x14)에 따른 상태 초기화

`0x14 ClearDiagnosticInformation`은 지정된 DTC 또는 DTC 그룹에 대한 진단 정보를 삭제하기 위해 사용하는 서비스다.

해당 서비스가 정상적으로 수행되면 삭제 대상 DTC의 Status Byte는 다음과 같이 초기화된다.

| Bit | 명칭 | 초기화 값 |
|---|---|---|
| 0 | testFailed | `0` |
| 1 | testFailedThisOperationCycle | `0` |
| 2 | pendingDTC | `0` |
| 3 | confirmedDTC | `0` |
| 4 | testNotCompletedSinceLastClear | **`1`** |
| 5 | testFailedSinceLastClear | `0` |
| 6 | testNotCompletedThisOperationCycle | **`1`** |
| 7 | warningIndicatorRequested | `0` |

따라서 모든 Status Bit를 지원하는 DTC의 경우, 정상적인 삭제 직후의 Status Byte는 다음과 같다.

```text
Bit 7 6 5 4 3 2 1 0
    0 1 0 1 0 0 0 0

Binary      : 0101 0000
Hexadecimal : 0x50
```

Bit 4와 Bit 6이 `1`인 것은 DTC 삭제 이후 및 현재 Operation Cycle에서 진단 테스트가 아직 완료되지 않았음을 의미한다.

> DTC 삭제는 고장 진단 정보의 초기화를 의미하며, 실제 고장 원인이 제거되었음을 의미하지 않는다. 고장 원인이 지속되는 경우 이후 진단 테스트를 통해 DTC가 다시 기록될 수 있다.

## Status Byte 해석 예시

Status Byte가 `0x2F`인 경우를 가정한다.

```text
Status Byte : 0x2F
Binary      : 0010 1111

Bit 7 6 5 4 3 2 1 0
    0 0 1 0 1 1 1 1
```

| Bit | 명칭 | 값 | 해석 |
|---|---|---|---|
| 0 | testFailed | `1` | 가장 최근 테스트 결과가 Fail임 |
| 1 | testFailedThisOperationCycle | `1` | 현재 Operation Cycle에서 Fail이 발생함 |
| 2 | pendingDTC | `1` | Pending 상태임 |
| 3 | confirmedDTC | `1` | 고장 확정 조건을 충족함 |
| 4 | testNotCompletedSinceLastClear | `0` | 마지막 DTC 삭제 이후 진단 테스트가 완료됨 |
| 5 | testFailedSinceLastClear | `1` | 마지막 DTC 삭제 이후 Fail이 발생함 |
| 6 | testNotCompletedThisOperationCycle | `0` | 현재 Operation Cycle에서 진단 테스트가 완료됨 |
| 7 | warningIndicatorRequested | `0` | 해당 DTC에 대한 경고 표시 요청이 없음 |

### 비트별 마스크(Bit Mask)

각 Status Bit의 설정 여부는 비트 마스크와 비트 AND 연산을 통해 확인할 수 있다.

| Bit | 명칭 | Bit Mask |
|---|---|---|
| 0 | testFailed | `0x01` |
| 1 | testFailedThisOperationCycle | `0x02` |
| 2 | pendingDTC | `0x04` |
| 3 | confirmedDTC | `0x08` |
| 4 | testNotCompletedSinceLastClear | `0x10` |
| 5 | testFailedSinceLastClear | `0x20` |
| 6 | testNotCompletedThisOperationCycle | `0x40` |
| 7 | warningIndicatorRequested | `0x80` |

> **💡 한 줄 요약**
>
> DTC Status Byte는 각 DTC의 진단 상태를 나타내는 8비트 데이터다. 가장 최근의 테스트 결과(Bit 0), 현재 Operation Cycle의 고장 발생 여부(Bit 1), Pending 상태(Bit 2), 고장 확정 상태(Bit 3), DTC 삭제 이후의 테스트 완료 및 고장 발생 이력(Bit 4, 5), 현재 Operation Cycle의 테스트 완료 여부(Bit 6), 경고 표시 요청 상태(Bit 7)를 나타내며, 진단 테스트 결과와 Operation Cycle, Confirmation, Aging 및 DTC 삭제에 따라 상태가 변경된다.

## 참고 자료

- 인프런: UDS 진단통신 정복하기
