# 고정 주소로 열기 (Cloudflare 이름 있는 터널)

`./publish.sh`는 Cloudflare 임시 터널(Quick Tunnel)을 써서 실행할 때마다 `*.trycloudflare.com` 주소가 바뀐다. 코드 반영은 `./publish.sh --reload`로 주소를 유지할 수 있지만([시작 안내](../README.md)), publish.sh 자체나 PC를 재시작하면 새 주소가 된다. 회사 정보·검토 상태는 서버에 회사별로 저장되므로 주소가 바뀌어도 남지만, 직원이 새 주소를 다시 받아 로그인해야 한다. 주소를 계속 쓰려면 이 문서의 이름 있는 터널을 쓴다.

아직 저장소 스크립트는 이 방식을 자동화하지 않는다. 아래는 수동 설정 절차다.

## 준비물

- Cloudflare 계정(무료).
- Cloudflare가 DNS를 관리하는 도메인 1개. 회사 도메인의 하위 주소(예: `bid.회사도메인.com`)를 쓰려면 그 도메인의 DNS가 Cloudflare에 있어야 한다. 없으면 Cloudflare Registrar에서 새로 산다.
- `cloudflared` 설치(publish.sh와 같은 프로그램).

아래 예시의 `bid.example.com`은 실제 쓸 주소로, `<UUID>`는 2단계에서 나온 터널 ID로 바꾼다.

## 1. 로그인 (한 번)

```sh
cloudflared tunnel login
```

브라우저에서 도메인을 고르면 `~/.cloudflared/cert.pem`이 생긴다.

## 2. 터널 만들기 (한 번)

```sh
cloudflared tunnel create bidpilot
```

터널 ID(UUID)와 `~/.cloudflared/<UUID>.json` 인증 파일이 생긴다. **이 파일과 `cert.pem`은 비밀번호와 같다.** 저장소에 넣거나 공유하지 않는다(저장소 밖 홈 폴더에 둔다).

## 3. 주소 연결 (한 번)

```sh
cloudflared tunnel route dns bidpilot bid.example.com
```

## 4. 설정 파일 `~/.cloudflared/config.yml`

```yaml
tunnel: <UUID>
credentials-file: /home/<사용자>/.cloudflared/<UUID>.json
ingress:
  - hostname: bid.example.com
    service: http://127.0.0.1:8787
    originRequest:
      httpHostHeader: 127.0.0.1:8787
  - service: http_status:404
```

`httpHostHeader`는 publish.sh의 `--http-host-header`와 같은 역할이다. 서버의 로그인·origin 검사가 그대로 동작한다. 마지막 `http_status:404`는 다른 주소 요청을 막는다.

## 5. 서버에 고정 주소 알리기

서버는 `http://127.0.0.1:<포트>`와 `BIDPILOT_PUBLIC_ORIGIN`에서 온 POST만 받는다(`lib/origins.cjs`). `.env`에 추가한다.

```sh
BIDPILOT_PUBLIC_ORIGIN=https://bid.example.com
```

경로 없는 HTTPS origin이어야 한다(끝에 `/` 없음). 그다음 서버를 실행한다.

```sh
node --env-file-if-exists=.env server.mjs
```

관리자·회사 계정 파일(`~/.bidpilot/account.json`, `companies.json`)은 그대로 쓴다. 처음이면 로그인 화면에서 관리자 비밀번호를 정하고 `/admin`에서 회사를 추가한다.

## 6. 터널 실행

```sh
cloudflared tunnel run bidpilot
```

재부팅 후에도 자동으로 켜려면 서비스로 설치한다(설정 파일을 `/etc/cloudflared/`로 복사해 쓴다).

```sh
sudo cloudflared service install
```

서버와 터널은 별개 프로세스다. 코드를 바꾸면 서버만 재시작하면 되고 터널과 주소는 그대로다. 서버가 꺼진 동안 접속하면 Cloudflare 오류 페이지(502)가 보인다.

## 7. 접근 제한 (권장)

주소가 고정되면 누구나 다시 찾아올 수 있다. 앱 비밀번호 로그인에 더해 Cloudflare Access를 켠다.

- Cloudflare 대시보드 → Zero Trust → Access → Applications → Self-hosted로 `bid.example.com` 등록.
- 정책: 회사 이메일 도메인 또는 지정 이메일만 허용(이메일 일회용 코드). 무료 요금제는 50명까지.

## 임시 터널과 다른 점

| | 임시 터널 (`./publish.sh`) | 이름 있는 터널 |
|---|---|---|
| 주소 | 실행할 때마다 바뀜 (`--reload`는 유지) | 고정 |
| 필요한 것 | `cloudflared`만 | Cloudflare 계정, 도메인 |
| 로그인 상태(쿠키) | 주소가 바뀌면 다시 로그인 | 유지 |
| 서버 자동 재시작 | publish.sh가 감시 | 직접 실행 (필요하면 systemd 등) |

## 되돌리기

```sh
sudo cloudflared service uninstall   # 서비스로 설치했다면
cloudflared tunnel delete bidpilot
```

DNS 레코드(`bid.example.com`)는 Cloudflare 대시보드에서 지운다. `.env`의 `BIDPILOT_PUBLIC_ORIGIN`을 지우면 서버는 로컬 주소만 받는다.

## 남은 과제

- publish.sh에 이름 있는 터널 모드(예: `./publish.sh --named bidpilot`)를 추가해 서버 감시·`--reload`를 고정 주소에서도 쓰게 한다. 완료 조건: 도메인 준비 후 실제 터널로 접속·로그인·`--reload` 후 주소 유지를 확인하고 이 문서를 갱신한다.
- 이 절차는 아직 실제 도메인으로 검증하지 않았다(2026-12-22 작성).
