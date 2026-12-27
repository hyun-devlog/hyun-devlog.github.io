---
title: "[미니 UDS] 3. DTC 디바운스와 히스테리시스를 활용한 과열 고장 판정"
date: 2026-12-27 22:27:29 +0900
categories: [차량 SW, 프로젝트]
description: "연속 측정 횟수와 복귀 여유를 이용해 과열 고장(P0634)을 판정하고, UDS 0x19 02와 0x14를 통한 DTC 조회 및 삭제 기능을 구현한 기록"
tags: [차량 SW, UDS, DTC, 디바운스, 히스테리시스, C++]
series: "7일 미니 UDS ECU"
---

## 오늘의 목표

온도가 설정된 기준을 초과하면 고장 코드 `P0634`(제어기 내부 온도 과다)를 기록합니다. 순간적인 측정 잡음은 고장으로 판정하지 않도록 구현합니다.

## 핵심 개념

DTC 상태 바이트에서 두 비트를 사용합니다.

| 비트 | 이름 | 의미 |
|---|---|---|
| bit 0 | testFailed | 현재 고장 상태 |
| bit 3 | confirmedDTC | 고장이 확정되어 기록된 상태 |

고장 판정에는 두 가지 방법을 적용합니다.

- **디바운스:** 80 °C를 연속 3회 초과해야 고장으로 확정합니다.
- **히스테리시스:** 78 °C 미만으로 낮아져야 정상 상태로 복귀합니다.

## 공부한 개념

### DTC와 상태 바이트

DTC는 고장 유형을 식별하기 위한 코드입니다. `P0634`는 제어기 내부 온도 과다를 의미하며, 통신에서는 3바이트 `06 34 00`으로 표현합니다.

상태 바이트는 고장의 현재 상태를 비트 단위로 나타냅니다. bit 0(`01`)은 **현재 고장 상태**, bit 3(`08`)은 **고장 확정 기록 상태**를 의미합니다. 따라서 `09`는 현재 고장이 발생한 상태이고, `08`은 현재 고장은 해제되었지만 과거 고장 기록이 남아 있는 상태입니다.

### 디바운스

스위치를 누르면 접점이 순간적으로 연결과 해제를 반복할 수 있습니다. 이러한 잡음으로 인한 오동작을 방지하기 위해 여러 번 확인한 후 입력을 확정하는 방법이 **디바운스**입니다.

고장 판정에도 동일한 원리를 적용합니다. 단일 측정값은 순간적인 잡음일 수 있으므로, 기준을 연속 3회 초과한 경우에만 고장을 확정합니다. 판정 횟수를 늘리면 오검출 가능성은 낮아지지만 고장 검출 시간은 길어집니다.

### 히스테리시스

1일차 종합 실습에서는 조명이 경계값 부근에서 반복적으로 켜지고 꺼지는 현상을 방지하기 위해 점등 기준과 소등 기준을 다르게 설정했습니다. 이것이 **히스테리시스**입니다.

이번 프로젝트에서는 80 °C를 초과하면 고장으로 판정하고, 78 °C 미만으로 낮아지면 정상 상태로 복귀하도록 설정했습니다. 단일 기준값만 사용하면 79.9 °C와 80.1 °C처럼 경계값 부근에서 고장 상태와 정상 상태가 반복적으로 전환될 수 있습니다.

### 실제 차량의 고장 진단

차량에서는 단일 센서의 측정값만으로 고장을 판정하지 않는 경우도 있습니다. 강의에서 다룬 유압 조향 사례에서는 스로틀 개도량이 큰데도 차속 신호가 입력되지 않으면 차속 센서 고장으로 진단합니다. 서로 다른 신호 간의 상관관계를 확인하는 방식입니다.

고장이 검출되면 안전한 방향으로 동작을 전환하기도 합니다. 냉각수 온도 센서에 고장이 발생하면 흡기 온도 센서의 값을 대체 사용하는 것이 한 예입니다. 전자제어 조향 시스템에서도 센서와 솔레노이드의 고장을 검출하고 대응하는 페일 세이프 기능을 적용합니다.

### SAE J2012: P0634가 06 34 00으로 표현되는 규칙

고장 코드의 형식과 표준 번호는 **SAE J2012**에서 정의합니다. 고장 유형별 상세 목록은 부속 문서인 **J2012-DA**에서 확인할 수 있습니다.

앞의 두 바이트는 다섯 글자의 DTC 번호를 나타냅니다. 첫 번째 바이트의 상위 2비트는 고장 계통을 구분합니다.

- `00`: P (엔진 및 변속기)
- `01`: C (섀시)
- `10`: B (차체)
- `11`: U (통신)

다음 2비트는 두 번째 문자를 결정하며, `0`은 표준 번호, `1`은 제조사 지정 번호를 의미합니다. 나머지 비트는 16진수 숫자로 표현됩니다. 따라서 `06 34`는 P, 0, 6, 3, 4로 구성된 `P0634`를 나타냅니다.

세 번째 바이트는 단선이나 단락 등의 **고장 유형(FTB)**을 나타냅니다. `00`은 상세 고장 유형이 지정되지 않았음을 의미합니다. 표준 원문은 유료로 제공되므로 SAE의 공개 소개와 공개된 정비 자료를 참고했습니다.

## 구현

### 과열 판정

온도 갱신 시마다 과열 여부를 판정합니다. 정상 상태로 복귀하더라도 bit 3의 고장 확정 기록은 유지합니다.

`ecu/diag_server.cpp`

```cpp
temperature_ = temperature;

if (temperature > limit_) {
    if (hotCount_ < kHotLimit) {
        ++hotCount_;
    }
    if (hotCount_ == kHotLimit) {
        dtcStatus_ |= kTestFailed | kConfirmedDtc;
    }
} else {
    hotCount_ = 0;
    if (temperature < limit_ - kMargin) {
        dtcStatus_ &= ~kTestFailed;    // 고장 기록(bit 3)은 유지
    }
}
```

### 0x19 고장 코드 읽기

`19 02` 요청은 전달된 상태 마스크와 일치하는 상태 비트가 있는 경우에만 DTC를 응답에 포함합니다.

`ecu/diag_server.cpp`

```cpp
// 요청: 19 02 마스크
// 응답: 59 02 지원비트 [DTC(3) 상태(1)]
Message DiagServer::readDtc(const Message& request) const {
    if (request.size < 2) {
        return negative(request, kIncorrectLength);
    }
    if (request.data[1] != 0x02) {
        return negative(request, kSubFunctionNotSupported);
    }
    if (request.size != 3) {
        return negative(request, kIncorrectLength);
    }

    Message response = positive(request);
    response.add(0x02);
    response.add(kSupportedStatus);
    if ((dtcStatus_ & request.data[2]) != 0) {
        response.add(0x06);    // P0634: 제어기 내부 온도 과다
        response.add(0x34);
        response.add(0x00);
        response.add(dtcStatus_);
    }
    return response;
}
```

## 코드에서 배운 C++

- **멤버 변수 초기화:** 멤버 변수 선언 시 초기값을 지정하면 초기화 누락을 방지할 수 있습니다.
- **비트 연산:** `|=`는 지정한 비트를 설정하고, `&= ~`는 지정한 비트만 해제합니다.
- **객체 반환:** 작은 객체는 값으로 반환하는 것이 안전하며, 컴파일러는 복사 생략을 통해 불필요한 복사를 줄일 수 있습니다.

## 실행 결과

<!-- 확인 필요: 직접 실행한 결과로 교체 -->

```text
(앞의 테스트 9개 통과)
[통과] 한 번 튄 값은 무시
[통과] 연속 3번: 지금 고장
[통과] 79도: 아직 고장
[통과] 30도: 기록만 남음
[통과] 지우기
[통과] 지운 뒤 없음
모든 테스트 통과
```

![test 결과](/assets/img/posts/mini-uds/day3_test_result.png)

## 문제 해결

### 디바운스를 제거하면

동작 원리를 확인하기 위해 코드와 설정을 의도적으로 변경하여 테스트했습니다.

- **증상:** `kHotLimit`을 1로 변경하자 온도가 한 번만 상승해도 `P0634`가 기록되었습니다. 온도가 정상 범위로 돌아와도 고장 기록(`08`)은 유지되었습니다.
- **원인:** 센서 측정값은 잡음으로 인해 순간적으로 변할 수 있습니다. 한 번의 측정만으로 고장을 확정하면 일시적인 잡음도 고장으로 기록되어 불필요한 부품 교체로 이어질 수 있습니다.
- **해결:** 연속 3회 기준을 초과해야 고장을 확정하도록 변경했습니다. 다만 100 ms 간격으로 측정하면 고장 검출까지 약 0.3초가 소요됩니다. 오검출 가능성과 검출 지연 사이에는 상충 관계가 있습니다.

```text
[실패] 한 번 튄 값은 무시
         받은 응답: 59 2 9 6 34 0 8
```

![debounce 값 낮췄을 때](/assets/img/posts/mini-uds/day3_debounce.png)

## 바꿔 보며 확인한 것

### 멤버 변수 초기값

`limit_`의 초기값을 `800`에서 `200`으로 변경하고 테스트를 실행했습니다.

```text
[실패] 30도: 기록만 남음
         받은 응답: 59 2 9 6 34 0 9
```

![limit_ 더 낮췄을 때](/assets/img/posts/mini-uds/day3_data_member.png)

과열 기준이 20 °C로 낮아지면서 30 °C에서도 고장 상태가 유지되어 "30도: 기록만 남음" 테스트가 실패했습니다. 멤버 변수의 초기값도 프로그램 동작에 영향을 미치는 요소임을 확인했습니다.

### 비트 연산

`dtcStatus_ &= ~kTestFailed;`를 `dtcStatus_ = 0;`으로 변경하고 테스트를 실행했습니다.

```text
[실패] 30도: 기록만 남음
         받은 응답: 59 2 9
```

![비트연산 지우고 0으로 초기화](/assets/img/posts/mini-uds/day3_bit_operation.png)

"30도: 기록만 남음" 테스트가 실패했습니다. 현재 고장 상태뿐 아니라 과거 고장 기록(bit 3)까지 초기화되었기 때문입니다.

## GitHub에서 해 본 것

- **브랜치와 Pull Request:** 별도 브랜치에서 작업한 후 Pull Request를 생성하여 변경 사항을 검토하고 병합했습니다.

## 정리

1. 상태 `09`는 현재 고장 상태, `08`은 현재 고장은 해제되었지만 과거 고장 기록이 남아 있는 상태입니다.
2. 디바운스는 오검출 가능성을 줄이는 대신 고장 검출 시간을 증가시킵니다.
3. 히스테리시스는 경계값 부근에서 상태가 반복적으로 전환되는 현상을 방지합니다.

## 참고 자료

- [RAMN 진단 문서 (UDS 공개 해설)](https://ramn.readthedocs.io/en/latest/userguide/diag_tutorial.html)
- [ISO 14229-1 공개 목차](https://standards.iteh.ai/catalog/standards/iso/ac63536f-06e8-4626-aa73-827453da54e3/iso-14229-1-2013)
- [SAE J2012_202509 공식 소개](https://saemobilus.sae.org/standards/j2012_202509-diagnostic-trouble-code-definitions)
- [cppreference: language/data_members](https://en.cppreference.com/w/cpp/language/data_members)
- [cppreference: language/operator_arithmetic](https://en.cppreference.com/w/cpp/language/operator_arithmetic)
- [cppreference: language/copy_elision](https://en.cppreference.com/w/cpp/language/copy_elision)
- [GitHub 문서: Pull request 소개](https://docs.github.com/en/pull-requests/collaborating-with-pull-requests/proposing-changes-to-your-work-with-pull-requests/about-pull-requests)
- 강의자료: 자동차공학개론 1일차 (59, 153쪽)
- 강의자료: MCU 프로그래밍 (66쪽)
- 강의자료: 임베디드 시스템의 이해 2일차 (21, 22쪽)
- 강의자료: 임베디드 Linux 2일차 오전 (슬라이드 14)
- 강의자료: 임베디드 시스템의 이해 1일차 (47쪽)
- 강의자료: 자동차 전장시스템 이해 (268, 279쪽)