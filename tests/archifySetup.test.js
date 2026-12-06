import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { describe, it } from 'node:test'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')

describe('Archify repository configuration & artifacts', () => {
  it('defines archify.config.json with all 6 production architecture layers and boundary rules', () => {
    const config = JSON.parse(fs.readFileSync(path.join(ROOT, 'archify.config.json'), 'utf8'))
    assert.equal(config.schema_version, 1)
    assert.deepEqual(Object.keys(config.boundaries.layers).sort(), [
      'api-gateways',
      'frontend-auth',
      'frontend-components',
      'frontend-domain',
      'frontend-pages',
      'server-handlers',
    ])
    assert.ok(config.boundaries.rules.length >= 5)
    assert.ok(config.roles.test.some((pattern) => pattern.includes('tests')))
  })

  it('keeps master platform IR, map, baseline, and rendered HTML aligned', () => {
    const ir = JSON.parse(
      fs.readFileSync(path.join(ROOT, 'docs/architecture/hakum-platform.architecture.json'), 'utf8'),
    )
    const map = JSON.parse(fs.readFileSync(path.join(ROOT, 'docs/architecture/archify-map.json'), 'utf8'))
    const baseline = JSON.parse(
      fs.readFileSync(path.join(ROOT, 'docs/architecture/archify-baseline.json'), 'utf8'),
    )
    const htmlPath = path.join(ROOT, ir.meta.output)

    assert.equal(ir.diagram_type, 'architecture')
    assert.equal(ir.meta.quality_profile, 'showcase')
    assert.ok(fs.existsSync(htmlPath), `Missing rendered diagram at ${ir.meta.output}`)

    const componentIds = new Set(ir.components.map((c) => c.id))
    for (const [componentId, modules] of Object.entries(map)) {
      assert.ok(componentIds.has(componentId), `archify-map references unknown component ${componentId}`)
      assert.ok(Array.isArray(modules) && modules.length > 0)
    }

    assert.equal(baseline.schema_version, 1)
    assert.ok(Array.isArray(baseline.accepted) && baseline.accepted.length > 0)
  })

  it('exposes Archify check, analyze, audit, and doctor scripts in package.json', () => {
    const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'))
    for (const script of ['archify', 'archify:doctor', 'archify:check', 'archify:audit', 'archify:analyze']) {
      assert.equal(typeof pkg.scripts[script], 'string', `Missing npm script ${script}`)
    }
    assert.ok(fs.existsSync(path.join(ROOT, 'scripts/check-archify.mjs')))
  })
})
