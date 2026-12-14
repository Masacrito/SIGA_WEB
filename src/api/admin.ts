import { descargarArchivo, http } from './http'
import type { Esquemas } from './tipos'

/** Paso 2: usuarios, catálogos, padres/tutores y configuración (contrato openapi.yaml v1.4.0). */

export type Usuario = Required<Esquemas['Usuario']>
export type UsuarioInput = Esquemas['UsuarioInput']
export type Grupo = Required<Esquemas['Grupo']>
export type GrupoInput = Esquemas['GrupoInput']
export type Plantel = Required<Esquemas['Plantel']>
export type Grado = Required<Esquemas['Grado']>
export type Materia = Required<Esquemas['Materia']>
export type PeriodoEscolar = Required<Esquemas['PeriodoEscolar']>
export type PadreTutor = Required<Omit<Esquemas['PadreTutor'], 'alumnos_count'>> & {
  alumnos_count?: number
}
export type PadreTutorInput = Esquemas['PadreTutorInput']
export type PadreDeAlumno = PadreTutor & { parentesco: string | null; es_principal: boolean }
export type Alumno = Required<Esquemas['Alumno']>
export type UmbralRiesgo = Required<Esquemas['UmbralRiesgo']>
export type Configuracion = Required<Esquemas['Configuracion']>

const datos = <T>(p: Promise<{ data: T }>) => p.then((r) => r.data)

// Usuarios (CU-10) y grupos de orientador (CU-18)
export const listarUsuarios = () => datos(http.get<Usuario[]>('/usuarios'))
export const crearUsuario = (u: UsuarioInput) => datos(http.post<Usuario>('/usuarios', u))
export const editarUsuario = (id: number, u: UsuarioInput) =>
  datos(http.put<Usuario>(`/usuarios/${id}`, u))
export const desactivarUsuario = (id: number) => http.delete(`/usuarios/${id}`)
export const gruposDeOrientador = (id: number) =>
  datos(http.get<Grupo[]>(`/orientadores/${id}/grupos`))
export const asignarGrupo = (id: number, grupoId: number) =>
  datos(http.post<Grupo>(`/orientadores/${id}/grupos`, { grupo_id: grupoId }))
export const quitarGrupo = (id: number, grupoId: number) =>
  http.delete(`/orientadores/${id}/grupos/${grupoId}`)

// Catálogos (CU-11)
export const catalogo = {
  planteles: () => datos(http.get<Plantel[]>('/catalogos/planteles')),
  grados: () => datos(http.get<Grado[]>('/catalogos/grados')),
  materias: () => datos(http.get<Materia[]>('/catalogos/materias')),
  periodos: () => datos(http.get<PeriodoEscolar[]>('/catalogos/periodos-escolares')),
  grupos: (periodoId?: number) =>
    datos(http.get<Grupo[]>('/catalogos/grupos', { params: { periodo_id: periodoId } })),
}
export const crearEnCatalogo = <T>(ruta: string, cuerpo: object) =>
  datos(http.post<T>(`/catalogos/${ruta}`, cuerpo))
export const editarEnCatalogo = <T>(ruta: string, id: number, cuerpo: object) =>
  datos(http.put<T>(`/catalogos/${ruta}/${id}`, cuerpo))
export const eliminarDeCatalogo = (ruta: string, id: number) =>
  http.delete(`/catalogos/${ruta}/${id}`)

// Padres/tutores (CU-09)
export const listarTutores = (buscar?: string) =>
  datos(http.get<PadreTutor[]>('/padres-tutores', { params: { buscar: buscar || undefined } }))
export const crearTutor = (t: PadreTutorInput) => datos(http.post<PadreTutor>('/padres-tutores', t))
export const editarTutor = (id: number, t: PadreTutorInput) =>
  datos(http.put<PadreTutor>(`/padres-tutores/${id}`, t))
export const buscarAlumnos = (filtros: { matricula?: string; nombre?: string }) =>
  datos(http.get<Alumno[]>('/alumnos', { params: filtros }))
export const tutoresDeAlumno = (alumnoId: number) =>
  datos(http.get<PadreDeAlumno[]>(`/alumnos/${alumnoId}/padres`))
export const vincularTutor = (
  alumnoId: number,
  v: { padre_tutor_id: number; parentesco?: string; es_principal?: boolean },
) => http.post(`/alumnos/${alumnoId}/padres`, v)
export const desvincularTutor = (alumnoId: number, tutorId: number) =>
  http.delete(`/alumnos/${alumnoId}/padres/${tutorId}`)

// Configuración (CU-19)
export const listarUmbrales = () => datos(http.get<UmbralRiesgo[]>('/umbrales-riesgo'))
export const guardarUmbrales = (umbrales: Partial<UmbralRiesgo>[]) =>
  datos(http.put<UmbralRiesgo[]>('/umbrales-riesgo', { umbrales }))
export const listarConfiguraciones = () => datos(http.get<Configuracion[]>('/configuraciones'))
export const guardarConfiguracion = (clave: string, valor: string) =>
  datos(http.put<Configuracion>('/configuraciones', { clave, valor }))

// Carga manual (v1.6.0): alumnos con su inscripción y horarios (lo que liga docente ↔ grupo)
export type AlumnoInput = Esquemas['AlumnoInput']
export type AlumnoAdmin = Required<Esquemas['Alumno']> & { grupo: Grupo | null }
export type DocenteCatalogo = Required<Esquemas['DocenteCatalogo']>
export type HorarioInput = Esquemas['HorarioInput']
export type HorarioAdmin = Required<Esquemas['Horario']> & {
  grupo: Grupo
  materia: Pick<Materia, 'id' | 'clave' | 'nombre'>
  docente: { id: number; usuario_id: number; nombre: string }
  listas_capturadas: number
}

export const listaDeGrupo = (grupoId: number) =>
  datos(http.get<Alumno[]>('/alumnos', { params: { grupo_id: grupoId } }))
export const crearAlumno = (a: AlumnoInput) => datos(http.post<AlumnoAdmin>('/alumnos', a))
export const editarAlumno = (id: number, a: AlumnoInput) =>
  datos(http.put<AlumnoAdmin>(`/alumnos/${id}`, a))

// Recursadores (v1.10.0): materia que recursa en otro grupo, sin dejar el suyo
export type Recursamiento = Required<Esquemas['Recursamiento']> & {
  grupo: Grupo
  materia: Pick<Materia, 'id' | 'clave' | 'nombre'>
}
export const recursar = (alumnoId: number, r: { grupo_id: number; materia_id: number }) =>
  datos(http.post<Recursamiento>(`/alumnos/${alumnoId}/recursamientos`, r))
export const dejarDeRecursar = (alumnoId: number, id: number) =>
  http.delete(`/alumnos/${alumnoId}/recursamientos/${id}`)

export const listarDocentes = () => datos(http.get<DocenteCatalogo[]>('/catalogos/docentes'))
export const listarHorarios = (filtro: { grupo_id: number } | { docente_id: number }) =>
  datos(http.get<HorarioAdmin[]>('/horarios', { params: filtro }))
export const crearHorario = (h: HorarioInput) => datos(http.post<HorarioAdmin>('/horarios', h))
export const editarHorario = (id: number, h: HorarioInput) =>
  datos(http.put<HorarioAdmin>(`/horarios/${id}`, h))
export const eliminarHorario = (id: number) => http.delete(`/horarios/${id}`)

// Importaciones con plantilla (CU-14, contrato v1.9.0)
export type Importacion = Required<Esquemas['Importacion']>
export type ImportacionDetalle = Importacion & {
  /** hoja: solo en plantillas de varias hojas (docentes: Personal o Clases) */
  errores: { hoja: string | null; fila: number; columna: string | null; mensaje: string }[]
}
/** Cuenta creada por la importación de docentes: su contraseña temporal solo llega al subir el archivo. */
export interface Credencial {
  numero_empleado: string
  nombre: string
  rol: string
  usuario: string
  password: string
}
export type PlantillaParams =
  { tipo: 'alumnos' | 'docentes' } | { tipo: 'calificaciones'; grupo_id: number; parcial: number }

export const listarImportaciones = () => datos(http.get<Importacion[]>('/importaciones'))
export const verImportacion = (id: number) =>
  datos(http.get<ImportacionDetalle>(`/importaciones/${id}`))
export const descargarPlantilla = (p: PlantillaParams) =>
  descargarArchivo('/importaciones/plantilla', p, `plantilla_${p.tipo}.xlsx`)
/** Se procesa en la misma petición: con miles de filas puede tardar unos segundos. */
export const subirImportacion = (archivo: File) =>
  datos(
    http.postForm<ImportacionDetalle & { credenciales: Credencial[] }>(
      '/importaciones',
      { archivo },
      { timeout: 120_000 },
    ),
  )
