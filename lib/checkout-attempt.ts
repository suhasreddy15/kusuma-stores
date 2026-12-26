// Keep retry keys outside the receipt and store no form values in the browser.
const memory = new Map<string, string>()
export async function checkoutAttempt(details: object) {
  const hash = await crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(JSON.stringify(details)),
  )
  const key =
    'kusuma-checkout-' +
    Array.from(new Uint8Array(hash), (byte) =>
      byte.toString(16).padStart(2, '0'),
    ).join('')
  function obtain() {
    let id = memory.get(key)
    try {
      id = localStorage.getItem(key) || id
    } catch {
      /* Private browsing. */
    }
    if (!id) {
      id = crypto.randomUUID()
      try {
        localStorage.setItem(key, id)
      } catch {
        memory.set(key, id)
      }
    }
    return id
  }
  const attemptId = navigator.locks
    ? await navigator.locks.request(key, obtain)
    : obtain()
  return {
    attemptId,
    forget() {
      memory.delete(key)
      try {
        if (localStorage.getItem(key) === attemptId)
          localStorage.removeItem(key)
      } catch {
        /* Storage is optional. */
      }
    },
  }
}
