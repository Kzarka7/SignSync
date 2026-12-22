const fs = require('node:fs')
const path = require('node:path')

// Keep folder scans limited to camera exports. The desk sheet gives each take
// a short name, and the same folder can also contain History or speech reports.
const cameraFile = /^(?:signsync-camera-diagnostics-.*|A1-P\d+-R\d+(?:&R\d+)?(?:-V\d+)?|C1-(?:outside-(?:battery|plugged)|home-battery)|C4-(?:main|worker)|C5-(?:plugged|battery)|C6-throttled|C8-exit|C9-(?:gpu-1|cpu|gpu-2|live))\.json$/i

module.exports = function cameraExportFiles(inputs) {
  return inputs.flatMap(input => {
    if (!fs.statSync(input).isDirectory()) return [input]
    return fs.readdirSync(input, { withFileTypes: true })
      .filter(entry => entry.isFile() && cameraFile.test(entry.name))
      .map(entry => path.join(input, entry.name))
      .sort()
  })
}
