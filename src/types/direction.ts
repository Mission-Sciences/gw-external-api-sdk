/** Direction type definitions. */

export interface DirectionStep {
  attribute: string;
  options: DirectionOption[];
}

export interface DirectionOption {
  ready: boolean;
  missingInputs: string[];
  inputs: Record<string, unknown>;
  estimate(): Promise<{ estimatedTokens: number; reservedTokens: number }>;
  submit(params?: { budget?: { perQuery?: number } }): Promise<import('./query.js').Query>;
}

export interface Direction {
  options: DirectionOption[];
}
