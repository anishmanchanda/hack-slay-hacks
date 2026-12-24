// Some sandboxes allow this directory but deny realpath on a parent.
// Resolve only existing workspace files in that case, leaving other errors intact.
const fs = require('node:fs'), path = require('node:path')
const original = fs.realpathSync
function bounded(fn) {
  return function (name,...args) {
    try { return fn(name,...args) } catch (err) {
      const full = path.resolve(String(name))
      if (err.code !== "EPERM" || !(full === process.cwd() || full.startsWith(process.cwd()+"/"))) throw err
      fs.statSync(full)
      return full
    }
  }
}
fs.realpathSync = Object.assign(bounded(original),{native: bounded(original.native)})
require('node:module').syncBuiltinESMExports()
