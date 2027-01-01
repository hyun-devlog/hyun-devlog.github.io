---
title: "[UDS] DTC Snapshot Data(Freeze Frame)와 Extended Data"
date: 2026-12-27 09:50:00 +0900
categories: [차량 SW, TIL]
description: "고장 발생 시점의 상태 정보를 기록하는 Snapshot Data와 고장 이력 및 통계 정보를 관리하는 Extended Data의 개념, 각 데이터의 Record Number 정의 및 활용 방식 정리"
tags: [차량 SW, UDS, DTC, AUTOSAR]
series: "UDS 진단통신"
---

## Snapshot Data

**Snapshot Data**는 고장 발생 시점 또는 사전에 정의된 저장 조건을 충족한 시점의 시스템 상태 및 환경 데이터를 기록한 진단 정보다.

| Snapshot Data 항목 (예시) |
|---|
| 조향각 |
| 엔진 RPM 및 엔진 온도 |
| 브레이크 작동 상태 |
| 이그니션 상태 |

고장 발생 당시의 시스템 동작 상태와 환경 정보를 확인할 수 있으므로, 고장 원인 분석 및 재현 과정에서 활용할 수 있다.

> AUTOSAR에서는 이러한 진단 데이터를 **Freeze Frame**이라고 한다.

### Snapshot Data의 DID 기반 구성

UDS의 DTC Snapshot Record는 DID(Data Identifier)와 해당 DID에 대응하는 데이터로 구성된다.

다음은 Snapshot Data를 구성하기 위한 DID 정의 예시다.

| DID | 데이터 | 크기 |
|---|---|---|
| `0x0001` | 조향각 | 2 Bytes |
| `0x0002` | 엔진 RPM | 2 Bytes |
| `0x0003` | 엔진 온도 | 1 Byte |
| `0x0004` | 브레이크 작동 상태 | 1 Byte |
| `0x0005` | 이그니션 상태 | 1 Byte |

Snapshot Data에는 `0x22 ReadDataByIdentifier`에서 사용하는 DID를 활용할 수 있다.

단, Snapshot Data에 포함된 모든 DID가 반드시 `0x22` 서비스를 통한 개별 조회를 지원해야 하는 것은 아니다. 각 서비스의 DID 지원 여부는 진단 사양에 따라 정의한다.

### Snapshot Data 저장 정책

OEM은 ECU별 진단 사양에 DTC별 Snapshot Data의 구성 및 저장 정책을 정의한다.

| 정의 항목 | 설정 예시 |
|---|---|
| DTC별 저장 대상 DID | DTC 1, 2: DID 1, 2, 3 / DTC 3: DID 1, 4 / DTC 4: DID 3, 4, 5 |
| 저장 조건 및 시점 | Fail 발생 시마다 저장하거나 Operation Cycle 내 최초 Fail 발생 시 저장 |
| DTC별 최대 저장 개수 | DTC 1에 대해 최대 3개의 Snapshot Record 저장 |
| 저장 공간 초과 시 처리 정책 | 최초 및 두 번째 Record는 유지하고 마지막 Record만 갱신 |

다음은 Snapshot Record의 최대 저장 개수가 3개이며, Fail 발생 시마다 저장하도록 설정한 경우의 예시다.

```text
Test Result : | X        X        X        X |
                |        |        |        |
                v        v        v        v
Snapshot      [1]      [2]      [3]    Storage Full
                                           |
                                           v
                                    Apply Update Policy
```

최대 저장 개수에 도달한 이후 추가적인 저장 조건이 충족되면, 사전에 정의된 갱신 정책에 따라 기존 Record를 유지하거나 덮어쓴다.

### Snapshot Record Number

**Snapshot Record Number**는 DTC에 연결된 개별 Snapshot Record를 식별하기 위한 1바이트 번호다.

Record Number의 할당 방식은 표준에서 허용하는 범위 내에서 ECU별 진단 사양에 따라 정의할 수 있다.

다음은 Snapshot Record Number의 할당 방식에 대한 예시다.

| 저장 순서 | DTC | 방식 1: 전체 저장 순서 기반 | 방식 2: DTC별 저장 순서 기반 |
|---|---|---|---|
| 1 | DTC 4 | 1 | 1 |
| 2 | DTC 3 | 2 | 1 |
| 3 | DTC 4 | 3 | 2 |
| 4 | DTC 1 | 4 | 1 |
| 5 | DTC 2 | 5 | 1 |
| 6 | DTC 1 | 6 | 2 |

Snapshot Record Number는 저장 순서에 따라 할당하거나, 사전에 정의된 Record Number를 사용하도록 구성할 수 있다.

### Snapshot Identification

**Snapshot Identification**은 DTC와 Snapshot Record Number의 조합을 통해 저장된 Snapshot Record를 식별하는 정보다.

```text
(DTC 4, Record 1)
(DTC 3, Record 2)
(DTC 4, Record 3)
...
```

진단기는 `0x19 ReadDTCInformation` 서비스의 `0x03 reportDTCSnapshotIdentification` Sub-function을 통해 ECU에 저장된 Snapshot Record의 식별 정보를 조회할 수 있다.

## Extended Data

**Extended Data**는 DTC와 관련된 고장 발생 이력, 누적 통계 및 추가적인 진단 정보를 기록한 데이터다.

| Extended Data 항목 (예시) | 의미 |
|---|---|
| Fail 누적 횟수 | 고장 발생 조건을 충족한 누적 횟수 |
| 고장 누적 시간 | 고장 발생부터 정상 상태로 복구되기까지의 시간에 대한 누적값 |
| 고장 발생 Operation Cycle 수 | Fail이 한 번 이상 발생한 Operation Cycle의 누적 횟수 |
| 마지막 고장 발생 시간 | 가장 최근에 고장이 발생한 날짜 및 시간 |

다음은 고장이 발생한 Operation Cycle의 횟수를 집계하는 예시다.

```text
Operation Cycle : | X X X X | O O O | X O |
                      1         0       1

Failed Operation Cycle Count = 2
```

동일한 Operation Cycle에서 여러 번 Fail이 발생하더라도 고장 발생 Operation Cycle 수는 1회만 증가한다.

각 통계 항목의 구체적인 집계 조건과 갱신 방식은 진단 사양에 따라 정의한다.

### Extended Data 구성 정책

OEM은 ECU별 진단 사양에 다음과 같은 Extended Data 구성 정보를 정의한다.

- Extended Data 항목의 종류, 개수 및 데이터 크기
- 각 데이터의 저장 및 갱신 조건
- DTC별 Extended Data 항목의 연결 관계

다음은 DTC별 Extended Data 구성 예시다.

| DTC | 연결된 Extended Data |
|---|---|
| DTC 1 | 전체 4개 항목 |
| DTC 3 | 마지막 고장 발생 시간을 제외한 3개 항목 |
| DTC 4 | Fail 누적 횟수 1개 항목 |

### Extended Data Record Number

**Extended Data Record Number**는 하나 이상의 Extended Data 항목으로 구성된 Record를 식별하기 위한 1바이트 번호다.

각 Record에 포함되는 데이터 항목과 데이터 형식은 사전에 정의한다.

| 구성 예시 | Record 1 | Record 2 | Record 3 |
|---|---|---|---|
| A | Fail 누적 횟수 + 고장 누적 시간 | 고장 발생 Operation Cycle 수 | 마지막 고장 발생 시간 |
| B | Fail 누적 횟수 + 고장 누적 시간 | 고장 발생 Operation Cycle 수 + 마지막 고장 발생 시간 | - |
| C | 전체 4개 항목 | - | - |

예를 들어 진단기가 특정 DTC의 Extended Data Record 1을 요청하면, ECU는 해당 Record에 정의된 데이터 항목을 반환한다.

```text
Request:

DTC 2, Extended Data Record 1

Response:

Record 1
    - Accumulated Failure Count
    - Accumulated Failure Duration
```

**Extended Data Record Number 할당 범위 (ISO 14229-1)**

| 범위 | 용도 |
|---|---|
| `0x00` | 예약 영역 |
| `0x01 ~ 0x8F` | 차량 제조사 정의 영역 |
| `0x90 ~ 0xEF` | OBD 관련 Extended Data Record 영역 |
| `0xF0 ~ 0xFD` | 예약 영역 |
| `0xFE` | 해당 DTC의 OBD 관련 Extended Data Record 전체 요청 |
| `0xFF` | 해당 DTC의 모든 Extended Data Record 요청 |

`0xFE`와 `0xFF`는 개별 Extended Data Record에 할당하는 일반적인 식별 번호가 아니라, 특정 범위의 Record를 일괄 조회하기 위한 요청 값이다.

예를 들어 DTC 1에 Extended Data Record 1, 2, 3, 4가 저장되어 있는 경우 다음과 같이 전체 Record를 조회할 수 있다.

```text
Request:

DTC 1, Extended Data Record 0xFF

Response:

Extended Data Record 1
Extended Data Record 2
Extended Data Record 3
Extended Data Record 4
```

## Snapshot Record Number와 Extended Data Record Number의 차이

두 Record Number는 모두 1바이트 식별자이지만, 식별 대상과 활용 목적이 다르다.

| 구분 | Snapshot Record Number | Extended Data Record Number |
|---|---|---|
| 식별 대상 | 개별 Snapshot Record | 사전에 정의된 Extended Data Record |
| 식별자 할당 방식 | 저장 순서에 따라 할당하거나 사전에 정의 | 진단 사양에 사전 정의 |
| 데이터 구성 | 특정 저장 시점의 시스템 상태 및 환경 정보 | 고장 이력, 누적 통계 및 추가 진단 정보 |
| 데이터 갱신 방식 | 저장 조건 및 Record 갱신 정책에 따라 저장 또는 덮어쓰기 | 항목별 집계 및 갱신 조건에 따라 값 갱신 |
| 비유 | 사진 앨범의 개별 사진 번호 | 통계표의 항목 번호 |

Snapshot Record Number는 특정 시점에 저장된 Snapshot Record를 식별하는 데 사용하며, Extended Data Record Number는 사전에 정의된 추가 진단 정보의 구성을 식별하는 데 사용한다.

## 정리

| 구분 | Snapshot Data | Extended Data |
|---|---|---|
| 목적 | 고장 발생 시점의 시스템 상태 및 환경 분석 | 고장 이력 및 추가 진단 정보 분석 |
| 주요 내용 | 조향각, RPM, 센서 측정값 등 | 고장 발생 횟수, 누적 시간, 발생 이력 등 |
| 데이터 구성 | DID 및 해당 DID의 데이터 | 사전에 정의된 추가 진단 데이터 항목 |
| 식별자 | Snapshot Record Number | Extended Data Record Number |
| 저장 및 갱신 | 사전에 정의된 저장 조건 및 갱신 정책에 따름 | 항목별 저장 및 갱신 조건에 따름 |
| AUTOSAR 용어 | Freeze Frame | Extended Data Record |

> **💡 한 줄 요약**
>
> Snapshot Data(AUTOSAR의 Freeze Frame)는 고장 발생 시점 또는 정의된 저장 시점의 DID 기반 시스템 상태 정보를 기록한 데이터이며, Extended Data는 고장 발생 이력, 누적 통계 및 추가 진단 정보를 관리하는 데이터다. 두 데이터는 각각 Snapshot Record Number와 Extended Data Record Number를 통해 식별하며, DTC별 데이터 구성과 저장 및 갱신 정책은 표준의 요구사항을 기반으로 ECU별 진단 사양에 정의한다.

## 참고 자료

- 인프런: UDS 진단통신 정복하기
