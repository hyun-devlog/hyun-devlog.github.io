---
title: "[개념 노트] 01. 부트로더란?"
date: 2026-12-13 20:00:00 +0900
categories: [차량 SW, TIL]
description: "STM32 시스템 부트로더를 직접 실행해 보며 정리한 부트로더 개념"
tags: [차량 SW, 부트로더, STM32, BOOT0, 펌웨어, UDS]
# toc: false
series: "차량 SW 개념 노트" 
---

## 들어가며 

> **💡 한 줄 요약**
> Bootloader는 시스템 초기 구동 과정에서 실행되어 새로운 프로그램을 Flash 메모리에 기록하거나 기존 프로그램의 실행을 시작하는 소프트웨어이다.

## 학습 배경

[POST Code vs DTC 비교 프로젝트](https://hyun-devlog.github.io/posts/post-dtc-04/)를 해보면서 RRC Lite 펌웨어를 다운로드하기 위해 BOOT 버튼을 누른 상태에서 RST 버튼을 누른 후 BOOT 버튼을 해제하는 절차를 수행했다. 

정해진 절차에 따라 펌웨어를 다운로드 할 수 있었지만, 이 과정에서 MCU 내부적으로 어떤 동작이 이루어지는지 궁금해졌다.

또한 부트로더는 향후 학습할 **UDS 기반 ECU 재프로그래밍(Programming)**과도 밀접하게 관련된 개념이다. 

## 부트로더란?

- Flash 메모리에 새로운 프로그램을 기록하려면 기존 데이터를 지우고 새로운 데이터를 기록하는 과정이 필요하다. 
- 이러한 작업은 ST-LINK와 같은 외부 프로그래밍 장비를 이용하거나, MCU 내부에서 실행되는 부트로더를 통해 수행할 수 있다. 
- 부트로더를 활용하면 UART, USB, CAN 등의 통신 인터페이스를 통해 펌웨어를 업데이트할 수 있다.

## 부트로더의 종류 

| 구분 | 개발 주체 | 저장 위치 | 대표 사례 |
|---|---|---|---|
| 시스템 부트로더 | MCU 제조사 (ST) | MCU 내부의 별도 메모리 영역 (System Memory) | STM32 시스템 부트로더 |
| 사용자 부트로더 | 제품 개발자 | 일반적으로 사용자 Flash 메모리의 시작 영역 | 차량 ECU의 Flash Bootloader |
| PC 및 Linux 환경의 부트로더 | 시스템 및 OS 개발자 | 디스크, EEPROM 등 | GRUB, Raspberry Pi EEPROM 부트로더 | 

## 실험 및 검증 

### 실험 방법 

1. Raspberry Pi에서 `candump -td can0` 실행 
2. RRC Lite의 RST 버튼만 눌러 리셋
3. BOOT 버튼을 누른 상태에서 RST 버튼을 누른 후 BOOT 버튼 해제 
4. 다시 RST 버튼만 눌러 리셋 
5. (선택) 3번 상태에서 STM32Programmer로 연결한 후 Memory & File editing에서 Address 0x1FFF0000, Size 0x100으로 설정하여 메모리 읽기(Read)수행

### 실험 결과 

| 실험 항목 | 관찰 결과 | 동작 및 원인 분석 |
|---|---|---|
| 2. RST 버튼만 눌러 리셋 | `321 [4] 01 02 03 04`부터 1초 간격으로 프레임 송신 재개 | BOOT0가 0이므로 메인 Flash(`0x08000000`)에서 부팅한다. 사용자 펌웨어가 처음부터 실행되면서 `txData[0]`도 `0x01`로 초기화된다. |
| 3. BOOT 버튼을 누른 상태에서 리셋 | CAN 프레임 송신 중단 | BOOT0가 1이고 BOOT1이 0이므로 시스템 메모리의 ST 시스템 부트로더가 실행된다. 사용자 펌웨어가 실행되지 않아 기존 CAN1 프레임 송신이 중단된다. |
| 4. RST 버튼만 눌러 다시 리셋 | `0x01`부터 프레임 송신 재개 | 시스템 부트로더는 연결을 대기할 뿐 Flash 메모리를 삭제하지 않는다. 기존 사용자 펌웨어가 메인 Flash에 유지되어 다시 실행된다. |
| 5. 시스템 메모리(`0x1FFF0000`) 읽기 | 데이터 읽기 가능. 첫 8바이트에서 `0x2000xxxx`, `0x1FFF0000` 형태의 두 값 확인 | 시스템 메모리의 시작 영역에는 부트로더의 벡터 테이블이 위치한다. 첫번째 값은 초기 스택 포인터 (RAM 주소), 두 번째 값은 리셋 핸들러 주소 (시스템 메모리 영역)를 나타낸다. |

### 실험을 통해 확인하고자 하는 내용 

- BOOT 버튼은 부트로더를 직접 실행하는 버튼이 아니라, **리셋 시 MCU의 부팅 메모리 영역을 선택하는 수단**이다.
- 시스템 부트로더에 진입하는 것만으로는 기존 펌웨어가 삭제되지 않는다. Flash 메모리의 삭제 및 기록은 PC 측 프로그래밍 도구가 해당 명령을 전송할 때 수행된다.

## 학습 내용 점검 

**Q1. STM32 시스템 부트로더는 어디에 저장되며, 일반적인 Flash 삭제 작업의 영향을 받지 않는 이유는 무엇인가?**

- STM32F407의 시스템 부트로더는 **시스템 메모리(0x1FFF0000 ~ 0x1FFF77FF, 30KB)**에 저장되어 있다.
- 시스템 메모리는 사용자 펌웨어가 저장되는 **메인 Flash(0x08000000 ~)**와 별도의 메모리 영역이다. ST가 제조 과정에서 부트로더를 기록하며, 사용자가 일반적인 프로그래밍 작업을 통해 삭제하거나 수정할 수 없다.
- 실제로 확인한 STM32CubeProgrammer 로그에도 `Erasing Internal memory sector 0`이 출력되었다. 이는 메인 Flash의 Sector 0에 대한 삭제 작업이며, 시스템 메모리는 해당 작업의 대상이 아니다.
- 따라서 사용자 펌웨어가 손상되더라도 시스템 부트로더에 정상적으로 진입할 수 있다면 펌웨어를 다시 다운로드하여 복구할 수 있다.

**Q2. BOOT 버튼은 MCU의 어떤 Pint에 연결되며, MCU는 해당 Pin의 상태를 언제 확인하는가?**

- BOOT 버튼은 BOOT0 Pin에 연결되어 있다. 평상시에는 Low(0) 상태를 유지하며, 버튼을 누르면 High(1) 상태가 된다.
- STM32F407은 BOOT0와 BOOT1(PB2)의 상태 조합에 따라 부팅 메모리 영역을 결정한다. 

| BOOT1 | BOOT0 | 부팅 메모리 영역 |
|---|---|---|
| X | O | 메인 Flash (사용자 펌웨어) |
| 0 | 1 | 시스템 메모리 (ST 시스템 부트로더) |
| 1 | 1 | 내장 SRAM |

- MCU는 리셋 이후 **SYSCLK의 네 번째 상승 에지에서 BOOT Pin의 상태를 Latch한다.**
- 따라서 부팅 모드가 결정될 때까지 BOOT 버튼을 누르고 있으면 이후 버튼을 해제하더라도 선택된 부팅 모드가 유지된다. 이것이 BOOT 버튼을 누른 상태에서 RST 버튼을 누른 후 BOOT 버튼을 해제하는 이유이다.
- 선택된 메모리 영역은 주소 `0x08000000`에도 매핑(Alias)되며, CPU는 해당 영역의 벡터 테이블을 참조하여 실행을 시작한다. 

**Q3. 실제 차량 ECU의 펌웨어는 정비 과정에서 어떤 방식으로 업데이트되는가?**

- 차량 ECU의 펌웨어를 업데이트할 때는 일반적으로 물리적인 BOOT 버튼을 사용하지 않는다. 차량에 장착된 ECU를 직접 분리하여 버튼을 조작하는 방식은 정비 환경에 적합하지 않기 때문이다.
- 대신 ECU 개발사가 Flash 메모리의 앞부분에 **사용자 부트로더(Flash Bootloader)**를 구현하고, 진단기가 OBD 진단 커넥터를 통해 CAN 기반 UDS 명령을 전송하여 재프로그래밍을 수행한다. 

| 순서 | UDS 서비스 | 역할 |
|---|---|---|
| 1 | `0x10 03` | 확장 진단 세션(Extended Diagnostic Session) 진입 |
| 2 | `0x10 02` | 프로그래밍 세션(Programming Session) 진입 및 부트로더 실행 전환 |
| 3 | `0x27` | 보안 접근(Security Access)을 통한 접근 권한 확인 |
| 4 | `0x31` | 루틴 제어(Routine Control)를 통한 Flash 메모리 삭제 |
| 5 | `0x34` / `0x36` / `0x37` | 다운로드 요청 / 데이터 전송 / 전송 종료 |
| 6 | `0x31` | 루틴 제어를 통한 펌웨어 무결성 검증 |
| 7 | `0x11` | ECU 리셋 및 새로운 펌웨어 실행 |

- 즉, **BOOT Pin은 하드웨어 신호를 통한 부팅 모드 선택 방식**이며, **UDS 프로그래밍 세션은 소프트웨어 명령을 통한 재프로그래밍 진입 방식**이다.
- STM32F407의 시스템 부트로더 역시 USART1뿐만 아니라, CAN2, USB 등의 통신 인터페이스를 통한 펌웨어 다운로드를 지원한다. 

## 핵심 개념 한 문장으로 정리 

Bootloader는 시스템 초기 구동 과정에서 실행되어 통신 인터페이스를 통해 새로운 펌웨어를 기록하거나 기존 펌웨어의 실행을 시작하는 소프트웨어로, STM32에서는 BOOT Pin을 통해 차량 ECU에서는 UDS 프로그래밍 세션 등을 통해 진입할 수 있다.

## 용어 정리 

- **Bootloader**: 시스템 초기 구동 과정에서 실행되어 프로그램을 기록하거나 기존 프로그램의 실행을 시작하는 소프트웨어
- **System Memory**: STM32 내부에 ST가 시스템 부트로더를 저장해 둔 별도의 메모리 영역 
- **BOOT0/BOOT1**: STM32F407의 리셋 이후 부팅 메모리 영역을 결정하는 데 사용되는 Pin 
- **Latch**: 특정 시점의 신호 값을 저장하고 유지하는 동작. BOOT Pin의 상태는 리셋 이후 정해진 시점에 Latch 된다.
- **Vector Table**: 초기 스택 포인터와 리셋 및 인터럽트 핸들러의 주소가 저장된 테이블
- **Flash Memory**: 전원 공급이 중단되어도 저장된 데이터가 유지되는 비휘발성 메모리 
- **ST-LINK**: ST에서 제공하는 디버거 및 프로그래머. RRC Lite에는 내장되어 있지 않다. 
- **STM32CubeProgrammer**: STM32의 메모리 읽기, 쓰기 및 펌웨어 다운로드를 지원하는 ST의 소프트웨어 도구
- **UDS(Unified Diagnostic Services, ISO 14229)**: 차량 ECU의 진단 및 재프로그래밍 기능 등을 정의하는 진단 통신 표준
- **Programming Session**: ECU 재프로그래밍을 수행하기 위한 UDS 진단 세션 (`0x10 02`)

## 참고 자료
- [AN2606: STM32 시스템 부트로더 (STM32F40x 지원 인터페이스: USART1, CAN2, USB 등)](https://www.st.com/resource/en/application_note/cd00167594-stm32-microcontroler-system-memory%20-Boot-mode-stmicroelectronics.pdf)
- [AN3155: 부트로더의 USART 프로토콜](https://www.st.com/resource/en/application_note/an3155-how-to-use-the-usart-protocol-in-the-bootloader-on-stm32-mcus-stmicroelectronics.pdf)
- [RM0090: STM32F407 참조 매뉴얼 — 2.3 Memory map, 2.4 Boot configuration](https://www.st.com/resource/en/reference_manual/rm0090-stm32f405415-stm32f407417-stm32f427437-and-stm32f429439-advanced-armbased-32bit-mcus-stmicroelectronics.pdf)
- [Wikipedia: Unified Diagnostic Services (UDS 서비스 목록)](https://en.wikipedia.org/wiki/Unified_Diagnostic_Services)
- [Wikipedia: Bootloader](https://en.wikipedia.org/wiki/Bootloader)
