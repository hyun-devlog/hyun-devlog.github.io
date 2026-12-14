---
title: "[개념 노트] 02. UART란?"
date: 2026-12-14 20:00:00 +0900
categories: [차량 SW, TIL]
description: "STM32 부트로더와 POST 코드 출력에 쓰는 UART의 동작 원리 정리"
tags: [차량 SW, UART, USART, 직렬 통신, STM32, Baud Rate]
# toc: false
series: "차량 SW 개념 노트" 
---

## 들어가며 

> **💡 한 줄 요약**
> UART는 별도의 Clock 선 없이, 양쪽이 미리 약속한 통신 속도에 맞춰 데이터를 한 비트씩 보내고 받는 가장 단순한 비동기 직렬 통신이다.

## 학습 배경

[POST Code vs DTC 비교 프로젝트](https://hyun-devlog.github.io/posts/post-dtc-04/)에서 UART를 활용해서 통신을 하였다. ST 시스템 부트로더가 UART(8E1)를 통해 펌웨어를 수신했다.

UART를 사용하지만 통신 설정에는 차이가 있는 경우도 있다. 또한 차량 통신에서는 UART보다 CAN을 주로 활용한다.

이러한 차이를 이해하기 위해 UART의 기본 동작 원리 부터 정리하고자 한다. 

## UART란? 

- **UART(Universal Asynchronous Receiver/Transmitter)**는 직렬 데이터를 송수신하는 하드웨어 장치이다.
- STM32에는 동기 통신 모드도 지원하는 **USART(Universal Synchronous/Asynchronous Receiver/Transmitter)**가 내장되어 있다. 
- 기본적인 통신 연결에는 **TX(송신), RX(수신), GND(접지)** 세 가지 신호가 필요하다. 

## 비동기 통신이란?

SPI나 I2C 같은 동기식 통신은 별도의 클럭선을 통해 데이터의 송수신 타이밍을 맞춘다. 

반면 UART는 별도의 Clock 선을 사용하지 않는다. 대신 송신 측과 수신 측이 다음 2가지 사항을 미리 약속한다. 
1. **통신 속도(Baud Rate)**: 1초 동안 전송하는 Symbol의 수를 의미한다. UART에서는 일반적으로 1 Symbol이 1 Bit이므로 bps와 동일하게 표현된다. 예를 들어 115200 bps에서는 한 Bit의 전송 시간이 약 8.8µs다.
2. **시작 신호(Start Bit)**: 데이터 전송이 시작되면 Low(0) 상태의 Start Bit를 전송하여 수신 측에 데이터의 시작을 알린다.

## 한 바이트가 전송되는 방식 (8N1)

```
 대기   시작  D0  D1  D2  D3  D4  D5  D6  D7  정지   대기
 ‾‾‾‾‾‾|___|‾?‾|‾?‾|‾?‾|‾?‾|‾?‾|‾?‾|‾?‾|‾?‾|‾‾‾‾|‾‾‾‾‾‾
  1(High) 0    ← 데이터 8비트, 낮은 비트(D0)부터 →   1
```

- **유휴 상태(Idle)**: 데이터가 전송되지 않을 때는 High(1) 상태를 유지한다. 
- **Start Bit**: Low(0) 신호를 전송하여 데이터 전송의 시작을 알린다. 수신 측은 High에서 Low로 전환되는 에지를 감지한다.
- **Data Bits**: 데이터를 8비트 단위로 전송하며, 가장 낮은 비트(LSB)부터 전송한다. 
- **Parity Bit**: 설정에 따라 데이터의 오류를 검출하기 위한 비트를 추가한다.
- **Stop Bit**: High(1) 신호를 전송하여 데이터 프레임의 끝을 나타낸다.

따라서 8N1 설정에는 Start Bit 1개, Data Bit 8개, Stop Bit 1개로 총 10개의 Bit가 필요하다.

115200 bps로 통신할 경우 이론적으로 초당 최대 **11520 바이트**를 전송할 수 있다.

## 통신 설정 표기법 

| 표기 | Data Bit | Parity Bit | Stop Bit | 사용 환경 |
|---|---|---|---|---|
| 8N1 | 8 Bit | 없음(None) | 1 Bit | POST 코드 출력 |
| 8E1 | 8 Bit | 짝수(Even) | 1 Bit | ST System Bootloader |

**짝수 패리티(Even Parity)**는 Data Bit와 Parity Bit를 합산했을 때의 1의 개수가 짝수가 되도록 Parity Bit를 설정하는 방식이다. 

이를 통해 홀수 개의 비트가 뒤집히는 오류를 검출할 수 있지만, 짝수 개의 비트가 뒤집히는 오류는 검출하지 못한다. 

## 연결 방법 

```
 STM32          USB-시리얼 칩        Mac
 TX (PA9)  ──→  RX
 RX (PA10) ←──  TX      ── USB ──  /dev/cu.usbserial-…
 GND       ───  GND
```

- **TX와 RX는 서로 교차 연결한다.** 송신 측 TX를 수신 측 RX에 연결한다.
- **GND도 공통으로 연결해야 한다.** 양쪽 장치가 동일한 전압 기준을 사용해야 한다.
- RRC Lite에는 USB-Serial 변환 칩이 내장되어 있어 USB-C 케이블 하나로 Mac과 연결할 수 있다.

## 직접 해 볼 실험 

Mac에서 다음 명령어를 실행하여 POST 코드를 출력한다.
```bash
screen /dev/cu.usbserial-… 115200
```

| 실험 | 결과 | 동작 원리 |
|---|---|---|
| 1. 115200 / 8N1로 수신 | POST 코드가 정상적으로 출력된다. | 송신 측과 수신 측의 통신 설정이 일치한다. |
| 2. Terminal만 9600으로 변경 | 깨진 문자나 해석할 수 없는 데이터가 출력된다. | 수신 측이 송신 측과 다른 비트 전송 시간을 기준으로 데이터를 Sampling 하기 때문이다. |
| 3. Reset을 반복하며 출력 시간 측정 | 코드 하나당 **1바이트 형식이면 약 0.09ms**, **글자 형식(`POST 11` + `\r\n`, 9바이트)이면 약 0.78ms**. 부팅 코드 8개를 모두 보내면 약 **0.7 ms vs 6.3 ms**. `HAL_GetTick()`으로 재면 1바이트 형식은 0~1 ms, 글자 형식은 6~7 ms 정도로 보인다. | 8N1 설정에서는 1바이트를 전송하는 데 10비트가 필요하며, 115200 bps 기준 1비트는 8.68 µs라서 1바이트에 약 86.8 µs가 걸린다. `HAL_UART_Transmit()`은 전송이 완료될 때까지 대기하는 **Blocking** 함수라서, 전송 시간이 **부팅 과정의 지연으로 이어진다**. 문자열 형식은 가독성이 높지만 바이너리 형식(1바이트)보다 약 9배의 전송 시간이 필요하다. |

**계산 과정**

```
1비트 전송 시간        = 1 / 115200 s       ≈ 8.68 µs
1바이트 전송 시간(8N1) = 10비트 × 8.68 µs  ≈ 86.8 µs

[바이너리 형식]
코드 1개 = 1바이트 × 86.8 µs ≈ 0.087 ms
코드 8개 = 8 × 86.8 µs      ≈ 0.69 ms

[문자열 형식]
코드 1개 = 9바이트 × 86.8 µs ≈ 0.78 ms
코드 8개 = 8 × 9 × 86.8 µs  ≈ 6.25 ms
```

**알게된 점**

- **POST 코드 출력에 따른 시간적 Overhead**: POST 코드의 출력에도 전송 시간이 필요하며, 출력 형식에 따라 전체 부팅 소요 시간에 차이가 발생할 수 있다.
- **가독성과 전송 효율 간의 Trade-off**: 문자열 형식은 사람이 읽기 쉽지만, 바이너리 형식보다 더 많은 데이터를 전송해야 한다.
- **PC의 POST 코드 출력 방식과의 연관성**: 전통적인 PC에서 I/O 포트 `0x80`을 통해 1바이트 POST 코드를 출력하는 방식도 부팅 과정에서 간결하고 효율적으로 상태 정보를 전달한다는 관점에서 이해할 수 있다. 

## 학습 내용 점검 

**Q1. Clock선이 없는데 수신 측은 각 Bit를 어떻게 정확하게 읽을까?**

- 수신 측은 Start Bit의 Falling Edge(1 -> 0)를 감지하여 데이터 수신을 시작한다.
- STM32는 Over-sampling을 통해 하나의 Bit 구간을 여러 번 나누어 Sampling 한다. 일반적으로 16배 Over-sampling에서는 Bit 구간의 중앙을 기준으로 데이터를 판정한다.
- 매 바이트마다 새로운 Start Bit를 기준으로 수신 타이밍을 다시 맞춘다. 따라서 송신 측과 수신 측의 통신 속도에 약간의 차이가 있어도 정상적으로 데이터를 수신할 수 있다.
- 다만 속도 차이가 지나치게 크면 데이터 후반부에서 샘플링 위치가 어긋나 잘못된 값이 수신될 수 있다.

**Q2. TX와 RX를 교차 연결하고 GND도 연결해야 하는 이유는 무엇일까?**

- 송신 측의 TX는 데이터를 내보내는 편이고, 수신 측의 RX는 데이터를 입력받는 Pin이다. 따라서 TX와 RX를 서로 교차하여 연결해야 한다.
- TX끼리 연결하면 송신 신호를 수신할 장치가 없으므로 정상적인 통신이 이루어지지 않는다. 
- 전압의 High와 Low는 GND를 기준으로 측정한다. GND가 연결되지 않으면 양쪽 장치의 전압 기준이 달라져 신호를 정확하게 해석하기 어렵다.
- 1단계에서 RRC Lite와 SN65HVD230의 GND를 연결했던 것도 동일한 이유다. 

**Q3. 115200 bps는 84 MHz Clock에서 정확하게 생성할 수 있을까?**

- USART1은 APB2 Clock인 84 MHz를 사용한다.
- 16배 Over-sampling 기준으로 필요한 분주값은 다음과 같다. 

```
84,000,000 ÷ (16 × 115200) ≈ 45.57
```

- 분주값이 정수로 나누어떨어지지 않지만, STM32의 BRR 레지스터는 정수부와 1/16 단위의 소수부를 표현할 수 있다.
- 따라서 45 + 9/16 = 45.5625 로 설정하면 실제 통신 속도는 약 **115,226 bps**가 된다. 
- 목표 수준인 115200 bps와의 오차는 약 **0.02%**로 정상적인 UART 통신에 충분히 작은 수준이다. 

**Q4. 차량에서는 왜 UART 대신 CAN을 사용할까?**

| 비교 항목 | UART | CAN |
|---|---|---|
| 연결 구조 | 일반적으로 1:1 | 여러 노드가 동일한 버스 공유 |
| 신호 방식 | 단일 신호선과 GND 기준 | 차동 신호(CANH - CANL) |
| 동시 송신 | 별도의 중재 기능 없음 | 메시지 ID 기반 중재 |
| 수신 확인 | 별도의 ACK 기능 없음 | ACK 슬롯을 통한 수신 확인 |
| 오류 처리 | 패리티 기반 오류 검출 등 | CRC, Error Frame, 자동 재전송, Error Counter |

차량에는 수십 개의 ECU가 연결되어 있으며, 전기적 잡음이 발생하는 환경에서도 안정적인 통신이 필요하다. 

CAN은 여러 ECU가 하나의 버스를 공유하면서 메시지 중재와 오류 검출 및 처리를 수행할 수 있다.

[2단계 실습에서 확인한 ACK 오류와 ERROR-PASSIVE](https://hyun-devlog.github.io/posts/post-dtc-02/) 등의 기능도 이러한 CAN의 특성을 보여준다.

**Q5. STM32에서 **8E1을 설정할 때 Word Length를 9비트로 선택해야 하는 이유는 무엇일까?**

STM32F407의 USART에서는 Parity Bit가 활성화된 경우 Parity Bit도 Word Length에 포함하여 계산한다. 

따라서 다음과 같이 설정해야 한다.
- 데이터 8비트 + 패리티 1비트 = Word Length 9비트 
- 데이터 7비트 + 패리티 1비트 = Word Length 8비트 

즉, 8E1 통신을 구현하려면 Word Length를 9비트로 설정해야 실제 데이터 8비트와 짝수 패리티 1비트가 전송된다.

## 핵심 개념 한 문장으로 정리 

UART는 별도의 Clock 선 없이 Start Bit와 사전에 약속한 통신 속도를 기준으로 데이터를 주고 받는 비동기 직렬 통신 방식이다. 단순한 1:1 통신 구조로 부트로더나 디버그 출력에 적합하지만, 여러 ECU가 연결되고 전기적 잡음이 발생하는 차량 네트워크에서는 중재 및 오류 처리 기능을 갖춘 CAN을 활용한다. 

## 용어 정리 

- **UART/USART**: 직렬 데이터를 송수신하는 하드웨어. USART는 동기 통신 모드도 지원한다.
- **Serial Communication**: 데이터를 비트 단위로 순차 전송하는 통신 방식 
- **Asynchronous**: 별도의 Clock 선 없이 사전에 약속한 통신 속도를 기준으로 데이터를 주고 받는 방식 
- **Baud Rate**: 1초 동안 전송하는 Symbol 수. UART에서는 일반적으로 bps와 동일한 값으로 표현한다.
- **Start Bit / Stop Bit**: 데이터 프레임의 시작(0)과 끝(1)을 나타내는 비트
- **Parity**: 데이터 Bit의 1 개수를 기준으로 오류를 검출하기 위해 추가하는 비트
- **LSB First**: 가장 낮은 비트부터 전송하는 방식 
- **Over-sampling**: 하나의 비트 구간을 여러 번 샘플링하여 데이터 판정의 정확도를 높이는 방식 
- **BBR(Baud Rate Register)**: STM32 USART의 통신 속도를 설정하는 레지스터 
- **USB-Serial 변환 칩**: USB 신호와 UART 신호를 상호 변환하는 칩 
- **Differential Signal(차동 신호)**: 두 신호선의 전압 차이를 이용해 데이터를 전달하는 방식. CAN에서 사용한다.

## 참고 자료
- [SparkFun: Serial Communication](https://learn.sparkfun.com/tutorials/serial-communication/all)
- [Analog Devices: UART, A Hardware Communication Protocol](https://www.analog.com/en/resources/analog-dialogue/articles/uart-a-hardware-communication-protocol.html)
- [RM0090: STM32F407 참조 매뉴얼 — USART (프레임 구조, 오버샘플링, BRR 계산, 보레이트 오차 허용 범위)](https://www.st.com/resource/en/reference_manual/rm0090-stm32f405415-stm32f407417-stm32f427437-and-stm32f429439-advanced-armbased-32bit-mcus-stmicroelectronics.pdf)
- [AN3155: 부트로더의 USART 프로토콜 (8E1 설정)](https://www.st.com/resource/en/application_note/an3155-how-to-use-the-usart-protocol-in-the-bootloader-on-stm32-mcus-stmicroelectronics.pdf)
- [Wikipedia: Universal asynchronous receiver-transmitter](https://en.wikipedia.org/wiki/Universal_asynchronous_receiver-transmitter)

