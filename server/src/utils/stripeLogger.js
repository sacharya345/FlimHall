import { appendFileSync, existsSync, mkdirSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
export const STRIPE_LOG_FILE_PATH = resolve(__dirname, '../../logs/stripe-payments.log');

export function appendStripeLog(event, payload = {}) {
  try {
    mkdirSync(dirname(STRIPE_LOG_FILE_PATH), { recursive: true });
    const entry = {
      timestamp: new Date().toISOString(),
      event,
      ...payload
    };
    appendFileSync(STRIPE_LOG_FILE_PATH, `${JSON.stringify(entry)}\n`, 'utf8');
    return entry;
  } catch (error) {
    console.error('Failed to write Stripe payment log:', error);
    return null;
  }
}

export function readRecentStripeLogs(limit = 50) {
  try {
    if (!existsSync(STRIPE_LOG_FILE_PATH)) {
      return [];
    }
    const content = readFileSync(STRIPE_LOG_FILE_PATH, 'utf8').trim();
    if (!content) return [];
    const lines = content.split('\n').filter(Boolean);
    return lines
      .slice(-limit)
      .reverse()
      .map((line) => {
        try {
          return JSON.parse(line);
        } catch {
          return { timestamp: new Date().toISOString(), event: 'RAW_LOG', raw: line };
        }
      });
  } catch {
    return [];
  }
}
