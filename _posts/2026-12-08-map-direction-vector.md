---
title: "[Coding Test] Map & Direction Vector"
date: 2026-12-08 19:57:00 +0900
categories: [Algorithm, Coding Test, TIL]
description: "맵과 방향벡터"
tags: [Algorithm, Coding Test, C++]
series: "코딩테스트 준비"
math: true
---

## 맵과 방향 벡터

2차원 배열로 된 **Map**에서 현재 위치를 기준으로 상하좌우(또는 대각선 포함)를 탐색할 때 쓰는 기법
- 좌표는 **(y, x) = (행, 열)**로 표현하고 `a[y][x]`로 접근한다.
- 이동할 방향을 `dy`, `dx` 배열에 미리 저장해 두고, **반복문 하나로 모든 방향을 탐색**한다.

### 네 방향

```cpp
const int dy[] = {-1, 0, 1, 0};
const int dx[] = {0, 1, 0, -1};

int main() {
    int y = 0, x = 0;
    for (int i = 0; i < 4; i++) {
        int ny = y + dy[i];
        int nx = x + dx[i];
        cout << ny << " : " << nx << '\n';
    }
    return 0;
}
```

### 여덟 방향 (대각선 포함)

```cpp
const int dy[] = {-1, 0, 1, 0, 1, 1, -1, -1};
const int dx[] = {0, 1, 0, -1, 1, -1, 1, -1};

int main() {
    int y = 0, x = 0;
    for (int i = 0; i < 8; i++) {
        int ny = y + dy[i];
        int nx = x + dx[i];
        cout << ny << " : " << nx << '\n';
    }
    return 0;
}
```

### 방문한 정점 다시 방문하지 않기

`visited` 배열로 방문 여부를 기록하고, 다음 칸으로 가기 전에 **세 가지 조건**을 확인한다.

1. **범위 체크**: 맵 밖으로 나가면 건너뛴다. (가장 먼저 확인해야 배열 범위 오류가 나지 않는다.)
2. **갈 수 있는 칸인지**: `a[ny][nx] == 0` 이면 건너뛴다.
3. **방문 여부**: 이미 방문한 칸이면 건너뛴다.

```cpp

const int n = 3;
int a[n][n], visited[n][n];
const int dy[] = {-1, 0, 1, 0};
const int dx[] = {0, 1, 0, -1};

void go(int y, int x) {
    visited[y][x] = 1;
    cout << y << " : " << x << '\n';
    for (int i = 0; i < 4; i++) {
        int ny = y + dy[i];
        int nx = x + dx[i];
        if (ny < 0 || ny >= n || nx < 0 || nx >= n) continue;
        if (a[ny][nx] == 0) continue;
        if (visited[ny][nx]) continue;
        go(ny, nx);
    }
    return;
}

int main() {
    int y = 0, x = 0;
    for (int i = 0; i < n; i++) {
        for (int j = 0; j < n; j++) {
            cin >> a[i][j];
        }
    }
    go(0, 0);
}
```

> **💡 한 줄 요약**
> `dx`, `dy` 배열로 방향을 반복문 하나로 처리하고, **범위, 갈 수 있는 칸, 방문 여부** 세 가지를 확인한 뒤 다음 칸으로 이동한다.

## 참고 자료

- 인프런: 10주완성 C++ 코딩테스트