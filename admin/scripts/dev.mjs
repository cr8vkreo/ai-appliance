#!/usr/bin/env node
/**
 * Development launcher: runs the web server (with hot reload) AND the background
 * queue workers together, the same pair production starts in install/entrypoint.sh.
 *
 * Without the workers, model downloads and document processing sit at "Waiting"
 * forever. Ctrl+C stops both. If either one exits, the other is stopped too, so
 * nothing is left running in the background.
 */
import { spawn } from 'node:child_process'

const processes = [
  { name: 'web', color: '\x1b[36m', args: ['ace', 'serve', '--hmr'] },
  { name: 'worker', color: '\x1b[35m', args: ['ace', 'queue:work', '--all'] },
]

const children = []
let shuttingDown = false

function prefixLines(name, color, stream, target) {
  let buffered = ''
  stream.on('data', (chunk) => {
    buffered += chunk.toString()
    const lines = buffered.split('\n')
    buffered = lines.pop() ?? ''
    for (const line of lines) target.write(`${color}[${name}]\x1b[0m ${line}\n`)
  })
  stream.on('end', () => {
    if (buffered) target.write(`${color}[${name}]\x1b[0m ${buffered}\n`)
  })
}

function shutdown(code = 0) {
  if (shuttingDown) return
  shuttingDown = true
  for (const child of children) {
    if (child.exitCode === null) child.kill('SIGTERM')
  }
  // Force-kill anything that ignores SIGTERM.
  setTimeout(() => {
    for (const child of children) {
      if (child.exitCode === null) child.kill('SIGKILL')
    }
    process.exit(code)
  }, 5000).unref()
}

for (const { name, color, args } of processes) {
  const child = spawn(process.execPath, args, {
    stdio: ['inherit', 'pipe', 'pipe'],
    env: { ...process.env, FORCE_COLOR: process.env.FORCE_COLOR ?? '1' },
  })
  prefixLines(name, color, child.stdout, process.stdout)
  prefixLines(name, color, child.stderr, process.stderr)
  child.on('exit', (code, signal) => {
    if (!shuttingDown) {
      console.error(`[dev] ${name} stopped (${signal ?? `exit code ${code}`}); stopping the rest.`)
      shutdown(code ?? 1)
    } else if (children.every((c) => c.exitCode !== null || c.signalCode !== null)) {
      process.exit(0)
    }
  })
  children.push(child)
}

process.on('SIGINT', () => shutdown(0))
process.on('SIGTERM', () => shutdown(0))
