export const LANG_COLORS = {
  'node-fastify': '#68a063',
  'go-gin': '#00add8',
  'rust-axum': '#dea584',
  'java-spring': '#f89820',
}

export const FALLBACK_COLORS = ['#5470c6', '#91cc75', '#fac858', '#ee6666']

export const colorOf = (name, i = 0) => LANG_COLORS[name] ?? FALLBACK_COLORS[i % FALLBACK_COLORS.length]
