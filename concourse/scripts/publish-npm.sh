#!/usr/bin/env bash
set -Eeuo pipefail

# Get CodeArtifact authorization token and endpoint
DOMAIN="${CODEARTIFACT_DOMAIN:-ghostdogbase}"
DOMAIN_OWNER="${CODEARTIFACT_DOMAIN_OWNER:-540845145946}"
REPOSITORY="${CODEARTIFACT_REPOSITORY:-sdk-packages}"
REGION="${AWS_DEFAULT_REGION:-us-east-1}"

CA_TOKEN="$(aws codeartifact get-authorization-token \
  --domain "$DOMAIN" \
  --domain-owner "$DOMAIN_OWNER" \
  --query authorizationToken \
  --output text \
  --region "$REGION" 2>&1)"

CA_ENDPOINT="$(aws codeartifact get-repository-endpoint \
  --domain "$DOMAIN" \
  --domain-owner "$DOMAIN_OWNER" \
  --repository "$REPOSITORY" \
  --format npm \
  --query repositoryEndpoint \
  --output text \
  --region "$REGION" 2>&1)"

if [[ -z "$CA_TOKEN" ]] || [[ "$CA_TOKEN" == *"Error"* ]]; then
  echo "ERROR: Could not retrieve CodeArtifact token"
  exit 1
fi

echo "Publishing to CodeArtifact: $CA_ENDPOINT"

cd gw-external-api-sdk-built
npm publish --access public \
  --registry "$CA_ENDPOINT" \
  --_auth "$(echo -n "aws:$CA_TOKEN" | base64)"
