export interface LogActor {
  id: string;
  username: string;
  role: 'professional' | 'client' | 'admin';
}

const MEXICO_FORMATTER = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/Mexico_City',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hourCycle: 'h23',
});

export function formatMexicoTimestamp(date: Date = new Date()): string {
  const parts = MEXICO_FORMATTER.formatToParts(date);
  const pick = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((part) => part.type === type)?.value ?? '00';
  return `${pick('year')}-${pick('month')}-${pick('day')} ${pick('hour')}:${pick('minute')}:${pick('second')}`;
}

export function roleLabelEs(role?: string | null): string {
  switch (role) {
    case 'professional':
      return 'Profesional';
    case 'client':
      return 'Cliente';
    case 'admin':
      return 'Administrador';
    default:
      return 'Visitante';
  }
}

const EXACT_ACTIONS: Readonly<Record<string, string>> = {
  'POST /api/auth/logout': 'Cerró sesión en la Web',
  'POST /api/auth/client/logout': 'Cerró sesión en la app móvil',
  'POST /api/auth/refresh': 'Renovó su sesión web',
  'POST /api/auth/client/refresh': 'Renovó su sesión móvil',
  'GET /api/auth/session': 'Verificó su sesión activa',
  'GET /api/auth/csrf': 'Solicitó token CSRF',
  'POST /api/auth/professionals': 'Registró una cuenta profesional',
  'POST /api/auth/activation/prevalidate': 'Prevalidó código de vinculación',
  'POST /api/auth/activation': 'Activó cuenta de cliente',
  'POST /api/auth/recovery/reset': 'Restableció contraseña mediante recuperación',
  'PATCH /api/me/credentials': 'Actualizó sus credenciales de acceso',
  'POST /api/accounts/:id/recovery': 'Generó recuperación asistida de cuenta',
  'GET /api/accounts/recovery-targets': 'Consultó cuentas para recuperación asistida',
  'GET /api/clients': 'Consultó la cartera de clientes',
  'POST /api/clients': 'Registró un nuevo cliente',
  'GET /api/clients/:id': 'Consultó datos básicos del cliente',
  'GET /api/clients/:id/record': 'Abrió el expediente completo del cliente',
  'PATCH /api/clients/:id': 'Actualizó datos base del expediente del cliente',
  'PATCH /api/clients/:id/status': 'Cambió el estado del expediente del cliente',
  'PATCH /api/clients/:id/account': 'Actualizó estado de la cuenta del cliente',
  'POST /api/clients/:id/invitations': 'Generó código de vinculación para cliente',
  'DELETE /api/clients/:id/invitations': 'Revocó código de vinculación del cliente',
  'GET /api/clients/:id/evaluations': 'Consultó evaluaciones físicas del cliente',
  'GET /api/clients/:id/evaluation-history': 'Consultó historial de evolución antropométrica',
  'POST /api/clients/:id/evaluations': 'Registró una evaluación física',
  'GET /api/training/exercises': 'Consultó catálogo de ejercicios',
  'GET /api/training/clients': 'Consultó resumen de entrenamiento de cartera',
  'GET /api/training/templates': 'Consultó plantillas de entrenamiento',
  'GET /api/clients/:id/training-plans': 'Consultó planes de entrenamiento del cliente',
  'PATCH /api/clients/:id/training-time-zone': 'Actualizó zona horaria de entrenamiento del cliente',
  'GET /api/clients/:id/training-sessions': 'Consultó sesiones de entrenamiento del cliente',
  'GET /api/me/training-plan': 'Consultó su plan de entrenamiento activo',
  'GET /api/me/training-sessions/context': 'Consultó contexto de sesión de entrenamiento',
  'GET /api/me/training-history': 'Consultó su historial de entrenamientos',
  'POST /api/me/training-sessions': 'Registró una sesión de entrenamiento',
  'GET /api/clients/:id/nutrition-plans': 'Consultó planes alimenticios del cliente',
  'POST /api/clients/:id/nutrition-plans/suggestion': 'Calculó sugerencia de plan alimenticio',
  'GET /api/nutrition/foods': 'Consultó biblioteca de alimentos y recetas',
  'POST /api/nutrition/foods': 'Registró un alimento o receta en su biblioteca',
  'PATCH /api/nutrition/foods/:id': 'Editó un alimento o receta de su biblioteca',
  'POST /api/nutrition/foods/:id/archive': 'Archivó un alimento o receta de su biblioteca',
  'GET /api/me/nutrition-plan': 'Consultó su plan alimenticio activo',
  'GET /api/follow-up/summary': 'Consultó resumen de seguimiento de cartera',
  'GET /api/clients/:id/follow-up': 'Consultó seguimiento y adherencia del cliente',
  'PATCH /api/clients/:id/visibility': 'Actualizó visibilidad del seguimiento del cliente',
  'POST /api/me/check-ins': 'Registró un check-in diario',
  'GET /api/plans': 'Consultó catálogo de planes SaaS',
  'GET /api/me/plans': 'Consultó catálogo de planes SaaS',
  'GET /api/me/subscription': 'Consultó estado de su suscripción',
  'PATCH /api/me/subscription': 'Actualizó preferencias de suscripción',
  'POST /api/me/subscription/downgrade': 'Programó cambio de plan',
  'POST /api/me/payments': 'Inició cotización de pago de suscripción',
  'POST /api/me/payments/:id/confirm': 'Confirmó pago de suscripción',
  'POST /api/me/payments/:id/cancel': 'Canceló operación de pago',
  'GET /api/professional/profile': 'Consultó su perfil profesional',
  'GET /api/client/profile': 'Consultó su perfil o expediente de cliente',
  'GET /api/me/record': 'Consultó su perfil o expediente de cliente',
  'GET /api/admin/session': 'Verificó sesión de administrador',
  'GET /api/admin/professionals': 'Consultó directorio de profesionales',
  'GET /api/admin/observability/dashboard': 'Consultó tablero de observabilidad',
  'GET /api/health': 'Verificó disponibilidad del servicio',
  'GET /api/health/ready': 'Verificó disponibilidad del servicio',
  'GET /api/ready': 'Verificó disponibilidad del servicio',
};

export function describeHttpAction(
  method: string,
  path: string,
  status?: number,
): string {
  const normalizedMethod = method.trim().toUpperCase();
  const normalizedPath = path.trim();
  const failed = typeof status === 'number' && status >= 400;

  if (normalizedMethod === 'POST' && normalizedPath === '/api/auth/login') {
    return failed
      ? 'Intento fallido de inicio de sesión web'
      : 'Inició sesión en la Web';
  }
  if (normalizedMethod === 'POST' && normalizedPath === '/api/auth/client/login') {
    return failed
      ? 'Intento fallido de inicio de sesión móvil'
      : 'Inició sesión en la app móvil';
  }

  const exact = EXACT_ACTIONS[`${normalizedMethod} ${normalizedPath}`];
  if (exact) return exact;

  if (
    (normalizedMethod === 'POST' || normalizedMethod === 'PATCH') &&
    normalizedPath.startsWith('/api/training/templates')
  ) {
    return 'Creó o actualizó una plantilla de entrenamiento';
  }
  if (
    normalizedMethod === 'POST' &&
    normalizedPath === '/api/clients/:id/training-plans/:id/versions/:id/activate'
  ) {
    return 'Activó un plan de entrenamiento para el cliente';
  }
  if (
    (normalizedMethod === 'POST' || normalizedMethod === 'PATCH') &&
    normalizedPath.startsWith('/api/clients/:id/training-plans')
  ) {
    return 'Creó o guardó un plan de entrenamiento';
  }
  if (
    normalizedMethod === 'POST' &&
    normalizedPath === '/api/clients/:id/nutrition-plans/:id/versions/:id/activate'
  ) {
    return 'Activó un plan alimenticio para el cliente';
  }
  if (
    (normalizedMethod === 'POST' || normalizedMethod === 'PATCH') &&
    normalizedPath.startsWith('/api/clients/:id/nutrition-plans')
  ) {
    return 'Creó o guardó un plan alimenticio';
  }
  if (
    normalizedMethod === 'GET' &&
    normalizedPath.startsWith('/api/me/check-ins')
  ) {
    return 'Consultó sus check-ins diarios';
  }
  if (
    normalizedMethod === 'GET' &&
    normalizedPath.startsWith('/api/me/progress')
  ) {
    return 'Consultó su progreso y adherencia';
  }
  if (
    normalizedMethod === 'GET' &&
    normalizedPath.startsWith('/api/me/payments')
  ) {
    return 'Consultó historial o estado de pagos';
  }
  if (
    ['GET', 'POST', 'PUT'].includes(normalizedMethod) &&
    normalizedPath.startsWith('/api/admin/plans')
  ) {
    return 'Consultó o administró planes SaaS';
  }
  if (
    ['GET', 'POST'].includes(normalizedMethod) &&
    normalizedPath.startsWith('/api/admin/support')
  ) {
    return 'Consultó soporte a clientes';
  }
  if (
    normalizedMethod === 'GET' &&
    normalizedPath.startsWith('/api/admin/observability/logs')
  ) {
    return 'Consultó o exportó el explorador de logs';
  }
  if (
    normalizedMethod === 'GET' &&
    normalizedPath.startsWith('/api/admin/observability/sla-v3')
  ) {
    return 'Consultó o exportó reporte SLA v3.0';
  }

  return `${normalizedMethod} ${normalizedPath}`;
}

export interface CustomLogInput {
  localTime: string;
  actor?: Pick<LogActor, 'username' | 'role'> | null;
  synthetic?: boolean;
  actionLabel: string;
  operation: string;
  status?: number;
  durationMs?: number;
}

export function formatCustomLog(input: CustomLogInput): string {
  const actorPart = input.synthetic
    ? 'Monitor sintético'
    : input.actor?.username
      ? `@${input.actor.username} (${roleLabelEs(input.actor.role)})`
      : 'Anónimo';
  const statusPart =
    typeof input.status === 'number' ? ` -> ${input.status}` : '';
  const durationPart =
    typeof input.durationMs === 'number' && Number.isFinite(input.durationMs)
      ? ` (${input.durationMs} ms)`
      : '';
  return `[CouchOneFit] ${input.localTime} | Usuario: ${actorPart} | Acción: ${input.actionLabel} | ${input.operation}${statusPart}${durationPart}`;
}
