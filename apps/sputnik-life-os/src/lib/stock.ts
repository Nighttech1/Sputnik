/** Rotating stock photos — replace later with user assets. */
export const STOCK = [
  'https://cdn.21st.dev/assets/mirror/f2/f2b2a055966c6c1681569e43db628e02b5f32ce532c436bd05b2889a78914819.jpg',
  'https://cdn.21st.dev/assets/mirror/1c/1c9069d4c0e2ec6e906649d4872849733f11e1d5bc9acc77afa11d51300e042f.jpg',
  'https://cdn.21st.dev/assets/mirror/02/02f7ddc201e97fad2664c317fa4182a86cd41174d0618f09d41b712cafd243be.jpg',
  'https://cdn.21st.dev/assets/mirror/ba/ba0e6341e9bf5eefa9dd354dce1cdc4a0ca745a5b6f338b0271000f1b7fc3248.jpg',
  'https://cdn.21st.dev/assets/mirror/c1/c12cf6dc6daca5173fd0bfc4b1562743c92e8f1fb17efa224098180d940ba880.jpg',
  'https://cdn.21st.dev/assets/mirror/03/03e08e6b748cd888b6c4bb295b1348148830b5cfc87cce5ecb1ad62b4dd79fb3.jpg',
  'https://cdn.21st.dev/assets/mirror/94/94f309ffe240e6252865b9a1fe6fc11c086414e7271e8565aae29d9e75dcfc44.jpg',
  'https://cdn.21st.dev/assets/mirror/dd/dd7374e5608609dce96fedb6220383770fe180d2d2e9f41f9b3c22ccfa5b654e.jpg',
]

export function stockAt(i: number) {
  return STOCK[Math.abs(i) % STOCK.length]
}

export function excerpt(text: string, n = 110) {
  const t = text.replace(/\s+/g, ' ').trim()
  if (!t) return 'Milestone vision — открой, чтобы написать путь.'
  return t.length > n ? `${t.slice(0, n)}…` : t
}

export function splitParagraphs(text: string): string[] {
  const parts = text
    .split(/\n{2,}|\r\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean)
  return parts.length ? parts : text.trim() ? [text.trim()] : []
}
