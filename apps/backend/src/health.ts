const timeoutMs = 2000;

export async function answersHealth(url: string): Promise<void> {
  const response = await fetch(new URL("/health", url), {
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!response.ok) throw new Error(`${url} answered ${response.status}`);
}
