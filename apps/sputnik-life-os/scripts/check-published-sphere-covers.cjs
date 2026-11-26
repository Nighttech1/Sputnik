const {chromium} = require('playwright')

async function main() {
  const site = 'https://sputnik.nighttech.ru'
  const response = await fetch(site + '/api/sync')
  if (!response.ok) throw Error('Cannot read sphere cover references')
  const {spheres} = await response.json()
  const urls = spheres.flatMap(sphere => {
    const src = sphere.image || sphere.imageUrl
    if (!src) return []
    const url = new URL(src, site)
    return url.origin === site && url.pathname.startsWith('/images/vps/') ? [url.href] : []
  })
  const browser = await chromium.launch()
  try {
    const page = await browser.newPage()
    await page.route(site + '/cover-test', route => route.fulfill({
      contentType: 'text/html', body: '<!doctype html><title>Sphere cover verification</title>'
    }))
    await page.goto(site + '/cover-test')
    const loaded = await page.evaluate(async urls => {
      const dimensions = await Promise.all(urls.map(async src => {
        const img = new Image()
        img.src = src
        await img.decode()
        return img.naturalWidth > 0 && img.naturalHeight > 0
      }))
      return dimensions.filter(Boolean).length
    }, urls)
    if (loaded !== urls.length) throw Error('One or more covers could not be decoded')
    console.log('Decoded sphere covers:', loaded, 'of', urls.length)
  } finally {
    await browser.close()
  }
}

main().catch(err => { console.error(err.message); process.exitCode = 1 })
