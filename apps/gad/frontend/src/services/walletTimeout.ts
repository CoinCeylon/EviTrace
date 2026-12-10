export class WalletTimeoutError extends Error {}

export async function withWalletTimeout<T>(
  operation: Promise<T>, timeoutMs = 60000
): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined

  try {
    return await Promise.race([
      operation,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => {
          reject(new WalletTimeoutError(
            'Wallet connection timed out'
          ))
        }, timeoutMs)
      })
    ])
  } finally {
    if (timer !== undefined) clearTimeout(timer)
  }
}
