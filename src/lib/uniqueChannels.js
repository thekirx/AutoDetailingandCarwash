/**
 * D-110: realtime-js returns the existing channel when a topic is asked for again, and removeChannel finishes
 * later. A screen whose effect removed and re-added its channel got the closing one back, so its listeners died
 * with it (POS stopped seeing new cars and never said "ready for payment"). A topic still held by another channel
 * gets a fresh suffix; the first channel keeps its plain name, as before.
 * Safe because the app only listens to database changes; nothing uses broadcast or presence between devices.
 */
let seq = 0

export function withUniqueChannelTopics(client) {
  const channel = client.channel.bind(client)
  client.channel = (name, opts) => {
    const taken = client.getChannels().some((c) => c.topic === `realtime:${name}`)
    return channel(taken ? `${name}:${(seq += 1).toString(36)}` : name, opts)
  }
  return client
}
