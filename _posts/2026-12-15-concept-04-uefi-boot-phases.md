---
title: "[개념 노트] 03. UEFI 부팅 단계 (SEC → PEI → DXE → BDS)"
date: 2026-12-15 20:30:00 +0900
categories: [차량 SW, TIL]
description: "PC 전원을 켰을 때 UEFI 펌웨어가 거치는 단계와, STM32·Raspberry Pi 5의 부팅 과정 비교"
tags: [차량 SW, UEFI, BIOS, 부팅, POST, STM32, Raspberry Pi]
# toc: false
series: "차량 SW 개념 노트" 
---

## 들어가며 

> **💡 한 줄 요약**
> UEFI 펌웨어는 SEC → PEI → DXE → BDS 단계를 거치며 메모리와 장치를 차례로 초기화하고, 마지막으로 OS에 제어권을 넘긴다.

## 왜 이 개념을 정리하나 

POST Code표를 설계할 때 AMI BIOS의 POST Code 범위 (`0x01-0x0B SEC`, `0x10-0x4F PEI`, `0x60-0x8F DXE`, `0x90-0xCF BDS`)

하지만 SEC, PEI, DXE, BDS가 각각 어떤 역할을 하는지는 정확히 알지 못한 채 단계 이름만 사용했다. 

이번에는 각 단계의 역할을 살펴보고, STM32와 Raspberry Pi 5의 부팅 과정도 함께 비교해 본다.

## BIOS와 UEFI

| 구분 | Regacy BIOS | UEFI |
|---|---|---|
| 동작 모드 | 16 Bit Real Mode | 32/64 Bit |
| 작성 언어 | 주로 어셈블리 | 주로 C |
| 구조 | 하나의 통합된 프로그램 | **단계와 모듈로 분리된 구조** |
| 디스크 | MBR | GPT |
| OS로 제어권 전달 | 디스크 첫 Sector(512 Byte)를 읽어 실행 | 디스크의 `.efi` 프로그램을 찾아 실행 |

UEFI와 관련된 사양은 크게 2가지로 구분할 수 있다. 

- **UEFI 사양**: Firmware와 OS 사이의 인터페이스를 정의한다. OS가 사용할 수 있는 서비스의 부팅 방식을 규정한다.
- **PI(Platform Initialization) 사양**: 펌웨어 내부의 초기화 구조를 정의한다. SEC, PEI, DXE 등의 단계가 여기에 해당한다.

이번 노트에서 다루는 부팅 단계는 PI 사양을 기준으로 한다. 

## 전체 흐름 

```
 전원 ON
   │
 ┌─▼───────────────────────────┐
 │ SEC  보안·첫 명령            │  메모리 없음. CPU 캐시를 임시 RAM으로
 └─┬───────────────────────────┘
 ┌─▼───────────────────────────┐
 │ PEI  메모리 초기화            │  DRAM을 쓸 수 있게 만든다 (가장 까다로운 일)
 └─┬───────────────────────────┘
 ┌─▼───────────────────────────┐
 │ DXE  드라이버 실행            │  PCI, USB, 저장장치, 그래픽 등 대부분의 장치 준비
 └─┬───────────────────────────┘
 ┌─▼───────────────────────────┐
 │ BDS  부팅 장치 선택           │  어떤 디스크의 어떤 .efi를 실행할지 고름
 └─┬───────────────────────────┘
 ┌─▼───────────────────────────┐
 │ TSL  OS 부트로더 실행         │  GRUB, Windows Boot Manager 등
 └─┬───────────────────────────┘
 ┌─▼───────────────────────────┐
 │ RT   OS 실행 중               │  펌웨어는 몇 가지 서비스만 남기고 물러남
 └─────────────────────────────┘
```

## 단계별로 보기 

### SEC (Security) 

- CPU가 리셋되면 정해진 주소(x86에서는 `0xFFFFFFF0`)에 있는 명령부터 실행한다. 이 주소를 **Reset Vector**라고 한다. 
- 이 시점에는 **DRAM을 사용할 수 없다.** DRAM Controller와 메모리 설정이 아직 초기화되지 않았기 때문이다.
- 따라서 CPU의 **Cache를 임시 RAM처럼 사용하는 방식(Cache-as-RAM)**으로 초기 실행 환경을 구성한다. 이를 통해 C 코드 실행에 필요한 Stack을 확보한다. 
- 다음 단계인 PEI의 코드가 신뢰할 수 있는지 확인하는 **Root of Trust** 역할도 수행한다.

### PEI (Pre-EFI Initialization)

- 핵심 역할은 메모리(DRAM) 초기화다. 메모리 종류와 속도, 타이밍 등을 설정해야 하므로 초기화 과정이 복잡하다. 
- 여러 PEIM(PEI Module)이 순서대로 실행되면서 CPU와 칩셋의 초기 설정도 수행한다.
- 메모리를 사용할 수 있게 되면 메모리 구성과 크기 등의 정보를 **HOB(Hand-Off Block)**에 기록하여 다음 단계에 전달한다.
- 절전 모드에서 복귀하는 과정 (S3 Resume)이나 펌웨어 Recovery도 이 단계에서 처리할 수 있다.
- AMI POST Code 표에서 PEI에 해당하는 범위(`0x10-0x4F`)가 넓은 이유도 메모리 초기화 과정에 여러 단계가 있기 때문이다.

### DXE (Driver Execution Environment)

- 메모리를 사용할 수 있게 되면 본격적으로 **장치 드라이버를 실행**한다. 
- DXE Core가 드라이버를 찾아 필요한 순서에 따라 실행한다(Dispatcher).
- PCI, USB, 저장장치, 네트워크, 그래픽 등 대부분의 장치가 이 단계에서 초기화된다. 
- 드라이버는 **Protocol**이라는 표준화된 인터페이스를 통해 서로 기능을 제공한다.
- 이후 OS가 사용할 **Boot Services**와 **Runtime Services**도 이 단계에서 준비된다.

### BDS (Boot Device Selection)

- 화면과 키보드 등의 Console을 연결한다.
- NVRAM 변수(`BootOrder`, `Boot0000`, `Boot0001` 등)를 읽어 부팅 순서와 실행할 대상을 결정한다.
- 선택한 디스크의 EFI 시스템 파티션에서 `.efi` 프로그램 (예: `\EFI\BOOT\BOOTX64.EFI`)을 찾아 실행한다.
- 부팅할 대상을 찾지 못하면 UEFI Shell이나 펌웨어 설정 화면으로 진입할 수 있다. 

### TSL, RT, AL

- **TSL(Transient System Load)**: OS 부트로더가 펌웨어의 부트 서비스를 이용하여 커널을 불러오는 단계다.
- **RT(Runtime)**: OS가 `ExitBootServices()`를 호출하면 부트 서비스는 종료되고, 시계·변수·리셋 등의 런타임 서비스만 유지된다. 
- **AL(After Life)**: 시스템 종료 또는 Reset 단계다. 

## POST Code와의 관계

| AMI POST Code 범위 | 부팅 단계 | 주요 점검 대상 |
|---|---|---|
| `0x01-0x08` | SEC | CPU, 펌웨어 손상 |
| `0x10-0x4F` | PEI | **메모리 초기화** |
| `0x60-0x8F` | DXE | 장치 드라이버(그래픽, 저장장치 등) |
| `0x90-0xCF` | BDS | 부팅 장치 및 부팅 순서 설정 |

POST Code는 Booting 과정에서 **현재 어느 단계까지 진행되었는지** 확인할 수 있도록 해 주는 상태 코드다.

## 직접 확인해 볼 것 

Mac에서 QEMU(가상 PC)와 OVMF(오픈소스 UEFI 펌웨어)를 사용해 부팅 과정을 확인한다. 

| 실행 | 예상 결과 | 확인 목적 |
|---|---|---|
| 1. OVMF로 부팅 | 부팅 가능한 디스크가 없으면 UEFI Shell에 도착 | BDS에서 부팅 대상을 찾지 못했을 때의 동작 확인 |
| 2. 디버그 출력 포트를 파일로 연결 | 디버그 빌드에서 SEC → PEI → DXE → BDS 단계의 로그 확인 | 각 부팅 단계의 진행 과정 확인 |
| 3. UEFI Shell에서 `memmap` 실행 | 메모리 맵 출력 | PEI에서 준비한 메모리 구성 확인 |
| 4. UEFI Shell에서 `drivers` 실행 | 드라이버 목록 출력 | DXE에서 실행된 드라이버 확인 |
| 5. UEFI Shell에서 `bcfg boot dump` 실행 | 부팅 항목 목록 출력 | BDS에서 참조하는 부팅 설정 확인 |

## 보드들과의 비교 

| 구분 | PC(UEFI) | STM32F407 | Raspberry Pi 5 |
|---|---|---|---|
| 최초 실행 | Reset Vector 0xFFFFFFF0 (SEC) | Vector Table의 Reset 주소 → `Reset_Handler` | SoC 내부의 부트 ROM |
| 임시 작업 공간 | CPU 캐시 (Cache-as-RAM) | **별도 초기화 불필요: 내장 SRAM 사용** | 칩 내부의 작은 SRAM |
| 메인 메모리 준비 | PEI: **DRAM 초기화** | **외부 DRAM 없음**: `.data` 복사 및 `.bss` 초기화 | EEPROM 부트로더가 **SDRAM 초기화** |
| 장치 초기화 | DXE: 각종 드라이버 실행 | `MX_xxx_Init()` | 주로 리눅스 커널에서 초기화 |
| 부팅 대상 선택 | BDS: NVRAM의 `BootOrder` | **선택 과정 없음**: Flash에 저장된 프로그램 실행 | EEPROM 설정의 `BOOT_ORDER` (SD, USB, NVMe 등) |
| OS | Windows, Linux 등 | 없음 (`main()`이 최종 실행 코드) | Linux |
| 진행 상태 표시 | Port `0x80` POST Code | 직접 구현한 POST Code(USART1) | LED 점멸 코드 |

직접 만든 POST Code에 대응시켜보면 다음과 같다.

- `01` 이전: SEC·PEI에 해당하는 초기 실행 과정 
- `02~31`: DXE에 해당하는 장치 초기화 과정 
- `AA`: 부팅 완료 

→ STM32에는 BDS에 해당하는 별도의 부팅 대상 선택 단계가 없다. 

## Q&A 

**Q1. SEC 단계에서는 왜 CPU Cache를 RAM처럼 사용해야 할까?**

- C 코드를 실행하려면 함수 호출과 지역 변수를 저장할 Stack이 필요하다.
- 하지만 PC의 DRAM은 전원이 들어온 직후 바로 사용할 수 없다. 메모리 컨트롤러와 타이밍을 먼저 초기화해야 한다.
- DRAM을 초기화하는 코드도 실행할 메모리가 필요하므로 일정의 닭과 달걀 문제가 발생한다.
- 이를 해결하기 위해 CPU 내부의 **Cache를 임시 RAM처럼 사용**한다. 
- STM32는 Chip 내부에 SRAM이 있어 전원이 공급되면 바로 사용할 수 있으므로 이러한 과정이 필요하지 않다. 


**Q2. AMI POST Code 표에서 PEI 구간이 유독 넓은(0x10-0x4F) 이유는?**

- PEI의 핵심 작업은 **메모리 초기화**다. DDR4, DDR5 등의 메모리 종류와 슬롯 구성, 속도, 타이밍 등을 설정하고 검증해야 하므로 여러 단계로 나뉜다.
- 메모리 초기화 과정에서 문제가 발생하면 부팅이 중단될 수 있으므로, 각 단계에 POST Code를 부여하면 **어느 지점에서 실패했는지** 파악하기 쉽다.
- STM32는 외부 DRAM을 사용하지 않으므로 이에 해당하는 초기화 과정이 거의 없다.

**Q3. BDS는 부팅할 디스크를 어디에 저장해 둘까?**

- 메인보드의 SPI Flash에 저장된 **NVRAM 변수**를 사용한다. 
- `BootOrder`에는 부팅 순서가, `Boot0000`, `Boot0001` 등에는 각 부팅 항목의 정보가 저장된다.
- 따라서 디스크를 교체하더라도 펌웨어에 저장된 부팅 순서는 유지된다.
- 리눅스에서는 `efibootmgr`, UEFI Shell에서는 `bcfg boot dump` 명령으로 확인할 수 있다.
- Raspberry Pi 5에서는 EEPROM 설정의 `BOOT_ORDER`가 비슷한 역할을 한다. 

**Q4. `ExitBootServices()` 호출 이후에도 펌웨어 서비스가 남아 있는 이유는?**

- OS가 부팅을 완료하면 펌웨어의 드라이버와 부트 서비스는 더 이상 필요하지 않다. OS의 자체 드라이버와 충돌할 가능성도 있으므로 `ExitBootServices()`를 호출해 부트 서비스를 종료한다.
- 하지만 **시계 확인, NVRAM 변수 읽기 및 쓰기, 시스템 리셋** 등의 기능은 OS 실행 중에도 필요할 수 있다.
- 따라서 이러한 기능은 런타임 서비스로 유지된다.
- 리눅스에서 `efibootmgr`를 사용해 부팅 순서를 변경할 수 있는 것도 UEFI 런타임 서비스와 관련이 있다. 

**Q5. 차량 ECU에도 이와 유사한 부팅 단계가 있을까?**

- **일반적인 MCU 기반 ECU(엔진, 브레이크 등)**는 STM32와 유사한 구조를 가진다. Reset → 시작 코드 → Bootloader → Application 순서로 실행된다. Bootloader는 Application의 정상 여부를 확인하고 실행하거나, UDS 재프로그래밍 요청이 있으면 펌웨어 업데이트를 수행한다. 
- **고성능 차량 컴퓨터(인포테인먼트, 중앙 컴퓨터)**는 x86또는 Arm 기반으로 구성되기도 하며, UEFI나 U-Boot와 같은 펌웨어를 사용할 수 있다. 이 경우 PC와 유사한 부팅 단계를 거친다. 
- 주요 차이점은 **부팅 시간**이다. 차량은 시동 이후 빠르게 동작해야 하므로 부팅 시간을 짧게 유지해야 하는 장치가 많다.

## 한 문장으로 설명하기 

UEFI 펌웨어는 CPU 캐시를 임시 메모리로 사용하는 SEC 단계에서 시작해 DRAM 초기화하는 PEI, 각종 장치를 준비하는 DXE, OS 부트로더를 선택하는 BDS 단계를 거쳐 운영체제에 제어권을 넘긴다. 

## 용어 정리 

- **UEFI**: 펌웨어와 OS 사이의 인터페이스를 정의하는 표준. 레거시 BIOS를 대체한다.
- **PI 사양**: UEFI 펌웨어 내부의 초기화 구조(SEC, PEI, DXE 등)을 정의하는 표준.
- **Reset Vector**: CPU가 Reset 이후 처음 실행하는 명령이 위치한 주소.
- **Cache-as-RAM(CAR)**: DRAM 초기화 이전에 CPU 캐시를 임시 메모리로 사용하는 방식.
- **PEIM**: PEI 단계에서 실행되는 모듈.
- **HOB (Hand-Off Block)**: PEI에서 DXE로 전달하는 정보 묶음. 메모리 맵 등이 포함된다. 
- **DXE Driver**: DXE 단계에서 장치를 초기화하고 기능을 제공하는 모듈
- **Protocol**: UEFI 드라이버 사이에서 기능을 제공하고 사용하는 인터페이스 
- **NVRAM 변수**: 전원이 꺼져도 유지되는 UEFI 설정 값. `BootOrder` 등이 해당한다.
- **EFI 시스템 파티션 (ESP)**: OS 부트로더 등의 `.efi` 파일이 저장되는 디스크 영역.
- **UEFI Shell**: UEFI 환경에서 명령을 실행할 수 있는 Shell 프로그램 
- **Boot Service / Runtime Service**: OS 부팅 과정에서 사용하는 서비스 / OS 실행 중에도 유지되는 서비스.
- **ExitBootServices()**: OS가 UEFI 펌웨어의 부트 서비스를 종료하도록 요청하는 함수.
- **OVMF**: QEMU 등의 가상 머신에서 사용하는 오픈소스 UEFI 펌웨어. EDK II를 기반으로 한다.
- **EDK II**: UEFI 펌웨어를 개발하기 위한 오픈소스 개발 환경. TianoCore 프로젝트에서 관리한다. 

## 참고 자료
- [UEFI 사양 (UEFI Forum)](https://uefi.org/specifications)
- [UEFI PI 사양 1.9 (SEC, PEI, DXE, BDS 정의)](https://uefi.org/specs/PI/1.9)
- [TianoCore: PI Boot Flow](https://github.com/tianocore/tianocore.github.io/wiki/PI-Boot-Flow)
- [TianoCore: OVMF](https://github.com/tianocore/tianocore.github.io/wiki/OVMF)
- [AMI Aptio 4.x Status Codes (단계별 POST 코드 범위)](https://help.rm.com/_RMVirtual/Media/Downloads/D3332B_BIOS_POST_CODES.pdf)
- [Raspberry Pi 공식 문서: 부트 EEPROM과 BOOT_ORDER](https://www.raspberrypi.com/documentation/computers/raspberry-pi.html#raspberry-pi-bootloader-configuration)
- [ST GitHub: STM32F4 CMSIS 시작 파일 (`Reset_Handler`)](https://github.com/STMicroelectronics/cmsis-device-f4)
