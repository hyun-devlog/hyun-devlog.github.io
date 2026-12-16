---
title: "[개념 노트] 09. Linux Booting 과정"
date: 2026-12-16 15:25:00 +0900
categories: [차량 SW, TIL]
description: "Raspberry Pi 5가 전원을 받고 로그인 화면까지 가는 과정을 Boot ROM, EEPROM Bootloader, Kernel, systemd 순서로 정리하고 UEFI와 비교"
tags: [차량 SW, Linux, Booting, Raspberry Pi, systemd, Kernel, 디바이스 트리]
# toc: false
series: "차량 SW 개념 노트" 
---

## 들어가며 

> **💡 한 줄 요약**
> Raspberry Pi 5는 Boot ROM → EEPROM Bootloader → Linux Kernel → systemd 순서로 Booting 한다. PC는 UEFI 펌웨어가 다양한 장치를 초기화하고 OS에 넘기는 반면, Pi 5는 Bootloader가 기본적인 준비를 마친 뒤 대부분의 장치 초기화를 Linux Kernel에 맡긴다.

## 왜 이 개념을 정리하나 

- UEFI 부팅 단계에서 PC의 SEC → PEI → DXE → BDS를 STM32의 `Reset_Handler` → `main()` 과정을 확인했다.
- 그렇다면 이 프로젝트의 세 번째 장치인 **Raspberry Pi 5**는 어떤 과정을 거쳐 부팅할까?
- 프로젝트에서 `dmesg`로 `gs_usb` 드라이버를 확인했고, 재부팅할 때마다 `ip link set can0 up`을 다시 실행해야 했다.
- 이 현상도 커널 초기화와 `systemd`의 서비스 실행 과정을 이해하면 설명할 수 있다.

## 전체 흐름 

```
 전원 ON
   │
 ┌─▼────────────────────────────────┐
 │ ① 부트 ROM (SoC 안, 바꿀 수 없음) │  EEPROM에서 부트로더를 읽음
 └─┬────────────────────────────────┘
 ┌─▼────────────────────────────────┐
 │ ② EEPROM 부트로더                 │  SDRAM 초기화, BOOT_ORDER대로 부팅 장치 찾기
 │                                   │  config.txt, 디바이스 트리, 커널을 RAM에 올림
 └─┬────────────────────────────────┘
 ┌─▼────────────────────────────────┐
 │ ③ 리눅스 커널                     │  메모리 관리, 스케줄러, 드라이버, 장치 준비
 │                                   │  루트 파일 시스템 연결 → PID 1 실행
 └─┬────────────────────────────────┘
 ┌─▼────────────────────────────────┐
 │ ④ systemd (PID 1)                 │  서비스들을 의존성 순서대로 시작
 │                                   │  네트워크, SSH, 로그(journald) …
 └─┬────────────────────────────────┘
 ┌─▼────────────────────────────────┐
 │ ⑤ 로그인 (SSH 접속 가능)           │
 └──────────────────────────────────┘
```

### 단계별로 보기 

#### 1. Boot ROM

- SoC(BCM2712) 내부에 제조 단계에서 기록된 프로그램이다. **일반적인 방법으로 수정하거나 삭제할 수 없다.**
- 전원이 들어오면 가장 먼저 실행되며, OTP 설정 등을 확인하고 SPI EEPROM에 저장된 2단계 Bootloader를 찾아 실행한다. 
- EEPROM Bootloader를 정상적으로 읽지 못하는 상황에 대비해 복구 경로도 제공한다.
- PC의 SEC 단계나 STM32에서 Reset 후 Vector Table을 읽는 하드웨어 동작과 비슷한 위치에 해당한다.

#### 2. EEPROM Bootloader

- Raspberry Pi 5 보드의 SPI EEPROM에 저장된 펌웨어다.
- `rpi-eeprom-update` 등을 이용해 업데이트할 수 있다.
- PC의 PEI처럼 메모리를 사용할 수 있도록 준비하고, 부팅 장치를 탐색한다. 

주요 역할은 다음과 같다 

**1. SDRAM 초기화**

- Raspberry Pi 5의 LPDDR4X 메모리를 사용할 수 있도록 초기화한다.
- PC의 PEI 단계에서 DRAM을 초기화하는 것과 비슷한 역할이다. 

**2. Booting 장치 탐색**

- EEPROM의 `BOOT_ORDER` 설정에 따라 SD 카드, USB, 네트워크 등의 부팅 장치를 탐색한다.
- PC의 BDS가 NVRAM의 `BootOrder`를 기준으로 부팅 장치를 선택하는 것과 비슷하다.

**3. 부팅 파일 로드**

부팅 장치를 찾으면 해당 장치의 Boot Partition(FAT)에서 필요한 파일을 읽는다.

| 파일 | 역할 |
|---|---|
| `config.txt` | 펌웨어 설정 및 하드웨어 구성 (overlay, UART 등) |
| `cmdline.txt` | 커널에 전달할 옵션 (루트 파일 시스템 위치 등) |
| `bcm2712-rpi-5-b.dtb` | 디바이스 트리: 보드의 하드웨어 구성 정보 |
| `overlays/*.dtbd` | 기본 디바이스 트리에 추가할 하드웨어 설정 |
| `kernel_2712.img` | Raspberry Pi 5용 리눅스 커널 |

- 설정에 따라 디바이스 트리와 overlay를 구성하고 커널에 필요한 정보를 전달한다.
- 준비된 커널 이미지를 RAM에 로드한 뒤 커널의 실행을 시작한다.
- Pi 4까지는 EEPROM Bootloader 다음에 `start4.elf` 등의 VideoCore 펌웨어가 부팅 과정에 참여했지만, Pi 5는 일반적인 Booting 과정에서 이 펌웨어 파일을 사용하지 않는다.

#### 3. Linux Kernel 

- EEPROM 부트로더가 전달한 디바이스 트리를 읽고 **보드에 어떤 하드웨어가 연결되어 있는지 파악**한다. 
- MMU를 통한 메모리 관리, 인터럽트, 타이머, 스케줄러 등을 초기화한다. 
- 커널에 포함된 드라이버와 모듈을 초기화하고 장치를 인식한다.

예를 들어, 이 프로젝트의 USB CAN 어뎁터는 다음과 같은 과정을 거친다.

```
 SH-C30A 연결
      │
      ▼
 USB 장치 열거 (Enumeration)
      │
      ▼
 VID / PID 확인
      │
      ▼
 gs_usb 드라이버 연결
      │
      ▼
 CAN 네트워크 인터페이스 생성
      │
      ▼
    can0
```

- `cmdline.txt`에 지정된 `root=` 정보를 바탕으로 root 파일 시스템을 연결한다. 
- `initramfs`가 설정되어 있다면 임시 루트 파일 시스템을 먼저 사용한 뒤 실제 root 파일 시스템으로 전환할 수도 있다. 
- 마지막으로 첫 번째 사용자 공간 프로세스인 **PID 1**을 실행한다. Raspberry Pi OS에서는 일반적으로 `/sbin/init`을 통해 `systemd`가 실행된다.

> 💡 `dmesg`에서 확인하는 메시지는 커널이 출력한 기록이다. 메시지 앞의 숫자는 일반적으로 커널이 시작된 이후 경과한 시간(초)을 의미한다. 

#### 4. systemd 

- 리눅스에서 가장 먼저 실행되는 사용자 공간 프로세스(PID 1)로, 시스템 서비스와 프로세스를 시작하고 관리한다.
- 서비스(Unit) 간 의존성을 확인하고, 동시에 실행할 수 있는 서비스는 병렬로 시작한다. 
- 여러 Unit을 묶은 Target을 기준으로 시스템을 초기화한다.

대표적인 부팅 단계는 다음과 같다.

```
sysinit.target
      │
      ▼
 basic.target
      │
      ▼
multi-user.target
      │
      ▼
 로그인 및 사용자 프로그램 실행
```

- `sysinit.target`: 기본적인 시스템 초기화 
- `basic.target`: 기본 시스템 서비스와 환경 준비 
- `multi-user.target`: 네트워크 및 다중 사용자 환경 준비 
- `journald`: 커널과 서비스에서 발생하는 로그 수집

`multi-user.target`에 도달하면 일반적으로 SSH를 통한 원격 로그인이 가능하다. 다만 실제 로그인 가능 여부는 SSH 서비스와 네트워크 설정에도 영향을 받는다.

## 세 장치 비교 

| 할 일 | PC (UEFI) | Raspberry Pi 5 | STM32F407 |
|---|---|---|---|
| 첫 코드 | SEC (`0xFFFFFFF0`) | Boot ROM (SoC 내부) | 하드웨어가 벡터 테이블 읽기 |
| 다음 단계 | PEI/DXE | SPI EEPROM 부트로더 | Flash의 `Reset_Handler` |
| 메모리 준비 | PEI: DRAM 초기화 | 부트로더: SDRAM 초기화 | 정적 메모리 영역 초기화 |
| 장치 초기화 | DXE 드라이버 + OS 드라이버 | 대부분 리눅스 커널 드라이버 | `MX_xxx_Init()` |
| 하드웨어 설명 | ACPI 등 | 디바이스 트리 | 코드에 정의 (CubeMX 생성) |
| 부팅 대상 선택 | BDS: BootOrder(NVRAM) | `BOOT_ORDER` (EEPROM) | 없음 |
| 운영체제 | Windows, Linux 등 | Linux | 없음 |
| 사용자 프로그램 시작 | OS가 실행 | `systemd` (PID) | `main()`이 곧 앱 | 
| 진행 기록 | POST 코드, 펌웨어 로그 | EEPROM 로그, `dmesg`, `journalctl` | POST 코드 (USART1) |

### 가장 큰 차이 

PC는 UEFI 펌웨어가 다양한 하드웨어를 초기화하고 표준화된 인터페이스를 통해 OS에 정보를 전달한다. 반면 Raspberry Pi 5는 부트로더가 메모리와 부팅 환경을 준비하고, 하드웨어의 상세한 초기화와 드라이버 관리는 대부분 리눅스 커널이 담당한다. 

STM32는 운영체제 없이 시작 코드가 메모리를 초기화하고 `main()`으로 진입한다는 점에서 또다른 구조다.

## 직접 확인하기 

Raspberry Pi 5에서 부팅 관련 명령을 실행하고 결과를 파일로 저장했다.

### 1. 부팅 환경 확인 

| 명령 | 확인 결과 |
|---|---|
| `vcgencmd bootloader_version` | 2026/10/30, release |
| `rpi-eeprom-config` | BOOT_ORDER=0xf461, BOOT_UART=1, NET_INSTALL_AT_POWER_ON=1 |
| `/proc/device-tree/model` | Raspberry Pi 5 Model B Rev 1.1 |
| `/proc/cmdline` | onsole=ttyAMA10,115200, console=tty1, root=PARTUUID=...-02, rootfstype=ext4, rootwait, quiet, splash 등 |
| `ls /boot/firmware/` | bcm2712-rpi-5-b.dtb, kernel_2712.img, initramfs_2712, config.txt, cmdline.txt, overlays/, cloud-init 관련 파일 등 |
| `uname -a` | 6.18.65+rpt-rpi-2712 ... SMP PREEMPT ... aarch64 |

`/proc/cmdline`에는 커널에 전달된 부팅 옵션이 기록되어 있다. 실제 결과에서 부트로더가 추가한 옵션과 `cmdline.txt`에 지정한 옵션을 확인할 수 있었다. 

### 2. BOOT_ORDER 확인 

실제 EEPROM 설정은 다음과 같았다. 

```
BOOT_ORDER=0xf461
BOOT_UART=1
NET_INSTALL_AT_POWER_ON=1
```

BOOT_ORDER는 오른쪽 자리부터 읽는다.

| 순서 | 값 | 의미 |
|---|---|---|
| 1번째 | 1 | SD 카드 |
| 2번째 | 6 | NVMe |
| 3번째 | 4 | USB 대용량 저장 장치 |
| 4번째 | f | 처음부터 부팅 장치 탐색 재시작 |

따라서 현재 설정은 SD 카드 → NVMe → USB 저장 장치 순서로 부팅을 시도한다.

PC의 UEFI BDS가 NVRAM의 BootOrder를 기준으로 부팅 장치를 선택하는 것과 유사한 역할이다. 

- `BOOT_UART=1`: 부트로더의 디버그 메시지를 UART로 출력하도록 설정한다. 
- `NET_INSTALL_AT_POWER_ON=1`: 전원 인가 시 네트워크 설치 기능을 활성화하는 설정이다.

`BOOT_UART`는 PC의 펌웨어 디버그 로그나 STM32의 USART POST 출력처럼 부팅 과정의 상태를 확인하는 데 활용할 수 있다.

### 3. 커널의 첫 메시지 

`dmesg`에서 커널 초기 메시지를 확인했다.

```
[    0.000000] Booting Linux on physical CPU 0x0000000000
[    0.000000] Machine model: Raspberry Pi 5 Model B Rev 1.1
[    0.000000] efi: UEFI not found.
[    0.000000] OF: reserved mem: 0x0..0x7ffff (512 KiB) nomap non-reusable atf@0
[    0.000000] Faking node 0~7 at ... (1024MB)
```

주요 메시지의 의미는 다음과 같다. 

- **Booting Linux on physical CPU**: 리눅스 커널이 실제 CPU에서 실행되기 시작했다.
- **Machine model**: 커널이 전달받은 디바이스 트리를 통해 보드 모델을 확인했다.
- **efi: UEFI not found.**: 커널이 UEFI 환경을 확인하지 못했다. 따라서 이번 부팅은 일반적인 UEFI 부팅 경로를 사용하지 않았음을 보여 준다.
- **atf@0**: 디바이스 트리에 등록된 Arm Trusted Firmware 관련 예약 메모리 영역이다. 시작 주소는 `0x0`이고 크기는 512 KiB이다. 

특히 atf@0은 커널이 임의로 사용하는 일반 메모리와 구분하기 위해 예약된 영역이라는 점을 확인할 수 있다.

### 4. SH-C30A는 언제 인식됐나?

`dmesg`에서 USB CAN 어댑터와 관련된 메시지를 확인했다.

```
[    2.897511] gs_usb 1-2:1.0: Configuring for 1 interfaces
[    2.900956] usbcore: registered new interface driver gs_usb
```

- 약 2.9초 시점에 `gs_usb` 드라이버가 USB CAN 장치에 연결되어 초기화되는 것을 확인했다.
- USB 장치가 열거되고 VID/PID 등의 정보를 바탕으로 적절한 드라이버가 연결된 결과다. 
- 이 과정에는 사용자 공간의 `systemd-udevd`가 장치 이벤트를 처리하고 필요한 커널 모듈을 불러오는 과정이 관여할 수 있다. 

여기서 주의할 점은 `systemd-analyze`의 커널 초기화 시간인 1.284초보다 `gs_usb` 메시지가 늦게 나타났다는 것이다.

이는 커널 초기화 시간과 이후 드라이버 모듈 로딩 및 장치 인식이 서로 다른 시점에 진행될 수 있음을 보여 준다.

`can0` 생성 여부와 활성화 상태는 다음 명령으로 별도로 확인할 수 있다. 

```
ip -details link show can0
```

```
ip link show can0
```

인터페이스가 생성되었더라도 별도의 bitrate 설정과 활성화 영향을 실행하지 않았다면 DOWN 상태일 수 있다.

### 5. 실제 부팅 시간 

`systemd-analyze` 결과는 다음과 같았다.

```
Startup finished in 1.284s (kernel) +
12.202s (userspace) = 13.487s

graphical.target reached after 6.167s in userspace
```

| 항목 | 측정 결과 | 의미 |
|---|---|---|
| Kernel | 1.284 초 | 커널 초기화에 소요된 시간 |
| Userspace | 12.202 초 | 사용자 공간 초기화에 소요된 시간 |
| 전체 | 13.487 초 | 커널 및 사용자 공간 부팅 시간 |
| graphical target | 6.167 초 | 사용자 공간 시작 후 그래픽 환경 목표에 도달한 시간 |

여기서 `graphical.target` 도달 시간과 전체 사용자 공간 초기화 시간은 다르다. 그래픽 환경이 준비된 이후에도 다른 서비스의 초기화는 계속 진행될 수 있다.

서비스별 실행 시간은 다음과 같았다.

`systemd-analyze blame` 결과:

| 서비스 | 소요 시간 |
|---|---|
| `NetworkManager-wait-online` | 5.995 초 |
| `NetworkManager` | 2.985 초 |
| `cloud-init-main` | 0.639 초 |
| 기타 서비스 | ... |

가장 많은 시간이 소요된 서비스는 `NetworkManager-wait-online`이었다. 

이는 네트워크 연결이 준비되기를 기다리는 서비스로, 부팅 과정에서 네트워크 준비가 사용자 공간 초기화 시간에 영향을 줄 수 있다는 점을 보여준다.

다만 `blame`의 서비스별 실행 시간은 병렬 실행 구간이 포함되므로 단순히 모두 더해서 전체 부팅 시간으로 계산할 수는 없다.

### 6. 로그인까지의 경로 

`systemd-analyze critical-chain`으로 주요 서비스의 의존성 경로를 확인했다. 

```
graphical.target @6.167s
└─lightdm.service @6.066s
  └─network.target @6.037s
    └─NetworkManager.service @3.051s +2.985s
      └─basic.target @2.844s
        └─sysinit.target @2.842s
          └─cloud-init-…
            └─boot-firmware.mount @1.937s
              └─systemd-fsck@…-01.service @1.285s +369ms
```

기존에 예상했던 `sysinit.target` → `basic.target`의 흐름을 실제 로그에서 확인할 수 있었다.

다만 이번 장치는 데스크톱 환경이므로 최종 목표는 `multi-user.target`이 아니라 **`graphical.target`**이다. 

- `sysinit.target`: 기본적인 시스템 초기화 
- `basic.target`: 기본 시스템 환경과 서비스 준비 
- `network.target`: 네트워크 관련 기본 환경 준비 
- `graphical.target`: 그래픽 로그인 환경 준비 

`lightdm.service`가 실행되면서 그래픽 로그인 환경이 준비되는 것을 확인했다.

### 7. 예상과 달랐던 것 

| 기존 예상 | 실제 확인 결과 | 해석 |
|---|---|---|
| 부트 파티션에는 Pi 5 전용 파일만 존재 | 다른 모델용 DTB와 `start*.elf`도 존재 | 여러 Raspberry Pi 모델의 부팅 관련 파일이 함께 포함되어 있음 |
| 별도의 `initramfs`와 `cloud-init` 파일은 고려하지 않음 | `initramfs_2712` 및 `cloud-init` 관련 파일 확인 | 실제 부팅 환경에 초기 RAM 파일 시스템과 최초 부팅 설정 도구가 포함되어 있음 |
| `systemd-analyze`에서 펌웨어 시간도 확인 가능 | Kernel과 Userspace 시간만 표시 | 이번 환경에서는 펌웨어 부팅 시간을 확인할 수 없었음 |
| 이전 부팅 기록이 남았을 수도 있음 | `journalctl --list-boots`에서 1개만 확인 | 현재 이전 부팅 기록을 조회할 수 없는 상태. `journald` 저장 설정 추가 확인 필요 |
| 부팅 직후 시스템 시각이 정확할 것으로 예상 | 첫 로그의 실제 시각이 이전 종료 시각과 차이가 있었음 | RTC 및 네트워크 시간 동기화 상태 확인 필요 |


## Q&A 

**Q1. Pi 5의 펌웨어는 PC의 UEFI보다 왜 하는 일이 적을까?**

- PC는 다양한 하드웨어와 운영체제를 지원해야 한다. 따라서 UEFI가 장치를 초기화하고 ACPI 등의 표준 인터페이스로 하드웨어 정보를 OS에 전달한다.
- 반면 Pi 5는 보드의 하드웨어 구성이 정해져 있고 주로 리눅스를 실행한다. 따라서 부트로더는 메모리 준비, 부팅 장치 탐색, 커널 로드 등에 집중한다.
- 장치의 상세한 초기화는 리눅스 커널의 드라이버가 담당한다. 
- 대신 커널이 보드의 하드웨어 구성을 알아야 하므로 디바이스 트리를 전달한다. 

**Q2. SH-C30A(USB)는 다비이스 트리 설정 없이 바로 can0가 됐다. SPI로 연결하는 CAN 칩(MCP2515)은 왜 config.txt에 overlay가 필요할까?**

- **USB는 장치가 스스로 정보를 제공한다.** 연결되면 열거(Enumeration) 과정에서 VID/PID 등의 정보를 전달하고, 커널이 해당 정보에 맞는 `gs_usb` 드라이버를 연결한다.
- **SPI 장치는 연결된 칩의 종류와 구성을 자동으로 파악하기 어렵다.** SPI 버스에는 USB와 같은 표준 열거 과정이 없기 때문이다.
- 따라서 디바이스 트리 overlay를 통해 SPI 버스 번호, 칩 선택(Chip Select), 인터럽트 GPIO, Clock 주파수 등을 명시해야 한다. 
- 이 프로젝트에서 MCP2515 대신 SH-C30A를 선택한 덕분에 별도의 SPI 장치 구성이 필요하지 않았다. 

**Q3. 재부팅할 때마다 `sudo ip link set can0 up type can bitrate 500000`을 다시 실행해야 하는 이유는?**

- ip 명령은 netlink를 통해 커널에 네트워크 인터페이스 설정을 전달한다. 
- 이 명령으로 설정한 CAN 인터페이스의 활성화 상태와 bitrate는 기본적으로 커널의 실행 중인 네트워크 설정에 반영된다. 별도로 영구 설정하지 않으면 재부팅 후 유지되지 않는다.
- 재부팅하면 커널이 새로 시작되고 SH-C30A가 다시 인식되면서 can0 인터페이스도 새롭게 생성된다.
- 따라서 인터페이스는 기본적으로 DOWN 상태이며, CAN 비트레이트도 다시 설정해야 한다.
- 해결 방법은 `systemd-networkd` 또는 별도의 `systemd` 서비스를 이용해 부팅 시 자동으로 설정하는 것이다. 
- `RTNETLINK answers: Device or resource busy`는 반대로 이미 활성화된 인터페이스에 다시 설정을 적용하려고 했을 때 발생한 문제였다.

**Q4. PID 1(systemd)이 종료되면 어떻게 될까?**

- PID 1은 사용자 공간에서 가장 먼저 실행되는 프로세스로, 시스템의 서비스와 프로세스를 관리하고 고아 프로세스를 회수하는 역할을 한다.
- 일반적인 사용자 프로세스와 달리 PID 1이 종료되면 시스템을 정상적으로 유지하기 어렵다.
- Linux 커널은 PID 1이 종료되는 상황에서 `Attempted to kill init!`과 같은 메시지를 출력하며 **kernel panic**을 발생시킨다. 
- STM32에서 `main()`이 종료된 뒤 정상적인 실행 흐름이 이어지지 않는 상황과 비교할 수 있다.
- 따라서 일반적인 시스템에서는 PID 1이 정상적으로 종료되지 않도록 관리한다. 

**Q5. dmesg와 journalctl은 무엇이 다를까? POST와 DTC 관점에서는?**

| 구분 | dmesg | journalctl |
|---|---|---|
| 로그 범위 | Kernel Message | Kernel + 사용자 공간 서비스 |
| 저장 위치 | Kernel의 링 버퍼 | journald가 관리하는 저장소 |
| 재부팅 후 | 이전 커널 버퍼는 기본적으로 유지되지 않음 | 영구 저장 설정에 따라 이전 기록 확인 가능 |
| 확인 명령 | `dmesg` | `journalctl`, `journalctl -b -1` |

- `dmesg`는 이번 부팅에서 kernel이 어떤 하드웨어를 인식하고 초기화했는지 확인하는 데 유용하다.
- `journalctl`은 커널뿐 아니라 `systemd` 서비스와 애플리케이션의 로그까지 확인할 수 있다.
- `journald`가 영구 저장되도록 설정되어 있다면 이전 부팅의 기록도 확인할 수 있다.
- POST는 부팅 과정에서 하드웨어 상태를 확인한다는 점에서 `dmesg`와 비교할 수 있고, DTC는 장애 기록을 보존한다는 점에서 영구 저장된 `journalctl`과 비교할 수 있다. 
- 다만 두 로그 시스템은 실제 차량의 POST나 DTC와 동일한 기능을 수행하는 것은 아니다. 

## 한 문장으로 설명하기 

Raspberry Pi 5는 SoC 내부의 Boot ROM이 SPI EEPROM의 부트로더를 실행하고, 부트로더가 메모리와 부팅환경을 준비한 뒤 커널을 로드하면, 리눅스 커널이 디바이스 트리를 바탕으로 하드웨어와 드라이버를 초기화하고 systemd(PID 1)가 서비스를 실행해 사용자 로그인이 가능한 환경을 구성한다.


## 용어 정리

- **Boot ROM**: SoC 내부에 제조 단계에서 기록된 첫 번째 부팅 프로그램 
- **SPI EEPROM**: Raspberry Pi 보드에 장착된 비휘발성 메모리. 부트로더와 관련 설정을 저장한다. 
- **EEPROM 부트로더**: SPI EEPROM에 저장되어 부팅 장치를 탐색하고 커널을 로드하는 펌웨어
- **BOOT_ORDER**: 부팅 장치를 시도할 순서를 정의하는 EEPROM 설정 
- **config.txt/cmdline.txt**: 부트로더 설정 파일 / 커널에 전달할 명령행 옵션 파일 
- **디바이스 트리**: 보드의 하드웨어 구성과 장치 정보를 커널에 전달하는 데이터 구조. 일반적으로 .dtb 파일로 제공된다. 
- **overlay(.dtbo)**: 기존 디바이스 트리에 추가하거나 수정할 하드웨어 설정 
- **ACPI**: 펌웨어가 운영체제에 하드웨어 구성과 전원 관리 정보를 전달하는 표준 인터페이스 
- **Root Filesystem**: 리눅스의 최상위 디렉터리(/)를 구성하는 파일 시스템
- **PID 1/init**: 커널이 처음 실행하는 사용자 공간 프로세스 
- **systemd**: 리눅스의 init 시스템으로 서비스와 시스템 초기화를 관리한다.
- **Unit/Target**: systemd가 관리하는 서비스 등의 단위/여러 Unit을 묶은 부팅 목표 
- **journald/journalctl**: systemd의 로그 수집 서비스/로그 조회 명령
- **dmesg**: 커널의 링 버퍼에 저장된 메시지를 확인하는 명령 
- **kernel panic**: 커널이 더 이상 정상적으로 실행될 수 없다고 판단해 동작을 중단하는 상태 
- **initramfs**: 실제 루트 파일 시스템을 연결하기 전에 임시로 사용하는 초기 RAM 파일 시스템. 루트 파일 시스템에 접근하는 데 필요한 드라이버와 모듈을 불러오는 등 초기화 작업을 수행한다. Raspberry Pi 5에서는 부트 파티션에 `initramfs_2712` 등의 파일로 제공될 수 있다.
- **cloud-init**: 클라우드 및 임베디드 환경에서 최초 부팅 시 사용자 계정, 네트워크, SSH 등의 초기 설정을 자동화하는 도구. 설정에 따라 `user-data`, `meta-data`, `network-config` 등의 파일을 읽어 초기 구성을 적용한다.
- **ATF(Arm Trusted Firmware, TF-A)**: Arm 프로세서 기반 시스템에서 EL3의 보안 실행 환경을 관리하는 펌웨어. 보안 영역 전환, 전원 관리 등의 기능을 제공하며, Raspberry Pi 5의 부팅 과정에서도 사용된다. 커널 로그에 atf@과 같은 예약 메모리 영역으로 표시될 수 있다.


## 참고 자료
- [Raspberry Pi 공식 문서: 부트 EEPROM, BOOT_ORDER, 부트로더 설정](https://www.raspberrypi.com/documentation/computers/raspberry-pi.html#raspberry-pi-bootloader-configuration)
- [Raspberry Pi 공식 문서: config.txt](https://www.raspberrypi.com/documentation/computers/config_txt.html)
- [Raspberry Pi 공식 문서: 디바이스 트리와 overlay](https://www.raspberrypi.com/documentation/computers/configuration.html#part2)
- [Raspberry Pi 공식 문서: 부트 폴더 내용](https://www.raspberrypi.com/documentation/computers/configuration.html#boot-folder-contents)
- [Linux 커널 문서: 커널 부팅 매개변수 (cmdline)](https://docs.kernel.org/admin-guide/kernel-parameters.html)
- [systemd 문서: bootup(7) — 부팅 순서와 target](https://www.freedesktop.org/software/systemd/man/latest/bootup.html)
- [systemd 문서: systemd-analyze](https://www.freedesktop.org/software/systemd/man/latest/systemd-analyze.html)
- [Bootlin: 임베디드 리눅스 부팅 과정 교육 자료](https://bootlin.com/training/embedded-linux/)
