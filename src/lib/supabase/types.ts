export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.18"
  }
  public: {
    Tables: {
      actividades_equipo: {
        Row: {
          actividad: string
          area: Database["public"]["Enums"]["area_t"]
          asignado_correo: string
          asignado_nombre: string
          campus: Database["public"]["Enums"]["campus_t"]
          creado_en: string
          creado_por_correo: string
          creado_por_nombre: string
          estado: string
          fecha_limite: string
          hecha_en: string | null
          hecha_por: string | null
          id: number
        }
        ComputedFields: never
        Insert: {
          actividad: string
          area: Database["public"]["Enums"]["area_t"]
          asignado_correo: string
          asignado_nombre: string
          campus: Database["public"]["Enums"]["campus_t"]
          creado_en?: string
          creado_por_correo: string
          creado_por_nombre: string
          estado?: string
          fecha_limite: string
          hecha_en?: string | null
          hecha_por?: string | null
          id?: never
        }
        Update: {
          actividad?: string
          area?: Database["public"]["Enums"]["area_t"]
          asignado_correo?: string
          asignado_nombre?: string
          campus?: Database["public"]["Enums"]["campus_t"]
          creado_en?: string
          creado_por_correo?: string
          creado_por_nombre?: string
          estado?: string
          fecha_limite?: string
          hecha_en?: string | null
          hecha_por?: string | null
          id?: never
        }
        Relationships: []
      }
      administracion_semanal: {
        Row: {
          actualizado: string
          campus: Database["public"]["Enums"]["campus_t"]
          correos: string[] | null
          nombres: string[] | null
          por: string | null
          semana: string
        }
        ComputedFields: never
        Insert: {
          actualizado?: string
          campus: Database["public"]["Enums"]["campus_t"]
          correos?: string[] | null
          nombres?: string[] | null
          por?: string | null
          semana: string
        }
        Update: {
          actualizado?: string
          campus?: Database["public"]["Enums"]["campus_t"]
          correos?: string[] | null
          nombres?: string[] | null
          por?: string | null
          semana?: string
        }
        Relationships: []
      }
      aportes: {
        Row: {
          campus: Database["public"]["Enums"]["campus_t"]
          categoria: Database["public"]["Enums"]["categoria_aporte_t"]
          creado_en: string
          encuentro: string | null
          evento: string | null
          fecha: string
          hora: string | null
          id: string
          metodo: Database["public"]["Enums"]["metodo_pago_t"]
          monto: number
          nombre: string | null
          registrado_por: string | null
          sesion_key: string | null
        }
        ComputedFields: never
        Insert: {
          campus: Database["public"]["Enums"]["campus_t"]
          categoria: Database["public"]["Enums"]["categoria_aporte_t"]
          creado_en?: string
          encuentro?: string | null
          evento?: string | null
          fecha: string
          hora?: string | null
          id?: string
          metodo: Database["public"]["Enums"]["metodo_pago_t"]
          monto: number
          nombre?: string | null
          registrado_por?: string | null
          sesion_key?: string | null
        }
        Update: {
          campus?: Database["public"]["Enums"]["campus_t"]
          categoria?: Database["public"]["Enums"]["categoria_aporte_t"]
          creado_en?: string
          encuentro?: string | null
          evento?: string | null
          fecha?: string
          hora?: string | null
          id?: string
          metodo?: Database["public"]["Enums"]["metodo_pago_t"]
          monto?: number
          nombre?: string | null
          registrado_por?: string | null
          sesion_key?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "aportes_sesion_key_fkey"
            columns: ["sesion_key"]
            isOneToOne: false
            referencedRelation: "sesiones"
            referencedColumns: ["key"]
          },
        ]
      }
      autorizaciones_encuentro: {
        Row: {
          campus: Database["public"]["Enums"]["campus_t"]
          correo: string
          encuentro: string | null
          estado: string
          fecha: string | null
          id: number
          motivo: string | null
          nombre: string | null
          pastor: string | null
          pastor_en: string | null
          pedido: string
          rechazo: string | null
          resuelto_por: string | null
          sesion_key: string | null
          vence: string | null
        }
        ComputedFields: never
        Insert: {
          campus: Database["public"]["Enums"]["campus_t"]
          correo: string
          encuentro?: string | null
          estado?: string
          fecha?: string | null
          id?: never
          motivo?: string | null
          nombre?: string | null
          pastor?: string | null
          pastor_en?: string | null
          pedido?: string
          rechazo?: string | null
          resuelto_por?: string | null
          sesion_key?: string | null
          vence?: string | null
        }
        Update: {
          campus?: Database["public"]["Enums"]["campus_t"]
          correo?: string
          encuentro?: string | null
          estado?: string
          fecha?: string | null
          id?: never
          motivo?: string | null
          nombre?: string | null
          pastor?: string | null
          pastor_en?: string | null
          pedido?: string
          rechazo?: string | null
          resuelto_por?: string | null
          sesion_key?: string | null
          vence?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "autorizaciones_encuentro_sesion_key_fkey"
            columns: ["sesion_key"]
            isOneToOne: false
            referencedRelation: "sesiones"
            referencedColumns: ["key"]
          },
        ]
      }
      autorizaciones_fondos: {
        Row: {
          admin: string | null
          admin_en: string | null
          area: string
          campus: Database["public"]["Enums"]["campus_t"]
          correo: string | null
          estado: string
          id: number
          mes: string
          motivo: string | null
          pastor: string | null
          pastor_en: string | null
          pedido: string
          rechazo: string | null
          solicitante: string | null
          vence: string | null
        }
        ComputedFields: never
        Insert: {
          admin?: string | null
          admin_en?: string | null
          area: string
          campus: Database["public"]["Enums"]["campus_t"]
          correo?: string | null
          estado?: string
          id?: never
          mes: string
          motivo?: string | null
          pastor?: string | null
          pastor_en?: string | null
          pedido?: string
          rechazo?: string | null
          solicitante?: string | null
          vence?: string | null
        }
        Update: {
          admin?: string | null
          admin_en?: string | null
          area?: string
          campus?: Database["public"]["Enums"]["campus_t"]
          correo?: string | null
          estado?: string
          id?: never
          mes?: string
          motivo?: string | null
          pastor?: string | null
          pastor_en?: string | null
          pedido?: string
          rechazo?: string | null
          solicitante?: string | null
          vence?: string | null
        }
        Relationships: []
      }
      avisos_vigilante: {
        Row: {
          key: string
          tipo: string
          ultimo: string | null
          veces: number
        }
        ComputedFields: never
        Insert: {
          key: string
          tipo: string
          ultimo?: string | null
          veces?: number
        }
        Update: {
          key?: string
          tipo?: string
          ultimo?: string | null
          veces?: number
        }
        Relationships: []
      }
      ayuda: {
        Row: {
          correo: string
          estado: string
          fecha: string
          id: number
          mensaje: string
          nombre: string | null
          perfil: string | null
          resuelto_en: string | null
          resuelto_por: string | null
          tipo: string | null
        }
        ComputedFields: never
        Insert: {
          correo: string
          estado?: string
          fecha?: string
          id?: never
          mensaje: string
          nombre?: string | null
          perfil?: string | null
          resuelto_en?: string | null
          resuelto_por?: string | null
          tipo?: string | null
        }
        Update: {
          correo?: string
          estado?: string
          fecha?: string
          id?: never
          mensaje?: string
          nombre?: string | null
          perfil?: string | null
          resuelto_en?: string | null
          resuelto_por?: string | null
          tipo?: string | null
        }
        Relationships: []
      }
      bitacora: {
        Row: {
          accion: string
          actor_correo: string | null
          actor_nombre: string | null
          detalle: Json | null
          en: string
          entidad: string
          entidad_id: string | null
          id: number
        }
        ComputedFields: never
        Insert: {
          accion: string
          actor_correo?: string | null
          actor_nombre?: string | null
          detalle?: Json | null
          en?: string
          entidad: string
          entidad_id?: string | null
          id?: never
        }
        Update: {
          accion?: string
          actor_correo?: string | null
          actor_nombre?: string | null
          detalle?: Json | null
          en?: string
          entidad?: string
          entidad_id?: string | null
          id?: never
        }
        Relationships: []
      }
      checklist_plantillas: {
        Row: {
          actualizado: string
          campus: Database["public"]["Enums"]["campus_t"]
          items: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          actualizado?: string
          campus: Database["public"]["Enums"]["campus_t"]
          items?: NonNullable<Json>
        }
        Update: {
          actualizado?: string
          campus?: Database["public"]["Enums"]["campus_t"]
          items?: NonNullable<Json>
        }
        Relationships: []
      }
      cierres_mes: {
        Row: {
          area: string
          automatico: boolean
          campus: Database["public"]["Enums"]["campus_t"]
          cuando: string
          id: number
          mes: string
          por: string | null
        }
        ComputedFields: never
        Insert: {
          area: string
          automatico?: boolean
          campus: Database["public"]["Enums"]["campus_t"]
          cuando?: string
          id?: never
          mes: string
          por?: string | null
        }
        Update: {
          area?: string
          automatico?: boolean
          campus?: Database["public"]["Enums"]["campus_t"]
          cuando?: string
          id?: never
          mes?: string
          por?: string | null
        }
        Relationships: []
      }
      codigos_recuperacion: {
        Row: {
          codigo_hash: string
          correo: string
          creado_en: string
          expira_en: string
          intentos: number
        }
        ComputedFields: never
        Insert: {
          codigo_hash: string
          correo: string
          creado_en?: string
          expira_en: string
          intentos?: number
        }
        Update: {
          codigo_hash?: string
          correo?: string
          creado_en?: string
          expira_en?: string
          intentos?: number
        }
        Relationships: []
      }
      cumple_propuestas: {
        Row: {
          abrazo: string | null
          creada_en: string
          enviada_en: string | null
          estado: string
          fecha: string
          gracias: string | null
          id: number
          mensaje: string | null
          nombres: string
          recordada_en: string | null
          resuelta_en: string | null
          saludo: string | null
          semilla: string | null
          versiculo: string | null
        }
        ComputedFields: never
        Insert: {
          abrazo?: string | null
          creada_en?: string
          enviada_en?: string | null
          estado?: string
          fecha: string
          gracias?: string | null
          id?: never
          mensaje?: string | null
          nombres: string
          recordada_en?: string | null
          resuelta_en?: string | null
          saludo?: string | null
          semilla?: string | null
          versiculo?: string | null
        }
        Update: {
          abrazo?: string | null
          creada_en?: string
          enviada_en?: string | null
          estado?: string
          fecha?: string
          gracias?: string | null
          id?: never
          mensaje?: string | null
          nombres?: string
          recordada_en?: string | null
          resuelta_en?: string | null
          saludo?: string | null
          semilla?: string | null
          versiculo?: string | null
        }
        Relationships: []
      }
      disponibilidad: {
        Row: {
          actualizado_en: string
          area: Database["public"]["Enums"]["area_t"]
          campus: Database["public"]["Enums"]["campus_t"]
          creado_en: string
          encuentros: string[]
          id: number
          integrante_id: number
          nombre: string
          semana: string
        }
        ComputedFields: never
        Insert: {
          actualizado_en?: string
          area: Database["public"]["Enums"]["area_t"]
          campus: Database["public"]["Enums"]["campus_t"]
          creado_en?: string
          encuentros?: string[]
          id?: never
          integrante_id: number
          nombre: string
          semana: string
        }
        Update: {
          actualizado_en?: string
          area?: Database["public"]["Enums"]["area_t"]
          campus?: Database["public"]["Enums"]["campus_t"]
          creado_en?: string
          encuentros?: string[]
          id?: never
          integrante_id?: number
          nombre?: string
          semana?: string
        }
        Relationships: [
          {
            foreignKeyName: "disponibilidad_integrante_id_fkey"
            columns: ["integrante_id"]
            isOneToOne: false
            referencedRelation: "integrantes"
            referencedColumns: ["id"]
          },
        ]
      }
      fechas_encuentro: {
        Row: {
          activo: boolean
          actualizado: string
          campus: Database["public"]["Enums"]["campus_t"]
          fecha: string
          por: string | null
        }
        ComputedFields: never
        Insert: {
          activo?: boolean
          actualizado?: string
          campus: Database["public"]["Enums"]["campus_t"]
          fecha: string
          por?: string | null
        }
        Update: {
          activo?: boolean
          actualizado?: string
          campus?: Database["public"]["Enums"]["campus_t"]
          fecha?: string
          por?: string | null
        }
        Relationships: []
      }
      ficha_cabecera: {
        Row: {
          actualizado: string
          aplc_vol1_nombre: string | null
          aplc_vol2_nombre: string | null
          aplc_vol3_nombre: string | null
          aplc_vol4_nombre: string | null
          case_siembra: string | null
          case_siembra_vol1: string | null
          case_siembra_vol2: string | null
          cerrada: boolean
          cerrada_en: string | null
          cerrada_por: string | null
          encargados_tecnicos: string | null
          fecha: string
          id: number
          lider_voluntariado: string | null
          por: string | null
          predicador: string | null
          productor_general: string | null
          productor_responsable: string | null
          punto_siembra: string | null
          punto_siembra_vol1: string | null
          punto_siembra_vol2: string | null
          servicio: string
          siembra: string | null
          stand_aplc: string | null
          stand_merch: string | null
        }
        ComputedFields: never
        Insert: {
          actualizado?: string
          aplc_vol1_nombre?: string | null
          aplc_vol2_nombre?: string | null
          aplc_vol3_nombre?: string | null
          aplc_vol4_nombre?: string | null
          case_siembra?: string | null
          case_siembra_vol1?: string | null
          case_siembra_vol2?: string | null
          cerrada?: boolean
          cerrada_en?: string | null
          cerrada_por?: string | null
          encargados_tecnicos?: string | null
          fecha: string
          id?: never
          lider_voluntariado?: string | null
          por?: string | null
          predicador?: string | null
          productor_general?: string | null
          productor_responsable?: string | null
          punto_siembra?: string | null
          punto_siembra_vol1?: string | null
          punto_siembra_vol2?: string | null
          servicio: string
          siembra?: string | null
          stand_aplc?: string | null
          stand_merch?: string | null
        }
        Update: {
          actualizado?: string
          aplc_vol1_nombre?: string | null
          aplc_vol2_nombre?: string | null
          aplc_vol3_nombre?: string | null
          aplc_vol4_nombre?: string | null
          case_siembra?: string | null
          case_siembra_vol1?: string | null
          case_siembra_vol2?: string | null
          cerrada?: boolean
          cerrada_en?: string | null
          cerrada_por?: string | null
          encargados_tecnicos?: string | null
          fecha?: string
          id?: never
          lider_voluntariado?: string | null
          por?: string | null
          predicador?: string | null
          productor_general?: string | null
          productor_responsable?: string | null
          punto_siembra?: string | null
          punto_siembra_vol1?: string | null
          punto_siembra_vol2?: string | null
          servicio?: string
          siembra?: string | null
          stand_aplc?: string | null
          stand_merch?: string | null
        }
        Relationships: []
      }
      ficha_respaldo_campus: {
        Row: {
          actualizado: string | null
          administradores: string[]
          campus: Database["public"]["Enums"]["campus_t"]
          pastores: string[]
          por: string | null
        }
        ComputedFields: never
        Insert: {
          actualizado?: string | null
          administradores?: string[]
          campus: Database["public"]["Enums"]["campus_t"]
          pastores?: string[]
          por?: string | null
        }
        Update: {
          actualizado?: string | null
          administradores?: string[]
          campus?: Database["public"]["Enums"]["campus_t"]
          pastores?: string[]
          por?: string | null
        }
        Relationships: []
      }
      fichas_bloqueo_area: {
        Row: {
          actualizado: string
          area: Database["public"]["Enums"]["area_t"]
          bloqueada: boolean
          campus: string
          por: string | null
        }
        ComputedFields: never
        Insert: {
          actualizado?: string
          area: Database["public"]["Enums"]["area_t"]
          bloqueada?: boolean
          campus: string
          por?: string | null
        }
        Update: {
          actualizado?: string
          area?: Database["public"]["Enums"]["area_t"]
          bloqueada?: boolean
          campus?: string
          por?: string | null
        }
        Relationships: []
      }
      fichas_servicio: {
        Row: {
          actualizado: string
          area: string
          encargado: string | null
          fecha: string
          id: number
          nombre: string | null
          puesto: string
          servicio: string
          tipo: string
        }
        ComputedFields: never
        Insert: {
          actualizado?: string
          area: string
          encargado?: string | null
          fecha: string
          id?: never
          nombre?: string | null
          puesto: string
          servicio: string
          tipo?: string
        }
        Update: {
          actualizado?: string
          area?: string
          encargado?: string | null
          fecha?: string
          id?: never
          nombre?: string | null
          puesto?: string
          servicio?: string
          tipo?: string
        }
        Relationships: []
      }
      fondos_equipo: {
        Row: {
          anulado_en: string | null
          anulado_por: string | null
          area: Database["public"]["Enums"]["area_t"]
          boleta: string | null
          campus: Database["public"]["Enums"]["campus_t"]
          categoria: string | null
          comercio: string | null
          creado_en: string
          descripcion: string | null
          estado: string
          fecha: string
          foto_url: string | null
          id: number
          metodo: string | null
          monto: number
          motivo: string | null
          nombre: string | null
          por: string | null
          tardio: boolean
          tipo: string
        }
        ComputedFields: never
        Insert: {
          anulado_en?: string | null
          anulado_por?: string | null
          area: Database["public"]["Enums"]["area_t"]
          boleta?: string | null
          campus: Database["public"]["Enums"]["campus_t"]
          categoria?: string | null
          comercio?: string | null
          creado_en?: string
          descripcion?: string | null
          estado?: string
          fecha: string
          foto_url?: string | null
          id?: never
          metodo?: string | null
          monto: number
          motivo?: string | null
          nombre?: string | null
          por?: string | null
          tardio?: boolean
          tipo: string
        }
        Update: {
          anulado_en?: string | null
          anulado_por?: string | null
          area?: Database["public"]["Enums"]["area_t"]
          boleta?: string | null
          campus?: Database["public"]["Enums"]["campus_t"]
          categoria?: string | null
          comercio?: string | null
          creado_en?: string
          descripcion?: string | null
          estado?: string
          fecha?: string
          foto_url?: string | null
          id?: never
          metodo?: string | null
          monto?: number
          motivo?: string | null
          nombre?: string | null
          por?: string | null
          tardio?: boolean
          tipo?: string
        }
        Relationships: []
      }
      gastos_campus: {
        Row: {
          anulado_en: string | null
          anulado_por: string | null
          boleta: string | null
          campus: Database["public"]["Enums"]["campus_t"]
          comercio: string | null
          creado_en: string
          descripcion: string | null
          estado: string
          fecha: string
          foto_url: string | null
          id: number
          item: string
          monto: number
          motivo: string | null
          por: string | null
          tardio: boolean
        }
        ComputedFields: never
        Insert: {
          anulado_en?: string | null
          anulado_por?: string | null
          boleta?: string | null
          campus: Database["public"]["Enums"]["campus_t"]
          comercio?: string | null
          creado_en?: string
          descripcion?: string | null
          estado?: string
          fecha: string
          foto_url?: string | null
          id?: never
          item: string
          monto: number
          motivo?: string | null
          por?: string | null
          tardio?: boolean
        }
        Update: {
          anulado_en?: string | null
          anulado_por?: string | null
          boleta?: string | null
          campus?: Database["public"]["Enums"]["campus_t"]
          comercio?: string | null
          creado_en?: string
          descripcion?: string | null
          estado?: string
          fecha?: string
          foto_url?: string | null
          id?: never
          item?: string
          monto?: number
          motivo?: string | null
          por?: string | null
          tardio?: boolean
        }
        Relationships: []
      }
      impersonaciones_activas: {
        Row: {
          admin_correo: string
          admin_id: string
          iniciada_en: string
          target_correo: string
          target_id: string
          target_nombre: string
        }
        ComputedFields: never
        Insert: {
          admin_correo: string
          admin_id: string
          iniciada_en?: string
          target_correo: string
          target_id: string
          target_nombre: string
        }
        Update: {
          admin_correo?: string
          admin_id?: string
          iniciada_en?: string
          target_correo?: string
          target_id?: string
          target_nombre?: string
        }
        Relationships: [
          {
            foreignKeyName: "impersonaciones_activas_admin_id_fkey"
            columns: ["admin_id"]
            isOneToOne: true
            referencedRelation: "perfiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "impersonaciones_activas_target_id_fkey"
            columns: ["target_id"]
            isOneToOne: false
            referencedRelation: "perfiles"
            referencedColumns: ["id"]
          },
        ]
      }
      integrante_equipos_extra: {
        Row: {
          area: Database["public"]["Enums"]["area_t"]
          campus: Database["public"]["Enums"]["campus_t"]
          creado_en: string
          id: number
          integrante_id: number
        }
        ComputedFields: never
        Insert: {
          area: Database["public"]["Enums"]["area_t"]
          campus: Database["public"]["Enums"]["campus_t"]
          creado_en?: string
          id?: never
          integrante_id: number
        }
        Update: {
          area?: Database["public"]["Enums"]["area_t"]
          campus?: Database["public"]["Enums"]["campus_t"]
          creado_en?: string
          id?: never
          integrante_id?: number
        }
        Relationships: [
          {
            foreignKeyName: "integrante_equipos_extra_integrante_id_fkey"
            columns: ["integrante_id"]
            isOneToOne: false
            referencedRelation: "integrantes"
            referencedColumns: ["id"]
          },
        ]
      }
      integrante_seguimiento: {
        Row: {
          area: Database["public"]["Enums"]["area_t"]
          campus: Database["public"]["Enums"]["campus_t"]
          creado_en: string
          estado: string | null
          fecha: string
          id: number
          integrante_id: number | null
          marcado_por: string | null
          nombre: string | null
          observacion: string | null
          respuesta: string | null
        }
        ComputedFields: never
        Insert: {
          area: Database["public"]["Enums"]["area_t"]
          campus: Database["public"]["Enums"]["campus_t"]
          creado_en?: string
          estado?: string | null
          fecha: string
          id?: never
          integrante_id?: number | null
          marcado_por?: string | null
          nombre?: string | null
          observacion?: string | null
          respuesta?: string | null
        }
        Update: {
          area?: Database["public"]["Enums"]["area_t"]
          campus?: Database["public"]["Enums"]["campus_t"]
          creado_en?: string
          estado?: string | null
          fecha?: string
          id?: never
          integrante_id?: number | null
          marcado_por?: string | null
          nombre?: string | null
          observacion?: string | null
          respuesta?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "integrante_seguimiento_integrante_id_fkey"
            columns: ["integrante_id"]
            isOneToOne: false
            referencedRelation: "integrantes"
            referencedColumns: ["id"]
          },
        ]
      }
      integrantes: {
        Row: {
          anos_iglesia: number | null
          anos_servicio: number | null
          area: Database["public"]["Enums"]["area_t"]
          campus: Database["public"]["Enums"]["campus_t"]
          correo: string | null
          creado_en: string
          creado_por: string | null
          estado: string
          foto_url: string | null
          id: number
          nacimiento: string | null
          nombre: string
          profesion: string | null
          rol_servicio: string | null
          talla_polera: Database["public"]["Enums"]["merch_talla_t"] | null
          talla_poleron: Database["public"]["Enums"]["merch_talla_t"] | null
          telefono: string | null
        }
        ComputedFields: never
        Insert: {
          anos_iglesia?: number | null
          anos_servicio?: number | null
          area: Database["public"]["Enums"]["area_t"]
          campus: Database["public"]["Enums"]["campus_t"]
          correo?: string | null
          creado_en?: string
          creado_por?: string | null
          estado?: string
          foto_url?: string | null
          id?: never
          nacimiento?: string | null
          nombre: string
          profesion?: string | null
          rol_servicio?: string | null
          talla_polera?: Database["public"]["Enums"]["merch_talla_t"] | null
          talla_poleron?: Database["public"]["Enums"]["merch_talla_t"] | null
          telefono?: string | null
        }
        Update: {
          anos_iglesia?: number | null
          anos_servicio?: number | null
          area?: Database["public"]["Enums"]["area_t"]
          campus?: Database["public"]["Enums"]["campus_t"]
          correo?: string | null
          creado_en?: string
          creado_por?: string | null
          estado?: string
          foto_url?: string | null
          id?: never
          nacimiento?: string | null
          nombre?: string
          profesion?: string | null
          rol_servicio?: string | null
          talla_polera?: Database["public"]["Enums"]["merch_talla_t"] | null
          talla_poleron?: Database["public"]["Enums"]["merch_talla_t"] | null
          telefono?: string | null
        }
        Relationships: []
      }
      merch_articulos: {
        Row: {
          actualizado_en: string
          campus: Database["public"]["Enums"]["campus_t"]
          color: string
          creado_en: string
          id: number
          modelo: string
          stock: number
          talla: Database["public"]["Enums"]["merch_talla_t"]
          tipo: string
        }
        ComputedFields: never
        Insert: {
          actualizado_en?: string
          campus: Database["public"]["Enums"]["campus_t"]
          color?: string
          creado_en?: string
          id?: never
          modelo?: string
          stock?: number
          talla: Database["public"]["Enums"]["merch_talla_t"]
          tipo: string
        }
        Update: {
          actualizado_en?: string
          campus?: Database["public"]["Enums"]["campus_t"]
          color?: string
          creado_en?: string
          id?: never
          modelo?: string
          stock?: number
          talla?: Database["public"]["Enums"]["merch_talla_t"]
          tipo?: string
        }
        Relationships: []
      }
      merch_config: {
        Row: {
          actualizado_en: string
          campus: Database["public"]["Enums"]["campus_t"]
          datos_transferencia: string | null
        }
        ComputedFields: never
        Insert: {
          actualizado_en?: string
          campus: Database["public"]["Enums"]["campus_t"]
          datos_transferencia?: string | null
        }
        Update: {
          actualizado_en?: string
          campus?: Database["public"]["Enums"]["campus_t"]
          datos_transferencia?: string | null
        }
        Relationships: []
      }
      merch_movimientos: {
        Row: {
          articulo_id: number
          campus: Database["public"]["Enums"]["campus_t"]
          cantidad: number
          creado_en: string
          fecha: string
          id: number
          nota: string | null
          por: string | null
          tipo_mov: string
        }
        ComputedFields: never
        Insert: {
          articulo_id: number
          campus: Database["public"]["Enums"]["campus_t"]
          cantidad: number
          creado_en?: string
          fecha?: string
          id?: never
          nota?: string | null
          por?: string | null
          tipo_mov: string
        }
        Update: {
          articulo_id?: number
          campus?: Database["public"]["Enums"]["campus_t"]
          cantidad?: number
          creado_en?: string
          fecha?: string
          id?: never
          nota?: string | null
          por?: string | null
          tipo_mov?: string
        }
        Relationships: [
          {
            foreignKeyName: "merch_movimientos_articulo_id_fkey"
            columns: ["articulo_id"]
            isOneToOne: false
            referencedRelation: "merch_articulos"
            referencedColumns: ["id"]
          },
        ]
      }
      merch_producto_movimientos: {
        Row: {
          anulado: boolean
          anulado_en: string | null
          anulado_por: string | null
          campus: Database["public"]["Enums"]["campus_t"]
          cantidad: number
          creado_en: string
          fecha: string
          id: number
          metodo_pago: string | null
          monto: number | null
          nota: string | null
          por: string | null
          precio_unitario: number | null
          producto_id: number
          tipo_mov: string
          variante_id: number | null
        }
        ComputedFields: never
        Insert: {
          anulado?: boolean
          anulado_en?: string | null
          anulado_por?: string | null
          campus: Database["public"]["Enums"]["campus_t"]
          cantidad: number
          creado_en?: string
          fecha?: string
          id?: never
          metodo_pago?: string | null
          monto?: number | null
          nota?: string | null
          por?: string | null
          precio_unitario?: number | null
          producto_id: number
          tipo_mov: string
          variante_id?: number | null
        }
        Update: {
          anulado?: boolean
          anulado_en?: string | null
          anulado_por?: string | null
          campus?: Database["public"]["Enums"]["campus_t"]
          cantidad?: number
          creado_en?: string
          fecha?: string
          id?: never
          metodo_pago?: string | null
          monto?: number | null
          nota?: string | null
          por?: string | null
          precio_unitario?: number | null
          producto_id?: number
          tipo_mov?: string
          variante_id?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "merch_producto_movimientos_producto_id_fkey"
            columns: ["producto_id"]
            isOneToOne: false
            referencedRelation: "merch_productos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "merch_producto_movimientos_variante_id_fkey"
            columns: ["variante_id"]
            isOneToOne: false
            referencedRelation: "merch_producto_variantes"
            referencedColumns: ["id"]
          },
        ]
      }
      merch_producto_solicitudes: {
        Row: {
          campus: Database["public"]["Enums"]["campus_t"]
          cantidad: number
          comprobante_url: string | null
          correo_solicitante: string | null
          creado_en: string
          estado: string
          id: number
          metodo_pago: string | null
          nota: string | null
          pedido_id: string | null
          producto_id: number
          resuelto_en: string | null
          resuelto_por: string | null
          solicitante: string
          telefono_solicitante: string | null
          variante_id: number | null
          vence_en: string | null
        }
        ComputedFields: never
        Insert: {
          campus: Database["public"]["Enums"]["campus_t"]
          cantidad?: number
          comprobante_url?: string | null
          correo_solicitante?: string | null
          creado_en?: string
          estado?: string
          id?: never
          metodo_pago?: string | null
          nota?: string | null
          pedido_id?: string | null
          producto_id: number
          resuelto_en?: string | null
          resuelto_por?: string | null
          solicitante: string
          telefono_solicitante?: string | null
          variante_id?: number | null
          vence_en?: string | null
        }
        Update: {
          campus?: Database["public"]["Enums"]["campus_t"]
          cantidad?: number
          comprobante_url?: string | null
          correo_solicitante?: string | null
          creado_en?: string
          estado?: string
          id?: never
          metodo_pago?: string | null
          nota?: string | null
          pedido_id?: string | null
          producto_id?: number
          resuelto_en?: string | null
          resuelto_por?: string | null
          solicitante?: string
          telefono_solicitante?: string | null
          variante_id?: number | null
          vence_en?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "merch_producto_solicitudes_producto_id_fkey"
            columns: ["producto_id"]
            isOneToOne: false
            referencedRelation: "merch_productos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "merch_producto_solicitudes_variante_id_fkey"
            columns: ["variante_id"]
            isOneToOne: false
            referencedRelation: "merch_producto_variantes"
            referencedColumns: ["id"]
          },
        ]
      }
      merch_producto_variantes: {
        Row: {
          actualizado_en: string
          color: string
          creado_en: string
          id: number
          producto_id: number
          stock: number
          talla: Database["public"]["Enums"]["merch_talla_t"]
          tipo: Database["public"]["Enums"]["merch_tipo_prenda_t"]
        }
        ComputedFields: never
        Insert: {
          actualizado_en?: string
          color?: string
          creado_en?: string
          id?: never
          producto_id: number
          stock?: number
          talla: Database["public"]["Enums"]["merch_talla_t"]
          tipo?: Database["public"]["Enums"]["merch_tipo_prenda_t"]
        }
        Update: {
          actualizado_en?: string
          color?: string
          creado_en?: string
          id?: never
          producto_id?: number
          stock?: number
          talla?: Database["public"]["Enums"]["merch_talla_t"]
          tipo?: Database["public"]["Enums"]["merch_tipo_prenda_t"]
        }
        Relationships: [
          {
            foreignKeyName: "merch_producto_variantes_producto_id_fkey"
            columns: ["producto_id"]
            isOneToOne: false
            referencedRelation: "merch_productos"
            referencedColumns: ["id"]
          },
        ]
      }
      merch_productos: {
        Row: {
          activo: boolean
          actualizado_en: string
          campus: Database["public"]["Enums"]["campus_t"]
          categoria: Database["public"]["Enums"]["merch_categoria_t"]
          creado_en: string
          descripcion: string | null
          foto_url: string | null
          fotos: NonNullable<Json>
          id: number
          nombre: string
          precio: number
          stock: number
        }
        ComputedFields: never
        Insert: {
          activo?: boolean
          actualizado_en?: string
          campus: Database["public"]["Enums"]["campus_t"]
          categoria?: Database["public"]["Enums"]["merch_categoria_t"]
          creado_en?: string
          descripcion?: string | null
          foto_url?: string | null
          fotos?: NonNullable<Json>
          id?: never
          nombre: string
          precio: number
          stock?: number
        }
        Update: {
          activo?: boolean
          actualizado_en?: string
          campus?: Database["public"]["Enums"]["campus_t"]
          categoria?: Database["public"]["Enums"]["merch_categoria_t"]
          creado_en?: string
          descripcion?: string | null
          foto_url?: string | null
          fotos?: NonNullable<Json>
          id?: never
          nombre?: string
          precio?: number
          stock?: number
        }
        Relationships: []
      }
      merch_solicitudes: {
        Row: {
          area: Database["public"]["Enums"]["area_t"]
          campus: Database["public"]["Enums"]["campus_t"]
          cantidad: number
          comprobante_url: string | null
          correo_solicitante: string | null
          creado_en: string
          estado: string
          id: number
          integrante_id: number | null
          metodo_pago: string
          nota: string | null
          resuelto_en: string | null
          resuelto_por: string | null
          solicitante: string
          talla: Database["public"]["Enums"]["merch_talla_t"]
          tipo: string
        }
        ComputedFields: never
        Insert: {
          area: Database["public"]["Enums"]["area_t"]
          campus: Database["public"]["Enums"]["campus_t"]
          cantidad: number
          comprobante_url?: string | null
          correo_solicitante?: string | null
          creado_en?: string
          estado?: string
          id?: never
          integrante_id?: number | null
          metodo_pago: string
          nota?: string | null
          resuelto_en?: string | null
          resuelto_por?: string | null
          solicitante: string
          talla: Database["public"]["Enums"]["merch_talla_t"]
          tipo: string
        }
        Update: {
          area?: Database["public"]["Enums"]["area_t"]
          campus?: Database["public"]["Enums"]["campus_t"]
          cantidad?: number
          comprobante_url?: string | null
          correo_solicitante?: string | null
          creado_en?: string
          estado?: string
          id?: never
          integrante_id?: number | null
          metodo_pago?: string
          nota?: string | null
          resuelto_en?: string | null
          resuelto_por?: string | null
          solicitante?: string
          talla?: Database["public"]["Enums"]["merch_talla_t"]
          tipo?: string
        }
        Relationships: [
          {
            foreignKeyName: "merch_solicitudes_integrante_id_fkey"
            columns: ["integrante_id"]
            isOneToOne: false
            referencedRelation: "integrantes"
            referencedColumns: ["id"]
          },
        ]
      }
      nombres_modulo: {
        Row: {
          actualizado: string
          clave: string
          nombre: string
          por: string | null
        }
        ComputedFields: never
        Insert: {
          actualizado?: string
          clave: string
          nombre: string
          por?: string | null
        }
        Update: {
          actualizado?: string
          clave?: string
          nombre?: string
          por?: string | null
        }
        Relationships: []
      }
      notas: {
        Row: {
          actualizado: string
          area: Database["public"]["Enums"]["area_t"]
          campus: Database["public"]["Enums"]["campus_t"]
          fecha: string
          finalizado: boolean
          hora: string | null
          key: string
          nota: string | null
          por: string | null
        }
        ComputedFields: never
        Insert: {
          actualizado?: string
          area: Database["public"]["Enums"]["area_t"]
          campus: Database["public"]["Enums"]["campus_t"]
          fecha: string
          finalizado?: boolean
          hora?: string | null
          key: string
          nota?: string | null
          por?: string | null
        }
        Update: {
          actualizado?: string
          area?: Database["public"]["Enums"]["area_t"]
          campus?: Database["public"]["Enums"]["campus_t"]
          fecha?: string
          finalizado?: boolean
          hora?: string | null
          key?: string
          nota?: string | null
          por?: string | null
        }
        Relationships: []
      }
      perfiles: {
        Row: {
          actualizado_en: string
          areas: Database["public"]["Enums"]["area_t"][]
          areas_nuevas: Database["public"]["Enums"]["area_t"][] | null
          bloqueado: boolean
          campus: Database["public"]["Enums"]["campus_t"] | null
          correo: string
          creado_en: string
          facebook: string | null
          foto_url: string | null
          genero: string | null
          id: string
          instagram: string | null
          modulos_off: string[]
          modulos_on: string[]
          nacimiento: string | null
          nombre: string
          puede_cargar_gastos: boolean
          puede_publicar_fichas: boolean
          rol_cambia_desde: string | null
          roles: Database["public"]["Enums"]["rol_t"][]
          roles_nuevos: Database["public"]["Enums"]["rol_t"][] | null
          sirve: Database["public"]["Enums"]["area_t"][]
          telefono: string | null
        }
        ComputedFields: never
        Insert: {
          actualizado_en?: string
          areas?: Database["public"]["Enums"]["area_t"][]
          areas_nuevas?: Database["public"]["Enums"]["area_t"][] | null
          bloqueado?: boolean
          campus?: Database["public"]["Enums"]["campus_t"] | null
          correo: string
          creado_en?: string
          facebook?: string | null
          foto_url?: string | null
          genero?: string | null
          id: string
          instagram?: string | null
          modulos_off?: string[]
          modulos_on?: string[]
          nacimiento?: string | null
          nombre: string
          puede_cargar_gastos?: boolean
          puede_publicar_fichas?: boolean
          rol_cambia_desde?: string | null
          roles?: Database["public"]["Enums"]["rol_t"][]
          roles_nuevos?: Database["public"]["Enums"]["rol_t"][] | null
          sirve?: Database["public"]["Enums"]["area_t"][]
          telefono?: string | null
        }
        Update: {
          actualizado_en?: string
          areas?: Database["public"]["Enums"]["area_t"][]
          areas_nuevas?: Database["public"]["Enums"]["area_t"][] | null
          bloqueado?: boolean
          campus?: Database["public"]["Enums"]["campus_t"] | null
          correo?: string
          creado_en?: string
          facebook?: string | null
          foto_url?: string | null
          genero?: string | null
          id?: string
          instagram?: string | null
          modulos_off?: string[]
          modulos_on?: string[]
          nacimiento?: string | null
          nombre?: string
          puede_cargar_gastos?: boolean
          puede_publicar_fichas?: boolean
          rol_cambia_desde?: string | null
          roles?: Database["public"]["Enums"]["rol_t"][]
          roles_nuevos?: Database["public"]["Enums"]["rol_t"][] | null
          sirve?: Database["public"]["Enums"]["area_t"][]
          telefono?: string | null
        }
        Relationships: []
      }
      presencia: {
        Row: {
          actualizado_en: string
          campus: Database["public"]["Enums"]["campus_t"] | null
          id: string
          nombre: string
        }
        ComputedFields: never
        Insert: {
          actualizado_en?: string
          campus?: Database["public"]["Enums"]["campus_t"] | null
          id: string
          nombre: string
        }
        Update: {
          actualizado_en?: string
          campus?: Database["public"]["Enums"]["campus_t"] | null
          id?: string
          nombre?: string
        }
        Relationships: []
      }
      reuniones: {
        Row: {
          correo: string
          creado_en: string
          duracion: number | null
          estado: string
          evento: string | null
          fecha: string
          hora: string | null
          id: number
          invitados: Json | null
          lugar: string | null
          notas: string | null
          organizador: string | null
          tipo: string
          titulo: string | null
        }
        ComputedFields: never
        Insert: {
          correo: string
          creado_en?: string
          duracion?: number | null
          estado?: string
          evento?: string | null
          fecha: string
          hora?: string | null
          id?: never
          invitados?: Json | null
          lugar?: string | null
          notas?: string | null
          organizador?: string | null
          tipo: string
          titulo?: string | null
        }
        Update: {
          correo?: string
          creado_en?: string
          duracion?: number | null
          estado?: string
          evento?: string | null
          fecha?: string
          hora?: string | null
          id?: never
          invitados?: Json | null
          lugar?: string | null
          notas?: string | null
          organizador?: string | null
          tipo?: string
          titulo?: string | null
        }
        Relationships: []
      }
      sesion_asistencia: {
        Row: {
          area: string
          cantidad: number
          sesion_key: string
        }
        ComputedFields: never
        Insert: {
          area: string
          cantidad?: number
          sesion_key: string
        }
        Update: {
          area?: string
          cantidad?: number
          sesion_key?: string
        }
        Relationships: [
          {
            foreignKeyName: "sesion_asistencia_sesion_key_fkey"
            columns: ["sesion_key"]
            isOneToOne: false
            referencedRelation: "sesiones"
            referencedColumns: ["key"]
          },
        ]
      }
      sesion_voluntarios: {
        Row: {
          area: string
          cantidad: number
          sesion_key: string
        }
        ComputedFields: never
        Insert: {
          area: string
          cantidad?: number
          sesion_key: string
        }
        Update: {
          area?: string
          cantidad?: number
          sesion_key?: string
        }
        Relationships: [
          {
            foreignKeyName: "sesion_voluntarios_sesion_key_fkey"
            columns: ["sesion_key"]
            isOneToOne: false
            referencedRelation: "sesiones"
            referencedColumns: ["key"]
          },
        ]
      }
      sesiones: {
        Row: {
          aceptaron: number | null
          actualizado: string
          adm: string | null
          aportes_finalizado: boolean
          campus: Database["public"]["Enums"]["campus_t"]
          checklist_finalizado: boolean
          checklist_items: NonNullable<Json>
          checklist_observacion: string | null
          editado_por: string | null
          encuentro: string
          evento: string | null
          fecha: string
          finalizado: boolean
          fotos: string[] | null
          key: string
          lideres: string | null
          mensaje: string | null
          modalidad: Database["public"]["Enums"]["modalidad_t"] | null
          on_acepto: number | null
          on_espect: number | null
          predicador: string | null
          responsable: string | null
        }
        ComputedFields: never
        Insert: {
          aceptaron?: number | null
          actualizado?: string
          adm?: string | null
          aportes_finalizado?: boolean
          campus: Database["public"]["Enums"]["campus_t"]
          checklist_finalizado?: boolean
          checklist_items?: NonNullable<Json>
          checklist_observacion?: string | null
          editado_por?: string | null
          encuentro: string
          evento?: string | null
          fecha: string
          finalizado?: boolean
          fotos?: string[] | null
          key: string
          lideres?: string | null
          mensaje?: string | null
          modalidad?: Database["public"]["Enums"]["modalidad_t"] | null
          on_acepto?: number | null
          on_espect?: number | null
          predicador?: string | null
          responsable?: string | null
        }
        Update: {
          aceptaron?: number | null
          actualizado?: string
          adm?: string | null
          aportes_finalizado?: boolean
          campus?: Database["public"]["Enums"]["campus_t"]
          checklist_finalizado?: boolean
          checklist_items?: NonNullable<Json>
          checklist_observacion?: string | null
          editado_por?: string | null
          encuentro?: string
          evento?: string | null
          fecha?: string
          finalizado?: boolean
          fotos?: string[] | null
          key?: string
          lideres?: string | null
          mensaje?: string | null
          modalidad?: Database["public"]["Enums"]["modalidad_t"] | null
          on_acepto?: number | null
          on_espect?: number | null
          predicador?: string | null
          responsable?: string | null
        }
        Relationships: []
      }
      solicitudes_acceso: {
        Row: {
          correo: string
          estado: string
          fecha: string
          huella: string | null
          nombre: string | null
          nota: string | null
          resuelto_en: string | null
          resuelto_por: string | null
        }
        ComputedFields: never
        Insert: {
          correo: string
          estado?: string
          fecha?: string
          huella?: string | null
          nombre?: string | null
          nota?: string | null
          resuelto_en?: string | null
          resuelto_por?: string | null
        }
        Update: {
          correo?: string
          estado?: string
          fecha?: string
          huella?: string | null
          nombre?: string | null
          nota?: string | null
          resuelto_en?: string | null
          resuelto_por?: string | null
        }
        Relationships: []
      }
      solicitudes_baja: {
        Row: {
          area: Database["public"]["Enums"]["area_t"]
          campus: Database["public"]["Enums"]["campus_t"]
          estado: string
          fecha: string
          id: number
          integrante_id: number | null
          motivo: string | null
          nombre: string | null
          resuelto_en: string | null
          resuelto_por: string | null
          solicitante: string | null
        }
        ComputedFields: never
        Insert: {
          area: Database["public"]["Enums"]["area_t"]
          campus: Database["public"]["Enums"]["campus_t"]
          estado?: string
          fecha?: string
          id?: never
          integrante_id?: number | null
          motivo?: string | null
          nombre?: string | null
          resuelto_en?: string | null
          resuelto_por?: string | null
          solicitante?: string | null
        }
        Update: {
          area?: Database["public"]["Enums"]["area_t"]
          campus?: Database["public"]["Enums"]["campus_t"]
          estado?: string
          fecha?: string
          id?: never
          integrante_id?: number | null
          motivo?: string | null
          nombre?: string | null
          resuelto_en?: string | null
          resuelto_por?: string | null
          solicitante?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "solicitudes_baja_integrante_id_fkey"
            columns: ["integrante_id"]
            isOneToOne: false
            referencedRelation: "integrantes"
            referencedColumns: ["id"]
          },
        ]
      }
      visitas: {
        Row: {
          actualizado_en: string | null
          actualizado_por: string | null
          asignado_correo: string | null
          asignado_nombre: string | null
          campus: Database["public"]["Enums"]["campus_t"]
          creado_en: string
          creado_por: string | null
          creado_por_correo: string | null
          estado: Database["public"]["Enums"]["estado_visita_t"]
          id: number
          nombre: string
          nota: string | null
          proximo: string | null
          telefono: string | null
        }
        ComputedFields: never
        Insert: {
          actualizado_en?: string | null
          actualizado_por?: string | null
          asignado_correo?: string | null
          asignado_nombre?: string | null
          campus: Database["public"]["Enums"]["campus_t"]
          creado_en?: string
          creado_por?: string | null
          creado_por_correo?: string | null
          estado?: Database["public"]["Enums"]["estado_visita_t"]
          id?: never
          nombre: string
          nota?: string | null
          proximo?: string | null
          telefono?: string | null
        }
        Update: {
          actualizado_en?: string | null
          actualizado_por?: string | null
          asignado_correo?: string | null
          asignado_nombre?: string | null
          campus?: Database["public"]["Enums"]["campus_t"]
          creado_en?: string
          creado_por?: string | null
          creado_por_correo?: string | null
          estado?: Database["public"]["Enums"]["estado_visita_t"]
          id?: never
          nombre?: string
          nota?: string | null
          proximo?: string | null
          telefono?: string | null
        }
        Relationships: []
      }
      visitas_historial: {
        Row: {
          asignado_a: string | null
          correo: string | null
          creado_en: string
          estado: Database["public"]["Enums"]["estado_visita_t"] | null
          fecha: string
          id: number
          nota: string | null
          por: string | null
          proximo: string | null
          tipo: string | null
          visita_id: number
        }
        ComputedFields: never
        Insert: {
          asignado_a?: string | null
          correo?: string | null
          creado_en?: string
          estado?: Database["public"]["Enums"]["estado_visita_t"] | null
          fecha?: string
          id?: never
          nota?: string | null
          por?: string | null
          proximo?: string | null
          tipo?: string | null
          visita_id: number
        }
        Update: {
          asignado_a?: string | null
          correo?: string | null
          creado_en?: string
          estado?: Database["public"]["Enums"]["estado_visita_t"] | null
          fecha?: string
          id?: never
          nota?: string | null
          por?: string | null
          proximo?: string | null
          tipo?: string | null
          visita_id?: number
        }
        Relationships: [
          {
            foreignKeyName: "visitas_historial_visita_id_fkey"
            columns: ["visita_id"]
            isOneToOne: false
            referencedRelation: "visitas"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      aplicar_roles_programados: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      auth_areas: {
        Args: Record<PropertyKey, never>
        Returns: Database["public"]["Enums"]["area_t"][]
      }
      auth_autorizado: { Args: { skey: string }; Returns: boolean }
      auth_campus: {
        Args: Record<PropertyKey, never>
        Returns: Database["public"]["Enums"]["campus_t"]
      }
      auth_es_admin_app: { Args: Record<PropertyKey, never>; Returns: boolean }
      auth_es_alto: { Args: Record<PropertyKey, never>; Returns: boolean }
      auth_es_finanzas: { Args: Record<PropertyKey, never>; Returns: boolean }
      auth_es_pastor: { Args: Record<PropertyKey, never>; Returns: boolean }
      auth_fondo_autorizado: {
        Args: {
          p_area: string
          p_campus: Database["public"]["Enums"]["campus_t"]
          p_mes: string
        }
        Returns: boolean
      }
      auth_id_efectivo: { Args: Record<PropertyKey, never>; Returns: string }
      auth_mismo_dia: { Args: { f: string }; Returns: boolean }
      auth_sirve: {
        Args: Record<PropertyKey, never>
        Returns: Database["public"]["Enums"]["area_t"][]
      }
      auth_tiene_rol: {
        Args: { r: Database["public"]["Enums"]["rol_t"] }
        Returns: boolean
      }
      auth_ve_campus: {
        Args: { c: Database["public"]["Enums"]["campus_t"] }
        Returns: boolean
      }
      auth_ve_todo_campus: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      fondo_mes_cerrado: {
        Args: {
          p_area: string
          p_campus: Database["public"]["Enums"]["campus_t"]
          p_mes: string
        }
        Returns: boolean
      }
      fondos_equipo_registrar_aporte_voluntario: {
        Args: {
          p_area: Database["public"]["Enums"]["area_t"]
          p_campus: Database["public"]["Enums"]["campus_t"]
          p_descripcion: string
          p_fecha: string
          p_foto_url: string
          p_metodo: string
          p_monto: number
          p_nombre: string
          p_por: string
        }
        Returns: {
          anulado_en: string | null
          anulado_por: string | null
          area: Database["public"]["Enums"]["area_t"]
          boleta: string | null
          campus: Database["public"]["Enums"]["campus_t"]
          categoria: string | null
          comercio: string | null
          creado_en: string
          descripcion: string | null
          estado: string
          fecha: string
          foto_url: string | null
          id: number
          metodo: string | null
          monto: number
          motivo: string | null
          nombre: string | null
          por: string | null
          tardio: boolean
          tipo: string
        }
        SetofOptions: {
          from: "*"
          to: "fondos_equipo"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      fondos_equipo_registrar_gasto_voluntario: {
        Args: {
          p_area: Database["public"]["Enums"]["area_t"]
          p_boleta: string
          p_campus: Database["public"]["Enums"]["campus_t"]
          p_categoria: string
          p_comercio: string
          p_descripcion: string
          p_fecha: string
          p_foto_url: string
          p_monto: number
          p_por: string
        }
        Returns: {
          anulado_en: string | null
          anulado_por: string | null
          area: Database["public"]["Enums"]["area_t"]
          boleta: string | null
          campus: Database["public"]["Enums"]["campus_t"]
          categoria: string | null
          comercio: string | null
          creado_en: string
          descripcion: string | null
          estado: string
          fecha: string
          foto_url: string | null
          id: number
          metodo: string | null
          monto: number
          motivo: string | null
          nombre: string | null
          por: string | null
          tardio: boolean
          tipo: string
        }
        SetofOptions: {
          from: "*"
          to: "fondos_equipo"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      merch_producto_anular_venta: {
        Args: { p_movimiento_id: number; p_por: string }
        Returns: {
          anulado: boolean
          anulado_en: string | null
          anulado_por: string | null
          campus: Database["public"]["Enums"]["campus_t"]
          cantidad: number
          creado_en: string
          fecha: string
          id: number
          metodo_pago: string | null
          monto: number | null
          nota: string | null
          por: string | null
          precio_unitario: number | null
          producto_id: number
          tipo_mov: string
          variante_id: number | null
        }
        SetofOptions: {
          from: "*"
          to: "merch_producto_movimientos"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      merch_producto_destacado: {
        Args: { p_campus: Database["public"]["Enums"]["campus_t"] }
        Returns: {
          foto: string
          id: number
          nombre: string
          precio: number
        }[]
      }
      merch_producto_recalcular_stock: {
        Args: { p_producto_id: number }
        Returns: undefined
      }
      merch_producto_registrar_movimiento:
        | {
            Args: {
              p_cantidad: number
              p_nota: string
              p_por: string
              p_producto_id: number
              p_tipo_mov: string
            }
            Returns: {
              anulado: boolean
              anulado_en: string | null
              anulado_por: string | null
              campus: Database["public"]["Enums"]["campus_t"]
              cantidad: number
              creado_en: string
              fecha: string
              id: number
              metodo_pago: string | null
              monto: number | null
              nota: string | null
              por: string | null
              precio_unitario: number | null
              producto_id: number
              tipo_mov: string
              variante_id: number | null
            }
            SetofOptions: {
              from: "*"
              to: "merch_producto_movimientos"
              isOneToOne: true
              isSetofReturn: false
            }
          }
        | {
            Args: {
              p_cantidad: number
              p_metodo_pago?: string
              p_nota: string
              p_por: string
              p_producto_id: number
              p_tipo_mov: string
            }
            Returns: {
              anulado: boolean
              anulado_en: string | null
              anulado_por: string | null
              campus: Database["public"]["Enums"]["campus_t"]
              cantidad: number
              creado_en: string
              fecha: string
              id: number
              metodo_pago: string | null
              monto: number | null
              nota: string | null
              por: string | null
              precio_unitario: number | null
              producto_id: number
              tipo_mov: string
              variante_id: number | null
            }
            SetofOptions: {
              from: "*"
              to: "merch_producto_movimientos"
              isOneToOne: true
              isSetofReturn: false
            }
          }
        | {
            Args: {
              p_cantidad: number
              p_metodo_pago?: string
              p_nota: string
              p_por: string
              p_producto_id: number
              p_tipo_mov: string
              p_variante_id?: number
            }
            Returns: {
              anulado: boolean
              anulado_en: string | null
              anulado_por: string | null
              campus: Database["public"]["Enums"]["campus_t"]
              cantidad: number
              creado_en: string
              fecha: string
              id: number
              metodo_pago: string | null
              monto: number | null
              nota: string | null
              por: string | null
              precio_unitario: number | null
              producto_id: number
              tipo_mov: string
              variante_id: number | null
            }
            SetofOptions: {
              from: "*"
              to: "merch_producto_movimientos"
              isOneToOne: true
              isSetofReturn: false
            }
          }
        | {
            Args: {
              p_cantidad: number
              p_nota: string
              p_por: string
              p_producto_id: number
              p_tipo_mov: string
              p_variante_id_sin_permiso?: number
            }
            Returns: {
              anulado: boolean
              anulado_en: string | null
              anulado_por: string | null
              campus: Database["public"]["Enums"]["campus_t"]
              cantidad: number
              creado_en: string
              fecha: string
              id: number
              metodo_pago: string | null
              monto: number | null
              nota: string | null
              por: string | null
              precio_unitario: number | null
              producto_id: number
              tipo_mov: string
              variante_id: number | null
            }
            SetofOptions: {
              from: "*"
              to: "merch_producto_movimientos"
              isOneToOne: true
              isSetofReturn: false
            }
          }
      merch_registrar_movimiento:
        | {
            Args: {
              p_campus: Database["public"]["Enums"]["campus_t"]
              p_cantidad: number
              p_nota: string
              p_por: string
              p_talla: Database["public"]["Enums"]["merch_talla_t"]
              p_tipo: string
              p_tipo_mov: string
            }
            Returns: {
              articulo_id: number
              campus: Database["public"]["Enums"]["campus_t"]
              cantidad: number
              creado_en: string
              fecha: string
              id: number
              nota: string | null
              por: string | null
              tipo_mov: string
            }
            SetofOptions: {
              from: "*"
              to: "merch_movimientos"
              isOneToOne: true
              isSetofReturn: false
            }
          }
        | {
            Args: {
              p_campus: Database["public"]["Enums"]["campus_t"]
              p_cantidad: number
              p_modelo?: string
              p_nota: string
              p_por: string
              p_talla: Database["public"]["Enums"]["merch_talla_t"]
              p_tipo: string
              p_tipo_mov: string
            }
            Returns: {
              articulo_id: number
              campus: Database["public"]["Enums"]["campus_t"]
              cantidad: number
              creado_en: string
              fecha: string
              id: number
              nota: string | null
              por: string | null
              tipo_mov: string
            }
            SetofOptions: {
              from: "*"
              to: "merch_movimientos"
              isOneToOne: true
              isSetofReturn: false
            }
          }
        | {
            Args: {
              p_campus: Database["public"]["Enums"]["campus_t"]
              p_cantidad: number
              p_color?: string
              p_modelo?: string
              p_nota: string
              p_por: string
              p_talla: Database["public"]["Enums"]["merch_talla_t"]
              p_tipo: string
              p_tipo_mov: string
            }
            Returns: {
              articulo_id: number
              campus: Database["public"]["Enums"]["campus_t"]
              cantidad: number
              creado_en: string
              fecha: string
              id: number
              nota: string | null
              por: string | null
              tipo_mov: string
            }
            SetofOptions: {
              from: "*"
              to: "merch_movimientos"
              isOneToOne: true
              isSetofReturn: false
            }
          }
      reunion_me_invitan: { Args: { p_invitados: Json }; Returns: boolean }
    }
    Enums: {
      area_t:
        | "Kids"
        | "Tweens"
        | "Técnica"
        | "Worship"
        | "Conexión"
        | "Voluntariado"
        | "Stand de Oración"
        | "Campus"
        | "Merch"
        | "Amor por la Casa"
      campus_t: "Punta Arenas" | "Puerto Natales"
      categoria_aporte_t:
        | "Ofrenda"
        | "Siembra Especial"
        | "Diezmo"
        | "Amor por la Casa"
      estado_asistencia_t: "Vino" | "No vino" | "Avisó"
      estado_visita_t:
        | "Pendiente"
        | "Contactado"
        | "Agendado"
        | "Reunido"
        | "Sin respuesta"
      merch_categoria_t:
        | "Vestuario"
        | "Libros"
        | "Accesorios"
        | "Tazas"
        | "Termos"
        | "Otros"
      merch_talla_t: "XS" | "S" | "M" | "L" | "XL" | "XXL"
      merch_tipo_prenda_t: "Polera" | "Polerón" | "Gorra"
      metodo_pago_t: "Tarjeta" | "Efectivo" | "Transferencia"
      modalidad_t: "Presencial" | "Virtual"
      rol_t:
        | "Pastor principal"
        | "Pastor de campus"
        | "Pastor"
        | "Ministro"
        | "Administrador"
        | "Líder"
        | "Voluntario"
        | "Admin app"
        | "Líder responsable"
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {
      area_t: [
        "Kids",
        "Tweens",
        "Técnica",
        "Worship",
        "Conexión",
        "Voluntariado",
        "Stand de Oración",
        "Campus",
        "Merch",
        "Amor por la Casa",
      ],
      campus_t: ["Punta Arenas", "Puerto Natales"],
      categoria_aporte_t: [
        "Ofrenda",
        "Siembra Especial",
        "Diezmo",
        "Amor por la Casa",
      ],
      estado_asistencia_t: ["Vino", "No vino", "Avisó"],
      estado_visita_t: [
        "Pendiente",
        "Contactado",
        "Agendado",
        "Reunido",
        "Sin respuesta",
      ],
      merch_categoria_t: [
        "Vestuario",
        "Libros",
        "Accesorios",
        "Tazas",
        "Termos",
        "Otros",
      ],
      merch_talla_t: ["XS", "S", "M", "L", "XL", "XXL"],
      merch_tipo_prenda_t: ["Polera", "Polerón", "Gorra"],
      metodo_pago_t: ["Tarjeta", "Efectivo", "Transferencia"],
      modalidad_t: ["Presencial", "Virtual"],
      rol_t: [
        "Pastor principal",
        "Pastor de campus",
        "Pastor",
        "Ministro",
        "Administrador",
        "Líder",
        "Voluntario",
        "Admin app",
        "Líder responsable",
      ],
    },
  },
} as const
