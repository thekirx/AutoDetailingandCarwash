import { Children, isValidElement } from 'react'

/** Plain text of a React node: strings and numbers joined, elements searched inside. */
export function textOfNode(node) {
  if (node == null || typeof node === 'boolean') return ''
  if (typeof node === 'string' || typeof node === 'number') return String(node)
  if (Array.isArray(node)) return node.map(textOfNode).join('')
  if (isValidElement(node)) return textOfNode(node.props?.children)
  return ''
}

/**
 * D-150: the value to words list a closed Select needs. Base UI shows the stored value ("all",
 * "active") when it is not given `items`, because the items inside the closed popup are not mounted.
 * Walks the element tree for items marked `isSelectItem` and reads their value and text.
 * @returns {{value: string, label: string}[]}
 */
export function deriveSelectItems(children) {
  const out = []
  const walk = (nodes) => {
    Children.forEach(nodes, (child) => {
      if (!isValidElement(child)) return
      if (child.type?.isSelectItem) {
        const value = child.props.value
        const label = textOfNode(child.props.children).trim()
        if (value != null && value !== '' && label) out.push({ value, label })
        return
      }
      if (child.props?.children) walk(child.props.children)
    })
  }
  walk(children)
  return out
}
