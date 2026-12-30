const { Readable } = require('stream')
const getTags = require('git-semver-tags')
const getRawCommits = require('git-raw-commits')
const { releaseTypeFor, getReleaseType } = require('./bump')

jest.mock('git-semver-tags')
jest.mock('git-raw-commits')

const commit = (message, hash = 'a'.repeat(40)) => `${message}\n\n-hash-\n${hash}\n`
const reverted = 'b'.repeat(40)

describe('releaseTypeFor', () => {
  test.each([
    ['sem commits', [], 'patch'],
    ['mensagem vazia', [''], 'patch'],
    ['fix', ['fix: x'], 'patch'],
    ['feat', ['feat: x'], 'minor'],
    ['feat com escopo', ['feat(api): x'], 'minor'],
    ['escopo com parênteses', ['feat(a(b)): x'], 'minor'],
    ['sem espaço após os dois pontos', ['feat:x'], 'patch'],
    ['Feat maiúsculo', ['Feat: x'], 'patch'],
    ['"!" não é reconhecido', ['feat!: x'], 'patch'],
    ['BREAKING no rodapé', ['fix: x\n\ncorpo\n\nBREAKING CHANGE: y'], 'major'],
    ['BREAKING em lista e minúsculo', ['fix: x\n\n * breaking change y'], 'major'],
    ['BREAKING só no título', ['BREAKING CHANGE: y'], 'patch'],
    ['BREAKING CHANGES no plural', ['fix: x\n\nBREAKING CHANGES: y'], 'patch'],
    ['BREAKING sem nada depois', ['fix: x\n\nBREAKING CHANGE'], 'patch'],
    ['BREAKING depois de "---"', ['fix: x\n\n---\nBREAKING CHANGE: y'], 'patch'],
    ['BREAKING depois da linha de corte', ['fix: x\n# ------------------------ >8 ------------------------\nBREAKING CHANGE: y'], 'patch'],
    ['merge com BREAKING no corpo', ["Merge branch 'x'\n\nBREAKING CHANGE: y"], 'major'],
    ['merge não esconde o feat', ["Merge branch 'x'", 'feat: x'], 'minor'],
    ['BREAKING-CHANGE com hífen não conta', ['fix: x\n\nBREAKING-CHANGE: y'], 'patch'],
    ['linha de assinatura gpg antes do título', ['gpg: Signature made\nfeat: x'], 'minor'],
    ['fim de linha CRLF', ['feat: x\r\n\r\ncorpo'], 'minor'],
    ['quebras de linha antes do título', ['\n\nfeat: x'], 'minor'],
    ['título com separador de linha Unicode', ['feat: x\u2028y'], 'patch']
  ])('%s', (_, messages, expected) => {
    expect(releaseTypeFor(messages.map(message => commit(message)))).toBe(expected)
  })

  test.each([
    'Revert "feat: x"\n\nThis reverts commit ' + reverted + '.',
    'revert: feat: x\n\nThis reverts commit ' + reverted + '.'
  ])('commit revertido e o revert não contam: %p', revert => {
    expect(releaseTypeFor([commit(revert), commit('feat: x', reverted)])).toBe('patch')
  })

  test('só o primeiro revert é descartado junto com o revertido', () => {
    const other = 'c'.repeat(40)
    const commits = [
      commit('Revert "fix: a"\n\nThis reverts commit ' + reverted + '.', 'd'.repeat(40)),
      commit('Revert "fix: b"\n\nThis reverts commit ' + other + '.\n\nBREAKING CHANGE: y', 'e'.repeat(40)),
      commit('fix: a', reverted),
      commit('fix: b', other)
    ]
    expect(releaseTypeFor(commits)).toBe('major')
  })

  test('o revert que achou par sai junto, mesmo com BREAKING CHANGE', () => {
    const revert = 'Revert "fix: a"\n\nThis reverts commit ' + reverted + '.\n\nBREAKING CHANGE: y'
    expect(releaseTypeFor([commit(revert), commit('fix: a', reverted)])).toBe('patch')
  })

  test('o título é comparado sem os espaços das pontas no revert', () => {
    const revert = 'Revert "feat: x"\n\nThis reverts commit ' + reverted + '.'
    expect(releaseTypeFor([commit(revert), commit('feat: x ', reverted)])).toBe('patch')
  })

  const size = 200000
  test.each([
    ['revert sem marcador e muitos espaços', 'Revert ' + ' '.repeat(size) + 'x'],
    ['revert com muitas aspas e espaços', 'Revert "' + '" '.repeat(size)],
    ['revert com marcador incompleto repetido', 'Revert x ' + 'This reverts commit a '.repeat(size / 10)],
    ['título com muitos parênteses', 'feat(' + '): '.repeat(size) + '\u2028'],
    ['rodapé só com separadores', 'fix: x\n\n' + ' |*'.repeat(size) + 'BREAKING'],
    ['referências a issues', 'fix: x\n\ncloses ' + 'a/'.repeat(size) + '#'],
    ['menções e quebras de linha', 'fix: x\n\n' + '@-'.repeat(size) + '\n'.repeat(size) + 'x']
  ])('mensagem hostil termina rápido: %s', (_, message) => {
    const start = Date.now()
    releaseTypeFor([commit(message)])
    expect(Date.now() - start).toBeLessThan(1000)
  })
})

describe('getReleaseType', () => {
  test.each([
    [['v2.0.0', 'v1.0.0'], 'v2.0.0'],
    [[], '']
  ])('com as tags %p lê os commits a partir de %p', async (tags, from) => {
    getTags.mockImplementation(callback => callback(null, tags))
    getRawCommits.mockReturnValue(Readable.from([commit('feat: x')]))

    expect(await getReleaseType()).toBe('minor')
    expect(getRawCommits).toHaveBeenLastCalledWith({ format: '%B%n-hash-%n%H', from })
  })
})
