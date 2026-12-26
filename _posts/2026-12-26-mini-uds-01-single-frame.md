---
title: "[미니 UDS] 1. CAN 8바이트에 UDS 메시지 담기 (ISO-TP Single Frame)"
date: 2026-12-26 23:22:19 +0900
categories: [차량 SW, 프로젝트]
description: "UDS 메시지와 ISO-TP Single Frame 간 변환 기능(pack/unpack)을 C++17로 구현하고, 프레임 종류 및 길이 검사의 필요성을 테스트를 통해 검증한 기록"
tags: [차량 SW, UDS, CAN, ISO-TP, C++]
series: "7일 미니 UDS ECU"
---

## 오늘의 목표

STM32 MCU의 내부 온도를 CAN 통신을 통해 조회할 수 있는 소규모 진단 ECU를 7일 동안 구현한다. 첫날의 목표는 UDS 메시지를 CAN 데이터 필드에 담는 기능과 수신한 CAN 프레임에서 UDS 메시지를 추출하는 기능을 구현하는 것이다.

## 핵심 개념

Classical CAN 프레임의 데이터 필드는 최대 8바이트이다. 진단 메시지는 이보다 길 수 있으므로 ISO 15765-2(ISO-TP)는 메시지의 분할 및 재조립 방법을 정의한다.

Classical CAN의 Normal Addressing 방식에서는 7바이트 이하의 메시지를 하나의 Single Frame으로 전송할 수 있다. 첫 번째 바이트의 상위 4비트는 프레임 종류(0)를, 하위 4비트는 메시지 길이를 나타낸다.

```text
03 22 01 01 00 00 00 00
|  |  |---| |---------|
|  |   DID    Padding
|  SID (ReadDataByIdentifier)
PCI (종류 0, 길이 3)
```

## 공부한 개념

### CAN 데이터 프레임

CAN은 여러 전자제어기(ECU)가 공통 버스를 통해 데이터를 송수신하는 통신 방식이다. 일반적인 High-Speed CAN은 CAN_H와 CAN_L 두 신호선을 사용하며, 데이터를 전송하는 단위를 **데이터 프레임(Data Frame)**이라고 한다.

데이터 프레임은 시작(SOF), 중재 필드(Arbitration Field), 제어 필드(Control Field), 데이터 필드(Data Field), CRC, ACK, 끝(EOF)으로 구성된다.

애플리케이션 코드에서 주로 다루는 항목은 **CAN ID, 데이터 길이(DLC), 데이터(0~8바이트)**이며, 나머지 프레임 구성 및 통신 처리는 CAN 컨트롤러가 담당한다.

### 비트와 16진수

16진수 한 자리는 4비트에 해당한다. 예를 들어 `0x99`는 이진수로 `1001 1001`, 10진수로 153이다.

통신 데이터는 비트 단위로 각 필드의 의미가 정의되는 경우가 많으므로, 16진수로 표현하면 데이터 구조를 파악하기 용이하다.

`0x13 >> 4`의 결과는 1이며, `0x13 & 0x0F`의 결과는 3이다. 이처럼 비트 시프트(Shift)와 비트 마스킹(Masking)을 사용하여 한 바이트의 상위 4비트와 하위 4비트를 각각 추출할 수 있다.

### ISO-TP와 Single Frame

Classical CAN은 하나의 프레임에서 최대 8바이트의 데이터를 전송할 수 있지만, 진단 메시지는 이보다 길 수 있다. 이러한 메시지의 분할 및 재조립 규칙을 정의하는 전송 프로토콜이 **ISO-TP(ISO 15765-2)**이다.

Classical CAN의 Normal Addressing 방식에서는 7바이트 이하의 메시지를 하나의 **Single Frame(SF)**으로 전송한다. 첫 번째 바이트의 상위 4비트는 프레임 종류(0)를, 하위 4비트는 메시지 길이를 나타낸다.

7바이트를 초과하는 메시지를 전송하려면 First Frame(1), Consecutive Frame(2), Flow Control(3)을 사용해야 한다. 본 프로젝트에서는 Single Frame만 구현한다.

### 크기가 정해진 타입

`int`의 크기는 컴파일러 및 실행 환경에 따라 달라질 수 있다. 통신 데이터는 송신 측과 수신 측에서 동일한 크기로 해석해야 하므로, `std::uint8_t`, `std::int16_t`와 같은 고정 폭 정수 타입(Fixed-width Integer Type)을 사용한다.

`std::array<std::uint8_t, 8>`은 크기가 고정된 배열로, 원소를 저장하기 위한 별도의 동적 메모리 할당이 필요하지 않다. 따라서 메모리 사용량의 예측 가능성이 중요한 임베디드 환경에 적합하다.

### 셸 명령이 실행되는 방법

터미널(Terminal)은 사용자와 프로그램 간의 텍스트 입출력 인터페이스이며, **셸(Shell)**은 사용자가 입력한 명령을 해석하고 프로그램을 실행하는 역할을 한다.

`cmake --build build`에서 `cmake`는 실행할 명령, `--build`는 옵션, `build`는 빌드 대상 디렉터리를 의미한다.

셸은 외부 명령을 실행할 때 `PATH` 환경 변수에 등록된 디렉터리에서 실행 파일을 검색한다. 직접 빌드한 프로그램은 해당 경로에 등록되어 있지 않으므로 `./build/run_tests`와 같이 실행 파일의 경로를 명시한다.

`.`은 현재 디렉터리, `..`은 상위 디렉터리를 의미한다.

프로그램은 실행을 종료할 때 **종료 상태(Exit Status)**를 반환하며, 일반적으로 0은 정상 종료를 의미한다. `A && B`는 A가 성공적으로 종료된 경우에만 B를 실행하므로, 빌드가 실패하면 테스트를 실행하지 않도록 구성할 수 있다.

## 구현

### UDS 메시지 구조체

UDS 메시지는 크기가 고정된 `std::array`에 저장하도록 구현하였다. 동적 메모리 할당에 의존하지 않으므로 PC와 MCU 환경에서 공통으로 사용할 수 있는 구조로 구성하였다.

`common/uds.hpp`

```cpp
// UDS 메시지 하나. Single Frame에는 최대 7바이트가 들어간다.
struct Message {
    std::array<std::uint8_t, 7> data{};
    std::uint8_t size = 0;

    void add(std::uint8_t byte) {
        if (size < data.size()) {
            data[size] = byte;
            ++size;
        }
    }
};

CanData pack(const Message& message);
std::optional<Message> unpack(const CanData& frame, std::uint8_t frameLength);

}  // namespace uds
```

### 프레임을 메시지로 (unpack)

수신한 CAN 프레임에서 프레임 종류와 메시지 길이를 먼저 검사한다. Single Frame이 아니거나 길이가 유효하지 않은 경우 `std::nullopt`를 반환하여 메시지 추출에 실패했음을 나타낸다.

`common/uds.cpp`

```cpp
std::optional<Message> unpack(const CanData& frame, std::uint8_t frameLength) {
    const std::uint8_t type = frame[0] >> 4;
    const std::uint8_t length = frame[0] & 0x0F;

    if (type != 0) {
        return std::nullopt;    // Single Frame이 아님
    }
    if (length == 0 || length > 7 || frameLength < length + 1) {
        return std::nullopt;    // 길이가 잘못됨
    }

    Message message;
    for (std::uint8_t i = 0; i < length; ++i) {
        message.add(frame[i + 1]);
    }
    return message;
}

}  // namespace uds
```

## 코드에서 배운 C++

- **std::array와 C 배열:** `std::array`는 배열의 크기가 타입에 포함되므로 함수에 전달하더라도 크기 정보를 유지할 수 있다.
- **복사하지 않고 넘기기: const 참조:** `const Message&`는 객체를 복사하지 않고 참조로 전달하며, 해당 참조를 통한 객체의 변경을 제한한다.
- **값이 없을 수도 있음: std::optional:** `std::optional`은 유효한 값의 존재 여부를 타입 수준에서 표현하므로, 별도의 오류 코드 없이도 메시지 추출 실패를 나타낼 수 있다.

## 실행 결과

<!-- 확인 필요: 직접 실행한 결과로 바꾸세요 -->

```text
[통과] 메시지를 프레임으로
[통과] 프레임을 메시지로
[통과] First Frame은 무시
[통과] 길이 0은 무시
모든 테스트 통과
```

![test 실행 결과 (모두 통과)](/assets/img/posts/mini-uds/day_1_test_cpp.png)

## 문제 해결

### 검사 한 줄을 지우면 무슨 일이 생길까

프레임 종류 검사의 필요성을 확인하기 위해 해당 검사 로직을 의도적으로 제거한 뒤 테스트를 수행하였다.

- **증상:** 프레임 종류 검사 로직을 제거하자 First Frame(`0x13`)이 정상적인 Single Frame 메시지로 처리되었다.
- **원인:** 첫 번째 바이트 `0x13`의 상위 4비트인 1은 First Frame을 의미하며, 하위 4비트인 3은 전체 메시지 길이를 나타내는 12비트 필드의 일부이다. 프레임 종류를 검사하지 않으면 하위 4비트만을 메시지 길이로 해석하여 3바이트의 Single Frame으로 잘못 처리하게 된다.
- **해결:** `type != 0`인 경우 `std::nullopt`를 반환하는 검사 로직을 복원하였다. 외부에서 수신한 데이터를 해석하기 전에 프레임 종류와 길이의 유효성을 검사해야 한다.

```text
cmake -B build && cmake --build build && ./build/run_tests
-- Configuring done (0.1s)
-- Generating done (0.0s)
-- Build files have been written to: /Users/sohyun/Desktop/mini-uds/build
[ 25%] Building CXX object CMakeFiles/diag.dir/common/uds.cpp.o
/Users/sohyun/Desktop/mini-uds/common/uds.cpp:52:22: warning: unused variable 'type' [-Wunused-variable]
   52 |   const std::uint8_t type = frame[0] >> 4;      // 상위 4비트 꺼내기
      |                      ^~~~
1 warning generated.
[ 50%] Linking CXX static library libdiag.a
[ 50%] Built target diag
[ 75%] Building CXX object CMakeFiles/run_tests.dir/tests/test.cpp.o
[100%] Linking CXX executable run_tests
[100%] Built target run_tests
[통과] 메시지를 프레임으로
[통과] 프레임을 메시지로
[실패] First Frame은 무시
[통과] 길이 0은 무시
실패한 테스트가 있음
```

![프레임 종류 검사 제거 후 테스트 실패](/assets/img/posts/mini-uds/day1_today_problem.png)

## 바꿔 보며 확인한 것

### std::array와 C 배열

`CanData` 타입 정의 아래에 `static_assert(sizeof(CanData) == 9);`를 추가한 뒤 빌드를 수행하였다.

```text
cmake -B build && cmake --build build
-- Configuring done (0.0s)
-- Generating done (0.0s)
-- Build files have been written to: /Users/sohyun/Desktop/mini-uds/build
[ 25%] Building CXX object CMakeFiles/diag.dir/common/uds.cpp.o
In file included from /Users/sohyun/Desktop/mini-uds/common/uds.cpp:1:
/Users/sohyun/Desktop/mini-uds/common/uds.hpp:23:15: error: static assertion failed due to requirement
     'sizeof(std::array<unsigned char, 8>) == 9'
   23 | static_assert(sizeof(CanData) == 9);
      |               ^~~~~~~~~~~~~~~~~~~~
/Users/sohyun/Desktop/mini-uds/common/uds.hpp:23:31: note: expression evaluates to '8 == 9'
   23 | static_assert(sizeof(CanData) == 9);
      |               ~~~~~~~~~~~~~~~~^~~~
1 error generated.
make[2]: *** [CMakeFiles/diag.dir/common/uds.cpp.o] Error 1
make[1]: *** [CMakeFiles/diag.dir/all] Error 2
make: *** [all] Error 2
```

![std::array 크기에 대한 컴파일 타임 검증](/assets/img/posts/mini-uds/uds_hpp_candata_9.png)

`static assertion failed` 오류가 발생하여 빌드가 중단되었다. 비교 대상 값을 9에서 8로 변경하자 빌드에 성공하였다.

이를 통해 현재 빌드 환경에서 `CanData` 객체의 크기가 8바이트임을 확인하였다.

`static_assert`는 지정한 조건을 컴파일 시점에 검사하며, 조건을 충족하지 않으면 컴파일 오류를 발생시킨다.

### 복사하지 않고 넘기기: const 참조

`pack()` 함수의 첫 번째 줄에 `message.size = 0;`을 추가하여 `const` 참조로 전달받은 메시지의 변경을 시도하였다.

```text
cmake -B build && cmake --build build
-- Configuring done (0.0s)
-- Generating done (0.0s)
-- Build files have been written to: /Users/sohyun/Desktop/mini-uds/build
[ 25%] Building CXX object CMakeFiles/diag.dir/common/uds.cpp.o
/Users/sohyun/Desktop/mini-uds/common/uds.cpp:27:16: error: cannot assign to variable 'message' with
     const-qualified type 'const Message &'
   27 |   message.size = 0;
      |   ~~~~~~~~~~~~ ^
/Users/sohyun/Desktop/mini-uds/common/uds.cpp:16:29: note: variable 'message' declared const here
   16 | CanData pack(const Message& message)
      |              ~~~~~~~~~~~~~~~^~~~~~~
1 error generated.
make[2]: *** [CMakeFiles/diag.dir/common/uds.cpp.o] Error 1
make[1]: *** [CMakeFiles/diag.dir/all] Error 2
make: *** [all] Error 2
```

![const 참조를 통한 객체 변경 시 컴파일 오류](/assets/img/posts/mini-uds/uds_cpp_const_message_size.png)

`const`로 선언된 참조를 통해 객체를 변경할 수 없다는 컴파일 오류가 발생하였다. 구체적인 오류 메시지는 컴파일러에 따라 달라질 수 있다.

이를 통해 `const` 참조를 사용하면 불필요한 객체 복사를 방지하면서, 함수 내부에서 입력 메시지를 의도하지 않게 변경하는 문제를 컴파일 시점에 방지할 수 있음을 확인하였다.

### 값이 없을 수도 있음: std::optional

`testFrame()` 함수의 마지막에 `unpack(CanData{}, 8).value();`를 추가하여 값이 없는 `std::optional` 객체에 대한 접근을 시도하였다.

```text
cmake -B build && cmake --build build && ./build/run_tests
-- Configuring done (0.1s)
-- Generating done (0.0s)
-- Build files have been written to: /Users/sohyun/Desktop/mini-uds/build
[ 25%] Building CXX object CMakeFiles/diag.dir/common/uds.cpp.o
[ 50%] Linking CXX static library libdiag.a
[ 50%] Built target diag
[ 75%] Building CXX object CMakeFiles/run_tests.dir/tests/test.cpp.o
/Users/sohyun/Desktop/mini-uds/tests/test.cpp:43:3: warning: ignoring return value of function declared with
     'nodiscard' attribute [-Wunused-result]
   43 |   unpack(CanData{}, 8).value();
      |   ^~~~~~~~~~~~~~~~~~~~~~~~~~~
1 warning generated.
[100%] Linking CXX executable run_tests
[100%] Built target run_tests
[통과] 메시지를 프레임으로
[통과] 프레임을 메시지로
[통과] First Frame은 무시
[통과] 길이 0은 무시
libc++abi: terminating due to uncaught exception of type std::bad_optional_access: bad_optional_access
[1]    45399 abort      ./build/run_tests
```

![값이 없는 std::optional 접근 시 예외 발생](/assets/img/posts/mini-uds/test_cpp_unpack_optional.png)

`std::bad_optional_access` 예외가 발생하였으며, 해당 예외가 처리되지 않아 프로그램이 비정상 종료되었다.

`value()`는 객체에 유효한 값이 존재하지 않을 경우 예외를 발생시킨다. 반면 역참조 연산자(`*`)는 값의 존재 여부를 검사하지 않으므로, 값이 없는 객체에 사용하면 정의되지 않은 동작(Undefined Behavior)이 발생한다.

따라서 `std::optional` 객체에 접근하기 전에 값의 존재 여부를 확인해야 한다.

## 선택 과제: Doxygen 주석

헤더 파일에 선언된 함수의 역할, 입력 매개변수 및 반환값을 `@brief`, `@param`, `@return`을 사용하여 문서화하였다.

Doxygen 주석은 API 문서 생성에 활용되며, 컴파일러에서는 일반 주석으로 처리되므로 프로그램의 실행 동작에는 영향을 주지 않는다.

[Doxygen API 문서](https://hyun-devlog.github.io/mini-uds/index.html)

## GitHub에서 해 본 것

- **저장소 생성 및 코드 업로드:** GitHub 저장소를 생성하고 로컬 저장소의 첫 번째 커밋을 원격 저장소에 업로드하였다.

```text
git push -u origin main
Enumerating objects: 118, done.
Counting objects: 100% (118/118), done.
Delta compression using up to 8 threads
Compressing objects: 100% (115/115), done.
Writing objects: 100% (118/118), 480.44 KiB | 10.01 MiB/s, done.
Total 118 (delta 25), reused 0 (delta 0), pack-reused 0 (from 0)
remote: Resolving deltas: 100% (25/25), done.
To https://github.com/hyun-devlog/mini-uds.git
 * [new branch]      main -> main
branch 'main' set up to track 'origin/main'.
```

## 정리

1. Classical CAN의 Normal Addressing 방식에서 ISO-TP Single Frame은 첫 번째 바이트에 프레임 종류와 메시지 길이를 함께 저장한다.
2. 유효하지 않은 입력에 대한 메시지 추출 실패는 예외를 발생시키는 대신 `std::optional`의 빈 값(`std::nullopt`)으로 표현하였다.
3. 수신 데이터의 내용을 해석하기 전에 프레임 종류와 길이의 유효성을 검사해야 한다.

## 참고 자료

- [Linux 커널 문서: ISO 15765-2 (ISO-TP)](https://docs.kernel.org/networking/iso15765-2.html)
- [cppreference: container/array](https://en.cppreference.com/w/cpp/container/array)
- [cppreference: language/reference](https://en.cppreference.com/w/cpp/language/reference)
- [cppreference: utility/optional](https://en.cppreference.com/w/cpp/utility/optional)
- [GitHub 문서: 로컬 코드 올리기](https://docs.github.com/en/migrations/importing-source-code/using-the-command-line-to-import-source-code/adding-locally-hosted-code-to-github)
- 강의자료: 자동차 통신 시스템 (144, 175, 179쪽)
- 강의자료: MCU 프로그래밍 (37, 38쪽)
- 강의자료: 임베디드 시스템의 이해 1일차 (5쪽)
- 강의자료: 임베디드 Linux 1일차 오전 (슬라이드 10, 12, 13)