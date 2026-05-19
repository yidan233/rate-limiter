#!/usr/bin/env bash
# Sends rapid requests to demonstrate rate limiting in action.
# Usage: ./scripts/load-test.sh [base_url]

BASE=${1:-http://localhost}
TOTAL=120
DELAY=0.1   # seconds between requests

echo "Sending $TOTAL requests to $BASE/api/users ..."
echo "Watch X-RateLimit-Remaining drop and HTTP 429s appear."
echo "---"

for i in $(seq 1 $TOTAL); do
  STATUS=$(curl -s -o /dev/null -w "%{http_code}" \
    -H "X-User-Id: user-42" \
    "$BASE/api/users")
  echo "Request $i → HTTP $STATUS"
  sleep $DELAY
done

echo "---"
echo "Done. Try with a premium key:"
echo "  curl -H 'X-Api-Key: premium-key-1' $BASE/api/users"
