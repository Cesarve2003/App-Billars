export type ClientUser = {
  id: string;
  nombre: string;
  correo: string | null;
  rol: 'CLIENTE';
  establecimiento_id: string;
  establecimiento: string;
  foto_url: string | null;
};

export type ClientSessionResponse = {
  access_token: string;
  refresh_token: string;
  usuario: ClientUser;
};

export type Consumption = {
  id: string;
  producto_id: string;
  nombre: string;
  cantidad: number;
  cantidad_pagada: number;
  pendiente: number;
  precio_unitario_centavos: number;
  saldo_centavos: number;
  total_centavos: number;
  pagado_centavos: number;
};

export type PaymentMethod = {
  id: string;
  metodo: 'EFECTIVO' | 'TRANSFERENCIA';
  monto_centavos: number;
  numero_comprobante: string | null;
  comprobante_img_url: string | null;
};

export type PaymentAllocation = {
  id: string;
  jugador_id: string | null;
  jugador: string;
  monto_centavos: number;
  metodos: PaymentMethod[];
};

export type AccountPayment = {
  id: string;
  metodo: 'EFECTIVO' | 'TRANSFERENCIA' | 'MIXTO';
  monto_centavos: number;
  validado_en: string;
  asignaciones: PaymentAllocation[];
};

export type ClientAccount = {
  sesion_id: string;
  mesa_id: string;
  numero_mesa: number;
  estado_sesion: 'ACTIVA' | 'PAUSADA' | 'AGOTADA' | 'POR_COBRAR' | 'FINALIZADA';
  estado_mesa: string;
  version: number;
  hora_servidor: string;
  hora_inicio: string;
  modalidad: 'LIBRE' | 'PROGRAMADA';
  segundos_facturables: number;
  segundos_restantes: number | null;
  pausada: boolean;
  tiempo_calculado_centavos: number;
  tiempo_cobrado_centavos: number;
  tiempo_saldo_centavos: number;
  tiempo_ajuste_centavos: number;
  tiempo_ajuste_motivo: string | null;
  tiempo_pagado_centavos: number;
  total_centavos: number;
  saldo_centavos: number;
  consumos: Consumption[];
  pagos: AccountPayment[];
};

export type SessionPlayer = {
  id: string;
  alias: string;
  entrada_en: string;
  salida_en: string | null;
  es_usuario_actual: boolean;
};

export type CurrentTable = {
  sesion: ClientAccount | null;
  jugador: Pick<SessionPlayer, 'id' | 'alias' | 'entrada_en' | 'salida_en'> | null;
  jugadores: SessionPlayer[];
};

export type HistorySession = {
  id: string;
  estado: string;
  modalidad: string;
  hora_inicio: string;
  hora_cierre: string | null;
  numero_mesa: number;
  alias: string;
  tiempo_pagado_centavos: number;
  tiempo_aplicado_centavos: number | null;
  tiempo_calculado_ajuste_centavos: number | null;
  tiempo_ajuste_diferencia_centavos: number | null;
  tiempo_ajuste_motivo: string | null;
  productos_centavos: number;
  total_pagado_centavos: number;
  jugadores: string | null;
};

export type HistoryPaymentMethod = {
  id: string;
  sesion_id: string;
  validado_en: string;
  asignacion_id: string;
  jugador_id: string | null;
  jugador_alias: string;
  asignacion_monto_centavos: number;
  metodo_id: string;
  metodo_detalle: 'EFECTIVO' | 'TRANSFERENCIA';
  metodo_monto_centavos: number;
  numero_comprobante: string | null;
};

export type HistoryConsumption = {
  id: string;
  sesion_id: string;
  nombre_producto: string;
  cantidad: number;
  precio_unitario_centavos: number;
  monto_pagado_centavos: number;
};

export type FeedPublication = {
  id: string;
  tipo: 'NOTICIA' | 'PROMOCION' | 'TORNEO';
  titulo: string;
  contenido: string;
  imagen_url: string | null;
  vigente_desde: string;
  vigente_hasta: string;
  autor: string;
  actualizado_en: string;
  version: number;
  total_preinscritos: number;
  usuario_preinscrito: boolean;
  preinscripciones: TournamentParticipant[];
};

export type TournamentParticipant = {
  nombre: string;
  foto_url: string | null;
  preinscrito_en: string;
};

export type TournamentRegistration = {
  publicacion_id: string;
  estado: 'ACTIVA' | 'CANCELADA';
  preinscrito_en?: string;
  cancelado_en?: string;
  repetida?: boolean;
};

export type ChatMessage = {
  id: string;
  contenido: string;
  estado: 'PUBLICADO';
  fijado: boolean;
  creado_en: string;
  autor: { nombre: string; foto_url: string | null };
  es_propio: boolean;
};

export type ChatReport = {
  id: string;
  estado: 'PENDIENTE';
  repetido: boolean;
};
