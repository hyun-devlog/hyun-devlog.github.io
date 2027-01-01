---
title: "[미니 UDS] 7. UDS 0x2E를 활용한 고장 주입 시험 및 프로젝트 정리"
date: 2027-01-01 14:24:10 +0900
categories: [차량 SW, 프로젝트]
description: "WriteDataByIdentifier(0x2E)를 통해 과열 기준값을 변경하여 고장 발생부터 복구까지의 과정을 검증하고, 7일간 구현한 UDS ECU의 구조와 한계를 정리한 기록"
tags: [차량 SW, UDS, DTC, 고장 주입, C++, STM32]
series: "7일 미니 UDS ECU"
---

## 오늘의 목표

진단 명령을 통해 과열 기준값을 변경할 수 있도록 구현한다. 보드를 직접 가열하지 않고도 정상 상태, 고장 발생, 복구 및 고장 기록 삭제까지의 전체 과정을 반복적으로 검증한다.

## 핵심 개념

| 순서 | 명령 | DTC 상태 |
|---|---|---|
| 1 | `set-limit 20` | `09` 현재 고장 발생, 고장 기록 유지 |
| 2 | `set-limit 80` | `08` 현재 정상 상태, 고장 기록 유지 |
| 3 | `clear` | 없음 |

쓰기 요청은 ECU의 동작에 영향을 미치므로 읽기 요청보다 엄격한 검증 절차를 적용하였다. DID, 요청 길이, 값의 범위를 순차적으로 검증한다.

## 공부한 개념

### 읽기보다 위험한 쓰기

`0x2E`는 ECU의 동작을 변경하는 서비스이므로 읽기보다 엄격한 검증이 필요하다. 쓰기가 허용된 DID인지, 요청 길이가 유효한지, 입력값이 허용 범위에 포함되는지를 순차적으로 확인한다.

실제 차량에서는 두 가지 추가적인 접근 제어를 적용한다. **세션(`0x10`)**을 통해 특정 진단 세션에서만 쓰기를 허용하고, **보안 접근(`0x27`)**을 통해 보호된 기능에 대한 접근 권한을 확인한다. 두 서비스 모두 이전 블로그에서 정리한 내용이다.

### CAN에는 보낸 사람 확인이 없다

CAN 프로토콜 자체에는 송신자를 인증하는 기능이 없다. 각 노드는 임의의 CAN ID로 메시지를 전송할 수 있으며, 수신 노드는 메시지가 실제로 허가된 진단기에서 전송되었는지 확인할 수 없다. CRC는 전송 과정에서 발생하는 데이터 오류를 검출하지만, 메시지 위조를 방지하지는 못한다.

강의 실습에서 다룬 **HMAC**은 비밀 키를 기반으로 생성한 인증 코드를 메시지에 추가하여, 해당 키를 보유한 송신자가 전송하였는지와 메시지의 무결성이 유지되었는지를 확인하는 방식이다. 본 프로젝트에는 구현하지 않았으므로 한계로 명시한다.

### 고장 주입 시험

고장이 자연적으로 발생하기를 기다리지 않고 의도적으로 고장 조건을 구성하여 시스템의 동작을 검증하는 것을 **고장 주입(Fault Injection)**이라고 한다. 과열 기준값을 낮추는 방식은 보드를 직접 가열하지 않고도 안전하고 반복적으로 시험할 수 있는 방법이다.

고장 발생 여부만 확인하는 것으로는 충분하지 않다. **정상 → 고장 → 복구 → 고장 기록 삭제**까지의 전체 과정을 검증해야 한다. DTC 상태가 `09 → 08 → 없음`으로 전환되면 성공으로 판정한다.

### 전원을 끄면 사라지는 것

본 프로젝트의 고장 기록과 과열 기준값은 RAM에 저장되므로 전원이 차단되면 사라진다. 실제 ECU는 고장 기록을 비휘발성 메모리에 저장하여 이후 정비 과정에서도 조회할 수 있도록 한다.

소프트웨어 업데이트(OTA) 역시 새로운 프로그램을 Flash 메모리에 기록하는 과정을 포함한다. CAN FD를 사용하면 한 프레임에 최대 64바이트의 데이터를 전송할 수 있어 데이터 전송 효율을 높일 수 있다. 향후 프로젝트의 확장 주제로 활용할 수 있다.

### Pi와 STM32가 켜지는 과정

STM32는 전원이 인가되면 Flash에 저장된 프로그램을 실행한다. Raspberry Pi는 상대적으로 복잡한 부팅 절차를 거친다. **부트로더**가 커널을 메모리에 적재하고, **커널**이 장치 드라이버를 초기화한 뒤, **systemd**가 서비스를 시작한다.

`can0`은 커널이 USB-CAN 어댑터를 인식하고 해당 드라이버를 연결한 이후 생성된다. 이후 비트레이트를 설정하고 인터페이스를 활성화해야 통신할 수 있다. 따라서 전원 인가 직후 ECU가 동작 가능한 상태에 도달하더라도 진단기는 아직 준비되지 않은 구간이 존재할 수 있다. 커널에 하드웨어 구성 정보를 전달하는 구조는 **Device Tree**이다.

### 부트로더, SW 업데이트, OTA

세 개념은 각각 담당하는 역할이 다르다. **부트로더**는 전원 인가 시 먼저 실행되어 실행할 프로그램을 결정한다. **SW 업데이트**는 새로운 프로그램을 수신하고 저장하는 과정이며, UDS에서는 `0x34`, `0x36`, `0x37` 서비스를 사용한다. **OTA**는 정비소에서 직접 연결하지 않고 네트워크를 통해 소프트웨어를 전달하고 업데이트하는 전체 과정이다.

업데이트 과정에서는 실패 시의 복구 방안이 중요하다. 저장 공간을 A와 B로 분리하고 현재 사용하지 않는 영역에 새로운 프로그램을 기록하면, 업데이트 도중 전원이 차단되더라도 기존 프로그램을 유지할 수 있다. 새로운 프로그램의 정상 동작이 확인되지 않으면 이전 프로그램으로 **복원(Rollback)**한다.

CRC는 비의도적인 데이터 손상을 검출하고, **전자 서명**은 소프트웨어의 출처와 무결성을 검증한다. OTA에서는 데이터 손상 검출과 출처 검증이 모두 중요하다. 관련 구현은 확장 과제에서 다룬다.

## 구현

### 0x2E 과열 기준 쓰기

허용 범위를 벗어난 과열 기준값은 NRC `0x31`로 거절한다.

`firmware/../ecu/diag_server.cpp`

```cpp
// 요청: 2E DID(2) 값(2)    응답: 6E DID(2)
Message DiagServer::writeData(const Message& request) {
    if (request.size < 4) {
        return negative(request, kIncorrectLength);
    }
    if (request.get16(1) != kDidLimit) {
        return negative(request, kRequestOutOfRange);
    }
    if (request.size != 5) {
        return negative(request, kIncorrectLength);
    }

    const auto newLimit = static_cast<std::int16_t>(request.get16(3));
    if (newLimit < -400 || newLimit > 1250) {    // -40.0 ~ 125.0도
        return negative(request, kRequestOutOfRange);
    }
    limit_ = newLimit;

    Message response = positive(request);
    response.add16(kDidLimit);
    return response;
}
```

### 진단기에 set-limit 추가

진단기에서 과열 기준값을 변경할 수 있도록 `set-limit` 명령을 추가하였다.

`tester/main.cpp`

```cpp
    } else if (command == "set-limit" && argc == 4) {
        const double tenths = std::stod(argv[3]) * 10.0;
        if (!(tenths >= -32768.0 && tenths <= 32767.0)) {
            throw std::invalid_argument("온도 범위 초과");
        }
        request.add(kWriteData);
        request.add16(kDidLimit);
        request.add16(static_cast<std::uint16_t>(static_cast<std::int16_t>(tenths)));
```

## 코드에서 배운 C++

- **부호가 다른 정수형 간 변환:** 동일한 16비트 데이터라도 부호 있는 정수형과 부호 없는 정수형 중 어떤 자료형으로 해석하는지에 따라 값이 달라진다.
- **문자열의 숫자 변환: std::stod:** `std::stod`는 문자열을 숫자로 변환하며, 변환할 수 없는 경우 예외를 발생시킨다.
- **중괄호 초기화와 축소 변환 방지:** 중괄호를 사용한 초기화는 데이터 손실이 발생할 수 있는 축소 변환(Narrowing Conversion)을 컴파일 단계에서 방지한다.

## 실행 결과

<!-- 확인 필요: 직접 실행한 결과로 바꾸세요 -->

```text
요청: 2E 01 02 00 C8
응답: 6E 01 02
완료

요청: 19 02 09
응답: 59 02 09 06 34 00 09
P0634  지금 고장: 예, 고장 기록: 있음

요청: 2E 01 02 03 20
응답: 6E 01 02
완료

요청: 19 02 09
응답: 59 02 09 06 34 00 08
P0634  지금 고장: 아니요, 고장 기록: 있음

요청: 14 FF FF FF
응답: 54
완료

요청: 19 02 09
응답: 59 02 09
고장 코드 없음
```

![실행 결과](/assets/img/posts/mini-uds/day7_result.png)

## 문제 해결

### 범위 검사가 없으면 진단이 꺼진다

동작 원리를 확인하기 위해 코드와 설정을 의도적으로 변경하여 시험하였다.

- **증상:** 범위 검증 로직을 제거하자 과열 기준값 200도가 그대로 저장되었다.
- **원인:** 칩의 정상 동작 범위를 크게 초과하는 온도가 기준값으로 설정되면 과열 고장이 정상적으로 검출되지 않을 수 있다. 단일 쓰기 요청으로 과열 진단 기능이 사실상 비활성화되는 결과가 발생한다.
- **해결:** -40.0~125.0도 범위를 벗어나는 값은 NRC `0x31`로 거절하도록 기존 로직을 복원하였다. 쓰기 요청은 메시지 형식뿐 아니라 입력값의 유효 범위도 검증해야 한다.

```text
[실패] 200도는 거부
      받은 응답: 6e 1 2
실패한 테스트가 있음
```

![day7 범위 검사 제외](/assets/img/posts/mini-uds/day7_problem.png)

![day7 범위 검사 제외 결과](/assets/img/posts/mini-uds/day7_problem_result.png)

## 바꿔 보며 확인한 것

### 부호가 다른 정수로 바꾸기

`writeData()`에서 `static_cast<std::int16_t>`를 제거하고 -1.0도를 과열 기준값으로 전송하였다.

```text
user@canpi:~/mini-uds $ cmake -B build && cmake --build build && ./build/run_tests
-- Configuring done (0.0s)
-- Generating done (0.0s)
-- Build files have been written to: /home/user/mini-uds/build
[  9%] Building CXX object CMakeFiles/diag.dir/ecu/diag_server.cpp.o
/home/user/mini-uds/ecu/diag_server.cpp: In member function ‘uds::Message DiagServer::writeData(const uds::Message&)’:
/home/user/mini-uds/ecu/diag_server.cpp:142:16: warning: comparison is always false due to limited range of data type [-Wtype-limits]
  142 |   if (newLimit < -400 || newLimit > 1250)  // -40.0 ~ 125.0 도
      |       ~~~~~~~~~^~~~~~
[ 18%] Linking CXX static library libdiag.a
[ 27%] Built target diag
[ 36%] Building CXX object CMakeFiles/run_tests.dir/tests/test.cpp.o
[ 45%] Linking CXX executable run_tests
[ 45%] Built target run_tests
[ 54%] Linking CXX executable ecu_sim
[ 72%] Built target ecu_sim
[ 81%] Linking CXX executable uds_tester
[100%] Built target uds_tester
[실패] 영햐
         받은 응답: 7f 2e 31
[통과] 메시지를 프레임으로
[통과] 프레임을 메시지로
[통과] First Frame은 무시
[통과] 길이 0은 무시
[통과] 25.3도 읽기
[통과] -5.5도 읽기
[통과] 없는 서비스
[통과] 짧은 요청
[통과] 없는 DID
[통과] 한 번 튄 값은 무시
[통과] 연속 3번: 지금 고장
[통과] 79도: 아직 고장
[통과] 30도: 기록만 남음
[통과] 지우기
[통과] 지운 뒤 없음
[통과] 기준을 20.0도로
[통과] 30도도 이제 고장
[통과] 200도는 거부
[통과] 온도에는 쓰기 거부
실패한 테스트가 있음
```

![int16_t 제거 결과](/assets/img/posts/mini-uds/day7_int16.png)

![int16_t 제거](/assets/img/posts/mini-uds/day7_int16_code.png)

-1.0도(`FF F6`)를 부호 없는 정수 65526으로 해석하여 허용 범위를 초과한 값으로 판정하고 요청을 거절하였다. 기존 코드에서는 해당 시험을 정상적으로 통과한다.

### 글자를 숫자로: std::stod

`set-limit` 명령에 숫자가 아닌 `abc`와 숫자 및 문자가 혼합된 `20abc`를 입력하였다.

```text
user@canpi:~/mini-uds $ ./build/uds_tester vcan0 set-limit abc
명령이나 값을 확인하세요
사용법: uds_tester <can0|vcan0> <명령>
   temp | version | dtc | clear
   set-limit <도>   과열 기준 바꾸기
   raw <hex...>    예: raw 22 01 01
user@canpi:~/mini-uds $ ./build/uds_tester vcan0 set-limit 20abc
요청: 2E 01 02 00 C8
응답: 6E 01 02
완료
```

![abc20 결과](/assets/img/posts/mini-uds/day7_stod_result.png)

`abc`를 입력하면 "명령이나 값을 확인하세요"라는 오류 메시지가 출력되지만, `20abc`는 20도로 처리된다. 입력값을 엄격하게 검증하려면 `std::stod`의 두 번째 인자를 통해 변환이 완료된 문자열의 위치를 확인해야 한다.

### 중괄호가 막아 주는 실수

테스트 코드의 `0xC8`을 1바이트로 표현할 수 없는 `300`으로 변경한 뒤 빌드하였다.

```text
user@canpi:~/mini-uds $ cmake -B build && cmake --build build && ./build/run_tests
-- Configuring done (0.0s)
-- Generating done (0.0s)
-- Build files have been written to: /home/user/mini-uds/build
[ 27%] Built target diag
[ 36%] Building CXX object CMakeFiles/run_tests.dir/tests/test.cpp.o
/home/user/mini-uds/tests/test.cpp: In function ‘void testWriteLimit()’:
/home/user/mini-uds/tests/test.cpp:104:45: error: narrowing conversion of ‘300’ from ‘int’ to ‘unsigned char’ [-Wnarrowing]
  104 |   expect("기준을 20.0도로", ecu.handle(bytes({ 0x2E, 0x01, 0x02, 0x00, 300 })), bytes({ 0x6E, 0x01, 0x02 }));
      |                                        ~~~~~^~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~
gmake[2]: *** [CMakeFiles/run_tests.dir/build.make:79: CMakeFiles/run_tests.dir/tests/test.cpp.o] Error 1
gmake[1]: *** [CMakeFiles/Makefile2:128: CMakeFiles/run_tests.dir/all] Error 2
gmake: *** [Makefile:91: all] Error 2
```

![300 변경 결과](/assets/img/posts/mini-uds/day7_300_result.png)

![300 변경](/assets/img/posts/mini-uds/day7_300.png)

축소 변환(Narrowing Conversion) 오류가 발생하였다. 중괄호 초기화를 통해 1바이트로 표현할 수 없는 값을 테스트 데이터에 잘못 입력하는 문제를 컴파일 단계에서 방지할 수 있다.

## 선택 과제: 통신 고장 실험

코드는 변경하지 않고 CAN 인터페이스, ECU 전원, 배선 조건을 각각 변경하여 발생하는 증상을 비교하였다.

| 실험 | 예상 | 직접 본 결과 |
|---|---|---|
| can0 비활성화 | `CAN 송신에 실패했습니다` 즉시 출력 | user@canpi:~/mini-uds $ ./build/uds_tester can0 temp<br>요청: 22 01 01<br>오류: CAN 송신에 실패했습니다. |
| ECU 전원 차단 | `응답 없음`, candump에서 `7E0`만 확인되고 `7E8`은 미수신, `ERROR-PASSIVE` 전환 | # 터미널 1<br>user@canpi:~/mini-uds $ candump can0<br>can0  7E0   [8]  03 22 01 01 00 00 00 00<br># 터미널 2<br>user@canpi:~/mini-uds $ ./build/uds_tester can0 temp<br>요청: 22 01 01<br>응답 없음 (1초 초과)<br>user@canpi:~/mini-uds $ ip -details -statistics link show can0<br>4: can0: &lt;NOARP,UP,LOWER_UP,ECHO&gt; mtu 16 qdisc pfifo_fast state UP mode DEFAULT group default qlen 10<br>link/can  promiscuity 0 allmulti 0 minmtu 16 maxmtu 16<br>can state ERROR-PASSIVE restart-ms 0<br>bitrate 500000 sample-point 0.875<br>tq 125 prop-seg 6 phase-seg1 7 phase-seg2 2 sjw 1 brp 6<br>gs_usb: tseg1 1..16 tseg2 1..8 sjw 1..4 brp 1..1024 brp_inc 1<br>clock 48000000<br>re-started bus-errors arbit-lost error-warn error-pass bus-off<br>0          0          0          3          186829     0         numtxqueues 1 numrxqueues 1 gso_max_size 65536 gso_max_segs 65535 tso_max_size 65536 tso_max_segs 65535 gso_ipv4_max_size 65536 gro_max_size 65536 gro_ipv4_max_size 65536 parentbus usb parentdev 1-2:1.0<br>RX:  bytes packets errors dropped  missed   mcast<br>48       6      0       0       0       0<br>TX:  bytes packets errors dropped carrier collsns<br>32       4      0       0       0       0 |
| CAN_H 배선 분리 | ECU 전원 차단 실험과 유사한 결과 | user@canpi:~/mini-uds $ ./build/uds_tester can0 temp<br>요청: 22 01 01<br>응답 없음 (1초 초과)<br>user@canpi:~/mini-uds $ ip -details link show can0<br>5: can0: &lt;NOARP,UP,LOWER_UP,ECHO&gt; mtu 16 qdisc pfifo_fast state UP mode DEFAULT group default qlen 10<br>link/can  promiscuity 0 allmulti 0 minmtu 16 maxmtu 16<br>can state ERROR-PASSIVE restart-ms 0<br>bitrate 500000 sample-point 0.875<br>tq 125 prop-seg 6 phase-seg1 7 phase-seg2 2 sjw 1 brp 6<br>gs_usb: tseg1 1..16 tseg2 1..8 sjw 1..4 brp 1..1024 brp_inc 1<br>clock 48000000 numtxqueues 1 numrxqueues 1 gso_max_size 65536 gso_max_segs 65535 tso_max_size 65536 tso_max_segs 65535 gso_ipv4_max_size 65536 gro_max_size 65536 gro_ipv4_max_size 65536 parentbus usb parentdev 1-2:1.0 |
| 종단저항 측정 | 약 60 Ω | 약 60 Ω |

![can down 실험](/assets/img/posts/mini-uds/day7_can_down.png)

![can 정상 통신](/assets/img/posts/mini-uds/day7_can_normal.png)

![ecu down 실험](/assets/img/posts/mini-uds/day7_can_ecu_down.png)

![ecu down 실험](/assets/img/posts/mini-uds/day7_can_ecu_down_2.png)

![can_h 뽑기](/assets/img/posts/mini-uds/day7_can_h.png)

## can0이 보이지 않을 때

### 증상

`can0`을 다시 활성화하는 과정에서 해당 장치를 찾을 수 없다는 오류가 발생하였다. `lsusb` 실행 결과, USB-CAN 어댑터 대신 DFU 모드의 STM32 장치가 확인되었다.

```text
$ sudo ip link set can0 down
Cannot find device "can0"

$ lsusb
Bus 001 Device 002: ID 0483:df11 STMicroelectronics STM Device in DFU Mode
```


![can 인식 오류](/assets/img/posts/mini-uds/day7_can_1.png)
![can 인식 오류](/assets/img/posts/mini-uds/day7_can_2.png)
![can 인식 오류](/assets/img/posts/mini-uds/day7_can_3.png)


### 원인

`can0`은 Raspberry Pi가 USB-CAN 어댑터를 CAN 장치로 인식해야 생성된다. USB-CAN 어댑터(SH-C30A) 내부에도 STM32 MCU가 탑재되어 있으며, 프로그래밍용 스위치가 활성화된 상태에서 연결하면 CAN 어댑터가 아닌 **펌웨어 업로드 대기 상태(DFU 모드)**로 부팅된다. 따라서 `can0` 인터페이스가 생성되지 않는다.

| lsusb에 나온 것 | 뜻과 할 일 |
|---|---|
| `1d50:606f` | CAN 어댑터로 정상 인식된 상태이다. `can0`이 생성되지 않으면 `sudo modprobe gs_usb`를 실행한다. |
| `0483:df11` | STM32가 DFU 모드로 동작하는 상태이다. 어댑터 분리 시 해당 항목이 사라지면 USB-CAN 어댑터이며, 유지되면 RRC Lite 보드이다. |
| 연결 후에도 장치 목록에 변화 없음 | USB 장치가 인식되지 않은 상태이다. 데이터 전송을 지원하는 케이블인지 확인하고 USB 포트를 변경한다. |

### DFU 모드에서 빠져나오는 방법

1. USB-CAN 어댑터를 분리하고 기존 설정을 복원할 수 있도록 스위치 상태를 사진으로 기록한다.
2. 프로그래밍용(BOOT) 스위치를 반대 방향으로 변경한다. 120 Ω 종단저항 스위치는 기존 상태를 유지한다.
3. 어댑터를 다시 연결하고 3초 후 아래 명령으로 장치 인식 상태를 확인한다. `0483:df11`이 계속 표시되면 변경한 스위치를 기존 상태로 복원하고 다른 스위치를 확인한다.
4. `can0`이 확인되면 인터페이스를 활성화하고 온도 조회 요청을 수행한다.

```bash
lsusb
ip -br link
sudo ip link set can0 up type can bitrate 500000
./build/uds_tester can0 temp
```

USB-CAN 어댑터에 `mini_uds.bin`을 업로드해서는 안 된다. 해당 파일은 RRC Lite 보드용 펌웨어이므로 업로드 시 어댑터의 기존 펌웨어가 삭제된다. 스위치 설정을 모두 확인한 이후에도 DFU 모드가 유지된다면 어댑터용 candleLight 펌웨어를 통한 복구가 필요할 수 있다.

**직접 해결한 방법**

```text
user@canpi:~/mini-uds $ ip -br link
lo               UNKNOWN        [MAC 주소] <LOOPBACK,UP,LOWER_UP>
eth0             DOWN           [MAC 주소] <NO-CARRIER,BROADCAST,MULTICAST,UP>
wlan0            UP             [MAC 주소]<BROADCAST,MULTICAST,UP,LOWER_UP>
user@canpi:~/mini-uds $ lsusb
Bus 001 Device 002: ID 0483:df11 STMicroelectronics STM Device in DFU Mode
user@canpi:~/mini-uds $ lsusb
user@canpi:~/mini-uds $ lsusb
Bus 001 Device 003: ID 1d50:606f OpenMoko, Inc. Geschwister Schneider CAN adapter
user@canpi:~/mini-uds $ ip -br link
lo               UNKNOWN        [MAC 주소] <LOOPBACK,UP,LOWER_UP>
eth0             DOWN           [MAC 주소] <NO-CARRIER,BROADCAST,MULTICAST,UP>
wlan0            UP             [MAC 주소] <BROADCAST,MULTICAST,UP,LOWER_UP>
can0             UP             <NOARP,UP,LOWER_UP,ECHO>
user@canpi:~/mini-uds $ sudo ip link set can0 down
user@canpi:~/mini-uds $ sudo ip link set can0 up type can bitrate 500000
user@canpi:~/mini-uds $ sudo ip -details link show can0
4: can0: <NOARP,UP,LOWER_UP,ECHO> mtu 16 qdisc pfifo_fast state UP mode DEFAULT group default qlen 10
    link/can  promiscuity 0 allmulti 0 minmtu 16 maxmtu 16
    can state ERROR-ACTIVE restart-ms 0
      bitrate 500000 sample-point 0.875
      tq 125 prop-seg 6 phase-seg1 7 phase-seg2 2 sjw 1 brp 6
      gs_usb: tseg1 1..16 tseg2 1..8 sjw 1..4 brp 1..1024 brp_inc 1
      clock 48000000 numtxqueues 1 numrxqueues 1 gso_max_size 65536 gso_max_segs 65535 tso_max_size 65536 tso_max_segs 65535 gso_ipv4_max_size 65536 gro_max_size 65536 gro_ipv4_max_size 65536 parentbus usb parentdev 1-2:1.0
us
```


![can 인식 오류](/assets/img/posts/mini-uds/day7_can_4.png)

![can 인식 오류](/assets/img/posts/mini-uds/day7_can_5.png)

참고: [DSD TECH: SH-C30A 제품 페이지](https://www.deshide.com/product-details_SH-C30A.html), [Zephyr 문서: 유사 모델 SH-C31A의 BOOT 스위치](https://docs.zephyrproject.org/latest/boards/dsdtech/shc31a/doc/index.html), [candleLight 펌웨어](https://github.com/candle-usb/candleLight_fw)

## can0이 ERROR-PASSIVE일 때 확인할 순서

`ip -details link show can0`에서 `ERROR-PASSIVE` 상태가 확인되는 주요 원인 중 하나는 송신 프레임에 ACK를 반환하는 노드가 존재하지 않는 것이다. 이전 통신 오류 상태가 유지되고 있을 가능성도 있으므로, 먼저 `can0`을 재활성화한 뒤 메시지 전송 전후의 상태를 비교한다.

```bash
sudo ip link set can0 down
sudo ip link set can0 up type can bitrate 500000
ip -details link show can0        # 보내기 전
./build/uds_tester can0 temp
ip -details link show can0        # 보낸 뒤
```

| 결과 | 뜻과 할 일 |
|---|---|
| 온도 응답 수신 및 `ERROR-ACTIVE` 유지 | 이전 오류 상태가 유지되었던 것으로 판단한다. 현재 통신은 정상이다. |
| 응답 미수신 및 전송 후 `ERROR-PASSIVE` 전환 | 현재 통신 장애가 발생하고 있다. 아래 절차에 따라 점검한다. |
| 온도 응답 수신 및 `ERROR-PASSIVE` 유지 | 통신은 가능하지만 오류가 누적되었거나 상태 정보가 갱신되지 않았을 가능성이 있다. |
| 전송 전부터 `ERROR-PASSIVE` 상태 | `can0`을 비활성화하고 USB-CAN 어댑터를 분리한 뒤 다시 연결하여 활성화한다. |

통신 장애가 발생한 경우 아래 순서에 따라 점검한다. 1~3번은 터미널을 통해 확인하고, 4~5번은 전원을 차단한 상태에서 멀티미터를 사용하여 확인한다.

### 1. 보드 실행 상태 (눈과 터미널)

STM32 보드(RRC Lite)의 전원 LED가 활성화되어 있는지 확인한다. Raspberry Pi나 USB-CAN 어댑터의 LED와 구분해야 한다. 전원 LED는 BOOT 모드에서도 활성화되므로 펌웨어의 정상 실행을 보장하지 않는다. BOOT 버튼을 누르지 않은 상태에서 보드의 리셋 버튼을 누르고, 두 개의 터미널에서 다음 명령을 실행한다.

```bash
candump can0                   # 터미널 1
./build/uds_tester can0 temp   # 터미널 2
```

- **정상:** candump에서 요청 프레임 `7E0`과 응답 프레임 `7E8`이 모두 확인된다.
- **비정상:** `7E0`만 확인되면 ECU의 응답이 수신되지 않은 상태이다. 해당 어댑터는 ACK가 없는 경우에도 `7E0`을 표시하므로, 요청 프레임이 출력되었다는 사실만으로 ECU의 정상 수신을 판단할 수 없다. `can0`을 재활성화하고 `temp` 명령을 한 번 실행한 뒤 상태를 확인한다. `ERROR-ACTIVE`이면 2번을, `ERROR-PASSIVE`이면 보드 전원과 3~5번을 우선 점검한다.

### 2. 펌웨어 (터미널)

통신이 가능한 경우 Raspberry Pi에서 펌웨어 버전을 조회한다. 통신이 불가능한 경우 해당 방법으로는 확인할 수 없으므로, Mac에서 보드를 BOOT 모드로 전환한 뒤 펌웨어를 다시 업로드한다. 명령의 `-v` 옵션은 기록된 데이터를 다시 읽어 비교하는 검증을 수행한다. 업로드가 완료되면 BOOT 모드를 해제하고 보드를 리셋한다.

```bash
# Raspberry Pi
./build/uds_tester can0 version

# Mac, mini-uds 폴더에서
STM32_Programmer_CLI -c port=<시리얼 포트> br=115200 -w firmware/build/mini_uds.bin 0x08000000 -v
```

- **정상:** 버전 조회 응답이 `62 F1 95 31 2E 30 30`(1.00)이거나, 펌웨어 업로드 및 검증 성공 메시지가 출력된다.
- **비정상:** 펌웨어 업로드 단계에서 실패하면 BOOT 모드 진입 여부와 시리얼 포트 설정을 확인한다.

### 3. 비트레이트 (터미널)

Raspberry Pi의 CAN 비트레이트 설정을 확인한다. STM32 보드의 비트레이트는 펌웨어에서 500 kbps로 설정되어 있다.

```bash
ip -details link show can0 | grep bitrate
```

- **정상:** `bitrate 500000`이 출력된다.
- **비정상:** 다른 값이 설정되어 있으면 `can0`을 비활성화한 뒤 `bitrate 500000`으로 다시 활성화한다.

### 4. 배선 (멀티미터)

물리적인 배선 상태는 터미널만으로 확인할 수 없다. **보드와 어댑터의 전원을 모두 차단하고 USB 연결도 해제한다.** 멀티미터를 저항(Ω) 측정 모드로 설정한 뒤 보드와 어댑터의 동일한 신호선 사이의 저항을 측정한다. 측정 대상은 CAN_H와 CAN_H, CAN_L과 CAN_L, GND와 GND이다.

- **정상:** 세 측정 지점 모두 약 0 Ω이다.
- **비정상:** 약 60 Ω 또는 120 Ω이 측정되면 CAN_H와 CAN_L이 반대로 연결되었거나 배선이 단선되었을 가능성이 있다. 개방 회로로 측정되면 단선 여부를 확인한다.

### 5. 종단저항 (멀티미터)

종단저항의 실제 저항값은 터미널에서 확인할 수 없다. 4번과 동일하게 모든 전원을 차단한 상태에서 CAN_H와 CAN_L 사이의 저항을 측정한다.

- **정상:** 약 60 Ω이다.
- **비정상:** 약 120 Ω이면 종단저항이 하나만 연결되어 있거나 배선이 단선되었을 가능성이 있다. 0 Ω에 가까우면 두 신호선 사이의 단락을 의심할 수 있다.

ECU 전원 차단 또는 CAN_H 배선 분리 실험에서는 `ERROR-PASSIVE`가 예상된 결과이다. 실험이 완료되면 전원과 배선을 기존 상태로 복원하고 `can0`을 재활성화한다.

## GitHub에서 해 본 것

- **태그와 Release를 통한 v1.0.0 배포:** `v1.0.0` 태그와 Release를 생성하고 빌드한 펌웨어 파일을 첨부하였다.

![github release](/assets/img/posts/mini-uds/day7_github_release_1.png)

![github release](/assets/img/posts/mini-uds/day7_github_release_2.png)

![github release](/assets/img/posts/mini-uds/day7_github_release_3.png)

## 정리

1. 과열 기준값을 변경하는 방식으로 안전하고 반복 가능한 고장 주입 시험을 구현하였다.
2. 쓰기 요청은 메시지 형식뿐 아니라 입력값의 유효 범위까지 검증해야 한다.
3. 현재 구현에는 진단 세션과 보안 접근 기능이 없으며, 전원이 차단되면 고장 기록이 사라진다. ISO-TP 분할 전송과 `0x10`/`0x27` 서비스 구현은 향후 과제로 남긴다.

## 참고 자료

- [RAMN 진단 문서 (UDS 공개 해설)](https://ramn.readthedocs.io/en/latest/userguide/diag_tutorial.html)
- [ISO 14229-1 공개 목차](https://standards.iteh.ai/catalog/standards/iso/ac63536f-06e8-4626-aa73-827453da54e3/iso-14229-1-2013)
- [cppreference: language/implicit_conversion](https://en.cppreference.com/w/cpp/language/implicit_conversion)
- [cppreference: string/basic_string/stof](https://en.cppreference.com/w/cpp/string/basic_string/stof)
- [cppreference: language/list_initialization](https://en.cppreference.com/w/cpp/language/list_initialization)
- [GitHub 문서: Release 관리](https://docs.github.com/en/repositories/releasing-projects-on-github/managing-releases-in-a-repository)
- 강의자료: 자동차 통신 시스템 (224, 374, 376쪽)
- 강의자료: 자동차 전장시스템 이해 (268쪽)
- 강의자료: 실시간 운영체제 프로그래밍 (1030쪽)
- 강의자료: 임베디드 시스템의 이해(이론) (79쪽)
- 강의자료: 임베디드 Linux 1일차 오전 (슬라이드 6)