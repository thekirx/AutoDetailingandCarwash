import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { createElement as h } from 'react'
import { deriveSelectItems, textOfNode } from '../src/lib/selectItems.js'

// Stand-ins for the wrapper's SelectItem / SelectContent / SelectGroup.
function Item() { return null }
Item.isSelectItem = true
function Content({ children }) { return children }
function Group({ children }) { return children }

/** D-150 (D-020 seen again): a closed Select showed its stored value ("all", "active") instead of the item's words. */
describe('D-150: a Select knows the words for its values', () => {
  it('reads value and label from every item, through content and groups', () => {
    const tree = h(Content, null,
      h(Item, { value: 'all' }, 'All statuses'),
      h(Group, null, h(Item, { value: 'active' }, 'Active only'), h(Item, { value: 'assigned' }, 'Assigned to this branch')),
    )
    assert.deepEqual(deriveSelectItems(tree), [
      { value: 'all', label: 'All statuses' },
      { value: 'active', label: 'Active only' },
      { value: 'assigned', label: 'Assigned to this branch' },
    ])
  })

  it('joins labels built from several pieces and nested elements', () => {
    const tree = h(Content, null, h(Item, { value: 'x' }, 'Floor', ': ', h('span', null, 'Archived tickets'), ' · ', 4, ' eligible'))
    assert.equal(deriveSelectItems(tree)[0].label, 'Floor: Archived tickets · 4 eligible')
  })

  it('items made with .map are found', () => {
    const tree = h(Content, null, ['a', 'b'].map((v) => h(Item, { key: v, value: v }, v.toUpperCase())))
    assert.deepEqual(deriveSelectItems(tree).map((i) => i.label), ['A', 'B'])
  })

  it('an item with no value or no text is skipped, so a raw key is never invented as a label', () => {
    const tree = h(Content, null, h(Item, null, 'No value'), h(Item, { value: 'blank' }), h(Item, { value: 'ok' }, 'Fine'))
    assert.deepEqual(deriveSelectItems(tree), [{ value: 'ok', label: 'Fine' }])
  })

  it('text of null, false and numbers', () => {
    assert.equal(textOfNode(null), '')
    assert.equal(textOfNode(false), '')
    assert.equal(textOfNode(0), '0')
  })
})
