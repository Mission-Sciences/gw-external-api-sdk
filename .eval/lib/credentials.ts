/**
 * Retrieves e2e-test credentials for the GW External API.
 *
 * Resolution order (stops at the first success):
 *  1. GW_CLIENT_ID + GW_CLIENT_SECRET env vars — set these in CI or for local overrides.
 *  2. gw-test-data MCP server via the opencode session API (opencode v2.5.1+).
 *  3. AWS: the gw-auth-dev-ext-sa-e2e-test Cognito app client (ghostdog-dev profile).
 *
 * Credentials are returned only in memory and must never be written to disk or logs.
 */
export async function getE2eCredentials(): Promise<{ clientId: string; clientSecret: string }> {
  // 1. Explicit env vars — CI or manual local override.
  const clientId = process.env['GW_CLIENT_ID'];
  const clientSecret = process.env['GW_CLIENT_SECRET'];
  if (clientId && clientSecret) {
    return { clientId, clientSecret };
  }

  // 2. gw-test-data MCP server via opencode session API (opencode v2.5.1+).
  //    The correct syntax changed from --method/--body to positional method + --data.
  try {
    const { execSync } = await import('node:child_process');
    const raw = execSync(
      "opencode api POST '/api/mcp/gw-test-data/get_credentials'" +
        " --data '{\"role\":\"org_member\",\"env\":\"ghostdog-dev\"}'",
      { encoding: 'utf8', timeout: 15_000, stdio: ['pipe', 'pipe', 'pipe'] },
    );
    const result = JSON.parse(raw) as { email?: string; clientId?: string; clientSecret?: string; password?: string };
    const id = result.clientId ?? result.email;
    const secret = result.clientSecret ?? result.password;
    if (id && secret) {
      return { clientId: id, clientSecret: secret };
    }
  } catch {
    // Fall through to next strategy.
  }

  // 3. AWS: describe the known e2e Cognito app client.
  //    Requires AWS credentials with cognito-idp:DescribeUserPoolClient on the gw-auth-dev pool.
  try {
    const { execSync } = await import('node:child_process');
    const raw = execSync(
      'aws cognito-idp describe-user-pool-client' +
        ' --user-pool-id us-east-1_yMqRDIh9x' +
        ' --client-id 7tvf37q6aajeast2fkhac843cb' +
        ' --region us-east-1' +
        ' --profile ghostdog-dev' +
        ' --query UserPoolClient.[ClientId,ClientSecret]' +
        ' --output json',
      { encoding: 'utf8', timeout: 15_000, stdio: ['pipe', 'pipe', 'pipe'] },
    );
    const [id, secret] = JSON.parse(raw) as [string, string];
    if (id && secret) {
      return { clientId: id, clientSecret: secret };
    }
  } catch {
    // Fall through to error.
  }

  throw new Error(
    'Failed to retrieve e2e credentials. ' +
      'Set GW_CLIENT_ID and GW_CLIENT_SECRET environment variables, ' +
      'or ensure the gw-test-data MCP server is wired in the active opencode session, ' +
      'or configure the ghostdog-dev AWS profile with cognito-idp access.',
  );
}
