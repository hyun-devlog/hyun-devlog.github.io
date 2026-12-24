---
title: "[진단 프로젝트] 2. ISO-TP 구현 및 검증 과정에서 발견한 오류: STmin, 시간 오버플로, TXFP 설정"
date: 2026-12-24 22:00:00 +0900
categories: [차량 SW, 프로젝트]
description: "STM32에 직접 구현한 ISO-TP의 STmin 준수 여부를 실제 CAN 버스에서 검증하고, 호스트 단위시험 이후 발견한 구현 및 설정 오류와 개선 과정을 정리"
tags: [차량 SW, CAN, ISO-TP, ISO 15765-2, STM32, bxCAN, STM32CubeMX, 단위시험]
series: "STM32 UDS 진단 프로젝트"
---

## 궁금했던 것

[1편](/posts/stm32-uds-01-can-rx-ringbuffer-fifo/)에서는 ECU 내부의 CAN 프레임 수신 과정에서 손실이 발생하는 지점을 확인하였다. 순간적으로 집중되는 프레임은 링 버퍼를 통해 수용할 수 있었지만, 처리 속도가 프레임 도착 속도를 지속적으로 따라가지 못하는 경우에는 결국 손실이 발생하였다.

![1편: 수신 손실률 비교](/assets/img/posts/stm32-uds/day1_loss.png)

1편의 마지막 질문은 "송신 측의 흐름 제어를 통해 전송 속도를 조절할 수 있는가?"였다. 이번 글에서는 이러한 흐름 제어를 담당하는 전송 계층인 ISO-TP를 다룬다.

Classical CAN 프레임 하나에는 최대 8바이트의 데이터를 실을 수 있다. 그러나 VIN(17바이트)과 같이 진단 응답의 데이터 길이가 이를 초과하는 경우가 있다. ISO-TP(ISO 15765-2)는 이러한 메시지를 First Frame(FF)과 Consecutive Frame(CF)으로 분할하여 전송한다. 수신 측은 Flow Control(FC) 프레임을 통해 CF 간 최소 전송 간격인 STmin을 지정한다.

STM32 측 ISO-TP는 직접 구현하였으며, 진단기(Raspberry Pi) 측에서는 Linux 커널의 ISO-TP를 사용하였다. 기존 구현과의 상호운용성을 통해 직접 구현한 ISO-TP의 동작을 검증하기 위함이다.

이번 실험에서 확인하고자 한 사항은 다음 세 가지이다.

1. 1 ms 해상도의 시스템 시계로 µs 단위의 STmin 요구사항을 충족할 수 있는가?
2. 호스트 단위시험을 모두 통과한 구현이 실제 CAN 버스에서도 정상적으로 동작하는가?
3. Linux 커널 ISO-TP가 직접 구현한 ECU의 응답을 정상적으로 수신하고 재조립할 수 있는가?

## 실험 환경

| 구분 | 구성 |
|---|---|
| ECU | STM32F407VET6 (bxCAN), 500 kbit/s, 직접 구현한 ISO-TP (`isotp.c`), `HAL_GetTick()` 기반 1 ms 해상도 시간 처리 |
| 진단기 | Raspberry Pi + USB-CAN 어댑터, Linux 커널 ISO-TP (`isotprecv`) |
| 요청 | `22 F1 90 F1 95 F1 90` (DID 3개) → 응답 49바이트 = FF 1개 + CF 7개 |
| 반복 | 0.2초 간격으로 30회 요청, STmin 설정별 CF 전송 간격 180개 측정 |
| 버스 기록 | `candump -ta`를 사용하여 CAN 프레임을 기록하고 연속된 CF 간 전송 간격만 집계 |

진단기는 `isotprecv -m <값>`을 사용하여 FC 프레임의 STmin을 지정하였다. 시험 조건은 `0x00`(0 ms), `0xF5`(500 µs), `0x05`(5 ms) 세 가지로 구성하였다.

### ECU 설정 (STM32CubeMX)

ECU 펌웨어의 초기 구성은 STM32CubeMX를 사용하여 생성하였다. 이번 실험 결과와 직접적으로 관련된 하드웨어 및 주변장치 설정을 순서대로 정리하였다.

**1. MCU 선택.** STM32F407VET6(Cortex-M4, 최대 168 MHz, Flash 512 KiB, LQFP100)을 선택하였다.

![MCU 선택](/assets/img/posts/stm32-uds/cubemx_step1_mcu_select.png)

**2. CAN1 활성화.** Connectivity 메뉴에서 CAN1을 활성화하고 PA11을 CAN1_RX, PA12를 CAN1_TX로 설정하였다. Prescaler는 6, Time Quanta in Bit Segment 1은 11, Bit Segment 2는 2로 설정하였다. 이 단계에서 Baud Rate는 190476 bit/s로 표시된다. 시스템 클록을 구성하기 전이므로 CAN 주변장치에 기본 클록이 공급되기 때문이다.

![CAN1 파라미터 (클록 설정 전)](/assets/img/posts/stm32-uds/cubemx_step2_can1_parameter_setting.png)

**3. 인터럽트 우선순위.** NVIC의 우선순위 그룹을 선점 우선순위 4비트로 설정하고, CAN1 RX0 = 6, RX1 = 5, SCE(오류) = 7로 지정하였다. 우선순위 값이 작을수록 높은 우선순위를 갖는다. 기능 주소 요청(0x7DF)을 수신하는 FIFO1(RX1)의 인터럽트 우선순위를 FIFO0보다 한 단계 높게 설정하였다.

![NVIC 설정](/assets/img/posts/stm32-uds/cubemx_step3_can1_nvic_settings.png)

**4. 외부 크리스털.** RCC에서 HSE를 Crystal/Ceramic Resonator로 설정하여 PH0과 PH1을 외부 크리스털에 연결하는 클록 구성을 선택하였다.

![RCC 설정](/assets/img/posts/stm32-uds/cubemx_step4_rcc_setting.png)

**5. 클록 트리.** HSE 16 MHz를 PLL(/8, ×168, /2)을 통해 SYSCLK 168 MHz로 구성하였다. APB1 Prescaler는 /4로 설정하여 42 MHz의 클록을 공급하며, CAN1은 이 APB1 클록을 사용한다.

![클록 설정](/assets/img/posts/stm32-uds/cubemx_step5_clock_configuration.png)

**6. CAN 속도 확인.** 클록 설정 이후 CAN1의 비트 타이밍을 다시 확인하였다. 동일한 Prescaler 6에서 Time Quantum은 142.857 ns(= 6 / 42 MHz)이며, 한 비트는 1 + 11 + 2 = 14 tq로 구성된다. 따라서 비트당 소요 시간은 2000 ns이고, CAN 전송 속도는 500000 bit/s가 된다.

2번 화면과 전송 속도가 다른 이유는 CAN 비트 타이밍 설정이 변경된 것이 아니라, CAN 주변장치에 공급되는 클록 주파수가 변경되었기 때문이다.

같은 화면 하단의 **Transmit Fifo Priority: Disable** 설정은 이후 "틀린 판단 4"에서 다시 다룬다.

![CAN 속도 확인](/assets/img/posts/stm32-uds/cubemx_step6_check_baudrate.png)

**7. 로그용 USART1.** USART1을 Asynchronous 모드, 115200 bit/s, 8N1로 설정하였다(PA9 TX, PA10 RX). ECU 상태 출력 및 고장 주입 명령 수신에 사용한다.

![USART1 설정](/assets/img/posts/stm32-uds/cubemx_step7_usart1_setting.png)

**8. 코드 생성.** Project Manager에서 RCC, GPIO, CAN, USART 드라이버를 HAL로 지정하고, `MX_USART1_UART_Init()`, `MX_CAN1_Init()` 등의 초기화 함수가 생성되도록 설정하였다. 앞서 구성한 설정값은 **GENERATE CODE**를 통해 코드를 생성해야 `can.c` 등의 소스 파일에 반영된다.

![코드 생성 설정](/assets/img/posts/stm32-uds/cubemx_step8_advanced_setting.png)

## 가설

> ECU의 CF 전송 간격은 FC 프레임을 통해 전달받은 STmin보다 짧지 않으며, Linux 커널 ISO-TP는 모든 응답을 정상적으로 수신하고 재조립할 수 있다.

## 측정으로 확인한 것

### 1. STmin 준수와 추가 대기 시간 발생

![CF 간격 분포](/assets/img/posts/stm32-uds/day6_stmin_cf_gap.png)

| STmin (FC) | CF 간격 n | 최소 | 평균 | 최대 | STmin 위반 횟수 |
|---|---:|---:|---:|---:|---:|
| `0x00` (0 ms) | 180 | 0.187 ms | 0.232 ms | 0.280 ms | 0 |
| `0xF5` (0.5 ms) | 180 | 1.050 ms | 1.923 ms | 2.064 ms | 0 |
| `0x05` (5 ms) | 180 | 5.026 ms | 5.910 ms | 6.059 ms | 0 |

총 540개의 CF 전송 간격을 측정한 결과, 설정된 STmin보다 짧은 간격은 발생하지 않았다. STmin=0 조건은 TXFP=1 적용 이후의 측정값이며, 나머지 두 조건은 TXFP=0 상태에서 측정한 결과이다.

- **STmin=0:** 평균 전송 간격은 약 0.23 ms로, 8바이트 Classical CAN 프레임이 500 kbit/s 버스에서 전송되는 데 필요한 시간에 근접하였다. 이를 통해 해당 조건에서는 소프트웨어의 처리 속도보다 CAN 버스의 전송 속도가 CF 전송 간격을 결정하는 주요 요인으로 판단하였다.
- **STmin이 0이 아닌 경우:** 측정값은 STmin을 ms 단위로 올림한 값부터 해당 값에 1 ms를 더한 범위(그래프의 음영)에 대부분 분포하였으며, 평균은 상한에 가까웠다. 500 µs의 STmin 요청에 대해 실제 평균 전송 간격은 1.923 ms로, 요청값의 약 3.8배에 해당한다. 이러한 차이가 발생한 원인은 아래 "틀린 판단 1"에서 설명한다. 최대 측정값이 예상 범위의 상한을 약 0.06 ms 초과한 것은 메인 루프의 실행 주기와 CAN 프레임의 송신 처리 지연 등의 영향으로 추정한다.

### 2. STmin=0 조건에서 커널 ISO-TP 수신 실패

동일한 요청을 전송하였으나, STmin=0 조건에서만 진단기 측 `isotprecv`가 응답을 출력하지 않았다. CAN 버스 기록을 분석한 결과, CF의 전송 순서가 역전되어 있었다.

```text
7E8  10 31 62 F1 90 ...   FF
7E8  21 ...               SN 1
7E8  22 ...               SN 2
7E8  24 ...               SN 4   ← Expected SN 3
7E8  25 ...
7E8  26 ...
7E8  27 ...
7E8  23 ...               SN 3
```

30회 모두 동일한 순서인 `21 22 24 25 26 27 23`으로 전송되었다. 커널 ISO-TP는 기대한 SN 3 대신 SN 4를 수신하면서 순번 오류가 발생하여 메시지 재조립에 실패하였다.

반면, STmin이 0.5 ms 및 5 ms인 조건에서는 CF 전송 순서가 정상적으로 유지되었으며, 30회 모두 정상적으로 수신하였다.

| STmin | bxCAN TXFP | CF 전송 순서 | 커널 ISO-TP 수신 성공 횟수 |
|---|---|---|---:|
| 0 ms | 0 | 순서 오류: `21 22 24 25 26 27 23` (30/30) | 0/30 |
| 0.5 ms | 0 | 정상 (30/30) | 30/30 |
| 5 ms | 0 | 정상 (30/30) | 30/30 |
| 0 ms | 1 | 정상 (30/30) | **30/30** |

문제의 원인은 ISO-TP 모듈의 분할 전송 로직이 아닌 CAN 컨트롤러의 송신 우선순위 설정(TXFP)으로 확인되었다. 구체적인 원인과 수정 과정은 "틀린 판단 4"에서 설명한다.

TXFP 활성화 이후 CF 전송 순서가 정상화되었으며, 평균 전송 간격은 변경 전 0.233 ms에서 변경 후 0.232 ms로 유사하게 유지되었다.

## 틀린 판단과 수정 과정

### 1. "`now + STmin`까지 대기하면 STmin을 충족한다"

초기 구현에서는 CF를 송신 요청한 시각에 STmin을 더하여 다음 CF의 송신 가능 시각을 결정하였다.

ECU의 시스템 시계(`HAL_GetTick()`)는 1 ms 해상도를 갖는다. 따라서 실제 시각이 3.99 ms인 시점에 CF를 송신 요청하더라도 시스템 시계는 3 ms를 반환한다.

이때 다음 송신 가능 시각을 3 + 1 = 4 ms로 설정하면, 실제로는 0.01 ms만 경과한 시점에 다음 CF의 송신을 요청할 수 있다. µs 단위의 STmin(0xF1~0xF9)을 1 ms로 올림하여 처리하는 경우에도 동일한 문제가 발생할 수 있다.

이러한 양자화 오차는 기존 단위시험에서 발견되지 않았다. 단위시험에서는 현재 시각을 정수 ms 단위로 입력하므로 시스템 시계의 해상도보다 작은 시간 차이를 재현할 수 없었기 때문이다.

코드 검토 과정에서 해당 문제를 발견하였으며, STmin이 0이 아닌 경우 1틱을 추가로 대기하도록 수정하였다.

실제 CAN 버스에서 STmin 위반이 발생하지 않은 것은 이러한 보정이 해당 시험 조건에서 유효하게 동작했음을 보여준다. 반면, 평균 전송 간격이 예상 범위의 상한에 가까워진 것은 추가 대기에 따른 비용이다.

1 ms 해상도의 시스템 시계로도 보수적인 시간 처리를 통해 최소 대기 시간을 확보할 수 있지만, µs 단위의 정밀한 송신 간격 제어에는 한계가 있다. 또한 실제 버스에서의 전송 간격은 CAN 컨트롤러의 송신 처리 시점에도 영향을 받는다.

### 2. "단위시험 81개를 모두 통과했으므로 시간 오버플로 처리도 올바르다"

32비트 unsigned ms 카운터는 약 49.7일마다 최댓값을 초과하여 0으로 돌아간다. 이러한 시간 오버플로 상황에서도 마감 시각을 올바르게 판단할 수 있도록 현재 시각과 마감 시각의 차이를 이용하는 비교 방식을 적용하였다. 또한 오버플로 경계를 통과하는 단위시험을 추가하였다.

이후 검증 과정에서 의도적으로 비교 로직을 단순 크기 비교(`now >= deadline`)로 변경하였으나, 기존 단위시험 81개가 모두 통과하였다.

기존 시험의 확인 시점이 모두 오버플로 발생 이후에 위치하여, 단순 크기 비교가 잘못된 결과를 반환하는 "현재 시각은 오버플로 이전이고 마감 시각은 오버플로 이후인 조건"을 검증하지 않았기 때문이다.

해당 조건을 검증하는 항목을 추가한 결과, 변경된 비교 로직에서는 시험이 실패하였으며 기존의 정상 로직에서는 전체 82개 검증 항목이 통과하였다.

단위시험의 통과 여부만으로는 해당 시험이 특정 결함을 검출할 수 있는지 판단하기 어렵다. 의도적으로 결함을 주입하고 시험의 실패 여부를 확인하는 변이 시험을 통해 기존 시험의 검출 능력을 검증할 수 있다.

### 3. "호스트에서 측정한 구조체 크기에 포인터 크기 차이만 반영하면 된다"

ISO-TP 상태 구조체(`isotp_t`)의 크기는 Mac 환경에서 616바이트로 측정되었다. 초기에는 포인터 크기가 8바이트에서 4바이트로 감소하는 차이만 반영하여 STM32 환경의 구조체 크기를 약 610바이트로 추정하였다.

그러나 실제 STM32용 컴파일러(`arm-none-eabi-gcc`)를 사용하여 확인한 결과, 구조체 크기는 592바이트였다.

이러한 차이에는 포인터 크기뿐만 아니라 `enum`의 크기와 구조체 멤버의 정렬 및 패딩이 영향을 미쳤다. 현재 빌드 설정에서 상태를 나타내는 `enum`은 1바이트였으며, `-fno-short-enums` 옵션을 적용하여 다시 빌드한 결과 구조체 크기는 600바이트로 증가하였다.

따라서 임베디드 시스템의 메모리 사용량은 호스트 환경의 측정값을 기반으로 추정하기보다, 실제 대상 하드웨어에 사용하는 툴체인과 컴파일 옵션을 기준으로 측정해야 한다.

### 4. "TXFP를 활성화하였다"

Day 4 프로젝트 기록에는 동일한 CAN ID를 사용하는 CF의 송신 순서가 메일박스 우선순위에 의해 역전될 수 있으므로 TXFP를 활성화하였다고 작성되어 있었다.

그러나 실제 CubeMX 설정 파일(`.ioc`)과 생성된 코드(`can.c`)를 확인한 결과, TXFP는 활성화되어 있지 않았다. 두 파일 모두 Day 1 이후 수정되지 않았으며, 앞서 "ECU 설정 6"에서 확인한 것과 같이 Transmit Fifo Priority는 `Disable` 상태로 유지되고 있었다.

bxCAN에는 3개의 송신 메일박스가 존재한다. TXFP가 0(Disable)이면 대기 중인 프레임의 CAN ID를 기준으로 송신 우선순위를 결정하며, CAN ID가 동일한 경우 번호가 작은 메일박스에 높은 우선순위가 부여된다.

STmin=0 조건에서는 ECU의 프레임 등록 속도가 CAN 버스의 전송 속도보다 빠르므로 3개의 송신 메일박스가 동시에 사용될 수 있다.

다음 표는 실제 CAN 버스 기록을 기반으로 추정한 메일박스 할당 및 CF 전송 과정이다.

| 시점 | 메일박스 0 | 메일박스 1 | 메일박스 2 | 다음에 전송되는 CF |
|---|---|---|---|---|
| 초기 상태 | 21 (송신 중) | 22 | 23 | 21 |
| 21 송신 완료 | 24 등록 | 22 | 23 | 22 |
| 22 송신 완료 | 24 | 25 등록 | 23 | **24** (메일박스 0이 메일박스 2보다 우선) |
| 24 송신 완료 | 26 등록 | 25 | 23 | 25 |
| … | | | | 26 → 27 → 마지막에 **23** |

이러한 메일박스 할당 및 송신 과정은 실제 CAN 버스에서 관찰한 CF 전송 순서와 일치한다. 다만, 각 시점의 메일박스 상태와 할당 순서는 관련 레지스터를 통해 직접 확인하지 않았으므로 로그를 기반으로 한 추정이다.

TXFP를 1(Enable)로 설정하면 ECU 내부의 송신 메일박스 우선순위가 CAN ID 및 메일박스 번호가 아닌 송신 요청 순서에 따라 결정된다.

![CAN1 Transmit Fifo Priority를 Enable로 변경](/assets/img/posts/stm32-uds/cubemx_can1_transmit_fifo_priority_enable.png)

위 화면의 창 제목 `firmware.ioc*`에서 `*`는 저장되지 않은 변경 사항이 존재함을 의미한다.

"ECU 설정 8"에서 설명한 것처럼 CubeMX 화면에서 설정값을 변경하는 것만으로는 실제 펌웨어에 반영되지 않는다. `.ioc` 파일을 저장하고 GENERATE CODE를 통해 코드를 재생성해야 변경된 설정이 `can.c`에 반영된다.

Day 4에는 이러한 설정 반영 과정 중 일부가 누락된 것으로 판단하였다. 이번에는 코드 재생성 이후 다음 명령을 사용하여 설정 파일과 생성된 코드에 변경 사항이 반영되었는지 직접 확인하였다.

```bash
grep -n "TransmitFifoPriority" firmware/Core/Src/can.c   # hcan1.Init.TransmitFifoPriority = ENABLE;
grep -n "TXFP" firmware/firmware.ioc                     # CAN1.TXFP=ENABLE
```

이전까지 해당 문제가 발견되지 않은 이유는 시험에 사용한 응답이 최대 2개의 CF로 구성되어 있었기 때문이다. 따라서 3개의 CF가 송신 메일박스에 동시에 등록되는 조건을 재현하지 못하였다.

이번 시험에서는 7개의 CF로 구성된 응답과 STmin=0이라는 조건을 적용하면서 송신 메일박스 간 우선순위 문제가 드러났다. Linux 커널 ISO-TP의 기본 STmin 설정도 0이다.

ISO-TP 모듈만 분리하여 검증하는 호스트 단위시험에서는 이러한 하드웨어 설정 문제를 검출하기 어렵다. 실제 CAN 컨트롤러를 사용하는 환경에서 기존 ISO-TP 구현과 통신하는 통합시험이 필요하다.

또한 설정 변경의 완료 여부는 작업 기록뿐만 아니라 설정 파일, 생성된 코드 및 해당 설정의 영향을 확인할 수 있는 실험 결과를 통해 검증해야 한다.

## 정리

| 확인한 것 | 결과 | 근거 |
|---|---|---|
| STmin 준수 | STmin 위반 0건 | CF 전송 간격 540개 측정 |
| 1틱 보정의 비용 | 500 µs 요청에 대해 평균 1.923 ms의 전송 간격 발생 | `0xF5` 조건 측정 |
| TXFP=0의 영향 | STmin=0, CF 7개 조건에서 순서 오류 발생, 커널 수신 0/30 | CAN 버스 기록, `isotprecv` 수신 결과 |
| TXFP=1 적용 후 | CF 전송 순서 정상, 커널 수신 30/30, 평균 전송 간격 유사 | 동일 조건 재측정 |

초기 가설은 부분적으로 충족되었다. ECU는 측정한 모든 CF 전송 간격에서 STmin 요구사항을 충족하였으나, 초기 TXFP 설정에서는 커널 ISO-TP가 모든 응답을 정상적으로 수신하지 못하였다. 해당 문제는 직접 구현한 ISO-TP의 분할 전송 로직이 아닌 하위 CAN 컨트롤러의 송신 우선순위 설정에서 발생하였다.

STM32CubeMX 설정 과정에서도 설정값과 실제 동작 간의 관계를 확인할 수 있었다.

동일한 Prescaler를 유지하더라도 주변장치에 공급되는 클록 주파수가 변경되면 CAN 전송 속도가 190476 bit/s에서 500000 bit/s로 달라진다. 또한 CubeMX 화면에서 TXFP를 변경하더라도 설정 파일 저장 및 코드 재생성이 이루어지지 않으면 실제 펌웨어의 설정은 변경되지 않는다.

이를 통해 개별 설정값뿐만 아니라 관련 설정 간의 의존성과 실제 펌웨어 반영 여부를 함께 검증해야 한다는 점을 확인하였다. 이후 설정 변경 시 생성된 코드를 직접 확인하고, 변경 사항의 영향을 검증하는 실험을 수행하도록 검증 절차를 보완하였다.

## 커널 can-isotp와 다른 점

| 커널 구현 | 이 프로젝트 | 이유 |
|---|---|---|
| 소켓 인터페이스 및 고해상도 타이머(`hrtimer`) 기반 시간 처리 | 송신 함수를 함수 포인터로 전달받고, 현재 시각을 인자로 받아 `isotp_poll()`에서 마감 시각 확인 | HAL 의존성을 제거하고 Mac 환경에서 독립적인 단위시험을 수행하기 위해 |
| µs 단위 STmin 처리 | 1 ms 해상도의 시스템 시계를 사용하며, µs 단위 STmin을 1 ms로 올림하고 0이 아닌 STmin에 1틱 추가 대기 | 시간 양자화 오차로 인한 STmin 위반 가능성을 줄이기 위해 (추가 전송 지연 발생) |
| 설정 및 구현에 따른 수신 버퍼 관리 | 256바이트 고정 수신 버퍼 사용, 수신 가능 용량 초과 시 FC(Overflow) 전송 | 동적 메모리 할당을 사용하지 않고 메모리 사용량을 제한하기 위해 |
| CAN FD 및 확장 주소 지정 지원 | Classical CAN 및 Normal Addressing만 지원 | 대상 하드웨어(bxCAN)의 제약과 프로젝트 구현 범위에 맞추기 위해 |

기본 패딩 값(`0xCC`), FC 대기 시간 1초, SF 길이 검사 등의 일부 동작은 Linux 커널 소스를 참조하여 구현하였다.

## 양산 구조와 다른 점

AUTOSAR Classic Platform을 적용한 양산 ECU에서는 ISO-TP에 해당하는 전송 계층 기능을 CanTp 모듈이 담당하며, STmin, Block Size, 타임아웃 등의 파라미터를 설정을 통해 관리한다.

CAN 프레임의 송신 순서는 CAN 드라이버 및 하드웨어 송신 객체의 구성에도 영향을 받는다. 이번 프로젝트에서 발생한 송신 메일박스 우선순위 문제 역시 이러한 설정 및 통합 검증 단계에서 고려해야 할 사항으로 판단한다. 다만, 실제 AUTOSAR 스택에서 동일한 문제와 처리 방식을 확인한 것은 아니다.

또한 이 프로젝트는 µs 단위 STmin을 1 ms 단위로 올림하여 처리하므로, 고해상도 하드웨어 타이머를 활용하는 구현에 비해 전송 지연이 증가할 수 있다.

## 참고한 코드와 검증

ISO-TP의 프레임 유형 판별, SF 길이 검사, FC 처리 규칙은 Linux 커널의 `net/can/isotp.c`를 참조하여 구현하고 비교하였다. 커널 구현과 다르게 설계한 부분은 앞선 비교표에 정리하였다.

CAN 초기화 코드는 STM32CubeMX에서 생성한 `MX_CAN1_Init()`을 사용하며, CAN 주변장치 설정은 `.ioc` 파일을 통해 관리한다.

검증은 다음 세 단계로 수행하였다.

- Mac 환경에서 ISO-TP 모듈을 분리하여 수신, 송신, STmin, 타임아웃 및 시간 오버플로에 대한 단위시험 수행 (82개 검증 항목)
- 의도적으로 결함을 주입하고 시험의 실패 여부를 확인하는 변이 시험 수행 (시간 오버플로 경계 검증 누락 발견)
- 실제 CAN 버스에서 Linux 커널 ISO-TP와 통신하며 STmin 준수 여부 및 응답 수신 결과 측정 (TXFP 설정 문제 발견)

ISO 15765-2 표준 원문은 확인하지 못하였으며, 공개된 요약 자료와 Linux 커널 소스를 기준으로 구현하였다. 따라서 N_Bs, N_Cr 등의 타이밍 설정값에 대한 표준 원문 대조 및 표준 적합성 검증은 수행하지 않았다.

## 남은 질문

- µs 해상도의 타이머를 사용하여 STmin을 처리할 경우, 500 µs 요청에 대한 실제 CF 전송 간격을 얼마나 단축할 수 있는가?
- 현재 구현에서 지원하는 최대 응답 길이(256바이트, CF 36개)에서도 정상적인 CF 전송 순서와 커널 ISO-TP 수신 결과를 유지할 수 있는가?
- TXFP=1에서는 ECU 내부의 송신 메일박스 우선순위가 요청 순서에 따라 결정된다. 향후 진단 응답과 다른 CAN ID를 사용하는 제어 프레임을 함께 송신할 경우, 높은 우선순위의 제어 프레임이 먼저 요청된 진단 CF로 인해 지연되는가?

## 실습 저장소

- [stm32-uds-diagnostics](https://github.com/hyun-devlog/stm32-uds-diagnostics)
  - ISO-TP: `firmware/Core/Src/app/isotp.c`, `firmware/Core/Inc/app/isotp.h`
  - 단위시험: `tests/test_isotp.c`
  - CAN 설정: `firmware/firmware.ioc`, `firmware/Core/Src/can.c`
  - 분석: `analysis/plot_stmin.py`
  - 원본 로그: `docs/logs/day6_stmin_*.txt`
  - 실험 기록: `docs/day-2.md`, `docs/day-6.md`
  - 코드 출처: `docs/code-origin.md`

## 참고자료

- [Linux 커널 ISO-TP 소스 (net/can/isotp.c)](https://github.com/torvalds/linux/blob/master/net/can/isotp.c)
- [Linux 커널 문서: ISO 15765-2](https://docs.kernel.org/networking/iso15765-2.html)
- [can-utils isotprecv 소스](https://sources.debian.org/src/can-utils/2023.03-1/isotprecv.c)
- [ISO 15765-2 요약 (Wikipedia)](https://en.wikipedia.org/wiki/ISO_15765-2)
- [RM0090 참조 매뉴얼 (bxCAN 송신 우선순위, RCC 클록)](https://www.st.com/resource/en/reference_manual/rm0090-stm32f405415-stm32f407417-stm32f427437-and-stm32f429439-advanced-armbased-32bit-mcus-stmicroelectronics.pdf)
- [ST HAL CAN 드라이버 소스](https://github.com/STMicroelectronics/stm32f4xx_hal_driver/blob/master/Src/stm32f4xx_hal_can.c)
- [STM32CubeMX](https://www.st.com/en/development-tools/stm32cubemx.html)

## 용어 정리

| 용어 | 뜻 |
|---|---|
| ISO-TP (ISO 15765-2) | 단일 CAN 프레임의 데이터 용량을 초과하는 메시지의 분할 전송, 흐름 제어 및 재조립을 정의하는 전송 계층 프로토콜 |
| SF / FF / CF / FC | Single Frame(단일 프레임) / First Frame(첫 프레임) / Consecutive Frame(연속 프레임) / Flow Control(흐름 제어 프레임) |
| SN | Sequence Number. CF의 순번(0~15)으로, 수신 측에서 CF의 순서를 검증하고 메시지를 재조립하는 데 사용 |
| STmin | Separation Time Minimum. 수신 측이 FC를 통해 지정하는 CF 간 최소 전송 간격. `0x00~0x7F`는 ms 단위, `0xF1~0xF9`는 100~900 µs |
| 송신 메일박스 | CAN 컨트롤러에서 송신할 프레임을 저장하고 관리하는 하드웨어 공간. bxCAN은 3개의 송신 메일박스를 제공 |
| TXFP | bxCAN의 송신 메일박스 우선순위 설정(CubeMX의 Transmit Fifo Priority). 0이면 CAN ID 기준(동일 ID에서는 메일박스 번호 기준), 1이면 송신 요청 순서 기준 |
| Time Quantum (tq) | CAN 비트 타이밍을 구성하는 기본 시간 단위. bxCAN에서는 CAN 주변장치 클록 주기를 Prescaler 배수만큼 확장한 값 |
| 변이 시험 | 코드에 의도적으로 결함을 주입하고 시험의 실패 여부를 확인하여 기존 시험의 결함 검출 능력을 평가하는 검증 방법 |