#!/usr/bin/env bash
# Local preview through a temporary Cloudflare Quick Tunnel.
set -euo pipefail
cd -- "$(dirname -- "${BASH_SOURCE[0]}")"
if [[ "${1:-}" == '--help' ]]; then
  echo '사용: ./publish.sh [포트] (기본 8787). Ctrl+C로 서버와 터널을 종료합니다.'
  echo '      ./publish.sh --reload [포트]  터널(주소)은 그대로 두고 서버만 다시 띄워 바뀐 코드를 반영합니다.'
  exit 0
fi
# 실행 중인 publish.sh의 서버만 종료한다. 감시 루프가 같은 임시 주소로 서버를 다시 띄운다.
if [[ "${1:-}" == '--reload' ]]; then
  pid_file="data/cache/preview-${2:-${PORT:-8787}}.pid"
  [[ -f "$pid_file" ]] || { echo '실행 중인 미리보기를 찾지 못했습니다. ./publish.sh로 먼저 시작하세요.' >&2; exit 1; }
  pid=$(cat "$pid_file")
  kill -0 "$pid" 2>/dev/null || { echo '기록된 서버가 이미 종료됐습니다.' >&2; exit 1; }
  kill "$pid"
  echo '서버를 다시 띄우는 중입니다. 주소는 그대로입니다.'
  exit 0
fi
for cmd in node cloudflared; do
  command -v "$cmd" >/dev/null || { echo "$cmd 설치가 필요합니다." >&2; exit 1; }
done
PORT="${1:-${PORT:-8787}}"
export PORT
node -e 'require("./lib/origins.cjs").settings()'
# Never tunnel a different process that happens to be using this port.
node --input-type=module -e '
import net from "node:net";
const s=net.createServer();s.once("error",()=>{console.error("포트가 사용 중입니다. 기존 서버를 종료하거나 ./publish.sh 8788을 사용하세요.");process.exit(1)});s.listen(Number(process.env.PORT),"127.0.0.1",()=>s.close());'
account_file=$(node --input-type=module -e 'import {homedir} from "node:os";import {join} from "node:path";console.log(join(process.env.BIDPILOT_ACCOUNT_DIR||join(homedir(),".bidpilot"),"account.json"))')
if [[ ! -f "$account_file" ]]; then
  if [[ ! -t 0 ]]; then echo '처음에는 터미널에서 실행해 비밀번호를 설정하세요.' >&2; exit 1; fi
  read -r -s -p '관리자 비밀번호 설정 (회사는 /admin에서 추가): ' preview_password
  printf '\n'
  read -r -s -p '비밀번호 확인: ' preview_confirm
  printf '\n'
  [[ "$preview_password" == "$preview_confirm" ]] || { echo '비밀번호가 다릅니다.' >&2; exit 1; }
  printf '%s' "$preview_password" | node -e 'let s="";for await(const c of process.stdin)s+=c;process.stdout.write(JSON.stringify(s))' --input-type=module | node scripts/setup-password.mjs
  unset preview_password preview_confirm
fi
preview_tmp=$(mktemp -d)
mkdir -p data/cache
pid_file="data/cache/preview-$PORT.pid"
server_pid=''
tunnel_pid=''
cleanup() {
  trap - EXIT INT TERM
  [[ -z "$tunnel_pid" ]] || kill "$tunnel_pid" 2>/dev/null || true
  [[ -z "$server_pid" ]] || kill "$server_pid" 2>/dev/null || true
  [[ -z "$tunnel_pid" ]] || wait "$tunnel_pid" 2>/dev/null || true
  [[ -z "$server_pid" ]] || wait "$server_pid" 2>/dev/null || true
  rm -rf -- "$preview_tmp"
  rm -f -- "$pid_file"
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM
cloudflared tunnel --url "http://127.0.0.1:$PORT" --http-host-header "127.0.0.1:$PORT" --no-autoupdate >"$preview_tmp/tunnel.log" 2>&1 &
tunnel_pid=$!
echo 'Cloudflare 임시 주소를 준비하고 있습니다…'
public_origin=''
for ((i=0;i<120;i++)); do
  public_origin=$(sed -nE 's/.*(https:\/\/[a-z0-9-]+\.trycloudflare\.com).*/\1/p' "$preview_tmp/tunnel.log" | head -n 1)
  [[ -z "$public_origin" ]] || break
  if ! kill -0 "$tunnel_pid" 2>/dev/null; then cat "$preview_tmp/tunnel.log" >&2; exit 1; fi
  sleep 0.5
done
if [[ -z "$public_origin" ]]; then cat "$preview_tmp/tunnel.log" >&2; echo '임시 주소 생성 시간이 초과되었습니다.' >&2; exit 1; fi
start_server() {
  BIDPILOT_PUBLIC_ORIGIN="$public_origin" node --env-file-if-exists=.env server.mjs >>"$preview_tmp/server.log" 2>&1 &
  server_pid=$!
  printf '%s' "$server_pid" >"$pid_file"
  for ((i=0;i<50;i++)); do
    kill -0 "$server_pid" 2>/dev/null || return 1
    if node -e 'fetch("http://127.0.0.1:"+process.env.PORT+"/status").then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))' 2>/dev/null; then return 0; fi
    sleep 0.2
  done
  return 1
}
if ! start_server; then cat "$preview_tmp/server.log" >&2; echo '로컬 서버 준비 시간이 초과되었습니다.' >&2; exit 1; fi
printf '\n미리보기: %s\n로컬: http://127.0.0.1:%s\n비밀번호를 입력하면 진입합니다. Ctrl+C로 종료합니다.\n코드를 바꾼 뒤 다른 터미널에서 ./publish.sh --reload 를 실행하면 주소를 유지한 채 서버만 다시 띄웁니다.\n' "$public_origin" "$PORT"
# 서버가 종료되면(--reload 또는 오류) 터널은 두고 서버만 다시 띄운다. 1분 안에 3번 넘게 죽으면 오류로 보고 멈춘다.
restarts=()
while kill -0 "$tunnel_pid" 2>/dev/null; do
  if ! kill -0 "$server_pid" 2>/dev/null; then
    wait "$server_pid" 2>/dev/null || true
    now=$(date +%s);recent=();for t in "${restarts[@]}";do ((now-t<60))&&recent+=("$t");done;restarts=("${recent[@]}" "$now")
    if ((${#restarts[@]}>3)); then echo '서버가 계속 종료됩니다. 로그를 확인하세요.' >&2; break; fi
    echo "$(date '+%H:%M:%S') 서버 다시 시작 (주소 유지: $public_origin)"
    start_server || { echo '서버를 다시 띄우지 못했습니다.' >&2; break; }
  fi
  sleep 1
done
cat "$preview_tmp/server.log" "$preview_tmp/tunnel.log" >&2
exit 1
