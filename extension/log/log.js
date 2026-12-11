// Test log page: lists what the extension decided on each product page and
// saves it as a file in Downloads (workerowned-test-log.json).

const cell = (text, className) => {
  const td = document.createElement('td')
  td.textContent = text ?? ''
  if (className) td.className = className
  return td
}

async function render() {
  const { testLog = [] } = await chrome.storage.local.get('testLog')
  document.getElementById('count').textContent = `${testLog.length} pages`
  const tbody = document.getElementById('rows')
  tbody.replaceChildren()
  for (const e of [...testLog].reverse()) {
    const tr = document.createElement('tr')
    let host = ''
    try { host = new URL(e.url).hostname.replace(/^www\./, '') } catch {}
    tr.append(
      cell(e.outcome, 'o ' + e.outcome),
      cell(host, 'site'),
      cell(e.title),
      cell(e.match ? `${e.match} @${e.store}` : e.via ? `${e.via} -> ${e.open}` : ''),
    )
    tbody.appendChild(tr)
  }
}

document.getElementById('save').onclick = async () => {
  const { testLog = [] } = await chrome.storage.local.get('testLog')
  const blob = new Blob([JSON.stringify(testLog, null, 2)], { type: 'application/json' })
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = 'workerowned-test-log.json'
  a.click()
}

document.getElementById('clear').onclick = async () => {
  await chrome.storage.local.remove('testLog')
  render()
}

render()
