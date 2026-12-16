---
title: "[개념 노트] 06. 메모리 영역(.text .data .bss Stack Heap)"
date: 2026-12-16 11:00:00 +0900
categories: [차량 SW, TIL]
description: "STM32 펌웨어의 변수와 코드가 Flash와 RAM의 어느 영역에 놓이는지, 프로젝트의 실제 숫자로 정리"
tags: [차량 SW, STM32, 메모리, 링커, C언어, 스택]
# toc: false
series: "차량 SW 개념 노트" 
---

## 들어가며 

> **💡 한 줄 요약**
> 코드와 상수는 Flash(`.text`, `.rodata`)에 초기값이 있는 전역·정적 변수는 Flash에 저장한 뒤 RAM으로 복사(`.data`), 초기값이 없거나 0인 변수는 RAM에서 0으로 초기화(`.bss`), 지역 변수와 함수 호출 정보는 주로 Stack에 저장된다. 

## 왜 이 개념을 정리하나 

프로젝트에서 다음과 같은 내용을 확인했다.
- `.data` = 16 bytes, `.bss` = 188 bytes
- `_sidata(0x08002880)` + 16 = 10384 = CubeProgrammer에서 확인한 펌웨어 크기
- `Reset_Handler`가 `.data`를 복사하고, `.bss`를 0으로 초기화

프로젝트 코드의 `txData`, `huart1`, `s_early`, `HEX[]`는 각각 어느 영역에 배치될까? 

각 변수의 메모리 배치를 이해하면 `huart1`이 처음에 0인 이유와 `HEX[]`에 `const`를 사용하는 이유도 설명할 수 있다. 

## 영역 한눈에 보기 

| 영역 | 무엇이 들어가나 | 위치 | Flash 공간 사용 | 예 |
|---|---|---|---|---|
| `.isr_vector` | Vector Table | Flash 맨 앞 | O | `g_pfnVectors` |
| `.text` | 실행 코드(함수) | Flash | O | `main`, `post_code`, HAL 함수 |
| `.rodata` | 읽기 전용 데이터(상수, 문자열) | Flash | O | `HEX[] = "0123...F"` |
| `.data` | 초기값이 0이 아닌 전역·static 변수 | Flash에 원본 저장, 실행 중 RAM 사용 | O | `txData[4] = {0x01, ...}` |
| `.bss` | 초기값이 없거나 0인 전역·static 변수 | RAM | X | `huart1`, `hcan1`, `s_early[8]` |
| Heap | `malloc`등으로 동적 할당한 메모리 | RAM | X | 현재 미사용 |
| Stack | 지역 변수, 함수 호출 정보 | RAM | X | `send()`의 `buf[4]` |


## 프로젝트 보드의 RAM 배치

```
 0x2002_0000 ┌─────────────────────┐ ← _estack (스택 시작)
             │ 스택 ↓              │   지역 변수, 함수 호출 정보
             │                     │
             │   (빈 공간)          │
             │                     │
             │ 힙 ↑                │   (malloc 안 씀)
 0x2000_00CC ├─────────────────────┤ ← _ebss
             │ .bss  188 B         │   huart1, hcan1, s_early …  → 부팅 때 0으로
 0x2000_0010 ├─────────────────────┤ ← _edata = _sbss
             │ .data  16 B         │   txData …  → 부팅 때 플래시에서 복사
 0x2000_0000 └─────────────────────┘ ← _sdata
```
```
 플래시
 0x0800_0000 ┌─────────────────────┐
             │ .isr_vector         │
             │ .text, .rodata …    │   코드 + 상수 = 10368 B
 0x0800_2880 ├─────────────────────┤ ← _sidata
             │ .data 초기값 16 B   │   부팅 때 RAM으로 복사될 원본
 0x0800_2890 └─────────────────────┘   합계 10384 B = CubeProgrammer Size
```

> 스택과 힙의 실제 배치 및 사용 가능 크기는 Linker Script의 설정에 따라 결정된다. 

## 같은 변수, 두 개의 주소: LMA와 VMA

`.data`는 저장 위치와 실행 중 사용하는 위치가 다르다.

| 구분 | 주소 | 의미 |
|---|---|---|
| 저장 위치 | Flash `0x08002880` | **LMA (Load Memory Address)** |
| 실행 위치 | RAM `0x20000000` | **VMA (Virtual Memory Address)** |

- **LMA**: 프로그램 실행에 필요한 데이터의 초기값이 저장된 주소 
- **VMA**: 프로그램 실행 중 실제로 데이터를 사용하는 주소 
- `Reset_Handler`의 `CopyDataInit` 과정에서 Flash의 LMA에 있는 데이터를 RAM의 VMA로 복사한다.
- 일반적으로 `.text`, `.rodata`는 LMA와 VMA가 같고, `.data`는 서로 다르다. 

## 직접 확인해보기

### 실험 1. 영역별 크기와 주소 

```bash
arm-none-eabi-size -A -x build/Debug/ecu_sim.elf
```

| 영역 | 크기 | 주소 |
|---|---|---|
| `.isr_vector` | `0x188` (392 B, 98칸 × 4) | `0x08000000` |
| `.text` | `0x26bc` (9916 B) | `0x08000188` |
| `.rodata` | `0x2c` (44 B) | `0x08002844` |
| `.ARM` / `.init_array` / `.fini_array` | 8 / 4 / 4 B | |
| `.ccmram` | 0 | `0x10000000` |
| `.data` | `0x10` (16 B) | `0x20000000` |
| `.bss` | `0xbc` (188 B) | `0x20000010` |
| `._user_heap_stack` | `0x604` (1540 B) | `0x200000cc` |
| `.debug_*` | 합계 약 1 MB | `0x0` |

- Flash 영역을 더하면 `0x2880` = `_sidata`. 여기에 `.data` 16 B를 더하면 **10384 B** = CubeProgrammer Size.
- `.debug_*`는 주소가 0이라 칩에 올라가지 않는다. **ELF 파일 크기(약 1 MB) != Flash 사용량(10 KB)**
- `._user_heap_stack`은 힙 `0x200` + 스택 `0x400`이 남는지 확인하는 **검사용 자리**다.

### 실험 2. `.data`의 LMA와 VMA

```bash
arm-none-eabi-objdump -h build/Debug/ecu_sim.elf | grep -A1 -E " \.data| \.bss"
```
```
.data  00000010  20000000  08002880  …  CONTENTS, ALLOC, LOAD, DATA
.bss   000000bc  20000010  08002890  …  ALLOC
```

- `.data`: VMA `0x20000000` (RAM), LMA `0x08002880` (플래시). **두 주소가 다르다.**
- `.bss`: 표시가 `ALLOC`뿐이다. 자리만 잡고 **Flash에 싣지 않는다** (`LOAD` 없음).

### 실험 3. RAM에 있는 변수 목록 

```bash
arm-none-eabi-nm -n -S build/Debug/ecu_sim.elf | awk '$1 >= "20000000" && $1 < "20000100"'
```

`.data` (16 B)
| 주소 | 크기 | 이름 |
|---|---|---|
| `0x20000000` | 4 | `SystemCoreClock` |
| `0x20000004` | 4 | `uwTickPrio` |
| `0x20000008` | 1 | `uwTickFreq` (뒤에 3 B 정렬 여백) |
| `0x2000000C` | 4 | `txData` |

`.bss` (188 B)
| 주소 | 크기 | 이름 | 종류 |
|---|---|---|---|
| `0x20000010` ~ | | `completed.1`, `object.0` | C 런타임 내부 |
| `0x2000002C` | 4 | `uwTick` | `B` |
| `0x20000030` | 40 | `hcan1` | `B` |
| `0x20000058` | 72 | `huart1` | `B` |
| `0x200000A0` | 24 | `txHeader` | `B` |
| `0x200000B8` | 4 | `txMailbox` | `B` |
| `0x200000BC` | 1 | `s_phase` | `b` |
| `0x200000C0` | 8 | `s_early` | `b` |
| `0x200000C8` | 1 | `s_early_count` | `b` |

- 

### 실험 4. `HEX[]`는 어디에? 

```bash
arm-none-eabi-nm -S build/Debug/ecu_sim.elf | grep -w HEX
```
```
0800285c 00000011 r HEX
```

플래시(`.rodata`), 17 B, 읽기 전용. `const` 덕분에 RAM을 쓰지 않는다. 

![experience_result](/assets/img/posts/can-lab/6_experience.png)

## Q&A 

**Q1. data는 왜 Flash와 RAM 모두에 있어야 할까?**

- `txData[4] = {0x01, 0x02, 0x03, 0x04}`의 초기값은 전원이 꺼져도 유지되어야 하므로 Flash에 저장한다.
- 하지만 `txData[0]++`처럼 실행 중에 값을 변경해야 하므로 RAM에서 사용한다. 
- 따라서 부팅할 때 Flash에 저장된 초기값을 RAM으로 복사한다. 이 작업이 `Reset_Handler`의 `CopyDataInit`이다. 
- RST를 누르면 `candump`의 첫 바이트가 다시 01부터 시작하는 것도 Flash에 저장된 초기값을 매번 RAM으로 복사하기 때문이다. 

**Q2. `.bss`는 188 Bytes인데 왜 Flash 공간을 사용하지 않을까?**

- `.bss`에 배치되는 변수는 C언어에서 초기값이 없거나 0으로 초기화하도록 정의되어 있다. 
- 따라서 188 Bytes의 0을 Flash에 저장하는 대신 시작 주소와 끝 주소만 기록해 두고, 부팅할 때 해당 RAM 영역을 0으로 초기화한다. 
- 이 때문에 `.bss`의 크기가 증가해도 초기값을 저장하기 위한 Flash 공간은 증가하지 않는다. 대신 RAM 사용량이 증가한다.
- `haurt1`의 초기 상태도 이와 관련이 있다. `huart1`은 `.bss`에 배치되어 `main()` 실행 전에 0으로 초기화되므로 `gState`도 RESET 상태에서 시작한다.

**Q3. `post.c`의 `HEX[]`에 `const`를 붙이면 무엇이 달라질까?**

| 구분 | `const char HEX[]` | `char HEX[]` |
|---|---|---|
| 일반적인 배치 | `.rodata` | `.data` |
| Flash 사용 | 17 B | 17 B |
| RAM 사용 | 0 B | 17 B |
| 부팅 시 복사 | 없음 | 17 B |
| 값 변경 | Compile Error | 가능 |

- `const`가 적용된 전역 배열은 현재 프로젝트의 GCC 환경에서 `.rodata`에 배치된다.
- 반면 `const`가 없는 초기값이 있는 전역 배열은 `.data`에 배치되어 RAM을 사용한다.
- 변경할 필요가 없는 데이터에 `const`를 사용하면 RAM을 절약하고 실수로 값이 변경되는 것도 방지할 수 있다. 
- "0123456789ABCDEF"는 문자 16개와 문자열 종료(\0) 1개로 총 17바이트다. 

**Q4. `static volatile uint8_t s_phase = 0x0u`는 초기값이 있는 데, 왜 `.data`가 아니라 `.bss`일까?**

- 초기값이 0인 전역 `.static` 변수는 GCC에서 일반적으로 `.bss`에 배치한다. 
- `.bss`는 부팅할 때 0으로 초기화되므로 Flash에 초기값 0을 별도로 저장할 필요가 없다. 
- 따라서 변수에 초기값을 명시했는지가 아니라 **초기값이 0인지 여부**가 일반적인 배치 기준이 된다.
- `s_early_count = 0u`도 같은 이유로 `.bss`에 배치된다. 

**Q5. `send()` 안의 `uint8_t buf[4];`는 어디에 있을까? `s_early[8]`과 무엇이 다를까?**

| 구분 | `buf[4]` (지역 변수) | `s_early[8]` (파일 범위 static 변수) |
|---|---|---|
| 일반적인 배치 | 스택 | `.bss` |
| 생명 주기 | `send()` 실행 중 | 프로그램 실행 기간 |
| 값의 유지 | 함수 호출이 끝나면 생명 주기 종료 | 함수 호출이 끝나도 유지 |
| 초기 상태 | 별도 초기화하지 않으면 미정 | 0으로 초기화 |
| `nm` 확인 | 일반적으로 확인 불가 | Symbol이 유지되면 확인 가능 |

- `s_early`는 UART가 초기화될 때까지 데이터를 보관해야 하므로 함수 호출이 끝나도 값이 유지되는 `static` 변수로 선언했다. 
- 반면 `buf`는 전송 과정에서만 사용하므로 지역 변수로 선언했다.
- 단, 컴파일러 최적화에 따라 지역 변수가 실제 스택 공간을 사용하지 않을 수 있다. 

**Q6. 스택이 너무 커지면 어떻게 될까?**

- 스택은 일반적으로 `0x20020000`에서 낮은 주소 방향으로 성장한다. 
- 함수 호출이 깊어지거나 큰 지역 배열을 선언하면 스택 사용량이 증가한다.
- 스택이 할당된 영역을 벗어나 힙이나 `.bss`등 다른 메모리 영역을 덮어쓰면 전역 변수가 손상되거나 예상하지 못한 동작이 발생할 수 있다.
- PC나 리눅스는 MMU 등을 통해 잘못된 메모리 접근을 보호할 수 있지만, STM32에는 기본적으로 이러한 메모리 보호가 활성화되어 있지 않다. 따라서 메모리 손상이 발생해도 즉시 오류로 감지되지 않을 수 있다.
- Linker Script의 `_Min_Stack_Size`, `_Min_Heap_Size`는 빌드 시 필요한 최소 공간을 확보하기 위한 설정이다. 실행 중 메모리 침범을 직접 방지하지는 않는다. 
- Cortex-M의 **MPU(Memory Protection Unit)**를 활용하면 메모리 영역별 접근 권한을 설정해 보호할 수 있다. 

## 한 문장으로 설명하기 

펌웨어의 코드와 상수는 플래시에 저장하고, 초기값이 있는 전역·static 변수는 Flash에 저장된 초기값을 부팅 시 RAM으로 복사하며, 초기값이 없거나 0인 변수는 `.bss`에서 0으로 초기화한다. 지역 변수와 함수 호출 정보는 일반적으로 Stack에 배치된다. 

## 용어 정리 

- **Section**: Linker가 코드와 데이터를 종류별로 구분한 단위 
- **.text**: 실행할 코드가 저장되는 영역 
- **.rodata**: 읽기 전용 데이터와 문자열 상수가 저장되는 영역 
- **.data**: 초기값이 0이 아닌 전역·static 변수가 배치되는 영역 
- **.bss**: 초기값이 없거나 0인 전역·static 변수가 배치되는 영역. 부팅 시 0으로 초기화된다. 
- **stack**: 지역 변수와 함수 호출 정보를 저장하는 메모리 영역. 일반적으로 높은 주소에서 낮은 주소 방향으로 성장한다. 
- **heap**: `malloc`등으로 실행 중 동적으로 메모리를 할당하는 영역 
- **LMA/VMA**: 데이터의 저장 주소 / 실행 중 사용하는 주소 
- **Linker**: Compile 된 코드와 데이터를 결합하고 메모리 주소를 배정해 실행 파일을 만드는 도구 
- **static**: 전역 변수에 사용하면 파일 내부에서만 접근할 수 있으며, 프로그램 실행 기간 동안 메모리가 유지된다.
- **const**: 값을 변경하지 못하도록 제한하는 한정자. 전역 상수 데이터는 일반적으로 `.rodata`에 배치된다.
- **MMU/MPU**: 메모리 접근을 관리하고 보호하는 하드웨어. MMU는 가상 메모리 관리 기능을 제공하며, MPU는 메모리 영역별 접근 권한을 설정한다.

## 참고 자료

- [GNU ld 문서: 섹션, LMA와 VMA](https://sourceware.org/binutils/docs/ld/Basic-Script-Concepts.html)
- [GNU Binutils: size, nm, objdump](https://sourceware.org/binutils/docs/binutils/)
- [Interrupt (Memfault): From Zero to main() — 베어메탈 C 시작 과정](https://interrupt.memfault.com/blog/zero-to-main-1)
- [Arm 개발자 문서: Cortex-M4 메모리 모델, MPU](https://developer.arm.com/documentation/dui0553/latest/)
- [ST GitHub: STM32F4 CMSIS GCC 시작 파일](https://github.com/STMicroelectronics/cmsis-device-f4/tree/master/Source/Templates/gcc)
