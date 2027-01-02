---
title: "[미니 UDS] 확장: 진단 세션 0x10"
date: 2027-01-02 12:07:15 +0900
categories: [차량 SW, 프로젝트]
description: "진단 세션에 따라 과열 기준 변경 권한을 제한하고, S3 타이머를 적용한 기록"
tags: [차량 SW, UDS, CAN, C++]
series: "7일 미니 UDS ECU"
---

## 왜 만들었나

현재는 진단 세션과 관계없이 누구나 과열 기준을 변경할 수 있다. 확장 세션에서만 쓰기 작업을 허용하고, 5초 동안 새로운 요청이 없으면 기본 세션으로 자동 복귀하도록 구현한다.

## 배운 개념

상태를 유지하는 ECU, NRC `0x7F`, 진단 세션 시간 제한

### 세션은 ECU의 "모드"

진단 세션은 ECU에서 허용하는 진단 기능의 범위를 결정하는 상태이다.

- `01` 기본 세션(Default Session): 전원이 켜진 직후의 기본 상태로, 읽기와 같은 기본 진단 기능을 수행한다.
- `03` 확장 세션(Extended Diagnostic Session): 정비에 필요한 쓰기 및 점검 기능을 수행한다.
- `02` 프로그래밍 세션(Programming Session): ECU 소프트웨어 업데이트를 수행하기 위해 사용한다.

동일한 요청이라도 현재 세션에 따라 처리 결과가 달라진다. 따라서 ECU는 요청뿐만 아니라 현재 세션 상태도 함께 확인해야 한다.

### 왜 시간이 지나면 돌아갈까

진단기 케이블이 분리되거나 진단 프로그램이 중단되면 ECU에 세션 종료 요청이 전달되지 않을 수 있다. 이때 확장 세션이 계속 유지되면 불필요하게 진단 기능이 허용된 상태로 남게 된다.

이를 방지하기 위해 ECU는 자체적으로 시간을 측정하고, 일반적으로 5초(S3 시간) 동안 새로운 요청이 없으면 기본 세션으로 복귀한다.

ECU가 직접 시간을 관리하는 이유는 진단기와의 통신이 중단되더라도 세션 상태를 안전하게 관리해야 하기 때문이다.

### P2와 P2*

`50 03` 응답의 뒤에 이어지는 4바이트는 ECU가 진단기에 알려 주는 응답 시간 정보이다.

- **P2Server_max**: 요청을 받은 후 최초 응답까지 허용되는 최대 시간이며, 1 ms 단위로 표현한다.
- **P2*Server_max**: `0x78(ResponsePending)` 응답 이후 다음 응답까지 허용되는 최대 시간이며, 10 ms 단위로 표현한다.

`00 32 01 F4`는 각각 50 ms와 5,000 ms를 의미한다.

## 구현

### 상수

`common/uds.hpp`

```cpp
constexpr std::uint8_t kSessionControl = 0x10;      // DiagnosticSessionControl
constexpr std::uint8_t kNotInThisSession = 0x7F;    // NRC: 현재 세션에서 지원하지 않는 요청
```

### 함수 선언

`ecu/diag_server.hpp`

```cpp
uds::Message changeSession(const uds::Message& request);
```

### 상태 변수

`ecu/diag_server.hpp`

```cpp
bool extended_ = false;          // 확장 세션 여부
std::uint8_t idleCount_ = 0;     // 마지막 요청 이후 경과 시간, 0.1초 단위
```

### 5초가 지나면 기본 세션으로 복귀

`ecu/diag_server.cpp`

```cpp
if (extended_ && ++idleCount_ >= 50) {    // 0.1초마다 호출되므로 50회면 5초
    extended_ = false;
}
```

### 서비스 연결

`ecu/diag_server.cpp`

```cpp
idleCount_ = 0;
switch (request.data[0]) {
    case kSessionControl:
        return changeSession(request);
```

### 쓰기 전에 세션 확인

`ecu/diag_server.cpp`

```cpp
if (!extended_) {
    return negative(request, kNotInThisSession);
}
```

### 세션 변경

`ecu/diag_server.cpp`

```cpp
// 요청: 10 세션(1)    응답: 50 세션(1) P2(2) P2*(2)
Message DiagServer::changeSession(const Message& request) {
    if (request.size != 2) {
        return negative(request, kIncorrectLength);
    }
    const std::uint8_t session = request.data[1];
    if (session != 0x01 && session != 0x03) {    // 기본, 확장
        return negative(request, kSubFunctionNotSupported);
    }
    extended_ = (session == 0x03);

    Message response = positive(request);
    response.add(session);
    response.add16(50);     // P2: 50 ms
    response.add16(500);    // P2*: 10 ms 단위, 5초
    return response;
}
```

### 미지원 서비스 테스트 수정

`tests/test.cpp`

```cpp
expect("없는 서비스", ecu.handle(bytes({0x3E, 0x00})), bytes({0x7F, 0x3E, 0x11}));
```

### 기존 쓰기 테스트 수정

`tests/test.cpp`

```cpp
void testWriteLimit() {
    DiagServer ecu;
    expect("기본 세션에서는 쓰기 거부", ecu.handle(bytes({0x2E, 0x01, 0x02, 0x00, 0xC8})), bytes({0x7F, 0x2E, 0x7F}));
    expect("확장 세션 열기", ecu.handle(bytes({0x10, 0x03})), bytes({0x50, 0x03, 0x00, 0x32, 0x01, 0xF4}));
```

### 세션 시간 제한 테스트

`tests/test.cpp`

```cpp
void testSessionTimeout() {
    DiagServer ecu;
    ecu.handle(bytes({0x10, 0x03}));
    for (int i = 0; i < 50; ++i) {
        ecu.updateTemperature(300);
    }
    expect("5초 뒤에는 쓰기 거부", ecu.handle(bytes({0x2E, 0x01, 0x02, 0x00, 0xC8})), bytes({0x7F, 0x2E, 0x7F}));
}
```

### 실행 목록에 추가

`tests/test.cpp`

```cpp
testSessionTimeout();
```

## 실행 결과

![실행 결과](/assets/img/posts/mini-uds/01_result.png)

확인한 기준은 다음과 같다.

- 테스트 22개가 모두 통과한다.
- 확장 세션 진입 후 5초가 지나면 기본 세션으로 복귀하고, 쓰기 요청이 거절된다.
- 응답이 아닌 ECU가 직접 시간을 측정해야 하는 이유를 설명할 수 있다.

## GitHub에서 해 본 것

- **마일스톤으로 버전 목표 관리하기:** 다음 버전에 포함할 작업을 마일스톤으로 분류하고 진행 상황을 확인했다.

## 참고 자료

- [Pull Request](https://github.com/hyun-devlog/mini-uds/pull/7)
- [RAMN 진단 문서 (UDS 공개 해설)](https://ramn.readthedocs.io/en/latest/userguide/diag_tutorial.html)
- [GitHub 문서: 마일스톤 소개](https://docs.github.com/en/issues/using-labels-and-milestones-to-track-work/about-milestones)