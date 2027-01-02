---
title: "[미니 UDS] 확장: 8바이트 이상의 메시지 분할 및 재조립 (ISO-TP)"
date: 2027-01-02 15:01:29 +0900
categories: [차량 SW, 프로젝트]
description: "하나의 CAN 프레임에 담을 수 없는 UDS 메시지를 ISO-TP로 분할하고 재조립하는 과정 정리"
tags: [차량 SW, UDS, CAN, C++]
series: "7일 미니 UDS ECU"
---

## 왜 만들었나

하나의 CAN 프레임에는 최대 8바이트의 데이터를 담을 수 있으며, 이 중 1바이트는 ISO-TP PCI에 사용된다. 따라서 Single Frame으로 전송할 수 있는 UDS 메시지는 최대 7바이트이다.

17자리 차대번호(VIN)를 읽으려면 20바이트의 응답 데이터를 여러 CAN 프레임으로 분할하고, 수신 측에서 이를 다시 재조립해야 한다.

## 배운 개념

First Frame, Consecutive Frame, Flow Control, 상태 머신, `std::vector`, `enum class`

### 왜 나누어야 할까

일반 CAN 프레임에는 최대 8바이트의 데이터가 들어간다. 하지만 UDS 메시지는 이보다 훨씬 클 수 있다.

**ISO-TP**는 UDS와 CAN 사이에서 긴 메시지를 여러 프레임으로 분할하고 재조립하는 전송 계층이다. 이를 통해 UDS 서비스는 CAN 프레임의 크기에 직접 의존하지 않고 메시지를 처리할 수 있다.

### 프레임 네 가지

첫 번째 바이트의 상위 4비트로 프레임 유형을 구분한다.

- `0` **Single Frame(SF)**: 7바이트 이하의 메시지를 한 번에 전송한다.
- `1` **First Frame(FF)**: 전체 메시지 길이(12비트)와 처음 6바이트의 데이터를 전송한다.
- `2` **Consecutive Frame(CF)**: 순서 번호와 다음 7바이트의 데이터를 전송한다.
- `3` **Flow Control(FC)**: 수신 측이 송신 측에 전송 가능 여부와 전송 조건을 전달한다.

### Flow Control이 필요한 이유

수신 측의 처리 속도나 버퍼 크기는 송신 측과 다를 수 있다. 따라서 First Frame을 수신한 측은 Flow Control을 통해 이후 데이터의 전송 조건을 결정한다.

Flow Control에는 다음 세 가지 정보가 포함된다.

- **Flow Status(FS)**: 계속 전송(Continue To Send), 대기(Wait), 넘침(Overflow)
- **Block Size(BS)**: Flow Control을 다시 요청하기 전까지 전송할 Consecutive Frame의 개수
- **STmin**: Consecutive Frame 사이에 유지해야 하는 최소 전송 간격

`30 00 00`은 계속 전송을 허용하고, Block Size와 STmin을 모두 0으로 설정한 Flow Control 프레임이다.

### 순서 번호

Consecutive Frame의 순서 번호(SN)는 1부터 시작하며, 15 다음에는 0으로 돌아간다.

수신 측은 예상한 순서 번호와 실제 수신한 순서 번호를 비교한다. 번호가 일치하지 않으면 프레임 누락이나 순서 오류가 발생한 것으로 판단하고, 해당 메시지 전체를 폐기한다.

## 구현

### 나누기와 합치기 선언

`common/isotp.hpp`

~~~~cpp
// 한 프레임에 들어가지 않는 메시지를 분할하고 재조립한다(ISO-TP).
#pragma once

#include <cstddef>
#include <cstdint>
#include <vector>

#include "uds.hpp"

namespace uds {

using LongMessage = std::vector<std::uint8_t>;

// 수신 측이 보내는 신호: 계속 전송, 제한 없음, 전송 간격 0
constexpr CanData kFlowControl = {0x30, 0x00, 0x00};

// 메시지를 CAN 프레임으로 분할한다. 1~4095바이트가 아니면 빈 목록을 반환한다.
std::vector<CanData> split(const LongMessage& message);

// 수신한 프레임을 하나씩 전달하면 하나의 메시지로 재조립한다.
class Joiner {
public:
    enum class State { Waiting, Receiving, Done, Failed };

    State add(const CanData& frame);
    const LongMessage& message() const { return message_; }

private:
    State state_ = State::Waiting;
    std::size_t total_ = 0;
    std::uint8_t next_ = 1;
    LongMessage message_;
};

}  // namespace uds
~~~~

### 프레임으로 나누기

`common/isotp.cpp`

~~~~cpp
#include "isotp.hpp"

#include <algorithm>

namespace uds {

std::vector<CanData> split(const LongMessage& message) {
    const std::size_t size = message.size();
    if (size == 0 || size > 4095) {
        return {};
    }

    CanData first{};
    if (size <= 7) {
        first[0] = static_cast<std::uint8_t>(size);
        std::copy(message.begin(), message.end(), first.begin() + 1);
        return {first};
    }

    first[0] = static_cast<std::uint8_t>(0x10 | (size >> 8));
    first[1] = static_cast<std::uint8_t>(size & 0xFF);
    std::copy(message.begin(), message.begin() + 6, first.begin() + 2);
    std::vector<CanData> frames = {first};

    std::uint8_t number = 1;
    for (std::size_t sent = 6; sent < size; sent += 7) {
        CanData frame{};
        frame[0] = 0x20 | number;
        const std::size_t count = std::min<std::size_t>(7, size - sent);
        std::copy_n(message.begin() + sent, count, frame.begin() + 1);
        frames.push_back(frame);
        number = (number + 1) & 0x0F;
    }
    return frames;
}
~~~~

### 다시 합치기

`common/isotp.cpp`

~~~~cpp
Joiner::State Joiner::add(const CanData& frame) {
    const std::uint8_t type = frame[0] >> 4;

    if (type == 0 && state_ == State::Waiting) {
        const auto single = unpack(frame, 8);
        if (!single) {
            return state_ = State::Failed;
        }
        message_.assign(single->data.begin(), single->data.begin() + single->size);
        return state_ = State::Done;
    }

    if (type == 1 && state_ == State::Waiting) {
        total_ = (static_cast<std::size_t>(frame[0] & 0x0F) << 8) | frame[1];
        if (total_ < 8) {
            return state_ = State::Failed;
        }
        message_.assign(frame.begin() + 2, frame.end());
        return state_ = State::Receiving;
    }

    if (type == 2 && state_ == State::Receiving && (frame[0] & 0x0F) == next_) {
        const std::size_t count = std::min<std::size_t>(7, total_ - message_.size());
        message_.insert(message_.end(), frame.begin() + 1, frame.begin() + 1 + count);
        next_ = (next_ + 1) & 0x0F;
        return state_ = (message_.size() == total_) ? State::Done : State::Receiving;
    }

    return state_ = State::Failed;
}

}  // namespace uds
~~~~

### 빌드에 추가

`CMakeLists.txt`

~~~~cmake
target_sources(diag PRIVATE common/isotp.cpp)
if(CMAKE_SYSTEM_NAME STREQUAL "Linux" AND EXISTS ${CMAKE_SOURCE_DIR}/tester/vin_main.cpp)
    add_executable(read_vin tester/vin_main.cpp tester/can_socket.cpp)
    target_link_libraries(read_vin diag)
endif()
~~~~

### PC 테스트

`tests/test.cpp`

~~~~cpp
LongMessage join(const std::vector<CanData>& frames, Joiner::State& state) {
    Joiner joiner;
    for (const CanData& frame : frames) {
        state = joiner.add(frame);
    }
    return joiner.message();
}

void testLongMessage() {
    check("7바이트는 한 프레임", split(LongMessage(7)).size() == 1);
    check("8바이트는 두 프레임", split(LongMessage(8)).size() == 2);

    LongMessage message;
    for (int i = 0; i < 200; ++i) {
        message.push_back(static_cast<std::uint8_t>(i));
    }
    auto frames = split(message);
    check("첫 프레임에 전체 길이", frames[0][0] == 0x10 && frames[0][1] == 200);

    auto state = Joiner::State::Waiting;
    const bool same = join(frames, state) == message;
    check("200바이트를 나누고 합치기", same && state == Joiner::State::Done);

    frames.erase(frames.begin() + 2);
    join(frames, state);
    check("프레임이 빠지면 실패", state == Joiner::State::Failed);
}

int main() {
    testLongMessage();
~~~~

### 테스트에 포함하기

`tests/test.cpp`

~~~~cpp
#include "../common/isotp.hpp"
#include "../common/uds.hpp"
~~~~

### CanSocket에 프레임 함수 선언

`tester/can_socket.hpp`

~~~~cpp
// 8바이트 프레임을 해석하지 않고 그대로 주고받는다. 긴 메시지 전송에 사용한다.
void sendFrame(std::uint16_t id, const uds::CanData& data);
std::optional<uds::CanData> receiveFrame();
~~~~

### 프레임 함수 만들기

`tester/can_socket.cpp`

~~~~cpp
void CanSocket::sendFrame(std::uint16_t id, const uds::CanData& data) {
    can_frame frame{};
    frame.can_id = id;
    frame.can_dlc = 8;
    std::copy(data.begin(), data.end(), frame.data);

    if (write(socket_, &frame, sizeof(frame)) != static_cast<ssize_t>(sizeof(frame))) {
        throw std::runtime_error("CAN 송신에 실패했습니다");
    }
}

std::optional<uds::CanData> CanSocket::receiveFrame() {
    can_frame frame{};
    if (read(socket_, &frame, sizeof(frame)) != static_cast<ssize_t>(sizeof(frame)) ||
        frame.can_dlc != 8) {
        return std::nullopt;
    }

    uds::CanData data{};
    std::copy(frame.data, frame.data + 8, data.begin());
    return data;
}
~~~~

### VIN 번호 추가

`common/uds.hpp`

~~~~cpp
constexpr std::uint16_t kDidVin = 0xF190;
~~~~

### 가짜 ECU: VIN 보내기

`ecu/sim_main.cpp`

~~~~cpp
#include <string>

#include "../common/isotp.hpp"
#include "../tester/can_socket.hpp"
#include "diag_server.hpp"

void sendVin(CanSocket& can) {
    const std::string vin = "MINIUDS0000000001";
    uds::LongMessage message = {0x62, 0xF1, 0x90};
    message.insert(message.end(), vin.begin(), vin.end());

    const auto frames = uds::split(message);
    can.sendFrame(uds::kResponseId, frames[0]);

    const auto flow = can.receiveFrame();
    if (!flow || (*flow)[0] != 0x30 || (*flow)[1] != 0 || (*flow)[2] != 0) {
        std::cout << "Flow Control을 받지 못해 전송을 중단합니다" << std::endl;
        return;
    }
    for (std::size_t i = 1; i < frames.size(); ++i) {
        can.sendFrame(uds::kResponseId, frames[i]);
    }
}
~~~~

### 가짜 ECU: 요청 나누기

`ecu/sim_main.cpp`

~~~~cpp
const bool wantsVin = request->size == 3 &&
                      request->data[0] == uds::kReadData &&
                      request->get16(1) == uds::kDidVin;
if (wantsVin) {
    sendVin(can);
} else {
    can.send(uds::kResponseId, server.handle(*request));
}
~~~~

### VIN을 읽는 진단기

`tester/vin_main.cpp`

~~~~cpp
// 17글자 차대번호(VIN)를 여러 프레임으로 수신하고 재조립한다.
#include <cstdio>
#include <exception>
#include <iostream>
#include <string>

#include "../common/isotp.hpp"
#include "can_socket.hpp"

using namespace uds;

int main(int argc, char* argv[]) {
    if (argc != 2) {
        std::cerr << "사용법: read_vin <can0|vcan0>\n";
        return 1;
    }

    try {
        CanSocket can(argv[1], kResponseId, 1000);
        Message request;
        request.add(kReadData);
        request.add16(kDidVin);
        can.send(kRequestId, request);

        Joiner joiner;
        auto state = Joiner::State::Waiting;
        while (state != Joiner::State::Done) {
            const auto frame = can.receiveFrame();
            if (!frame) {
                std::cerr << "1초 동안 다음 프레임이 수신되지 않았습니다\n";
                return 1;
            }
            for (std::uint8_t byte : *frame) {
                std::printf("%02X ", byte);
            }
            std::printf("\n");

            state = joiner.add(*frame);
            if (state == Joiner::State::Failed) {
                std::cerr << "순서가 잘못되었거나 유효하지 않은 프레임입니다\n";
                return 1;
            }
            if ((*frame)[0] >> 4 == 1) {
                can.sendFrame(kRequestId, kFlowControl);
            }
        }

        const LongMessage& message = joiner.message();
        if (message.size() != 20 || message[0] != 0x62) {
            std::cerr << "VIN 응답이 아닙니다\n";
            return 1;
        }
        std::cout << "VIN: " << std::string(message.begin() + 3, message.end()) << "\n";
        return 0;
    } catch (const std::exception& error) {
        std::cerr << "오류: " << error.what() << "\n";
        return 1;
    }
}
~~~~

## 실행 결과


![실행 결과](/assets/img/posts/mini-uds/6_result.png)

확인한 기준은 다음과 같다.

- 테스트 24개가 모두 통과한다. 새 테스트 5개는 6단계까지 진행하면 실행할 수 있다.
- `10 14`에서 `14`가 20바이트를 의미하고, `21`, `22`가 순서 번호라는 점을 설명할 수 있다.
- `raw 22 F1 90`은 1초 동안 응답을 기다린 뒤 종료된다. 기존 진단기는 First Frame을 해석하지 못하기 때문이다. 가짜 ECU에서는 Flow Control을 수신하지 못했다는 메시지가 출력된다.
- `split()`의 `0x0F`를 제거했을 때 어떤 테스트가 실패하는지 예상하고 실제 결과와 비교한다.

## GitHub에서 해 본 것

- **Draft PR로 진행 중인 작업 보여 주기:** Draft PR에 남은 작업 단계를 기록하고, 구현 진행 상황을 단계별로 공유했다.

## 참고 자료

- [Pull Request](https://github.com/hyun-devlog/mini-uds/pull/8)
- [Linux 커널 문서: ISO 15765-2 (ISO-TP)](https://docs.kernel.org/networking/iso15765-2.html)
- [GitHub 문서: PR의 단계 바꾸기](https://docs.github.com/en/pull-requests/how-tos/create-pull-requests/changing-the-stage-of-a-pull-request)