import fs from 'fs';
import path from 'path';
import { logger } from '../../../common/utils/logger';

/**
 * Shared JSON disk persistence helper for local fallback caches when
 * PostgreSQL is unavailable in offline/dev test runs.
 */
export class VendorDiskStore {
  private static readonly dataDir = path.resolve(process.cwd(), 'data');

  static loadRecord<T>(fileName: string): Record<string, T> {
    try {
      const filePath = path.join(this.dataDir, fileName);
      if (!fs.existsSync(filePath)) return {};
      const raw = fs.readFileSync(filePath, 'utf-8');
      const parsed = JSON.parse(raw);
      return typeof parsed === 'object' && parsed !== null ? parsed : {};
    } catch {
      return {};
    }
  }

  static saveRecord<T>(fileName: string, data: Record<string, T>): void {
    try {
      if (!fs.existsSync(this.dataDir)) {
        fs.mkdirSync(this.dataDir, { recursive: true });
      }
      const filePath = path.join(this.dataDir, fileName);
      fs.writeFileSync(filePath, JSON.stringify(data, null, 2), 'utf-8');
    } catch (e) {
      logger.error(`Failed to persist ${fileName}:`, e);
    }
  }
}
