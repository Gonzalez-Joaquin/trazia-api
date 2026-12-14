const { EventEmitter } = require('node:events')

exports.captureHTTPLogs = () => {
    const lines = []
    const events = new EventEmitter()
    const original = process.stdout.write
    process.stdout.write = function (chunk, ...args) {
        const text = String(chunk)
        if (/^\d{4}-\d{2}-\d{2}T\S+ [A-Z]+ /.test(text)) {
            for (const line of text.trimEnd().split('\n')) {
                lines.push(line)
                events.emit('line', line)
            }
            const callback = args.find(value => typeof value === 'function')
            if (callback) queueMicrotask(callback)
            return true
        }
        return original.call(this, chunk, ...args)
    }
    return {
        lines,
        waitFor(id) {
            const match = lines.find(line => line.includes(`request_id=${id}`))
            if (match) return Promise.resolve(match)
            return new Promise((resolve, reject) => {
                const complete = line => {
                    if (!line.includes(`request_id=${id}`)) return
                    clearTimeout(timer)
                    events.removeListener('line', complete)
                    resolve(line)
                }
                const timer = setTimeout(() => {
                    events.removeListener('line', complete)
                    reject(new Error('No Morgan completion record for request'))
                }, 2000)
                events.on('line', complete)
            })
        },
        restore() {
            process.stdout.write = original
            events.removeAllListeners()
        },
    }
}
