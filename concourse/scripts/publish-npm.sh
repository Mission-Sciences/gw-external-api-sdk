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

# Strip trailing slash from endpoint for use as registry key in .npmrc
CA_HOST="${CA_ENDPOINT#https:}"
CA_HOST="${CA_HOST%/}"

echo "Publishing to CodeArtifact: $CA_ENDPOINT"

# Configure npm to use CodeArtifact
{
  echo "@general-wisdom:registry=${CA_ENDPOINT}"
  echo "${CA_HOST}/:_authToken=${CA_TOKEN}"
} >> ~/.npmrc

cd gw-external-api-sdk-built
npm publish --access public
