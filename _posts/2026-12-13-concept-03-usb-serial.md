---
title: "[개념 노트] 03. USB-시리얼 변환 칩"
date: 2026-12-14 21:30:00 +0900
categories: [차량 SW, TIL]
description: "USB-C 케이블 하나로 Mac과 STM32의 UART가 연결되는 이유"
tags: [차량 SW, USB, UART, USB-시리얼, CH340, macOS, Linux]
# toc: false
series: "차량 SW 개념 노트" 
---

## 들어가며 

> **💡 한 줄 요약**
> USB-Serial 변환 칩은 PC의 USB 패킷을 MCU의 UART 신호를 상호 변환하여 서로 다른 통신 인터페이스 간의 데이터 송수신을 가능하게 하는 하드웨어 장치다.

## 학습 배경

RRC Lite를 USB-C 케이블로 Mac에 연결하자 `/dev/cu.usbserial-...` 장치 파일이 생성되었고, STM32CubeProgrammer는 해당 장치를 통해 STM32의 UART 기반 시스템 부트로더와 통신할 수 있었다.

그러나 Mac에는 MCU와 직접 연결할 수 있는 UART Pin이 제공되지 않으며, USB와 UART는 서로 다른 통신 방식이다. 

이러한 통신이 가능한 이유를 이해하기 위해 USB-Serial 변환 칩의 역할과 동작 원리를 정리하고자 한다.

## USB와 UART의 차이 

| 비교 항목 | USB | UART |
|---|---|---|
| 신호 방식 | D+ / D- 기반 차동 신호 | TX/RX, GND 기준 단일 종단 신호(3.3 V 기준) |
| 통신 방식 | 패킷 기반 통신, 호스트가 통신을 주도 | 비트 단위의 순차적인 데이터 전송 |
| 연결 과정 | 열거(Enumeration)를 통한 장치 식별 및 구성 | 별도의 장치 식별 절차 없이 통신 설정에 따라 송수신 |
| 전원 공급 | VBUS를 통한 5V 전원 공급 | 별도의 전원 공급 기능 없음 |

USB와 UART는 전기적 신호 특성과 통신 방식이 서로 다르다. 따라서 두 인터페이스 간의 통신을 위해서는 **신호와 데이터를 상호 변환하는 장치**가 필요하다.

## USB-Serial 변환 칩의 동작 원리 

```
 Mac 프로그램 (CubeProgrammer, screen)
        │  "115200 bps, 8E1로 설정해 줘" + 보낼 바이트
        ▼
 OS의 드라이버  ──  /dev/cu.usbserial-…
        │  USB 패킷
        ▼
 [ USB-시리얼 변환 칩 ]  ← RRC Lite 보드 위
        │  자기 클럭으로 UART 비트 타이밍을 만들어 냄
        ▼
 STM32 USART1 (PA9 / PA10)
```

- PC는 USB 제어 요청(Control Request)을 통해 Baud Rate, Parity, Stop Bit 등의 통신 설정을 변환 칩에 전달한다.
- 변환 칩은 수신한 데이터를 설정에 따라 **Start Bit → Data Bit → Parity Bit(설정 시) → Stop Bit**로 구성하여 TX Pin으로 전송한다. 
- 반대로 RX Pin으로 수신한 UART 신호를 Byte 단위로 데이터를 복원하고, USB Packet을 통해 PC로 전달한다.

즉, PC는 통신 설정과 송수신 데이터를 전달하며, **실제 UART Bit Timing은 USB-Serial 변환 칩에서 생성한다.**

## 대표적인 USB-Serial 변환 칩 

| 제조사 | 대표 제품 | USB VID:PID 예시 |
|---|---|---|
| WCH | CH340 / CH341 / CH9102 | `la86:7523(CH340)` |
| Silicon Labs | CP2102 / CP2104 | `10c4:ea60` |
| FTDI | FT232R | `0403:6001` |

USB 장치의 VID(Vendor ID)와 PID(Product ID)를 확인하면 제조사와 제품을 식별하는 데 확용할 수 있다. 

## 실험 및 검증 

| 실험 항목 | 실험 방법 | 결과 및 예상 결과 | 동작 원리 |
|---|---|---|---|
| 1. 장치 파일 생성 확인 | RRC Lite 연결 전후에 `ls /dev/cu.*` 실행 | 연결 후 `/dev/cu.usbserial-...` 장치 파일이 생성된다. | USB 열거 과정이 완료되면 OS 드라이버가 해당 장치를 시리얼 포트로 등록한다. |
| 2. 변환 칩 모델 확인 | Mac에서 `system_profiler` SPUSBDataType 실행 | 예상: Vendor ID `0x1a86(WCH)`, 제품 이름에 USB Serial 또는 CH340 | VID와 PID 등의 USB 장치 정보를 통해 제조사와 제품을 식별할 수 있다. |
| 3. Linux 환경에서 장치 인식 확인 | RRC Lite를 Raspberry Pi에 연결한 후 `dmesg | tail, ls /dev/ttyUSB*` 실행 | 예상: `ch341`드라이버가 연결되고 `/dev/ttyUSB0` 장치 파일이 생성된다. | 동일한 USB 장치라도 OS에 따라 적용되는 드라이버와 장치 파일의 이름이 달라질 수 있다. |
| 4. SH-C30A와 장치 인식 비교 | Raspberry Pi에서 `lsusb` 실행 | SH-C30A의 VID:PID는 `ld50:606f`이며, Serial Port가 아닌 CAN 네트워크 인터페이스(`can0`)로 등록된다. | USB 장치에 적용되는 드라이버에 따라 OS에서 제공하는 장치 인터페이스가 달라진다. |

## 학습 내용 점검 

**Q1. Mac의 USB 신호선을 STM32의 UART Pin에 직접 연결할 수 없는 이유는 무엇일까?**

- USB는 D+/D- 기반의 차동 신호를 사용하며, 정해진 패킷 구조와 장치 열거 절차에 따라 통신한다. STM32의 USART는 이러한 USB 통신 규칙을 직접 처리할 수 있다.
- 전기적 특성에서도 차이가 있다. USB 커넥터에는 5 V 전원선이 포함되어 있으며, 데이터 신호의 전기적 특성도 UART의 3.3 V 로직 신호와 다르다.
- 따라서 USB 통신과 UART 통신을 모두 처리할 수 있는 변환 칩이 필요하다.
- STM32F407은 USB 기능도 지원하므로 직접 USB 장치로 구현할 수 있다. 다만 이를 위해서는 펌웨어에 USB 프로토콜 스택을 구현해야 한다. USB-Serial 변환 칩을 사용하면 STM32에서는 UART 통신만 구현하면 된다.

**Q2. macOS에서는 왜 /dev/cu. ...와 /dev/tty 두 종류의 장치 파일이 생성될까?**

두 장치 파일은 동일한 Serial Port에 서로 다른 방식으로 접근하기 위한 인터페이스로, BSD 계열 운영체제에서 사용해 온 방식이다.

- **tty. (Call-in Device)**: 외부 연결을 수신하기 위한 장치 파일이다. 상대 장치의 연결 상태를 나타내는 DCD(Data Carrier Detect) 신호를 기다릴 수 있다.
- **cu. (Call-out Device)**: 외부 장치로 연결을 시작하기 위한 장치 파일이다. DCD 신호를 기다리지 않고 포트를 열 수 있다.

USB-Serial 변환 Chip과 MCU 사이에는 모뎀 제어 신호선이 연결되지 않은 경우가 많다. 이러한 환경에서는 `tty.` 장치를 열 때 대기 상태가 발생할 수 있으므로, 일반적인 MCU 시리얼 통신에는 `cu.` 장치를 사용한다. 

**Q3. UART 통신에서 Baud Rate 오차는 어떻게 발생할까?**

- UART의 Bit Timing은 송신 측과 수신 측의 하드웨어가 각각 생성한다. STM32는 84 MHz Clock을 분주하고, USB-Serial 변환 칩은 자체 Clock을 분주하여 115200 bps의 통신 속도를 생성한다.
- 양쪽 장치에서 각각 Baud Rate 오차가 발생할 수 있으며, 실제 통신에는 두 장치 간의 상대적인 Baud Rate 차이가 영향을 미친다. 
- 두 장치 간의 Baud Rate 차이가 UART 통신의 허용 오차 범위 이내라면 정상적으로 데이터를 송수신할 수 있다.
- 높은 Baud Rate에서는 Clock 분주 설정에 따라 상대적인 오차가 커질 수 있으며, 허용 범위를 초과하면 통신 오류가 발생할 수 있다.

**Q4. 동일한 USB 장치인데 RRC Lite는 Serial Port로, SH-C30A는 `can0`으로 등록되는 이유는 무엇일까?**

USB 장치는 열겨 과정에서 VID, PID, 장치 클래스 등의 정보를 호스트에 제공한다. OS는 해당 정보를 바탕으로 적절한 드라이버를 연결한다. 

| 구분 | RRC Lite | SH-C30A |
|---|---|---|
| 장치 유형 | USB-Serial 변환 칩 | USB-CAN Adaptor(candleLight 펌웨어) |
| 드라이버 | USB-Serial Driver(Linux의 `ch341` 등) | gs_usb |
| OS 장치 유형 | 문자 장치(Character Device) | 네트워크 장치(Network Device) |
| 인터페이스 | `/dev/ttyUSB0`, `/dev/cu. ...` | `can0` |
| 데이터 송수신 방식 | 장치 파일을 통한 바이트 단위 송수신 | SocketCAN을 통한 CAN 프레임 송수신 |

즉, 동일한 USB 인터페이스를 사용하더라도 **OS에 연결되는 드라이버에 따라 애플리케이션에서 접근하는 장치 인터페이스와 데이터 처리 방식이 달라진다.** 

이러한 장치 인식 및 관리 방식은 향후 Linux Kernel 개념 노트에서 드라이버와 udev를 학습하며 자세히 살펴볼 예정이다.

**Q5. BOOT 버튼을 직접 누르지 않고 자동으로 Bootloader에 진입하는 방식은 어떻게 구현할까?**

버튼을 누르는 방식 
- BOOT 버튼을 누른다 (BOOT0 Pin = 1)
- RST 버튼을 누른다 (Chip이 Reset되고, 이 순간 BOOT0 값을 읽는다. (1이니까 Bootloader))
- BOOT 버튼을 뗀다 (BOOT0 Pin = 0, 이미 읽은 뒤)

→ 버튼 2개가 결국 Pin 2개(BOOT0 Pin, RESET Pin)를 움직인 것과 동일 

- USB-Serial 변환 칩에는 TX/RX 외에도 DTR, RTS 등의 모뎀 제어 신호 Pin이 제공되는 경우가 있다. PC의 애플리케이션은 이러한 신호의 상태를 제어할 수 있다.
- 해당 신호를 MCU의 RESET 및 BOOT0 제어 회로에 연결하면 PC에서 **BOOT0 활성화 → MCU 리셋 → BOOT0 비활성화** 절차를 자동으로 수행할 수 있다. EP32 및 일부 Arduino 보드에서는 이와 유사한 방식을 활용한다.
- RRC Lite는 BOOT 및 RST 버튼을 직접 조작해야 했다. [POST Code vs DTC 비교 프로젝트](https://hyun-devlog.github.io/posts/post-dtc-04/) 따라서 자동 부트로더 진입을 위한 회로가 구성되어 있지 않거나 해당 기능을 사용하지 않는 것으로 추정된다.

개념 노트 01에서 학습한 부트로더 진입 방식과 함께 정리하면 다음과 같다.

| 진입 방식 | 제어 수단 |
|---|---|
| BOOT 버튼 | 물리적인 버튼을 통한 부팅 모드 선택 |
| DTR / RTS | USB-Serial 변환 칩의 제어 신호를 통한 자동 진입 |
| UDS 명령 | 진단 통신을 통한 소프트웨어 기반 재프로그래밍 진입 |

## 핵심 개념 한 문장으로 정리 

USB-Serial 변환 칩은 PC의 USB Packet과 MCU의 UART 신호를 상호 변환하는 하드웨어 장치로, PC로부터 전달받은 통신 설정에 따라 UART Bit Timing을 생성하며, OS에서는 시리얼 포트 장치 파일을 통해 접근할 수 있다.

| 장치 | 연결 대상 | 드라이버 | OS 인터페이스 | 사용 도구 |
|---|---|---|---|
| RRC Lite (UART1 포트) | Mac | USB 시 리얼 드라이버 | `/dev/cu.usbserial-...` | STM32CubeProgrammer, `screen` |
| SH-C30A | Raspberry Pi | `gs_usb` | `can0` | `candump`, SocketCAN(C++) |

RRC Lite의 USB-C 포트는 데이터 통신뿐만 아니라 **5V 전원 공급**에도 사용된다. 따라서 USB-C를 통해서만 전원을 공급하는 현재 구성에서는 케이블을 분리하면 보드의 전원도 차단된다. 

## 용어 정리 

- **USB-Serial 변환 칩(USB-to-UART Bridge)**: USB와 UART 간의 신호 및 데이터를 상호 변환하는 하드웨어 장치
- **Host**: USB 통신을 주도하고 연결된 장치를 관리하는 장치. 이번 실습에서는 Mac과 Raspberry Pi가 해당한다.
- **열거(Enumeration)**: USB 장치가 연결되었을 때 호스트가 장치 정보를 확인하고 통신에 필요한 구성을 수행하는 과정
- **VID / PID**: USB 장치의 제조사(Vendor ID)와 제품(Product ID)를 식별하기 위한 식별자 
- **D+ / D-**: USB 데이터 전송에 사용되는 신호선으로, 차동 신호를 구성한다.
- **VBUS**: USB 연결에서 전원 공급에 사용되는 신호선. 기본 공급 전압은 5V다.
- **Driver**: OS가 특정 하드웨어 장치를 제어하고 사용할 수 있도록 지원하는 소프트웨어
- **`/dev/cu.*`, `/dev/tty.*`**: macOS에서 시리얼 포트에 접근하기 위한 장치 파일. 일반적인 MCU 통신에서는 `cu.` 장치를 사용한다. 
- **`/dev/ttyUSB0`**: Linux에서 USB 시리얼 장치에 접근하기 위해 사용되는 장치 파일의 예
- **DTR / RTS**: 시리얼 통신에서 사용되는 모뎀 제어 신호. MCU의 자동 리셋 및 부트로더 진입에도 활용할 수 있다. 
- **CH340**: WCH에서 개발한 USB-Serial 변환 칩으로, 다양한 MCU 개발 보드에서 사용된다. 

## 참고 자료

- [WCH: CH340 제품 페이지](https://www.wch-ic.com/products/CH340.html)
- [Silicon Labs: CP210x USB-UART 브리지](https://www.silabs.com/interface/usb-bridges/classic/device.cp2102)
- [Linux 커널 문서: USB serial](https://docs.kernel.org/usb/usb-serial.html)
- [FreeBSD 매뉴얼: cu (`cu`와 `tty` 장치의 차이)](https://man.freebsd.org/cgi/man.cgi?query=cu)
- [SparkFun: USB-to-Serial 변환 칩 비교](https://learn.sparkfun.com/tutorials/how-to-install-ch340-drivers/all)
- [Wikipedia: USB communications device class](https://en.wikipedia.org/wiki/USB_communications_device_class)
