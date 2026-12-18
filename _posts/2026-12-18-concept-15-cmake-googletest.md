---
title: "[개념 노트] 15. CMake와 GoogleTest"
date: 2026-12-18 08:50:00 +0900
categories: [차량 SW, TIL]
description: "CMake Target 기반의 C++ 진단기 빌드 구조와 GoogleTest를 활용한 하드웨어 비의존적 단위 테스트 방식 정리"
tags: [차량 SW, C++, CMake, GoogleTest, 테스트]
# toc: false
series: "차량 SW 개념 노트" 
---

## 들어가며 

> **💡 한 줄 요약**
> CMake는 소프트웨어의 빌드 구성과 의존 관계를 **Target 단위로 정의하는 빌드 구성 도구**이며, GoogleTest는 하드웨어에 의존하지 않는 계산 로직을 독립적으로 검증할 수 있는 C++ 테스트 프레임워크이다.

## 학습 목적

Step 06부터 C++ 기반의 진단기를 구현한다. DTC 변환과 같이 하드웨어에 의존하지 않는 계산 로직은 CAN 통신 환경 없이도 독립적으로 검증할 수 있어야 한다.

이를 위해 계산 로직을 별도의 Library Target으로 분리하고, 진단기 실행 파일과 테스트 실행 파일이 동일한 라이브러리를 사용하는 구조를 구성한다.

## CMake: Target 기반 빌드 구조

```text
scanner/
├── CMakeLists.txt
├── src/dtc.cpp, include/dtc.hpp  → add_library(dtc)          계산 로직
├── src/main.cpp                  → add_executable(scanner)  CAN, CLI (Step 16~)
└── tests/test_dtc.cpp            → add_executable(test_dtc) GoogleTest

            scanner ──link──→ dtc ←──link── test_dtc
```

계산 로직을 독립적인 Library Target으로 구성하고, 진단기와 테스트 실행 파일에서 해당 라이브러리를 링크한다.

### 주요 CMake 명령

| 명령 | 역할 |
|---|---|
| `add_library(dtc ...)` | 공통으로 사용하는 소스 코드를 Library Target으로 정의 |
| `add_executable(scanner ...)` | 실행 파일을 생성하는 Executable Target 정의 |
| `target_link_libraries(scanner PRIVATE dtc)` | Target 간 링크 의존 관계 설정 |
| `target_include_directories(dtc PUBLIC include)` | `dtc` Target과 이를 사용하는 Target에 `include/` 경로 제공 |
| `FetchContent` | Configure 단계에서 GoogleTest와 같은 외부 프로젝트의 소스를 확보하고 빌드 구성에 포함 |

### 빌드 및 테스트 실행

```bash
cmake -S scanner -B build     # Configure 및 Generate
cmake --build build           # Build
ctest --test-dir build        # Test
```

| 단계 | 설명 |
|---|---|
| Configure | `CMakeLists.txt`를 해석하고 빌드 설정 및 의존 관계 구성 |
| Generate | 구성 정보를 기반으로 Makefile, Ninja 등 실제 빌드 시스템의 입력 파일 생성 |
| Build | 소스 코드의 컴파일 및 링크 수행 |
| Test | CTest에 등록된 테스트 실행 및 결과 확인 |

## GoogleTest: 기본 테스트 구조

GoogleTest에서는 테스트 대상 함수의 실제 반환값과 기대값을 비교하여 구현의 정확성을 검증한다.

```cpp
TEST(DecodeDtc, PowertrainMisfire) {
    EXPECT_EQ(decodeDtc(0x0301), "P0301");
}
```

### 주요 테스트 구성 요소

| 요소 | 역할 |
|---|---|
| `TEST(Suite, Name)` | Test Suite와 개별 Test Case 정의 |
| `EXPECT_EQ(a, b)` | 두 값이 일치하지 않으면 실패를 기록하고 이후 검사를 계속 수행 |
| `ASSERT_EQ(a, b)` | 두 값이 일치하지 않으면 치명적 실패(Fatal Failure)를 기록하고 현재 함수의 실행 중단 |
| `gtest_discover_tests()` | GoogleTest 실행 파일에 포함된 테스트를 탐색하여 CTest에 등록 |

## Q&A

### Q1. DTC 변환 로직을 `main.cpp`에 구현하지 않고 별도의 라이브러리로 분리하는 이유는 무엇인가?

- `main.cpp`에는 프로그램의 진입점인 `main()`과 CAN 소켓 처리 로직이 포함되어 있다. 이를 테스트 실행 파일에 그대로 포함하면 `main()`의 중복 정의 및 하드웨어 의존성 문제가 발생할 수 있다.
- 계산 로직을 별도의 라이브러리로 분리하면 CAN 통신 환경 없이도 해당 로직을 독립적으로 검증할 수 있다.
- 진단기와 테스트 실행 파일이 동일한 라이브러리를 링크하므로, 실제 진단기에 사용되는 계산 로직을 직접 검증할 수 있다.

### Q2. `EXPECT_EQ`와 `ASSERT_EQ`는 어떤 기준으로 구분하여 사용하는가?

후속 검사가 이전 검사의 결과에 의존하는지를 기준으로 구분한다.

- **`ASSERT_EQ`**: 후속 검사를 수행하기 위한 선행 조건을 검증할 때 사용한다. 예를 들어, `decodeDtcList()`의 반환 목록에 포함된 요소의 개수가 기대값과 다르면 `list[1]` 접근 시 범위를 벗어날 수 있다. 따라서 목록의 크기는 `ASSERT_EQ`를 사용하여 먼저 검증한다.
- **`EXPECT_EQ`**: 각 검사 항목이 서로 독립적인 경우 사용한다. 일부 검사가 실패하더라도 나머지 검사를 계속 수행하여 여러 실패 결과를 한 번에 확인할 수 있다.

### Q3. 빌드 디렉터리(`build/`)를 소스 디렉터리와 분리하는 이유는 무엇인가?

소스 디렉터리와 빌드 디렉터리를 분리하는 방식을 Out-of-source Build라고 한다.

- Makefile, Object File, 외부 프로젝트 소스 등 빌드 과정에서 생성되거나 확보된 파일이 프로젝트 소스와 혼재되는 것을 방지한다.
- 빌드 디렉터리만 삭제하여 기존 빌드 결과물을 제거할 수 있으며, `.gitignore`를 통해 버전 관리 대상에서 제외할 수 있다.
- macOS와 Raspberry Pi 등 서로 다른 실행 환경에서 동일한 소스 코드를 기반으로 독립적인 빌드 환경을 구성할 수 있다.


## 한 문장으로 설명하기

CMake를 통해 계산 로직을 독립적인 Library Target으로 구성하고 진단기와 GoogleTest 실행 파일이 동일한 라이브러리를 링크하도록 하면, 하드웨어에 의존하지 않고 CTest를 통해 계산 로직을 반복적으로 검증할 수 있다.

**AUTOSAR Classic 관점**

SWC(Software Component) 또는 BSW(Basic Software) 모듈을 실제 ECU에 통합하기 전에 Host 환경에서 개별 소프트웨어 단위의 동작을 검증하는 Unit Test에 해당한다.

## 용어 정리

| 용어 | 설명 |
|---|---|
| Target | CMake에서 빌드 대상과 관련 설정 및 의존 관계를 정의하는 단위. 예: Library, Executable |
| Configure | `CMakeLists.txt`를 해석하여 빌드 환경과 설정 정보를 구성하는 단계 |
| Generate | Configure 단계에서 구성한 정보를 기반으로 실제 빌드 시스템의 입력 파일을 생성하는 단계 |
| FetchContent | Configure 단계에서 외부 프로젝트의 소스를 확보하고 빌드 구성에 포함하기 위한 CMake 모듈 |
| Unit Test | 개별 함수 또는 소프트웨어 모듈을 독립적으로 실행하여 기대한 동작을 수행하는지 검증하는 테스트 |
| CTest | CMake에 등록된 테스트를 실행하고 결과를 관리하는 도구 |

## 참고 자료

- [CMake Tutorial](https://cmake.org/cmake/help/latest/guide/tutorial/index.html)
- [GoogleTest Quickstart: CMake](https://google.github.io/googletest/quickstart-cmake.html)
- [GoogleTest Primer (EXPECT vs ASSERT)](https://google.github.io/googletest/primer.html)