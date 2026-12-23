// Test log page: lists what the extension decided on each product page and
// saves it as a file in Downloads (workerowned-test-log.json, or
// workerowned-test-log-Will.json from Will's own copy).

const cell = (text, className) => {
  const td = document.createElement('td')
  td.textContent = text ?? ''
  if (className) td.className = className
  return td
}

const hostOf = (url) => { try { return new URL(url).hostname.replace(/^www\./, '') } catch { return '' } }

async function render() {
  const { testLog = [] } = await chrome.storage.local.get('testLog')
  document.getElementById('count').textContent = `${testLog.length} entries`
  // Amazon pages the extension checked itself (see selfCheck in detect.js)
  const checks = testLog.filter(e => /^check-/.test(e.outcome) && /(^|\.)amazon\./.test(hostOf(e.url)))
  const bad = checks.filter(e => e.outcome === 'check-problem')
  document.getElementById('checks').textContent = checks.length
    ? `Amazon self-check: ${checks.length} pages, ${checks.length - bad.length} read correctly, ${bad.length} to look at.` : ''
  const tbody = document.getElementById('rows')
  tbody.replaceChildren()
  for (const e of [...testLog].reverse()) {
    const tr = document.createElement('tr')
    tr.append(
      cell(e.outcome, 'o ' + e.outcome),
      cell(hostOf(e.url), 'site'),
      cell(e.title),
      cell(e.problems ? e.problems.join(', ') : e.match ? `${e.match} @${e.store}` : e.via ? `${e.via} -> ${e.open}` : ''),
    )
    tbody.appendChild(tr)
  }
}

document.getElementById('save').onclick = async () => {
  const { testLog = [] } = await chrome.storage.local.get('testLog')
  const blob = new Blob([JSON.stringify(testLog, null, 2)], { type: 'application/json' })
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  // An unpacked extension's ID comes from its folder path, so this one is
  // Will's copy loaded from /Applications/worker-owned/extension
  const mine = chrome.runtime.id === 'edpmhbnoeohmhihfjjemjlepmjeddmha'
  a.download = mine ? 'workerowned-test-log-Will.json' : 'workerowned-test-log.json'
  a.click()
}

document.getElementById('clear').onclick = async () => {
  await chrome.storage.local.remove('testLog')
  render()
}

render()
