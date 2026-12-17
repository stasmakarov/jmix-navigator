import { readFile } from 'node:fs/promises';

export async function readTextFileOrNull(absolutePath: string): Promise<string | null> {
  try {
    return await readFile(absolutePath, 'utf8');
  } catch {
    return null;
  }
}