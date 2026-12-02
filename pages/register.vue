<template>
  <AuthPanel mode="register" />
</template>

<script setup lang="ts">
definePageMeta({
  layout: 'auth',
})

useSeoMeta({
  title: 'Регистрация',
  description: 'Создание профиля COF Board.',
  robots: 'noindex, nofollow',
})
</script>
