---
title: "[개념 노트] 07. Endian과 Byte Ordering"
date: 2026-12-16 14:20:00 +0900
categories: [차량 SW, TIL]
description: "STM32 펌웨어의 Flash·RAM 배치를 정하는 Linker Script를 읽고, DTC 저장 영역을 어디에 둘지 생각"
tags: [차량 SW, STM32, Linker, Linker Script, Memory, Flash]
# toc: false
series: "차량 SW 개념 노트" 
---

## 들어가며 

> **💡 한 줄 요약**
> Linker Script는 chip의 메모리 위치와 크기를 정하고, 코드와 변수를 어느 메모리 영역에서 배치할지 결정하는 설계도다.

## 왜 이 개념을 정리하나 

이전 개념 노트들에서 다음과 같은 내용을 확인했다. 

- `_estack = 0x20020000`, `_sidata = 0x08002880`
- `.data`는 VMA(RAM)와 LMA(Flash)가 다름
- `._user_heap_stack` 크기 = `0x604` 

이 주소와 메모리 배치 규칙은 누가 정했을까? 프로젝트 폴더의 `.ld` 파일이 그 역할을 한다. 

앞으로 **DTC를 Flash에 저장**하려면 Linker Script를 수정해 코드가 사용하는 영역과 저장 영역을 분리해야 한다.

## Linker가 하는 일 

```
 main.c  ─ 컴파일 ─▶ main.o   ┐
 post.c  ─ 컴파일 ─▶ post.o   ├─ 링크 ─▶ ecu_sim.elf
 HAL …   ─ 컴파일 ─▶ …o       │          (주소가 정해진 실행 파일)
 startup ─ 어셈블 ─▶ …o       ┘
                         ▲
                    링커 스크립트 (.ld)
```

- 컴파일러가 생성한 `.o`파일에는 코드와 데이터가 들어 있지만, 최종 메모리 주소는 아직 확정되지 않았다. 
- Linker는 Object File들을 결합하고 각 코드와 변수에 주소를 배정한다. 
- 이때 메모리 배치와 Section 배정 규칙을 제공하는 파일이 Linker Script다. 

## 프로젝트 Linker Script의 큰 구조 

CubeMX가 생성한 파일(STM32F407VETX_FLASH.ld 등)은 대략 다음과 같은 구조다.

```ld
ENTRY(Reset_Handler)                         /* ① 시작 함수 */

_estack = ORIGIN(RAM) + LENGTH(RAM);         /* ② 스택 시작 = RAM 끝 */
_Min_Heap_Size  = 0x200;                     /* ③ 최소 힙 */
_Min_Stack_Size = 0x400;                     /*    최소 스택 */

MEMORY                                       /* ④ 이 칩의 메모리 지도 */
{
  CCMRAM (xrw) : ORIGIN = 0x10000000, LENGTH = 64K
  RAM    (xrw) : ORIGIN = 0x20000000, LENGTH = 128K
  FLASH  (rx)  : ORIGIN = 0x08000000, LENGTH = 512K
}

SECTIONS                                     /* ⑤ 무엇을 어디에 */
{
  .isr_vector : { KEEP(*(.isr_vector)) } >FLASH
  .text       : { *(.text*) …            } >FLASH
  .rodata     : { *(.rodata*) …          } >FLASH
  …
  _sidata = LOADADDR(.data);
  .data       : { _sdata = .; *(.data*) … _edata = .; } >RAM AT> FLASH
  .bss        : { _sbss = .;  *(.bss*)  … _ebss = .;  } >RAM
  ._user_heap_stack : {
      . = ALIGN(8);
      PROVIDE(_end = .);
      . = . + _Min_Heap_Size;
      . = . + _Min_Stack_Size;
      . = ALIGN(8);
  } >RAM
}
```

### 나눠서 보기

| 부분 | 의미 | 결과 |
|---|---|---|
| `ENTRY(Reset_Handler)` | ELF의 시작 Symbol 지정 | `Reset_Handler = 0x080022cc` |
| `_estack = ORIGIN(RAM) + LENGTH(RAM)` | RAM 끝 주소를 Stack 최상단으로 지정 | `0x20000000` + 128K = `0x20020000` |
| `_Min_Heap_Size`, `_Min_Stack_Size` | 최소 힙·스택 공간 설정 | `0x200 + 0x400 → ._user_heap_stack 0x604` |
| `Memory` | 메모리 종류, 시작 주소, 크기, 접근 권한 정의 | Memory Map |
| `>FLASH` | 해당 섹션을 플래시에 배치 | `.text`, `.rodata` 주소가 `0x08..` |
| `>RAM AT> FLASH` | 실행은 RAM, 초기값 저장은 FLASH | `.data VAM 0x20000000`, `LMA 0x08002880` |
| `>RAM` | 해당 섹션을 RAM에 배치 | `.bss` |
| `_sidata = LOADADDR(.data)` | `.data`의 LMA 지정 | `0x08002880` |
| `_sdata = .` | 현재 위치에 `_sdata` Symbol 지정 | `0x20000000` |
| `KEEP(...)` | 사용되지 않는 Section도 제거하지 않도록 지정 | Vector Table 유지 |
| `ALIGN(8)` | 현재 위치를 8 byte 경계로 정렬 | `_ebss 0x20000000cc` → `_end 0x200000d0` |

> 💡 `Reset_Handler`에서 사용하는 `_sdata`, `_edata`, `_sidata`, `_sbss`, `_ebss`, `_estack`은 C코드의 변수가 아니라 Linker Script에서 정의한 Symbol이다. 시작 코드와 Linker Script가 이 이름을 기준으로 메모리 초기화 작업을 수행한다.

## 직접 확인하기 

Linker Script 파일 이름은 `STM32F407xx_FLASH.ld`이다.

### 실험 1. 핵심 줄만 찾기 

```bash
grep -n -E "ENTRY|_estack|_Min_|ORIGIN|AT>|KEEP|LOADADDR|DISCARD" *.ld
```

| 줄 | 내용 |
|---|---|
| 53 | `ENTRY(Reset_Handler)` |
| 58~60 | `RAM 0x20000000 128K`, `CCMRAM 0x10000000 64K`, `FLASH 0x8000000 512K` |
| 64 | `_estack = ORIGIN(RAM) + LENGTH(RAM);` |
| 65 | `_sstack = _estack - _Min_Stack_Size;` → 스택 최소 바닥 `0x2001FC00` |
| 67~68 | `_Min_Heap_Size = 0x200`, `_Min_Stack_Size = 0x400` |
| 77 | `KEEP(*(.isr_vector))` |
| 91~147 | `.init`, `.fini`, `.init_array` 등도 `KEEP` |
| 152, 169 | `.ccmram`도 `>CCMRAM AT> FLASH` (지금은 0 B) |
| 172, 185 | `_sidata = LOADADDR(.data)`, `>RAM AT> FLASH` |
| 255~256 | 최소 힙·스택만큼 자리 확인 |
| 263 | `/DISCARD/` |

`_sstack`은 stack이 내려갈 수 있는 최소 바닥에 붙인 이름이다. stack 넘침을 검사할 때 기준으로 쓸 수 있다.

### 실험 2. Map File

`build/Debug/ecu_sim.map`이 만들어져 있다. Map File 맨 앞은 **Linker가 버린 Section 목록** (Discarded input sections)이라 주소가 모두 `0x00000000`이다. 

| 버려진 section | 크기 | 이유 |
|---|---|---|
| `.text.SystemCoreClockUpdate` (system_stm32f4xx.c) | 232 B | 아무도 부르지 않음 |
| `.text` (C 라이브러리 `crt0.o`) | 124 B | ST의 `Reset_Handler`를 사용하므로 필요 없음 |
| `.data.__dso_handle` (`crtbegin.o`) | 4 B | 안 쓰임 |

`--gc-sections`가 쓰이지 않는 함수를 실제로 빼고 있다는 증거다. 그래서 `KEEP`이 없으면 아무도 부르지 않는 Vector Table도 지워질 수 있다.

![experience_result](/assets/img/posts/can-lab/8_experience.png)

## 생각해 볼 것: DTC를 Flash 어디에 저장할까?

DTC를 전원이 꺼진 뒤에도 유지하려면 비휘발성 메모리에 저장해야 한다. STM32F407에서는 내부 Flash를 사용할 수 있다.

다만 Flash는 **Sector 단위로 삭제**하며, 삭제하는 동안 해당 Sector에 접근하는 코드는 정상적으로 실행할 수 없다. 따라서 코드와 데이터가 사용하는 영역과 겹치지 않도록 별도 Sector를 확보해야 한다.

STM32F407VE(512 KB)의 Flash Sector 구성은 다음과 같다. 

| Sector | 시작 주소 | 크기 |
|---|---|---|
| 0 | `0x08000000` | 16 KB - 현재 펌웨어 위치 |
| 1 | `0x08004000` | 16 KB |
| 2 | `0x08008000` | 16 KB |
| 3 | `0x0800C000` | 16 KB |
| 4 | `0x08010000` | 64 KB |
| 5 | `0x08020000` | 128 KB |
| 6 | `0x08040000` | 128 KB |
| 7 | `0x08060000` | 128 KB |

마지막 Sector를 DTC 저장 영역으로 분리하는 경우 다음과 같이 정의할 수 있다.

```ld
MEMORY
{
  FLASH   (rx) : ORIGIN = 0x08000000, LENGTH = 384K   /* 섹터 0~6: 코드 */
  DTC_NVM (r)  : ORIGIN = 0x08060000, LENGTH = 128K   /* 섹터 7: DTC 저장 */
  …
}
```

- FLASH 영역을 384 KB로 제한하면 코드와 일반 데이터가 Sector 7에 배치되는 것을 방지할 수 있다. 
- Code가 384 KB를 초과하면 Linker가 메모리 영역 초과 오류를 발생시킨다.
- 다만 DTC_NVM 영역을 정의하는 것만으로 Flash에 데이터를 저장할 수 있는 것은 아니다. 실제 쓰기·삭제 기능과 저장 데이터 관리 로직도 별도로 구현해야 한다.

## Q&A

**Q1. CPU는 Vector Table을 보고 시작하는데, ENTRY(Reset_Handler)는 왜 있을까?**

- 실제 MCU에서 Reset 후 실행 위치를 결정하는 것은 **Vector Table의 1번 항목**이다. CPU는 ENTRY 설정을 직접 사용하지 않는다.
- ENTRY는 ELF 파일의 진입점(Entry Point)를 지정한다. Debugger나 Simulator 등 ELF 파일을 읽는 도구가 프로그램의 시작 위치를 확인할 때 사용한다.
- 또한, 링커가 `--gc-sections` 옵션으로 사용하지 않는 Section을 제거할 때 진입점을 기준으로 유지할 Section을 판단하는 데 활용할 수 있다. 

**Q2. Vector Table에는 왜 KEEP이 필요할까?**

- 프로젝트에 있는 빌드는 사용하지 않는 코드와 데이터를 제거하는 옵션인 `--gc-sections`를 사용한다.
- Vector Table(`g_pfnVectors`)은 일반적인 C코드에서 직접 호출하지 않고 CPU 하드웨어가 읽는다.
- 따라서 Linker가 참조되지 않는 Section으로 판단해 제거할 가능성이 있다.
- Vector Table이 제거되면 Reset시 필요한 초기 SP와 `Reset_Handler` 주소를 읽을 수 없어 정상적으로 부팅할 수 없다. 
- `KEEP`은 해당 Section을 Garbage Collection 대상에서 제외해 유지하도록 지정한다.

**Q3. >RAM AT> FLASH를 한 문장으로 설명하면?**

- **실행할 때는 RAM 주소(VMA)를 사용하고, 초기값은 Flash 주소(LMA)에 저장한다.**
- Linker는 `.data`에 포함된 변수의 실행 주소를 RAM(`0x20000000`~)으로 지정하고, 초기값은 Flash(`0x08002880`~)에 배치한다. 
- Flash의 초기값을 RAM으로 복사하는 작업은 Linker가 아니라 시작 코드가 수행한다.
- 부팅 시 `Reset_Handler`가 `_sidata`에서 `_sdata`로 데이터를 복사한다.

**Q4. RAM이 부족해지면 언제 알 수 있을까?**

- `._user_heap_stack` Section은 `.bss`뒤에 최소 힙(`0x200`)과 최소 스택(`0x400`) 공간을 확보하도록 구성되어 있다.
- `.data`, `.bss` 및 해당 예약 공간이 RAM 크기를 초과하면 Linker가 `region 'RAM' overflowed` 같은 빌드 오류를 발생시킨다. 
- 현재 `.data` + `.bss` 크기는 204 B로 RAM 128 KB에 비해 여유가 많다. 
- 다만 이는 빌드 시 메모리 배치 가능 여부를 확인하는 것이다. 실행 중 스택이 예약된 크기를 초과하는 상황까지 방지하지는 않는다.

**Q5. DTC 저장 Sector는 어디가 좋을까?**

| 선택 | 장점 | 단점 |
|---|---|---|
| 마지막 Sector 7 (128 KB) | FLASH 영역의 크기를 줄이는 방식으로 분리가능 | DTC 저장 용량에 비해 공간 낭비가 크고, Sector 삭제 시간이 상대적으로 김 |
| 작은 Sector 1~3 (16 KB) | 삭제 단위가 작아 공간 활용에 유리 | 코드와 저장 영역을 분리하기 위한 Linker Script 구성이 복잡해질 수 있음 |
| Sector 2개를 번갈아 사용 (EEPROM Emulation) | 데이터 갱신 중 전원이 끊기는 상황에 대비하기 유리 | 데이터 이전, 유효성 관리 등 구현이 복잡함 |

- 실제 차량 ECU도 Flash의 삭제 횟수와 수명을 고려해 저장 구조를 설계한다.
- 동일한 Sector를 반복해서 삭제하지 않도록 데이터 분산과 갱신 방식을 고려해야 한다. 
- 현재는 저장 Sector를 결정하지 않고, DTC 저장 단계에서 삭제 시간과 전원 차단 시 데이터 보존을 기준으로 선택할 예정이다.

**Q6. CubeMX로 코드를 다시 생성하면 Linker Script를 수정한 내용이 사라질까?**

- Linker Script에는 `main.c`와 같은 USER CODE 구간이 없다.
- CubeMX의 설정이나 버전에 따라 코드를 다시 생성할 때 Linker Script가 덮어써질 수 있다. 
- 따라서 수정한 파일은 Git으로 관리하고, 코드 생성 후 `git diff`로 변경 여부를 확인해야 한다.
- 별도 파일로 Linker Script를 관리하고 빌드 설정(CMake)에서 해당 파일을 지정하는 방법도 있다. 구체적인 적용 방식은 DTC 저장 단계에서 결정한다.

## 한 문장으로 설명하기 

Linker Script는 칩의 메모리 영역(FLASH, RAM, CCMRAM)의 위치와 크기를 정의하고, 코드와 변수의 배치 및 `_estack`, `_sidata` 같은 경계 주소를 지정해 시작 코드가 올바르게 실행될 수 있도록 메모리 구조를 구성하는 설계도다.

## 용어 정리 

- **Linker**: 오브젝트 파일을 결합하고 메모리 주소를 배정해 실행 파일을 만드는 도구 
- **Linker Script(.ld)**: Linker에 메모리 배치 규칙을 전달하는 파일 
- **오브젝트 파일(.o)**: 컴파일 또는 어셈블 과정을 거친 코드와 데이터가 포함된 파일 
- **MEMORY**: 메모리 영역의 이름, 시작 주소, 크기, 접근 권한을 정의하는 block
- **SECTIONS**: 코드와 데이터 섹션을 어느 메모리 영역에 배치할지 정의하는 block
- **위치 카운터(.)**: Linker가 Section을 배치할 때 사용하는 현재 주소 
- **>RAM AT> FLASH**: 실행 주소는 RAM, 초기값 저장 주소는 FLASH로 지정하는 방식 
- **LOADADDR()**: Section의 LMA를 반환하는 Linker Script 함수 
- **KEEP()**: 사용하지 않는 Section으로 판단되더라도 제거하지 않도록 지정하는 명령 
- **--gc-sections**: 참조되지 않는 Section을 제거하는 Linker 옵션 
- **ALIGN(n)**: 현재 주소를 n의 배수로 정렬하는 명령
- **PROVIDE()**: 해당 Symbol이 다른 곳에서 정의되지 않은 경우에만 Symbol을 생성하는 명령 
- **Map File(.map)**: Linker의 메모리 배치 결과와 Symbol 정보를 기록한 파일
- **Sector**: Flash를 삭제할 때 사용하는 최소 단위

## 참고 자료
- [GNU ld 문서: 링커 스크립트 (MEMORY, SECTIONS, KEEP, LOADADDR)](https://sourceware.org/binutils/docs/ld/Scripts.html)
- [GNU ld 문서: `--gc-sections`, `-Map`](https://sourceware.org/binutils/docs/ld/Options.html)
- [Interrupt (Memfault): From Zero to main() — 링커 스크립트 편](https://interrupt.memfault.com/blog/how-to-write-linker-scripts-for-firmware)
- [RM0090: STM32F407 참조 매뉴얼 — 플래시 섹터 구성, 지우기 시간](https://www.st.com/resource/en/reference_manual/rm0090-stm32f405415-stm32f407417-stm32f427437-and-stm32f429439-advanced-armbased-32bit-mcus-stmicroelectronics.pdf)
- [ST AN3969: STM32F40x/41x의 EEPROM 흉내 (섹터 두 개를 번갈아 쓰는 방식)](https://www.st.com/resource/en/application_note/an3969-eeprom-emulation-in-stm32f40xstm32f41x-microcontrollers-stmicroelectronics.pdf)
