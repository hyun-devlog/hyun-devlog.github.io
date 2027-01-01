---
title: "[UDS] 진단통신 개요"
date: 2026-12-12 14:24:00 +0900
categories: [차량 SW, TIL]
description: "진단통신의 등장 배경과 개요"
tags: [차량 SW, UDS]
series: "UDS 진단통신"
---

## 진단통신이란?

외부 **진단기**를 차량에 연결해 제어기의 상태를 확인하고 조작하는 통신

**진단통신으로 하는 일**

| 기능 | 대표 UDS 서비스 (SID) |
|---|---|
| SW 내부 데이터 값 확인 | 0x22 ReadDataByIdentifier |
| SW 내부 데이터 값 변경 | 0x2E WriteDataByIdentifier |
| SW 다운로드 (재프로그래밍) | 0x34 / 0x36 / 0x37 (RequestDownload, TransferData, RequestTransferExit) |
| 제어기 재부팅 | 0x11 ReadDTCInformation |

## 진단 통신에 CAN을 쓰는 이유

제어기가 늘어날수록 1:1 배선은 너무 많아지고 복잡해진다.
그래서 CAN은 **공통선(버스) 하나에 모든 제어기를 연결**하는 **버스형 토폴로지**를 쓴다.

- 제어기는 버스에만 연결하면 되므로 **배선이 단순**하다.
- 여러 제어기와 **간편하게 통신**할 수 있다.
- 메시지는 **브로드캐스트**로 전송된다. 모든 제어기가 받고, 쓸지 말지는 받는 쪽이 정한다. 
- 메시지는 주소가 아니라 **ID**로 구분한다. 

> 💡 진단기는 차량의 **모든 제어기와 통신**해야 한다.
> 버스 한 곳에만 연결하면 모든 제어기에 닿을 수 있다는 점이 진단통신에서 CAN의 큰 장점이다.

## CAN 커넥터 

- 물리적으로 **2가닥의 선**이 필요하다: **CAN_H**, **CAN_L**
- CAN_H는 CAN_H끼리, CAN_L은 CAN_L끼리 연결한다.
- 커넥터 핀 배치는 표준으로 정해져 있다. 

| 커넥터 | CAN_H | CAN_L | 주로 쓰는 곳 |
|---|---|---|---|
| D-Sub 9핀 (CiA 303-1) | 7번 | 2번 | 개발 장비, 계측 장비 |
| OBD-II 16핀 (SAE J1962) | 6번 | 14번 | 차량의 진단 커넥터 |

## 통신 DB와 진단 프로토콜 

**통신 DB (메시지 정의표)**

| 메시지 ID | 전송 제어기 | 담기는 데이터 |
|---|---|---|
| ... | ... | ... |

- **OEM**이 차량 전체의 메시지 정의를 만들어 부품사에 제공한다.
- 부품사는 이 정의를 바탕으로 제어기를 개발한다.

**프로토콜**
- 메시지를 **바이트 단위**로 나누고, 각 바이트 값에 **명령어 의미를 매핑**해 둔 약속이다. (예: 첫 바이트가 `0x22`이면 "데이터 읽기 요청")
- **진단통신 Spec**: 진단 통신을 어떻게 구현할지 정의한 문서

## 표준화 

- OEM마다 진단 방식이 다르면 진단기와 제어기를 회사별로 따로 만들어야 한다. 그래서 **표준**이 필요하다.

| 표준화 기관 | 정식 명칭 |
|---|---|
| ISO | International Organization for Standardization |
| SAE International | Society of Automotive Engineers |
| ASAM | Association for Standardization of Automation and Measuring Systems |

### 대표적인 진단 / 계측 프로토콜 

| 프로토콜 | 표준 | 특징 |
|---|---|---|
| **UDS** (Unified Diagnostic Services) | ISO 14229 | 차량 제조사가 필요로 하는 다양한 진단 기능을 정의 |
| **OBD** (On-Board Diagnostics) | SAE J1979 / ISO 15031 등 | **법적 의무**사항 이며, 주로 **배기 가스** 관련 정보를 다룸 |
| **XCP** (Universal Measurement and Calibration Protocol) | ASAM | **변수 값 읽기/쓰기** (계측, 캘리브레이션)에 초점 |
| **J1939** | SAE J1939 | 트럭, 버스 등 **상용차**용 통신 및 진단 표준 |

> **💡 한 줄 요약**
> 진단통신은 진단기로 제어기의 데이터 확인, 변경, SW 다운로드, 고장 기록 조회 등을 하는 통신으로, 모든 제어기에 닿을 수 있는 CAN 버스 위에서 UDS, OBD, XCP 같은 표준 프로토콜로 구현된다.

## 참고 자료

- 인프런: UDS 진단통신 정복하기
