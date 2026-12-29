---
title: "[미니 UDS] 5. C++로 UDS 진단기 만들기와 부호 해석 버그"
date: 2026-12-29 21:56:06 +0900
categories: [차량 SW, 프로젝트]
description: "명령줄 진단기를 C++로 구현하고, 영하 온도가 6548.1도로 표시되는 부호 해석 오류를 원시 바이트로 추적한 기록"
tags: [차량 SW, UDS, CAN, SocketCAN, C++, 디버깅]
series: "7일 미니 UDS ECU"
---

## 오늘의 목표

`temp`, `dtc`, `clear` 등의 명령을 UDS 요청으로 변환하고 응답을 해석하는 진단기를 구현한다. 잘못된 요청도 직접 전송할 수 있도록 `raw` 명령을 추가한다.

## 핵심 개념

진단기는 통신 결과를 다음 세 가지로 구분해야 한다.

| 결과 | 의미 | 확인할 사항 |
|---|---|---|
| 긍정 응답 | 요청 처리 완료 | 반환된 값 해석 |
| `7F SID NRC` | 통신은 정상이나 요청 거절 | 요청 내용 및 NRC |
| 1초 동안 응답 없음 | 응답 미수신 | 전원, 배선, 비트레이트 |

CAN의 ACK는 프레임이 정상적으로 수신되었다는 표시일 뿐이다. 요청에 대한 처리 결과는 UDS 응답을 통해 확인해야 한다.

## 공부한 개념

### 요청과 응답, 시간 제한

진단기는 ECU에 요청을 전송하고 응답을 기다린다. ECU가 꺼져 있거나 배선이 연결되지 않은 경우 응답이 오지 않을 수 있으므로 **응답 대기 시간**을 설정해야 한다. 이 프로젝트에서는 1초로 설정했다.

응답이 없는 경우와 요청이 거부된 경우는 구분해야 한다. 응답이 없다면 전원, 배선, 비트레이트 등을 확인하고, `7F` 응답이 도착했다면 통신은 정상적으로 이루어진 것이므로 요청 내용과 NRC를 확인한다.

### 물리값 변환

통신에서는 정수 형태로 데이터를 전송하고, 수신 측에서 실제 물리 단위로 변환한다.

`물리값 = 원시값 × 배율 + 오프셋`

이 프로젝트에서는 배율 0.1, 오프셋 0을 사용한다.

강의에서 학습한 LM35 온도 센서도 같은 원리로 변환할 수 있다. LM35는 온도 1도당 10 mV의 출력 전압을 발생시키므로 `전압 × 100`으로 온도를 계산한다.

실수 대신 정수를 전송하면 데이터 크기를 줄이고 데이터 형식을 명확하게 정의할 수 있다.

### ACK와 UDS 응답의 차이

CAN 프레임에는 ACK 필드가 있다. 프레임을 오류 없이 수신한 노드는 ACK 슬롯에 우성 비트를 표시한다. 이는 **프레임이 정상적으로 수신되었다**는 의미일 뿐이다.

요청을 받은 ECU가 해당 요청을 이해하고 정상적으로 처리했는지는 UDS 응답을 통해 확인해야 한다. 따라서 ACK가 수신되더라도 UDS 응답이 오지 않을 수 있다.

### CRC가 검증하는 범위

CAN 컨트롤러는 전송할 데이터로 CRC를 계산하여 프레임에 포함하고, 수신 측은 동일한 방식으로 CRC를 다시 계산해 비교한다. 이를 통해 전송 과정에서 발생한 비트 오류를 검출할 수 있다.

CRC 오류가 발생하면 해당 프레임은 정상적으로 수신되지 않으며, CAN 프로토콜에 따라 오류 처리가 이루어진다.

그러나 CRC는 **송신 측에서 처음부터 잘못 생성한 데이터**까지 검출하지는 못한다. 오늘 발생한 부호 해석 오류처럼 데이터 자체는 정상적으로 전송되었지만 수신 측에서 잘못 해석하는 문제도 검출할 수 없다.

따라서 데이터의 길이, 범위, 형식 및 의미에 대한 검증은 애플리케이션 코드에서 별도로 수행해야 한다.

### 블로킹과 논블로킹 read

`read()`는 일반적으로 수신할 데이터가 도착할 때까지 실행을 멈추는 블로킹 방식으로 동작한다.

블로킹 방식은 데이터를 기다리는 동안 CPU를 계속 사용하지 않아 효율적이지만, ECU가 응답하지 않는 경우 무한정 대기할 수 있다.

반면 논블로킹 방식은 데이터가 없으면 즉시 반환한다.

이 프로젝트에서는 두 방식의 중간 형태를 사용했다. `SO_RCVTIMEO`를 설정하여 최대 대기 시간을 지정하면, 해당 시간이 경과했을 때 `read()`가 실패를 반환한다.

여러 통신 채널의 이벤트를 동시에 기다려야 하는 경우에는 `poll()`을 사용할 수 있다.

## 구현

### 명령을 UDS 요청으로 변환

입력받은 명령을 해석하여 해당하는 UDS 요청 메시지를 생성한다.

`tester/main.cpp`

```cpp
Message makeRequest(int argc, char* argv[]) {
    const std::string command = argv[2];
    Message request;

    if (command == "temp" || command == "version") {
        request.add(kReadData);
        request.add16(command == "temp" ? kDidTemperature : kDidVersion);
    } else if (command == "dtc") {
        request.add(kReadDtc);
        request.add(0x02);
        request.add(kTestFailed | kConfirmedDtc);
    } else if (command == "clear") {
        request.add(kClearDtc);
        for (int i = 0; i < 3; ++i) {
            request.add(0xFF);
        }
    } else if (command == "raw" && argc >= 4 && argc <= 10) {
        for (int i = 3; i < argc; ++i) {
            request.add(static_cast<std::uint8_t>(std::stoi(argv[i], nullptr, 16)));
        }
    } else {
        throw std::invalid_argument("알 수 없는 명령");
    }
    return request;
}
```

### UDS 응답 해석

응답의 첫 번째 바이트를 기준으로 긍정 응답과 부정 응답을 구분한다. 온도 데이터는 부호가 있는 16비트 정수로 변환한다.

`tester/main.cpp`

```cpp
void printResponse(const Message& response) {
    const std::uint8_t first = response.data[0];

    if (first == kNegativeResponse) {
        std::printf("거부됨: NRC 0x%02X\n", response.data[2]);
    } else if (first == kReadData + kPositiveOffset && response.get16(1) == kDidTemperature) {
        const auto tenths = static_cast<std::int16_t>(response.get16(3));
        std::printf("온도: %.1f도\n", tenths / 10.0);
    } else if (first == kReadDtc + kPositiveOffset && response.size == 7) {
        const std::uint8_t status = response.data[6];
        std::printf("P%02X%02X  지금 고장: %s, 고장 기록: %s\n",
                    response.data[3], response.data[4],
                    (status & kTestFailed) ? "예" : "아니요",
                    (status & kConfirmedDtc) ? "있음" : "없음");
    } else if (first == kReadDtc + kPositiveOffset) {
        std::printf("고장 코드 없음\n");
    } else {
        std::printf("완료\n");
    }
}
```

## 코드에서 배운 C++

- **`const char*`와 `std::string`:** `char*`끼리의 `==`는 문자열의 내용이 아니라 메모리 주소를 비교한다.
- **정수 나눗셈과 실수 나눗셈:** 정수끼리 나누면 소수 부분이 버려진다.
- **`catch`의 실행 순서:** 예외는 작성된 순서대로 검사하므로 구체적인 예외 유형을 먼저 처리해야 한다.

## 실행 결과

<!-- 확인 필요: 직접 실행한 결과로 변경 -->

```text
요청: 22 01 01
응답: 62 01 01 01 2C
온도: 30.0도

요청: 19 02 09
응답: 59 02 09
고장 코드 없음

요청: 22 99 99
응답: 7F 22 31
거부됨: NRC 0x31
```

![실행 결과](/assets/img/posts/mini-uds/day5_test_result.png)

## 문제 해결

### 영하 5.5도가 6548.1도로 표시되는 버그

데이터 해석 과정을 확인하기 위해 의도적으로 코드와 설정을 변경하며 동작을 비교했다.

- **증상:** 온도 -5.5도를 전송했지만 진단기에는 6548.1도로 표시되었다. 통신으로 수신한 원시 바이트 `FF C9`는 정상이었다.
- **원인:** `get16()`은 부호 없는 16비트 정수를 반환한다. `0xFFC9`를 부호 없는 정수로 해석하면 65481이 된다.
- **해결:** `static_cast<std::int16_t>`를 사용해 부호 있는 16비트 정수로 변환한 뒤 출력했다. 원시 바이트를 함께 출력하여 통신 문제가 아닌 데이터 해석 문제임을 확인할 수 있었다.

```text
user@pi:~/mini-uds $ ./build/uds_tester vcan0 temp
요청: 22 01 01
응답: 62 01 01 FF C9
온도: 6548.1도
```

![문제 해결 코드 1](/assets/img/posts/mini-uds/day5_problem_1.png)

![문제 해결 코드 2](/assets/img/posts/mini-uds/day5_problem_2.png)

![문제 해결 결과](/assets/img/posts/mini-uds/day5_problem_result.png)

## 변경 실험

### `const char*`와 `std::string`

`command == "temp"`를 `argv[2] == "temp"`로 변경하고 `temp` 명령을 실행했다.

```text
user@pi:~/mini-uds $ cmake -B build && cmake --build build
-- Configuring done (0.0s)
-- Generating done (0.0s)
-- Build files have been written to: /home/user/mini-uds/build
[ 27%] Built target diag
[ 45%] Built target run_tests
[ 72%] Built target ecu_sim
[ 81%] Building CXX object CMakeFiles/uds_tester.dir/tester/main.cpp.o
/home/user/mini-uds/tester/main.cpp: In function ‘uds::Message makeRequest(int, char**)’:
/home/user/mini-uds/tester/main.cpp:45:15: warning: comparison with string literal results in unspecified behavior [-Waddress]
   45 |   if (argv[2] == "temp" || command == "version")
      |       ~~~~~~~~^~~~~~~~~
[ 90%] Linking CXX executable uds_tester
[100%] Built target uds_tester
user@pi:~/mini-uds $ ./build/uds_tester vcan0 temp
명령이나 값을 확인하세요
사용법: uds_tester <can0|vcan0> <명령>
  temp | version | dtc | clear
  raw <hex...>    예: raw 22 01 01
```

![argv 2 로 바꿔보기](/assets/img/posts/mini-uds/day5_const_char.png)

![argv 2 로 바꿔보기 결과](/assets/img/posts/mini-uds/day5_const_char_result.png)

빌드 과정에서 경고가 발생하고, 실행 시 `temp`를 알 수 없는 명령으로 처리한다. 문자열의 내용을 비교하려면 `std::string`을 사용하거나 문자열 비교 함수를 사용해야 한다.

이 실험을 통해 컴파일 경고를 무시하지 않고 확인해야 하는 이유를 알 수 있었다.

### 정수 나눗셈과 실수 나눗셈

`tenths / 10.0`을 `static_cast<double>(tenths / 10)`으로 변경하고, 가짜 ECU의 온도를 25.3도로 설정한 뒤 읽어 보았다.

```text
./build/uds_tester vcan0 temp
요청: 22 01 01
응답: 62 01 01 00 FD
온도: 25.0도
```

![double 코드 변경](/assets/img/posts/mini-uds/day5_double.png)

![double 코드 온도 변경](/assets/img/posts/mini-uds/day5_double_temperature.png)

![double 코드 온도 변경 결과](/assets/img/posts/mini-uds/day5_double_result.png)

25.3도가 `25.0도`로 출력된다. 괄호 안에서 정수 나눗셈이 먼저 수행되어 소수 부분이 이미 제거되었기 때문이다. 이후 `double`로 변환하더라도 버려진 소수 부분은 복구되지 않는다.

따라서 실수 연산이 필요한 경우 나눗셈 전에 피연산자 중 하나를 실수형으로 변환해야 한다.

### `catch`는 위에서부터 비교한다

두 `catch` 블록의 순서를 변경하고 빌드 결과를 확인했다.

```text
user@pi:~/mini-uds $ cmake -B build && cmake --build build
-- Configuring done (0.0s)
-- Generating done (0.0s)
-- Build files have been written to: /home/user/mini-uds/build
[ 27%] Built target diag
[ 45%] Built target run_tests
[ 72%] Built target ecu_sim
[ 81%] Building CXX object CMakeFiles/uds_tester.dir/tester/main.cpp.o
/home/user/mini-uds/tester/main.cpp: In function ‘int main(int, char**)’:
/home/user/mini-uds/tester/main.cpp:188:3: warning: exception of type ‘std::logic_error’ will be caught by earlier handler [-Wexceptions]
  188 |   catch (const std::logic_error&)
      |   ^~~~~
/home/user/mini-uds/tester/main.cpp:182:3: note: for type ‘std::exception’
  182 |   catch (const std::exception& error)
      |   ^~~~~
[ 90%] Linking CXX executable uds_tester
[100%] Built target uds_tester
user@pi:~/mini-uds $ nano tester/main.cpp
```

![catch 순서 변경 결과](/assets/img/posts/mini-uds/day5_catch_result.png)

![catch 순서 변경](/assets/img/posts/mini-uds/day5_catch.png)

`std::logic_error`는 `std::exception`을 상속하므로, 상위 예외 유형인 `std::exception`을 먼저 처리하면 이후의 `std::logic_error` 처리 블록에 도달할 수 없다.

컴파일러도 이를 감지하여 경고를 발생시킨다. 실제로 잘못된 명령을 입력했을 때 의도한 사용법 안내가 출력되지 않는 것도 확인했다.

따라서 구체적인 예외 유형을 먼저 처리하고, 상위 예외 유형을 나중에 처리해야 한다.

## GitHub에서 적용한 기능

- **테스트 실패 시 병합 제한:** 테스트를 통과해야 브랜치를 병합할 수 있도록 규칙을 설정했다. 이후 테스트를 의도적으로 실패시켜 병합이 제한되는지 확인했다.

![github ruleset 설정 1](/assets/img/posts/mini-uds/day5_ruleset_1.png)

![github ruleset 설정 2](/assets/img/posts/mini-uds/day5_ruleset_2.png)

![github ruleset 설정 3](/assets/img/posts/mini-uds/day5_ruleset_3.png)

![github ruleset 설정 4](/assets/img/posts/mini-uds/day5_ruleset_4.png)

## 정리

1. 응답이 없는 경우와 부정 응답이 반환되는 경우는 원인이 다르므로 구분해서 확인해야 한다.
2. 원시 바이트를 함께 출력하면 통신 오류와 데이터 해석 오류를 구분할 수 있다.
3. CRC와 ACK는 데이터의 의미나 애플리케이션의 해석 결과까지 보장하지 않는다.

## 참고 자료

- [Linux 커널 문서: SocketCAN](https://docs.kernel.org/networking/can.html)
- [RAMN 진단 문서: UDS 공개 해설](https://ramn.readthedocs.io/en/latest/userguide/diag_tutorial.html)
- [cppreference: string/basic_string](https://en.cppreference.com/w/cpp/string/basic_string)
- [cppreference: language/operator_arithmetic](https://en.cppreference.com/w/cpp/language/operator_arithmetic)
- [cppreference: language/catch](https://en.cppreference.com/w/cpp/language/catch)
- [GitHub 문서: 규칙 종류](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-rulesets/available-rules-for-rulesets)
- 강의자료: MCU 프로그래밍 (213쪽)
- 강의자료: 임베디드 시스템의 이해 1일차 (46쪽)
- 강의자료: 자동차 통신 시스템 (183, 184, 186, 211, 215쪽)
- 강의자료: 임베디드 Linux 2일차 오후 (슬라이드 6)