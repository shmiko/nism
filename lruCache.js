function createLruCache(maxEntries) {
  const max = Math.max(1, Math.min(20, parseInt(maxEntries, 10) || 3));
  const map = new Map();

  function get(key) {
    if (!map.has(key)) return undefined;
    const val = map.get(key);
    map.delete(key);
    map.set(key, val);
    return val;
  }

  function set(key, value) {
    if (map.has(key)) {
      map.delete(key);
    } else if (map.size >= max) {
      const oldestKey = map.keys().next().value;
      map.delete(oldestKey);
    }
    map.set(key, value);
    return value;
  }

  function has(key) {
    return map.has(key);
  }

  function clear() {
    map.clear();
  }

  function stats() {
    return {
      size: map.size,
      max,
      keys: Array.from(map.keys()),
    };
  }

  return { get, set, has, clear, stats };
}

module.exports = { createLruCache };
