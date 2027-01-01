---
title: "[AUTOSAR] Application SWC 설계"
date: 2026-12-09 19:47:00 +0900
categories: [차량 SW, TIL]
description: "Application SWC 설계"
tags: [차량 SW, AUTOSAR]
series: "AUTOSAR 공부 기록"
---

## SWC 설계

### 주요 용어

| 용어 | 설명 |
|---|---|
| SWC (Software Component) | 독립적인 의미를 가지는 기능 단위 |
| Runnable | SWC의 동작을 구현하는 함수 |
| RTE Event (Trigger) | Runnable 이 실행되는 조건 |
| Port | 외부 SWC와 소통하기 위한 통로 |
| Authoring Tool | SWC, Composition, Port 등을 설계하는 Tool |
| BSW Configuration Tool | OS, 통신 등 BSW 모듈을 설정하고 RTE를 생성한 Tool | 

### 1. SWC와 Composition

| 종류 | 설명 |
|---|---|
| Atomic SWC | 더 이상 나눌 수 없는 최소 단위의 컴포넌트 |
| Composition | 여러 SWC를 담는 **쟁반** 역할<br>• 관리 편의를 위한 개념적인 묶음이며 **코드에는 영향이 없음** |
| **Root SW Composition** (Top-Level) | 시스템에서 실제로 쓰는 **모든 SWC를 포함**하는 가장 바닥의 Composition<br>• **반드시 1개** 존재해야 함 |

> 💡 모든 SWC는 **Root Composition에 올려야 사용**할 수 있다.
>  그 밖의 Composition은 성격별로 묶어 관리하고 싶을 때만 쓰는 **선택 사항**이다.

**SWC Type vs SWC Prototype**

| 구분 | 설명 | 비유 |
|---|---|---|
| SWC Type | 아직 Composition에 올리지 않은 상태 | 설계도 |
| SWC Prototype | Composition에 올려 실제로 사용하는 상태 | 설계도로 만든 실물 |

> SWC Type을 수정하면 그 Type으로 만든 Prototype에도 **자동으로 반영**된다.

**SWC Type의 종류**

| Type | 용도 |
|---|---|
| **Application SWC** | 일반적인 응용 로직 구현 (**주로 사용**) |
| Complex Device Driver SWC | 표준 BSW로 처리하기 어려운 하드웨어를 직접 제어 |
| ECU Abstraction SWC | ECU의 입출력(I/O) 하드웨어에 접근 |
| NvBlock SWC | 비휘발성 메모리(NVM) 데이터 관리 |
| Parameter SWC | 캘리브레이션 등 파라미터(상수) 값 제공 |
| Sensor Actuator SWC | 특정 센서, 액추에이터 처리 |
| Service SWC | BSW가 제공하는 표준 서비스를 표현 |
| Service Proxy SWC | 서비스를 다른 ECU로 전달하는 대리자 역할 |

### 2. Runnable과 OS Task

**Runnable** : SWC로 구현하려는 기능을 담는 함수 
- 제어기 SW에서 **실제로 호출되어야** 의미가 있다.
- 그래서 Runnable이 언제 실행될지 **Event**를 설계해야 한다. 

| Event | 실행 조건 |
|---|---|
| Init Event | ECU 시작 시 **1번만** 실행 |
| Timing Event | **일정 주기**로 반복 실행 |

**OS (BSW 모듈)**
- AUTOSAR SW 전체의 실행 흐름을 총괄한다.
- **Task 기반**으로 동작한다. 그래서 Runnable을 OS Task에 **매핑**해야 실제로 실행된다. 

**설정 순서**
1. Runnable 추가 → Code Generation (비어있는 Runnable 함수가 생성됨)
2. Event 설정 (Runnable이 호출될 조건)
3. OS Task 생성 및 기타 설정 
4. Runnable을 Task에 매핑 

### 3. Port 

외부 SWC와 **데이터를 주고받거나 함수를 호출**하기 위한 통로

**설정 순서**
1. **포트 설계**: 사용할 데이터 이름, 크기, 개수 등 세부 사항 정의 
2. **SWC에 포트 추가**
3. **Composition에서 포트 연결**

> Port를 추가하고 Code Generation을 하면 **RTE Header 파일에 RTE API**가 생성된다.
> SWC는 이 API로 다른 SWC와 통신한다.

### SWC 설계 흐름 정리 

```
SWC 생성 → Root Composition에 배치 → Runnable 생성 + Event 설정 → OS Task에 매핑 → Port 설계·추가·연결 → Code Generation (RTE API 생성)
```

> **💡 한 줄 요약**
> SWC를 Root Composition에 올리고, Runnable은 Event를 설정해 OS Task에 매핑해서 실행되게 하며, 외부와는 Port로 연결해 생성된 RTE API로 소통한다.

## 참고 자료

- 인프런: [AUTOSAR] 신입사원에게 들려주는 AUTOSAR 기초 개념 완성
