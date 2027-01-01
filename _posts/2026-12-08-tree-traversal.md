---
title: "[Coding Test] Tree Traversal"
date: 2026-12-08 21:30:00 +0900
categories: [Algorithm, Coding Test, TIL]
description: "트리순회, 후위순회, 전위순회, 중위순회"
tags: [Algorithm, Coding Test, C++]
series: "코딩테스트 준비"
math: true
---

## 트리 순회 

트리의 모든 노드를 **정확히 한 번씩, 정해진 순서로** 방문하는 것
- 방문 순서에 따라 **전위, 중위, 후위, 레벨 순회**로 나뉜다.
- 보통 이진 트리를 기준으로 설명하지만, 다른 트리에도 일반화할 수 있다.

## 후위 순회

자식들 노드를 방문하고 자신의 노드를 방문하는 것

```cpp

vector<int> adj[1004];
int visited[1004];

void postOrder(int here) {
    if(visited[here] == 0) { // 방문하지 않았다면?
        if(adj[here].size() == 1) postOrder(adj[here][0]); 
        if(adj[here].size() == 2){ 
            postOrder(adj[here][0]);
            postOrder(adj[here][1]);
        }
        visited[here] = 1;
        cout << here << ' ';
    }
}

int main() {
    adj[1].push_back(2);
    adj[1].push_back(3);
    adj[2].push_back(4);
    adj[2].push_back(5);

    int root = 1;
    cout << "트리 순회 : postOrder \n";
    postOrder(root); memset(visited, 0, sizeof(visited));

    return 0;
}

```

## 전위 순회 

먼저 자신의 노드를 방문한 후 그 다음 노드들을 방문

```cpp

vector<int> adj[1004];
int visited[1004];

void preOrder(int here) {
    if(visited[here] == 0) {
        visited[here] = 1; 
        cout << here << ' ';
        if(adj[here].size() == 1) preOrder(adj[here][0]); 
        if(adj[here].size() == 2){ 
            preOrder(adj[here][0]);
            preOrder(adj[here][1]);
        }
    }
}

int main() {
    adj[1].push_back(2);
    adj[1].push_back(3);
    adj[2].push_back(4);
    adj[2].push_back(5);

    int root = 1;
    cout << "트리 순회 : preOrder \n";
    preOrder(root); memset(visited, 0, sizeof(visited));

    return 0;
}

```

## 중위 순회 

왼쪽 노드를 먼저 방문 그다음의 자신의 노드 방문 그다음 오른쪽 노드 방문

```cpp

vector<int> adj[1004];
int visited[1004];

void inOrder(int here) {
    if(visited[here] == 0) {
        if(adj[here].size() == 1) {
            inOrder(adj[here][0]);
            visited[here] = 1;
            cout << here << ' ';
        } else if(adj[here].size() == 2) {
            inOrder(adj[here][0]);

            visited[here] = 1;
            cout <<here << ' ';

            inOrder(adj[here][1]);
        } else {
            visited[here] = 1;
            cout << here << ' ';
        }
    }
}

int main() {
    adj[1].push_back(2);
    adj[1].push_back(3);
    adj[2].push_back(4);
    adj[2].push_back(5);

    int root = 1;
    cout << "트리 순회 : inOrder \n";
    inOrder(root);

    return 0;
}

```

> **💡 한 줄 요약**
> 트리 순회는 자신(루트)을 언제 방문하느냐에 따라 전위(앞), 중위(가운데), 후위(뒤)로 나뉘고, 레벨 순회는 BFS처럼 위에서부터 차례로 방문한다.

## 참고 자료

- 인프런: 10주완성 C++ 코딩테스트