#!/usr/bin/env bash
set -Eeuo pipefail

# Fetch npm token from AWS SSM and configure npm
SSM_PATH="${NPM_TOKEN_SSM_PATH:-/gw-agents/npm-auth-token}"
NPM_TOKEN="$(aws ssm get-parameter --name "$SSM_PATH" --with-decryption --query "Parameter.Value" --output text 2>&1)"

if [[ "$NPM_TOKEN" == *"ParameterNotFound"* ]] || [[ -z "$NPM_TOKEN" ]]; then
  echo "ERROR: Could not retrieve npm token from SSM $SSM_PATH"
  exit 1
fi

echo "//registry.npmjs.org/:_authToken=${NPM_TOKEN}" >> ~/.npmrc
echo "Configured npm with token from SSM"

cd gw-external-api-sdk-built
npm publish --provenance --access public
