---
title: "[진단 프로젝트] 6. 5초보다 오래 걸리는 요청: 0x78 Response Pending과 S3 타이머"
date: 2027-01-01 17:29:19 +0900
categories: [차량 SW, 프로젝트]
description: "처리 시간이 긴 UDS 요청에서 진단 세션이 만료되는 문제를 재현하고, 0x78 응답과 S3 타이머 처리를 추가한 기록"
tags: [차량 SW, UDS, NRC 0x78, S3, P2, 단위시험]
series: "STM32 UDS 진단 프로젝트"
---

## 궁금했던 것

UDS ECU는 정해진 시간 내에 응답해야 하며, 일정 시간 동안 요청이 없으면 기본 세션으로 복귀한다. 지금까지 구현한 서비스는 모두 짧은 시간 내에 처리가 완료되어 문제가 없었지만, Flash 삭제와 같은 작업은 수 초가 소요될 수 있다.

코드를 검토하던 중 처리 시간이 길어지면 최종 응답 직후 진단 세션이 만료되는 구조적 문제가 있음을 발견했다.

이번에 확인할 질문은 다음과 같다.

1. 0x78을 전송한 뒤 다음 응답까지 허용되는 시간은?
2. S3 타이머는 언제 중단되고 언제 다시 시작되는가?
3. 요청 처리 중 새로운 진단 요청이 들어오면 어떻게 처리하는가?

## 실험 환경

| 구분 | 구성 |
|---|---|
| 시험 환경 | macOS 호스트 단위시험, `bootloader/tests/test_boot_uds.c` |
| 시간 값 | P2 50 ms, P2* 5,000 ms, S3 5,000 ms |

## 가설

| 질문 | 실험 전 예상 |
|---|---|
| 0x78을 보낸 뒤 다음 응답까지의 제한 시간은? | 50 ms |
| S3는 언제 멈추고 언제 다시 시작하나? | defaultSession으로 돌아가면 멈추고, sessionTimeout이 발생하면 다시 시작한다. |
| 처리 중에 다른 요청이 오면 어떻게 하나? | 다른 요청을 처리하고 있으므로, 현재 요청이 완료된 후 다시 요청하도록 한다. |

## 매뉴얼에서 확인한 것

### 1. 0x78을 보낸 뒤 다음 응답까지의 제한 시간은?

`0x78(ResponsePending)`을 전송한 이후 다음 응답까지 허용되는 시간은 `P2*Server_max`를 기준으로 한다. 이 프로젝트에서는 해당 시간을 5,000 ms로 설정한다. 이는 최초 응답 제한 시간인 `P2(50 ms)`와 구분된다.

작업이 완료되지 않은 경우 제한 시간이 만료되기 전에 `0x78`을 다시 전송하여 진단기가 계속 대기할 수 있도록 한다. 부트로더에서는 시간적 여유를 확보하기 위해 2초 간격으로 `0x78`을 전송한다.

    grep -n "P2" firmware/Core/Inc/app/uds.h

    32: #define UDS_P2_MS 50u       /* 0x10 응답에 알려 줄 P2Server_max (ms) */
    33: #define UDS_P2STAR_MS 5000u /* 0x10 응답에 알려 줄 P2*Server_max (ms, 응답에는 10 ms 단위) */

- 근거: AUTOSAR SWS Dcm R20-11, 7.4.4.6, SWS_Dcm_00024, 61쪽

### 2. S3는 언제 멈추고 언제 다시 시작하나?

요청을 받아 처리하는 동안에는 S3 타이머를 중단하고, 최종 응답을 전송한 시점부터 5초를 새로 계산한다. `0x78`은 최종 응답이 아니므로 S3 타이머를 다시 시작하지 않는다.

구현에서는 `bootloader/boot_uds.c`의 `boot_uds_poll()`이 해당 동작을 처리한다. 작업이 진행 중일 때는 S3 타임아웃을 확인하지 않으며, 작업이 완료되면 `s3_deadline`을 갱신한다.

- 근거: AUTOSAR SWS Dcm R20-11, 7.4.4.14, SWS_Dcm_00140 및 SWS_Dcm_00141, 78~79쪽

### 3. 처리 중에 다른 요청이 오면 어떻게 하나?

동일한 진단기에서 새로운 요청이 들어오면 현재 요청의 처리가 완료될 때까지 수신하지 않는다. 다른 진단기에서 요청이 들어오는 경우에는 설정에 따라 NRC `0x21`(BusyRepeatRequest)을 반환하거나 응답하지 않을 수 있다.

이번 부트로더는 단일 진단기 환경을 전제로 하므로 처리 중에 들어오는 새로운 요청을 수신하지 않는 방식으로 구현한다.

구현 위치: `bootloader/boot_uds.c`의 `boot_uds_handle()`

- `u->pend`가 설정되어 있으면 `return 0`으로 새로운 요청 처리를 중단한다.

- 근거: AUTOSAR SWS Dcm R20-11, SWS_Dcm_00557, SWS_Dcm_00788, SWS_Dcm_00790, 56쪽

## 양산 구조와 다른 점

- 한 번에 하나의 긴 작업만 처리하며, 여러 진단기의 동시 요청은 고려하지 않는다.
- AUTOSAR Dcm에서 지원하는 `0x78` 전송 횟수 제한 기능은 구현하지 않았다.

## 실습 저장소

- [stm32-uds-diagnostics](https://github.com/hyun-devlog/stm32-uds-diagnostics)
  - 매뉴얼 노트: `docs/manual/dcm-pending.md`
  - 작업 이슈: [#18](https://github.com/hyun-devlog/stm32-uds-diagnostics/issues/18)

## 참고자료

- [AUTOSAR SWS Diagnostic Communication Manager R20-11](https://www.autosar.org/fileadmin/standards/R20-11/CP/AUTOSAR_SWS_DiagnosticCommunicationManager.pdf)

## 용어 정리

| 용어 | 뜻 |
|---|---|
| P2 / P2* | 진단기가 최초 응답을 기다리는 시간 / NRC `0x78` 수신 후 다음 응답까지 허용되는 시간 |
| S3 | 다음 진단 요청이 일정 시간 동안 없을 때 ECU가 기본 세션으로 복귀하기까지의 시간 |
| NRC 0x78 | 요청을 정상적으로 수신했으며, 처리가 아직 완료되지 않았음을 알리는 응답 코드 |