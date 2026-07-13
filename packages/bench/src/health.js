export async function waitForHealth(url, timeoutMs = 120000) {
  const start = performance.now()
  const deadline = start + timeoutMs
  while (performance.now() < deadline) {
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(1000) })
      if (res.ok) return Math.round(performance.now() - start)
    } catch {
      // not up yet
    }
    await new Promise((r) => setTimeout(r, 100))
  }
  throw new Error(`health check timed out after ${timeoutMs}ms: ${url}`)
}
