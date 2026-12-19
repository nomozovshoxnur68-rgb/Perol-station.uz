/** Qurilma nomi: "Mozilla/5.0 (Windows NT 10.0...) Chrome/131..." → "Chrome · Windows" */
export function describeAgent(agent: string | null): string {
  if (!agent) return '—'
  // Ulangan telefonning nomi ("Chrome · Android") — allaqachon tayyor
  if (agent.includes(' · ')) return agent.slice(0, 60)
  const browser = /Edg\//.test(agent)
    ? 'Edge'
    : /OPR\/|Opera/.test(agent)
      ? 'Opera'
      : /YaBrowser/.test(agent)
        ? 'Yandex'
        : /Firefox\//.test(agent)
          ? 'Firefox'
          : /Chrome\/|CriOS/.test(agent)
            ? 'Chrome'
            : /Safari\//.test(agent)
              ? 'Safari'
              : null
  const system = /Android/.test(agent)
    ? 'Android'
    : /iPhone|iPad|iOS/.test(agent)
      ? 'iOS'
      : /Windows/.test(agent)
        ? 'Windows'
        : /Mac OS X|Macintosh/.test(agent)
          ? 'macOS'
          : /Linux/.test(agent)
            ? 'Linux'
            : null
  const parts = [browser, system].filter(Boolean)
  return parts.length > 0 ? parts.join(' · ') : agent.slice(0, 40)
}
