let sequence = 0;

export function createId(prefix = 'id') {
  sequence += 1;
  return `${prefix}${sequence.toString(36)}${Math.random().toString(36).slice(2, 7)}`;
}
