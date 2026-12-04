/** File type definitions. */

export interface StoredFile {
  name: string;
  kind: string;
  sourceAddress: string;
  attribute: string;
  missingCopy?: { reason: string };
  link(): Promise<string>;
  save(localPath: string): Promise<void>;
}
