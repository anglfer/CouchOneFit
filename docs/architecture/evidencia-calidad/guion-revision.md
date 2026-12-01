# Guion de la revisión del 3er parcial (15 min)

Reporte impreso: [`reporte-tercer-parcial.docx`](reporte-tercer-parcial.docx)
(PDF: [`reporte-tercer-parcial.pdf`](reporte-tercer-parcial.pdf)). Antes de
imprimir, completa en la portada la institución, la carrera, la materia y el
nombre del profesor. Los integrantes ya vienen del `README.md`. Contexto técnico
completo: [`calidad-observabilidad.md`](../calidad-observabilidad.md).

## Qué pide el profesor y dónde está la evidencia

| Requisito | Evidencia | Cómo mostrarla |
| --- | --- | --- |
| Implementación funcional y usable | Web en Vercel, API en Render y BD en Supabase | Iniciar sesión en `https://couchonefit-web.vercel.app` y recorrer cartera y expediente |
| Pruebas automáticas de **disponibilidad** | Monitor de producción cada 30 min: Web, API viva, PostgreSQL listo | GitHub → Actions → *Synthetic availability* |
| Pruebas automáticas de **funcionalidad** de los módulos principales | El mismo monitor (23 comprobaciones en 12 módulos), la suite de regresión (683 casos) y el E2E con navegador (8 pasos) | Actions, `summary.md` y una corrida E2E en vivo |
| **Logs** generados | Logs de la API, comprobaciones, corridas e incidentes en PostgreSQL; `results.jsonl`, `summary.md` y `history.jsonl` en local | Panel de administración → Observabilidad y la carpeta `test-results/` |
| Uso de los logs para **niveles de servicio** | SLI con fórmula, SLO y veredicto | Pestaña SLA v3.0, resumen de Actions y Tabla 5 del reporte |
| Reporte de 3 páginas más portada | PDF de este directorio | Impreso |

## Antes de la revisión

1. Comprueba que el cron externo sigue disparando el monitor cada 30 min (todas
   en `success`):

```powershell
gh run list --workflow synthetic.yml --limit 6
```

2. Con PostgreSQL local encendido, deja una corrida reciente con navegador
   (≈ 1 min):

```powershell
node scripts/quality/test-all.mjs --suites quality,e2e
```

3. Imprime el PDF y llévalo. No corras la suite completa en vivo: tarda ~8 min.
   Muestra el `summary.md` de la última corrida completa.

## Durante la revisión

| Min | Qué mostrar | Cómo |
| --- | --- | --- |
| 0–2 | El sistema funciona y se usa | Abrir la Web, iniciar sesión y recorrer cartera y expediente |
| 2–5 | Monitor automático en producción | Actions → *Synthetic availability*: corridas cada 30 min en verde. Abrir una y mostrar la tabla SLI del resumen. Lanzar una en vivo con `gh workflow run synthetic.yml` (≈ 40 s) |
| 5–8 | Logs y niveles de servicio | Panel de administración → Observabilidad → Explorador de logs: logs personalizados con usuario (`@usuario` y rol), hora local exacta (`America/Mexico_City`), acción en español, filtro por usuario, opción para ocultar el monitor sintético, botón Actualizar, detalle `[CouchOneFit] ...`, comprobaciones, incidentes y pestaña SLA v3.0 |
| 8–11 | Prueba E2E con navegador visible | Comando de abajo (`npm --prefix apps/web run test:e2e:visual`): el navegador se abre solo y recorre sin intervención manual sitio público, privacidad, error 404, ruta protegida, rechazo de login, `/registro` + checkout simulado, panel profesional completo (cartera, búsqueda, invitación móvil, inactivación/reactivación y edición de cliente, evaluaciones por perímetros y pliegues JP3 + evolución, plantilla y activación de rutina, creación/archivo de alimentos y recetas, asistente nutricional, seguimiento y visibilidad, ciclo de suscripción/downgrade, pendientes, recuperación y tema oscuro/claro), cierre de sesión, panel administrativo completo (profesionales, soporte solo lectura, catálogo de planes, cuenta admin, código de recuperación asistida, las 9 pestañas de Observabilidad con pruebas manuales y verificación de logs personalizados) y canje de recuperación en `/recuperar`. Después, `summary.md`, `results.jsonl` y capturas PNG |
| 11–13 | Cómo se registra una caída | Monitor contra puertos sin servidor (comando de abajo). Quedan comprobaciones fallidas y no ejecutadas, y el informe SLI marca la disponibilidad como «no cumple» |
| 13–15 | Reporte impreso | Tablas 1 a 5: qué se prueba, qué se registra y cómo se calcula cada SLO |

E2E visual completo con navegador visible (multiplataforma; levanta API y Web locales y las apaga al terminar):

```bash
npm --prefix apps/web run test:e2e:visual
```

(Equivalente en PowerShell con el runner directo):

```powershell
$env:E2E_HEADED='1'; node scripts/quality/test-all.mjs --suites e2e
```

Resumen de la última corrida:

```powershell
Get-Content (Join-Path (Get-ChildItem test-results/runs | Sort-Object Name | Select-Object -Last 1).FullName 'summary.md') -Encoding UTF8 -TotalCount 30
```

Un registro de prueba con los campos de los apuntes (identificador, nombre,
tipo, fecha, ambiente, esperado, obtenido, tiempo, estado y error):

```powershell
Get-Content (Join-Path (Get-ChildItem test-results/runs | Sort-Object Name | Select-Object -Last 1).FullName 'results.jsonl') -Encoding UTF8 -TotalCount 1 | ConvertFrom-Json | Format-List testId,fullName,type,timestamp,environment,expected,actual,durationMs,status,errorMessage
```

Así quedó registrada una prueba **fallida** real (la de la fecha fija), con lo
esperado, lo obtenido y el error:

```powershell
(Select-String -Path test-results/runs/20261128T024910Z-9a259e/results.jsonl -Pattern '"status":"fallida"' -Encoding UTF8).Line | ConvertFrom-Json | Format-List testId,fullName,type,timestamp,environment,expected,actual,durationMs,status,errorMessage
```

Caída simulada, sin tocar producción (puertos sin servidor; cada vez usa una
carpeta nueva). Resultado esperado: 3 fallidas, 20 no ejecutadas y la
disponibilidad con 0 % → «no cumple»:

```powershell
$d = "logs/demo-$(Get-Date -Format yyyyMMdd-HHmmss)"; node scripts/quality/external-monitor.mjs --api-url http://127.0.0.1:3999 --web-url http://127.0.0.1:5999 --env development --out $d --force; node scripts/quality/sli-report.mjs --synthetic $d --logs logs/none --out "$d/sli"; Get-Content "$d/sli/sli-report.md" -Encoding UTF8 -TotalCount 40
```

## Dónde están los logs

| Log | Dónde verlo |
| --- | --- |
| Producción: peticiones a la API, inicios de sesión, accesos denegados y arranques | Panel → Observabilidad → explorador de logs (`private.observability_logs`) |
| Producción: resultado de cada comprobación y de cada corrida del monitor | Panel → Observabilidad → comprobaciones (`observability_check_results`, `observability_test_runs`) |
| Producción: incidentes abiertos y resueltos | Panel → Observabilidad → incidentes |
| Producción: tabla SLI de cada corrida | GitHub → Actions → *Synthetic availability* → *Summary* |
| Local: un registro por prueba, resumen y capturas | `test-results/runs/<runId>/results.jsonl`, `summary.md`, `e2e/*.png` |
| Local: una línea por corrida (solo crece) | `test-results/history.jsonl` |
| Local: logs de la API durante las pruebas y la carga | `test-results/runs/<runId>/api-logs/` |
| Local: monitor y caída simulada | `logs/demo-<fecha>/` |

## Preguntas probables

- **¿Qué tipos de prueba automatizaron?** Unitarias, integración y API,
  funcionales, E2E, seguridad y permisos, recuperación, carga y rendimiento,
  regresión, estáticas (en CI) y humo/disponibilidad en producción. Ver la
  Tabla 2 del reporte.
- **¿Diferencia entre regresión y confirmación?** Regresión: toda la suite se
  repite en cada cambio. Confirmación, con un caso real: la corrida
  `20261128T024910Z-9a259e` falló por una prueba con fecha fija que caducó. Se
  corrigió y la siguiente corrida completa confirmó la corrección.
- **¿Las métricas del monitor son de usuarios reales?** No. El tráfico del
  monitor lleva `synthetic: true`. La tasa de error y la latencia operativa se
  calculan solo con tráfico real (3 183 peticiones reales frente a 1 916
  sintéticas hasta el 28-nov).
- **¿Basta con que las pruebas pasen?** No. El monitor aprueba el 100 % de sus
  comprobaciones y aun así la latencia P95 no cumple su SLO. Una prueba solo
  demuestra lo que evalúa.
- **¿Por qué no insertan datos de prueba en producción?** El sistema usa baja
  lógica: cada alta sería permanente y contaminaría los SLI. Las escrituras se
  prueban contra una base local exclusiva (suite `api`, 299 casos) y en
  producción se miden con tráfico real.
- **¿Por qué la latencia P95 externa no cumple?** Por el arranque en frío de
  Render Free: 43 sondeos tardaron 17,7 s de mediana. Sin ellos la P95 es de
  715 ms. Los logs lo prueban con `uptimeS` y `server.started`, y el SLA lo mide
  aparte (D-04 ≤ 60 s, cumple).
- **¿Qué pasa si se cae la base de logs?** La API sigue escribiendo en stdout y
  reintenta. El monitor guarda sus resultados en `pending-ingest.jsonl` y los
  reenvía sin duplicar.
- **¿Los logs son reales?** Sí: vienen de `observability_logs` y
  `observability_check_results` en Supabase y de `test-results/` en local.
  Ninguna cifra del reporte se escribió a mano.
