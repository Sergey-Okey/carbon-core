<template>
<div class="timi-response-text">
      <template v-for="(block, index) in responseBlocks" :key="index">
        <component :is="block.kind === 'heading' ? 'h3' : 'p'" v-if="block.kind === 'heading' || block.kind === 'paragraph'">
          <template v-for="(part, partIndex) in block.lines[0]" :key="partIndex"><strong v-if="part.bold">{{ part.text }}</strong><template v-else>{{ part.text }}</template></template>
        </component>
        <component :is="block.kind === 'ordered' ? 'ol' : 'ul'" v-else>
          <li v-for="(line, lineIndex) in block.lines" :key="lineIndex">
            <template v-for="(part, partIndex) in line" :key="partIndex"><strong v-if="part.bold">{{ part.text }}</strong><template v-else>{{ part.text }}</template></template>
          </li>
        </component>
      </template>
    </div>
</template>

<script setup lang="ts">
const props = defineProps<{ text: string }>()
type ResponsePart = { text: string; bold: boolean }
type ResponseBlock = { kind: 'heading' | 'paragraph' | 'list' | 'ordered'; lines: ResponsePart[][] }
const splitEmphasis = (text: string): ResponsePart[] => text.split(/(\*\*[^*\n]+\*\*)/u).filter(Boolean).map(part => ({
  text: part.startsWith('**') && part.endsWith('**') && part.length > 4 ? part.slice(2, -2) : part,
  bold: part.startsWith('**') && part.endsWith('**') && part.length > 4,
}))
const responseBlocks = computed<ResponseBlock[]>(() => {
  const blocks: ResponseBlock[] = []
  let paragraph: string[] = []
  const flush = () => {
    if (paragraph.length) blocks.push({ kind: 'paragraph', lines: [splitEmphasis(paragraph.join('\n'))] })
    paragraph = []
  }
  for (const raw of props.text.split(/\r?\n/u)) {
    const line = raw.trim()
    if (!line) { flush(); continue }
    const heading = line.match(/^#{1,3}\s+(.+)$/u)
    if (heading) { flush(); blocks.push({ kind: 'heading', lines: [splitEmphasis(heading[1])] }); continue }
    const list = line.match(/^(?:[-*•]\s+|\d+[.)]\s+)(.+)$/u)
    if (list) {
      flush()
      const kind = /^\d/u.test(line) ? 'ordered' : 'list'
      const last = blocks.at(-1)
      if (last?.kind === kind) last.lines.push(splitEmphasis(list[1]))
      else blocks.push({ kind, lines: [splitEmphasis(list[1])] })
      continue
    }
    paragraph.push(line)
  }
  flush()
  return blocks
})

</script>

<style scoped lang="scss">
.timi-response-text {
  display: grid;
  gap: var(--space-2);

  p, h3, ul, ol { margin: 0; }
  h3 {
    font-size: 1.08em;
    font-weight: 650;
  }
  ul, ol { padding-inline-start: var(--space-4); }
  li + li { margin-block-start: var(--space-1); }
}

</style>
