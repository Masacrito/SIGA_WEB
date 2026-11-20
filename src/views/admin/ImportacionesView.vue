<script setup lang="ts">
import { computed, onMounted, ref, useTemplateRef } from 'vue'
import { onBeforeRouteLeave, RouterLink } from 'vue-router'
import {
  PhCheckCircle,
  PhDownloadSimple,
  PhFileXls,
  PhUploadSimple,
  PhWarningCircle,
} from '@phosphor-icons/vue'
import {
  catalogo,
  descargarPlantilla,
  listarImportaciones,
  subirImportacion,
  verImportacion,
  type Credencial,
  type Grupo,
  type Importacion,
  type ImportacionDetalle,
} from '@/api/admin'
import { mensajeDeError } from '@/api/http'
import { avisar } from '@/composables/avisos'
import { etiquetaGrupo } from '@/composables/riesgo'

/**
 * Carga masiva con plantillas de Excel que genera SIGA (CU-14). Tres pasos:
 * elegir qué se carga, descargar la plantilla y subirla llena. Todo o nada:
 * si una fila tiene error no se guarda ninguna y se muestra fila por fila
 * qué corregir, con los mismos números de fila y nombres de columna del Excel.
 */
type Tipo = Importacion['tipo']
/** En el orden en que se carga un periodo: primero quién da clase, luego alumnos, al final calificaciones. */
const TIPOS: Record<Tipo, { titulo: string; detalle: string }> = {
  docentes: {
    titulo: 'Docentes y orientadores',
    detalle: 'Crea sus cuentas y sus clases: qué materia dan, a qué grupo y a qué hora.',
  },
  alumnos: {
    titulo: 'Alumnos y tutores',
    detalle: 'Inscribe o actualiza alumnos en los grupos del periodo, con su tutor principal.',
  },
  calificaciones: {
    titulo: 'Calificaciones de un grupo',
    detalle: 'Ya trae la lista del grupo y sus materias; solo se escriben las calificaciones.',
  },
}
const PARCIALES = [1, 2, 3]

const tipo = ref<Tipo>('docentes')
const grupos = ref<Grupo[]>([])
const grupoId = ref<number | ''>('')
const parcial = ref(1)
const sinPeriodo = ref(false)
const descargando = ref(false)

const entrada = useTemplateRef<HTMLInputElement>('entrada')
const archivo = ref<File | null>(null)
const arrastrando = ref(false)
const subiendo = ref(false)
const errorArchivo = ref('')

const resultado = ref<ImportacionDetalle | null>(null)
/** Cuentas nuevas de la última carga de docentes: el servidor no las vuelve a dar. */
const credenciales = ref<Credencial[]>([])
const credencialesDescargadas = ref(false)
const panelResultado = useTemplateRef<HTMLElement>('panelResultado')
const historial = ref<Importacion[]>([])

async function cargar() {
  try {
    const activo = (await catalogo.periodos()).find((p) => p.estado === 'activo')
    sinPeriodo.value = !activo
    grupos.value = activo ? await catalogo.grupos(activo.id) : []
    grupoId.value = grupos.value[0]?.id ?? ''
  } catch (e) {
    avisar(mensajeDeError(e), 'error')
  }
  cargarHistorial()
}
async function cargarHistorial() {
  try {
    historial.value = await listarImportaciones()
  } catch (e) {
    avisar(mensajeDeError(e), 'error')
  }
}
onMounted(cargar)

const puedeDescargar = computed(
  () => !sinPeriodo.value && (tipo.value !== 'calificaciones' || grupoId.value !== ''),
)

async function descargar() {
  descargando.value = true
  try {
    const nombre = await descargarPlantilla(
      tipo.value === 'calificaciones'
        ? { tipo: 'calificaciones', grupo_id: Number(grupoId.value), parcial: parcial.value }
        : { tipo: tipo.value },
    )
    avisar(`Descargada: ${nombre}`)
  } catch (e) {
    avisar(mensajeDeError(e), 'error')
  } finally {
    descargando.value = false
  }
}

function elegir(lista: FileList | null | undefined) {
  archivo.value = lista?.[0] ?? null
  errorArchivo.value = ''
}
function soltar(e: DragEvent) {
  arrastrando.value = false
  elegir(e.dataTransfer?.files)
}

async function importar() {
  if (!archivo.value || !confirmarSalida()) return
  subiendo.value = true
  errorArchivo.value = ''
  try {
    const { credenciales: nuevas, ...detalle } = await subirImportacion(archivo.value)
    mostrar(detalle)
    credenciales.value = nuevas
    credencialesDescargadas.value = false
    archivo.value = null
    if (entrada.value) entrada.value.value = ''
    avisar(
      resultado.value?.estado === 'completado'
        ? 'Importación completa'
        : 'El archivo tiene errores: no se importó nada',
      resultado.value?.estado === 'completado' ? 'ok' : 'error',
    )
    cargarHistorial()
  } catch (e) {
    // 422 de archivo (no es plantilla, versión vieja, columnas movidas…): no se registra
    errorArchivo.value = mensajeDeError(e)
  } finally {
    subiendo.value = false
  }
}

function mostrar(detalle: ImportacionDetalle) {
  resultado.value = detalle
  requestAnimationFrame(() => panelResultado.value?.scrollIntoView({ block: 'start' }))
}
async function abrir(id: number) {
  if (!confirmarSalida()) return
  try {
    mostrar(await verImportacion(id))
    credenciales.value = []
  } catch (e) {
    avisar(mensajeDeError(e), 'error')
  }
}

/**
 * Errores por hoja (la plantilla de docentes tiene dos). La fila se escribe solo en su
 * primer error, como el encabezado de fila de Excel.
 */
const erroresPorHoja = computed(() => {
  const hojas = new Map<
    string | null,
    (ImportacionDetalle['errores'][number] & { primera: boolean })[]
  >()
  for (const e of resultado.value?.errores ?? []) {
    const lista = hojas.get(e.hoja) ?? []
    lista.push({ ...e, primera: lista.at(-1)?.fila !== e.fila })
    hojas.set(e.hoja, lista)
  }
  return [...hojas].map(([hoja, errores]) => ({ hoja, errores }))
})

/** Archivo para Excel (CSV con BOM, para que respete los acentos) con usuario y contraseña temporal. */
function descargarCredenciales() {
  const celda = (v: string) => `"${v.replaceAll('"', '""')}"`
  const filas = [
    ['Número de empleado', 'Nombre', 'Rol', 'Usuario', 'Contraseña temporal'],
    ...credenciales.value.map((c) => [c.numero_empleado, c.nombre, c.rol, c.usuario, c.password]),
  ]
  const csv = '\uFEFF' + filas.map((f) => f.map(celda).join(',')).join('\r\n')
  const enlace = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }))
  Object.assign(document.createElement('a'), {
    href: enlace,
    download: 'SIGA_usuarios_nuevos.csv',
  }).click()
  setTimeout(() => URL.revokeObjectURL(enlace), 1000)
  credencialesDescargadas.value = true
}

/** Las contraseñas temporales no se pueden recuperar después: se avisa antes de perderlas. */
const confirmarSalida = () =>
  !credenciales.value.length ||
  credencialesDescargadas.value ||
  window.confirm(
    'Todavía no descargas los usuarios y contraseñas de las cuentas nuevas, y no se volverán a mostrar. ¿Salir de todos modos?',
  )
onBeforeRouteLeave(confirmarSalida)

const fecha = (iso: string) =>
  new Date(iso).toLocaleString('es-MX', { dateStyle: 'medium', timeStyle: 'short' })
/** "315 alumnos importados" / "Calificaciones de 15 alumnos guardadas" / "Personal y clases importados" */
const hecho = (i: Importacion) => {
  if (i.tipo === 'docentes') return 'Personal y clases importados'
  const n = `${i.filas_procesadas} ${i.filas_procesadas === 1 ? 'alumno' : 'alumnos'}`
  return i.tipo === 'alumnos'
    ? `${n} ${i.filas_procesadas === 1 ? 'importado' : 'importados'}`
    : `Calificaciones de ${n} guardadas`
}
const kb = (bytes: number) => `${Math.max(1, Math.round(bytes / 1024))} KB`
</script>

<template>
  <div class="max-w-4xl">
    <p class="mb-5 max-w-2xl text-sm text-tinta-600">
      Descarga la plantilla, llénala en Excel y súbela aquí. Si alguna fila tiene un error no se
      guarda nada: verás la fila y la columna de cada error para corregirlo en tu archivo.
    </p>
    <p class="mb-5 max-w-2xl text-sm text-tinta-600">
      Al empezar un periodo, carga en este orden: primero los grupos y las materias en
      <RouterLink :to="{ name: 'catalogos' }" class="font-medium text-marca-700 underline"
        >Catálogos</RouterLink
      >, luego docentes y orientadores, después alumnos y al final calificaciones.
    </p>

    <p v-if="sinPeriodo" role="alert" class="mb-5 text-[15px] text-tinta-800">
      No hay un periodo activo. Ábrelo en
      <RouterLink :to="{ name: 'catalogos' }" class="font-medium text-marca-700 underline"
        >Catálogos</RouterLink
      >
      para poder descargar plantillas.
    </p>

    <ol class="divide-y divide-linea rounded-lg border border-linea bg-white">
      <!-- 1 -->
      <li class="grid gap-4 p-5 sm:grid-cols-[11rem_1fr]">
        <h2 class="flex gap-2.5 text-[15px] font-semibold text-tinta-900">
          <span class="paso">1</span> Qué vas a cargar
        </h2>
        <div>
          <fieldset>
            <legend class="sr-only">Tipo de plantilla</legend>
            <div class="grid gap-2 md:grid-cols-3">
              <label
                v-for="(t, clave) in TIPOS"
                :key="clave"
                class="flex cursor-pointer gap-3 rounded-lg border p-3.5 transition duration-200"
                :class="
                  tipo === clave
                    ? 'border-marca-500 bg-marca-50'
                    : 'border-tinta-300 hover:border-tinta-400'
                "
              >
                <input
                  v-model="tipo"
                  type="radio"
                  name="tipo"
                  :value="clave"
                  class="mt-1 accent-marca-700"
                />
                <span>
                  <span class="block text-sm font-medium text-tinta-900">{{ t.titulo }}</span>
                  <span class="mt-0.5 block text-[13px] leading-snug text-tinta-600">{{
                    t.detalle
                  }}</span>
                </span>
              </label>
            </div>
          </fieldset>

          <p
            v-if="tipo === 'calificaciones' && !sinPeriodo && !grupos.length"
            role="alert"
            class="mt-4 text-sm text-tinta-800"
          >
            El periodo activo todavía no tiene grupos. Dalos de alta en
            <RouterLink :to="{ name: 'catalogos' }" class="font-medium text-marca-700 underline"
              >Catálogos</RouterLink
            >
            para poder descargar esta plantilla.
          </p>
          <div v-else-if="tipo === 'calificaciones'" class="mt-4 flex flex-wrap items-end gap-4">
            <div class="min-w-48 flex-1">
              <label for="grupo" class="etiqueta">Grupo</label>
              <select id="grupo" v-model="grupoId" class="campo">
                <option v-for="g in grupos" :key="g.id" :value="g.id">
                  {{ etiquetaGrupo(g) }}
                </option>
              </select>
            </div>
            <fieldset>
              <legend class="etiqueta">Parcial</legend>
              <div class="flex rounded-lg border border-tinta-400 p-0.5">
                <label
                  v-for="p in PARCIALES"
                  :key="p"
                  class="cursor-pointer rounded-md px-4 py-1.5 text-sm font-medium transition duration-200 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-marca-500"
                  :class="
                    p === parcial ? 'bg-marca-800 text-white' : 'text-tinta-700 hover:bg-tinta-50'
                  "
                >
                  <input v-model="parcial" type="radio" name="parcial" :value="p" class="sr-only" />
                  {{ p }}
                </label>
              </div>
            </fieldset>
          </div>
        </div>
      </li>

      <!-- 2 -->
      <li class="grid gap-4 p-5 sm:grid-cols-[11rem_1fr]">
        <h2 class="flex gap-2.5 text-[15px] font-semibold text-tinta-900">
          <span class="paso">2</span> Descarga y llénala
        </h2>
        <div>
          <button
            type="button"
            class="btn-secundario"
            :disabled="!puedeDescargar || descargando"
            @click="descargar"
          >
            <PhDownloadSimple :size="18" weight="bold" />
            {{ descargando ? 'Generando…' : 'Descargar plantilla' }}
          </button>
          <p class="mt-2.5 max-w-xl text-[13px] text-tinta-500">
            <template v-if="tipo === 'alumnos'">
              Los grupos se eligen de una lista con los del periodo activo. Si falta uno, dalo de
              alta en Catálogos y vuelve a descargarla.
            </template>
            <template v-else-if="tipo === 'docentes'">
              Tiene dos hojas: «Personal», una fila por persona, y «Clases», con la hora de cada
              clase. A quien ya existe (por su número de empleado) solo se le actualizan los datos.
            </template>
            <template v-else>
              Trae las calificaciones ya capturadas; una celda vacía no borra nada. Descárgala de
              nuevo cada vez que vayas a capturar.
            </template>
            Las instrucciones vienen en la hoja «Instrucciones».
          </p>
        </div>
      </li>

      <!-- 3 -->
      <li class="grid gap-4 p-5 sm:grid-cols-[11rem_1fr]">
        <h2 class="flex gap-2.5 text-[15px] font-semibold text-tinta-900">
          <span class="paso">3</span> Súbela llena
        </h2>
        <div>
          <label
            class="flex cursor-pointer flex-col items-center gap-1.5 rounded-lg border-2 border-dashed px-4 py-7 text-center transition duration-200 focus-within:border-marca-500 focus-within:ring-4 focus-within:ring-marca-500/10"
            :class="
              arrastrando
                ? 'border-marca-500 bg-marca-50'
                : errorArchivo
                  ? 'border-riesgo-alto/60'
                  : 'border-tinta-300 hover:border-tinta-400'
            "
            @dragover.prevent="arrastrando = true"
            @dragleave="arrastrando = false"
            @drop.prevent="soltar"
          >
            <input
              ref="entrada"
              type="file"
              accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
              class="sr-only"
              :aria-describedby="errorArchivo ? 'error-archivo' : undefined"
              @change="elegir(($event.target as HTMLInputElement).files)"
            />
            <template v-if="archivo">
              <PhFileXls :size="28" class="text-marca-700" />
              <span class="text-sm font-medium break-all text-tinta-900">{{ archivo.name }}</span>
              <span class="text-[13px] text-tinta-500">{{ kb(archivo.size) }} · elegir otro</span>
            </template>
            <template v-else>
              <PhUploadSimple :size="28" class="text-tinta-400" />
              <span class="text-sm text-tinta-700">
                Arrastra aquí la plantilla o
                <span class="font-medium text-marca-700 underline">elígela</span>
              </span>
              <span class="text-[13px] text-tinta-500">Excel (.xlsx), hasta 5 MB</span>
            </template>
          </label>
          <p
            v-if="errorArchivo"
            id="error-archivo"
            role="alert"
            class="mt-2 text-[13px] text-riesgo-alto"
          >
            {{ errorArchivo }}
          </p>
          <button
            type="button"
            class="btn-primario mt-4"
            :disabled="!archivo || subiendo"
            @click="importar"
          >
            {{ subiendo ? 'Revisando el archivo…' : 'Importar archivo' }}
          </button>
        </div>
      </li>
    </ol>

    <!-- Resultado -->
    <section
      v-if="resultado"
      ref="panelResultado"
      aria-live="polite"
      class="mt-8 scroll-mt-6"
      aria-labelledby="titulo-resultado"
    >
      <div class="flex items-start gap-3">
        <PhCheckCircle
          v-if="resultado.estado === 'completado'"
          :size="24"
          weight="fill"
          class="mt-0.5 shrink-0 text-riesgo-bajo"
        />
        <PhWarningCircle v-else :size="24" weight="fill" class="mt-0.5 shrink-0 text-riesgo-alto" />
        <div>
          <h2 id="titulo-resultado" class="text-lg font-semibold text-tinta-900">
            <template v-if="resultado.estado === 'completado'">
              {{ hecho(resultado) }}
            </template>
            <template v-else>No se importó nada</template>
          </h2>
          <p class="mt-0.5 text-sm text-tinta-600">
            <template v-if="resultado.estado === 'completado'">
              {{ resultado.nombre_archivo }}.
              <template v-if="resultado.tipo === 'alumnos'">
                Ya aparecen en
                <RouterLink :to="{ name: 'alumnos' }" class="font-medium text-marca-700 underline"
                  >Alumnos</RouterLink
                >.
              </template>
              <template v-else-if="resultado.tipo === 'docentes'">
                Sus clases ya aparecen en
                <RouterLink :to="{ name: 'horarios' }" class="font-medium text-marca-700 underline"
                  >Horarios</RouterLink
                >.
              </template>
              <template v-else>Se ven en el expediente de cada alumno.</template>
            </template>
            <template v-else>
              {{ resultado.filas_error }} de {{ resultado.filas_procesadas }} filas de
              {{ resultado.nombre_archivo }} tienen errores. Corrígelos en tu archivo y vuelve a
              subirlo.
            </template>
          </p>
        </div>
      </div>

      <!-- Errores con la forma de la hoja: número de fila a la izquierda, como en Excel -->
      <div
        v-for="grupo in erroresPorHoja"
        :key="grupo.hoja ?? ''"
        class="mt-4 overflow-x-auto rounded-lg border border-linea bg-white"
      >
        <table class="w-full text-sm">
          <caption
            v-if="grupo.hoja"
            class="border-b border-linea px-4 py-2 text-left text-sm font-semibold text-tinta-900"
          >
            Hoja «{{
              grupo.hoja
            }}»
          </caption>
          <thead>
            <tr class="border-b border-linea text-left text-tinta-900">
              <th scope="col" class="w-16 bg-tinta-100 px-3 py-2 text-center font-semibold">
                Fila
              </th>
              <th scope="col" class="hidden w-48 px-4 py-2 font-semibold sm:table-cell">Columna</th>
              <th scope="col" class="px-4 py-2 font-semibold">Qué corregir</th>
            </tr>
          </thead>
          <tbody>
            <tr
              v-for="(e, i) in grupo.errores"
              :key="i"
              :class="e.primera && i > 0 ? 'border-t border-linea' : ''"
            >
              <th
                scope="row"
                class="bg-tinta-100 px-3 py-2 text-center font-medium tabular-nums text-tinta-700"
              >
                <span :class="e.primera ? '' : 'sr-only'">{{ e.fila }}</span>
              </th>
              <td class="hidden px-4 py-2 font-medium text-tinta-800 sm:table-cell">
                {{ e.columna ?? '—' }}
              </td>
              <td class="px-4 py-2 text-tinta-700">
                <!-- En celular la columna va arriba del mensaje: así no hay scroll lateral -->
                <span v-if="e.columna" class="block font-medium text-tinta-800 sm:hidden">{{
                  e.columna
                }}</span>
                {{ e.mensaje }}
              </td>
            </tr>
          </tbody>
        </table>
      </div>

      <!-- Cuentas nuevas: es la única vez que se ven sus contraseñas temporales -->
      <div v-if="credenciales.length" class="mt-5 rounded-lg border border-marca-500 bg-white">
        <div class="flex flex-wrap items-center gap-x-6 gap-y-3 border-b border-linea p-4">
          <div class="min-w-60 flex-1">
            <h3 class="text-[15px] font-semibold text-tinta-900">
              {{ credenciales.length }}
              {{ credenciales.length === 1 ? 'cuenta nueva' : 'cuentas nuevas' }}
            </h3>
            <p class="mt-0.5 text-sm text-tinta-600">
              Las contraseñas temporales solo se muestran esta vez. Descárgalas y entrégalas; cada
              persona la cambia al entrar por primera vez.
            </p>
          </div>
          <button type="button" class="btn-primario" @click="descargarCredenciales">
            <PhDownloadSimple :size="18" weight="bold" />
            Descargar usuarios y contraseñas
          </button>
        </div>
        <div class="overflow-x-auto">
          <table class="w-full min-w-[30rem] text-sm">
            <thead>
              <tr class="border-b border-linea text-left text-tinta-900">
                <th scope="col" class="px-4 py-2 font-semibold">Nombre</th>
                <th scope="col" class="px-4 py-2 font-semibold">Usuario</th>
                <th scope="col" class="px-4 py-2 font-semibold">Contraseña temporal</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-linea">
              <tr v-for="c in credenciales" :key="c.usuario">
                <th scope="row" class="px-4 py-2 text-left font-normal text-tinta-800">
                  {{ c.nombre }}
                  <span class="block text-[13px] text-tinta-500 first-letter:uppercase">{{
                    c.rol
                  }}</span>
                </th>
                <td class="px-4 py-2 font-mono text-tinta-900">{{ c.usuario }}</td>
                <td class="px-4 py-2 font-mono text-tinta-900">{{ c.password }}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    </section>

    <!-- Historial -->
    <section class="mt-10" aria-labelledby="titulo-historial">
      <h2 id="titulo-historial" class="mb-3 text-[15px] font-semibold text-tinta-900">
        Cargas anteriores
      </h2>
      <p v-if="!historial.length" class="text-sm text-tinta-500">
        Todavía no se ha importado ningún archivo.
      </p>
      <div v-else class="overflow-x-auto rounded-lg border border-linea bg-white">
        <table class="w-full min-w-[36rem] text-sm">
          <thead>
            <tr class="border-b border-linea text-left text-tinta-900">
              <th scope="col" class="px-4 py-2.5 font-semibold">Archivo</th>
              <th scope="col" class="px-4 py-2.5 font-semibold">Resultado</th>
              <th scope="col" class="px-4 py-2.5 font-semibold">Quién y cuándo</th>
            </tr>
          </thead>
          <tbody class="divide-y divide-linea">
            <tr v-for="h in historial" :key="h.id">
              <th scope="row" class="px-4 py-2.5 text-left font-normal">
                <button
                  type="button"
                  class="text-left font-medium break-all text-marca-700 hover:underline"
                  @click="abrir(h.id)"
                >
                  {{ h.nombre_archivo }}
                </button>
                <span class="block text-[13px] text-tinta-500">{{ TIPOS[h.tipo].titulo }}</span>
              </th>
              <td class="px-4 py-2.5">
                <span class="inline-flex items-center gap-1.5 text-tinta-800">
                  <span
                    class="size-2 shrink-0 rounded-full"
                    :class="h.estado === 'completado' ? 'bg-riesgo-bajo' : 'bg-riesgo-alto'"
                    aria-hidden="true"
                  />
                  <template v-if="h.estado === 'completado'">{{ hecho(h) }}</template>
                  <template v-else>{{ h.filas_error }} filas con errores, sin importar</template>
                </span>
              </td>
              <td class="px-4 py-2.5 text-tinta-600">
                {{ h.usuario?.nombre ?? '—' }}
                <span class="block text-[13px] text-tinta-500">{{ fecha(h.creada_en) }}</span>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>
  </div>
</template>

<style scoped>
@reference '@/assets/main.css';

/* Número de paso: los tres pasos sí son una secuencia */
.paso {
  @apply inline-grid size-6 shrink-0 place-items-center rounded-full bg-marca-800 text-[13px] font-semibold text-white tabular-nums;
}
</style>
