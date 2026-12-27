#!/bin/sh
# Vercel's ignored build step uses 0 to keep the live deployment and 1 to build.
# Let previews run before the coordinated EC2 release.
if [ "$VERCEL_ENV" = preview ] || [ "$VERCEL_ENV" = development ]; then
    exit 1
fi

# A GET never generates a case or spends a credit. Only the new Django route
# answers with both the authentication challenge and a POST method.
if [ -n "$NEXT_PUBLIC_API_URL" ]; then
    url="${NEXT_PUBLIC_API_URL%/}/api/ai/integrated-case/"
    if response=$(curl -s --max-time 12 -D - -o /dev/null -w '%{http_code}' "$url") &&
        [ "$(printf '%s\n' "$response" | tail -n 1)" = 401 ] &&
        printf '%s\n' "$response" | grep -Eiq '^allow:.*[ ,]POST([,[:space:]]|$)'; then
        exit 1
    fi
fi

echo "Keeping the live site until the study API is ready. Verify the EC2 migration and redeploy."
exit 0
