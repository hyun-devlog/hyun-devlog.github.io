---
title: "[AUTOSAR] AUTOSAR와 산출물"
date: 2026-12-07 20:45:00 +0900
categories: [차량 SW]
description: "AUTOSAR 개념과 AUTOSAR가 제공하는 산출물"
tags: [차량 SW, AUTOSAR]
series: "AUTOSAR 공부 기록"
---

## 핵심 개념

AUTOSAR : AUTomotive Open System ARchitecture (차량용 공개 시스템 아키텍처)
- 자동차 ECU 소프트웨어를 표준화하기 위해 만들어진 아키텍처

### 도입 배경

**1. 자동차의 전자화** 
- 차량 기능이 SW로 제어되면서 SW를 실행할 컴퓨터가 필요해짐
- 이 역할을 하는 하드웨어를 **제어기(ECU)** 라고 하며, 그 핵심은 작은 컴퓨터인 **MCU**
- 조향, 제동, 램프, 구동모터, 충전기, BMS 등 **부품마다 별도의 제어기**가 존재함

**2. 자동차 업계 구조** 

| 구분 | 역할 |
|---|---|
| OEM (완성차 업체) | 차량 전체 시스템·통신·설계, 부품 요구사항 제시, 부품 업체 선정 |
| Tier1 (부품 업체) | OEM 요구사항에 맞춰 부품을 개발·납품 (입찰을 거쳐 선정) |

※ 일부 부품이나 기능은 OEM이 직접 개발하기도 함

**3. 문제점과 해결**

- 문제: 업체마다 SW 아키텍처를 따로 설계해 **중복 개발로 비효율과 낭비**가 생김 
- 해결: **표준 아키텍처(AUTOSAR)**를 도입해 **개발 기간을 줄이고 SW 품질을 높임**

### 산출물

| 산출물 | 설명 |
|---|---|
| Methodology (개발 방법론) | AUTOSAR 기반 SW 개발 프로세스를 표준화한 방법론<br>• 개발 과정을 여러 단계로 나눔<br>• 단계마다 **Input / 수행 주체 / 작업 / Output** 을 정의함<br>• AUTOSAR 기반 SW는 이 방법론을 따라 개발해야 함 |
| Description (.arxml) | AUTOSAR에서 정의한 데이터 교환 포맷 (Data Exchange Format)<br>• 개발 관련 정보는 AUTOSAR가 정한 형식으로 작성하는 것이 규칙<br>• 이때 사용하는 파일 포맷이 **arxml** (AUTOSAR XML) |
| Software Architecture | AUTOSAR에서 표준화한 ECU SW의 계층 구조<br>• **Application Layer**: 차량 기능을 구현하는 SW Component (SWC)<br>• **RTE (Runtime Environment)**: SWC 간, SWC와 BSW 간 통신을 연결하는 중간 계층<br>• **BSW (Basic Software)**: 하드웨어 제어, 통신, 진단 등 공통 기능을 제공하는 하위 계층<br>• 계층이 나뉘어 있어 Application이 하드웨어와 독립적으로 개발되고 재사용됨 |

> **💡 한 줄 요약**
> **AUTOSAR** 는 ECU마다 제각각이던 SW 구조를 **표준 아키텍처, 개발 방법론, 데이터 포맷(arxml)** 으로 통일해 개발 효율과 품질을 높이는 자동차 SW 표준이다.

## 참고 자료

- 인프런: [AUTOSAR] 신입사원에게 들려주는 AUTOSAR 기초 개념 완성
