#!/bin/sh
# Demo boot: fresh local chain + fresh DB each start (they must stay in sync)
set -e
export PORT="${PORT:-4001}"
rm -rf /app/backend/data/pgdata
cd /app/blockchain
npx hardhat node --hostname 127.0.0.1 > /tmp/hardhat.log 2>&1 &
for i in $(seq 1 60); do
  curl -s -X POST -H 'content-type: application/json' --data '{"jsonrpc":"2.0","method":"eth_chainId","params":[],"id":1}' http://127.0.0.1:8545 >/dev/null 2>&1 && break
  sleep 1
done
npm run deploy:local
cd /app/backend
npm run migrate
npm run seed
exec npm run start
