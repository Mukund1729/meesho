export function levenshtein(left, right) {
  if (left === right) return 0;
  if (!left) return right.length;
  if (!right) return left.length;

  const rows = left.length + 1;
  const cols = right.length + 1;
  const matrix = new Uint16Array(rows * cols);

  for (let i = 0; i < rows; i += 1) matrix[i * cols] = i;
  for (let j = 0; j < cols; j += 1) matrix[j] = j;

  for (let i = 1; i < rows; i += 1) {
    for (let j = 1; j < cols; j += 1) {
      const cost = left[i - 1] === right[j - 1] ? 0 : 1;
      const insert = matrix[i * cols + (j - 1)] + 1;
      const remove = matrix[(i - 1) * cols + j] + 1;
      const replace = matrix[(i - 1) * cols + (j - 1)] + cost;
      matrix[i * cols + j] = Math.min(insert, remove, replace);
    }
  }

  return matrix[rows * cols - 1];
}

export function isSingleInsertion(shorter, longer) {
  if (longer.length !== shorter.length + 1) return false;
  let i = 0;
  let skipped = 0;
  for (let j = 0; j < longer.length && i < shorter.length; j += 1) {
    if (shorter[i] === longer[j]) i += 1;
    else {
      skipped += 1;
      if (skipped > 1) return false;
    }
  }
  return i === shorter.length && skipped + (longer.length - (i + skipped)) <= 1;
}
