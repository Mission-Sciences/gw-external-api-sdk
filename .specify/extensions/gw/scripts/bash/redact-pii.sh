#!/usr/bin/env bash
set -Eeuo pipefail
[ "${DEBUG:-}" == "true" ] && set -x
#
# redact-pii.sh - mechanical PII and secret redaction for captured bug signals.
#
# Usage: redact-pii.sh < raw.txt > redacted.txt
#
# Replaces, in order: JWTs, bearer/basic credentials, credential-named key=value and JSON pairs
# (token, secret, password, api_key, apikey, authorization, cookie, session, signature), AWS
# access key ids, GW SDK keys (gwsk_...), email addresses, phone numbers, IPv4 addresses, and
# long opaque strings (32+ characters mixing upper case, lower case and digits, so lower-case
# hex ids such as commit SHAs and Sentry event ids survive). Each match becomes a typed
# placeholder such as [REDACTED:email].
#
# This pass cannot recognise personal names or street addresses; speckit.gw.bug-intake removes
# those by reading the redacted text before writing signal.md.

if [ $# -gt 0 ]; then
  echo "usage: redact-pii.sh < raw.txt > redacted.txt" >&2
  exit 2
fi

command -v perl >/dev/null || { echo "redact-pii: perl not found" >&2; exit 1; }

perl -pe '
  s/\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}/[REDACTED:jwt]/g;
  s/\b(Bearer|Basic)\s+[A-Za-z0-9._~+\/=-]{8,}/$1 [REDACTED:credential]/gi;
  s/(["\x27]?(?:[A-Za-z0-9_-]*(?:token|secret|password|passwd|api[_-]?key|apikey|authorization|cookie|session(?:[_-]?id)?|signature))["\x27]?\s*[:=]\s*)("[^"]*"|\x27[^\x27]*\x27|[^\s&,;}]+)/$1"[REDACTED:secret]"/gi;
  s/\b(AKIA|ASIA)[A-Z0-9]{16}\b/[REDACTED:aws-key]/g;
  s/\bgwsk_[A-Za-z0-9]{8,}/[REDACTED:gw-sdk-key]/g;
  s/\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/[REDACTED:email]/g;
  s/(?<![\w.-])(?:\+?\d{1,3}[\s.-]?)?(?:\(\d{3}\)|\d{3})[\s.-]\d{3}[\s.-]\d{4}(?![\w.-])/[REDACTED:phone]/g;
  s/\b(?:(?:25[0-5]|2[0-4]\d|1?\d?\d)\.){3}(?:25[0-5]|2[0-4]\d|1?\d?\d)\b/[REDACTED:ip]/g;
  s/(?<![A-Za-z0-9+_-])(?=[A-Za-z0-9+_-]*\d)(?=[A-Za-z0-9+_-]*[a-z])(?=[A-Za-z0-9+_-]*[A-Z])[A-Za-z0-9+_-]{32,}={0,2}(?![A-Za-z0-9+_-])/[REDACTED:opaque]/g;
'
