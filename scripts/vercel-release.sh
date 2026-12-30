#!/bin/sh
# Scope only commits explicitly marked for a single project. Vercel's
# ignore step returns zero to skip. The build step uses normal exit codes.
subject=$(git log -1 --format=%s 2>/dev/null) || subject=$VERCEL_GIT_COMMIT_MESSAGE
allowed=yes
case "$subject" in
  "[market-simulator-only]"*|"")
    case "${VERCEL_URL:-$VERCEL_BRANCH_URL}" in
      market-simulator-*) ;;
      *) allowed=no ;;
    esac ;;
esac
if [ "$1" = ignore ]; then
  [ "$allowed" = no ]
else
  [ "$allowed" = yes ] || { echo "Release restricted to market-simulator"; exit 1; }
fi
