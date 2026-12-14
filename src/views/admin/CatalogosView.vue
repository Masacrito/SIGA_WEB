<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue'
import { PhPencilSimple, PhPlus } from '@phosphor-icons/vue'
import {
  catalogo,
  crearEnCatalogo,
  editarEnCatalogo,
  eliminarDeCatalogo,
  type Grado,
  type Grupo,
  type Materia,
  type PeriodoEscolar,
  type Plantel,
} from '@/api/admin'
import { erroresDeCampos, mensajeDeError } from '@/api/http'
import { avisar } from '@/composables/avisos'
import { confirmar } from '@/composables/confirmar'
import VentanaFormulario from '@/components/VentanaFormulario.vue'
import CampoFormulario from '@/components/CampoFormulario.vue'

/** CU-11: periodos, grupos, materias, grados y planteles. Alta, edición y baja (si nada lo usa). */
type Pestana = 'periodos' | 'grupos' | 'materias' | 'grados' | 'planteles'
const PESTANAS: {
  id: Pestana
  ruta: string
  titulo: string
  nuevo: string
  editar: string
  hecho: string
  editado: string
  eliminado: string
}[] = [
  {
    id: 'periodos',
    ruta: 'periodos-escolares',
    titulo: 'Periodos',
    nuevo: 'Nuevo periodo',
    editar: 'Editar periodo',
    hecho: 'Periodo agregado.',
    editado: 'Periodo actualizado.',
    eliminado: 'Periodo eliminado.',
  },
  {
    id: 'grupos',
    ruta: 'grupos',
    titulo: 'Grupos',
    nuevo: 'Nuevo grupo',
    editar: 'Editar grupo',
    hecho: 'Grupo agregado.',
    editado: 'Grupo actualizado.',
    eliminado: 'Grupo eliminado.',
  },
  {
    id: 'materias',
    ruta: 'materias',
    titulo: 'Materias',
    nuevo: 'Nueva materia',
    editar: 'Editar materia',
    hecho: 'Materia agregada.',
    editado: 'Materia actualizada.',
    eliminado: 'Materia eliminada.',
  },
  {
    id: 'grados',
    ruta: 'grados',
    titulo: 'Grados',
    nuevo: 'Nuevo grado',
    editar: 'Editar grado',
    hecho: 'Grado agregado.',
    editado: 'Grado actualizado.',
    eliminado: 'Grado eliminado.',
  },
  {
    id: 'planteles',
    ruta: 'planteles',
    titulo: 'Planteles',
    nuevo: 'Nuevo plantel',
    editar: 'Editar plantel',
    hecho: 'Plantel agregado.',
    editado: 'Plantel actualizado.',
    eliminado: 'Plantel eliminado.',
  },
]
const pestana = ref<Pestana>('periodos')
const actual = computed(() => PESTANAS.find((p) => p.id === pestana.value)!)

const periodos = ref<PeriodoEscolar[]>([])
const grupos = ref<Grupo[]>([])
const materias = ref<Materia[]>([])
const grados = ref<Grado[]>([])
const planteles = ref<Plantel[]>([])
const cargando = ref(true)
const errorCarga = ref('')

async function cargar() {
  cargando.value = true
  errorCarga.value = ''
  try {
    ;[periodos.value, grupos.value, materias.value, grados.value, planteles.value] =
      await Promise.all([
        catalogo.periodos(),
        catalogo.grupos(),
        catalogo.materias(),
        catalogo.grados(),
        catalogo.planteles(),
      ])
    periodoGrupos.value = periodoActivo.value?.id ?? periodos.value[0]?.id ?? ''
  } catch (e) {
    errorCarga.value = mensajeDeError(e)
  } finally {
    cargando.value = false
  }
}
onMounted(cargar)

const periodoActivo = computed(() => periodos.value.find((p) => p.estado === 'activo'))
const periodoGrupos = ref<number | ''>('')
const gruposDelPeriodo = computed(() =>
  grupos.value.filter((g) => g.periodo_id === periodoGrupos.value),
)
const nombrePlantel = (id: number) => planteles.value.find((p) => p.id === id)?.nombre ?? ''
const fecha = (f: string | null) =>
  f
    ? new Date(`${f.slice(0, 10)}T12:00:00`).toLocaleDateString('es-MX', { dateStyle: 'medium' })
    : '—'

// Formulario de alta y edición: un solo objeto con los campos de todas las pestañas
type Registro = PeriodoEscolar | Grupo | Materia | Grado | Plantel
const formAbierto = ref(false)
/** Lo que se está editando (con el nombre que se muestra); null = alta. */
const editando = ref<{ id: number; etiqueta: string } | null>(null)
const guardando = ref(false)
const errores = ref<Record<string, string>>({})
/** Error que no es de un campo (409: ya existe, o está en uso): se muestra dentro de la ventana. */
const errorGeneral = ref('')
const form = reactive({
  nombre: '',
  clave: '',
  tipo_evaluacion: 'numerica',
  fecha_inicio: '',
  fecha_fin: '',
  grado_id: 0,
  plantel_id: 0,
  periodo_id: 0,
  letra: '',
  turno: 'matutino',
  estado: 'activo',
})

function abrirForm(registro: Registro | null = null) {
  editando.value = registro && { id: registro.id, etiqueta: etiqueta(registro) }
  Object.assign(form, {
    nombre: '',
    clave: '',
    tipo_evaluacion: 'numerica',
    fecha_inicio: '',
    fecha_fin: '',
    grado_id: grados.value[0]?.id ?? 0,
    plantel_id: planteles.value[0]?.id ?? 0,
    periodo_id: periodoGrupos.value || periodoActivo.value?.id || 0,
    letra: '',
    turno: 'matutino',
    estado: 'activo',
  })
  if (registro) {
    // Copia los campos que el registro sí trae; los demás quedan como en el alta
    const campos = registro as Record<string, unknown>
    for (const k of Object.keys(form) as (keyof typeof form)[]) {
      if (campos[k] != null) Object.assign(form, { [k]: campos[k] })
    }
    form.fecha_inicio = form.fecha_inicio.slice(0, 10) // viene como fecha y hora
    form.fecha_fin = form.fecha_fin.slice(0, 10)
    if ('grado' in registro)
      form.grado_id = grados.value.find((g) => g.nombre === registro.grado)?.id ?? 0
  }
  errores.value = {}
  errorGeneral.value = ''
  formAbierto.value = true
}

/** Cómo se nombra el registro en títulos y confirmaciones. */
function etiqueta(r: Registro): string {
  if ('letra' in r) return `${r.grado}° ${r.letra} ${r.turno}`
  if ('tipo_evaluacion' in r) return r.nombre
  return pestana.value === 'grados' ? `${r.nombre}°` : r.nombre
}

/** Lo que manda cada pestaña. */
function cuerpo(): object {
  const { nombre, clave } = form
  switch (pestana.value) {
    case 'periodos':
      return {
        nombre,
        fecha_inicio: form.fecha_inicio || null,
        fecha_fin: form.fecha_fin || null,
        estado: form.estado,
      }
    case 'grupos':
      // Al editar, el periodo y el plantel no cambian (el backend los ignora)
      return {
        grado_id: form.grado_id,
        plantel_id: form.plantel_id,
        periodo_id: form.periodo_id,
        letra: form.letra,
        turno: form.turno,
      }
    case 'materias':
      return { clave, nombre, tipo_evaluacion: form.tipo_evaluacion }
    case 'grados':
      return { nombre }
    case 'planteles':
      return { clave, nombre }
  }
}

/** Abrir un periodo como activo cierra el que estaba activo: se confirma antes. */
const activaPeriodo = computed(
  () =>
    pestana.value === 'periodos' &&
    form.estado === 'activo' &&
    !!periodoActivo.value &&
    periodoActivo.value.id !== editando.value?.id,
)

async function guardar() {
  if (activaPeriodo.value) {
    const ok = await confirmar({
      titulo: `¿Activar el periodo ${form.nombre || 'nuevo'}?`,
      mensaje: `Queda como periodo activo y ${periodoActivo.value!.nombre} se cierra. Pasar lista, el semáforo y las plantillas usan el periodo activo.`,
      aceptar: 'Activar periodo',
      peligro: true,
    })
    if (!ok) return
  }
  guardando.value = true
  errores.value = {}
  errorGeneral.value = ''
  try {
    const { ruta } = actual.value
    if (editando.value) await editarEnCatalogo(ruta, editando.value.id, cuerpo())
    else await crearEnCatalogo(ruta, cuerpo())
    formAbierto.value = false
    avisar(editando.value ? actual.value.editado : actual.value.hecho)
    await cargar()
  } catch (e) {
    errores.value = erroresDeCampos(e)
    if (!Object.keys(errores.value).length) errorGeneral.value = mensajeDeError(e)
  } finally {
    guardando.value = false
  }
}

/** Solo se elimina lo que nada usa; si algo lo usa, el backend responde 409 con el motivo. */
async function eliminar() {
  const r = editando.value!
  const ok = await confirmar({
    titulo: `¿Eliminar ${r.etiqueta}?`,
    mensaje: 'No se puede deshacer. Si ya tiene datos ligados, el sistema no lo dejará eliminar.',
    aceptar: 'Eliminar',
    peligro: true,
  })
  if (!ok) return
  guardando.value = true
  errorGeneral.value = ''
  try {
    await eliminarDeCatalogo(actual.value.ruta, r.id)
    formAbierto.value = false
    avisar(actual.value.eliminado)
    await cargar()
  } catch (e) {
    errorGeneral.value = mensajeDeError(e)
  } finally {
    guardando.value = false
  }
}
</script>

<template>
  <div>
    <p v-if="cargando" role="status" class="text-sm text-tinta-500">Cargando catálogos…</p>

    <div v-else-if="errorCarga" role="alert" class="max-w-xl border-t border-linea pt-6">
      <p class="text-[15px] text-tinta-800">{{ errorCarga }}</p>
      <button type="button" class="btn-secundario mt-4" @click="cargar">Reintentar</button>
    </div>

    <template v-else>
      <div class="flex flex-wrap items-center justify-between gap-3 border-b border-linea">
        <div role="tablist" aria-label="Catálogos" class="-mb-px flex gap-1 overflow-x-auto">
          <button
            v-for="p in PESTANAS"
            :id="`tab-${p.id}`"
            :key="p.id"
            type="button"
            role="tab"
            :aria-selected="pestana === p.id"
            aria-controls="panel-catalogo"
            class="border-b-2 px-3 py-2.5 text-sm font-medium whitespace-nowrap transition-colors"
            :class="
              pestana === p.id
                ? 'border-marca-800 text-marca-800'
                : 'border-transparent text-tinta-500 hover:text-tinta-800'
            "
            @click="pestana = p.id"
          >
            {{ p.titulo }}
          </button>
        </div>
        <button type="button" class="btn-primario mb-2" @click="abrirForm()">
          <PhPlus :size="16" weight="bold" />
          {{ actual.nuevo }}
        </button>
      </div>

      <section id="panel-catalogo" role="tabpanel" :aria-labelledby="`tab-${pestana}`" class="mt-5">
        <!-- Periodos -->
        <div
          v-if="pestana === 'periodos'"
          class="relative overflow-x-auto rounded-lg border border-linea bg-white"
        >
          <table class="w-full min-w-[32rem] text-sm">
            <thead>
              <tr class="border-b border-linea text-left text-tinta-900">
                <th scope="col" class="px-4 py-3 font-semibold">Periodo</th>
                <th scope="col" class="px-4 py-3 font-semibold">Inicio</th>
                <th scope="col" class="px-4 py-3 font-semibold">Fin</th>
                <th scope="col" class="px-4 py-3 font-semibold">Estado</th>
                <th scope="col" class="px-4 py-3"><span class="sr-only">Acciones</span></th>
              </tr>
            </thead>
            <tbody class="divide-y divide-linea">
              <tr v-for="p in periodos" :key="p.id">
                <td class="px-4 py-3 font-medium text-tinta-900">{{ p.nombre }}</td>
                <td class="px-4 py-3 tabular-nums">{{ fecha(p.fecha_inicio) }}</td>
                <td class="px-4 py-3 tabular-nums">{{ fecha(p.fecha_fin) }}</td>
                <td class="px-4 py-3">
                  <span
                    class="pildora"
                    :class="
                      p.estado === 'activo'
                        ? 'bg-marca-50 text-marca-800'
                        : 'bg-tinta-100 text-tinta-600'
                    "
                    >{{ p.estado }}</span
                  >
                </td>
                <td class="px-4 py-2 text-right">
                  <button
                    type="button"
                    class="btn-secundario px-3 py-1.5"
                    :aria-label="`Editar el periodo ${p.nombre}`"
                    @click="abrirForm(p)"
                  >
                    Editar
                  </button>
                </td>
              </tr>
            </tbody>
          </table>
        </div>

        <!-- Grupos -->
        <template v-else-if="pestana === 'grupos'">
          <div class="mb-4 flex items-center gap-2">
            <label for="periodo-grupos" class="text-sm text-tinta-600">Periodo</label>
            <select id="periodo-grupos" v-model="periodoGrupos" class="campo w-auto pr-8">
              <option v-for="p in periodos" :key="p.id" :value="p.id">
                {{ p.nombre }}{{ p.estado === 'activo' ? ' (activo)' : '' }}
              </option>
            </select>
          </div>
          <p v-if="!gruposDelPeriodo.length" class="text-sm text-tinta-500">
            Este periodo todavía no tiene grupos.
          </p>
          <ul v-else class="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <li
              v-for="(g, i) in gruposDelPeriodo"
              :key="g.id"
              class="entrada flex items-start justify-between gap-3 rounded-lg border border-linea bg-white px-4 py-3"
              :style="{ '--i': i }"
            >
              <div class="min-w-0">
                <span class="block text-lg font-semibold text-tinta-900"
                  >{{ g.grado }}° {{ g.letra }}</span
                >
                <span class="block text-sm text-tinta-500 first-letter:uppercase">
                  {{ g.turno }} · {{ nombrePlantel(g.plantel_id) }}
                </span>
              </div>
              <button
                type="button"
                class="-mr-2 grid size-8 shrink-0 place-items-center rounded-md text-tinta-500 hover:bg-tinta-50 hover:text-marca-700"
                :aria-label="`Editar el grupo ${g.grado}° ${g.letra} ${g.turno}`"
                title="Editar"
                @click="abrirForm(g)"
              >
                <PhPencilSimple :size="16" weight="bold" />
              </button>
            </li>
          </ul>
        </template>

        <!-- Materias -->
        <div
          v-else-if="pestana === 'materias'"
          class="relative overflow-x-auto rounded-lg border border-linea bg-white"
        >
          <table class="w-full min-w-[28rem] text-sm">
            <thead>
              <tr class="border-b border-linea text-left text-tinta-900">
                <th scope="col" class="px-4 py-3 font-semibold">Clave</th>
                <th scope="col" class="px-4 py-3 font-semibold">Materia</th>
                <th scope="col" class="px-4 py-3 font-semibold">Evaluación</th>
                <th scope="col" class="px-4 py-3"><span class="sr-only">Acciones</span></th>
              </tr>
            </thead>
            <tbody class="divide-y divide-linea">
              <tr v-if="!materias.length">
                <td colspan="4" class="px-4 py-8 text-center text-tinta-500">
                  Sin materias. Normalmente llegan por importación.
                </td>
              </tr>
              <tr v-for="m in materias" :key="m.id">
                <td class="px-4 py-3 font-mono text-xs">{{ m.clave }}</td>
                <td class="px-4 py-3 text-tinta-900">{{ m.nombre }}</td>
                <td class="px-4 py-3">
                  {{ m.tipo_evaluacion === 'numerica' ? 'Numérica' : 'Acreditada / no acreditada' }}
                </td>
                <td class="px-4 py-2 text-right">
                  <button
                    type="button"
                    class="btn-secundario px-3 py-1.5"
                    :aria-label="`Editar la materia ${m.nombre}`"
                    @click="abrirForm(m)"
                  >
                    Editar
                  </button>
                </td>
              </tr>
            </tbody>
          </table>
        </div>

        <!-- Grados y planteles: listas cortas -->
        <ul v-else-if="pestana === 'grados'" class="flex flex-wrap gap-3">
          <li v-for="g in grados" :key="g.id">
            <button
              type="button"
              class="grid size-16 place-items-center rounded-lg border border-linea bg-white text-xl font-semibold text-tinta-900 transition-colors hover:border-tinta-400 hover:bg-tinta-50"
              :aria-label="`Editar el grado ${g.nombre}°`"
              title="Editar"
              @click="abrirForm(g)"
            >
              {{ g.nombre }}°
            </button>
          </li>
        </ul>
        <ul v-else class="divide-y divide-linea rounded-lg border border-linea bg-white">
          <li
            v-for="p in planteles"
            :key="p.id"
            class="flex items-center justify-between gap-4 px-4 py-3"
          >
            <span class="min-w-0 text-tinta-900">{{ p.nombre }}</span>
            <span class="ml-auto font-mono text-xs text-tinta-500">{{ p.clave }}</span>
            <button
              type="button"
              class="btn-secundario px-3 py-1.5 shrink-0"
              :aria-label="`Editar el plantel ${p.nombre}`"
              @click="abrirForm(p)"
            >
              Editar
            </button>
          </li>
        </ul>
      </section>
    </template>

    <VentanaFormulario
      v-model:abierto="formAbierto"
      :titulo="editando ? `${actual.editar} ${editando.etiqueta}` : actual.nuevo"
      @enviar="guardar"
    >
      <p
        v-if="errorGeneral"
        role="alert"
        class="rounded-lg border border-riesgo-alto/30 bg-riesgo-alto/5 px-3.5 py-2.5 text-sm text-tinta-800"
      >
        {{ errorGeneral }}
      </p>
      <template v-if="pestana === 'grupos'">
        <div class="grid grid-cols-2 gap-4">
          <CampoFormulario id="c-grado" etiqueta="Grado" :error="errores.grado_id">
            <template #default="{ describe }">
              <select
                id="c-grado"
                v-model="form.grado_id"
                class="campo"
                :aria-describedby="describe"
              >
                <option v-for="g in grados" :key="g.id" :value="g.id">{{ g.nombre }}°</option>
              </select>
            </template>
          </CampoFormulario>
          <CampoFormulario id="c-letra" etiqueta="Letra" :error="errores.letra">
            <template #default="{ invalido, describe }">
              <input
                id="c-letra"
                v-model.trim="form.letra"
                maxlength="1"
                class="campo uppercase"
                :class="{ 'campo-error': invalido }"
                :aria-invalid="invalido"
                :aria-describedby="describe"
              />
            </template>
          </CampoFormulario>
        </div>
        <CampoFormulario id="c-turno" etiqueta="Turno" :error="errores.turno">
          <template #default="{ describe }">
            <select id="c-turno" v-model="form.turno" class="campo" :aria-describedby="describe">
              <option value="matutino">Matutino</option>
              <option value="vespertino">Vespertino</option>
            </select>
          </template>
        </CampoFormulario>
        <p v-if="editando" class="text-sm text-tinta-500">
          El periodo y el plantel no cambian: sus alumnos y horarios son de ese periodo.
        </p>
        <CampoFormulario
          v-if="!editando"
          id="c-periodo"
          etiqueta="Periodo"
          :error="errores.periodo_id"
        >
          <template #default="{ describe }">
            <select
              id="c-periodo"
              v-model="form.periodo_id"
              class="campo"
              :aria-describedby="describe"
            >
              <option v-for="p in periodos" :key="p.id" :value="p.id">{{ p.nombre }}</option>
            </select>
          </template>
        </CampoFormulario>
        <CampoFormulario
          v-if="!editando"
          id="c-plantel"
          etiqueta="Plantel"
          :error="errores.plantel_id"
        >
          <template #default="{ describe }">
            <select
              id="c-plantel"
              v-model="form.plantel_id"
              class="campo"
              :aria-describedby="describe"
            >
              <option v-for="p in planteles" :key="p.id" :value="p.id">{{ p.nombre }}</option>
            </select>
          </template>
        </CampoFormulario>
      </template>

      <template v-else>
        <CampoFormulario
          v-if="pestana === 'materias' || pestana === 'planteles'"
          id="c-clave"
          :etiqueta="pestana === 'planteles' ? 'Clave CCT' : 'Clave'"
          :error="errores.clave"
        >
          <template #default="{ invalido, describe }">
            <input
              id="c-clave"
              v-model.trim="form.clave"
              class="campo font-mono"
              :class="{ 'campo-error': invalido }"
              :aria-invalid="invalido"
              :aria-describedby="describe"
            />
          </template>
        </CampoFormulario>
        <CampoFormulario
          id="c-nombre"
          :etiqueta="
            pestana === 'grados'
              ? 'Grado (por ejemplo 4)'
              : pestana === 'periodos'
                ? 'Nombre (por ejemplo 2027-B)'
                : 'Nombre'
          "
          :error="errores.nombre"
        >
          <template #default="{ invalido, describe }">
            <input
              id="c-nombre"
              v-model.trim="form.nombre"
              class="campo"
              :class="{ 'campo-error': invalido }"
              :aria-invalid="invalido"
              :aria-describedby="describe"
            />
          </template>
        </CampoFormulario>
        <CampoFormulario
          v-if="pestana === 'materias'"
          id="c-evaluacion"
          etiqueta="Tipo de evaluación"
          :error="errores.tipo_evaluacion"
        >
          <template #default="{ describe }">
            <select
              id="c-evaluacion"
              v-model="form.tipo_evaluacion"
              class="campo"
              :aria-describedby="describe"
            >
              <option value="numerica">Numérica</option>
              <option value="alfanumerica">Acreditada / no acreditada (A / NA)</option>
            </select>
          </template>
        </CampoFormulario>
        <div v-if="pestana === 'periodos'" class="grid gap-4 sm:grid-cols-2">
          <CampoFormulario id="c-inicio" etiqueta="Inicio" :error="errores.fecha_inicio">
            <template #default="{ invalido, describe }">
              <input
                id="c-inicio"
                v-model="form.fecha_inicio"
                type="date"
                class="campo"
                :class="{ 'campo-error': invalido }"
                :aria-describedby="describe"
              />
            </template>
          </CampoFormulario>
          <CampoFormulario id="c-fin" etiqueta="Fin" :error="errores.fecha_fin">
            <template #default="{ invalido, describe }">
              <input
                id="c-fin"
                v-model="form.fecha_fin"
                type="date"
                class="campo"
                :class="{ 'campo-error': invalido }"
                :aria-describedby="describe"
              />
            </template>
          </CampoFormulario>
        </div>
        <CampoFormulario
          v-if="pestana === 'periodos'"
          id="c-estado"
          etiqueta="Estado"
          :error="errores.estado"
          :ayuda="
            editando && editando.id === periodoActivo?.id
              ? 'Es el periodo activo. Para cerrarlo, activa otro.'
              : 'Solo hay un periodo activo: activar este cierra el actual.'
          "
        >
          <template #default="{ describe }">
            <select
              id="c-estado"
              v-model="form.estado"
              class="campo"
              :disabled="editando?.id === periodoActivo?.id"
              :aria-describedby="describe"
            >
              <option value="activo">Activo</option>
              <option value="cerrado">Cerrado</option>
            </select>
          </template>
        </CampoFormulario>
      </template>

      <template #acciones>
        <button
          v-if="editando"
          type="button"
          class="mr-auto rounded-lg px-3 py-2.5 text-sm font-medium text-riesgo-alto transition-colors hover:bg-riesgo-alto/5 disabled:opacity-50"
          :disabled="guardando"
          @click="eliminar"
        >
          Eliminar
        </button>
        <button type="button" class="btn-secundario" @click="formAbierto = false">Cancelar</button>
        <button type="submit" class="btn-primario" :disabled="guardando">
          {{ guardando ? 'Guardando' : editando ? 'Guardar cambios' : 'Agregar' }}
        </button>
      </template>
    </VentanaFormulario>
  </div>
</template>
