---
title: "[개념 노트] 05. 메모리 맵과 벡터 테이블"
date: 2026-12-16 09:50:00 +0900
categories: [차량 SW, TIL]
description: "STM32F407의 주소 공간에 Flash, RAM, Bootloader, 주변장치가 어떻게 배치되어 있는지와 Reset·Interrupt 때 CPU가 어디로 갈까?"
tags: [차량 SW, STM32, 메모리 맵, 벡터 테이블, Cortex-M, 인터럽트]
# toc: false
series: "차량 SW 개념 노트" 
---

## 들어가며 

> **💡 한 줄 요약**
> STM32는 Flash, RAM, Bootloader, 주변장치 레지스터를 하나의 **주소 공간**에 배치하며, Vector Table을 통해 Reset과 Interrupt 발생 시 실행할 위치를 결정한다.

## 왜 이 개념을 정리하나 

프로젝트를 진행하면서 여러 주소를 접했지만, 각각의 의미를 개별적으로만 이해하고 넘어갔다.

| 발생 위치 | 주소 | 확인한 내용 |
|---|---|---|
| 펌웨어 다운로드 | `0x08000000` | 펌웨어가 기록되는 시작 주소 |
| CubeProgrammer 경고 | `0x1FFF7A22` | `Could not read NVM size` |
| CubeProgrammer 로그 | `0x1FFFC000` | 연결 과정에서 16 바이트 읽기 |
| Bootloader | `0x1FFF0000` | ST 시스템 부트로더 위치 |
| `nm` 분석 | `0x20020000` | Stack 최상단 주소 (`_estack`) |

이번에는 각 주소가 하나의 **메모리 지도에서 어디에 위치하는지** 정리한다. 


## 메모리 맵이란 

- Cortex-M4는 32비트 주소 체계를 사용하므로 `0x00000000` 부터 `0xFFFFFFFF`까지 총 **4GB의 주소 공간**을 가진다. 
- 실제 STM32F407의 메모리는 이보다 훨씬 작다. 플래시는 512 KB, SRAM은 192 KB다. 따라서 실제 메모리가 할당되지 않은 주소 영역도 많다.
- Flash, RAM, 주변 장치(GPIO, UART, CAN 등)를 주소 공간의 정해진 위치에 배치한 구조를 **Memory Map**이라고 한다. 
- 주변 장치도 고유한 주소를 가진다. 예를 들어 USART1의 데이터 Register에 값을 쓰는 것은 특정 메모리 주소에 값을 쓰는 것과 같다. 이를 **Memory-Mapped I/O**라고 한다. 


## STM32F407 Memory Map

```
 0xFFFF_FFFF ┌──────────────────────────────┐
             │ Cortex-M4 내부 장치           │ 0xE000_0000~  NVIC, SysTick, SCB(VTOR)
 0xE000_0000 ├──────────────────────────────┤
             │ (외부 메모리 영역, FSMC 등)    │
 0x6000_0000 ├──────────────────────────────┤
             │ 주변장치 (AHB2)               │ 0x5000_0000~  USB OTG FS
 0x5000_0000 ├──────────────────────────────┤
             │ 주변장치 (AHB1)               │ 0x4002_0000~  GPIOA~, RCC, 백업 SRAM
             │ 주변장치 (APB2)               │ 0x4001_0000~  USART1 = 0x4001_1000
             │ 주변장치 (APB1)               │ 0x4000_0000~  CAN1  = 0x4000_6400
 0x4000_0000 ├──────────────────────────────┤
             │ SRAM2 16 KB                   │ 0x2001_C000~
             │ SRAM1 112 KB                  │ 0x2000_0000~  ← 우리 .data, .bss, 스택
 0x2000_0000 ├──────────────────────────────┤      (끝 = 0x2002_0000 = _estack)
             │ 옵션 바이트                   │ 0x1FFF_C000~  ← CubeProgrammer가 연결 때 읽음
             │ 플래시 크기 레지스터          │ 0x1FFF_7A22   ← "NVM size" 경고의 주소
             │ 고유 ID (96비트)              │ 0x1FFF_7A10
             │ OTP                           │ 0x1FFF_7800~
             │ 시스템 메모리 30 KB           │ 0x1FFF_0000~  ← ST 부트로더
 0x1FFF_0000 ├──────────────────────────────┤
             │ CCM RAM 64 KB                 │ 0x1000_0000~  CPU 전용 RAM
 0x1000_0000 ├──────────────────────────────┤
             │ 메인 플래시 512 KB            │ 0x0800_0000~  ← 우리 펌웨어
 0x0800_0000 ├──────────────────────────────┤
             │ 부팅 별칭 (alias)             │ 0x0000_0000~  BOOT 핀이 고른 메모리가 여기 겹쳐 보임
 0x0000_0000 └──────────────────────────────┘
```

| 영역 | 크기 | 구현 프로젝트 내부 |
|---|---|---|
| Main Flash | 512 KB | Firmware 10384 B (Sector 0 안) |
| SRAM1 + SRAM2 | 128 KB (이어져 있음) | `.data` 16 B, `.bss` 188 B, Stack |
| CCM RAM | 64 KB | 아직 안 씀 |
| System Memory | 30 KB | ST Bootloader |
| Option Byte | 16 B | 읽기 보호, 워치독 방식(`WDG_SW`) 등 |
| 주변 장치 | - | GPIO, USART1, CAN1 레지스터 |

## Vector Table

Vector Table은 Reset, 예외, Interrupt가 발생했을 때 CPU가 실행할 주소를 저장한 표다. 

- 각 항목은 4바이트로 구성된다.
- 항목의 위치는 예외 또는 인터럽트 번호에 따라 결정된다. 

| 칸 | 주소 (오프셋) | 내용 | 프로젝트 펌웨어 값 |
|---|---|---|---|
| 0 | `0x00` | 초기 스택 주소 | `0x20020000` |
| 1 | `0x04` | Reset | `0x080022cd` (Reset_Handler + 1) |
| 2 | `0x08` | NMI | `0x08002109` |
| 3 | `0x0C` | HardFault | `0x08002111` |
| … | | MemManage, BusFault, UsageFault, SVC, PendSV … | |
| 15 | `0x3C` | SysTick | `HAL_Delay`가 쓰는 1 ms 타이머 |
| 16 + n | `0x40 + 4n` | 주변장치 인터럽트 n번 | 예: CAN1_RX0, USART1 |

- **0번 항목만 실행 함수의 주소가 아니다.** 초기 Stack Pointer(SP)에 설정할 주소다. 나머지 항목은 실행할 예외 처리 함수의 주소다. 
- 함수 주소의 최하위 비트가 1인 이유는 Cortex-M이 Thumb 명령어 집합을 사용하기 때문이다. 이 Bit는 Thumb 상태를 나타낸다. 

### CPU가 Vector Table을 Reset하는 순간 

1. **Reset**: 하드웨어가 Vector Table의 0번 항목을 SP에, 1번 항목을 PC에 설정한다. 이후 `Reset_Handler`부터 실행한다.
2. **Interrupt**: CAN 프레임 도착 등 Interrupt가 발생하면 NVIC가 해당 Interrupt를 처리하고, CPU는 Vector Table에서 해당 Interrupt의 처리 함수 주소를 읽는다. 
3. **Vector Table 위치 확인**: VTOR 레지스터(`0xE000ED08`)가 Vector Table의 기준 주소를 나타낸다. Reset 직후에는 기본값이 0이므로 부팅 별칭을 통해 Main Flash의 Vector Table을 참조한다. 

## 직접 확인해보기

### 실험 1. 주변 장치 주소 확인 

CMSIS 헤더 파일에서 메모리와 주변장치의 기본 주소 확인 

```bash
grep -n -E "define (FLASH_BASE|SRAM1_BASE|SRAM2_BASE|CCMDATARAM_BASE|PERIPH_BASE|CAN1_BASE|USART1_BASE|GPIOA_BASE) " \
  Drivers/CMSIS/Device/ST/STM32F4xx/Include/stm32f407xx.h
```
| 이름 | 헤더 값 | 실제 주소 |
|---|---|---|
| `FLASH_BASE` | `0x08000000` | |
| `CCMDATARAM_BASE` | `0x10000000` | |
| `SRAM1_BASE` | `0x20000000` | 112 KB |
| `SRAM2_BASE` | `0x2001C000` | SRAM1 바로 뒤 → 둘을 합쳐 128 KB |
| `PERIPH_BASE` | `0x40000000` | |
| `CAN1_BASE` | `APB1PERIPH_BASE + 0x6400` | `0x40006400` |
| `USART1_BASE` | `APB2PERIPH_BASE + 0x1000` | `0x40011000` |
| `GPIOA_BASE` | `AHB1PERIPH_BASE + 0x0000` | `0x40020000` |

HAL에서 쓰던 `CAN1`, `USART1`은 결국 이 **주소**다.

### 실험 2. Vector Table 보기 

```bash
arm-none-eabi-objdump -s -j .isr_vector build/Debug/ecu_sim.elf | head -12
```
```
 8000000 00000220 cd220008 09210008 11210008
 8000010 19210008 21210008 29210008 00000000
 8000020 00000000 00000000 00000000 31210008
 8000030 3d210008 00000000 49210008 55210008
 8000040 1d230008 1d230008 1d230008 1d230008
 8000050 1d230008 1d230008 1d230008 1d230008
```
| 칸 | 값 | 뜻 |
|---|---|---|
| 0 | `0x20020000` | 초기 SP |
| 1 | `0x080022cd` | Reset_Handler (+1 = Thumb) |
| 2~6 | `0x08002109` ~ `0x08002129` | NMI, HardFault, MemManage, BusFault, UsageFault |
| 7~10, 13 | `0x00000000` | 예약 |
| 11, 12, 14 | `0x08002131`, `0x0800213d`, `0x08002149` | SVC, DebugMon, PendSV |
| 15 | `0x08002155` | SysTick |
| 16~ | `0x0800231d` **반복** | 주변장치 인터럽트 전부 `Default_Handler` |

- **0~15번 공통 예외**는 CubeMX가 stm32f4xx_it.c에서 각 처리 함수를 생성해 두기 때문에 서로 다른 주소를 가리킨다.
- **16번 이후 주변장치 인터럽트**는 아직 활성화하지 않아 weak 기본 구현인 `Default_Handler`(무한 루프)의 동일한 주소를 가리킨다. 이후 CAN 수신 인터럽트를 활성화하면 해당 항목이 별도의 처리 함수 주소로 변경될 것이다.
- `Default_Handler(0x0800231c)`는 `Reset_Handler(0x080022cc)` 바로 뒤에 배치되어 있다. 두 주소의 차이는 `0x50`(80 bytes)이며, 이는 `Reset_Handler`의 코드가 차지하는 크기와 일치한다. 

![experience_result](/assets/img/posts/can-lab/5_experience.png)

## Q&A

**Q1. 왜 Flash, RAM, 주변장치를 하나의 주소 공간에 배치할까?**

- CPU는 주소를 이용한 읽기와 쓰기 명령으로 메모리와 주변장치를 다룰 수 있다. 
- Flash에서 명령어를 읽고, RAM에 변수를 저장하고, UART로 데이터를 전송하는 과정 모두 주소를 통한 접근으로 처리할 수 있다.
- 따라서 C 언어의 **포인터**를 이용해 주변장치 레지스터에도 접근할 수 있다. HAL 내부의 `USART1->DR = data;`는 결국 `0x40011004` 주소에 값을 쓰는 동작이다.
- x86 PC는 메모리 주소 공간과 별도로 **I/O 포트 공간**을 사용하기도 한다. POST 포트 `0x80`과 디버그 포트 `0x402`가 이에 해당한다. Cortex-M에는 이러한 별도 I/O 포트 공간이 없다.

**Q2. CAN 프레임이 도착하면 CPU는 어떻게 처리 함수를 찾을까?**

- CAN Controller가 Interrupt를 발생시키면 NVIC가 해당 Interrupt를 처리한다. 
- CPU는 `VTOR + 4 x (16 + Interrupt 번호)`에 해당하는 주소에서 처리 함수의 주소를 읽는다. 앞의 16개 항목은 Reset, HardFault 등 Cortex-M의 기본 예외에 할당되어 있다.
- 처리 함수 이름은 시작 파일에 정의되어 있다. 예를 들어 `CAN1_RX0_IRQHandler`를 직접 구현하면, weak로 선언된 기본 `Default_Handler` 대신 사용자 함수가 Vector Table에 연결된다. 
- `nm`에서 확인한 W 표시는 해당 심볼이 weak로 선언되었음을 의미한다.
- 현재는 Interrupt를 활성화하지 않아 해당 항목들이 기본 `Default_Handler`를 가리킨다. 이후 CAN 수신 인터럽트를 활성화하면 해당 항목이 변경되는 것을 확인할 수 있다. 

**Q3. Bootloader와 Application을 분리하면 왜 VTOR이 필요할까?**

- 차량 ECU처럼 플래시 앞부분에 부트로더를 배치하고, 그 뒤 (예: 0x08008000)에 애플리케이션을 배치하면 각각 별도의 Vector Table을 갖는다. 
- CPU는 Reset 후 기본적으로 `0x00000000`에 매핑된 Bootloader의 Vector Table을 참조한다. 애플리케이션으로 이동한 뒤에도 기존 테이블을 참조하면 Interrupt가 Bootloader의 처리 함수로 전달될 수 있다.
- 따라서 애플리케이션 시작 시 **VTOR에 애플리케이션 Vector Table 주소(`0x08008000`)**를 설정해야 한다. 
- 개념 노트 01의 사용자 부트로더와 향후 UDS 재프로그래밍 기능으로 연결되는 내용이다. 

**Q4. Could not read NVM size at address 경고는 어떤 상황이었을까?**

- `0x1FFF7A22`는 시스템 메모리 영역 근처에 위치한 Flash 크기 Register다. 칩의 Flash 용량 정보가 저장되어 있다. 
- CubeProgrammer는 UART 부트로더를 통해 해당 주소를 읽으려 했지만, 읽기에 실패했다. 이에 따라 기본값을 사용해 용량을 추정했다.
- 반면 같은 시스템 영역에 있는 `0x1FFFC000`(옵션 바이트)은 연결 로그에서 정상적으로 읽혔다.
- 이를 통해 같은 시스템 메모리 영역이라도 부트로더가 접근을 허용하는 주소에는 차이가 있음을 확인할 수 있다.

**Q5. CCM RAM은 왜 별도로 존재하며, 어떤 점을 주의해야 할까?**

- **CCM(Core Coupled Memory)**은 CPU Core에 직접 연결된 전용 RAM이다. 
- 일반 SRAM과 달리 **DMA가 CCM RAM에 접근할 수 없다.**
- 따라서 DMA로 주고받는 Buffer를 CCM에 배치하면 안 된다. 반면 Stack이나 CPU가 직접 처리하는 데이터 등을 저장하는 데 활용할 수 있다. 
- 현재 프로젝트의 Linker Script에서는 CCM RAM을 사용하지 않는다. 

## 한 문장으로 설명하기 

STM32는 Flash(`0x08000000`), RAM(`0x20000000`), 시스템 메모리(`0x1FFF0000`), 주변장치(`0x40000000 ~`)를 하나의 4 GB 주소 공간에 배치하고, Vector Table을 통해 Reset 시 초기 Stack과 시작 함수를 설정하며 Interrupt 발생 시 해당 함수를 찾는다. 

## 용어 정리 

- **Address Space**: CPU가 접근할 수 있는 주소의 전체 범위. 32비트 주소 체계에서는 4 GB다. 
- **Memory Map**: 주소 공간에 메모리와 주변장치가 배치된 위치를 정리한 구조
- **Memory-Mapped I/O**: 주변장치 레지스터를 메모리처럼 주소로 읽고 쓰는 방식
- **SRAM**: 전원이 공급되는 동안 데이터를 유지하는 RAM
- **CCM RAM**: CPU Core 전용 RAM. DMA는 접근 불가 
- **System Memory**: ST System Bootloader가 저장된 영역 
- **Option Bytes**: 읽기·쓰기 보호, 워치독 방식 등 칩의 동작 설정을 저장하는 영역
- **OTP(One-Time Programmable)**: 한 번만 프로그래밍할 수 있는 메모리 
- **Boot Alias**: BOOT Pin 설정에 따라 선택된 메모리가 `0x00000000`에 매핑되는 구조 
- **Vector Table**: Reset, 예외, Interrupt 발생 시 실행할 함수의 주소를 저장한 표
- **Exception**: Reset, HardFault, SysTick 등 CPU에서 정의한 이벤트 
- **IRQ(인터럽트)**: 주변장치가 CPU에 처리가 필요한 이벤트가 발생했음을 알리는 신호 
- **NVIC(Nested Vectored Interrupt Controller)**: Cortex-M의 인터럽트 컨트롤러 
- **VTOR(Vector Table Offset Register)**: Vector Table의 기준 주소를 저장하는 Register
- **Weak Symbol**: 동일한 이름의 강한 Symbol이 정의되면 해당 정의로 대체될 수 있는 Symbol

## 참고 자료
- [RM0090: STM32F407 참조 매뉴얼 — 2.3 Memory map, 10 Interrupts and events (벡터 테이블)](https://www.st.com/resource/en/reference_manual/rm0090-stm32f405415-stm32f407417-stm32f427437-and-stm32f429439-advanced-armbased-32bit-mcus-stmicroelectronics.pdf)
- [STM32F407 데이터시트 — 메모리 맵 그림](https://www.st.com/resource/en/datasheet/stm32f407vg.pdf)
- [Arm 개발자 문서: Cortex-M4 메모리 모델, 벡터 테이블, VTOR](https://developer.arm.com/documentation/dui0553/latest/)
- [ST GitHub: stm32f407xx.h (주변장치 주소 정의)](https://github.com/STMicroelectronics/cmsis-device-f4/blob/master/Include/stm32f407xx.h)
- [ST GitHub: STM32F4 CMSIS GCC 시작 파일 (벡터 테이블)](https://github.com/STMicroelectronics/cmsis-device-f4/tree/master/Source/Templates/gcc)
