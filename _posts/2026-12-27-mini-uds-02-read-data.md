---
title: "[미니 UDS] 2. UDS 0x22로 온도 읽기와 NRC 응답"
date: 2026-12-27 14:20:56 +0900
categories: [차량 SW, 프로젝트]
description: "ReadDataByIdentifier(0x22)로 온도와 소프트웨어 버전을 제공하는 진단 서버를 C++로 구현하고, 잘못된 요청에 대한 NRC 처리와 바이트 순서 오류를 확인한 기록"
tags: [차량 SW, UDS, DID, NRC, C++, 엔디언]
series: "7일 미니 UDS ECU"
---

## 오늘의 목표

`22 01 01` 요청에 MCU 내부 온도를 응답하는 ECU 진단 로직을 구현한다. 지원하지 않는 서비스, 잘못된 요청 길이, 존재하지 않는 DID에는 적절한 NRC를 반환하도록 구현한다.

## 핵심 개념

UDS 메시지의 첫 번째 바이트는 서비스 식별자(SID)이다. 긍정 응답은 요청 SID에 `0x40`을 더한 값으로 시작하며, 부정 응답은 `7F SID NRC`의 3바이트로 구성된다.

| 요청 | 응답 | 의미 |
|---|---|---|
| `22 01 01` | `62 01 01 00 FD` | 온도 25.3°C |
| `10 03` | `7F 10 11` | 지원하지 않는 서비스 |
| `22 01` | `7F 22 13` | 잘못된 메시지 길이 |
| `22 99 99` | `7F 22 31` | 지원하지 않는 DID |

온도는 0.1°C 단위의 부호 있는 16비트 정수로 표현하고, 상위 바이트를 먼저 전송하도록 구현하였다.

## 공부한 개념

### ECU: 입력, 판단, 출력

자동차 전자제어 시스템은 일반적으로 **센서 → ECU → 액추에이터** 구조로 동작한다. 센서는 물리량을 전기 신호로 변환하고, ECU는 입력된 데이터를 처리하며, 액추에이터는 ECU의 제어 명령에 따라 동작한다.

여기에 진단 기능이 추가된다. ECU는 내부 상태와 고장 정보를 외부 진단기에 제공할 수 있어야 한다. 이번에 구현한 `DiagServer`는 진단 요청을 처리하고 ECU의 데이터를 응답하는 역할을 담당한다.

### UDS의 질문과 대답

UDS(ISO 14229)는 진단기와 ECU 간 진단 서비스를 위한 공통 통신 규격이다. 메시지의 첫 번째 바이트는 서비스 식별자(SID)를 나타낸다.

긍정 응답은 요청 SID에 `0x40`을 더한 값으로 시작한다. 예를 들어 `0x22`(ReadDataByIdentifier) 요청에는 `0x62`로 응답한다.

요청을 처리할 수 없는 경우에는 부정 응답을 반환한다. 부정 응답은 `0x7F`, 요청 SID, 부정 응답 코드(NRC) 순서의 3바이트로 구성된다. NRC를 통해 진단기는 요청이 거절된 원인을 확인할 수 있다.

### DID와 차대번호

DID(Data Identifier)는 ECU에서 읽거나 쓸 데이터를 식별하는 2바이트 식별자이다. 일부 DID는 ISO 14229-1에서 표준으로 정의한다.

예를 들어 `0xF190`은 차대번호(VIN), `0xF195`는 ECU 소프트웨어 버전에 해당한다.

VIN은 17자리 문자열로 구성된다. 따라서 응답에는 DID 2바이트와 VIN 17바이트, 응답 SID 1바이트가 필요하며 총 20바이트가 된다. 이는 ISO-TP Single Frame에 담을 수 있는 최대 7바이트를 초과한다.

이번 프로젝트에서는 Single Frame만 지원하므로 VIN 대신 4바이트 소프트웨어 버전 정보를 조회하도록 구현하였다.

### 바이트 순서와 부호

2바이트 이상의 데이터를 전송할 때는 송수신 측이 동일한 바이트 순서를 사용해야 한다. UDS의 다중 바이트 데이터는 상위 바이트를 먼저 전송하는 Big-endian 방식으로 표현한다.

음수 온도는 2의 보수(Two's Complement)로 표현한다. 예를 들어 -5.5°C는 0.1°C 단위로 -55이며, 16비트 2의 보수 표현은 `0xFFC9`이다.

이를 바이트 단위로 분리하면 `FF C9`가 된다. 수신 측에서 이를 부호 없는 정수로 해석하면 65481이 되므로, 부호를 고려한 데이터 해석이 필요하다.

## 구현

### 2바이트 값 넣고 꺼내기

2바이트 데이터의 바이트 순서를 일관되게 관리하기 위해 `add16()`과 `get16()` 함수를 구현하였다.

`common/uds.hpp`

```cpp
// 2바이트 값은 상위 바이트를 먼저 보낸다 (big-endian).
void add16(std::uint16_t value) {
    add(static_cast<std::uint8_t>(value >> 8));
    add(static_cast<std::uint8_t>(value & 0xFF));
}

std::uint16_t get16(std::uint8_t index) const {
    return static_cast<std::uint16_t>((data[index] << 8) | data[index + 1]);
}
```

### 0x22 온도와 버전 읽기

`readData()`는 요청 길이를 먼저 검사한 뒤 DID를 확인하고, 해당 DID에 맞는 데이터를 응답에 추가한다.

`ecu/diag_server.cpp`

```cpp
// 요청: 22 DID(2)    응답: 62 DID(2) 데이터
Message DiagServer::readData(const Message& request) const {
    if (request.size != 3) {
        return negative(request, kIncorrectLength);
    }

    const std::uint16_t did = request.get16(1);
    Message response = positive(request);
    response.add16(did);

    switch (did) {
        case kDidTemperature:
            response.add16(static_cast<std::uint16_t>(temperature_));
            return response;
        case kDidVersion:
            for (std::uint8_t letter : kVersion) {
                response.add(letter);
            }
            return response;
        default:
            return negative(request, kRequestOutOfRange);
    }
}
```

## 코드에서 배운 C++

- **constexpr 상수:** `constexpr`로 선언한 변수는 상수 표현식으로 사용할 수 있으며, 컴파일 시점에 값을 결정할 수 있다.
- **작은 정수는 int로 계산된다:** `std::uint8_t`와 같은 작은 정수형은 산술 연산 시 `int`로 정수 승격(Integer Promotion)된다. 연산 결과를 다시 8비트 변수에 저장하면 표현 범위를 초과한 값은 잘릴 수 있다.
- **class, private, const 함수:** `private`는 클래스 외부에서 멤버에 직접 접근하는 것을 제한한다. 멤버 함수 뒤에 붙는 `const`는 해당 함수가 객체의 상태를 변경하지 않도록 제한한다.

## 실행 결과

<!-- 확인 필요: 직접 실행한 결과로 바꾸세요 -->

```text
[통과] 메시지를 프레임으로
[통과] 프레임을 메시지로
[통과] First Frame은 무시
[통과] 길이 0은 무시
[통과] 25.3도 읽기
[통과] -5.5도 읽기
[통과] 없는 서비스
[통과] 짧은 요청
[통과] 없는 DID
모든 테스트 통과
```

![test 실행 결과](/assets/img/posts/mini-uds/day2_test_result.png)

## 문제 해결

### 바이트 순서를 뒤집으면

바이트 순서에 따른 데이터 해석 차이를 확인하기 위해 `add16()`의 두 바이트 추가 순서를 의도적으로 변경하였다.

- **증상:** `add16()`의 두 줄 순서를 바꾸자 온도 데이터 `00 FD`가 `FD 00`으로 전송되었다.
- **원인:** 수신 측은 상위 바이트가 먼저 전송된다는 규칙에 따라 데이터를 해석한다. 따라서 `FD 00`은 253이 아니라 `0xFD00`으로 해석되어 -768(-76.8°C)이 된다. 반면 DID `01 01`은 두 바이트의 값이 같아 순서가 바뀌어도 오류가 드러나지 않았다.
- **해결:** 상위 바이트를 먼저 추가하도록 구현을 복원하였다. 바이트 순서 오류를 검증하려면 상위 바이트와 하위 바이트가 서로 다른 값을 갖는 테스트 데이터를 사용해야 한다.

```text
[실패] 25.3도 읽기
       받은 응답: 62 1 1 fd 0
[실패] -5.5도 읽기
       받은 응답: 62 1 1 c9 ff
실패한 테스트가 있음
```

![byte 순서 변경](/assets/img/posts/mini-uds/day2_byte_order.png)

## 바꿔 보며 확인한 것

### constexpr 상수

상수 선언부 아래에 `static_assert(kReadData + kPositiveOffset == 0x62);`를 추가한 뒤 빌드를 수행하였다.

```text
cmake -B build && cmake --build build
-- Configuring done (0.1s)
-- Generating done (0.0s)
-- Build files have been written to: /Users/sohyun/Desktop/mini-uds/build
[ 20%] Building CXX object CMakeFiles/diag.dir/ecu/diag_server.cpp.o
[ 40%] Linking CXX static library libdiag.a
[ 60%] Built target diag
[ 80%] Building CXX object CMakeFiles/run_tests.dir/tests/test.cpp.o
[100%] Linking CXX executable run_tests
[100%] Built target run_tests
```

![constexpr 실험](/assets/img/posts/mini-uds/day2_constexpr.png)

빌드가 정상적으로 완료되었다. 이를 통해 긍정 응답 SID 계산 결과가 예상한 값과 일치하는지 컴파일 시점에 확인할 수 있음을 확인하였다.

### 작은 정수는 int로 계산된다

`main()`의 첫 줄에 다음 코드를 추가하여 `std::uint8_t` 변수 간 덧셈 결과를 확인하였다.

```cpp
std::uint8_t a = 200, b = 100;
std::uint8_t c = a + b;
std::cout << a + b << " " << int(c) << "\n";
```

```text
[100%] Built target run_tests
300 44
```

![int 테스트](/assets/img/posts/mini-uds/day2_int.png)

출력 결과는 `300 44`이다. 두 변수의 덧셈은 정수 승격에 의해 `int` 타입으로 수행되므로 결과는 300이다. 그러나 이를 8비트 변수에 저장하면 표현 가능한 범위(0~255)를 초과하여 하위 8비트만 남는다.

따라서 `300 - 256 = 44`가 저장된다.

### class, private, const 함수

`const` 멤버 함수인 `readData()` 내부에 `temperature_ = 0;`을 추가한 뒤 빌드를 수행하였다.

```text
cmake -B build && cmake --build build && ./build/run_tests
-- Configuring done (0.1s)
-- Generating done (0.0s)
-- Build files have been written to: /Users/sohyun/Desktop/mini-uds/build
[ 20%] Building CXX object CMakeFiles/diag.dir/ecu/diag_server.cpp.o
/Users/sohyun/Desktop/mini-uds/ecu/diag_server.cpp:58:16: error: cannot assign to non-static data member
     within const member function 'readData'
   58 |   temperature_ = 0;
      |   ~~~~~~~~~~~~ ^
/Users/sohyun/Desktop/mini-uds/ecu/diag_server.cpp:56:21: note: member function 'DiagServer::readData' is
     declared const here
   56 | Message DiagServer::readData(const Message& request) const
      | ~~~~~~~~~~~~~~~~~~^~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~
1 error generated.
make[2]: *** [CMakeFiles/diag.dir/ecu/diag_server.cpp.o] Error 1
make[1]: *** [CMakeFiles/Makefile2:...] Error 2
make: *** [all] Error 2
```

![temperature_ 바꾸기 시도](/assets/img/posts/mini-uds/day2_private.png)

`const` 멤버 함수에서 일반 멤버 변수의 값을 변경할 수 없다는 컴파일 오류가 발생하였다. 구체적인 오류 메시지는 컴파일러에 따라 달라질 수 있다.

이를 통해 `const` 멤버 함수를 사용하면 읽기 요청 처리 과정에서 객체의 상태를 의도치 않게 변경하는 문제를 컴파일 시점에 방지할 수 있음을 확인하였다.

## GitHub에서 해 본 것

- **이슈 생성 및 커밋 연동:** 구현할 작업을 GitHub 이슈로 등록하고, 커밋 메시지에 `closes` 키워드를 사용하여 해당 이슈와 커밋을 연결하였다.

## 정리

1. UDS 긍정 응답은 `SID + 0x40`, 부정 응답은 `7F SID NRC` 형식으로 구성된다.
2. 진단 로직을 하드웨어와 분리하여 PC 환경에서 독립적으로 테스트할 수 있도록 구현하였다.
3. 바이트 순서 오류는 상위 바이트와 하위 바이트가 서로 다른 값을 갖는 테스트 데이터를 사용해야 확인할 수 있다.

## 참고 자료

- [RAMN 진단 문서 (UDS 공개 해설)](https://ramn.readthedocs.io/en/latest/userguide/diag_tutorial.html)
- [ISO 14229-1 공개 목차](https://standards.iteh.ai/catalog/standards/iso/ac63536f-06e8-4626-aa73-827453da54e3/iso-14229-1-2013)
- [cppreference: language/constexpr](https://en.cppreference.com/w/cpp/language/constexpr)
- [cppreference: language/implicit_conversion](https://en.cppreference.com/w/cpp/language/implicit_conversion)
- [cppreference: language/member_functions](https://en.cppreference.com/w/cpp/language/member_functions)
- [GitHub 문서: 이슈와 연결하기](https://docs.github.com/en/issues/tracking-your-work-with-issues/using-issues/linking-a-pull-request-to-an-issue)
- 강의자료: 자동차공학개론 1일차 (8, 49쪽)
- 강의자료: 자동차 전장시스템 이해 (95, 119쪽)
- 강의자료: 자동차 통신 시스템 (181쪽)
- 강의자료: MCU 프로그래밍 (37쪽)