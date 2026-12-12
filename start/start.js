const query = new URLSearchParams(location.search)

function isWeb (url) {
  return URL.canParse(url) && ['http:', 'https:'].includes(new URL(url).protocol)
}

for (const url of JSON.parse(query.get('instances') ?? '[]').filter(isWeb)) {
  const item = document.createElement('li')
  const link = document.createElement('a')
  link.href = url
  link.textContent = url
  item.append(link)
  document.getElementById('instances').append(item)
}

const failed = query.get('failed')
if (failed && isWeb(failed)) {
  document.getElementById('failed-url').textContent = failed
  document.getElementById('failed-error').textContent = query.get('error') ?? ''
  document.getElementById('retry').href = failed
  document.getElementById('failed').hidden = false
}

document.getElementById('add').addEventListener('submit', (event) => {
  event.preventDefault()
  const text = document.getElementById('url').value.trim()
  if (!text) return
  // A Tuna on this computer is served without TLS.
  const local = /^(localhost|127\.0\.0\.1|\[::1\])(:|\/|$)/.test(text)
  const url = text.includes('://') ? text : `${local ? 'http' : 'https'}://${text}`
  if (isWeb(url)) location.href = url
})
