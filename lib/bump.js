// Calcula o tipo da próxima versão a partir dos commits desde a última tag.
// Reproduz conventional-recommended-bump 6.1.0 com o preset angular 5.x, sem as
// expressões regulares com retrocesso do conventional-commits-parser (ReDoS).
// As peculiaridades marcadas abaixo são do comportamento original e foram mantidas.
const { promisify } = require('util')
const getTags = promisify(require('git-semver-tags'))
const getRawCommits = require('git-raw-commits')

const SCISSOR = '# ------------------------ >8 ------------------------'
const LINE_TERMINATOR = /[\n\r\u2028\u2029]/
// só o rodapé ou o corpo contam; "feat!:" não é reconhecido pelo preset
const BREAKING_NOTE = /^[\s|*]*BREAKING CHANGE[:\s]/i
const GPG_LINE = /^\s*gpg:/

function trimNewlines (text) {
  let start = 0
  let end = text.length
  while (start < end && (text[start] === '\r' || text[start] === '\n')) start++
  while (end > start && (text[end - 1] === '\r' || text[end - 1] === '\n')) end--
  return text.slice(start, end)
}

// tipo(escopo): assunto
function parseType (header) {
  if (LINE_TERMINATOR.test(header)) return null
  const type = /^\w*/.exec(header)[0]
  const rest = header.slice(type.length)
  const matches = rest.startsWith(': ') || (rest[0] === '(' && rest.indexOf('): ', 1) !== -1)
  return (matches && type) || null
}

// Equivale a /^(?:Revert|revert:)\s"?([\s\S]+?)"?\s*This reverts commit (\w*)\./i,
// em tempo linear.
function parseRevert (raw) {
  const prefix = /^(?:Revert|revert:)\s/i.exec(raw)
  if (!prefix) return null

  const position = prefix[0].length
  const starts = raw[position] === '"' ? [position + 1, position] : [position]

  for (const start of starts) {
    const marker = /This reverts commit (\w*)\./gi
    marker.lastIndex = start + 1
    const match = marker.exec(raw)
    if (match) {
      let end = match.index
      while (end > 0 && /\s/.test(raw[end - 1])) end--
      if (raw[end - 1] === '"') end--
      return { header: raw.slice(start, Math.max(end, start + 1)), hash: match[1] || null }
    }
  }
  return null
}

function parseCommit (raw) {
  let lines = trimNewlines(raw).split(/\r?\n/)
  const scissor = lines.indexOf(SCISSOR)
  if (scissor !== -1) lines = lines.slice(0, scissor)
  const [header = '', ...rest] = lines.filter(line => !GPG_LINE.test(line))

  const notes = []
  const fields = {}
  let field

  for (const line of rest) {
    // uma linha "-nome-" abre um campo (é assim que "-hash-" é lido). Por isso,
    // um BREAKING CHANGE depois de uma linha "---" não conta.
    if (line.length > 1 && line.startsWith('-') && line.endsWith('-') && !LINE_TERMINATOR.test(line)) {
      field = line.slice(1, -1)
    } else if (field) {
      fields[field] = fields[field] ? `${fields[field]}\n${line}` : line
    } else if (BREAKING_NOTE.test(line)) {
      notes.push(line)
    }
  }

  return { header, type: parseType(header), notes, revert: parseRevert(raw), ...fields }
}

function trim (value) {
  return typeof value === 'string' ? value.trim() : value
}

// Como no conventional-commits-filter 2.x: sai o commit revertido, mas só o
// primeiro commit de revert que encontrou par é descartado junto.
function filterReverted (commits) {
  const reverts = commits.filter(commit => commit.revert)
  const matched = []

  const kept = commits.filter(commit => {
    const revert = reverts.find(({ revert }) =>
      trim(commit.header) === trim(revert.header) && trim(commit.hash) === trim(revert.hash))
    if (revert) matched.push(revert.hash)
    return !revert
  })

  return kept.filter(commit => matched.indexOf(commit.hash) !== 0)
}

// sem commit relevante (ou sem nenhum commit) o resultado é patch
function releaseTypeFor (rawCommits) {
  const commits = filterReverted(rawCommits.map(parseCommit))
  if (commits.some(commit => commit.notes.length > 0)) return 'major'
  if (commits.some(commit => commit.type === 'feat')) return 'minor'
  return 'patch'
}

function readRawCommits (from) {
  return new Promise((resolve, reject) => {
    const chunks = []
    getRawCommits({ format: '%B%n-hash-%n%H', from })
      .on('data', chunk => chunks.push(chunk.toString()))
      .on('error', reject)
      .on('end', () => resolve(chunks))
  })
}

async function getReleaseType () {
  // a tag mais recente no histórico do HEAD, que não é necessariamente a maior
  const [from = ''] = await getTags()
  return releaseTypeFor(await readRawCommits(from))
}

module.exports = {
  getReleaseType,
  releaseTypeFor
}
