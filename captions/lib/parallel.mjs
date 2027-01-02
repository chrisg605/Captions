// runs a few tasks at a time, and starts no new ones after a failure
export async function inParallel(count, limit, task) {
  let next = 0;
  let failure;
  const worker = async () => {
    while (next < count && !failure) {
      try {
        await task(next++);
      } catch (err) {
        failure ??= err;
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, count) }, worker));
  if (failure) throw failure;
}
