---
title: "[개념 노트] 10. systemd 서비스와 CAN 자동 초기화"
date: 2026-12-16 21:11:00 +0900
categories: [차량 SW, TIL]
description: "Raspberry Pi 5에서 can0을 부팅할 때와 USB를 다시 꽂을 때 자동으로 500 kbps로 켜는 systemd 서비스를 만들고, 장치 unit과 의존성 정리"
tags: [차량 SW, Linux, systemd, SocketCAN, CAN, udev, Raspberry Pi]
# toc: false
series: "차량 SW 개념 노트" 
---

## 들어가며 

> **💡 한 줄 요약**
> can0 장치에 종속된 oneshot systemd 서비스를 만들면, USB-CAN 어댑터가 연결될 때마다 자동으로 bitrate를 설정하고, 장치가 사라지면 서비스도 종료되도록 구성할 수 있다.

## 왜 이 개념을 정리하나 

지금까지는 Raspberry Pi를 부팅할 때마다 다음 명령을 직접 실행했다. 

```
sudo ip link set can0 up type can bitrate 500000
```

ip 명령은 netlink를 통해 커널에 네트워크 인터페이스 설정을 전달한다. 이 설정은 실행 중인 커널의 네트워크 장치에 적용되므로, 별도의 영구 설정이 없다면 재부팅 후 유지되지 않는다.

실제로 재부팅 직후에는 다음과 같은 상태였다. 

```
3: can0: <NOARP,ECHO> ... state DOWN ...
    can state STOPPED restart-ms 0
```

앞으로 개발할 C++ 진단 스캐너가 Raspberry Pi 부팅 후 바로 CAN 통신을 시작하려면 인터페이스 초기화 과정도 자동화할 필요가 있다. 

또한 USB-CAN 어댑터는 실행 중에도 분리하거나 다시 연결할 수 있다. 따라서 단순히 부팅할 때 한 번 실행하는 것이 아니라 **CAN 장치가 생성될 때마다 초기화하는 구조**를 만드는 것이 목표다.

## 자동화하는 세 가지 방법 

| 방법 | 구성 | 장점 | 단점 |
|---|---|---|---|
| A. systemd-networkd | `.network` 파일의 [CAN] 섹션에서 BitRate 설정 | CAN 인터페이스 설정을 네트워크 관리 체계에 통합 | 현재 Raspberry Pi OS는 NetworkManger를 사용하므로 관리 주체를 고려해야 함 |
| B. 직접 만든 systemd 서비스 | `.device` Unit에 종속된 oneshot 서비스 | 장치 연결·해제에 따른 동작을 명확하게 관리하고 상태 확인 가능 | 서비스 파일을 직접 작성해야 함 |
| C. udev 규칙 | 장치 생성 이벤트에 규칙을 연결 | 간단하게 이벤트를 감지할 수 있음 | udev의 RUN에서 장시간 실행하거나 복잡한 명령을 처리하는 방식은 권장되지 않음 |


이번에는 **B. 직접 만든 systemd 서비스를 선택했다.**

## 서비스 파일 

```
[Unit]
Description=Bring up can0 at 500 kbps
BindsTo=sys-subsystem-net-devices-can0.device
After=sys-subsystem-net-devices-can0.device

[Service]
Type=oneshot
RemainAfterExit=yes
ExecStartPre=-/usr/sbin/ip link set can0 down
ExecStart=/usr/sbin/ip link set can0 up type can bitrate 500000
ExecStop=-/usr/sbin/ip link set can0 down

[Install]
WantedBy=sys-subsystem-net-devices-can0.device
```

### 서비스 파일 분석 

| 설정 | 의미 |
|---|---|
| `sys-subsystem-net-devices-can0.device` | udev가 생성한 can0 네트워크 장치에 대응하는 systemd 장치 Unit |
| `BindsTo=` | 대상 장치 Unit이 비활성화되면 서비스도 함께 중지 |
| `After=` | 장치 Unit이 활성화된 뒤 서비스를 시작하도록 순서 지정 |
| `Type=oneshot` | 지정한 명령을 실행하고 종료하는 서비스 유형 |
| `RemainAfterExit=yes` | 실행 명령이 끝나도 서비스를 active 상태로 유지 |
| `ExecStartPre=-…down` | 서비스 시작 전에 실행. 명령이 실패해도 서비스 시작을 계속 진행 |
| `ExecStart=…` | CAN 인터페이스를 500 kbps로 설정하고 활성화 |
| `ExecStop=-…down` | 서비스를 중지할 때 CAN 인터페이스를 비활성화 |
| `WantedBy=…can0.device` | enable 시 해당 장치 Unit의 의존성 디렉터리에 서비스를 연결 |

### 핵심 의존성 이해하기 

이 서비스에서 가장 중요한 부분은 WantedBy, BindsTo, After 세 가지다.

| 설정 | 관계 | 역할 |
|---|---|---|
| WnatedBy = | 장치 → 서비스 | 장치가 활성화될 때 서비스를 시작하도록 연결 |
| BindsTo = | 서비스 → 장치 | 장치가 사라지면 서비스도 중지 |
| After = | 실행 순서 | 장치가 활성화된 뒤 서비스 실행 |

세 가지 설정은 서로 다른 역할을 담당한다. 

1. **WantedBy: 장치가 나타날 때 서비스 시작**

WantedBy는 서비스 파일 자체에서 실행 조건을 검사하는 설정이 아니다.

systemctl enable을 실행하면 다음과 같은 symbolic link가 생성된다. 

```
/etc/systemd/system/
└── sys-subsystem-net-devices-can0.device.wants/
    └── can0-setup.service
```

이 링크를 통해 can0.device가 활성화될 때 can0-setup.service도 함께 시작하도록 연결한다.

2. **BindsTo: 장치가 사라지면 서비스 중지**

USB-CAN 어댑터를 분리하면 커널에서 can0 네트워크 장치가 제거되고, 이에 대응하는 .device Unit도 비활성화된다. 

BindsTo는 이 상황에서 서비스도 함께 중지하도록 한다. 

3. **After: 실행 순서 보장**

After는 장치가 활성화된 이후에 서비스가 시작되도록 순서를 지정한다.

단, After 자체가 장치의 생성이나 서비스 시작을 유발하는 것은 아니다. 실제 시작을 연결하는 역할은 WantedBy로 만들어진 의존성 관계가 담당한다. 

> 💡 세 설정을 함께 사용하면 장치 생성 → 서비스 실행 → 장치 제거 → 서비스 중지라는 생명주기를 구성할 수 있다. 

### 명령 앞의 -는 무엇일까? 

```
ExecStartPre=-/usr/sbin/ip link set can0 down
ExecStop=-/usr/sbin/ip link set can0 down
```

명령 앞의 -는 해당 명령이 실패하더라도 서비스 전체를 실패 상태로 처리하지 않도록 한다. 
- `ExecStartPre`: 인터페이스가 이미 DOWN이거나 다른 이유로 초기화 명령이 실패해도 다음 시작 명령을 진행한다.
- `ExecStop`: USB 장치가 이미 제거되어 can0을 찾을 수 없어도 서비스 중지를 실패로 처리하지 않는다.

반면 `ExecStart`에는 -를 붙이지 않았다.

CAN 인터페이스를 정상적으로 활성화하지 못했다면 실제 문제가 발생한 것으로 서비스 상태에 실패가 표시되어야 하기 때문이다.

### 명령의 전체 경로를 사용하는 이유 

systemd 서비스는 일반적인 사용자 터미널과 실행 환경이 다르다.

따라서 명령을 실행할 때는 실행 파일의 전체 경로를 지정하는 것이 안전하다.

```
command -v ip
```

확인 결과 :
```
/usr/sbin/ip
```

## 서비스 등록하기 

서비스 파일을 작성한 뒤 다음 명령을 실행한다. 

```
sudo systemctl daemon-reload
sudo systemctl enable can0-setup.service
sudo systemctl start can0-setup.service
```

| 명령 | 역할 |
|---|---|
| `daemon-reload` | 변경된 Unit 파일을 systemd가 다시 읽도록 요청 |
| `enable` | 부팅 및 장치 이벤트에 따른 자동 시작 연결 설정 |
| `start` | 서비스를 즉시 시작 |

enable을 실행하면 다음과 같은 경고가 나타날 수 있다. 

```
Unit ... is added as a dependency to a non-existent unit
sys-subsystem-net-devices-can0.device.
```

.device Unit은 일반적인 서비스 파일처럼 미리 존재하는 것이 아니다. udev가 장치를 인식하면 systemd가 해당 장치에 대응하는 Unit을 관리한다.

따라서 enable 시점에 장치 Unit 파일이 존재하지 않는다는 경고가 나타날 수 있다.

이번 실험에서는 재부팅과 USB 재연결 모두 정상 동작하는 것을 확인했다.

## 직접 확인하기

1. **등록 후 바로 실행**

```
● can0-setup.service - Bring up can0 at 500 kbps
     Active: active (exited)
    Process: ExecStartPre=/usr/sbin/ip link set can0 down (code=exited, status=0/SUCCESS)
    Process: ExecStart=/usr/sbin/ip link set can0 up type can bitrate 500000 (code=exited, status=0/SUCCESS)
```

- ExecStartPre와 ExecStart가 모두 정상 실행됐다.
- Type=oneshot이므로 명령을 실행한 프로세스는 종료됐다.
- RemainAfterExit=yes 설정으로 서비스는 active (exited) 상태를 유지한다.
- can0은 UP, CAN 상태는 ERROR-ACTIVE였다.

여기서 ERROR-ACTIVE는 CAN 컨트롤러가 정상적으로 통신에 참여할 수 있는 상태라는 의미다. 실제 버스에 다른 노드가 연결되어 있는지, 통신이 정상적으로 이루어지는지는 별도로 확인해야 한다.

2. **재부팅**

서비스를 등록한 뒤 재부팅했다.
별도로 ip link 명령을 실행하지 않았는데도 다음과 같이 나타났다.

```
can0: <NOARP,UP,LOWER_UP,ECHO> ... state UP ...
    can state ERROR-ACTIVE restart-ms 0
```

- 자동으로 인터페이스가 활성화됐다.
- CAN 상태는 ERROR-ACTIVE였다.
- systemd-analyze blame에서 서비스 실행 시간은 약 54 ms였다

3. **USB-CAN(SH-C30A) 분리**

이번에는 Raspberry Pi가 실행 중인 상태에서 USB-CAN 어댑터를 분리했다.

```
Stopping can0-setup.service - Bring up can0 at 500 kbps...
ip[1802]: Cannot find device "can0"
can0-setup.service: Deactivated successfully.
```

확인한 내용:

- USB 장치가 제거되면서 can0 네트워크 인터페이스도 사라졌다.
- BindsTo에 의해 can0-setup.service가 중지됐다.
- ExecStop에서 can0을 찾지 못해 명령이 실패했다.
- 명령 앞에 -가 있으므로 서비스는 failed가 아니라 정상적으로 종료됐다.

즉, 서비스가 장치의 생명주기에 맞춰 함께 종료되는 것을 확인했다

4. **USB-CAN 다시 연결**

SH-C30A를 다시 연결했다. 

```
5: can0: <NOARP,UP,LOWER_UP,ECHO> ... state UP ...
    can state ERROR-ACTIVE restart-ms 0
          bitrate 500000 sample-point 0.875
```

확인한 내용:

- 새로운 can0 네트워크 인터페이스가 생성됐다.
- 서비스가 다시 실행되어 인터페이스가 자동으로 활성화됐다.
- 비트레이트도 500 kbps로 설정됐다.

특히 인터페이스 번호가 3에서 5로 변경됐다.

리눅스에서 네트워크 인터페이스는 이름뿐 아니라 고유한 ifindex를 가진다. USB 장치를 제거하면 기존 네트워크 장치 객체가 사라지고, 다시 연결하면 새로운 객체가 생성된다.

따라서 이름이 동일한 can0이더라도 이전과 동일한 네트워크 장치라고 볼 수 없다.

![exp_1](/assets/img/posts/can-lab/10_exp1.png)

![exp_2](/assets/img/posts/can-lab/10_exp2.png)

5. **추가로 겪은 문제: candump가 조용했다**

USB-CAN을 다시 연결한 뒤 다음 명령을 실행했는데 프레임이 출력되지 않았다.
```
candump -td can0
```

그런데 네트워크 인터페이스 통계는 다음과 같았다.
```
RX:  bytes packets errors dropped
       200      50      0       0
```
실제로는 50개의 프레임이 수신되고 있었다.

원인은 **USB 장치를 분리하기 전에 실행했던 candump 프로세스가 기존 네트워크 장치에 바인딩된 상태였기 때문**이었다.

SocketCAN 소켓은 인터페이스에 바인딩할 때 해당 네트워크 장치의 인덱스를 사용한다. 기존 장치가 제거되고 새로운 장치가 생성되면 이전 소켓이 자동으로 새로운 장치에 연결되는 것은 아니다.

candump를 종료하고 새로 실행하자 수신 프레임이 정상적으로 출력됐다.

이 과정에서 다음 두 가지를 확인할 수 있었다.
- 동일한 인터페이스 이름이라도 장치가 재생성되면 기존 소켓을 다시 연결해야 한다.
- ip -s link의 RX 카운터를 활용하면 실제 프레임 수신 여부와 애플리케이션의 수신 여부를 구분할 수 있다.

> 💡 이 경험은 향후 C++ 진단 스캐너에도 중요한 설계 근거가 된다. CAN 인터페이스가 제거되면 기존 소켓을 정리하고, 새로운 인터페이스가 생성된 뒤 다시 연결하는 처리가 필요하다.

![exp_4](/assets/img/posts/can-lab/10_exp4.png)

![exp_3](/assets/img/posts/can-lab/10_exp3.png)

## Q&A 

**Q1. enable할 때 non-existent unit이라는 경고가 나왔다. 문제일까?**

```
Unit ... is added as a dependency to a non-existent unit
sys-subsystem-net-devices-can0.device.
```

- .device Unit은 일반적인 서비스 파일처럼 디스크에 미리 존재하는 Unit이 아니다.
- udev가 장치를 인식하면 systemd가 해당 장치에 대응하는 Unit을 관리한다.
- enable은 장치 Unit의 의존성 디렉터리에 서비스를 연결한다.
- 따라서 등록 시점에 장치가 존재하지 않는다는 경고가 나타날 수 있다.

**Q2. BindsTo와 WantedBy를 함께 사용하는 이유는?**

| 설정 | 방향 | 역할 |
|---|---|---|
| WantedBy | 장치 → 서비스 | 장치가 활성화될 때 서비스를 시작하도록 연결 |
| BindsTo | 서비스 → 장치 | 장치가 사라지면 서비스도 중지 |

- WantedBy만 있으면 장치가 제거되더라도 서비스가 계속 활성 상태로 남을 수 있다.
- BindsTo가 없으면 서비스가 장치의 제거를 생명주기에 반영하지 못한다.
- 따라서 장치를 다시 연결해도 기존 서비스가 활성 상태라면 새로운 장치에 대한 초기화가 정상적으로 다시 실행되지 않을 수 있다.
- BindsTo를 사용하면 장치가 제거될 때 서비스도 중지되고, 다시 연결되면 새로운 장치 이벤트에 따라 서비스를 시작할 수 있다.

After는 이 과정에서 장치가 활성화된 뒤 서비스가 시작되도록 실행 순서를 보장한다. 

**Q3. USB를 다시 연결하면 왜 이전 설정이 남아 있지 않을까?**

- USB 장치를 분리하면 커널은 기존 can0 네트워크 장치 객체를 제거한다.
- 이때 비트레이트와 인터페이스 활성화 상태 등의 설정도 기존 장치와 함께 사라진다.
- 다시 연결하면 gs_usb 드라이버가 새로운 네트워크 장치 객체를 생성한다.
- 이번 실험에서 ifindex가 3에서 5로 바뀐 것도 새로운 장치 객체가 생성됐다는 것을 보여 준다.

따라서 초기화는 부팅할 때 한 번만 수행하는 것이 아니라 장치가 생성될 때마다 수행해야 한다.
같은 이유로 기존 candump 소켓도 새로운 장치에 다시 바인딩해야 한다.

**Q4. 명령 앞의 -가 없었다면 어떻게 됐을까?**

| 명령 | -가 없을 때 발생할 수 있는 상황 |
|---|---|
| `ExecStartPre=...down` | 명령이 실패하면 ExecStart까지 진행하지 못하고 서비스가 실패할 수 있음 |
| `ExecStop=...down` | USB 분리 후 장치를 찾지 못하면 중지 명령이 실패 상태를 반환할 수 있음 |

-는 해당 명령의 실패를 서비스 전체의 실패로 처리하지 않도록 한다.

반면 ExecStart에는 -를 붙이지 않았다.
인터페이스 활성화 자체가 실패했다면 이를 정상적인 초기화로 간주해서는 안 되기 때문이다.

**Q5. 출력에 계속 보이는 restart-ms 0은 무엇일까?**

restart-ms는 CAN 인터페이스가 BUS-OFF 상태가 됐을 때 자동으로 재시작하기까지 기다리는 시간을 설정한다.

| 설정 | 의미 |
|---|---|
| restart-ms 0 | 자동 재시작 비활성화 |
| restart-ms 100 | BUS-OFF 이후 100 ms 뒤 자동 재시작 시도 |

예를 들어 다음과 같이 설정할 수 있다.

```
sudo ip link set can0 type can restart-ms 100
```

단, 실제 자동 재시작은 CAN 드라이버가 해당 기능을 지원해야 한다.

이번 실험에서는 restart-ms 0이므로 BUS-OFF 발생 시 자동 재시작하지 않는다. 별도의 복구 동작이 필요하다.

STM32 측에서는 3단계에서 Automatic Bus-Off Management(ABOM)를 활성화했다. 이는 CAN 컨트롤러 하드웨어의 자동 복구 기능이다.

두 장치의 BUS-OFF 복구 정책을 비교하면 하드웨어와 리눅스 드라이버가 오류를 처리하는 방식의 차이를 이해할 수 있다.

**Q6. 차량 ECU에도 부팅할 때 CAN을 활성화하는 과정이 있을까?**

있다. 다만 리눅스의 systemd 서비스가 아니라 펌웨어의 초기화 코드와 통신 관리 구조를 통해 수행한다.

STM32 프로젝트에서는 다음과 같은 과정이 해당한다.

```
Reset_Handler
     │
     ▼
SystemInit()
     │
     ▼
MX_CAN1_Init()
     │
     ▼
HAL_CAN_Start()
     │
     ▼
CAN 통신 시작
```

- MX_CAN1_Init(): CAN 주변장치의 기본 설정
- HAL_CAN_Start(): CAN 컨트롤러 동작 시작

AUTOSAR Classic과 같은 차량 소프트웨어 구조에서는 통신 관리와 진단 통신의 초기화 시점도 시스템의 동작 상태와 연계해 관리한다.

두 환경의 차이는 다음과 같다.

| 구분 | Raspberry Pi (Linux) | STM32 ECU |
|---|---|---|
| 초기화 방식 | systemd 서비스 | 펌웨어 초기화 코드 |
| 실행 조건 | 장치 생성 이벤트 | 정해진 부팅 순서 |
| 장치 구성 | 실행 중 USB 장치 연결 가능 | 하드웨어 구성이 고정된 경우가 일반적 |
| 오류 처리 | 서비스 상태 및 드라이버 상태 | 펌웨어 오류 처리 및 진단 로직 |

## 한 문장으로 설명하기 

can0 네트워크 장치에 종속된 oneshot systemd 서비스를 WantedBy, BindsTo, After로 구성하면, USB-CAN 장치가 생성될 때마다 자동으로 비트레이트를 설정하고 장치가 제거되면 서비스도 함께 중지되므로, 재부팅이나 USB 재연결 상황에서도 별도의 수동 초기화 없이 CAN 인터페이스를 준비할 수 있다.

## 용어 정리 

- **systemd Unit**: systemd가 관리하는 실행 및 시스템 자원의 단위. Service, Device, Target 등이 있다.
- **장치 Unit (.device)**: udev가 인식한 장치에 대응해 systemd가 관리하는 Unit.
- **Type=oneshot**: 명령을 한 번 실행하고 종료하는 서비스 유형.
- **RemainAfterExit**: 실행 명령이 종료된 뒤에도 서비스를 활성 상태로 유지하는 설정.
- **ExecStartPre / ExecStart / ExecStop**: 서비스 시작 전 / 시작 / 중지 시 실행하는 명령.
- **- 접두사**: 해당 명령의 실패를 서비스 실패로 처리하지 않도록 하는 설정.
- **WantedBy**: enable 실행 시 서비스를 연결할 대상 Unit을 지정하는 설정.
- **BindsTo**: 대상 Unit의 활성 상태에 서비스의 생명주기를 종속시키는 설정.
- **After**: 두 Unit의 실행 순서를 지정하는 설정.
- **daemon-reload**: 변경된 Unit 파일을 systemd가 다시 읽도록 요청하는 명령.
- **ifindex**: 커널이 네트워크 인터페이스에 부여하는 고유 인덱스.
- **BUS-OFF**: CAN 오류가 누적되어 컨트롤러가 버스 통신에서 이탈한 상태.
- **restart-ms**: BUS-OFF 이후 자동 재시작을 시도하기까지의 시간.
- **SocketCAN**: Linux 커널에서 CAN 통신을 지원하는 네트워크 인터페이스 및 소켓 API 구조.
- **netlink**: 사용자 공간 프로그램과 커널 사이에서 네트워크 설정 등의 정보를 주고받는 통신 인터페이스.
- **NetworkManager / systemd-networkd**: Linux에서 네트워크 인터페이스와 연결 설정을 관리하는 프로그램.

## 참고 자료
- [systemd 문서: systemd.service (`Type=oneshot`, `RemainAfterExit`, `-` 접두사)](https://www.freedesktop.org/software/systemd/man/latest/systemd.service.html)
- [systemd 문서: systemd.unit (`BindsTo`, `After`, `WantedBy`)](https://www.freedesktop.org/software/systemd/man/latest/systemd.unit.html)
- [systemd 문서: systemd.device (장치 unit)](https://www.freedesktop.org/software/systemd/man/latest/systemd.device.html)
- [systemd 문서: systemd.network `[CAN]` 섹션](https://www.freedesktop.org/software/systemd/man/latest/systemd.network.html)
- [systemd 문서: udev — `RUN` 사용 시 주의](https://www.freedesktop.org/software/systemd/man/latest/udev.html)
- [Linux 커널 문서: SocketCAN (`ip link`, `restart-ms`)](https://docs.kernel.org/networking/can.html)
