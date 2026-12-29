const { execFileSync } = require('child_process')
const { version } = require('../package.json')

jest.mock('../lib/tags')
jest.mock('../lib/steps', () => ({
  askForGmudTitle: jest.fn(),
  fetchUpdates: jest.fn(),
  lookForLastTag: jest.fn(),
  printChanges: jest.fn(),
  askToProceed: jest.fn(),
  updatePackageJson: jest.fn(),
  applyTagAndPush: jest.fn()
}))

const help = `Options:
  --help     Show help                                                 [boolean]
  --version  Show version number                                       [boolean]
`

const print = args =>
  execFileSync(process.execPath, [require.resolve('./release'), ...args], { encoding: 'utf8' })

const release = args => new Promise(resolve => {
  jest.resetModules()
  jest.spyOn(process, 'exit').mockImplementation(code => { throw new Error(`exit ${code}`) })
  const steps = require('../lib/steps')
  steps.applyTagAndPush.mockImplementation(() => resolve(steps))
  process.argv = ['node', 'releaser', ...args]
  require('./release')
})

describe('release', () => {
  test.each([
    [['--help']],
    [['help']],
    [['--dry-run', '--help']],
    [['--help', '--version']]
  ])('given %j it should only print the help', args => {
    expect(print(args)).toBe(help)
  })

  test.each([
    [['--version']],
    [['--version', '--help']]
  ])('given %j it should only print the version', args => {
    expect(print(args)).toBe(`${version}\n`)
  })

  test.each([
    [[]],
    [['--', 'help']],
    [['help', 'me']]
  ])('given %j it should release without options', async args => {
    const steps = await release(args)
    expect(steps.fetchUpdates).toHaveBeenCalledWith({ dryRun: undefined })
    expect(steps.lookForLastTag).toHaveBeenCalledWith({ majorVersion: undefined })
    expect(steps.updatePackageJson).not.toHaveBeenCalled()
  })

  test.each([
    [['-d']],
    [['--dry-run']]
  ])('given %j it should only simulate the release', async args => {
    const steps = await release([...args, '--update-package-json', '--gpg-sign'])
    expect(steps.fetchUpdates).toHaveBeenCalledWith({ dryRun: true })
    expect(steps.updatePackageJson).toHaveBeenCalledWith(expect.objectContaining({ dryRun: true }))
    expect(steps.applyTagAndPush).toHaveBeenCalledWith(expect.objectContaining({ dryRun: true, gpgSign: true }))
  })

  test.each([
    ['1', 1],
    ['0.10', '0.10']
  ])('given --major-version %s it should look for tags of %j', async (value, majorVersion) => {
    const steps = await release(['--major-version', value])
    expect(steps.lookForLastTag).toHaveBeenCalledWith({ majorVersion })
  })
})
