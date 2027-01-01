---
title: "[AUTOSAR] Software Architecture"
date: 2026-12-08 21:55:00 +0900
categories: [차량 SW, TIL]
description: "Software Architecture: BSW, ASW, RTE"
tags: [차량 SW, AUTOSAR]
series: "AUTOSAR 공부 기록"
---

## AUTOSAR Software Architecture

AUTOSAR SW는 크게 **3개 계층**으로 구성된다.

```
+-------------------------------------------------+
|   Application SW (ASW)                          |
|   [SWC] [SWC] [SWC] ...                         |
+-------------------------------------------------+
|   RTE (Runtime Environment)                     |
+-------------------------------------------------+
|   Basic SW (BSW)                                |
+-------------------------------------------------+
|   Microcontroller (Hardware)                    |
+-------------------------------------------------+
```

| 계층 | 역할 | 만드는 주체 |
|---|---|---|
| ASW (Application SW) | 제품을 제어하는 **핵심 기능, 로직** 구현 | OEM, 부품사 |
| RTE (Runtime Environment) | ASW와 BSW, SWC와 SWC를 **연결** | Tool이 자동 생성 (Code Generation) |
| BSW (Basic SW) | 여러 제어기가 공통으로 쓰는 기능을 **표준화** | 표준 기반 (BSW 벤더 등) |

## ASW (Application SW) 

제품을 제어하기 위한 **실질적인 로직**을 구현하는 영역 
- OEM이나 부품사 고유의 핵심 기능을 담당한다.
- BSW에 구현된 표준 기능을 가져다 쓸 수 있다.
- 여러 개의 **SWC (Software Component)**로 구성된다.

**SWC (Software Component)**
- 독립적인 의미를 가지는 기능 단위 
- 외부와 주고받는 **인터페이스를 정의**해야 한다.
- 컴포넌트를 나누는 규칙은 따로 없으므로, 기능의 의미를 고려해 적절히 나눈다. 
- 잘 나누면 **유지보수가 편해지고 재사용성이 높아진다**.

## RTE (Runtime Environment)

ASW와 BSW를 연결하고, ASW 안의 **SWC끼리도 연결**하는 영역
- 사람이 직접 구현하지 않고, 보통 **Tool의 Code Generation**으로 만들어진다.
- RTE의 의미를 제대로 이해하려면 **AUTOSAR 개발 방법론**을 알아야 한다.


## BSW (Basic Software)

여러 제어기가 공통으로 사용하는 기능을 **표준화**한 영역 
- 예시: 통신 (CAN 등), OS (AUTOSAR SW의 전체 실행 관리)
- **핵심 역할**: 하드웨어에 의존적인 부분을 담당해 **ASW를 하드웨어로부터 분리**한다. 
  → 하드웨어가 바뀌어도 ASW는 그대로 재사용할 수 있다.


> **💡 한 줄 요약**
> AUTOSAR SW는 핵심 로직을 담은 **ASW**, 하드웨어 의존 기능을 표준화한 **BSW**, 둘을 연결하는 자동 생성 계층 **RTE**로 나뉘어, 응용 SW를 하드웨어와 분리해 재사용성을 높인다.

## 참고 자료

- 인프런: [AUTOSAR] 신입사원에게 들려주는 AUTOSAR 기초 개념 완성
