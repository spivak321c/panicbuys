export async function readApiResponse<T>(response: Response): Promise<T> {
  const raw = await response.text();
  let payload: unknown = null;

  if (raw) {
    try {
      payload = JSON.parse(raw) as unknown;
    } catch {
      payload = null;
    }
  }

  if (!response.ok) {
    const message =
      payload &&
      typeof payload === 'object' &&
      'error' in payload &&
      typeof payload.error === 'string'
        ? payload.error
        : `API endpoint returned HTTP ${response.status}. The endpoint may be missing from the Vercel deployment.`;
    throw new Error(message);
  }

  if (!payload || typeof payload !== 'object') {
    throw new Error('The API returned an empty or invalid response.');
  }

  return payload as T;
}
