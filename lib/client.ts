export async function request<T = unknown>(
  action: string,
  body: unknown = {},
): Promise<T> {
  const response = await fetch('/api/' + action, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
  })
  const result = await response.json().catch(() => null)
  if (!response.ok || !result)
    throw Error(
      result?.error ||
        'The portfolio is temporarily unavailable. Please try again.',
    )
  return result
}
export const message = (error: unknown) =>
  error instanceof Error ? error.message : 'Please try again.'
