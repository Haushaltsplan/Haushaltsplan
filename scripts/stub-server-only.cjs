/** Minimal stub for `server-only` when running Node/tsx CLI scripts via NODE_OPTIONS=-r. */
const Module = require('node:module')

const origLoad = Module._load
Module._load = function stubServerOnlyLoad(request, parent, isMain) {
  if (request === 'server-only') return {}
  return origLoad.apply(this, arguments)
}

module.exports = {}
