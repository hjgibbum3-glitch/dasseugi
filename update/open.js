// This entry also runs inside the old cached HTML, before the notebook app mounts.
const root = new URL('../', location.href)
const status = document.getElementById('root')
status.setAttribute('role', 'status')
status.style.cssText =
  'max-width:30rem;margin:14vh auto;padding:1.25rem;font:1rem/1.7 system-ui;color:#282b32'
document.title = '말꼬리 업데이트'
status.textContent = '말꼬리 최신 버전을 여는 중…'

function activated(worker) {
  return new Promise((resolve, reject) => {
    function changed() {
      if (worker.state === 'activated') finish(resolve)
      if (worker.state === 'redundant') finish(reject)
    }
    function finish(done) {
      clearTimeout(timeout)
      worker.removeEventListener('statechange', changed)
      done()
    }
    const timeout = setTimeout(() => finish(reject), 45000)
    worker.addEventListener('statechange', changed)
    changed()
  })
}

async function openLatest() {
  // Legacy workers cache index.html but let a subresource request for the directory reach the server.
  const check = new URL(root)
  check.searchParams.set('check', Date.now().toString(36))
  const response = await fetch(check, { cache: 'no-store' })
  if (!response.ok) throw new Error('Release unavailable')
  const html = new DOMParser().parseFromString(await response.text(), 'text/html')
  const release = html.querySelector('meta[name="talktail-build"]')?.content
  if (!/^[a-f0-9]{12}$/.test(release ?? '')) throw new Error('Release unavailable')
  const target = new URL(root)
  if (new URL(location.href).searchParams.get('open') !== 'board')
    target.searchParams.set('open', 'spaces')
  if ('serviceWorker' in navigator && window.isSecureContext) {
    const url = new URL('sw.js', root)
    url.searchParams.set('release', release)
    const registration = await navigator.serviceWorker.register(url, {
      scope: root.href,
      updateViaCache: 'none',
    })
    const worker = registration.installing || registration.waiting || registration.active
    if (!worker || worker.scriptURL !== url.href) throw new Error('Update did not start')
    await activated(worker)
  }
  location.replace(target)
}

openLatest().catch(() => {
  const again = document.createElement('button')
  again.textContent = '다시 시도'
  again.onclick = () => location.reload()
  const home = document.createElement('a')
  home.href = root.href
  home.textContent = '내 메모 열기'
  const message = document.createElement('p')
  message.textContent = '최신 버전을 받지 못했어요. 인터넷 연결을 확인한 뒤 다시 시도해 주세요.'
  status.replaceChildren(message, again, '　', home)
})
