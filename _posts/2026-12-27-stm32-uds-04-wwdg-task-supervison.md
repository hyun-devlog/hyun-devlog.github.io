---
title: "[진단 프로젝트] 4. 워치독으로 멈춘 태스크 잡아내기: FreeRTOS 생존 감시, WWDG, 리셋 원인 DTC"
date: 2026-12-27 19:40:00 +0900
categories: [차량 SW, 프로젝트]
description: "FreeRTOS 기반 ECU에서 특정 태스크의 실행 중단을 감독 태스크와 Window Watchdog으로 검출하고, 리셋 원인을 DTC로 기록한 과정과 모터 구동 중 리셋 시험에서 확인한 한계를 정리"
tags: [차량 SW, STM32, FreeRTOS, WWDG, Safety Mechanism, UDS, DTC, STM32CubeMX]
series: "STM32 UDS 진단 프로젝트"
---

## 궁금했던 것

[3편](/posts/stm32-uds-03-dtc-debounce-test-automation/)까지는 하나의 메인 루프에서 모든 작업을 순차적으로 처리하였다. 블로킹 방식의 UART 출력으로 인해 진단 응답이 최대 11 ms까지 지연되는 것을 확인하였고, 이를 계기로 FreeRTOS 기반 구조로 전환하였다.

태스크를 분리하면 하나의 작업이 다른 작업의 실행을 막지 않는다. 반면, **하나의 태스크가 멈추더라도 다른 태스크는 계속 실행되므로 실행 중단이 외부로 드러나지 않을 수 있다.** 예를 들어 진단 태스크가 무한 루프에 빠지면 상태 표시 LED는 계속 점멸하지만 진단 요청에는 응답하지 않는다.

이번 실험에서는 다음 세 가지를 확인하고자 하였다.

1. 특정 태스크의 실행 중단을 얼마나 빠르게 검출하고 ECU를 리셋할 수 있는가?
2. 재부팅 이후 진단기로 리셋 원인을 확인할 수 있는가?
3. 리셋이 발생하면 액추에이터가 안전한 상태로 정지하는가?

## 실험 환경

| 구분 | 구성 |
|---|---|
| ECU | STM32F407VET6, FreeRTOS 10.3.1 (CMSIS-RTOS v2), 태스크 4개 + 감독 태스크 구조 |
| 감시 장치 | 내부 Window Watchdog(WWDG), 1틱 780 µs, 갱신 허용 구간 12.5~49.9 ms |
| 고장 주입 | UART 명령 `H`(diagTask 무한 루프), `J`(diagTask 영구 대기), `S`(faultTask 스택 넘침) |
| 기록 | 감지 시점 정보를 백업 SRAM에 저장하고 재부팅 후 UART로 출력, 리셋 원인은 DTC로 기록 |
| 진단기 | Raspberry Pi + USB-CAN 어댑터, `22`·`19`·`14` 서비스로 DTC와 DID 조회 |
| 액추에이터 (Day 9) | 엔코더 기어드 DC 모터(감속비 20:1, 정격 7.4 V), 모터 드라이버 SA8870C, 배터리 실측 8.46 V |

![실험 구성](/assets/img/posts/stm32-uds/day9_experience.png)

차체를 상자 위에 올려 뒷바퀴를 띄우고, 바퀴 하나를 파워 윈도우 액추에이터로 사용하였다. 바퀴 2바퀴를 창문 이동 범위 0~100%로 정의하였다. 오른쪽에는 진단기 역할의 Raspberry Pi와 CAN 배선을 구성하였다.

![배터리 전압 측정](/assets/img/posts/stm32-uds/day9_multi_meter.png)

보드 전원 단자대의 전압을 측정하였다. 빨간 프로브는 `VΩmA`, 검은 프로브는 `COM`에 연결하고 다이얼은 DCV 20으로 설정하였다. 실험 전후 전압은 모두 8.46 V였다. 처음에는 빨간 프로브를 전류 측정용 `10ADC` 단자에 연결했다가 바로잡았다. 해당 상태로 배터리 양 끝을 측정하면 단락이 발생할 수 있다.

### 감독 구조

| 태스크 | 우선순위 | 주기 | 생존 신호 |
|---|---|---|---|
| superTask (감독) | High | 20 ms | 다른 태스크의 생존 카운터를 확인하고, 모두 증가했을 때만 WWDG 갱신 |
| diagTask | AboveNormal | 알림 또는 1 ms | 깨어날 때마다 카운터 증가 |
| faultTask | Normal | 10 ms | 고장 판정 주기마다 카운터 증가 |
| logTask | Low | 10 ms | UART 송신 중 정지를 고려하여 보고 허용 간격 100 ms |
| motorTask (Day 9) | AboveNormal1 | 5 ms | 위치 제어 주기마다 카운터 증가 |

감독 태스크가 누락을 발견하면 누락된 태스크, 정지 시각, 감지 시각, 마지막 갱신 시각을 백업 SRAM에 기록하고 WWDG 갱신을 중단한다. WWDG 조기 경고 인터럽트(EWI)에서는 리셋 직전 시각을 추가로 기록한다.

### ECU 설정 (STM32CubeMX)

이번 실험과 직접 관련된 설정을 순서대로 정리하였다.

**1. HAL 타임베이스 변경.** FreeRTOS가 SysTick을 사용하므로 HAL의 시간 기준(`HAL_GetTick()`)을 TIM6으로 변경하였다. 디버그 인터페이스는 Serial Wire(SWD)로 설정하였다.

![SYS 타임베이스](/assets/img/posts/stm32-uds/cubemx_sys_timebase_source.png)

**2. FreeRTOS 커널 설정.** 선점형 스케줄링, 틱 주파수 1 kHz(1 ms), 뮤텍스를 사용하도록 설정하였다. 힙은 heap_4 방식의 15,360바이트이다.

![Config parameters 1](/assets/img/posts/stm32-uds/cubemx_freertos_config_parameters_1.png)

스택 넘침 검사는 Option2(스택 끝의 패턴 검사)로 설정하였다. FreeRTOS API를 호출할 수 있는 인터럽트의 최고 우선순위(`LIBRARY_MAX_SYSCALL_INTERRUPT_PRIORITY`)는 5이다.

![Config parameters 2](/assets/img/posts/stm32-uds/cubemx_freertos_config_parameters_2.png)

**3. 사용할 커널 함수.** 주기 실행을 위한 `vTaskDelayUntil`과 스택 여유량 측정을 위한 `uxTaskGetStackHighWaterMark`를 활성화하였다.

![Include parameters](/assets/img/posts/stm32-uds/cubemx_freertos_include_parameters.png)

**4. newlib 재진입.** `USE_NEWLIB_REENTRANT`를 활성화하였다. 태스크마다 newlib 상태를 별도로 유지하여 여러 태스크에서 `snprintf`를 사용해도 서로의 상태를 덮어쓰지 않도록 하였다. 대신 태스크 제어 블록의 크기가 증가한다.

![Advanced settings](/assets/img/posts/stm32-uds/cubemx_freertos_advanced_settings.png)

**5. 태스크 추가.** 진단, 고장 판정, 로그 태스크를 `As weak` 옵션으로 추가하였다. CubeMX가 생성한 기본 함수는 별도 파일(`tasks.c`)에서 재정의하는 방식이다. 이때 남아 있는 기본 태스크(defaultTask)는 삭제할 수 없어 다음 단계에서 감독 태스크로 변경하였다.

![Tasks and Queues (추가 직후)](/assets/img/posts/stm32-uds/cubemx_freertos_tasks_and_queues.png)

**6. 감독 태스크와 큐.** defaultTask를 superTask(osPriorityHigh)로 변경하였다. UART 출력은 logTask에서만 수행하도록 logQueue(8 × `log_evt_t`)와 cmdQueue(4 × `uint8_t`)를 추가하였다. 이 화면의 superTask 스택 크기 512 words는 잘못 설정한 값이다("틀린 판단 2" 참고).

![Tasks and Queues (superTask, 큐)](/assets/img/posts/stm32-uds/cubemx_freertos_tasks_and_queues3.png)

**7. 감독 태스크 스택 크기 수정.** 실측한 스택 여유량을 근거로 스택 크기를 256 words로 줄였다.

![superTask 스택 크기 수정](/assets/img/posts/stm32-uds/cubemx_freertos_tasks_and_queues_supertask_stack_size_update.png)

**8. 뮤텍스.** DTC 표와 DID 값을 여러 태스크가 읽고 쓰므로 dtcMutex로 보호하였다.

![Mutexes](/assets/img/posts/stm32-uds/cubemx_freertos_mutexes.png)

**9. 인터럽트 우선순위.** 선점 우선순위 4비트에서 CAN 수신 RX1 = 5, RX0 = 6, 오류(SCE) = 7로 설정하였다. 해당 인터럽트들은 FreeRTOS API를 호출하므로 2번에서 설정한 한계값 5보다 높은(숫자가 작은) 우선순위를 사용하면 안 된다. HAL 타임베이스 TIM6은 가장 낮은 우선순위인 15로 설정하였다.

![NVIC](/assets/img/posts/stm32-uds/cubemx_nvic.png)

**10. WWDG 파라미터.** 분주 8, 윈도 값 111(0x6F), 카운터 초기값 127(0x7F)로 설정하고 조기 경고 인터럽트를 활성화하였다. 화면의 값은 10진수로 표시된다. APB1 42 MHz ÷ 4096 ÷ 8을 기준으로 1틱은 약 780 µs이며, 이전 갱신 후 12.5 ms(16틱)부터 49.9 ms(64틱)까지만 갱신할 수 있다.

![WWDG Parameter Settings](/assets/img/posts/stm32-uds/cubemx_wwdg_parameter_settings.png)

**11. WWDG 인터럽트 우선순위.** EWI에서는 리셋 직전 시각만 기록하고 FreeRTOS API는 호출하지 않는다. 따라서 "Uses FreeRTOS functions"를 해제하고 FreeRTOS 한계값보다 높은 우선순위 4를 부여하였다.

![WWDG NVIC](/assets/img/posts/stm32-uds/cubemx_nvic_wwdg.png)

**12. WWDG 자동 초기화 비활성화.** `MX_WWDG_Init()`에 Do Not Generate Function Call을 적용하고 감독 태스크에서 WWDG를 시작하도록 변경하였다. 스케줄러가 시작되기 전 부팅 시간(자가 점검 약 13.5 ms 포함)에 갱신이 이루어지지 않아 리셋되는 것을 방지하기 위함이다.

![Project Manager Advanced Settings](/assets/img/posts/stm32-uds/cubemx_project_manager_advanced_settings.png)

**13. 모터 PWM (Day 9).** 보드 회로도를 기준으로 M1 포트의 핀을 확인하였다. 모터 드라이버 입력은 PE13/PE14이며 각각 TIM1 CH3/CH4에 연결된다. 분주 0, ARR 8399로 설정하여 168 MHz ÷ 8400 = 20 kHz PWM을 구성하였다.

![TIM1 설정 1](/assets/img/posts/stm32-uds/cubemx_tim1_1.png)

두 채널 모두 PWM mode 1, 시작 듀티 0, 비교값 preload를 사용하고 출력이 꺼졌을 때 low가 되도록 설정하였다.

![TIM1 설정 2](/assets/img/posts/stm32-uds/cubemx_tim1_2.png)

**14. 엔코더 (Day 9).** 엔코더 A·B상은 PA0/PA1이며 TIM5(32비트)에 연결된다. Encoder Mode TI1 and TI2로 두 신호의 모든 에지를 계수하고 입력 필터 5를 적용하였다.

![TIM5 설정 1](/assets/img/posts/stm32-uds/cubemx_tim5_1.png)

홀 센서의 출력 형태를 확인하지 못해 내부 풀업을 활성화하였다.

![TIM5 설정 2](/assets/img/posts/stm32-uds/cubemx_tim5_2.png)

**15. 모터 제어 태스크 (Day 9).** 5 ms 주기의 위치 제어 태스크를 추가하였다. 처음에는 Code Generation Option을 `Default`로 설정하여 함수가 중복 정의되는 링크 오류가 발생하였다. 기존 태스크와 동일하게 `As weak`로 변경하여 해결하였으며, motorTask도 감독 대상에 포함하였다.

![motorTask](/assets/img/posts/stm32-uds/cubemx_freertos_motertask.png)

## 가설

> 특정 태스크의 실행이 중단되면 감독 태스크가 이를 검출하여 WWDG 갱신을 중단하고, ECU는 약 70 ms 이내에 리셋된다. 재부팅 후 진단기는 리셋 원인을 DTC로 조회할 수 있으며, 리셋 이후 액추에이터는 즉시 정지한다.

## 측정으로 확인한 것

### 1. 태스크 정지부터 리셋까지의 시간

![WWDG 타임라인](/assets/img/posts/stm32-uds/day8_wdg_timeline.png)

| 항목 | 결과 |
|---|---|
| 리셋 발생 | 11/11 (`H` 4회, `J` 4회, 스택 넘침 3회) |
| 태스크 정지 → 감지 | 29 ms 또는 39 ms |
| 태스크 정지 → 리셋 | 57.8~68.8 ms (이론 최대 약 70 ms) |
| 정상 동작 중 잘못된 리셋 | 0회 (갱신 간격 매회 20 ms) |

감지 시간이 29 ms와 39 ms로 구분된 것은 감독 주기가 20 ms이기 때문이다. 태스크가 정지한 시점과 감독 주기의 위상에 따라 한 주기 차이가 발생한다. 감지 이후에는 마지막 갱신으로부터 약 49 ms 뒤에 조기 경고가 발생하고, 약 0.8 ms(1틱) 뒤에 리셋되었다.

`H`(무한 루프)는 diagTask와 우선순위가 같거나 낮은 faultTask까지 실행되지 못하게 하여 두 태스크의 누락이 함께 기록되었다(`miss=3`). 반면 `J`(영구 대기)는 diagTask만 정지시켰다(`miss=1`).

### 2. 리셋 원인 DTC

부팅 시 `RCC_CSR`의 WWDG 리셋 플래그를 읽어 DTC **U3000-47**을 확정 상태로 기록하였다. 리셋 플래그를 초기화하기 전에 읽어야 하므로 부팅 초기에 값을 저장하고, 진단 모듈 초기화 이후 DTC로 기록하였다.

| 조건 | 상태 바이트 (`19 02`) | 횟수 |
|---|---|---:|
| WWDG 리셋 이후 | `0x2F` | 3/3 |
| 정상 부팅 이후 | `0x00` | 3/3 |
| DTC 삭제(`14`) 이후 | `0x50` | 2/2 |

FTB 47의 의미는 공개된 2차 자료를 근거로 선택하였으며, SAE J2012 원문은 확인하지 못하였다.

### 3. 스택 넘침 검출

UART 명령 `S`로 faultTask의 스택 넘침을 유도하였다. FreeRTOS의 스택 넘침 훅에서 원인과 태스크 이름을 백업 SRAM에 기록한 뒤 인터럽트를 비활성화하고 대기하도록 구성하였다. 이후 감독 태스크가 faultTask의 생존 신호 누락을 검출하여 WWDG 리셋이 발생하였다.

| 항목 | 결과 |
|---|---|
| 검출 | 3/3 (`evt stkovf task=faultTask`) |
| 리셋 원인 | 3/3 WWDG, 재부팅 후 `fault rec cause=STKOVF` 출력 |
| 리셋 원인 DTC | `0x2F` |

### 4. RTOS 전환의 비용

동일한 난수 시드로 500회 요청을 수행하여 진단 응답 시간과 메모리 사용량을 비교하였다.

| 항목 | Day 7 메인 루프 | Day 8 FreeRTOS |
|---|---:|---:|
| 응답 중앙값 | 0.496 ms | 0.509 ms |
| 응답 최댓값 | 11.02 ms | 0.565 ms |
| 1.5 ms 초과 | 6/500 | 0/500 |
| Flash / RAM | 24,548 / 6,544 B | 45,060 / 26,540 B |

최악 응답 시간은 감소했지만 중앙값은 13 µs 증가하였다. RAM 증가분의 약 77 %는 FreeRTOS 힙(15,360 B)이 차지한다.

### 5. 모터 구동 중 리셋 (Day 9)

먼저 모터 위치 제어를 구성하였다. PWM의 꺼진 구간에 드라이버 입력을 모두 low로 두는 방식(fast decay)에서는 30 %·50 % 듀티로 모터가 출발하지 않았다. 꺼진 구간에 브레이크를 거는 방식(slow decay)으로 변경하자 출발 문턱이 55 % 이상에서 10 %로 낮아졌다.

![스텝 응답](/assets/img/posts/stm32-uds/day9_step.png)

P 제어만 적용했음에도 0 → 50 % 스텝에서 오버슈트가 발생하였다(Kp 4: 12.0 %, Kp 2: 9.4 %, Kp 1: 1.6~2.0 %). Kp 1에서 오버슈트가 가장 작았으며, 정착 시간도 275~280 ms로 가장 짧았다.

![목표 추종 (보정 전)](/assets/img/posts/stm32-uds/day9_track.png)

0/25/50/75/100 % 목표 추종 실험에서는 전체 스텝에서 끝 위치를 최대 13‰ 초과하였으며, 한 차례는 데드존으로 인해 1013‰에서 목표 위치로 복귀하지 못하였다.

![목표 추종 (보정 후)](/assets/img/posts/stm32-uds/day9_track2.png)

정지 밴드와 데드존 보상을 적용한 뒤 8/8 모두 ±1 % 이내로 정착하였다(오차 0~4‰). 그러나 끝 위치 초과량은 18‰로 오히려 증가하였다. 출력 크기 제한만으로는 관성에 의한 초과 이동을 해결할 수 없었다.

이 상태에서 모터를 50 % 듀티로 구동하면서 `H` 명령으로 WWDG 리셋을 3회 유도하였다.

| 회차 | 리셋 원인 | 재부팅 후 측정된 관성 회전 | 재부팅 후 재구동 |
|---|---|---:|---|
| 1 | WWDG | 1,116카운트 이상 | 없음 |
| 2 | WWDG | 1,149카운트 이상 | 없음 |
| 3 | WWDG | 1,162카운트 이상 | 없음 |

재부팅 이후 유효한 명령 없이 모터가 다시 구동되는 현상은 발생하지 않았다. 그러나 리셋 중 바퀴가 **약 1바퀴(창문 이동 범위의 약 50 %)를 관성으로 추가 회전**하였다. 엔코더 카운터는 부팅 후 모터 모듈이 초기화된 시점부터 다시 계수하므로, 측정값은 실제 관성 회전량의 하한이다.

## 잘못된 판단과 수정 과정

### 1. "WWDG 리셋 이후 상태 바이트는 `0x6F`, 정상 부팅 이후는 `0x50`일 것이다"

리셋 직후에는 이번 운전 사이클에서 시험이 아직 완료되지 않았으므로 시험 미완료 비트(`0x10`, `0x40`)가 남아 있을 것으로 예상하였다.

실제 값은 각각 `0x2F`와 `0x00`이었다. 리셋 원인은 부팅 시점에 판정하여 실패 또는 통과로 확정 기록한다. 판정이 기록되면 시험 완료 상태가 되어 두 미완료 비트가 지워진다. 반면 DTC 삭제 직후에는 다음 부팅 전까지 판정이 없으므로 `0x50`이 유지되었다.

상태 바이트의 각 비트가 변경되는 시점은 판정 시점과 함께 고려해야 한다는 점을 확인하였다.

### 2. "감독 태스크의 스택은 512 words면 충분하다"

처음에는 다른 태스크와 동일하게 512 words로 설정하였다. 스택 여유량 측정 결과 512 words 중 480 words가 사용되지 않고 남아 있었다. 256 words로 줄인 뒤에도 회귀 시험과 WWDG 시험이 모두 통과하였다.

태스크의 TCB와 스택은 FreeRTOS 힙에서 할당되므로, 과도한 스택 크기는 힙 여유량을 직접 감소시킨다. 스택 크기는 추정보다 실측값을 근거로 설정해야 한다.

### 3. "스택 넘침 시험 코드가 스택을 넘치게 할 것이다"

첫 시험에서는 3회 모두 리셋이 발생하지 않았다. faultTask의 최소 스택 여유량은 195 words에서 8 words로 감소했지만 실제 스택 끝을 넘지는 않았다.

넘침을 유도할 지역 배열의 크기를 기존 최소 여유량을 기준으로 계산한 것이 원인이었다. 시험 코드가 실행되는 시점의 스택 위치는 최소 여유량 측정 시점과 다르므로 추가 여유가 남아 있었다. 현재 스택 위치와 스택 시작 주소(`pxStackBase`)의 차이를 기준으로 크기를 다시 계산하자 3회 모두 넘침이 검출되었다.

또한 실험 전에는 넘침이 검출되지 않고 재부팅도 발생하지 않을 것으로 예상하였다. 그러나 훅이 인터럽트를 비활성화하고 대기하면서 감독 태스크의 생존 신호 누락이 발생했고, 이후 WWDG 리셋으로 이어졌다.

### 4. "리셋이 걸리면 모터는 바로 멈춘다"

리셋이 발생하면 소프트웨어가 출력을 제어할 수 없으므로 모터도 즉시 정지할 것으로 예상하였다.

그러나 리셋 중에는 MCU 핀이 입력(고임피던스) 상태로 전환되고, 모터 드라이버 입력의 내부 풀다운에 의해 두 입력이 모두 low가 된다. 이 조합은 브레이크가 아닌 관성 회전(coast) 상태이다. CPU가 코드를 실행하지 않는 구간이므로 소프트웨어만으로는 이 동작을 변경할 수 없다.

워치독은 멈춘 소프트웨어를 재시작하는 장치이며, 액추에이터를 안전한 상태로 정지시키는 기능은 별도로 설계해야 한다.

## 정리

| 확인한 것 | 결과 | 근거 |
|---|---|---|
| 태스크 정지 → 리셋 | 57.8~68.8 ms, 11/11 | 백업 SRAM 기록, 재부팅 후 출력 |
| 정상 동작 중 오검출 | 0회 | 갱신 간격 매회 20 ms |
| 리셋 원인 조회 | U3000-47 `0x2F` 3/3, 정상 부팅 `0x00` 3/3 | `19 02` 응답 |
| 스택 넘침 | 검출 3/3, WWDG 리셋 후 원인 출력 | 스택 넘침 훅 기록 |
| RTOS 전환 비용 | 최댓값 11.02 → 0.565 ms, 중앙값 +13 µs, RAM +19,996 B | 500회 응답 시간, 빌드 크기 |
| 리셋 시 액추에이터 | 재구동 0/3, 리셋 중 약 1바퀴 관성 회전 | 재부팅 후 엔코더 카운트 |

초기 가설은 부분적으로 충족되었다. 태스크 실행 중단 검출, ECU 리셋 및 리셋 원인 조회는 정상적으로 동작하였다. 그러나 리셋 이후 액추에이터가 즉시 정지한다는 가정은 성립하지 않았다.

## 일반적인 WWDG 사용 방식과 다른 점

| 일반적인 사용 | 이 프로젝트 | 이유 |
|---|---|---|
| 메인 루프나 타이머 인터럽트에서 주기적으로 갱신 | 감독 태스크가 모든 태스크의 생존 신호를 확인한 뒤 갱신 | 개별 태스크의 실행 중단도 검출하기 위해 |
| `MX_WWDG_Init()`을 `main()`에서 자동 호출 | 자동 호출을 비활성화하고 감독 태스크에서 시작 | 스케줄러 시작 전 부팅 시간에 리셋되는 것을 방지하기 위해 |
| 리셋 원인을 기록하지 않거나 `.noinit` 영역에 저장 | 백업 SRAM에 감지 시점 기록, 리셋 원인은 DTC로 기록 | CubeMX의 링커 스크립트 재생성에도 기록을 유지하고 진단기로 조회하기 위해 |
| 디버거 정지 중에도 WWDG 동작 | 디버거 정지 중 WWDG 정지 | 중단점에서 리셋되는 것을 방지하기 위해 |

## 양산 구조와 다른 점

AUTOSAR Classic Platform을 적용한 양산 ECU에서는 Watchdog Manager(WdgM)가 이 역할을 담당한다. WdgM은 감시 대상별 체크포인트를 설정하고, 체크포인트가 정해진 빈도로 도달하는지 확인하는 **생존 감시**, 두 체크포인트 사이의 시간을 확인하는 **기한 감시**, 체크포인트가 정해진 순서로 도달하는지 확인하는 **논리 감시**를 수행한다. 이 프로젝트는 생존 감시만 구현하였으므로 태스크가 실행되더라도 잘못된 순서로 동작하는 고장은 검출하지 못한다.

또한 양산 시스템에서는 MCU 외부의 독립 클록을 사용하는 워치독(전원 관리 칩 등)을 함께 사용하는 경우가 많다. 내부 WWDG는 MCU와 동일한 클록과 전원을 사용하므로 클록 자체가 멈추는 고장에서는 함께 동작을 멈출 수 있다.

마지막으로 양산 시스템에서는 리셋 전후의 액추에이터 출력 상태를 별도로 설계한다. 이번 모터 시험에서 확인한 것처럼 이 프로젝트에는 아직 해당 설계가 적용되지 않았다. 다만 실제 양산 ECU에서 리셋 중 액추에이터를 처리하는 방식까지 확인한 것은 아니다.

## 참고한 코드와 검증

WWDG 초기화와 갱신, 조기 경고 콜백은 ST HAL WWDG 드라이버(`HAL_WWDG_Init`, `HAL_WWDG_Refresh`, `HAL_WWDG_EarlyWakeupCallback`)를 사용하였다. 틱 계산식과 갱신 허용 구간은 RM0090의 WWDG 장을 기준으로 계산하였다. 모터 PWM 시작 시 고급 타이머(TIM1)의 출력 활성화(MOE)가 `HAL_TIM_PWM_Start()`에서 처리되는 것을 소스 코드로 확인하였다. 모터 드라이버의 입력 조합과 내부 풀다운은 SA8870C 데이터시트를 기준으로 하였다.

검증은 다음과 같이 수행하였다.

- Mac 환경 단위시험: DTC 상태 처리(50개), 모터 듀티 변환(12개), 위치 제어(27개)
- 보드 시험: WWDG 리셋 11회, 리셋 원인 DTC 8회, 스택 넘침 3회, 모터 구동 중 리셋 3회
- 회귀 시험: 기존 진단 시나리오 21개를 RTOS 전환 이후 각 단계에서 실행(21/21 PASS)
- 제어 주기 측정: motorTask 주기 4,986~5,013 µs

## 남은 질문

- 무작위 시점에 태스크를 정지시키면 감지 시간이 이론 범위(약 20~40 ms) 전체에 걸쳐 분포하는가?
- 감독 태스크 자신이 멈추거나 logTask만 단독으로 멈추는 경우에도 동일한 시간 내에 리셋되는가?
- WWDG 조기 경고 인터럽트에서 모터 드라이버에 브레이크를 적용하면 리셋 중 관성 회전을 얼마나 줄일 수 있는가? 조기 경고가 실행되지 못하는 고장에는 어떤 하드웨어 대책이 필요한가?
- 체크포인트 순서를 확인하는 논리 감시를 추가하면 어떤 고장을 추가로 검출할 수 있는가?

## 실습 저장소

- [stm32-uds-diagnostics](https://github.com/hyun-devlog/stm32-uds-diagnostics)
  - 태스크와 감독: `firmware/Core/Src/app/tasks.c`
  - WWDG 기록: `firmware/Core/Src/app/wdg.c`, `firmware/Core/Inc/app/wdg.h`
  - 리셋 원인 DTC: `firmware/Core/Src/app/dtc.c`, `firmware/Core/Src/main.c`
  - 모터와 위치 제어: `firmware/Core/Src/app/motor.c`, `pid.c`, `win.c`
  - CubeMX 설정: `firmware/firmware.ioc`
  - 단위시험: `tests/test_dtc.c`, `tests/test_motor.c`, `tests/test_win.c`
  - 분석: `analysis/wdg_timeline.py`, `analysis/step_response.py`
  - 원본 로그: `docs/logs/day8_wdg_board.txt`, `docs/logs/day8_rstdtc_*.txt`, `docs/logs/day9_wdg_motor.txt`
  - 실험 기록: `docs/day-8.md`, `docs/day-9.md`
  - 코드 출처: `docs/code-origin.md`

## 참고 자료

- [RM0090 참조 매뉴얼 (WWDG, TIM)](https://www.st.com/resource/en/reference_manual/rm0090-stm32f405415-stm32f407417-stm32f427437-and-stm32f429439-advanced-armbased-32bit-mcus-stmicroelectronics.pdf)
- [ST HAL WWDG 드라이버 소스](https://github.com/STMicroelectronics/stm32f4xx_hal_driver/blob/master/Src/stm32f4xx_hal_wwdg.c)
- [FreeRTOS vTaskDelayUntil](https://www.freertos.org/Documentation/02-Kernel/04-API-references/02-Task-control/01-vTaskDelayUntil)
- [AUTOSAR CP Specification of Watchdog Manager (R23-11)](https://www.autosar.org/fileadmin/standards/R23-11/CP/AUTOSAR_CP_SWS_WatchdogManager.pdf)
- [AUTOSAR Requirements on Health Monitoring](https://www.autosar.org/fileadmin/standards/R19-11/FO/AUTOSAR_RS_HealthMonitoring.pdf)
- [SA8870C 데이터시트](https://www.unikeyic.com/media/datasheet/03/93/3cf0/03933cf04f3ebd1d087ff6d1f77c689e.pdf)
- [STM32CubeMX](https://www.st.com/en/development-tools/stm32cubemx.html)

## 용어 정리

| 용어 | 뜻 |
|---|---|
| WWDG (Window Watchdog) | 정해진 시간 구간(윈도) 내에서만 갱신을 허용하는 워치독. 너무 늦거나 너무 이르게 갱신해도 리셋 발생 |
| IWDG (Independent Watchdog) | 독립 저속 클록으로 동작하며 시간 초과 여부를 검사하는 워치독 |
| 생존 감시 (Alive Supervision) | 감시 대상이 정해진 주기로 생존 신호를 보내는지 확인하는 방식 |
| 기한 감시 / 논리 감시 | 두 체크포인트 사이의 실행 시간을 확인하는 방식 / 체크포인트의 실행 순서를 확인하는 방식 |
| EWI (Early Wakeup Interrupt) | WWDG 리셋 직전 카운터가 0x40에 도달했을 때 발생하는 조기 경고 인터럽트 |
| 백업 SRAM | 일반 리셋 이후에도 내용이 유지되는 별도의 RAM 영역 |
| DTC 상태 바이트 | DTC의 현재 실패, 확정, 시험 미완료 등의 상태를 비트로 나타내는 1바이트 값 (ISO 14229-1) |
| FTB (Failure Type Byte) | DTC 코드의 마지막 바이트로, 고장 유형을 구분하는 값 |
| 스택 하이 워터 마크 | 태스크 실행 중 사용 가능한 스택이 가장 적었던 시점의 여유량 |
| fast decay / slow decay | PWM의 꺼진 구간에 모터 드라이버 두 입력을 모두 low(관성 회전) / 모두 high(브레이크)로 설정하는 구동 방식 |
| 관성 회전 (coast) | 모터 드라이버의 브레이크가 적용되지 않아 모터가 관성으로 계속 회전하는 상태 |