const { promisify } = require('util')
const getTags = promisify(require('git-semver-tags'))
const semverSort = require('semver-sort')
const { major, inc } = require('semver')
const { getReleaseType } = require('./bump')

async function getLastTag ({ majorVersion }) {
  const allTags = await getTags()
  if (majorVersion !== undefined) return allTags.find(tag => tag.indexOf(majorVersion) === 1) || ''
  semverSort.desc(allTags)
  return allTags[0] || ''
}

async function getNextTag (lastTag) {
  if (!lastTag) {
    return 'v0.1.0'
  }

  const releaseType = await getReleaseType()
  const increment = releaseType === 'major' && major(lastTag) === 0
    ? 'minor'
    : releaseType
  return `v${inc(lastTag, increment)}`
}

module.exports = {
  getLastTag,
  getNextTag
}
