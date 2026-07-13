export async function waitForHealth(url, timeoutMs = 120000, startEpochMs) {
  const t0 = startEpochMs !== undefined ? startEpochMs : Date.now()
  const deadline = t0 + timeoutMs
  while (Date.now() < deadline) {
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(1000) })
      if (res.ok) return Date.now() - t0
    } catch {
      // not up yet
    }
    await new Promise((r) => setTimeout(r, 100))
  }
  throw new Error(`health check timed out after ${timeoutMs}ms: ${url}`)
}
