---
title: "[미니 UDS] 확장: 진단 세션 유지 (0x3E, TesterPresent)"
date: 2027-01-03 00:46:50 +0900
categories: [차량 SW, 프로젝트]
description: "TesterPresent(0x3E)를 통한 진단 세션 유지 및 긍정 응답 생략 기능 구현"
tags: [차량 SW, UDS, CAN, C++]
series: "7일 미니 UDS ECU"
---

## 왜 만들었나

확장 세션은 5초 동안 진단 요청이 없으면 종료된다. 작업 시간이 길어지는 경우, 진단기는 연결이 유지되고 있음을 알리는 TesterPresent 요청을 주기적으로 전송하여 세션을 유지한다.

## 배운 개념

TesterPresent, 긍정 응답 생략 비트, 응답 미전송을 정상 결과로 처리하는 설계

### 연결을 유지하는 신호

**TesterPresent(`0x3E`)** 는 진단기가 연결 상태를 유지하고 있음을 ECU에 알리는 서비스이다. 장시간 소요되는 측정이나 업데이트 과정에서 세션이 종료되지 않도록 진단기는 세션 타임아웃인 5초보다 짧은 간격(예: 2초)으로 요청을 전송한다.

### 응답 생략 비트

하위 기능 바이트(Sub-function Byte)의 최상위 비트를 설정하면 정상 처리 시 긍정 응답을 생략한다. 반복적인 요청에 대한 불필요한 응답을 줄여 CAN 버스 부하를 낮추기 위함이다.

**부정 응답은 생략하지 않는다.** 진단기가 요청 처리 과정에서 발생한 오류를 인지할 수 있어야 하기 때문이다.

하위 기능이 **없는** 서비스(`0x22`, `0x2E`)에는 긍정 응답 생략 비트가 존재하지 않는다. 따라서 `22 80 00`에서 `80`은 DID의 일부로 처리한다.

## 만든 순서

1. `3E 00` 요청에 `7E 00`으로 응답하도록 구현한다. 해당 기능의 테스트를 먼저 통과시킨다.
2. 기존의 미지원 서비스 테스트에서는 `3E 00`을 미지원 서비스의 예로 사용하였다. TesterPresent 서비스가 추가되었으므로 테스트 요청을 `BA 00`으로 변경한다.
3. 최상위 비트를 마스킹한 값으로 하위 기능을 판단하고, 긍정 응답 생략 여부는 별도로 관리한다.
4. 응답을 전송하지 않는 상태의 표현 방식을 정의한다. ECU 시뮬레이터와 펌웨어에서 해당 상태일 경우 CAN 프레임을 전송하지 않도록 구현한다.
5. 동일한 규칙을 `0x10` 서비스에도 적용한다. 긍정 응답 생략 처리 로직이 한곳에서 관리되는지 확인한다.

## 확인한 항목

| 요청 또는 상황 | 조건 | 기대 결과 |
|---|---|---|
| `3E 00` | - | `7E 00` |
| `3E 80` | - | 응답 없음 |
| `3E 01` | - | `7F 3E 12` |
| `3E 81` | - | `7F 3E 12` |
| `3E` | - | `7F 3E 13` |
| `10 83` | - | 응답 없음, 확장 세션으로 전환 |
| `2E 01 02 00 C8` | 확장 세션에서 4초 간격으로 `3E 80`을 세 번 전송한 직후 | `6E 01 02` |
| `2E 01 02 00 C8` | 이후 5초 동안 진단 요청이 없는 경우 | `7F 2E 7F` |

## 실행 결과

![실행 결과 1](/assets/img/posts/mini-uds/2_result_1.png)

![실행 결과 2](/assets/img/posts/mini-uds/2_result_2.png)

![실행 결과 3](/assets/img/posts/mini-uds/2_result_3.png)

확인 기준은 다음과 같다.

- 위 표의 모든 항목을 테스트 코드로 작성하고 전체 테스트를 통과한다.
- `22 80 00`과 같이 하위 기능이 없는 서비스의 요청 데이터는 변경되지 않는다.
- ECU 시뮬레이터에 `3E 80` 요청을 전송했을 때 `candump`에서 응답 프레임이 관찰되지 않는다.
- 여러 ECU에 요청을 전송하는 환경에서 긍정 응답 생략이 필요한 이유를 설명할 수 있다.

## GitHub에서 해 본 것

- **라벨과 검색을 활용한 이슈 관리:** 주제별 라벨을 생성하고 검색 기능을 활용하여 관련 이슈를 분류하였다.

## 참고 자료

- [Issue #10](https://github.com/hyun-devlog/mini-uds/issues/10)
- [Pull Request](https://github.com/hyun-devlog/mini-uds/pull/11)
- [RAMN 진단 문서 (UDS 공개 해설)](https://ramn.readthedocs.io/en/latest/userguide/diag_tutorial.html)
- [CSS Electronics: UDS 튜토리얼](https://www.csselectronics.com/pages/uds-protocol-tutorial-unified-diagnostic-services)
- [GitHub 문서: 이슈와 PR 검색하기](https://docs.github.com/en/issues/tracking-your-work-with-issues/using-issues/filtering-and-searching-issues-and-pull-requests)