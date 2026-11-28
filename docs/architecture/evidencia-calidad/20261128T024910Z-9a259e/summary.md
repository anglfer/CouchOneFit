# Resultado de pruebas: fallida

Corrida `20261128T024910Z-9a259e` | commit `00b0ef0cdfc9bc5fb47f5f063933727f1d7644c9-dirty` | rama `main` | entorno local | duración 488.1 s

## Totales

| | Total | Aprobadas | Fallidas | Omitidas | Bloqueadas | % aprobación |
| --- | --- | --- | --- | --- | --- | --- |
| Total | 691 | 688 | 1 | 2 | 0 | 99.85 |

## Por suite

| | Total | Aprobadas | Fallidas | Omitidas | Bloqueadas | % aprobación |
| --- | --- | --- | --- | --- | --- | --- |
| quality | 60 | 60 | 0 | 0 | 0 | 100 |
| api | 299 | 299 | 0 | 0 | 0 | 100 |
| web | 189 | 188 | 1 | 0 | 0 | 99.47 |
| mobile | 129 | 129 | 0 | 0 | 0 | 100 |
| load | 6 | 4 | 0 | 2 | 0 | 100 |
| e2e | 8 | 8 | 0 | 0 | 0 | 100 |

## Por tipo

| | Total | Aprobadas | Fallidas | Omitidas | Bloqueadas | % aprobación |
| --- | --- | --- | --- | --- | --- | --- |
| regresión | 5 | 5 | 0 | 0 | 0 | 100 |
| integración | 177 | 177 | 0 | 0 | 0 | 100 |
| unitaria | 158 | 158 | 0 | 0 | 0 | 100 |
| seguridad | 23 | 23 | 0 | 0 | 0 | 100 |
| e2e | 39 | 39 | 0 | 0 | 0 | 100 |
| recuperación | 43 | 43 | 0 | 0 | 0 | 100 |
| funcional | 241 | 240 | 1 | 0 | 0 | 99.59 |
| rendimiento | 5 | 3 | 0 | 2 | 0 | 100 |

## Pruebas fallidas o bloqueadas

- [fallida] web: ProfessionalHome ordena recientes por lastCheckInAt, muestra sin check-in hoy (solo activos) y maneja fallo de adherencia sin ceros falsos - [ERR_ASSERTION] The expression evaluated to a falsy value:

## Archivos sin trazabilidad a requisitos

- apps/api/tests/catalog-search.test.ts
- apps/mobile/test/api_config_test.dart
- apps/mobile/test/mobile_experience_test.dart
- apps/mobile/test/notifications_test.dart
- apps/mobile/test/shared_ui_test.dart
- apps/mobile/test/training_test.dart
- apps/mobile/test/widget_test.dart
- apps/web/tests/confirm-navigation.test.mjs
- apps/web/tests/follow-up-page.test.mjs
- apps/web/tests/follow-up-web.test.mjs
- apps/web/tests/training-sets.test.mjs
- scripts/quality/tests/flutter-parser.test.mjs
- scripts/quality/tests/node-reporter.test.mjs
