// Old clients and saved chats carry a single text field. Keep the question
// and its numbered choices together so a follow-up like "второй" makes sense.
export function timiAssistantText(
  text: string,
  question?: string | null,
  options?: ReadonlyArray<{ label: string }>,
): string {
  const body = text.trim()
  const prompt = question?.trim() || ''
  if (!prompt) return body
  const choices = (options || []).map(option => option.label.trim()).filter(Boolean)
  const menu = choices.map((label, index) => `${index + 1}. ${label}`).join('\n')
  const lines = [body]
  if (!body.includes(prompt)) lines.push(prompt)
  if (menu && !body.includes(menu)) lines.push(menu)
  return lines.filter(Boolean).join('\n')
}
