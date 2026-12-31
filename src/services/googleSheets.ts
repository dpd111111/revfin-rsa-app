export type GoogleSheetTab =
  | 'tickets'
  | 'daily_sessions'
  | 'inventory_logs'
  | 'pending_shortages'
  | 'team_members';

export interface SheetSyncResult {
  ok: boolean;
  skipped?: boolean;
  reason?: string;
}

/**
 * Reusable Google Sheets sync helper.
 * 1. Sends payload through backend proxy POST /api/sheets/sync (uses server SHEET_WEBHOOK_URL).
 * 2. If server URL is unset and VITE_SHEET_WEBHOOK_URL is configured, sends directly.
 * 3. If neither is configured, gracefully skips with a console warning (never crashes app).
 */
export async function syncToGoogleSheet(
  sheetName: GoogleSheetTab,
  payload: Record<string, unknown>
): Promise<SheetSyncResult> {
  const sanitizedPayload = sanitizeForSheet(payload);

  try {
    const proxyRes = await fetch('/api/sheets/sync', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sheetName, payload: sanitizedPayload }),
    });

    if (proxyRes.ok) {
      const data = (await proxyRes.json()) as SheetSyncResult;
      if (data.ok || !data.skipped) {
        return data;
      }
    }
  } catch {
    // Fall through to optional VITE_SHEET_WEBHOOK_URL check
  }

  const clientWebhookUrl = (
    import.meta.env.VITE_SHEET_WEBHOOK_URL as string | undefined
  )?.trim();

  if (!clientWebhookUrl) {
    console.warn(
      `[GoogleSheets] Skipped sync for "${sheetName}" — set SHEET_WEBHOOK_URL (recommended) or VITE_SHEET_WEBHOOK_URL to enable live sync.`
    );
    return {
      ok: false,
      skipped: true,
      reason: 'Google Sheet webhook URL not configured.',
    };
  }

  try {
    const response = await fetch(clientWebhookUrl, {
      method: 'POST',
      mode: 'no-cors',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        sheetName,
        timestamp: new Date().toISOString(),
        data: sanitizedPayload,
      }),
    });
    return { ok: response.type === 'opaque' || response.ok };
  } catch (error) {
    console.warn(`[GoogleSheets] Sync failed for "${sheetName}":`, error);
    return {
      ok: false,
      skipped: true,
      reason: error instanceof Error ? error.message : 'Network error',
    };
  }
}

function sanitizeForSheet(input: Record<string, unknown>): Record<string, unknown> {
  const output: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(input)) {
    if (key === 'passwordHash' || key === 'passwordSalt' || key === 'password') {
      continue;
    }
    if (typeof value === 'string' && value.startsWith('data:image/')) {
      output[key] = '[PHOTO_DATA_URL_OMITTED]';
    } else if (value === undefined) {
      continue;
    } else {
      output[key] = value;
    }
  }
  return output;
}
