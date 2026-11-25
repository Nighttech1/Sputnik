// Keep legacy unsent data in the existing device-local recovery archive.
async function openCopies(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open('sputnik-calendar-recovery', 1)
    req.onupgradeneeded = () => req.result.createObjectStore('copies', {autoIncrement:true})
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
}

export async function keepRecoveryCopy(snapshot: Record<string, string | null>) {
  const bytes = new TextEncoder().encode(JSON.stringify(snapshot))
  const hash = await crypto.subtle.digest('SHA-256', bytes)
  const fingerprint = Array.from(new Uint8Array(hash), b => b.toString(16).padStart(2, '0')).join('')
  const db = await openCopies()
  try {
    await new Promise<void>((resolve,reject) => {
      const tx = db.transaction('copies','readwrite')
      tx.objectStore('copies').put({ savedAt: new Date().toISOString(), snapshot },
        'legacy-' + fingerprint)
      tx.oncomplete = () => resolve()
      tx.onabort = () => reject(tx.error)
    })
  } finally { db.close() }
}

export async function downloadCalendarCopies() {
  const db = await openCopies()
  try {
    const copies = await new Promise<unknown[]>((resolve, reject) => {
      const req = db.transaction('copies').objectStore('copies').getAll()
      req.onsuccess = () => resolve(req.result)
      req.onerror = () => reject(req.error)
    })
    if (!copies.length) throw new Error('На этом устройстве ещё нет резервных копий прежних правок.')
    const url = URL.createObjectURL(new Blob([JSON.stringify(copies,null,2)],{type:'application/json'}))
    const a = document.createElement('a')
    a.href = url
    a.download = 'sputnik-device-recovery.json'
    a.click()
    setTimeout(() => URL.revokeObjectURL(url), 30000)
  } finally { db.close() }
}
