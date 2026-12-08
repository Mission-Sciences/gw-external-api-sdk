/**
 * Retrieves e2e-test credentials from the gw-test-data MCP server.
 * Credentials are returned only in memory and must never be written to disk or logs.
 */
export async function getE2eCredentials(): Promise<{ clientId: string; clientSecret: string }> {
  // Prefer explicit env vars (CI or local override) over the MCP server.
  const clientId = process.env['GW_CLIENT_ID'];
  const clientSecret = process.env['GW_CLIENT_SECRET'];
  if (clientId && clientSecret) {
    return { clientId, clientSecret };
  }

  // Fall back to the gw-test-data MCP server credential store.
  // This requires the opencode session to have the gw-test-data server wired.
  try {
    // Dynamic import keeps the credential logic tree-shakeable from the SDK itself.
    const { execSync } = await import('node:child_process');

    // Invoke via opencode API to reach the MCP server in the running session.
    const raw = execSync(
      'opencode api /mcp/gw-test-data/get_credentials' +
        ' --method POST' +
        ' --body \'{"role":"org_member","env":"ghostdog-dev"}\'',
      { encoding: 'utf8', timeout: 15_000 },
    );
    const result = JSON.parse(raw) as { email?: string; clientId?: string; clientSecret?: string; password?: string };
    const id = result.clientId ?? result.email;
    const secret = result.clientSecret ?? result.password;
    if (!id || !secret) {
      throw new Error('gw-test-data returned incomplete credentials (missing clientId or clientSecret)');
    }
    return { clientId: id, clientSecret: secret };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    // Scrub any credential-looking values from the error message before surfacing.
    throw new Error(
      `Failed to retrieve e2e credentials. ` +
        `Set GW_CLIENT_ID and GW_CLIENT_SECRET environment variables as a fallback. ` +
        `MCP error: ${msg.replace(/client[_-]?secret[^\s]*/gi, '[REDACTED]')}`,
    );
  }
}
