---
title: "[진단 프로젝트] 5. 난수가 고장 나면 자물쇠는 어떻게 되어야 하는가: RNG와 SecurityAccess"
date: 2026-12-31 16:21:00 +0900
categories: [차량 SW, 프로젝트]
description: "STM32F407의 하드웨어 난수 발생기를 0x27 SecurityAccess의 Seed에 연결하고, 클럭 조건과 난수 생성 실패 시의 처리 방법을 매뉴얼과 실험으로 확인한 기록"
tags: [차량 SW, UDS, SecurityAccess, STM32, RNG, PLL]
series: "STM32 UDS 진단 프로젝트"
---

## 궁금했던 것

SecurityAccess(`0x27`)는 ECU가 생성한 Seed를 진단기에 전달하고, 진단기가 이에 대응하는 Key를 계산하여 권한을 획득하는 서비스이다. Seed를 예측할 수 있다면 보안 접근 절차의 의미가 사라질 수 있다.

기존 구현에는 난수원이 연결되어 있지 않았다. 따라서 하드웨어 난수 발생기를 연결하기에 앞서 동작 조건과 난수 생성 실패 시의 처리 방법을 확인하였다.

이번에 확인할 질문은 다음과 같다.

1. RNG에 필요한 클럭 조건은 무엇인가? 현재 PLLQ = 4는 해당 조건을 만족하는가?
2. RNG_SR의 오류 비트가 설정되면 어떻게 복구해야 하는가?
3. RNG를 활성화한 직후 생성된 첫 난수를 사용해도 되는가?

## 실험 환경

| 구분 | 구성 |
|---|---|
| ECU | STM32F407VET6, HSE 16 MHz, 독립 빌드한 부트로더 프로젝트 |
| 난수원 | 내부 RNG (PLLQ 7, 48 MHz) |
| 출력 | UART 115200 |

## 가설

| 질문 | 실험 전 예상 |
|---|---|
| RNG에 필요한 클럭 조건은 무엇인가? 현재 PLLQ = 4는 해당 조건을 만족하는가? | 특정 범위의 클럭 조건이 필요할 것으로 예상 |
| RNG_SR의 오류 비트가 설정되면 어떻게 복구해야 하는가? | 재부팅 필요 |
| RNG를 활성화한 직후 생성된 첫 난수를 사용해도 되는가? | 사용 불가능 |

## 매뉴얼에서 확인한 것

### 1. RNG에 필요한 클럭 조건은 무엇인가? 현재 PLLQ = 4는 만족하는가?

RNG는 48 MHz 이하(lower than or equal to 48 MHz)의 클럭이 필요하다.

관련 코드 위치:
- `firmware/Core/Src/main.c:330-333`
- `stm32f4xx_hal_conf.h:99`

근거:
- 문서: STM32F407 참조 매뉴얼(RM0090)
- 절 제목: 6.3.2 RCC PLL configuration register (RCC_PLLCFGR)
- 페이지: 164

### 2. RNG_SR의 오류 비트가 설정되면 어떻게 복구해야 하는가?

SECS/SEIS는 시드(엔트로피) 관련 오류를 나타낸다. 오류 발생 시 SEIS를 지우고 RNGEN을 비활성화한 뒤 다시 활성화해야 한다. 오류 발생 시점의 RNG_DR 값은 사용하지 않는다.

근거:
- 문서: STM32F407 참조 매뉴얼(RM0090)
- 절 제목: 24.3.2 Error management
- 페이지: 764

### 3. RNG를 활성화한 직후 생성된 첫 난수를 사용해도 되는가?

사용하면 안 된다. RNG를 활성화한 직후 생성된 첫 난수는 Seed로 사용하지 않고, 다음에 생성된 값과 비교하기 위한 용도로 보관한다.

근거:
- 문서: STM32F407 참조 매뉴얼(RM0090)
- 절 제목: 24.3.1 Operation
- 페이지: 764

## 측정으로 확인한 것

부트로더 프로젝트(`bootloader/`)에서 RNG가 생성한 값을 UART 115200으로 출력하여 확인하였다. `firmware/`는 수정하지 않았으며, 각 조건에서 1회씩 관찰하였다.

- **PLLQ 7 (48 MHz):** 총 16줄 출력. 모든 측정에서 `fail=0`이었으며, 생성된 값은 매번 달랐다. SR은 첫 번째 출력에서 `0x00`, 이후 `0x41`이었다.
- **PLLQ 4 (84 MHz, 사양 초과):** 총 15줄 출력. 모든 측정에서 `fail=0`이었으며, 생성된 값은 매번 달랐다. SR은 첫 번째 출력에서 `0x00`, 이후 `0x01`이었다.

두 조건에서 SR 값이 다르게 나타난 원인은 확인하지 못하였다.

이번 실험은 각 조건에서 1회씩 관찰한 결과이므로, PLLQ 4에서도 RNG가 안전하게 동작한다고 판단할 수 없다. 또한 사양을 초과한 클럭 조건에서 오류 없이 난수가 생성되었다는 사실만으로 난수의 품질이나 안정성이 보장되는 것은 아니다.

![PLLQ 7](/assets/img/posts/uds_boot/rng_pllq_7.png)

![PLLQ 4](/assets/img/posts/uds_boot/rng_pllq_4.png)

## 정리

PLLQ 7과 PLLQ 4 모두 `fail=0`으로 난수가 생성되었다. 그러나 PLLQ 4는 RNG 클럭 사양인 48 MHz 이하를 초과하므로, 정상적으로 동작했다는 사실만으로 안전성을 판단할 수 없다.

두 조건에서 SR 값이 다르게 나타난 원인은 아직 확인하지 못했다.

## 양산 구조와 다른 점

- 양산 ECU는 키를 HSM 등 별도의 보호 영역에 보관하며, 학습용 대칭 알고리즘을 사용하지 않는다.
- 시도 횟수를 비휘발성 메모리에 저장하지 않으므로 ECU를 리셋하면 시도 횟수가 초기화된다.

## 남은 질문

- SR=`0x41`과 SR=`0x01`의 차이인 `0x40` 비트의 의미는 RM0090을 추가로 확인한 후 보충한다.
- 각 클럭 조건에서 1회씩만 관찰했으며, 반복 시험은 진행하지 않았다.
- SEIS/SECS 발생 시 복구 동작(SEIS 초기화 및 RNGEN 비활성화 후 재활성화)은 코드로 검증하지 않았다.
- 애플리케이션(`firmware/`)의 PLLQ 4 설정 변경은 `from-boot` 라벨이 지정된 별도 이슈로 이관하였다.

## 실습 저장소

- [stm32-uds-diagnostics](https://github.com/hyun-devlog/stm32-uds-diagnostics)
  - 매뉴얼 노트: `docs/manual/rng.md`
  - 작업 이슈: [#11](https://github.com/hyun-devlog/stm32-uds-diagnostics/issues/11)

## 참고 자료

- [RM0090 참조 매뉴얼](https://www.st.com/resource/en/reference_manual/rm0090-stm32f405415-stm32f407417-stm32f427437-and-stm32f429439-advanced-armbased-32bit-mcus-stmicroelectronics.pdf)

## 용어 정리

| 용어 | 의미 |
|---|---|
| Seed / Key | ECU가 전달하는 난수 / 진단기가 계산하여 반환하는 값 |
| RNG | 회로 잡음을 이용해 난수를 생성하는 하드웨어 장치 |
| Fail-safe | 고장 발생 시 안전한 방향으로 동작하도록 설계하는 방식 |