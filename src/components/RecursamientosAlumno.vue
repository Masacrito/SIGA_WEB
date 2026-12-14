<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import {
  catalogo,
  dejarDeRecursar,
  listarHorarios,
  recursar,
  type Grupo,
  type Materia,
  type Recursamiento,
} from '@/api/admin'
import { erroresDeCampos, mensajeDeError } from '@/api/http'
import { avisar } from '@/composables/avisos'
import { etiquetaGrupo } from '@/composables/riesgo'

/**
 * Materias que el alumno recursa en otro grupo (contraturno). Sigue en su grupo;
 * además sale en la lista de esa materia en ese grupo, como recursador.
 */
const props = defineProps<{
  alumnoId: number
  grupoId?: number
  lista: Recursamiento[]
  editable: boolean
}>()
const emit = defineEmits<{ cambio: [] }>()

const grupos = ref<Grupo[]>([])
const materias = ref<Pick<Materia, 'id' | 'clave' | 'nombre'>[]>([])
const grupoElegido = ref(0)
const materiaId = ref(0)
const errores = ref<Record<string, string>>({})
const ocupado = ref(false)
const otrosGrupos = computed(() => grupos.value.filter((g) => g.id !== props.grupoId))

watch(
  () => props.editable,
  async (si) => {
    if (!si || grupos.value.length) return
    try {
      const activo = (await catalogo.periodos()).find((p) => p.estado === 'activo')
      grupos.value = activo ? await catalogo.grupos(activo.id) : []
    } catch (e) {
      avisar(mensajeDeError(e), 'error')
    }
  },
  { immediate: true },
)

// Las materias que se pueden recursar en un grupo son las de su horario
watch(grupoElegido, async (id) => {
  materiaId.value = 0
  materias.value = []
  if (!id) return
  try {
    const horarios = await listarHorarios({ grupo_id: id })
    materias.value = [...new Map(horarios.map((h) => [h.materia.id, h.materia])).values()]
  } catch (e) {
    avisar(mensajeDeError(e), 'error')
  }
})

async function agregar() {
  errores.value = {}
  if (!grupoElegido.value || !materiaId.value) {
    errores.value = { materia_id: 'Elige el grupo y la materia.' }
    return
  }
  ocupado.value = true
  try {
    await recursar(props.alumnoId, { grupo_id: grupoElegido.value, materia_id: materiaId.value })
    avisar('Materia agregada: ya sale en esa lista como recursador.')
    grupoElegido.value = 0
    emit('cambio')
  } catch (e) {
    errores.value = erroresDeCampos(e)
    if (!Object.keys(errores.value).length) avisar(mensajeDeError(e), 'error')
  } finally {
    ocupado.value = false
  }
}

async function quitar(r: Recursamiento) {
  ocupado.value = true
  try {
    await dejarDeRecursar(props.alumnoId, r.id)
    avisar(`Ya no sale en la lista de ${r.materia.nombre} de ${etiquetaGrupo(r.grupo)}.`)
    emit('cambio')
  } catch (e) {
    avisar(mensajeDeError(e), 'error')
  } finally {
    ocupado.value = false
  }
}
</script>

<template>
  <section aria-labelledby="titulo-recursa" class="mt-8">
    <h3 id="titulo-recursa" class="text-base font-semibold text-tinta-900">Materias que recursa</h3>
    <p class="mt-1 text-[13px] text-tinta-500">
      Sigue en su grupo; además sale como recursador en la lista de esa materia en el otro grupo, y
      esas clases cuentan en su semáforo.
    </p>

    <p v-if="!lista.length" class="mt-3 text-sm text-tinta-500">No recursa ninguna materia.</p>
    <ul v-else class="mt-3 divide-y divide-linea rounded-lg border border-linea bg-white">
      <li
        v-for="r in lista"
        :key="r.id"
        class="flex flex-wrap items-center gap-3 px-4 py-2.5 text-sm"
      >
        <span class="font-medium text-tinta-900">{{ r.materia.nombre }}</span>
        <span class="text-tinta-600">con {{ etiquetaGrupo(r.grupo) }}</span>
        <button
          v-if="editable"
          type="button"
          class="ml-auto rounded-md px-2 py-1 text-xs font-medium text-marca-700 hover:bg-marca-50"
          :disabled="ocupado"
          :aria-label="`Quitar ${r.materia.nombre} con ${etiquetaGrupo(r.grupo)}`"
          @click="quitar(r)"
        >
          Quitar
        </button>
      </li>
    </ul>

    <form
      v-if="editable"
      class="mt-3 flex flex-wrap items-end gap-3"
      novalidate
      @submit.prevent="agregar"
    >
      <div>
        <label for="recursa-grupo" class="block text-sm font-medium text-tinta-700">Grupo</label>
        <select
          id="recursa-grupo"
          v-model="grupoElegido"
          class="campo mt-1"
          :class="{ 'campo-error': errores.grupo_id }"
          :aria-invalid="!!errores.grupo_id"
        >
          <option :value="0">Elige un grupo</option>
          <option v-for="g in otrosGrupos" :key="g.id" :value="g.id">{{ etiquetaGrupo(g) }}</option>
        </select>
      </div>
      <div>
        <label for="recursa-materia" class="block text-sm font-medium text-tinta-700"
          >Materia</label
        >
        <select
          id="recursa-materia"
          v-model="materiaId"
          class="campo mt-1"
          :class="{ 'campo-error': errores.materia_id }"
          :aria-invalid="!!errores.materia_id"
          :disabled="!grupoElegido"
        >
          <option :value="0">
            {{ grupoElegido && !materias.length ? 'Sin horarios' : 'Elige una materia' }}
          </option>
          <option v-for="m in materias" :key="m.id" :value="m.id">{{ m.nombre }}</option>
        </select>
      </div>
      <button type="submit" class="btn-primario px-3 py-2" :disabled="ocupado">
        {{ ocupado ? 'Guardando…' : 'Agregar' }}
      </button>
      <p
        v-if="errores.grupo_id || errores.materia_id"
        role="alert"
        class="basis-full text-[13px] text-riesgo-alto"
      >
        {{ errores.grupo_id || errores.materia_id }}
      </p>
    </form>
  </section>
</template>
