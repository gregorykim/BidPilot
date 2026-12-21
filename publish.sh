#!/usr/bin/env bash
# Local preview through a temporary Cloudflare Quick Tunnel.
set -euo pipefail
cd -- "$(dirname -- "${BASH_SOURCE[0]}")"
if [[ "${1:-}" == '--help' ]]; then
  echo '사용: ./publish.sh [포트] (기본 8787). Ctrl+C로 서버와 터널을 종료합니다.'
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
  read -r -s -p '미리보기 비밀번호 설정: ' preview_password
  printf '\n'
  read -r -s -p '비밀번호 확인: ' preview_confirm
  printf '\n'
  [[ "$preview_password" == "$preview_confirm" ]] || { echo '비밀번호가 다릅니다.' >&2; exit 1; }
  printf '%s' "$preview_password" | node -e 'let s="";for await(const c of process.stdin)s+=c;process.stdout.write(JSON.stringify(s))' --input-type=module | node scripts/setup-password.mjs
  unset preview_password preview_confirm
fi
preview_tmp=$(mktemp -d)
server_pid=''
tunnel_pid=''
cleanup() {
  trap - EXIT INT TERM
  [[ -z "$tunnel_pid" ]] || kill "$tunnel_pid" 2>/dev/null || true
  [[ -z "$server_pid" ]] || kill "$server_pid" 2>/dev/null || true
  [[ -z "$tunnel_pid" ]] || wait "$tunnel_pid" 2>/dev/null || true
  [[ -z "$server_pid" ]] || wait "$server_pid" 2>/dev/null || true
  rm -rf -- "$preview_tmp"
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
BIDPILOT_PUBLIC_ORIGIN="$public_origin" node --env-file-if-exists=.env server.mjs >"$preview_tmp/server.log" 2>&1 &
server_pid=$!
ready=false
for ((i=0;i<50;i++)); do
  if ! kill -0 "$server_pid" 2>/dev/null; then cat "$preview_tmp/server.log" >&2; exit 1; fi
  if node -e 'fetch("http://127.0.0.1:"+process.env.PORT+"/status").then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))' 2>/dev/null; then ready=true; break; fi
  sleep 0.2
done
if [[ "$ready" != true ]]; then cat "$preview_tmp/server.log" >&2; echo '로컬 서버 준비 시간이 초과되었습니다.' >&2; exit 1; fi
printf '\n미리보기: %s\n로컬: http://127.0.0.1:%s\n비밀번호를 입력하면 진입합니다. Ctrl+C로 종료합니다.\n' "$public_origin" "$PORT"
while kill -0 "$server_pid" 2>/dev/null && kill -0 "$tunnel_pid" 2>/dev/null; do sleep 1; done
cat "$preview_tmp/server.log" "$preview_tmp/tunnel.log" >&2
exit 1
