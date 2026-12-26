---
title: About
permalink: /about/
---

{% assign me = site.data.profile %}
{% assign series_groups = site.posts | where_exp: "p", "p.series" | group_by: "series" %}
{% assign project_posts = site.posts | where: "series", "STM32 UDS 진단 프로젝트" | reverse %}

안녕하세요, **{{ me.name }}**입니다. 👋

**차량 소프트웨어와 임베디드 시스템**을 공부하고 있습니다.
MCU 레지스터 제어부터 CAN 통신, UDS 진단까지 직접 구현하고, 실제 하드웨어 환경에서 검증한 내용을 기록합니다.
지금까지 **{{ site.posts.size }}개**의 학습 및 개발 기록을 작성했습니다.

> 직접 구현하고 검증하며, 동작 원리와 설계 근거를 설명할 수 있는 수준의 이해를 지향합니다.

## 지금 공부하는 것

- **차량 진단 통신**: CAN, ISO-TP, UDS 서비스(0x10, 0x11, 0x22/0x2E, 0x3E), DTC
- **MCU 펌웨어**: STM32 레지스터 제어, HAL 드라이버, 인터럽트(NVIC), 디버깅
- **부팅과 메모리**: 부트로더, 링커 스크립트, 메모리 맵, HEX·ELF 파일 구조
- **AUTOSAR**: 소프트웨어 아키텍처 및 Application SWC 설계
- **알고리즘**: 코딩 테스트 대비 그래프·트리 탐색

## 대표 프로젝트

### 🔎 mini-uds

STM32F407 MCU의 내부 온도를 CAN 통신을 통해 진단하는 UDS ECU와 Raspberry Pi에서 실행되는 진단기를 구현하는 프로젝트입니다. C++17을 기반으로 개발합니다.

- 저장소: [github.com/{{ site.github_username }}/mini-uds](https://github.com/{{ site.github_username }}/mini-uds)
{% if project_posts.size > 0 %}- 개발 기록:
{% for p in project_posts %}  - [{{ p.title }}]({{ p.url | relative_url }})
{% endfor %}{% endif %}

[전체 프로젝트 보기 →]({{ '/projects/' | relative_url }})

### 🚗 stm32-uds-diagnostics

STM32 기반 **UDS 진단 ECU(파워 윈도우)**와 Raspberry Pi 5 기반 **진단기 및 진단 게이트웨이**를 직접 구현하는 프로젝트입니다.

CAN 메시지 수신부터 ISO-TP 전송 계층, UDS 진단 서비스, DTC 판정 로직까지 단계적으로 구현하며, 설계 의도와 기술적 판단 근거, 문제 해결 과정 및 실험 결과를 기록하고 있습니다.

- 저장소: [github.com/{{ site.github_username }}/stm32-uds-diagnostics](https://github.com/{{ site.github_username }}/stm32-uds-diagnostics)
{% if project_posts.size > 0 %}- 개발 기록:
{% for p in project_posts %}  - [{{ p.title }}]({{ p.url | relative_url }})
{% endfor %}{% endif %}

[전체 프로젝트 보기 →]({{ '/projects/' | relative_url }})

## 연재 중인 시리즈

주제별 학습 내용을 여러 편의 글로 구성하여 체계적으로 정리하고 있습니다. 시리즈는 최근 게시글 작성 순으로 표시됩니다.

| 시리즈 | 편수 | 최근 글 |
|---|:-:|---|
{% for g in series_groups %}| **{{ g.name }}** | {{ g.items.size }}편 | [{{ g.items.first.title }}]({{ g.items.first.url | relative_url }}) |
{% endfor %}

[시리즈 전체 보기 →]({{ '/series/' | relative_url }})

## 다루는 도구

| 분야 | 사용 기술 및 도구 |
|---|---|
| 언어 | `C` `C++` |
| 하드웨어 | `STM32 (NUCLEO)` `Raspberry Pi 5` |
| 개발 환경 및 도구 | `STM32CubeMX` `STM32Programer` `CMake` `GoogleTest` `Git` |
| 통신 프로토콜 | `CAN` `ISO-TP` `UDS` `UART` |

## 이 블로그는 이렇게 기록합니다

- **개념 노트**: 학습 과정에서 접한 기술 개념과 동작 원리 정리
- **공부 기록 시리즈**: MCU, CAN, UDS, AUTOSAR 등 주제별 기술 학습 기록
- **프로젝트 기록**: 직접 구현한 기능의 설계 근거, 결함 분석 및 해결 과정, 실험을 통한 검증 결과
- **TIL**: 일별 학습 내용 및 새롭게 이해한 기술 정리

홈의 **활동 기록**에서 일별 학습 기록과 GitHub 활동을 함께 확인할 수 있습니다.

## 연락처

- GitHub: [@{{ site.github_username }}](https://github.com/{{ site.github_username }})
{% comment %}

{% endcomment %}

  <!-- 이메일을 공개하려면 아래 항목을 comment 블록 외부로 이동합니다. 블록 내부의 내용은 페이지에 표시되지 않습니다.
  - Email: [{{ site.email }}](mailto:{{ site.email }}) -->