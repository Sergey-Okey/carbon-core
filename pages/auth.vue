<template>
  <AuthPanel mode="login" />
</template>

<script setup lang="ts">
definePageMeta({
  layout: 'auth',
})

useSeoMeta({
  title: 'Вход',
  description: 'Вход в личное пространство COF Board.',
  robots: 'noindex, nofollow',
})
</script>
