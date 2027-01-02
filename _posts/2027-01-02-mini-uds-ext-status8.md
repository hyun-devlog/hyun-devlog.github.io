---
title: "[미니 UDS] 확장: DTC 상태 바이트 8비트 관리"
date: 2027-01-02 16:30:13 +0900
categories: [차량 SW, 프로젝트]
description: "DTC 상태 바이트의 8개 비트와 운전 사이클에 따른 고장 상태 관리 과정 정리"
tags: [차량 SW, UDS, CAN, C++]
series: "7일 미니 UDS ECU"
---

## 왜 만들었나

Day 3에서는 현재 고장 발생 여부와 고장 기록 여부를 나타내는 두 비트만 사용했다. 나머지 비트까지 활용하면 검사 미완료 상태, 고장 확정 전 상태, 현재 운전 사이클 내 고장 발생 이력 등을 구분할 수 있다.

## 배운 개념

상태 비트 8개, 운전 사이클(Operation Cycle), 고장 의심(Pending)과 고장 확정(Confirmed)의 차이

### 여덟 가지 질문

DTC 상태 바이트의 각 비트는 서로 다른 진단 상태를 나타낸다.

- Bit 0: 가장 최근 검사에서 고장이 검출되었는가?
- Bit 1: 현재 운전 사이클에서 고장이 검출된 적이 있는가?
- Bit 2: 고장 의심 상태인가?
- Bit 3: 고장이 확정되었는가?
- Bit 4: DTC 삭제 이후 검사를 완료하지 않았는가?
- Bit 5: DTC 삭제 이후 고장이 검출된 적이 있는가?
- Bit 6: 현재 운전 사이클에서 검사를 완료하지 않았는가?
- Bit 7: 경고등 점등이 요청되었는가?

Bit 4와 Bit 6은 값이 1일 때 **검사를 완료하지 않은 상태**를 의미하므로 해석에 주의해야 한다.

### 의심과 확정

일시적인 접촉 불량만으로 경고등을 점등하면 경고의 신뢰성이 저하될 수 있다. 따라서 이번 구현에서는 최초 고장 검출 시 **고장 의심(Pending)** 상태로 관리하고, 다른 운전 사이클에서도 고장이 검출되면 **고장 확정(Confirmed)** 상태로 전환한다.

디바운스가 짧은 시간 동안 발생하는 일시적인 신호 변동을 걸러낸다면, 운전 사이클 기반의 고장 확정 방식은 여러 운전 사이클에 걸쳐 고장의 재발 여부를 확인한다.

### 검사하지 않음은 정상이 아니다

시동을 켠 직후 종료하면 진단 검사가 수행되지 않을 수 있다. 이러한 상태를 정상으로 판단하면 기존 고장 의심 상태가 잘못 해제될 수 있다.

따라서 검사 결과가 정상인 상태와 검사가 완료되지 않은 상태를 구분하여 관리한다.

## 구현

### 비트 이름과 클래스

`ecu/dtc_status.hpp`

~~~cpp
// 개별 DTC의 상태 바이트(8비트)를 관리한다.
#pragma once

#include <cstdint>

// ISO 14229에서 정의한 상태 비트의 의미를 기반으로 상수명을 정의한다.
constexpr std::uint8_t kFailed = 0x01;                // bit 0: 가장 최근 검사 실패
constexpr std::uint8_t kFailedThisCycle = 0x02;       // bit 1: 현재 운전 사이클 내 검사 실패 이력
constexpr std::uint8_t kPending = 0x04;               // bit 2: 고장 의심 상태
constexpr std::uint8_t kConfirmed = 0x08;             // bit 3: 고장 확정 상태
constexpr std::uint8_t kUntestedSinceClear = 0x10;    // bit 4: DTC 삭제 이후 검사 미완료
constexpr std::uint8_t kFailedSinceClear = 0x20;      // bit 5: DTC 삭제 이후 검사 실패 이력
constexpr std::uint8_t kUntestedThisCycle = 0x40;     // bit 6: 현재 운전 사이클 내 검사 미완료
constexpr std::uint8_t kWarningLamp = 0x80;           // bit 7: 경고등 점등 요청

class DtcStatus {
public:
    void startCycle();           // 새로운 운전 사이클 시작
    void report(bool failed);    // 검사 결과 반영
    void clear();                // UDS 0x14 요청에 따른 상태 초기화

    std::uint8_t value() const { return value_; }

private:
    std::uint8_t value_ = kUntestedSinceClear | kUntestedThisCycle;    // 0x50
    std::uint8_t failedCycles_ = 0;                                    // 검사에 실패한 운전 사이클 수
};
~~~

### 검사 결과 반영하기

`ecu/dtc_status.cpp`

~~~cpp
#include "dtc_status.hpp"

namespace {
constexpr std::uint8_t kCyclesToConfirm = 2;    // 두 운전 사이클에서 실패하면 고장 확정
}

void DtcStatus::report(bool failed) {
    value_ &= ~(kUntestedSinceClear | kUntestedThisCycle);    // 검사 미완료 비트 해제

    if (!failed) {
        value_ &= ~kFailed;    // 현재 고장 상태만 해제하고 나머지 이력은 유지
        return;
    }

    if ((value_ & kFailedThisCycle) == 0 && failedCycles_ < kCyclesToConfirm) {
        ++failedCycles_;       // 운전 사이클마다 최초 실패 시 한 번만 증가
    }
    value_ |= kFailed | kFailedThisCycle | kPending | kFailedSinceClear;
    if (failedCycles_ == kCyclesToConfirm) {
        value_ |= kConfirmed | kWarningLamp;
    }
}
~~~

### 새 주기와 지우기

`ecu/dtc_status.cpp`

~~~cpp
void DtcStatus::startCycle() {
    const bool tested = (value_ & kUntestedThisCycle) == 0;
    const bool failed = (value_ & kFailedThisCycle) != 0;
    if (tested && !failed) {    // 이전 운전 사이클에서 검사를 완료하고 실패 이력이 없으면 고장 의심 해제
        value_ &= ~kPending;
        failedCycles_ = 0;
    }

    value_ &= ~kFailedThisCycle;
    value_ |= kUntestedThisCycle;
}

void DtcStatus::clear() {
    *this = DtcStatus();    // 초기 상태 0x50으로 복원
}
~~~

### 눈으로 보는 프로그램

`ecu/status_demo.cpp`

~~~cpp
// DTC 상태 바이트의 변화 과정을 표 형태로 출력한다.
#include <cstdio>

#include "dtc_status.hpp"

void show(const char* event, const DtcStatus& status) {
    std::printf("%02X  ", status.value());
    for (int bit = 7; bit >= 0; --bit) {
        std::printf("%d", (status.value() >> bit) & 1);
    }
    std::printf("  %s\n", event);
}

int main() {
    DtcStatus status;
    std::printf("값  76543210  일어난 일\n");
    show("지운 직후", status);
    status.report(false);
    show("검사: 정상", status);
    status.report(true);
    show("검사: 고장", status);
    status.report(false);
    show("검사: 다시 정상", status);
    status.startCycle();
    show("시동을 새로 켬", status);
    status.report(true);
    show("검사: 두 번째 주기에도 고장", status);
    status.report(false);
    show("검사: 다시 정상", status);
    status.startCycle();
    status.report(false);
    status.startCycle();
    show("한 주기 내내 정상이었음", status);
    status.clear();
    show("진단기로 지움", status);
}
~~~

### 빌드에 추가

`CMakeLists.txt`

~~~cmake
target_sources(diag PRIVATE ecu/dtc_status.cpp)
add_executable(status_demo ecu/status_demo.cpp)
target_link_libraries(status_demo diag)
~~~

### 테스트에 포함하기

`tests/test.cpp`

~~~cpp
#include "../ecu/diag_server.hpp"
#include "../ecu/dtc_status.hpp"
~~~

### 테스트

`tests/test.cpp`

~~~cpp
void testDtcStatus() {
    DtcStatus once;
    check("처음에는 검사 전 0x50", once.value() == 0x50);
    once.report(true);
    check("한 주기 고장은 의심만", once.value() == 0x27);
    once.startCycle();
    once.report(false);
    once.startCycle();
    check("한 주기 내내 정상이면 의심 풀림", (once.value() & kPending) == 0);

    DtcStatus twice;
    twice.report(true);
    twice.startCycle();
    check("검사하기 전에는 의심 유지", twice.value() == 0x65);
    twice.report(true);
    check("두 주기 고장이면 확정과 경고등", twice.value() == 0xAF);
    twice.clear();
    check("지우면 처음으로", twice.value() == 0x50);
}
~~~

### 실행 목록에 추가

`tests/test.cpp`

~~~cpp
testDtcStatus();
~~~

## 실행 결과

![실행 결과](/assets/img/posts/mini-uds/12_result.png)

확인한 기준은 다음과 같다.

- 테스트 25개가 모두 통과한다.
- 상태 바이트 `0x27`과 `0xAF`를 참조 자료 없이 이진수로 변환하고, 설정된 각 비트의 의미를 설명할 수 있다.
- DTC 삭제 직후의 상태 바이트가 `0x00`이 아닌 `0x50`인 이유를 설명할 수 있다. 검사 결과가 정상인 상태와 **아직 검사를 완료하지 않은 상태**는 서로 다르다.
- `startCycle()`의 `tested &&` 조건을 제거했을 때 발생하는 문제를 설명할 수 있다. 검사를 수행하지 않은 운전 사이클을 정상으로 잘못 판단하게 된다.

## GitHub에서 해 본 것

- **README에 상태 그림 넣기 (Mermaid):** Mermaid를 활용하여 DTC 상태 변화 과정을 시각화하고 README에 추가했다.

## 참고 자료

- [Pull Request](https://github.com/hyun-devlog/mini-uds/pull/9)
- [RAMN 진단 문서 (UDS 공개 해설)](https://ramn.readthedocs.io/en/latest/userguide/diag_tutorial.html)
- [ISO 14229-1 공개 목차](https://standards.iteh.ai/catalog/standards/iso/ac63536f-06e8-4626-aa73-827453da54e3/iso-14229-1-2013)
- [DBC Utility: DTC 상태 바이트 해설](https://dbcutility.com/blog/uds-dtc-0x19-status-byte/)
- [GitHub 문서: 그림 만들기](https://docs.github.com/en/get-started/writing-on-github/working-with-advanced-formatting/creating-diagrams)
- 강의자료: 자동차공학개론 1일차 (153쪽)