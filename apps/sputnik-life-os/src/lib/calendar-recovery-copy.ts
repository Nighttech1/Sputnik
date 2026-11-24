// Device-local snapshots preserve events that were unchecked during a reconciliation.
async function openCopies(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open('sputnik-calendar-recovery', 1)
    req.onupgradeneeded = () => req.result.createObjectStore('copies', {autoIncrement:true})
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
}

export async function keepCalendarCopy(raw: string) {
  const db = await openCopies()
  try {
    await new Promise<void>((resolve,reject) => {
      const tx = db.transaction('copies','readwrite')
      tx.objectStore('copies').add({ savedAt: new Date().toISOString(), events: JSON.parse(raw) })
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
    if (!copies.length) throw new Error('На этом устройстве ещё не было сверки календаря.')
    const url = URL.createObjectURL(new Blob([JSON.stringify(copies,null,2)],{type:'application/json'}))
    const a = document.createElement('a')
    a.href = url
    a.download = 'sputnik-calendars-before-review.json'
    a.click()
    setTimeout(() => URL.revokeObjectURL(url), 30000)
  } finally { db.close() }
}
