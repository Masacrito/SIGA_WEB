<script setup lang="ts">
import { computed, reactive, ref } from 'vue'
import { RouterLink, useRouter } from 'vue-router'
import { PhWarningCircle } from '@phosphor-icons/vue'
import { useAuthStore } from '@/stores/auth'
import { erroresDeCampos, mensajeDeError } from '@/api/http'
import { avisar } from '@/composables/avisos'
import CampoFormulario from '@/components/CampoFormulario.vue'
import MarcaInstitucional from '@/components/MarcaInstitucional.vue'

/**
 * Cambio de contraseña. Con una temporal (cuenta creada por importación) es
 * obligatorio: el guard del router no deja ir a ningún otro lado hasta cambiarla.
 */
const auth = useAuthStore()
const router = useRouter()

// Se fija al entrar: al guardar, debe_cambiar_password pasa a false y el texto no debe brincar
const temporal = !!auth.usuario?.debe_cambiar_password

const form = reactive({ password_actual: '', password: '', repetir: '' })
const enviando = ref(false)
const error = ref('')
const errores = ref<Record<string, string>>({})

const noCoincide = computed(() => form.repetir !== '' && form.repetir !== form.password)
const listo = computed(
  () => form.password_actual && form.password.length >= 8 && form.repetir === form.password,
)

async function guardar() {
  error.value = ''
  errores.value = {}
  enviando.value = true
  try {
    await auth.cambiarPassword({ password_actual: form.password_actual, password: form.password })
    avisar('Contraseña cambiada')
    router.replace('/')
  } catch (e) {
    errores.value = erroresDeCampos(e)
    if (!Object.keys(errores.value).length) error.value = mensajeDeError(e)
  } finally {
    enviando.value = false
  }
}

async function salir() {
  await auth.cerrarSesion()
  router.replace({ name: 'login' })
}
</script>

<template>
  <main class="flex min-h-dvh flex-col bg-white px-5 py-8 sm:px-10">
    <MarcaInstitucional />

    <div class="mx-auto my-auto w-full max-w-[22rem] py-10">
      <h1 class="text-2xl font-semibold tracking-[-0.02em] text-tinta-900">
        {{ temporal ? 'Elige tu contraseña' : 'Cambiar contraseña' }}
      </h1>
      <p class="mt-1.5 text-sm text-tinta-600">
        <template v-if="temporal">
          Entraste con la contraseña temporal que te dio tu plantel. Cámbiala por una que solo tú
          conozcas para empezar a usar SIGA.
        </template>
        <template v-else>Al guardar se cierran tus sesiones en otros dispositivos.</template>
      </p>

      <form class="mt-8 space-y-5" novalidate @submit.prevent="guardar">
        <div
          v-if="error"
          role="alert"
          class="flex gap-2.5 rounded-lg border border-red-200 bg-red-50 px-3.5 py-3 text-sm text-red-800"
        >
          <PhWarningCircle :size="18" weight="fill" class="mt-px shrink-0 text-riesgo-alto" />
          <span>{{ error }}</span>
        </div>

        <!-- Para que el gestor de contraseñas guarde la nueva con el usuario correcto -->
        <input
          type="text"
          autocomplete="username"
          :value="auth.usuario?.username"
          class="sr-only"
          tabindex="-1"
          aria-hidden="true"
          readonly
        />

        <CampoFormulario
          id="p-actual"
          :etiqueta="temporal ? 'Contraseña temporal' : 'Contraseña actual'"
          :error="errores.password_actual"
        >
          <template #default="{ invalido, describe }">
            <input
              id="p-actual"
              v-model="form.password_actual"
              type="password"
              autocomplete="current-password"
              required
              class="campo"
              :class="{ 'campo-error': invalido }"
              :aria-invalid="invalido"
              :aria-describedby="describe"
            />
          </template>
        </CampoFormulario>

        <CampoFormulario
          id="p-nueva"
          etiqueta="Contraseña nueva"
          :error="errores.password"
          ayuda="8 caracteres o más."
        >
          <template #default="{ invalido, describe }">
            <input
              id="p-nueva"
              v-model="form.password"
              type="password"
              autocomplete="new-password"
              minlength="8"
              required
              class="campo"
              :class="{ 'campo-error': invalido }"
              :aria-invalid="invalido"
              :aria-describedby="describe"
            />
          </template>
        </CampoFormulario>

        <CampoFormulario
          id="p-repetir"
          etiqueta="Repite la contraseña nueva"
          :error="noCoincide ? 'No coincide con la contraseña nueva.' : undefined"
        >
          <template #default="{ invalido, describe }">
            <input
              id="p-repetir"
              v-model="form.repetir"
              type="password"
              autocomplete="new-password"
              required
              class="campo"
              :class="{ 'campo-error': invalido }"
              :aria-invalid="invalido"
              :aria-describedby="describe"
            />
          </template>
        </CampoFormulario>

        <button type="submit" class="btn-primario w-full" :disabled="enviando || !listo">
          {{ enviando ? 'Guardando' : 'Guardar contraseña' }}
        </button>
      </form>

      <p class="mt-8 border-t border-linea pt-5 text-[13px] text-tinta-500">
        <button
          v-if="temporal"
          type="button"
          class="font-medium text-marca-700 hover:underline"
          @click="salir"
        >
          Cerrar sesión
        </button>
        <RouterLink v-else to="/" class="font-medium text-marca-700 hover:underline">
          Volver sin cambiarla
        </RouterLink>
      </p>
    </div>
  </main>
</template>
