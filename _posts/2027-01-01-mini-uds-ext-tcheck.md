---
title: "[미니 UDS] 확장: 진단기의 입력값 및 응답 유효성 검증"
date: 2027-01-01 23:20:22 +0900
categories: [차량 SW, 프로젝트]
description: "진단기의 사용자 입력값과 ECU 응답에 대한 유효성 검사 및 예외 처리 구현"
tags: [차량 SW, UDS, CAN, C++]
series: "7일 미니 UDS ECU"
---

## 왜 만들었나

기존 진단기는 잘못된 사용자 입력값과 ECU 응답을 별도의 검증 없이 처리한다. `set-limit 20abc`는 20도로, `raw 1FF`는 `FF`로 처리하며, 온도 데이터가 누락된 응답 `62 01 01`은 0.0도로 표시한다. 외부에서 전달되는 데이터는 유효성을 검증한 후에만 사용하도록 변경한다.

## 배운 개념

문자열을 숫자로 변환할 때 전체 문자열이 처리되었는지 확인하는 방법, `std::from_chars`, 요청과 응답 간의 일치 여부 검증, 사용자 입력 오류와 통신 응답 오류에 대한 예외 처리 구분

## 구현

### 온도 입력값 검사

`tester/check.hpp`

~~~cpp
// 진단기 외부에서 전달되는 데이터의 유효성을 검사한다.
// CAN에 의존하지 않으므로 PC 환경에서 단위시험을 수행할 수 있다.
// 잘못된 사용자 입력은 invalid_argument, 잘못된 응답은 runtime_error 예외를 발생시킨다.
#pragma once

#include <charconv>
#include <cmath>
#include <cstdlib>
#include <stdexcept>
#include <string>

#include "../common/uds.hpp"

// "25.3"을 0.1도 단위의 정수 253으로 변환한다.
inline std::int16_t parseTemperature(const std::string& text) {
    char* end = nullptr;
    const double tenths = std::strtod(text.c_str(), &end) * 10.0;

    const bool onlyNumber = text.find_first_not_of("0123456789.+-") == std::string::npos;
    if (text.empty() || !onlyNumber || *end != '\0') {    // 전체 문자열을 변환하지 못한 경우
        throw std::invalid_argument("온도가 숫자가 아닙니다: " + text);
    }
    if (!(tenths >= -32768.0 && tenths <= 32767.0)) {
        throw std::invalid_argument("온도가 너무 크거나 작습니다: " + text);
    }
    return static_cast<std::int16_t>(std::lround(tenths));
}
~~~

### 16진수 1바이트 검사

`tester/check.hpp`

~~~cpp
// "FF"를 1바이트 정수로 변환한다.
// 00~FF 범위를 벗어난 값은 절삭하지 않고 거부한다.
inline std::uint8_t parseHexByte(const std::string& text) {
    const char* last = text.data() + text.size();
    std::uint8_t value = 0;

    const auto result = std::from_chars(text.data(), last, value, 16);
    if (result.ec != std::errc{} || result.ptr != last) {
        throw std::invalid_argument("00~FF의 16진수가 아닙니다: " + text);
    }
    return value;
}
~~~

### 명령별 인자 개수 검사

`tester/check.hpp`

~~~cpp
// count는 명령 뒤에 전달된 인자의 개수이다.
inline void checkValueCount(const std::string& command, int count) {
    if (command == "raw") {
        if (count < 1 || count > 7) {
            throw std::invalid_argument("raw 뒤에는 1~7바이트를 적어야 합니다");
        }
    } else if (command == "set-limit") {
        if (count != 1) {
            throw std::invalid_argument("set-limit 뒤에는 온도 하나를 적어야 합니다");
        }
    } else if (count != 0) {
        throw std::invalid_argument("값을 받지 않거나 없는 명령입니다: " + command);
    }
}
~~~

### 요청과 응답 간의 일치 여부 검사

`tester/check.hpp`

~~~cpp
inline void requireResponse(bool ok, const char* reason) {
    if (!ok) {
        throw std::runtime_error(reason);
    }
}

inline void checkResponse(const uds::Message& request, const uds::Message& response) {
    const std::uint8_t service = request.data[0];

    if (response.data[0] == uds::kNegativeResponse) {
        requireResponse(response.size == 3 && response.data[1] == service, "요청과 맞지 않는 거절 응답입니다");
        return;
    }
    requireResponse(response.data[0] == static_cast<std::uint8_t>(service + uds::kPositiveOffset),
                    "다른 서비스의 응답입니다");

    if (service == uds::kReadData || service == uds::kWriteData) {
        const std::uint16_t did = request.get16(1);
        requireResponse(response.size >= 3 && response.get16(1) == did, "다른 DID의 응답입니다");
        if (service == uds::kReadData && did == uds::kDidTemperature) {
            requireResponse(response.size == 5, "온도 응답의 길이가 틀립니다");
        }
    }
    if (service == uds::kReadDtc && request.data[1] == 0x02) {
        requireResponse(response.data[1] == 0x02 && (response.size == 3 || response.size == 7),
                        "고장 응답의 모양이 틀립니다");
    }
}
~~~

### 테스트에 검사 모듈 포함

`tests/test.cpp`

~~~cpp
#include "../tester/check.hpp"
~~~

### 테스트

`tests/test.cpp`

~~~cpp
// 함수 실행 중 예외가 발생하면 true를 반환한다.
template <typename Function>
bool rejects(Function function) {
    try {
        function();
    } catch (const std::exception&) {
        return true;
    }
    return false;
}

void testTesterInput() {
    check("온도 읽기", parseTemperature("20") == 200 && parseTemperature("-5.5") == -55);
    check("둘째 자리는 반올림", parseTemperature("20.59") == 206);
    bool ok = true;
    for (const char* text : {"", "abc", "20abc", "20 ", "1.2.3", "0x14", "nan", "5000"}) {
        ok = ok && rejects([&] { parseTemperature(text); });
    }
    check("잘못된 온도는 모두 거절", ok);

    check("16진수 읽기", parseHexByte("22") == 0x22 && parseHexByte("ff") == 0xFF);
    ok = true;
    for (const char* text : {"", "22zz", "1FF", "-1", "0x22"}) {
        ok = ok && rejects([&] { parseHexByte(text); });
    }
    check("잘못된 16진수는 모두 거절", ok);

    check("값의 개수", !rejects([] { checkValueCount("temp", 0); }) &&
                       !rejects([] { checkValueCount("raw", 7); }) &&
                       rejects([] { checkValueCount("temp", 1); }) &&
                       rejects([] { checkValueCount("set-limit", 0); }) &&
                       rejects([] { checkValueCount("raw", 8); }));
}

void testTesterResponse() {
    const Message temp = bytes({0x22, 0x01, 0x01});
    const auto bad = [&](const Message& response) {
        return rejects([&] { checkResponse(temp, response); });
    };

    check("맞는 응답", !bad(bytes({0x62, 0x01, 0x01, 0x00, 0xFD})));
    check("맞는 거절 응답", !bad(bytes({0x7F, 0x22, 0x31})));
    check("온도가 빠진 응답", bad(bytes({0x62, 0x01, 0x01})));
    check("다른 DID의 응답", bad(bytes({0x62, 0x01, 0x02, 0x00, 0xFD})));
    check("다른 서비스의 응답", bad(bytes({0x54})));
    check("다른 요청의 거절", bad(bytes({0x7F, 0x19, 0x12})));
    check("고장 응답이 잘림", rejects([] {
        checkResponse(bytes({0x19, 0x02, 0x09}), bytes({0x59, 0x02, 0x09, 0x06}));
    }));
}
~~~

### 테스트 실행 목록에 추가

`tests/test.cpp`

~~~cpp
testTesterInput();
testTesterResponse();
~~~

### 진단기에 검사 모듈 포함

`tester/main.cpp`

~~~cpp
#include "check.hpp"
~~~

### 인자 개수 사전 검사

`tester/main.cpp`

~~~cpp
checkValueCount(command, argc - 3);
~~~

### set-limit 명령 수정

`tester/main.cpp`

~~~cpp
request.add(kWriteData);
request.add16(kDidLimit);
request.add16(static_cast<std::uint16_t>(parseTemperature(argv[3])));
~~~

### raw 명령 수정

`tester/main.cpp`

~~~cpp
request.add(parseHexByte(argv[i]));
~~~

### 응답 해석 전 유효성 검사

`tester/main.cpp`

~~~cpp
checkResponse(request, *response);
~~~

### 입력 오류 메시지 출력

`tester/main.cpp`

~~~cpp
} catch (const std::logic_error& error) {
    std::cerr << "명령이나 값을 확인하세요: " << error.what() << "\n";
~~~

## 실행 결과

<!-- 확인 필요: 직접 실행한 결과를 넣으세요 -->

![실행 결과](/assets/img/posts/mini-uds/15_result.png)

![실행 결과](/assets/img/posts/mini-uds/15_result_2.png)

검증 기준은 다음과 같다.

- Day 7까지 작성한 테스트 19개에 입력값 및 응답 검증 테스트 13개를 추가하여 전체 32개 테스트가 통과하는지 확인한다.
- 1번의 네 가지 잘못된 명령에 대해 오류 원인과 사용법이 출력되며, `요청:` 메시지는 출력되지 않는지 확인한다. 이는 CAN 요청을 전송하기 전에 잘못된 입력이 거부되었음을 의미한다.
- 2번에서 0.0도 대신 오류 메시지가 출력되는지 확인한다. `checkResponse()` 호출을 일시적으로 제거하면 기존과 같이 0.0도가 출력되는지도 확인한다.
- 진단기에서 온도 입력값을 검증하더라도 ECU의 범위 검사(`-40.0~125.0도`)를 유지해야 하는 이유를 설명할 수 있다. `cansend`와 같이 진단기의 유효성 검사 로직을 거치지 않고 요청을 전송하는 경로가 존재하기 때문이다.

## GitHub에서 해 본 것

- **CodeQL을 활용한 코드 보안 분석:** CodeQL 검사를 활성화하고 정적 분석 결과를 개별적으로 확인하였다.

![GitHub CodeQL 검사 결과](/assets/img/posts/mini-uds/15_github_codeql_1.png)

![GitHub CodeQL 검사 결과](/assets/img/posts/mini-uds/15_github_codeql_2.png)

![GitHub CodeQL 검사 결과](/assets/img/posts/mini-uds/15_github_codeql_3.png)

![GitHub CodeQL 검사 결과](/assets/img/posts/mini-uds/15_github_codeql_4.png)

## 참고 자료

- [Pull Request](https://github.com/hyun-devlog/mini-uds/pull/6)
- [RAMN 진단 문서 (UDS 공개 해설)](https://ramn.readthedocs.io/en/latest/userguide/diag_tutorial.html)
- [cppreference: std::from_chars](https://en.cppreference.com/w/cpp/utility/from_chars)
- [cppreference: std::strtod](https://en.cppreference.com/w/cpp/string/byte/strtof)
- [GitHub 문서: Code scanning 기본 설정](https://docs.github.com/en/code-security/how-tos/find-and-fix-code-vulnerabilities/configure-code-scanning/configure-code-scanning)