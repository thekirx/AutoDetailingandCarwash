import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { FLOW_EXPECT, flowContractsVerdict } from '../scripts/qa/flowContractsProof.mjs'

describe('the flow contracts proof', () => {
  it('passes only when every flow did exactly what the screen promises', () => {
    assert.equal(flowContractsVerdict({ ...FLOW_EXPECT }).ok, true)
  })
  it('fails on a restock that adds the wrong amount', () => {
    const v = flowContractsVerdict({ ...FLOW_EXPECT, owner_restock_adds_exactly: 4 })
    assert.deepEqual(v.failed.map((c) => c.key), ['owner_restock_adds_exactly'])
  })
  it('fails when crew can use up a customer reward (D-126)', () => {
    const v = flowContractsVerdict({ ...FLOW_EXPECT, crew_claims_reward: 'claimed' })
    assert.deepEqual(v.failed.map((c) => c.key), ['crew_claims_reward'])
  })
  it('a flow that did not run fails, and an error fails the whole proof', () => {
    const rest = { ...FLOW_EXPECT }
    delete rest.crew_complete
    assert.deepEqual(flowContractsVerdict(rest).failed.map((c) => c.key), ['crew_complete'])
    assert.equal(flowContractsVerdict({ ...FLOW_EXPECT, error: 'setup failed' }).ok, false)
  })
  it('the transfer moves stock, it does not create it', () => {
    assert.equal(FLOW_EXPECT.owner_transfer_from_delta + FLOW_EXPECT.owner_transfer_to_delta, 0)
  })
})
