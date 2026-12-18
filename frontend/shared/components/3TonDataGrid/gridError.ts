export function apresentarErro(error: unknown, fallback: string) {
  return { mensagem: error instanceof Error && error.message.trim() ? error.message : fallback }
}
