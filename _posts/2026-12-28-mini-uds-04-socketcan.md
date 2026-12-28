---
title: "[미니 UDS] 4. SocketCAN 기반 가상 ECU 구현과 CAN ID 필터링"
date: 2026-12-28 21:38:56 +0900
categories: [차량 SW, 프로젝트]
description: "Linux SocketCAN을 RAII 기반 클래스로 구현하여 가상 ECU를 구성하고, CAN ID 필터의 마스크 설정에 따른 수신 동작을 검증한 기록"
tags: [차량 SW, CAN, SocketCAN, Linux, RAII, C++]
series: "7일 미니 UDS ECU"
---

## 오늘의 목표

PC 환경에서 검증한 진단 로직을 CAN 프레임 송수신 기능과 연동한다. 실제 보드 없이도 진단 통신을 검증할 수 있도록 가상 CAN 인터페이스(`vcan0`)에서 동작하는 가상 ECU를 구현한다.

## 핵심 개념

CAN 프레임에는 별도의 수신자 주소가 없다. 모든 노드가 버스에 전송된 프레임을 수신하고, 필요한 ID를 선택적으로 처리한다. SocketCAN의 수신 필터 조건은 다음과 같다.

```text
(수신 ID & 마스크) == (기준 ID & 마스크)
```

| 기준 ID | 마스크 | 통과하는 ID |
|---|---|---|
| `0x7E0` | `0x7FF` | `0x7E0` |
| `0x7E0` | `0x7F0` | `0x7E0`~`0x7EF` |
| `0x7E0` | `0x700` | `0x700`~`0x7FF` |

## 공부한 개념

### 수신 노드 중심의 통신

CAN에는 별도의 수신자 주소가 없다. 송신 노드는 데이터의 의미를 나타내는 **ID(Identifier)**를 프레임에 포함하여 전송하고, 모든 노드는 버스에 전송된 프레임을 수신한다. 각 노드가 필요한 ID의 프레임만 선택적으로 수신하는 것을 **수신 필터링(Receive Filtering)**이라고 한다.

진단 통신에서는 CAN ID별 역할을 사전에 정의한다. 이 프로젝트에서는 `0x7E0`을 ECU의 진단 요청 ID로, `0x7E8`을 진단 응답 ID로 사용한다.

### 필터와 마스크

`(수신 ID & 마스크) == (기준 ID & 마스크)` 조건을 만족하면 프레임이 필터를 통과한다. 마스크에서 값이 1인 비트는 비교 대상이며, 0인 비트는 비교 대상에서 제외된다.

기준 ID가 `0x7E0`일 때 마스크를 `0x7FF`로 설정하면 `0x7E0`만 통과하고, `0x7F0`으로 설정하면 `0x7E0`~`0x7EF`에 해당하는 16개의 ID가 통과한다. STM32에서는 CAN 컨트롤러의 하드웨어 필터가, SocketCAN에서는 Linux 커널이 필터링을 수행한다.

### 우선순위와 중재

두 노드가 동시에 프레임을 전송하면 ID를 비트 단위로 비교하여 버스 사용 권한을 결정한다. 0은 우성 비트(dominant), 1은 열성 비트(recessive)이며, 열성 비트를 송신한 노드가 버스에서 우성 비트를 감지하면 송신을 중단하고 중재에서 물러난다.

따라서 동일한 프레임 형식에서는 **ID 값이 작을수록 우선순위가 높다.** 진단 요청 ID인 `0x7E0`은 상대적으로 큰 값을 사용하므로, 더 작은 ID를 사용하는 제어 메시지에 중재 우선권을 양보한다. 중재에서 승리한 프레임은 손상 없이 전송을 계속한다.

### SocketCAN

Linux는 CAN 장치를 네트워크 인터페이스로 관리한다. 일반적인 소켓 통신과 동일하게 `socket → bind → read/write` 순서로 통신을 수행한다.

`vcan0`은 실제 CAN 하드웨어 없이 사용할 수 있는 가상 CAN 인터페이스이다. 실제 CAN 인터페이스가 구성되어 있다면 코드 변경 없이 인터페이스 이름을 `can0`으로 변경하여 실제 버스에서 동작시킬 수 있다. 강의에서 사용한 `cansend`와 `candump`도 SocketCAN 기반 도구이다.

### 파일 디스크립터와 시스템 호출

사용자 공간의 프로그램은 일반적으로 하드웨어 장치에 직접 접근하지 않는다. `open`, `read`, `write` 등의 **시스템 호출(System Call)**을 통해 커널에 작업을 요청하며, 커널은 접근 권한을 확인하고 관련 드라이버를 통해 작업을 처리한다.

`socket()`이 반환하는 정수는 **파일 디스크립터(File Descriptor)**이다. `CanSocket` 클래스의 `socket_`은 해당 소켓의 파일 디스크립터를 저장하며, `read(socket_, ...)`와 같이 시스템 호출의 대상 소켓을 지정하는 데 사용한다.

일반적으로 파일 디스크립터 0, 1, 2는 각각 표준 입력, 표준 출력, 표준 오류에 할당된다. 사용이 종료된 파일 디스크립터는 `close()`로 해제해야 하므로, 클래스의 소멸자에서 이를 처리한다.

### systemd를 이용한 can0 자동 활성화

`ip link set can0 up` 명령으로 활성화한 인터페이스 설정은 재부팅 시 유지되지 않는다. **systemd** 서비스로 등록하면 장치가 나타날 때 자동으로 인터페이스를 활성화할 수 있다. 이는 블로그의 개념 노트 10에서 구성한 방식이다.

`Wants`와 `Requires`는 **서비스 간 의존 관계**를 정의하고, `After`와 `Before`는 **서비스 간 실행 순서**를 정의한다. `After`만 설정하면 대상 서비스가 자동으로 시작되지는 않는다.

또한 `start`는 서비스를 즉시 실행하는 명령이며, `enable`은 자동 시작을 설정하는 명령이다. 두 명령은 서로 다른 역할을 수행한다.

## 구현

### CanSocket 클래스 선언

소켓의 생성과 해제를 객체의 생명주기에 연계하도록 클래스를 구현하였다. 생성자에서 소켓을 열고 소멸자에서 닫으며, 동일한 소켓이 중복 해제되지 않도록 복사 생성자와 복사 대입 연산자를 삭제하였다.

`tester/can_socket.hpp`

```cpp
// Linux SocketCAN을 감싼 클래스. 만들 때 열리고 사라질 때 닫힌다.
#pragma once

#include <optional>
#include <string>

#include "../common/uds.hpp"

class CanSocket {
public:
    CanSocket(const std::string& name, std::uint16_t receiveId, int timeoutMs);
    ~CanSocket();

    CanSocket(const CanSocket&) = delete;
    CanSocket& operator=(const CanSocket&) = delete;

    void send(std::uint16_t id, const uds::Message& message);
    std::optional<uds::Message> receive();

private:
    int socket_ = -1;
};
```

### 필터와 수신 타임아웃 설정

11비트 ID가 모두 일치하는 표준 데이터 프레임만 수신하도록 필터를 설정하였다. 또한 수신 대기 시간을 제한하기 위해 소켓의 수신 타임아웃을 설정하였다.

`tester/can_socket.cpp`

```cpp
    can_filter filter{};
    filter.can_id = receiveId;
    filter.can_mask = CAN_SFF_MASK | CAN_EFF_FLAG | CAN_RTR_FLAG;

    timeval timeout{};
    timeout.tv_sec = timeoutMs / 1000;
    timeout.tv_usec = (timeoutMs % 1000) * 1000;

    sockaddr_can address{};
    address.can_family = AF_CAN;
    address.can_ifindex = static_cast<int>(index);

    const bool ok =
        setsockopt(socket_, SOL_CAN_RAW, CAN_RAW_FILTER, &filter, sizeof(filter)) == 0 &&
        setsockopt(socket_, SOL_SOCKET, SO_RCVTIMEO, &timeout, sizeof(timeout)) == 0 &&
        bind(socket_, reinterpret_cast<sockaddr*>(&address), sizeof(address)) == 0;
    if (!ok) {
        close(socket_);
        throw std::runtime_error("CAN 소켓 설정에 실패했습니다");
    }
}
```

## 코드에서 배운 C++

- **RAII와 복사 금지:** 자원의 생명주기를 객체의 생명주기와 연계하고, 소멸자에서 자원을 해제한다. 복사를 금지하여 동일한 자원이 중복 해제되는 것을 방지한다.
- **생성자에서의 예외 처리:** 생성자에서 예외가 발생하여 객체의 생성이 완료되지 않으면 해당 객체의 소멸자는 호출되지 않는다.
- **auto와 if 문 내부의 변수:** `if (const auto x = ...)`와 같이 변수를 선언하면 타입을 자동으로 추론하고, 변수의 유효 범위를 해당 조건문으로 제한할 수 있다.

## 실행 결과

<!-- 확인 필요: 직접 실행한 결과로 바꾸세요 -->
```text
  vcan0  7E0   [8]  03 22 01 01 00 00 00 00
  vcan0  7E8   [8]  05 62 01 01 01 2C 00 00
```

![실행 결과](/assets/img/posts/mini-uds/day4_result.png)

## 문제 해결

### 수신 필터 범위 확장에 따른 의도하지 않은 응답

수신 필터의 동작 원리를 확인하기 위해 마스크 설정을 의도적으로 변경하였다.

- **증상:** 마스크를 `0x700`으로 변경하자 다른 ECU의 요청 ID인 `0x7E1`로 전송한 요청에도 가상 ECU가 응답하였다.
- **원인:** 마스크에서 값이 1인 비트만 비교한다. `0x700`은 상위 3비트만 비교하므로 `0x700`~`0x7FF` 범위의 모든 ID가 필터를 통과한다.
- **해결:** `CAN_SFF_MASK`를 사용하여 11비트 ID를 모두 비교하도록 복원하였다. 이후 `0x7E1`로 전송한 요청에는 응답하지 않는 것을 확인하였다.

```text
터미널 #2
user@canpi:~/mini-uds $ candump vcan0
  vcan0  7E1   [8]  03 22 01 01 00 00 00 00
  vcan0  7E8   [8]  05 62 01 01 01 2C 00 00

터미널 #3
user@canpi:~/mini-uds $ cansend vcan0 7E1#0322010100000000
```

![mask 값 변경](/assets/img/posts/mini-uds/day4_change_mask.png)

## 바꿔 보며 확인한 것

### RAII와 복사 금지

`CanSocket copy = can;`을 추가하여 객체의 복사를 시도하였다.

```text
user@canpi:~/mini-uds $ cmake -B build && cmake --build build
-- Configuring done (0.0s)
-- Generating done (0.0s)
-- Build files have been written to: /home/user/mini-uds/build
[ 37%] Built target diag
[ 62%] Built target run_tests
[ 75%] Building CXX object CMakeFiles/ecu_sim.dir/ecu/sim_main.cpp.o
/home/user/mini-uds/ecu/sim_main.cpp: In function ‘int main(int, char**)’:
/home/user/mini-uds/ecu/sim_main.cpp:25:22: error: use of deleted function ‘CanSocket::CanSocket(const CanSocket&)’
   25 |     CanSocket copy = can;
      |                      ^~~
In file included from /home/user/mini-uds/ecu/sim_main.cpp:4:
/home/user/mini-uds/ecu/../tester/can_socket.hpp:53:3: note: declared here
   53 |   CanSocket(const CanSocket&) = delete;  // = delete 로 막아둔 것
      |   ^~~~~~~~~
/home/user/mini-uds/ecu/sim_main.cpp:25:22: note: use ‘-fdiagnostics-all-candidates’ to display considered candidates
   25 |     CanSocket copy = can;
      |                      ^~~
gmake[2]: *** [CMakeFiles/ecu_sim.dir/build.make:79: CMakeFiles/ecu_sim.dir/ecu/sim_main.cpp.o] Error 1
gmake[1]: *** [CMakeFiles/Makefile2:157: CMakeFiles/ecu_sim.dir/all] Error 2
gmake: *** [Makefile:91: all] Error 2
```

![raii 복사 금지](/assets/img/posts/mini-uds/day4_raii_1.png)

`use of deleted function` 컴파일 오류가 발생하였다. 복사 생성자를 삭제함으로써 실행 중 발생할 수 있는 자원의 중복 해제 문제를 컴파일 단계에서 방지할 수 있음을 확인하였다.

### 생성자에서 예외가 발생하는 경우

생성자에서 예외를 발생시키는 간단한 프로그램을 작성하여 소멸자의 호출 여부를 확인하였다.

```cpp
#include <iostream>

struct Door {
    Door() {
        std::cout << "열기\n";
        throw 1;
    }
    ~Door() { std::cout << "닫기\n"; }
};

int main() {
    try {
        Door door;
    } catch (int) {
        std::cout << "실패\n";
    }
}
```

```text
g++ a.cpp && ./a.out
열기
실패
```

![소멸자 안만들었을 때](/assets/img/posts/mini-uds/day4_raii_2.png)

`열기`와 `실패`만 출력되고 `닫기`는 출력되지 않았다. 생성자에서 예외가 발생하여 객체의 생성이 완료되지 않으면 해당 객체의 소멸자가 호출되지 않음을 확인하였다.

### auto와 if 문 내부의 변수

`if` 문에서 선언한 `request`를 조건문 외부에서 참조하도록 코드를 변경하였다.

```text
user@canpi:~/mini-uds $ cmake -B build && cmake --build build
-- Configuring done (0.0s)
-- Generating done (0.0s)
-- Build files have been written to: /home/user/mini-uds/build
[ 37%] Built target diag
[ 62%] Built target run_tests
[ 75%] Building CXX object CMakeFiles/ecu_sim.dir/ecu/sim_main.cpp.o
/home/user/mini-uds/ecu/sim_main.cpp: In function ‘int main(int, char**)’:
/home/user/mini-uds/ecu/sim_main.cpp:20:3: error: ‘can’ was not declared in this scope; did you mean ‘scanf’?
   20 |   can.send(uds::kResponseId, *request);
      |   ^~~
      |   scanf
/home/user/mini-uds/ecu/sim_main.cpp:20:31: error: ‘request’ was not declared in this scope
   20 |   can.send(uds::kResponseId, *request);
      |                               ^~~~~~~
gmake[2]: *** [CMakeFiles/ecu_sim.dir/build.make:79: CMakeFiles/ecu_sim.dir/ecu/sim_main.cpp.o] Error 1
gmake[1]: *** [CMakeFiles/Makefile2:157: CMakeFiles/ecu_sim.dir/all] Error 2
gmake: *** [Makefile:91: all] Error 2
```

![선언 안 된 request](/assets/img/posts/mini-uds/day4_request.png)

`request`가 해당 범위에 선언되지 않았다는 컴파일 오류가 발생하였다. `if` 문에서 선언한 변수의 유효 범위(Scope)는 해당 조건문으로 제한되므로 외부에서 참조할 수 없다.

## GitHub에서 해 본 것

- **GitHub Actions 기반 빌드 및 테스트 자동화:** 코드 변경 사항을 저장소에 반영할 때마다 GitHub Actions를 통해 빌드와 테스트가 자동으로 수행되도록 구성하였다.

## 정리

1. CAN은 수신 노드가 프레임의 ID를 기준으로 필요한 데이터를 선택적으로 처리하는 통신 방식이다.
2. 마스크에서 값이 0인 비트는 비교 대상에서 제외되므로, 필터 범위를 넓게 설정하면 의도하지 않은 요청까지 수신할 수 있다.
3. CAN 인터페이스 이름을 인자로 전달하여 `vcan0`과 `can0` 환경에서 동일한 통신 코드를 사용할 수 있다.

## 참고 자료

- [Linux 커널 문서: SocketCAN](https://docs.kernel.org/networking/can.html)
- [cppreference: language/raii](https://en.cppreference.com/w/cpp/language/raii)
- [cppreference: language/if](https://en.cppreference.com/w/cpp/language/if)
- [GitHub 문서: Actions 빠른 시작](https://docs.github.com/en/actions/get-started/quickstart)
- 강의자료: 자동차 통신 시스템 (67, 78, 80, 142, 155, 156, 289, 290, 389, 390, 446쪽)
- 강의자료: 임베디드 Linux 1일차 오전 (슬라이드 4, 5, 14)
- 강의자료: 임베디드 Linux 2일차 오후 (슬라이드 2, 15, 16, 17)