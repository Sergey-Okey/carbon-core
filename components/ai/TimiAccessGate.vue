<template>
  <LazyTimiHub v-if="canOpen" :attached-dock="mode === 'dock'" @ready="emit('ready')" @close="emit('close')" />
</template>

<script setup lang="ts">
withDefaults(defineProps<{ mode?: 'page' | 'dock' | 'floating' }>(), { mode: 'page' })
const emit = defineEmits<{ ready: []; close: [] }>()
const auth = useAuthStore()
const access = useAccessStore()
const canOpen = computed(() => auth.isAuthenticated || access.isDemo)
onMounted(() => { if (!canOpen.value) emit('ready') })
watch(canOpen, open => { if (!open) emit('ready') })
</script>
